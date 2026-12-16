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
	documentsWithGalleries: string[]
	documentGalleryIds: Map<string, number[]>
	aboutGalleries: number[][]
	aboutInProseIds: number[]
}

// exact-set reference for the `aboutMedia` and `documentMedia` decisions: About keeps its galleries
// and in-prose `wp-image` IDs, other documents only their gallery attachment IDs
function buildMediaIndex(
	documents: LegacyContent[],
	aboutLegacyId: string | undefined,
): MediaIndex {
	const documentsWithGalleries: string[] = []
	const documentGalleryIds = new Map<string, number[]>()
	let aboutGalleries: number[][] = []
	const aboutInProseIds = new Set<number>()
	for (const row of documents) {
		if (row.legacyId === aboutLegacyId) {
			aboutGalleries = row.galleries
				.map((gallery) => uniqueSorted(gallery.attachmentIds))
				.filter((ids) => ids.length > 0)
			const body = Object.values(row.content.value).join('\n')
			for (const match of body.matchAll(/wp-image-(\d+)/g))
				aboutInProseIds.add(Number(match[1]))
			continue
		}
		const ids = galleryIds(row)
		if (ids.length > 0) {
			documentsWithGalleries.push(row.legacyId)
			documentGalleryIds.set(row.legacyId, ids)
		}
	}
	return {
		documentsWithGalleries,
		documentGalleryIds,
		aboutGalleries,
		aboutInProseIds: [...aboutInProseIds].sort((a, b) => a - b),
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
	const localized = new RegExp(`\\.(?:${locales.join('|')})\\.md$`)
	for (const file of ownership.files) {
		const matched = /^src\/content\/(albums|photos|articles|pages|courses)\/([^/]+)$/.exec(
			file.path,
		)
		if (!matched) continue
		const id = matched[2]!
			.replace(localized, '')
			.replace(/\.md$/, '')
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
		documentsWithGalleries: media.documentsWithGalleries,
		documentGalleryIds: media.documentGalleryIds,
		aboutGalleries: media.aboutGalleries,
		aboutInProseIds: media.aboutInProseIds,
	}
}
