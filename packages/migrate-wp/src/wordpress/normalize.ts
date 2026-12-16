import type { Locale } from '@picasso-ai/astrum-scena/migration'

import type { LanguageAdapter, ParseFieldResult, ParseResult } from '../language.ts'
import type { SourceConfig } from '../source-config.ts'
import type { ParsedTables, SqlRecord, SqlValue } from './mysql-dump.ts'
import { type PhpValue, tryUnserializePhp } from './php-serialize.ts'

export type LegacyTermRef = {
	id: number
	name: string
	slug: string
	taxonomy: string
}

export type GalleryRef = {
	attachmentIds: number[]
	folderIds: number[]
	tag: string | null
}

export type LegacyContent = {
	content: ParseFieldResult
	date: string
	excerpt: ParseFieldResult
	galleries: GalleryRef[]
	legacyId: string
	parentId: number
	// the slug of the album root an album is a child of; kept on the album, since a root page may be
	// skipped and so absent from the corpus
	root?: string
	slug: string
	status: string
	title: ParseFieldResult
	type: 'album' | 'article' | 'page'
	url: string
	wordpressId: number
}

export type LegacyPhoto = {
	albumIds: number[]
	alt: ParseFieldResult
	caption: ParseFieldResult
	description: ParseFieldResult
	dominantColor: string | null
	file: string | null
	height: number | null
	legacyId: string
	mimeType: string
	previewFile: string | null
	slug: string
	status: string
	terms: LegacyTermRef[]
	title: ParseFieldResult
	url: string
	width: number | null
	wordpressId: number
}

export type LegacyTaxonomy = {
	count: number
	description: ParseResult
	id: number
	meta: Record<string, string[]>
	name: ParseResult
	parentId: number
	slug: string
	taxonomy: string
}

export type NormalizedWordPress = {
	albums: LegacyContent[]
	articles: LegacyContent[]
	pages: LegacyContent[]
	photos: LegacyPhoto[]
	taxonomies: LegacyTaxonomy[]
	quality: {
		ambiguousNeutralLanguage: string[]
		brokenGalleryAttachmentIds: number[]
		brokenParents: { id: number; parentId: number }[]
		brokenTermRelationships: { objectId: number; termTaxonomyId: number }[]
		duplicateAttachmentFiles: string[]
		duplicateUrls: string[]
		foreignLanguageBlocks: string[]
		missingTranslations: { id: string; locales: Locale[] }[]
		missingAttachmentFiles: number[]
		missingClassificationRoots: string[]
		orphanPhotoIds: number[]
		skippedPages: { id: string; slug: string }[]
		unparsedAttachmentMetadata: number[]
	}
}

function stringValue(value: SqlValue | undefined): string {
	return value === null || value === undefined ? '' : String(value)
}

function numberValue(value: SqlValue | undefined): number {
	const number = Number(value)
	return Number.isFinite(number) ? number : 0
}

function parseShortcodeAttributes(raw: string): Record<string, string> {
	const attributes: Record<string, string> = {}
	for (const match of raw.matchAll(/([a-z_]+)=["']([^"']*)["']/gi)) {
		attributes[(match[1] ?? '').toLowerCase()] = match[2] ?? ''
	}
	return attributes
}

export function extractGalleryRefs(content: string): GalleryRef[] {
	return [...content.matchAll(/\[(?:gallery|slider)\b([^\]]*)\]/gi)].map((match) => {
		const attributes = parseShortcodeAttributes(match[1] ?? '')
		const parseIds = (value: string | undefined) =>
			(value ?? '')
				.split(',')
				.map(Number)
				.filter((id) => Number.isInteger(id) && id > 0)
		return {
			attachmentIds: parseIds(attributes.ids),
			folderIds: parseIds(attributes.albums),
			tag: attributes.tag || null,
		}
	})
}

function metaByPost(tables: ParsedTables): Map<number, Map<string, string[]>> {
	const result = new Map<number, Map<string, string[]>>()
	for (const row of tables.wp_postmeta) {
		const postId = numberValue(row.post_id)
		const key = stringValue(row.meta_key)
		const values = result.get(postId) ?? new Map<string, string[]>()
		values.set(key, [...(values.get(key) ?? []), stringValue(row.meta_value)])
		result.set(postId, values)
	}
	return result
}

function metaByTerm(tables: ParsedTables): Map<number, Record<string, string[]>> {
	const result = new Map<number, Record<string, string[]>>()
	for (const row of tables.wp_termmeta) {
		const termId = numberValue(row.term_id)
		const key = stringValue(row.meta_key)
		// no prototype, so a meta key such as `constructor` never reads an inherited property
		const values = result.get(termId) ?? (Object.create(null) as Record<string, string[]>)
		values[key] = [...(values[key] ?? []), stringValue(row.meta_value)]
		result.set(termId, values)
	}
	return result
}

function localizedMissing(id: string, fields: ParseResult[]): { id: string; locales: Locale[] }[] {
	const locales = [...new Set(fields.flatMap((field) => field.missing))]
	return locales.length > 0 ? [{ id, locales }] : []
}

function foreignLanguages(id: string, fields: ParseResult[]): string[] {
	return fields.some((field) => field.otherLanguages !== undefined) ? [id] : []
}

function objectValue(value: PhpValue | null, key: string): PhpValue | null {
	if (value === null || Array.isArray(value) || typeof value !== 'object') return null
	return value[key] ?? null
}

function nestedObjectValue(value: PhpValue | null, path: string[]): PhpValue | null {
	return path.reduce<PhpValue | null>((current, key) => objectValue(current, key), value)
}

// what normalize takes from the migration source config, with the language adapter it chose
export type NormalizeSource = Pick<
	SourceConfig,
	'mediaFolders' | 'roots' | 'skipPages' | 'taxonomies'
> & {
	adapter: LanguageAdapter
}

export function normalizeWordPress(
	tables: ParsedTables,
	source: NormalizeSource,
	legacyUrls: ReadonlyMap<number, string> = new Map(),
): NormalizedWordPress {
	const { adapter } = source
	const folderTaxonomy = source.mediaFolders?.taxonomy
	const posts = new Map(tables.wp_posts.map((post) => [numberValue(post.ID), post]))
	const terms = new Map(tables.wp_terms.map((term) => [numberValue(term.term_id), term]))
	const termTaxonomies = new Map(
		tables.wp_term_taxonomy.map((taxonomy) => [
			numberValue(taxonomy.term_taxonomy_id),
			taxonomy,
		]),
	)
	const postMeta = metaByPost(tables)
	const termMeta = metaByTerm(tables)
	const relations = new Map<number, LegacyTermRef[]>()
	const brokenTermRelationships: { objectId: number; termTaxonomyId: number }[] = []

	for (const relation of tables.wp_term_relationships) {
		const objectId = numberValue(relation.object_id)
		const termTaxonomyId = numberValue(relation.term_taxonomy_id)
		const taxonomy = termTaxonomies.get(termTaxonomyId)
		const term = taxonomy ? terms.get(numberValue(taxonomy.term_id)) : undefined
		if (!taxonomy || !term || !posts.has(objectId)) {
			brokenTermRelationships.push({ objectId, termTaxonomyId })
			continue
		}
		const ref: LegacyTermRef = {
			id: numberValue(term.term_id),
			name: stringValue(term.name),
			slug: stringValue(term.slug),
			taxonomy: stringValue(taxonomy.taxonomy),
		}
		relations.set(objectId, [...(relations.get(objectId) ?? []), ref])
	}

	const allPageRows = tables.wp_posts.filter(
		(post) =>
			stringValue(post.post_type) === 'page' && stringValue(post.post_status) !== 'trash',
	)
	// a root is found among every page, so a skipped root page still classifies its children
	const rootIds = (slugs: string[]): { found: Map<number, string>; missing: string[] } => {
		const found = new Map<number, string>()
		const missing: string[] = []
		for (const slug of slugs) {
			const page = allPageRows.find((post) => stringValue(post.post_name) === slug)
			if (page) found.set(numberValue(page.ID), slug)
			else missing.push(slug)
		}
		return { found, missing }
	}
	const albumRoots = rootIds(source.roots.albums.map((root) => root.page))
	const articleRoots = rootIds(source.roots.articles.map((root) => root.page))
	const skipped = new Set(source.skipPages)
	const skippedPages = allPageRows
		.filter((post) => skipped.has(stringValue(post.post_name)))
		.map((post) => ({
			id: `wp:page:${numberValue(post.ID)}`,
			slug: stringValue(post.post_name),
		}))
	const pageRows = allPageRows.filter((post) => !skipped.has(stringValue(post.post_name)))

	const toContent = (post: SqlRecord, type: LegacyContent['type']): LegacyContent => {
		const id = numberValue(post.ID)
		return {
			content: adapter.parseField(stringValue(post.post_content)),
			date: stringValue(post.post_date),
			excerpt: adapter.parseField(stringValue(post.post_excerpt)),
			galleries: extractGalleryRefs(stringValue(post.post_content)),
			legacyId: `wp:${type}:${id}`,
			parentId: numberValue(post.post_parent),
			slug: stringValue(post.post_name),
			status: stringValue(post.post_status),
			title: adapter.parseField(stringValue(post.post_title)),
			type,
			url: legacyUrls.get(id) ?? stringValue(post.guid),
			wordpressId: id,
		}
	}
	const albums = pageRows.flatMap((post) => {
		const root = albumRoots.found.get(numberValue(post.post_parent))
		return root === undefined ? [] : [{ ...toContent(post, 'album'), root }]
	})
	const pageArticles = pageRows
		.filter((post) => articleRoots.found.has(numberValue(post.post_parent)))
		.map((post) => toContent(post, 'article'))
	const postArticles = tables.wp_posts
		.filter(
			(post) =>
				stringValue(post.post_type) === 'post' &&
				!['trash', 'auto-draft'].includes(stringValue(post.post_status)),
		)
		.map((post) => toContent(post, 'article'))
	const articles = [...pageArticles, ...postArticles]
	const classifiedPageIds = new Set([...albums, ...pageArticles].map((item) => item.wordpressId))
	const pages = pageRows
		.filter((post) => !classifiedPageIds.has(numberValue(post.ID)))
		.map((post) => toContent(post, 'page'))

	const attachmentRows = tables.wp_posts.filter(
		(post) =>
			stringValue(post.post_type) === 'attachment' &&
			stringValue(post.post_mime_type).startsWith('image/'),
	)
	const attachmentIds = new Set(attachmentRows.map((post) => numberValue(post.ID)))
	const albumByPhoto = new Map<number, number[]>()
	for (const album of albums) {
		for (const gallery of album.galleries) {
			const derivedAttachmentIds = attachmentRows
				.filter((attachment) => {
					const refs = relations.get(numberValue(attachment.ID)) ?? []
					const matchesTag =
						gallery.tag !== null &&
						refs.some(
							(term) =>
								source.taxonomies.tags.includes(term.taxonomy) &&
								[term.name, term.slug].some(
									(value) => value.toLowerCase() === gallery.tag?.toLowerCase(),
								),
						)
					const matchesFolder = refs.some(
						(term) =>
							term.taxonomy === folderTaxonomy && gallery.folderIds.includes(term.id),
					)
					return matchesTag || matchesFolder
				})
				.map((attachment) => numberValue(attachment.ID))
			for (const attachmentId of [...gallery.attachmentIds, ...derivedAttachmentIds]) {
				albumByPhoto.set(attachmentId, [
					...(albumByPhoto.get(attachmentId) ?? []),
					album.wordpressId,
				])
			}
		}
	}
	const unparsedAttachmentMetadata: number[] = []
	const photos = attachmentRows.map((post): LegacyPhoto => {
		const id = numberValue(post.ID)
		const meta = postMeta.get(id) ?? new Map<string, string[]>()
		const rawMetadata = meta.get('_wp_attachment_metadata')?.[0] ?? ''
		const metadata = tryUnserializePhp(rawMetadata)
		if (rawMetadata && metadata === null) unparsedAttachmentMetadata.push(id)
		const file = meta.get('_wp_attached_file')?.[0] ?? null
		const thumbnail = nestedObjectValue(metadata, ['sizes', 'thumbnail', 'file'])
		const directory = file?.includes('/') ? file.slice(0, file.lastIndexOf('/') + 1) : ''
		return {
			albumIds: [...new Set(albumByPhoto.get(id) ?? [])],
			alt: adapter.parseField(meta.get('_wp_attachment_image_alt')?.[0] ?? ''),
			caption: adapter.parseField(stringValue(post.post_excerpt)),
			description: adapter.parseField(stringValue(post.post_content)),
			dominantColor: meta.get('mplus_dominant_color')?.[0] ?? null,
			file,
			height:
				typeof objectValue(metadata, 'height') === 'number'
					? (objectValue(metadata, 'height') as number)
					: null,
			legacyId: `wp:attachment:${id}`,
			mimeType: stringValue(post.post_mime_type),
			previewFile: typeof thumbnail === 'string' ? `${directory}${thumbnail}` : file,
			slug: stringValue(post.post_name),
			status: stringValue(post.post_status),
			terms: relations.get(id) ?? [],
			title: adapter.parseField(stringValue(post.post_title)),
			url: legacyUrls.get(id) ?? stringValue(post.guid),
			width:
				typeof objectValue(metadata, 'width') === 'number'
					? (objectValue(metadata, 'width') as number)
					: null,
			wordpressId: id,
		}
	})

	const taxonomies = tables.wp_term_taxonomy.map((taxonomy): LegacyTaxonomy => {
		const term = terms.get(numberValue(taxonomy.term_id))
		return {
			count: numberValue(taxonomy.count),
			description: adapter.parse(stringValue(taxonomy.description)),
			id: numberValue(taxonomy.term_id),
			meta: termMeta.get(numberValue(taxonomy.term_id)) ?? {},
			name: adapter.parse(stringValue(term?.name ?? '')),
			parentId: numberValue(taxonomy.parent),
			slug: stringValue(term?.slug ?? ''),
			taxonomy: stringValue(taxonomy.taxonomy),
		}
	})

	const brokenGalleryAttachmentIds = [
		...new Set(
			[...albums, ...articles, ...pages].flatMap((item) =>
				item.galleries.flatMap((gallery) =>
					gallery.attachmentIds.filter(
						(attachmentId) => !attachmentIds.has(attachmentId),
					),
				),
			),
		),
	].sort((left, right) => left - right)
	const brokenParents = tables.wp_posts
		.filter(
			(post) =>
				numberValue(post.post_parent) > 0 && !posts.has(numberValue(post.post_parent)),
		)
		.map((post) => ({ id: numberValue(post.ID), parentId: numberValue(post.post_parent) }))
	const urls = [...albums, ...articles, ...pages, ...photos]
		.map((item) => item.url)
		.filter(Boolean)
	const duplicateUrls = [...new Set(urls.filter((url, index) => urls.indexOf(url) !== index))]
	const files = photos.map((photo) => photo.file).filter((file): file is string => Boolean(file))
	const duplicateAttachmentFiles = [
		...new Set(files.filter((file, index) => files.indexOf(file) !== index)),
	]
	const missingAttachmentFiles = photos
		.filter((photo) => !photo.file)
		.map((photo) => photo.wordpressId)
	const orphanPhotoIds = photos
		.filter(
			(photo) =>
				photo.albumIds.length === 0 &&
				!photo.terms.some((term) => term.taxonomy === folderTaxonomy),
		)
		.map((photo) => photo.wordpressId)
	const ambiguousNeutralLanguage = [
		...tables.wp_posts
			.filter((post) => ['page', 'post', 'attachment'].includes(stringValue(post.post_type)))
			.filter((post) => {
				const fields = [post.post_title, post.post_excerpt, post.post_content].map(
					stringValue,
				)
				return fields.some((field) => adapter.isAmbiguous(field))
			})
			.map((post) => `wp:${stringValue(post.post_type)}:${numberValue(post.ID)}`),
		...tables.wp_postmeta
			.filter((meta) => stringValue(meta.meta_key) === '_wp_attachment_image_alt')
			.filter((meta) => adapter.isAmbiguous(stringValue(meta.meta_value)))
			.map((meta) => `wp:attachment:${numberValue(meta.post_id)}:alt`),
	]
	const missingClassificationRoots = [...albumRoots.missing, ...articleRoots.missing]
	const missingTranslations = [
		...albums.flatMap((item) =>
			localizedMissing(item.legacyId, [item.title, item.excerpt, item.content]),
		),
		...articles.flatMap((item) =>
			localizedMissing(item.legacyId, [item.title, item.excerpt, item.content]),
		),
		...pages.flatMap((item) =>
			localizedMissing(item.legacyId, [item.title, item.excerpt, item.content]),
		),
		...photos.flatMap((item) =>
			localizedMissing(item.legacyId, [item.title, item.caption, item.description, item.alt]),
		),
		...taxonomies.flatMap((item) =>
			localizedMissing(`wp:${item.taxonomy}:${item.id}`, [item.name, item.description]),
		),
	]
	const foreignLanguageBlocks = [
		...[...albums, ...articles, ...pages].flatMap((item) =>
			foreignLanguages(item.legacyId, [item.title, item.excerpt, item.content]),
		),
		...photos.flatMap((item) =>
			foreignLanguages(item.legacyId, [item.title, item.caption, item.description, item.alt]),
		),
		...taxonomies.flatMap((item) =>
			foreignLanguages(`wp:${item.taxonomy}:${item.id}`, [item.name, item.description]),
		),
	]

	return {
		albums,
		articles,
		pages,
		photos,
		taxonomies,
		quality: {
			ambiguousNeutralLanguage: [...new Set(ambiguousNeutralLanguage)],
			brokenGalleryAttachmentIds,
			brokenParents,
			brokenTermRelationships,
			duplicateAttachmentFiles,
			duplicateUrls,
			foreignLanguageBlocks: [...new Set(foreignLanguageBlocks)],
			missingTranslations,
			missingAttachmentFiles,
			missingClassificationRoots,
			orphanPhotoIds,
			skippedPages,
			unparsedAttachmentMetadata,
		},
	}
}
