import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type { ImageConfig } from '../../lib/images/build/config.ts'
import type { PhotoManifestEntry } from '../../lib/images/manifest.ts'
import { masterSourceOf } from '../../lib/images/masters-registry.ts'
import {
	activeManifest,
	derivativeDirectories,
	findDerivative,
	releaseEntry,
} from '../images/release-plan.ts'
import { fileUnder, isNoMasterError, type MasterStore } from '../images/source-resolver.ts'
import { type PhotoRequest, photoRequestSchema } from './contract.ts'
import type { PhotoTarget } from './targets.ts'

// the request of the matching tool: each photo with a picture to compare. A photo with none is left
// out and named

type Listed = PhotoRequest['photos'][number]

// the widest file that shows the photo best: without a watermark, then not AVIF, which fewer tools read
async function findLocalCut(
	entry: PhotoManifestEntry,
	directories: readonly string[],
): Promise<string | undefined> {
	const ranked = entry.derivatives.toSorted(
		(a, b) =>
			Number(a.watermarkProfile !== 'none') - Number(b.watermarkProfile !== 'none') ||
			Number(a.format === 'avif') - Number(b.format === 'avif') ||
			b.width - a.width,
	)
	for (const derivative of ranked) {
		const file = await findDerivative(derivative, directories)
		if (file !== undefined) return file
	}
	return undefined
}

function titleOf(target: PhotoTarget): string | undefined {
	const title = (target.photos[0]?.data as { title?: unknown } | undefined)?.title
	const texts = title !== null && typeof title === 'object' ? Object.values(title) : [title]
	return texts.find((text): text is string => typeof text === 'string' && text.trim() !== '')
}

const fallbackOf = ({ line }: PhotoTarget): string | undefined => line?.row.fallback ?? undefined

const fileNameOf = (target: PhotoTarget): string | undefined => {
	const fallback = fallbackOf(target)
	return (
		target.line?.row.masterFilename ??
		target.identity?.master ??
		(fallback === undefined ? undefined : path.posix.basename(fallback))
	)
}

// a matched or excluded photo has no use for its copy, so only the others cannot do without the root
export function assertFallbackRootGiven(
	targets: readonly PhotoTarget[],
	{ fallbackRoot }: MasterStore,
): void {
	if (fallbackRoot !== undefined) return
	const waiting = targets.filter(
		(target) =>
			fallbackOf(target) !== undefined &&
			!['matched', 'excluded'].includes(target.line?.row.status ?? ''),
	)
	if (waiting.length > 0)
		throw new Error(
			`the registry names fallback copies of ${waiting.length} photos, "${waiting[0]!.id}" the first; give --fallback or IMAGES_FALLBACK_ROOT`,
		)
}

export async function buildRequest(options: {
	root: string
	project: string
	config: ImageConfig
	targets: readonly PhotoTarget[]
	masters: MasterStore
}): Promise<{ request: PhotoRequest; withoutPicture: string[] }> {
	const { root, project, config, targets, masters } = options
	const active = activeManifest(root)
	const directories = active ? await derivativeDirectories(root, config) : []

	const localCut = async ({ photos }: PhotoTarget): Promise<string | undefined> => {
		for (const { id } of photos) {
			const entry = releaseEntry(active, id)
			const file = entry && (await findLocalCut(entry, directories))
			if (file !== undefined) return file
		}
		return undefined
	}
	const masterFile = ({ line, identity }: PhotoTarget): string | undefined => {
		const sha256 = identity?.sha256 ?? (line && masterSourceOf(line.row))?.masterSha256
		return sha256 === undefined ? undefined : masters.index.pathOf(sha256)
	}

	const photos: Listed[] = []
	const withoutPicture: string[] = []
	for (const target of targets) {
		const relative = fallbackOf(target)
		const copy =
			relative === undefined || masters.fallbackRoot === undefined
				? undefined
				: await fileUnder(masters.fallbackRoot, relative).catch((error: unknown) => {
						// an unreadable copy holds up only its own photo
						if (isNoMasterError(error)) return undefined
						throw error
					})
		const image = copy ?? (await localCut(target)) ?? masterFile(target)
		if (image === undefined) {
			const isSettled = target.photos.length === 0 && target.line?.row.status === 'excluded'
			if (!isSettled) withoutPicture.push(target.id)
			continue
		}
		const title = titleOf(target)
		const fileName = fileNameOf(target)
		photos.push({
			key: target.key,
			id: target.id,
			...(title === undefined ? {} : { title }),
			...(fileName === undefined ? {} : { fileName }),
			image,
			...(copy === undefined ? {} : { fallback: relative }),
		})
	}
	const request = photoRequestSchema.parse({
		version: 1,
		project,
		...(photos.some(({ fallback }) => fallback !== undefined)
			? { fallbackRoot: masters.fallbackRoot }
			: {}),
		photos,
	})
	return { request, withoutPicture }
}

export async function packageName(root: string): Promise<string> {
	const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as {
		name?: unknown
	}
	if (typeof manifest.name !== 'string' || manifest.name === '')
		throw new Error('package.json has no "name", which names the project for the matching tool')
	return manifest.name
}
