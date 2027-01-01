import path from 'node:path'

import { type ImageConfig, loadImageConfig } from '../../lib/images/build/config.ts'
import type { Manifest } from '../../lib/images/manifest.ts'
import { masterSourceOf, type RegistryRow } from '../../lib/images/masters-registry.ts'
import type { CliContext } from '../context.ts'
import { openMasters, siteRelative } from '../images/commands/image-command.ts'
import { isPublishedPhoto } from '../images/content-photos.ts'
import { resolveExternalRoots } from '../images/external-roots.ts'
import { activeManifest, releaseEntry } from '../images/release-plan.ts'
import {
	describeError,
	fileUnder,
	isNoMasterError,
	isUndecided,
	masterRequestFromSource,
	type MasterStore,
	resolveMaster,
} from '../images/source-resolver.ts'
import { loadPhotoMatches, type PhotoMatch } from './contract.ts'
import { readRegistryFile } from './registry-file.ts'
import { type PhotoTarget, photoTargets, readPhotos } from './targets.ts'

// the photos that still wait for the owner, as `photos identify`, `photos pending` and `images build`
// print them. The list is advisory: what keeps it from being complete is a warning, never an error

type Group = 'temporary' | 'changed' | 'withoutPicture'

const TITLES: Record<Group, string> = {
	temporary: 'temporary, cut from a fallback copy:',
	changed: 'the master changed or is gone:',
	withoutPicture: 'without a picture:',
}

export type Pending = { lines: string[]; isComplete: boolean }

type Sources = {
	// undefined when a root cannot be read: then no master is checked against its file
	masters: MasterStore | undefined
	registry: readonly RegistryRow[]
	config: ImageConfig
	active: Manifest | undefined
}

const NO_MASTERS: MasterStore = {
	mastersRoot: '',
	index: {
		pathOf: () => undefined,
		hasFilename: () => false,
		hasEscapingLink: () => false,
		unreadable: [],
	},
}

async function isWebVersionReady(waitsFor: string, { mastersRoot }: MasterStore): Promise<boolean> {
	const { dir, name } = path.posix.parse(waitsFor)
	const found = await fileUnder(mastersRoot, path.posix.join(dir, `${name}.jpg`)).catch(
		() => undefined,
	)
	return found !== undefined
}

async function notes(
	match: PhotoMatch | undefined,
	masters: MasterStore | undefined,
): Promise<string[]> {
	const { hint, waitsFor } = match ?? {}
	return [
		...(hint ? [hint] : []),
		...(waitsFor
			? [
					`waits for ${waitsFor}`,
					...(masters && (await isWebVersionReady(waitsFor, masters))
						? ['web version ready']
						: []),
				]
			: []),
	]
}

type Subject = { id: string; data: unknown; isImported: boolean; isPublished: boolean }

const subjectsOf = ({ id, legacyId, photos }: PhotoTarget): Subject[] =>
	photos.length === 0
		? [{ id, data: { legacyId }, isImported: false, isPublished: false }]
		: photos.map((photo) => ({
				id: photo.id,
				data: photo.data,
				isImported: true,
				isPublished: isPublishedPhoto(photo),
			}))

const isRootMissing = (row: RegistryRow, masters: MasterStore | undefined): boolean => {
	const source = masterSourceOf(row)
	if (source === undefined) return false
	return (
		masters === undefined || (source.from === 'fallback' && masters.fallbackRoot === undefined)
	)
}

async function groupOf(
	subject: Subject,
	row: RegistryRow | undefined,
	sources: Sources,
): Promise<{ group: Group; reason?: string } | undefined> {
	const { id, data, isImported, isPublished } = subject
	const { masters, registry, config } = sources
	const status = row?.status
	try {
		const request = masterRequestFromSource(id, data)
		if (row && isRootMissing(row, masters))
			return status === 'later' ? { group: 'temporary' } : undefined
		const master = await resolveMaster(request, {
			masters: masters ?? NO_MASTERS,
			registry,
			config,
		})
		return master.temporary ? { group: 'temporary' } : undefined
	} catch (error) {
		if (!isNoMasterError(error)) throw error
		const reason = describeError(error)
		if (!isUndecided(error)) return { group: 'changed', reason }
		// the owner left the draft without a master, or has not come to a photo not imported yet
		if (!isPublished && status === 'excluded') return undefined
		if (!isImported && status !== 'later') return undefined
		// the site shows what the active release holds
		const isShown = isPublished && releaseEntry(sources.active, id) !== undefined
		return { group: isShown ? 'changed' : 'withoutPicture', reason }
	}
}

async function openOrWarn(
	context: CliContext,
	warn: (message: string) => void,
): Promise<MasterStore | undefined> {
	try {
		return await openMasters(context, resolveExternalRoots(context))
	} catch (error) {
		warn(`the masters are not checked; ${describeError(error)}`)
		return undefined
	}
}

async function collect(
	context: CliContext,
	opened: MasterStore | undefined,
	warn: (message: string) => void,
): Promise<string[]> {
	const { root } = context
	const registry = await readRegistryFile(root)
	const targets = photoTargets(readPhotos(root), registry.lines)
	const matches = await loadPhotoMatches(root).catch((error: unknown) => {
		warn(describeError(error))
		return undefined
	})
	const matchOf = new Map(matches?.photos.map((match) => [match.key, match]))
	const masters = opened ?? (await openOrWarn(context, warn))
	if (masters && targets.some(({ line }) => line && isRootMissing(line.row, masters)))
		warn('the fallback copies are not checked; missing: --fallback or IMAGES_FALLBACK_ROOT')
	const sources: Sources = {
		masters,
		registry: registry.lines.map(({ row }) => row),
		config: loadImageConfig(root),
		active: activeManifest(root),
	}

	const groups: Record<Group, string[]> = { temporary: [], changed: [], withoutPicture: [] }
	for (const target of targets)
		for (const subject of subjectsOf(target))
			try {
				const found = await groupOf(subject, target.line?.row, sources)
				if (found === undefined) continue
				const details = [
					...(found.reason === undefined ? [] : [found.reason]),
					...(await notes(matchOf.get(target.key), sources.masters)),
				]
				groups[found.group].push(
					details.length === 0 ? subject.id : `${subject.id}: ${details.join('; ')}`,
				)
			} catch (error) {
				warn(`${subject.id}: ${describeError(error)}`)
			}
	return (Object.keys(TITLES) as Group[]).flatMap((group) =>
		groups[group].length === 0
			? []
			: [`  ${TITLES[group]}`, ...groups[group].map((line) => `    ${line}`)],
	)
}

// the masters root may be open already; its index is the slow part
export async function pendingPhotos(context: CliContext, masters?: MasterStore): Promise<Pending> {
	let isComplete = true
	const warn = (message: string) => {
		isComplete = false
		context.err(`warn  ${siteRelative(context, message)}`)
	}
	try {
		return { lines: await collect(context, masters, warn), isComplete }
	} catch (error) {
		warn(describeError(error))
		return { lines: [], isComplete }
	}
}
