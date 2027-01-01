import { realpath, stat } from 'node:fs/promises'
import path from 'node:path'

import sharp, { type Metadata } from 'sharp'

import { type SourceIdentity, sourceIdentitySchema } from '../../lib/content/schemas.ts'
import type { ImageConfig } from '../../lib/images/build/config.ts'
import { planLadderWidths } from '../../lib/images/build/ladder.ts'
import {
	isLegacyRegistryRow,
	masterSourceOf,
	type RegistryRow,
} from '../../lib/images/masters-registry.ts'
import { type ExternalRoots, FALLBACK_OPTION, MASTERS_OPTION } from './external-roots.ts'
import { indexMasters, isInside, type MasterIndex, sha256File } from './master-index.ts'

// the master of a photo and its preflight: the registry row, the file with its sha256 (under the
// masters root, or the fallback copy the row names), its format and size. It writes nothing and never
// names an absolute path

const SUPPORTED_SOURCE_FORMATS = new Set(['jpeg', 'png', 'webp', 'tiff', 'avif', 'gif', 'heif'])

// the photo has no usable master now, which holds up only this photo; the caller decides what becomes
// of it
const NO_MASTER_CODES = [
	'registry-miss',
	'not-resolvable',
	'missing-master',
	'hash-drift',
	'unsupported-format',
	'undecodable',
] as const

// the data or a root is broken, which stops the command
const FATAL_CODES = ['invalid-source', 'ambiguous-master', 'path-escape'] as const

export type SourceResolveErrorCode = (typeof NO_MASTER_CODES)[number] | (typeof FATAL_CODES)[number]

export type SourceResolveError = Error & { code: SourceResolveErrorCode }

const hasCode = (error: unknown, codes: readonly string[]): error is SourceResolveError =>
	error instanceof Error && codes.includes(String((error as { code?: unknown }).code))

export const sourceResolveError = (
	code: SourceResolveErrorCode,
	message: string,
): SourceResolveError => Object.assign(new Error(message), { code })

export const isSourceResolveError = (error: unknown): error is SourceResolveError =>
	hasCode(error, [...NO_MASTER_CODES, ...FATAL_CODES])

export const isNoMasterError = (error: unknown): error is SourceResolveError =>
	hasCode(error, NO_MASTER_CODES)

// a row without a master is the owner's decision, or the lack of one yet; any other failure means a
// known master changed or is gone
export const isUndecided = (error: SourceResolveError): boolean =>
	error.code === 'not-resolvable' || error.code === 'registry-miss'

// a resolver error reads `[code] message`
export const describeError = (error: unknown): string =>
	isSourceResolveError(error)
		? `[${error.code}] ${error.message}`
		: error instanceof Error
			? error.message
			: String(error)

// a migrated photo is addressed by `legacyId`, a new one by the sha256 of its bytes
export type MasterRequest =
	{ photoId: string; legacyId: string } | { photoId: string; sha256: string }

// a photo's flat identity: `legacyId` for a migrated photo, `sha256` with `master` for a new one, or
// none yet. A mixed or unpaired identity is rejected, not silently prioritized, since the commands
// read the YAML directly, past the content collection's validation
export function photoIdentity(photoId: string, source: unknown): SourceIdentity {
	const parsed = sourceIdentitySchema.safeParse(source)
	if (!parsed.success) {
		throw sourceResolveError(
			'invalid-source',
			`content photo "${photoId}" has an invalid source (expected {legacyId} or {sha256, master})`,
		)
	}
	return parsed.data
}

export function masterRequestFromSource(photoId: string, source: unknown): MasterRequest {
	const { legacyId, sha256 } = photoIdentity(photoId, source)
	if (legacyId !== undefined) return { photoId, legacyId }
	if (sha256 !== undefined) return { photoId, sha256 }
	throw sourceResolveError(
		'not-resolvable',
		`content photo "${photoId}" has no pixel-master identity (expected {legacyId} or {sha256, master})`,
	)
}

export type ResolvedMaster = {
	photoId: string
	// only for a migrated master; a new master is identified by masterSha256
	legacyId?: string
	masterFilename: string
	masterPath: string
	masterSha256: string
	// after auto-orient (EXIF orientation 5–8 swaps width and height), so planning and the manifest
	// see the displayed size and a rotated source cannot be upscaled
	sourceWidth: number
	sourceHeight: number
	orientation: number
	// cut from a fallback copy until the archive version is found
	temporary: boolean
	warnings: string[]
	ladderWidths: number[]
}

// the roots of one run, the masters root already indexed
export type MasterStore = { index: MasterIndex; mastersRoot: string; fallbackRoot?: string }

async function assertDirectory(root: string, names: string): Promise<void> {
	const isDirectory = await stat(root).then(
		(stats) => stats.isDirectory(),
		() => false,
	)
	// an unmounted disk must not read as every master being gone
	if (!isDirectory) throw new Error(`the directory of ${names} does not exist`)
}

export const assertFallbackRoot = (root: string): Promise<void> =>
	assertDirectory(root, `${FALLBACK_OPTION} or IMAGES_FALLBACK_ROOT`)

export async function openMasterStore(roots: ExternalRoots): Promise<MasterStore> {
	const mastersNames = `${MASTERS_OPTION} or IMAGES_MASTERS_ROOT`
	await assertDirectory(roots.mastersRoot, mastersNames)
	if (roots.fallbackRoot !== undefined) await assertFallbackRoot(roots.fallbackRoot)
	try {
		return { ...roots, index: await indexMasters(roots.mastersRoot) }
	} catch (error) {
		// the message of the file system holds the absolute path
		throw new Error(`the directory of ${mastersNames} cannot be read`, { cause: error })
	}
}

export type ResolveMasterOptions = {
	masters: MasterStore
	registry: readonly RegistryRow[]
	config: ImageConfig
}

// real paths, so callers never rely on lexical ones: a symlink inside the root must not lead out of it
async function assertInsideRoot(candidate: string, root: string): Promise<void> {
	const [realCandidate, realRoot] = await Promise.all([realpath(candidate), realpath(root)])
	if (!isInside(realCandidate, realRoot)) throw pathEscape(path.basename(candidate))
}

const pathEscape = (filename: string): SourceResolveError =>
	sourceResolveError('path-escape', `resolved path for "${filename}" escapes its declared root`)

// a duplicate legacyId is an integrity error, never the first match. A sha256 addresses bytes
// uniquely, so two rows with one sha256, legacy and new rows included, are ambiguous
function findRegistryRow(request: MasterRequest, registry: readonly RegistryRow[]): RegistryRow {
	const [rows, anchor] =
		'legacyId' in request
			? [
					registry.filter(
						(row) => isLegacyRegistryRow(row) && row.legacyId === request.legacyId,
					),
					`legacyId "${request.legacyId}"`,
				]
			: [
					registry.filter((row) => row.masterSha256 === request.sha256),
					`sha256 "${request.sha256}"`,
				]
	if (rows.length > 1)
		throw sourceResolveError(
			'ambiguous-master',
			`registry has ${rows.length} rows for ${anchor} (ambiguous)`,
		)
	const [row] = rows
	if (row === undefined)
		throw sourceResolveError('registry-miss', `no registry row for ${anchor}`)
	return row
}

function findArchiveMaster(filename: string, sha256: string, index: MasterIndex): string {
	const found = index.pathOf(sha256)
	if (found !== undefined) return found
	if (index.hasEscapingLink(filename)) throw pathEscape(filename)
	throw index.hasFilename(filename)
		? sourceResolveError(
				'hash-drift',
				`master file "${filename}" changed: no file under the masters root has the sha256 of the registry`,
			)
		: sourceResolveError('missing-master', `master file "${filename}" not found by its sha256`)
}

// the file at a path relative to its root, undefined when there is none; a file that may be there but
// cannot be read is an error
export async function fileUnder(root: string, relativePath: string): Promise<string | undefined> {
	const file = path.join(root, relativePath)
	const isFile = await stat(file).then(
		(stats) => stats.isFile(),
		(cause: NodeJS.ErrnoException) => {
			if (cause.code === 'ENOENT' || cause.code === 'ENOTDIR') return false
			throw Object.assign(
				sourceResolveError('missing-master', `file "${relativePath}" cannot be read`),
				{ cause },
			)
		},
	)
	if (!isFile) return undefined
	await assertInsideRoot(file, root)
	return file
}

export const fallbackCopySha256 = (file: string, relativePath: string): Promise<string> =>
	sha256File(file).catch((cause: unknown) => {
		throw Object.assign(
			sourceResolveError('missing-master', `fallback copy "${relativePath}" cannot be read`),
			{ cause },
		)
	})

async function findFallbackCopy(
	relativePath: string,
	sha256: string,
	fallbackRoot: string | undefined,
): Promise<string> {
	if (fallbackRoot === undefined)
		throw sourceResolveError(
			'missing-master',
			`fallback copy "${relativePath}" needs ${FALLBACK_OPTION} or IMAGES_FALLBACK_ROOT`,
		)
	const file = await fileUnder(fallbackRoot, relativePath)
	if (file === undefined)
		throw sourceResolveError('missing-master', `fallback copy "${relativePath}" not found`)
	if ((await fallbackCopySha256(file, relativePath)) !== sha256)
		throw sourceResolveError(
			'hash-drift',
			`sha256 of the fallback copy "${relativePath}" does not match the registry`,
		)
	return file
}

export async function resolveMaster(
	request: MasterRequest,
	options: ResolveMasterOptions,
): Promise<ResolvedMaster> {
	const { masters, registry, config } = options
	const row = findRegistryRow(request, registry)
	const source = masterSourceOf(row)
	if (source === undefined)
		throw sourceResolveError(
			'not-resolvable',
			`the registry row has no master (status ${row.status ?? 'none'})`,
		)
	const { masterSha256 } = source
	const masterFilename =
		source.from === 'archive' ? source.masterFilename : path.posix.basename(source.fallback)
	const masterPath =
		source.from === 'archive'
			? findArchiveMaster(masterFilename, masterSha256, masters.index)
			: await findFallbackCopy(source.fallback, masterSha256, masters.fallbackRoot)

	let metadata: Metadata
	try {
		metadata = await sharp(masterPath).metadata()
	} catch {
		throw sourceResolveError('undecodable', `source "${masterFilename}" could not be decoded`)
	}
	if (!metadata.format || !SUPPORTED_SOURCE_FORMATS.has(metadata.format)) {
		throw sourceResolveError(
			'unsupported-format',
			`source "${masterFilename}" has unsupported format`,
		)
	}
	if (!metadata.width || !metadata.height) {
		throw sourceResolveError(
			'undecodable',
			`source "${masterFilename}" has no readable dimensions`,
		)
	}

	// EXIF orientation 5–8 rotates by 90°; planning and the manifest use the displayed size
	const orientation = metadata.orientation ?? 1
	const swapAxes = orientation >= 5 && orientation <= 8
	const sourceWidth = swapAxes ? metadata.height : metadata.width
	const sourceHeight = swapAxes ? metadata.width : metadata.height
	const plan = planLadderWidths(config, sourceWidth, sourceHeight)

	return {
		photoId: request.photoId,
		...('legacyId' in request ? { legacyId: request.legacyId } : {}),
		masterFilename,
		masterPath,
		masterSha256,
		sourceWidth,
		sourceHeight,
		orientation,
		temporary: row.status === 'later',
		warnings: plan.warnings,
		ladderWidths: plan.widths,
	}
}
