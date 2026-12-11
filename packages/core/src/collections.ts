import type { CollectionConfig } from 'astro/content/config'
import { glob } from 'astro/loaders'
import { defineCollection } from 'astro:content'

import { COLLECTION_SOURCES, LOCALIZED_DOCUMENT_PATTERN } from './config/collection-sources.ts'
import { loadSiteSection } from './config/loader.ts'
import { siteRoot } from './config/site-root.ts'
import { localizedDocumentLoader } from './lib/content/localized-glob.ts'
import {
	type AlbumSchema,
	albumSchemaFor,
	articleSchema,
	legalSchema,
	pageSchema,
	type PhotoSchema,
	photoSchemaFor,
} from './lib/content/schemas.ts'
import type { courseSchema } from './modules/courses/schema.ts'
import { draftLoader } from './modules/draft-loader.ts'
import { loadDrafts } from './modules/drafts.ts'
import type { ModuleCollection } from './modules/manifest.ts'
import { enabledModules, moduleCollections } from './modules/registry.ts'

// the content collections of the core, as the site's `src/content.config.ts` gets them from
// `defineCoreCollections`
export type CoreCollections = {
	albums: CollectionConfig<AlbumSchema>
	articles: CollectionConfig<typeof articleSchema>
	legal: CollectionConfig<typeof legalSchema>
	pages: CollectionConfig<typeof pageSchema>
	photos: CollectionConfig<PhotoSchema>
}

// the collections of every module, typed for the core's own code; a build defines only those of the
// modules its lock enables
export type ModuleCollections = {
	courses: CollectionConfig<typeof courseSchema>
}

// the drafts of the site, read once when Astro loads the content config; `draft.ts` is a module, so
// reading it is asynchronous while the builder is not
const drafts = await loadDrafts(siteRoot)

// the site's `src/content.config.ts` is one line: `export const collections = defineCoreCollections()`.
// Loader bases are relative to the site root, which Astro resolves them against. The enabled modules
// come from the site's lock, so enabling one is an edit of site.yaml and
// `astrum-scena config resolve`; a draft's collections are defined while its directory is in
// `src/drafts/`, and an edit of the draft's files reloads their entries. The albums and photos have a
// text per locale of the lock's `content.locales`, and an album's category is one of its
// `content.taxonomy.categories`.
export function defineCoreCollections(): CoreCollections & ModuleCollections {
	const modules = enabledModules({ modules: loadSiteSection(siteRoot, 'modules') })
	const { locales, taxonomy } = loadSiteSection(siteRoot, 'content')
	const loaderOf = (collection: ModuleCollection) =>
		collection.source.pattern === LOCALIZED_DOCUMENT_PATTERN
			? localizedDocumentLoader(collection.source)
			: glob({ ...collection.source })
	const moduleEntries = [
		...Object.entries(moduleCollections(modules)).map(
			([name, collection]) => [name, collection, loaderOf(collection)] as const,
		),
		...drafts.flatMap((draft) =>
			Object.entries(draft.collections).map(
				([name, collection]) =>
					[
						name,
						collection,
						draftLoader(siteRoot, draft.id, loaderOf(collection)),
					] as const,
			),
		),
	].map(([name, collection, loader]) => [
		name,
		defineCollection({ loader, schema: collection.schema }),
	])
	return {
		albums: defineCollection({
			loader: glob({ ...COLLECTION_SOURCES.albums }),
			schema: albumSchemaFor(locales, taxonomy.categories),
		}),
		articles: defineCollection({
			loader: localizedDocumentLoader(COLLECTION_SOURCES.articles),
			schema: articleSchema,
		}),
		legal: defineCollection({
			loader: localizedDocumentLoader(COLLECTION_SOURCES.legal),
			schema: legalSchema,
		}),
		pages: defineCollection({
			loader: localizedDocumentLoader(COLLECTION_SOURCES.pages),
			schema: pageSchema,
		}),
		photos: defineCollection({
			loader: glob({ ...COLLECTION_SOURCES.photos }),
			schema: photoSchemaFor(locales),
		}),
		...(Object.fromEntries(moduleEntries) as ModuleCollections),
	}
}
