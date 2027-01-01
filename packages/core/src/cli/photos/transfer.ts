import path from 'node:path'

import {
	isLegacyRegistryRow,
	MASTERS_REGISTRY_PATH,
	type MasterStatus,
	parseRegistry,
} from '../../lib/images/masters-registry.ts'
import { type CliContext, label } from '../context.ts'
import { isPublishedPhoto } from '../images/content-photos.ts'
import { setPhotoMaster } from '../images/photo-yaml.ts'
import { assertFallbackRoot, fallbackCopySha256, fileUnder } from '../images/source-resolver.ts'
import type { PhotoMatch, PhotoMatches } from './contract.ts'
import { editRegistry, type RegistryFile } from './registry-file.ts'
import type { FileChange } from './replace-files.ts'
import type { PhotoTarget } from './targets.ts'

// carries the decisions into the master registry and, for a photo without a `legacyId`, into the
// `sha256` and `master` of its file. Nothing is written here: the whole change is computed and checked
// first

type RowMaster = {
	masterFilename: string | null
	masterSha256: string | null
	status: MasterStatus
	fallback?: string
}

export type Transfer = {
	files: FileChange[]
	// the decisions on photos of this site, by status
	counts: Map<PhotoMatch['status'], number>
	// photos of this site no decision names
	undecided: number
	// the published photos the owner gave no master, with their files
	publishedSkipped: string[]
}

const WITHOUT_MASTER = { masterFilename: null, masterSha256: null }

async function laterMaster(
	target: PhotoTarget,
	fallbackRoot: string | undefined,
): Promise<RowMaster> {
	const fallback = target.line?.row.fallback
	if (!fallback) return { ...WITHOUT_MASTER, status: 'later' }
	if (fallbackRoot === undefined)
		throw new Error(
			`the fallback copy of "${target.id}" needs --fallback or IMAGES_FALLBACK_ROOT`,
		)
	// an unmounted disk must not read as the copy being gone
	await assertFallbackRoot(fallbackRoot)
	const copy = await fileUnder(fallbackRoot, fallback)
	return {
		masterFilename: null,
		masterSha256: copy === undefined ? null : await fallbackCopySha256(copy, fallback),
		status: 'later',
	}
}

async function masterOf(
	match: PhotoMatch,
	target: PhotoTarget,
	fallbackRoot: string | undefined,
): Promise<RowMaster> {
	switch (match.status) {
		case 'matched':
		case 'fallback':
			return {
				masterFilename: path.posix.basename(match.file),
				masterSha256: match.sha256,
				status: match.status,
				...(match.status === 'fallback' ? { fallback: match.file } : {}),
			}
		case 'later':
			return laterMaster(target, fallbackRoot)
		case 'skip':
			return { ...WITHOUT_MASTER, status: 'excluded' }
		case 'open':
			return { ...WITHOUT_MASTER, status: 'open' }
	}
}

type Row = { value: Readonly<Record<string, unknown>>; owner: string }

// the image commands find the master of a photo without a `legacyId` by its sha256, so no other row
// may hold the same bytes, and no other such photo may point at the row
function assertOneRowPerMaster(rows: readonly Row[], sha256ByPhoto: ReadonlyMap<string, string>) {
	const conflicts = [...sha256ByPhoto].flatMap(([id, sha256]) => {
		const holders = rows.filter(({ value }) => value.masterSha256 === sha256)
		if (holders.length === 0) return []
		const sharing = [...sha256ByPhoto].filter(([, other]) => other === sha256)
		const owners = new Set([
			...holders.map(({ owner }) => owner),
			...sharing.map(([other]) => `photo "${other}"`),
		])
		return holders.length > 1 || sharing.length > 1
			? [`  - photo "${id}", sha256 ${sha256}: ${[...owners].join(', ')}`]
			: []
	})
	if (conflicts.length > 0)
		throw new Error(
			[
				'one file is the master of several photos or rows of the registry; nothing is written:',
				...conflicts,
			].join('\n'),
		)
}

// a renamed row gives its photo a new key, which must not be the key of another photo
function assertOneKeyPerTarget(targets: readonly PhotoTarget[], renamed: ReadonlySet<string>) {
	const keyOf = ({ key, id, legacyId }: PhotoTarget): string =>
		legacyId === undefined && renamed.has(id) ? `photo:${id}` : key
	const byKey = new Map<string, PhotoTarget>()
	for (const target of targets) {
		const key = keyOf(target)
		const other = byKey.get(key)
		if (other)
			throw new Error(
				`photos "${other.id}" and "${target.id}" would share the key "${key}"; nothing is written`,
			)
		byKey.set(key, target)
	}
}

function assertOneRowPerId(rows: readonly Row[], changedIds: ReadonlySet<string>): void {
	for (const id of changedIds)
		if (rows.filter(({ value }) => value.id === id).length > 1)
			throw new Error(
				`the master registry has another row with the id "${id}"; remove the row that is not of photo "${id}"`,
			)
}

export async function planTransfer(options: {
	context: CliContext
	matches: PhotoMatches
	targets: readonly PhotoTarget[]
	registry: RegistryFile
	fallbackRoot: string | undefined
}): Promise<Transfer> {
	const { context, matches, targets, registry, fallbackRoot } = options
	const matchOf = new Map(matches.photos.map((match) => [match.key, match]))
	const changed = new Map<number, Record<string, unknown>>()
	const added: Row[] = []
	const renamedRows = new Set<string>()
	const files: FileChange[] = []
	const sha256ByPhoto = new Map<string, string>()
	const counts: Transfer['counts'] = new Map()
	const publishedSkipped: string[] = []
	let undecided = 0

	for (const target of targets) {
		const { line, legacyId, photos, identity } = target
		const match = matchOf.get(target.key)
		const keptSha256 = identity?.sha256
		if (match === undefined) {
			undecided += 1
			if (keptSha256 !== undefined) sha256ByPhoto.set(target.id, keptSha256)
			continue
		}
		counts.set(match.status, (counts.get(match.status) ?? 0) + 1)
		if (match.status === 'skip')
			for (const photo of photos.filter(isPublishedPhoto))
				publishedSkipped.push(`${photo.id}: ${label(context, photo.filePath)}`)

		const master = await masterOf(match, target, fallbackRoot)
		const { masterSha256 } = master
		const [photo] = photos
		if (legacyId === undefined && line === undefined && masterSha256 === null) {
			// no row to take the master out of
			if (keptSha256 !== undefined) sha256ByPhoto.set(target.id, keptSha256)
			continue
		}
		if (line === undefined) {
			const anchor = legacyId === undefined ? { id: target.id } : { legacyId }
			added.push({ value: { ...anchor, ...master }, owner: `photo "${target.id}"` })
		} else {
			// a photo without a sha256 is found by the id of its row alone
			const isLoose = legacyId === undefined && masterSha256 === null
			const value = { ...line.value, ...(isLoose ? { id: target.id } : {}), ...master }
			if (isLoose && line.value.id !== target.id) renamedRows.add(target.id)
			if (JSON.stringify(value) !== JSON.stringify(line.value)) changed.set(line.line, value)
		}
		if (legacyId !== undefined || photo === undefined) continue
		const name = master.masterFilename ?? path.posix.basename(line?.row.fallback ?? '')
		const content = setPhotoMaster(
			photo.raw,
			masterSha256 === null ? undefined : { sha256: masterSha256, master: name },
			label(context, photo.filePath),
		)
		if (masterSha256 !== null) sha256ByPhoto.set(target.id, masterSha256)
		if (content !== photo.raw) files.push({ file: photo.filePath, content })
	}

	const targetOfLine = new Map(targets.map((target) => [target.line?.line, target]))
	const rows: Row[] = [
		...registry.lines.map(({ line, row, value }) => {
			const owner = targetOfLine.get(line)
			const name = isLegacyRegistryRow(row) ? row.legacyId : String(row.id)
			return {
				value: changed.get(line) ?? value,
				owner: owner ? `photo "${owner.id}"` : `registry row "${name}" of no photo`,
			}
		}),
		...added,
	]
	assertOneRowPerMaster(rows, sha256ByPhoto)
	assertOneKeyPerTarget(targets, renamedRows)
	assertOneRowPerId(rows, renamedRows)

	if (changed.size + added.length > 0) {
		const content = editRegistry(
			registry.raw,
			changed,
			added.map(({ value }) => value),
		)
		parseRegistry(content)
		files.push({ file: path.join(context.root, MASTERS_REGISTRY_PATH), content })
	}
	return { files, counts, undecided, publishedSkipped }
}
