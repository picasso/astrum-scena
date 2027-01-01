import { readdir, stat } from 'node:fs/promises'
import path from 'node:path'

import { computeConfigDigest, type ImageConfig } from '../../lib/images/build/config.ts'
import type { Derivative, Manifest, PhotoManifestEntry } from '../../lib/images/manifest.ts'
import type { RegistryRow } from '../../lib/images/masters-registry.ts'
import {
	IMAGE_RELEASES_RELATIVE_PATH,
	loadReleaseDescriptor,
	RELEASE_DESCRIPTOR_RELATIVE_PATH,
} from '../../lib/images/release.ts'
import { mediaDirectory } from '../image-files.ts'
import { type ContentPhoto, isPublishedPhoto } from './content-photos.ts'
import { sha256File } from './master-index.ts'
import {
	describeError,
	isNoMasterError,
	isUndecided,
	masterRequestFromSource,
	type MasterStore,
	type ResolvedMaster,
	resolveMaster,
} from './source-resolver.ts'

// decides, before anything is encoded or written, what a new release does with each photo: encodes it,
// takes its files from the active release, or leaves it out. A photo without a master holds up the
// release only when the site cannot do without it

export const IDENTIFY_COMMAND = 'pnpm photos:identify'

export type CarriedFile = { objectKey: string; source: string }

export type PhotoPlan = { photo: ContentPhoto } & (
	| { action: 'encode'; master: ResolvedMaster }
	// the master is the one the active release was cut from
	| { action: 'reuse'; master: ResolvedMaster; entry: PhotoManifestEntry; files: CarriedFile[] }
	// the master changed or is gone, so the photo keeps the files of the active release
	| { action: 'keep'; reason: string; entry: PhotoManifestEntry; files: CarriedFile[] }
	| { action: 'skip'; reason: string }
)

// undefined on a site that has activated no release yet
export function activeManifest(root: string): Manifest | undefined {
	try {
		const { descriptor } = loadReleaseDescriptor(root)
		return descriptor.active ? descriptor.manifest : undefined
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
		throw new Error(
			`cannot load current image descriptor at ${RELEASE_DESCRIPTOR_RELATIVE_PATH} — ${(error as Error).message}`,
			{ cause: error },
		)
	}
}

// own keys only: `constructor` is a valid photo id
export const releaseEntry = (
	manifest: Manifest | undefined,
	photoId: string,
): PhotoManifestEntry | undefined =>
	manifest && Object.hasOwn(manifest.photos, photoId) ? manifest.photos[photoId] : undefined

// where files of the active release may lie locally: any cache release, since a key names its bytes,
// and the media directory of a site that serves its images itself
export async function derivativeDirectories(root: string, config: ImageConfig): Promise<string[]> {
	const releases = path.join(root, IMAGE_RELEASES_RELATIVE_PATH)
	const entries = await readdir(releases, { withFileTypes: true }).catch(() => [])
	return [
		...entries
			.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
			.map((entry) => path.join(releases, entry.name))
			.sort()
			.reverse(),
		...(config.publicPath === undefined ? [] : [mediaDirectory(root, config.publicPath)]),
	]
}

async function hasBytes(file: string, byteSize: number, sha256: string): Promise<boolean> {
	try {
		const stats = await stat(file)
		return stats.isFile() && stats.size === byteSize && (await sha256File(file)) === sha256
	} catch {
		return false
	}
}

// an intact local copy of a derivative
export async function findDerivative(
	{ objectKey, byteSize, sha256 }: Derivative,
	directories: readonly string[],
): Promise<string | undefined> {
	for (const directory of directories) {
		const candidate = path.join(directory, objectKey)
		if (await hasBytes(candidate, byteSize, sha256)) return candidate
	}
	return undefined
}

// every file of the entry with its bytes verified, or undefined when one has no intact local copy
async function findCarriedFiles(
	entry: PhotoManifestEntry,
	directories: readonly string[],
): Promise<CarriedFile[] | undefined> {
	const files: CarriedFile[] = []
	for (const derivative of entry.derivatives) {
		const source = await findDerivative(derivative, directories)
		if (source === undefined) return undefined
		files.push({ objectKey: derivative.objectKey, source })
	}
	return files
}

const listed = (title: string, lines: readonly string[]): string[] =>
	lines.length === 0 ? [] : [title, ...lines.map((line) => `  - ${line}`)]

export async function planRelease(options: {
	root: string
	config: ImageConfig
	photos: readonly ContentPhoto[]
	registry: readonly RegistryRow[]
	masters: MasterStore
	rebuild: boolean
}): Promise<PhotoPlan[]> {
	const { root, config, photos, registry, masters, rebuild } = options
	const active = activeManifest(root)
	const isSameConfig = active?.configDigest === computeConfigDigest(config)
	const directories = active && isSameConfig ? await derivativeDirectories(root, config) : []

	const plans: PhotoPlan[] = []
	const notCarried: string[] = []
	const withoutPicture: string[] = []
	for (const photo of photos) {
		const entry = releaseEntry(active, photo.id)
		let master: ResolvedMaster
		try {
			master = await resolveMaster(masterRequestFromSource(photo.id, photo.data), {
				masters,
				registry,
				config,
			})
		} catch (error) {
			if (!isNoMasterError(error)) throw error
			const reason = describeError(error)
			const isPublished = isPublishedPhoto(photo)
			if (!isPublished && (entry === undefined || isUndecided(error))) {
				plans.push({ photo, action: 'skip', reason })
			} else if (entry === undefined) {
				withoutPicture.push(`${photo.id}: ${reason}`)
			} else {
				const files = isSameConfig ? await findCarriedFiles(entry, directories) : undefined
				const notKept = `${reason}; ${
					isSameConfig
						? 'its files of the active release are not on this machine'
						: 'the image settings changed since the active release'
				}`
				if (files) plans.push({ photo, action: 'keep', reason, entry, files })
				else if (isPublished) notCarried.push(`${photo.id}: ${notKept}`)
				else plans.push({ photo, action: 'skip', reason: notKept })
			}
			continue
		}
		const files =
			!rebuild && isSameConfig && entry?.masterSha256 === master.masterSha256
				? await findCarriedFiles(entry, directories)
				: undefined
		plans.push(
			entry && files
				? { photo, action: 'reuse', master, entry, files }
				: { photo, action: 'encode', master },
		)
	}

	if (notCarried.length + withoutPicture.length > 0)
		throw new Error(
			[
				`no release is cut; run ${IDENTIFY_COMMAND} for these photos`,
				...listed(
					'the master changed or is gone, and the files of the active release cannot be kept:',
					notCarried,
				),
				...listed('published without a picture:', withoutPicture),
			].join('\n'),
		)
	if (plans.every(({ action }) => action === 'skip'))
		throw new Error(
			[
				'no photo to cut',
				...listed(
					'drafts without a master:',
					plans.flatMap((plan) =>
						plan.action === 'skip' ? [`${plan.photo.id}: ${plan.reason}`] : [],
					),
				),
			].join('\n'),
		)
	return plans
}
