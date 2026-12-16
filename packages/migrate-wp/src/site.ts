import {
	albumSchemaFor,
	type ContentSnapshot,
	loadSiteSection,
	loadTaxonomyConfig,
	type Locale,
	photoSchemaFor,
} from '@picasso-ai/astrum-scena/migration'

import type { SiteLanguages } from './language.ts'

// what the importer needs to know of the site it writes into: its locales, which of them carries the
// reference fields, and the album categories its taxonomy declares. The content schemas are built
// from them, as the core builds them for the site

export type ImportSite = {
	locales: readonly Locale[]
	referenceLocale: Locale
	categories: readonly string[]
}

// the taxonomy dictionaries a candidate snapshot carries unchanged
export type SiteTaxonomy = Pick<ContentSnapshot, 'categories' | 'dimensions' | 'places' | 'tags'>

export type AlbumData = ContentSnapshot['albums'][number]['data']
export type PhotoData = ContentSnapshot['photos'][number]['data']
export type ArticleData = ContentSnapshot['articles'][number]['data']
export type PageData = ContentSnapshot['pages'][number]['data']
export type CourseData = ContentSnapshot['courses'][number]['data']

export const albumSchema = (site: ImportSite) => albumSchemaFor(site.locales, site.categories)

export const photoSchema = (site: ImportSite) => photoSchemaFor(site.locales)

// the locales of the site, from its lock alone
export function loadSiteLanguages(root: string): SiteLanguages {
	const { locales, referenceLocale } = loadSiteSection(root, 'content')
	return { locales, referenceLocale }
}

export async function loadImportSite(
	root: string,
): Promise<{ site: ImportSite; taxonomy: SiteTaxonomy }> {
	const content = loadSiteSection(root, 'content')
	const taxonomy = await loadTaxonomyConfig(root)
	return {
		site: {
			locales: content.locales,
			referenceLocale: content.referenceLocale,
			categories: taxonomy.categories.map((category) => category.id),
		},
		taxonomy,
	}
}
