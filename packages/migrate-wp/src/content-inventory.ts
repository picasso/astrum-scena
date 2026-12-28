import {
	isLegacyRegistryRow,
	loadMastersRegistry,
	loadReleaseDescriptor,
	loadSiteSection,
} from '@picasso-ai/astrum-scena/migration'

import type { AboutGallery, DecisionInventory } from './decisions.ts'
import { buildActivePhotoRoles } from './image-coverage.ts'
import { inProseAttachmentIds } from './importer.ts'
import { loadNormalizedCorpus } from './legacy-corpus.ts'
import type { MigrationPaths } from './paths.ts'
import { galleryPhotoIds, type LegacyContent } from './wordpress/normalize.ts'

// read-only inventory for the decision checker and review: it reads the normalized corpus, the master
// registry and the active image release, never `.env` or absolute master paths, so it runs without the
// external master pool, and never the import's ownership sidecar, so it is the same before and after
// an import

export type InventoryOptions = {
	// the About page, whose galleries and in-prose images are listed apart; without it there is none
	aboutLegacyId?: string
}

function uniqueSorted(ids: number[]): number[] {
	return [...new Set(ids)].sort((a, b) => a - b)
}

function galleryIds(row: LegacyContent): number[] {
	return uniqueSorted(row.galleries.flatMap(galleryPhotoIds))
}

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

export async function loadContentInventory(
	root: string,
	paths: MigrationPaths,
	{ aboutLegacyId }: InventoryOptions = {},
): Promise<DecisionInventory> {
	const { locales, referenceLocale } = loadSiteSection(root, 'content')
	const [corpus, registry] = await Promise.all([
		loadNormalizedCorpus(paths.normalized, { locales, referenceLocale }),
		loadMastersRegistry(root),
	])
	const masterMatched = new Set(
		registry
			.filter(isLegacyRegistryRow)
			.filter((row) => row.status !== 'excluded')
			.map((row) => row.legacyId),
	)
	const media = buildMediaIndex([...corpus.articles, ...corpus.pages], aboutLegacyId)
	const legacyIds = (rows: { legacyId: string }[]) => rows.map((row) => row.legacyId)

	return {
		albums: legacyIds(corpus.albums),
		attachments: legacyIds(corpus.photos),
		articles: legacyIds(corpus.articles),
		pages: legacyIds(corpus.pages),
		masterMatched,
		activePhotoRoles: buildActivePhotoRoles(loadReleaseDescriptor(root).descriptor),
		documentsWithMedia: media.documentsWithMedia,
		documentGalleryIds: media.documentGalleryIds,
		documentInProseIds: media.documentInProseIds,
		aboutGalleries: media.aboutGalleries,
		aboutInProseIds: media.aboutInProseIds,
	}
}
