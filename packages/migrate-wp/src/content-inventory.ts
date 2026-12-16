import { readFile } from 'node:fs/promises'

import {
	isLegacyRegistryRow,
	loadMastersRegistry,
	loadReleaseDescriptor,
	loadSiteSection,
	type Locale,
} from '@picasso-ai/astrum-scena/migration'

import type { DecisionInventory } from './decisions.ts'
import { buildActivePhotoRoles } from './image-coverage.ts'
import { inProseAttachmentIds } from './importer.ts'
import { loadNormalizedCorpus } from './legacy-corpus.ts'
import { dataFile, type MigrationPaths } from './paths.ts'
import type { LegacyContent } from './wordpress/normalize.ts'

// read-only inventory for the decision checker and review: it reads the normalized corpus, the master
// registry, the import's ownership sidecar and the active image release, never `.env` or absolute
// master paths, so it runs without the external master pool

// the master pool lives outside Git, so the reconciled count of unmatched masters is pinned: the
// default is that of the first migrated site, and the decision contract's `extraMasters.count` is
// checked against it
export const EXTRA_MASTERS_COUNT = 34

export type InventoryOptions = {
	// the About page, whose galleries and in-prose images are listed apart; without it there is none
	aboutLegacyId?: string
	extraMastersCount?: number
}

function uniqueSorted(ids: number[]): number[] {
	return [...new Set(ids)].sort((a, b) => a - b)
}

function galleryIds(row: LegacyContent): number[] {
	return uniqueSorted(row.galleries.flatMap((gallery) => gallery.attachmentIds))
}

type MediaIndex = {
	documentsWithMedia: string[]
	documentGalleryIds: Map<string, number[]>
	documentInProseIds: Map<string, number[]>
	aboutGalleries: number[][]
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
	let aboutGalleries: number[][] = []
	let aboutInProseIds: number[] = []
	for (const row of documents) {
		const inProse = inProseAttachmentIds(row.content)
		if (row.legacyId === aboutLegacyId) {
			aboutGalleries = row.galleries
				.map((gallery) => uniqueSorted(gallery.attachmentIds))
				.filter((ids) => ids.length > 0)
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

type OwnershipFile = {
	files: { path: string }[]
}

// the canonical ids the import owns; before the first import there is no sidecar and nothing is owned
async function importedCanonicalIds(
	paths: MigrationPaths,
	locales: readonly Locale[],
): Promise<Set<string>> {
	let raw: string
	try {
		raw = await readFile(dataFile(paths, 'ownership'), 'utf8')
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Set()
		throw error
	}
	const ownership = JSON.parse(raw) as OwnershipFile
	const imported = new Set<string>()
	const localized = new RegExp(`\\.(?:${locales.join('|')})\\.mdx?$`)
	for (const file of ownership.files) {
		const matched = /^src\/content\/(albums|photos|articles|pages|courses)\/([^/]+)$/.exec(
			file.path,
		)
		if (!matched) continue
		const id = matched[2]!
			.replace(localized, '')
			.replace(/\.mdx?$/, '')
			.replace(/\.ya?ml$/, '')
		imported.add(`${matched[1]}/${id}`)
	}
	return imported
}

export async function loadContentInventory(
	root: string,
	paths: MigrationPaths,
	{ aboutLegacyId, extraMastersCount = EXTRA_MASTERS_COUNT }: InventoryOptions = {},
): Promise<DecisionInventory> {
	const { locales, referenceLocale } = loadSiteSection(root, 'content')
	const [corpus, registry, importedCanonical] = await Promise.all([
		loadNormalizedCorpus(paths.normalized, { locales, referenceLocale }),
		loadMastersRegistry(root),
		importedCanonicalIds(paths, locales),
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
		extraMastersCount,
		importedCanonical,
		activePhotoRoles: buildActivePhotoRoles(loadReleaseDescriptor(root).descriptor),
		documentsWithMedia: media.documentsWithMedia,
		documentGalleryIds: media.documentGalleryIds,
		documentInProseIds: media.documentInProseIds,
		aboutGalleries: media.aboutGalleries,
		aboutInProseIds: media.aboutInProseIds,
	}
}
