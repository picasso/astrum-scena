import {
	isLegacyRegistryRow,
	loadMastersRegistry,
	loadReleaseDescriptor,
	loadSiteSection,
	masterSourceOf,
	RECT_MIN_ASPECT,
} from '@picasso-ai/astrum-scena/migration'

import type { AboutGallery, DecisionInventory, RandomGallerySource } from './decisions.ts'
import { articleFormats } from './full-mapping.ts'
import { buildActivePhotoRoles } from './image-coverage.ts'
import { albumPhotoIds, imageSide, inProseAttachmentIds } from './importer.ts'
import { loadNormalizedCorpus } from './legacy-corpus.ts'
import { everyFolderPhotoIds } from './media.ts'
import type { MigrationPaths } from './paths.ts'
import type { SourceConfig } from './source-config.ts'
import {
	galleryPhotoIds,
	type LegacyContent,
	type LegacyPhoto,
	randomPoolIds,
} from './wordpress/normalize.ts'

// read-only inventory for the decision checker and review: it reads the normalized corpus, the master
// registry and the active image release, never `.env` or absolute master paths, so it runs without the
// external master pool, and never the import's ownership sidecar, so it is the same before and after
// an import

export type InventoryOptions = {
	// the About page, whose galleries and in-prose images are listed apart; without it there is none
	aboutLegacyId?: string
	// what each post format becomes, by the migration source config
	postFormats?: SourceConfig['postFormats']
	// the media library, whose folders fill a random gallery that names none
	media?: SourceConfig['media']
	// the main photo of each repeated upload of the contract, by legacy ID
	duplicateOf?: ReadonlyMap<string, string>
}

function uniqueSorted(ids: number[]): number[] {
	return [...new Set(ids)].sort((a, b) => a - b)
}

function galleryIds(row: LegacyContent): number[] {
	return uniqueSorted(row.galleries.flatMap(galleryPhotoIds))
}

// a photo without dimensions in the corpus counts as wide: the build measures it
const isWide = ({ width, height }: LegacyPhoto): boolean =>
	!width || !height || width / height >= RECT_MIN_ASPECT

export const widePhotoIds = (photos: readonly LegacyPhoto[]): Set<number> =>
	new Set(photos.filter(isWide).map((photo) => photo.wordpressId))

// what the random galleries draw from: the photos wide enough, and those of every folder for a gallery
// that names none
export type RandomPools = { wide: ReadonlySet<number>; everyFolder: readonly number[] }

// the random galleries of a text that have photos to draw from
export const randomGallerySources = (
	source: LegacyContent,
	{ wide, everyFolder }: RandomPools,
): RandomGallerySource[] =>
	source.galleries.flatMap((gallery, position) => {
		const photoIds = randomPoolIds(gallery, everyFolder)
		if (photoIds.length === 0) return []
		return [{ position, photoIds, wideIds: photoIds.filter((id) => wide.has(id)) }]
	})

const photoSides = (source: LegacyContent): Map<number, 'left' | 'right'> =>
	new Map(
		inProseAttachmentIds(source.content).flatMap((id) => {
			const side = imageSide(source.content, id)
			return side ? [[id, side] as const] : []
		}),
	)

type MediaIndex = {
	documentsWithMedia: string[]
	documentGalleryIds: Map<string, number[]>
	documentInProseIds: Map<string, number[]>
	aboutGalleries: AboutGallery[]
	aboutInProseIds: number[]
}

// exact-set reference for the `aboutMedia` and `documentMedia` decisions: About keeps its galleries
// and in-prose `wp-image` IDs, every other document its gallery and in-prose attachment IDs
function buildMediaIndex(
	documents: LegacyContent[],
	aboutLegacyId: string | undefined,
): MediaIndex {
	const documentsWithMedia: string[] = []
	const documentGalleryIds = new Map<string, number[]>()
	const documentInProseIds = new Map<string, number[]>()
	let aboutGalleries: AboutGallery[] = []
	let aboutInProseIds: number[] = []
	for (const row of documents) {
		const inProse = inProseAttachmentIds(row.content)
		if (row.legacyId === aboutLegacyId) {
			aboutGalleries = row.galleries
				.map((gallery, position) => ({
					position,
					photoIds: uniqueSorted(galleryPhotoIds(gallery)),
				}))
				.filter(({ photoIds }) => photoIds.length > 0)
			aboutInProseIds = inProse
			continue
		}
		const ids = galleryIds(row)
		if (ids.length > 0) documentGalleryIds.set(row.legacyId, ids)
		if (inProse.length > 0) documentInProseIds.set(row.legacyId, inProse)
		if (ids.length > 0 || inProse.length > 0) documentsWithMedia.push(row.legacyId)
	}
	return {
		documentsWithMedia,
		documentGalleryIds,
		documentInProseIds,
		aboutGalleries,
		aboutInProseIds,
	}
}

// a site imported as drafts before its masters are found has no registry yet
async function readRegistry(root: string): ReturnType<typeof loadMastersRegistry> {
	try {
		return await loadMastersRegistry(root)
	} catch (error) {
		const cause = (error as Error).cause as NodeJS.ErrnoException | undefined
		if (cause?.code === 'ENOENT') return []
		throw error
	}
}

// the attachments with a master, by the rule the image commands cut by
async function matchedMasters(root: string): Promise<Set<string>> {
	return new Set(
		(await readRegistry(root))
			.filter(isLegacyRegistryRow)
			.filter((row) => masterSourceOf(row) !== undefined)
			.map((row) => row.legacyId),
	)
}

export async function loadContentInventory(
	root: string,
	paths: MigrationPaths,
	{
		aboutLegacyId,
		postFormats = {},
		media: library,
		duplicateOf = new Map(),
	}: InventoryOptions = {},
): Promise<DecisionInventory> {
	const { locales, referenceLocale } = loadSiteSection(root, 'content')
	const [corpus, masterMatched] = await Promise.all([
		loadNormalizedCorpus(paths.normalized, { locales, referenceLocale }),
		matchedMasters(root),
	])
	const formats = articleFormats(corpus, { postFormats })
	const documents = [...corpus.articles, ...corpus.pages]
	const media = buildMediaIndex(documents, aboutLegacyId)
	const pools: RandomPools = {
		wide: widePhotoIds(corpus.photos),
		everyFolder: everyFolderPhotoIds({ media: library }, corpus, duplicateOf),
	}
	const legacyIds = (rows: { legacyId: string }[]) => rows.map((row) => row.legacyId)

	return {
		locales,
		albums: legacyIds(corpus.albums),
		attachments: legacyIds(corpus.photos),
		articles: legacyIds(corpus.articles),
		pages: legacyIds(corpus.pages),
		skippedArticles: new Set(formats.skipped.keys()),
		unknownFormats: formats.unknown,
		albumAttachmentIds: new Map(
			corpus.albums.map((album) => [album.legacyId, albumPhotoIds(album.galleries)]),
		),
		masterMatched,
		activePhotoRoles: buildActivePhotoRoles(loadReleaseDescriptor(root).descriptor),
		documentsWithMedia: media.documentsWithMedia,
		documentGalleryIds: media.documentGalleryIds,
		documentInProseIds: media.documentInProseIds,
		randomGalleries: new Map(
			documents.map((source) => [source.legacyId, randomGallerySources(source, pools)]),
		),
		photoSides: new Map(documents.map((source) => [source.legacyId, photoSides(source)])),
		aboutGalleries: media.aboutGalleries,
		aboutInProseIds: media.aboutInProseIds,
	}
}
