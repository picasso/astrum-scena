import {
	articleSchema,
	type ContentEntry,
	type ContentSnapshot,
	extractLegacyLinks,
	isoDateSchema,
	kebabIdSchema,
	type LegacyLinkDiagnostic,
	type LegacyLinkOccurrence,
	type LegacyLinkSyntax,
	pageSchema,
	partialCapturedAtSchema,
	protectLegacyLinks,
} from '@picasso-ai/astrum-scena/migration'
import { z } from 'astro/zod'

import { attachmentLegacyId } from './decisions.ts'
import {
	countLetters,
	isUntranslated,
	type LocalizedValue,
	type ParseResult,
	type SiteLanguages,
	translatedLocales,
	untranslatedLetters,
} from './language.ts'
import type { NormalizedCorpus } from './legacy-corpus.ts'
import { folderTaxonomy } from './media.ts'
import {
	type AlbumData,
	albumSchema,
	type ArticleData,
	type CourseData,
	type ImportSite,
	type PageData,
	type PhotoData,
	photoSchema,
	type SiteTaxonomy,
} from './site.ts'
import type { SourceConfig } from './source-config.ts'
import {
	galleryPhotoIds,
	type GalleryRef,
	type LegacyContent,
	type LegacyPhoto,
	parseShortcodeAttributes,
} from './wordpress/normalize.ts'

// the import mapping turns the legacy corpus into a candidate snapshot of the site's content. The
// mapping is derived from the migration data (see full-mapping.ts) and validated strictly here, so a
// self-contradictory mapping fails before anything is built

const publicationStatusSchema = z.literal('published').optional()
// an explicit editorial decision to drop the body of these translated locales until a real
// translation exists; title and excerpt stay legacy text and still go through the publish gate
const omittedBodiesSchema = z.array(z.string().min(1)).min(1).optional()
// the owner-approved translation of a translated locale, by locale: it replaces the legacy title,
// excerpt and body of that locale before the publish gate sees them
const approvedTextSchema = z
	.object({ title: z.string(), excerpt: z.string().optional(), body: z.string() })
	.strict()
const approvedTranslationsSchema = z.record(z.string(), approvedTextSchema).optional()

// a photo put back into a document: before the first block of each locale whose text holds the anchor of
// that locale; a locale without an anchor shows no image
const restoreSchema = z
	.object({
		photoId: kebabIdSchema,
		// the attachment it was inline as, more than one when the text shows a photo by its duplicates too
		attachmentIds: z.array(z.number().int().positive()).min(1).optional(),
		placement: z.record(z.string(), z.string().min(1)),
		// the side the text wraps it from; the left one, the block's own, is left out
		position: z.literal('right').optional(),
	})
	.strict()

export type Restore = z.infer<typeof restoreSchema>

// a random gallery put back into a document as the core's one: `position` counts the galleries of the
// legacy text from 0, `photoIds` is the pool it draws from
const randomGallerySchema = z
	.object({
		position: z.number().int().nonnegative(),
		photoIds: z.array(kebabIdSchema).min(1),
		randomCount: z.number().int().positive(),
		placement: z.record(z.string(), z.string().min(1)),
	})
	.strict()

export type RandomGallery = z.infer<typeof randomGallerySchema>
const randomGalleriesSchema = z.array(randomGallerySchema).min(1).optional()

// the restored photos stand as blocks of the core, which make the document an MDX one
const restoresSchema = z.array(restoreSchema).min(1).optional()

const ARTICLE_LEGACY_PREFIX = 'wp:article:'
const PAGE_LEGACY_PREFIX = 'wp:page:'

function assertArticleSource(legacyId: string, context: z.RefinementCtx): void {
	if (legacyId.startsWith(ARTICLE_LEGACY_PREFIX)) return
	context.addIssue({
		code: 'custom',
		message: `Article source requires a "${ARTICLE_LEGACY_PREFIX}" legacyId`,
		path: ['legacyId'],
	})
}

const mappingSchema = z
	.object({
		version: z.literal(1),
		albums: z.array(
			z
				.object({
					legacyId: z.string(),
					id: kebabIdSchema,
					// one of the site's categories, which the album schema checks
					category: z.string().min(1),
					legacyCoverPhotoId: z.number().int().positive(),
					coverProvenance: z.literal('legacy-gallery-first'),
					// the photos of every gallery of the album in order, each at its first one,
					// a duplicate as the photo it repeats
					photoIds: z.array(z.number().int().positive()).min(1),
					// the photos its galleries name and the corpus lacks, which it goes without
					missingPhotoIds: z.array(z.number().int().positive()).min(1).optional(),
					status: publicationStatusSchema,
				})
				.strict(),
		),
		albumDrops: z.array(
			z.object({ legacyId: z.string(), reason: z.literal('dynamic-recent') }).strict(),
		),
		photos: z.array(
			z
				.object({
					legacyId: z.string(),
					id: kebabIdSchema,
					placeId: kebabIdSchema.optional(),
					// owner-approved and deliberately coarse (YYYY or YYYY-MM) for privacy
					capturedAt: partialCapturedAtSchema.optional(),
					omittedAlbumIds: z.array(z.number().int().positive()).optional(),
					status: publicationStatusSchema,
					publishedAt: isoDateSchema.optional(),
					colorMode: z.enum(['color', 'black-and-white']).optional(),
					favorite: z.boolean().optional(),
					// derived from a legacy private media folder (ADR-0010): such a photo is
					// imported and embeddable but not listed. Only the full-corpus mapping sets it
					unlisted: z.boolean().optional(),
				})
				.strict()
				.superRefine((value, context) => {
					if (value.status === 'published' && !value.publishedAt) {
						context.addIssue({
							code: 'custom',
							message: 'Published photo mapping requires publishedAt',
							path: ['publishedAt'],
						})
					}
					if (value.status === 'published' && !value.colorMode) {
						context.addIssue({
							code: 'custom',
							message: 'Published photo mapping requires colorMode',
							path: ['colorMode'],
						})
					}
					if (!value.status && (value.publishedAt || value.colorMode)) {
						context.addIssue({
							code: 'custom',
							message: 'Photo publication fields require explicit status: published',
							path: ['status'],
						})
					}
				}),
		),
		// the attachments shown as the photo of another one
		photoDuplicates: z
			.array(
				z
					.object({
						attachmentId: z.number().int().positive(),
						duplicateOf: z.number().int().positive(),
					})
					.strict(),
			)
			.min(1)
			.optional(),
		documents: z
			.object({
				articles: z.array(
					z
						.object({
							legacyId: z.string(),
							translationKey: kebabIdSchema,
							slug: kebabIdSchema,
							status: publicationStatusSchema,
							publishedAt: isoDateSchema.optional(),
							omittedBodies: omittedBodiesSchema,
							approvedTranslations: approvedTranslationsSchema,
							restores: restoresSchema,
							randomGalleries: randomGalleriesSchema,
						})
						.strict()
						.superRefine((value, context) => {
							if (value.status === 'published' && !value.publishedAt) {
								context.addIssue({
									code: 'custom',
									message: 'Published article mapping requires publishedAt',
									path: ['publishedAt'],
								})
							}
							if (!value.status && value.publishedAt) {
								context.addIssue({
									code: 'custom',
									message:
										'Article publishedAt requires explicit status: published',
									path: ['status'],
								})
							}
							assertArticleSource(value.legacyId, context)
						}),
				),
				pages: z.array(
					z
						.object({
							legacyId: z.string(),
							// a page may be built from a legacy article only when declared
							// explicitly
							sourceType: z.literal('article').optional(),
							// a course goes to the courses collection as an archive course
							kind: z.literal('course').optional(),
							translationKey: kebabIdSchema,
							slug: kebabIdSchema,
							status: publicationStatusSchema,
							omittedBodies: omittedBodiesSchema,
							approvedTranslations: approvedTranslationsSchema,
							restores: restoresSchema,
							randomGalleries: randomGalleriesSchema,
						})
						.strict()
						.superRefine((value, context) => {
							if (value.sourceType === 'article') {
								assertArticleSource(value.legacyId, context)
								return
							}
							if (!value.legacyId.startsWith(PAGE_LEGACY_PREFIX)) {
								context.addIssue({
									code: 'custom',
									message: `Page mapping requires a "${PAGE_LEGACY_PREFIX}" legacyId or an explicit article sourceType`,
									path: ['legacyId'],
								})
							}
						}),
				),
			})
			.strict(),
		// articles left out by the post format `postFormats` of the migration source config skips
		documentDrops: z
			.array(
				z
					.object({
						legacyId: z.string(),
						reason: z.literal('post-format'),
						format: z.string().min(1),
					})
					.strict(),
			)
			.optional(),
		tagAliases: z.record(z.string(), kebabIdSchema),
		tagDrops: z.array(z.string()),
		geographicTagDrops: z.array(z.string()),
		locationAliases: z.record(z.string(), kebabIdSchema),
		locationDrops: z.array(z.string()),
	})
	.strict()

export type ContentImportMapping = z.infer<typeof mappingSchema>

type ApprovedText = z.infer<typeof approvedTextSchema>

type DocumentMapping =
	| ContentImportMapping['documents']['articles'][number]
	| ContentImportMapping['documents']['pages'][number]

export type ImportReportItem = {
	entity: string
	field: string
	action: 'default' | 'drop' | 'map' | 'sanitize' | 'review'
	detail: string
	sourceLinkOccurrences?: number
	emittedLinkOccurrences?: number
}

export type DocumentCollection = 'articles' | 'courses' | 'pages'

export type DocumentData = ArticleData | CourseData | PageData

export type ImportedDocument = {
	collection: DocumentCollection
	entry: ContentEntry<DocumentData>
	body: string
	// a body with a block of the core is MDX
	format: 'md' | 'mdx'
}

// a restored photo with the locales whose body got its block
export type PlacedRestore = {
	legacyId: string
	photoId: string
	attachmentIds: readonly number[]
	locales: string[]
}

export type ImportCandidate = {
	snapshot: ContentSnapshot
	documents: ImportedDocument[]
	restored: PlacedRestore[]
	report: ImportReportItem[]
}

// a course has the fields of a page plus its `courseStatus`; the core exposes no course schema, so the
// page schema checks the rest
export function parseDocumentData(collection: DocumentCollection, data: unknown): DocumentData {
	if (collection === 'articles') return articleSchema.parse(data)
	if (collection === 'pages') return pageSchema.parse(data)
	const { courseStatus, ...page } = data as { courseStatus?: unknown }
	const status = z.enum(['archive', 'current']).optional().parse(courseStatus)
	return { ...pageSchema.parse(page), ...(status ? { courseStatus: status } : {}) }
}

function requireByLegacyId<T extends { legacyId: string }>(
	values: T[],
	legacyId: string,
	entity: string,
): T {
	const matches = values.filter((value) => value.legacyId === legacyId)
	if (matches.length !== 1) {
		throw new Error(`${entity} mapping "${legacyId}" matched ${matches.length} corpus records`)
	}
	return matches[0]!
}

function assertUnique(values: string[], label: string): void {
	if (new Set(values).size !== values.length) throw new Error(`Duplicate ${label}`)
}

// runs before block parsing so an `<h2>` inside a script never becomes a heading and shortcodes
// break paragraphs exactly as in plain-text mode
function stripNonStructuralMarkup(value: string): string {
	return value
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
		.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
		.replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
		.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
		.replace(/\[(?:\/)?[a-z][^\]]*\]/gi, ' ')
}

// the second series of replacements removes tags that were only encoded; `&amp;` is decoded last, so a
// doubly encoded `&amp;lt;` stays the text `&lt;` instead of becoming markup
function stripPresentation(value: string): string {
	return value
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
		.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
		.replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
		.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
		.replace(/\[(?:\/)?[a-z][^\]]*\]/gi, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;/gi, ' ')
		.replace(/&lt;/gi, '<')
		.replace(/&gt;/gi, '>')
		.replace(/&quot;/gi, '"')
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
		.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&amp;/gi, '&')
}

// legacy text is untrusted: Markdown metacharacters are escaped so an imported fragment cannot run
// anything in MDX
const escapeOneLine = (value: string): string =>
	value
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/[\\`*_[\]{}<>#]/g, '\\$&')

function escapeInlineText(value: string): string {
	return (
		escapeOneLine(value)
			.replace(/^(import|export)\b/, '\\$1')
			.replace(/^([!>+\-=])/, '\\$1')
			// an ordered-list marker is neutralized at the dot, not the digit: Markdown escapes
			// only punctuation, so `\8.` would leave a visible backslash
			.replace(/^(\d+)([.)])/, '$1\\$2')
	)
}

function neutralizeInlineText(value: string): string {
	return escapeInlineText(stripPresentation(value))
}

// a paragraph with its line breaks. A plain-text field is no Markdown, so only its start, as ever, is
// escaped as the start of a block
const escapeLines = (paragraph: string): string => {
	const [first = '', ...rest] = paragraph.trim().split('\n')
	return [escapeInlineText(first), ...rest.map(escapeOneLine)].filter(Boolean).join('\n')
}

export function serializeLegacyPlainText(
	value: string,
	{ keepLineBreaks = false }: { keepLineBreaks?: boolean } = {},
): string {
	const text = keepLineBreaks ? value.replace(/<br\s*\/?>(?:\r\n?|\n)?/gi, '\n') : value
	const links = protectLegacyLinks(text, (label) => escapeInlineText(stripPresentation(label)), {
		emitLinks: false,
	})
	const plain = stripPresentation(links.value)
		.replace(/\r\n?/g, '\n')
		.split(/\n\s*\n/)
		.map(keepLineBreaks ? escapeLines : escapeInlineText)
		.filter(Boolean)
		.join('\n\n')
	return links.restore(plain)
}

// emphasis markers are control characters that survive escaping, so they are placed before the text
// is neutralized and turned into `**`/`_` afterwards
const BOLD_MARK = '\u0000b'
const ITALIC_MARK = '\u0000i'
const MARKDOWN_BOLD_MARK = '\u0000mb'
const MARKDOWN_ITALIC_MARK = '\u0000mi'

// legacy headings are clamped to h2..h4: an h1 in the body would compete with the page title, and
// prose typography defines nothing below h4
const MIN_HEADING_LEVEL = 2
const MAX_HEADING_LEVEL = 4

type LegacyBlock =
	| { kind: 'heading'; level: number; text: string; plain: string }
	| { kind: 'paragraph'; text: string }
	| { kind: 'list'; ordered: boolean; items: string[] }

function markEmphasis(value: string): string {
	const wrap = (inner: string, mark: string): string => {
		const trimmed = inner.trim()
		if (!trimmed) return ' '
		const leading = /^\s/.test(inner) ? ' ' : ''
		const trailing = /\s$/.test(inner) ? ' ' : ''
		return `${leading}${mark}${trimmed}${mark}${trailing}`
	}
	return value
		.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner: string) =>
			wrap(inner, BOLD_MARK),
		)
		.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner: string) =>
			wrap(inner, ITALIC_MARK),
		)
}

function toInlineMarkdown(value: string): string {
	return neutralizeInlineText(markEmphasis(value))
		.replaceAll(BOLD_MARK, '**')
		.replaceAll(ITALIC_MARK, '_')
}

function toLinkLabelMarkdown(value: string, sourceSyntax: LegacyLinkSyntax): string {
	if (sourceSyntax === 'html') return toInlineMarkdown(value)
	return neutralizeInlineText(
		value
			.replace(/\*\*([^*\n]+)\*\*/g, `${MARKDOWN_BOLD_MARK}$1${MARKDOWN_BOLD_MARK}`)
			.replace(/__([^_\n]+)__/g, `${MARKDOWN_BOLD_MARK}$1${MARKDOWN_BOLD_MARK}`)
			.replace(/\*([^*\n]+)\*/g, `${MARKDOWN_ITALIC_MARK}$1${MARKDOWN_ITALIC_MARK}`)
			.replace(/_([^_\n]+)_/g, `${MARKDOWN_ITALIC_MARK}$1${MARKDOWN_ITALIC_MARK}`),
	)
		.replaceAll(MARKDOWN_BOLD_MARK, '**')
		.replaceAll(MARKDOWN_ITALIC_MARK, '_')
}

function parseLegacyBlocks(html: string): LegacyBlock[] {
	const blocks: LegacyBlock[] = []
	const pushParagraphs = (chunk: string): void => {
		for (const paragraph of chunk.split(/\n\s*\n/)) {
			const text = toInlineMarkdown(paragraph)
			if (text) blocks.push({ kind: 'paragraph', text })
		}
	}
	// headings and lists are the only legacy block constructs; everything between them is free text
	// split into paragraphs on blank lines (WordPress auto-p)
	const blockPattern = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>|<(ul|ol)\b[^>]*>([\s\S]*?)<\/\3>/gi
	let cursor = 0
	for (const match of html.matchAll(blockPattern)) {
		pushParagraphs(html.slice(cursor, match.index))
		cursor = match.index + match[0].length
		const [, headingLevel, headingBody, listTag, listBody] = match
		if (headingLevel && headingBody !== undefined) {
			const text = toInlineMarkdown(headingBody)
			if (!text) continue
			blocks.push({
				kind: 'heading',
				level: Math.min(
					Math.max(Number(headingLevel), MIN_HEADING_LEVEL),
					MAX_HEADING_LEVEL,
				),
				text,
				plain: stripPresentation(headingBody),
			})
			continue
		}
		if (!listTag || listBody === undefined) continue
		const items = [...listBody.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
			.map((item) => toInlineMarkdown(item[1] ?? ''))
			.filter(Boolean)
		if (items.length)
			blocks.push({ kind: 'list', ordered: listTag.toLowerCase() === 'ol', items })
	}
	pushParagraphs(html.slice(cursor))
	return blocks
}

function renderLegacyBlock(block: LegacyBlock): string {
	if (block.kind === 'heading') return `${'#'.repeat(block.level)} ${block.text}`
	if (block.kind === 'paragraph') return block.text
	return block.items
		.map((item, index) => (block.ordered ? `${index + 1}. ${item}` : `- ${item}`))
		.join('\n')
}

// legacy documents often opened with a heading repeating the page title, which is redundant now
function isTitleEcho(block: LegacyBlock, title: string): boolean {
	if (block.kind !== 'heading') return false
	const comparable = (value: string): string =>
		value
			.toLowerCase()
			.replace(/[^\p{L}\p{N}]+/gu, ' ')
			.trim()
	const heading = comparable(block.plain)
	return heading.length > 0 && heading === comparable(stripPresentation(title))
}

export type LegacyMarkdownSerialization = {
	markdown: string
	occurrences: LegacyLinkOccurrence[]
	diagnostics: LegacyLinkDiagnostic[]
	emittedLinkOccurrences: number
}

// keeps headings, lists, emphasis and authored links; other HTML, shortcodes and scripts are
// stripped and the text stays inert
export function serializeLegacyMarkdownDetailed(
	value: string,
	options: { title?: string; documentKey?: string } = {},
): LegacyMarkdownSerialization {
	const links = protectLegacyLinks(value, toLinkLabelMarkdown, {
		...(options.documentKey ? { documentKey: options.documentKey } : {}),
	})
	const blocks = parseLegacyBlocks(stripNonStructuralMarkup(links.value).replace(/\r\n?/g, '\n'))
	const body =
		options.title && blocks[0] && isTitleEcho(blocks[0], options.title)
			? blocks.slice(1)
			: blocks
	const markdown = links.restore(body.map(renderLegacyBlock).join('\n\n'))
	const safeSourceOccurrences = links.occurrences.filter((occurrence) => occurrence.safe).length
	const emittedLinkOccurrences = extractLegacyLinks(markdown).occurrences.length
	if (emittedLinkOccurrences !== safeSourceOccurrences) {
		throw new Error(
			`Legacy link preservation mismatch: source=${safeSourceOccurrences}, emitted=${emittedLinkOccurrences}`,
		)
	}
	return {
		markdown,
		occurrences: links.occurrences,
		diagnostics: links.diagnostics,
		emittedLinkOccurrences,
	}
}

export function serializeLegacyMarkdown(
	value: string,
	options: { title?: string; documentKey?: string } = {},
): string {
	return serializeLegacyMarkdownDetailed(value, options).markdown
}

// the photos of an album: those of each of its galleries in order, a photo at its first gallery only
export function albumPhotoIds(galleries: readonly GalleryRef[]): number[] {
	return [...new Set(galleries.flatMap(galleryPhotoIds))]
}

// the photos an album of the import holds, by their legacy numbers: those of its galleries without the
// ones the corpus lacks, each duplicate as the photo it repeats, a photo once
export function albumMembers(
	galleries: readonly GalleryRef[],
	missing: readonly number[] = [],
	duplicates: ContentImportMapping['photoDuplicates'] = [],
): number[] {
	const shownAs = new Map(duplicates.map((item) => [item.attachmentId, item.duplicateOf]))
	return [
		...new Set(
			albumPhotoIds(galleries)
				.filter((id) => !missing.includes(id))
				.map((id) => shownAs.get(id) ?? id),
		),
	]
}

// the attachments a legacy body shows inline, by their `wp-image-<id>` class, in any locale
export function inProseAttachmentIds(content: LegacyContent['content']): number[] {
	const ids = Object.values(content.value).flatMap((body) =>
		[...body.matchAll(/wp-image-(\d+)/g)].map((match) => Number(match[1])),
	)
	return [...new Set(ids)].sort((left, right) => left - right)
}

// the image tag of an attachment in a body
export const imageTag = (body: string, attachmentId: number): RegExpMatchArray | undefined =>
	[...body.matchAll(/<img\b[^>]*>/gi)].find((match) =>
		new RegExp(`\\bwp-image-${attachmentId}\\b`).test(match[0]),
	)

export type ImageSide = 'left' | 'right'

// the attributes of the last shortcode of a name that a text opens and does not close
function openShortcode(text: string, name: string): Record<string, string> {
	const last = [...text.matchAll(new RegExp(`\\[(/?)${name}\\b([^\\]]*)\\]`, 'gi'))].at(-1)
	return last && last[1] === '' ? parseShortcodeAttributes(last[2] ?? '') : {}
}

function sideIn(body: string, attachmentId: number): ImageSide | undefined {
	const image = imageTag(body, attachmentId)
	if (!image) return undefined
	const before = body.slice(0, image.index)
	const aligned = `${parseShortcodeAttributes(image[0]).class ?? ''} ${openShortcode(before, 'caption').align ?? ''}`
	const align = /(?:^|\s)align(left|right)(?:\s|$)/.exec(aligned)?.[1]
	// the image column of the zu theme
	const column = openShortcode(before, 'x_col')
	const single = column.cname === 'image' ? column.single : undefined
	const side = align ?? single
	return side === 'left' || side === 'right' ? side : undefined
}

// the side of the text the old site showed an inline photo on, from the first locale that tells it:
// the WordPress alignment of the image or its caption, else the image column around it
export function imageSide(
	content: LegacyContent['content'],
	attachmentId: number,
): ImageSide | undefined {
	for (const body of Object.values(content.value)) {
		const side = sideIn(body, attachmentId)
		if (side) return side
	}
	return undefined
}

// what the importer takes from the migration source config: the WordPress taxonomies of tags, places
// and dimensions, and the media library whose folders the galleries name
export type ImportRules = Pick<SourceConfig, 'media' | 'taxonomies'>

// the site's locales in a fixed order, so the imported files come out the same whatever their order
// in the site config
const sortedLocales = (site: SiteLanguages): string[] => [...site.locales].sort()

// a localized value of the site's locales, each serialized as legacy plain text
function plainText(
	value: LocalizedValue,
	site: SiteLanguages,
	options?: Parameters<typeof serializeLegacyPlainText>[1],
): LocalizedValue {
	return Object.fromEntries(
		sortedLocales(site).map((locale) => [
			locale,
			serializeLegacyPlainText(value[locale] ?? '', options),
		]),
	)
}

// a translated text that is mostly letters of the reference language (or repeats the reference text
// where its script tells nothing) is legacy reference text left in the slot
function appearsUntranslated(
	value: string,
	referenceValue: string,
	site: SiteLanguages,
	locale: string,
): boolean {
	const letters = untranslatedLetters(site.referenceLocale, locale)
	if (letters === undefined)
		return isUntranslated(value, referenceValue, site.referenceLocale, locale)
	const plain = stripPresentation(value)
	const reference = countLetters(plain, letters)
	const other = countLetters(plain, /\p{L}/u) - reference
	return reference >= 12 && reference > other
}

function reportTranslationQuality(
	entity: string,
	fields: Record<string, ParseResult>,
	report: ImportReportItem[],
	site: SiteLanguages,
	omitted: readonly string[] = [],
	replaced: readonly string[] = [],
): boolean {
	let hasTranslationGap = false
	for (const [field, value] of Object.entries(fields)) {
		for (const locale of translatedLocales(site)) {
			if (replaced.includes(locale)) continue
			if (field === 'content' && omitted.includes(locale)) continue
			if (value.missing.includes(locale)) {
				hasTranslationGap = true
				report.push({
					entity,
					field: `${field}.${locale}`,
					action: 'review',
					detail: 'translation gap retained as draft; translated text requires confirmation',
				})
			} else if (
				appearsUntranslated(
					value.value[locale] ?? '',
					value.value[site.referenceLocale] ?? '',
					site,
					locale,
				)
			) {
				report.push({
					entity,
					field: `${field}.${locale}`,
					action: 'review',
					detail: `translated text appears to be ${site.referenceLocale} text; language review required`,
				})
			}
		}
	}
	return hasTranslationGap
}

// the document counterpart of the album/photo publish gate (ADR-0009): a single letter of the
// reference language is enough to treat a translated text as untranslated
function assertTranslated(
	entity: string,
	fields: Record<string, LocalizedValue>,
	site: SiteLanguages,
): void {
	for (const locale of translatedLocales(site)) {
		const offenders = Object.entries(fields)
			.filter(([, value]) =>
				isUntranslated(
					value[locale] ?? '',
					value[site.referenceLocale] ?? '',
					site.referenceLocale,
					locale,
				),
			)
			.map(([field]) => field)
			.sort()
		if (offenders.length > 0) {
			throw new Error(
				`Cannot publish ${entity}: ${locale} ${offenders.join(', ')} still holds ${site.referenceLocale} text`,
			)
		}
	}
}

function localizedOptional(
	value: LegacyPhoto['description'],
	site: SiteLanguages,
	options?: Parameters<typeof plainText>[2],
): LocalizedValue | undefined {
	const text = plainText(value.value, site, options)
	return Object.values(text).some(Boolean) ? text : undefined
}

function canonicalTags(
	photo: LegacyPhoto,
	mapping: ContentImportMapping,
	rules: ImportRules,
	report: ImportReportItem[],
): string[] {
	const tags = new Set<string>()
	for (const term of photo.terms.filter((value) =>
		rules.taxonomies.tags.includes(value.taxonomy),
	)) {
		const canonical = mapping.tagAliases[term.slug]
		if (canonical) {
			tags.add(canonical)
			if (canonical !== term.slug) {
				report.push({
					entity: photo.legacyId,
					field: 'tags',
					action: 'map',
					detail: `${term.slug} → ${canonical}`,
				})
			}
			continue
		}
		if (
			mapping.tagDrops.includes(term.slug) ||
			mapping.geographicTagDrops.includes(term.slug)
		) {
			report.push({
				entity: photo.legacyId,
				field: 'tags',
				action: 'drop',
				detail: term.slug,
			})
			continue
		}
		throw new Error(`Unmapped ${term.taxonomy} "${term.slug}" on ${photo.legacyId}`)
	}
	return [...tags].sort()
}

function canonicalPlace(
	photo: LegacyPhoto,
	photoMap: ContentImportMapping['photos'][number],
	mapping: ContentImportMapping,
	rules: ImportRules,
	places: ContentSnapshot['places'],
	report: ImportReportItem[],
): string | undefined {
	const evidence = photo.terms.filter(
		(term) =>
			rules.taxonomies.places.includes(term.taxonomy) ||
			(rules.taxonomies.tags.includes(term.taxonomy) &&
				mapping.geographicTagDrops.includes(term.slug)),
	)
	const mapped = new Set<string>()
	for (const term of evidence) {
		const canonical = mapping.locationAliases[term.slug]
		if (canonical) {
			mapped.add(canonical)
			continue
		}
		if (mapping.locationDrops.includes(term.slug)) {
			report.push({
				entity: photo.legacyId,
				field: 'placeId',
				action: 'drop',
				detail: `location evidence "${term.slug}" excluded from the minimal place tree`,
			})
			continue
		}
		throw new Error(`Unmapped location evidence "${term.slug}" on ${photo.legacyId}`)
	}
	const byId = new Map(places.map((place) => [place.id, place]))
	const isAncestor = (ancestorId: string, placeId: string): boolean => {
		let current = byId.get(placeId)
		while (current?.parentId) {
			if (current.parentId === ancestorId) return true
			current = byId.get(current.parentId)
		}
		return false
	}
	const candidates = [...mapped]
	const deepest = candidates.filter(
		(candidate) =>
			!candidates.some((other) => other !== candidate && isAncestor(candidate, other)),
	)
	if (deepest.length > 1 && !photoMap.placeId) {
		throw new Error(
			`Ambiguous location evidence on ${photo.legacyId}: ${deepest.sort().join(', ')}`,
		)
	}
	if (photoMap.placeId && deepest.length > 0 && !deepest.includes(photoMap.placeId)) {
		throw new Error(
			`Place override "${photoMap.placeId}" conflicts with location evidence on ${photo.legacyId}`,
		)
	}
	const placeId = photoMap.placeId ?? deepest[0]
	if (evidence.length > 0 && !placeId) {
		throw new Error(`Location evidence on ${photo.legacyId} has no canonical place`)
	}
	if (placeId) {
		report.push({
			entity: photo.legacyId,
			field: 'placeId',
			action: 'map',
			detail: `${evidence.map((term) => term.slug).join(', ')} → ${placeId}`,
		})
	}
	return placeId
}

// the value of a dimension is the slug of a term of its WordPress taxonomy, which the dimension's
// dictionary of the site must hold
function photoDimensions(
	photo: LegacyPhoto,
	rules: ImportRules,
	dimensions: SiteTaxonomy['dimensions'],
	report: ImportReportItem[],
): Record<string, string[]> | undefined {
	const result: Record<string, string[]> = {}
	for (const [dimension, taxonomy] of Object.entries(rules.taxonomies.dimensions)) {
		const known = new Set((dimensions[dimension] ?? []).map((value) => value.id))
		const values = new Set<string>()
		for (const term of photo.terms.filter((value) => value.taxonomy === taxonomy)) {
			if (!known.has(term.slug))
				throw new Error(
					`Unmapped ${taxonomy} "${term.slug}" on ${photo.legacyId}: no value of the dimension ${dimension}`,
				)
			values.add(term.slug)
		}
		if (values.size === 0) continue
		result[dimension] = [...values].sort()
		report.push({
			entity: photo.legacyId,
			field: `dimensions.${dimension}`,
			action: 'map',
			detail: `${taxonomy} → ${result[dimension].join(', ')}`,
		})
	}
	return Object.keys(result).length > 0 ? result : undefined
}

const WEB_URL = /^https?:\/\/[^\s"'<>]+$/i

// an embed of a legacy body: an iframe, the `[embed]` and `[video]` shortcodes, or a line holding a
// bare URL, which WordPress shows as an embed
const EMBED_PATTERN =
	/<iframe\b([^>]*)>(?:[\s\S]*?<\/iframe>)?|\[embed\b[^\]]*\]([\s\S]*?)\[\/embed\]|\[video\b([^\]]*)\](?:([\s\S]*?)\[\/video\])?|^[ \t]*(https?:\/\/[^\s<>"'\]]+)[ \t]*$/gim

type LegacyEmbed = {
	url: string
	// the iframe and the `[video]` shortcode lose their URL to sanitization; the others keep it as text
	isStripped: boolean
}

function embedOf(groups: (string | undefined)[]): LegacyEmbed | undefined {
	const [iframe, embed, video, videoBody, bare] = groups
	if (iframe !== undefined) {
		const url = parseShortcodeAttributes(iframe).src
		return url ? { url, isStripped: true } : undefined
	}
	if (embed !== undefined)
		return embed.trim() ? { url: embed.trim(), isStripped: false } : undefined
	if (video !== undefined) {
		const attributes = parseShortcodeAttributes(video)
		const url =
			attributes.src ??
			Object.values(attributes).find((value) => WEB_URL.test(value)) ??
			(WEB_URL.test(videoBody?.trim() ?? '') ? videoBody?.trim() : undefined)
		return url ? { url, isStripped: true } : undefined
	}
	return bare ? { url: bare, isStripped: false } : undefined
}

// the post format whose embeds stay in the body as links; the site has no video block
const VIDEO_FORMAT = 'video'

// a body of a video post gets each embed as a link, listed for review; another body keeps its embeds
// for sanitization, and each one that loses its URL there is listed as dropped
function legacyBodyEmbeds(
	value: string,
	source: LegacyContent,
	locale: string,
	report: ImportReportItem[] = [],
): string {
	const isVideo = source.format === VIDEO_FORMAT
	const field = `content.${locale}.embed`
	return value.replace(EMBED_PATTERN, (match: string, ...groups: (string | undefined)[]) => {
		const embed = embedOf(groups.slice(0, 5))
		if (!embed) return match
		if (isVideo && WEB_URL.test(embed.url)) {
			report.push({
				entity: source.legacyId,
				field,
				action: 'review',
				detail: `video embed kept as a link: ${embed.url}`,
			})
			return `<a href="${embed.url}">${embed.url}</a>`
		}
		if (embed.isStripped)
			report.push({
				entity: source.legacyId,
				field,
				action: 'drop',
				detail: `embed removed: ${embed.url}`,
			})
		return match
	})
}

// the body of one locale of a legacy document as the import writes it, before restored photos
export const legacyDocumentBody = (
	source: LegacyContent,
	locale: string,
	{ documentKey, report }: { documentKey?: string; report?: ImportReportItem[] } = {},
): LegacyMarkdownSerialization =>
	serializeLegacyMarkdownDetailed(
		legacyBodyEmbeds(source.content.value[locale] ?? '', source, locale, report),
		{
			title: source.title.value[locale] ?? '',
			...(documentKey === undefined ? {} : { documentKey }),
		},
	)

// markdown text as a reader sees it, for matching an anchor the owner copied from the page: a link
// keeps its label, emphasis marks go, escaped characters stay as text
export const readableText = (block: string): string =>
	block
		.replace(/(?<!\\)\[((?:\\.|[^\]\\])*)\]\((?:<[^>]*>|[^)]*)\)/g, '$1')
		.replace(/(?<!\\)(?:\*\*|_)/g, '')
		.replace(/\\(.)/g, '$1')

export const markdownBlocks = (markdown: string): string[] =>
	markdown === '' ? [] : markdown.split('\n\n')

// the first block of a body whose text holds the anchor, -1 without one
const anchorIndex = (blocks: readonly string[], anchor: string): number =>
	blocks.findIndex((block) => readableText(block).includes(anchor))

// a block of the core put into a document, before the anchor of each locale
export type AnchoredBlock = {
	name: string
	title: string
	mdx: string
	placement: Record<string, string>
}

export const restoreBlock = ({ photoId, placement, position }: Restore): AnchoredBlock => ({
	name: `photo ${photoId}`,
	title: `Restore of ${photoId}`,
	mdx: `<WrapAround imageId="${photoId}"${position ? ` position="${position}"` : ''} />`,
	placement,
})

export const randomGalleryBlock = (gallery: RandomGallery): AnchoredBlock => ({
	name: `random gallery ${gallery.position}`,
	title: `Random gallery ${gallery.position}`,
	mdx: `<Gallery images={[${gallery.photoIds.map((id) => `'${id}'`).join(', ')}]} randomCount={${gallery.randomCount}} />`,
	placement: gallery.placement,
})

// why a block cannot stand in the body of a locale, as the check of the decisions and the import
// word it; a locale without an anchor needs no place
export function anchorError(
	markdown: string,
	{ placement, title }: AnchoredBlock,
	locale: string,
	entity: string,
): string | undefined {
	const anchor = placement[locale]
	if (anchor === undefined || anchorIndex(markdownBlocks(markdown), anchor) !== -1)
		return undefined
	return `${title} on ${entity}: the ${locale} body has no block with the anchor "${anchor}"`
}

// each block goes before the first block of the text holding its anchor of the locale; an anchor the
// body lacks fails before anything is written
function placeBlocks(
	markdown: string,
	added: readonly AnchoredBlock[],
	locale: string,
	entity: string,
): string {
	const blocks = markdownBlocks(markdown)
	const before = new Map<number, string[]>()
	for (const block of added) {
		const anchor = block.placement[locale]
		if (anchor === undefined) continue
		const error = anchorError(markdown, block, locale, entity)
		if (error) throw new Error(error)
		const index = anchorIndex(blocks, anchor)
		before.set(index, [...(before.get(index) ?? []), block.mdx])
	}
	return blocks.flatMap((block, index) => [...(before.get(index) ?? []), block]).join('\n\n')
}

// each inline image the body loses, but one a restore puts back, and each locale an added block is
// absent from, for want of an anchor or of the body itself
function reportInlineImages(
	source: LegacyContent,
	restores: readonly Restore[],
	added: readonly AnchoredBlock[],
	locales: readonly string[],
	omitted: readonly string[],
	report: ImportReportItem[],
): void {
	const restored = new Set(restores.flatMap((restore) => restore.attachmentIds ?? []))
	for (const id of inProseAttachmentIds(source.content)) {
		if (restored.has(id)) continue
		report.push({
			entity: source.legacyId,
			field: 'content.images',
			action: 'drop',
			detail: `inline image of attachment ${id} removed`,
		})
	}
	for (const { name, placement } of added)
		for (const locale of locales) {
			const isAnchored = placement[locale] !== undefined
			if (isAnchored && !omitted.includes(locale)) continue
			report.push({
				entity: source.legacyId,
				field: `content.${locale}.restore`,
				action: 'review',
				detail: isAnchored
					? `${name} waits for the omitted ${locale} body, which shows no image`
					: `${name} restored without an anchor of ${locale}, which shows no image`,
			})
		}
}

// a page mapping of kind `course` becomes a document of the courses collection
function documentCollection(
	collection: 'articles' | 'pages',
	documentMap: DocumentMapping,
): DocumentCollection {
	if (collection === 'articles') return 'articles'
	return 'kind' in documentMap && documentMap.kind === 'course' ? 'courses' : 'pages'
}

function importDocuments(
	collection: 'articles' | 'pages',
	corpus: NormalizedCorpus,
	mappings: DocumentMapping[],
	restored: PlacedRestore[],
	report: ImportReportItem[],
	site: SiteLanguages,
): ImportedDocument[] {
	const result: ImportedDocument[] = []
	const locales = sortedLocales(site)
	for (const documentMap of mappings) {
		const fromArticles =
			collection === 'articles' ||
			('sourceType' in documentMap && documentMap.sourceType === 'article')
		const source = requireByLegacyId(
			fromArticles ? corpus.articles : corpus.pages,
			documentMap.legacyId,
			fromArticles ? 'articles' : 'pages',
		)
		const target = documentCollection(collection, documentMap)
		const approved = documentMap.approvedTranslations ?? {}
		const replaced = Object.keys(approved)
		const omitted = (documentMap.omittedBodies ?? []).filter(
			(locale) => !replaced.includes(locale),
		)
		const hasTranslationGap = reportTranslationQuality(
			source.legacyId,
			{ title: source.title, excerpt: source.excerpt, content: source.content },
			report,
			site,
			omitted,
			replaced,
		)
		if (documentMap.status === 'published' && hasTranslationGap) {
			throw new Error(`Cannot publish ${source.legacyId} with unconfirmed translation`)
		}
		if (source.format === VIDEO_FORMAT)
			report.push({
				entity: source.legacyId,
				field: 'format',
				action: 'review',
				detail: 'post format video imported as an article; its embeds stay links until the site has a video block',
			})
		const serializedBodies = Object.fromEntries(
			locales
				.filter((locale) => !omitted.includes(locale) && !replaced.includes(locale))
				.map((locale) => [
					locale,
					legacyDocumentBody(source, locale, {
						documentKey: documentMap.translationKey,
						report,
					}),
				]),
		)
		const restores: readonly Restore[] = documentMap.restores ?? []
		const added = [
			...restores.map(restoreBlock),
			...(documentMap.randomGalleries ?? []).map(randomGalleryBlock),
		]
		const texts = Object.fromEntries(
			locales.map((locale) => [
				locale,
				omitted.includes(locale)
					? ''
					: (approved[locale]?.body ?? serializedBodies[locale]?.markdown ?? ''),
			]),
		)
		const bodies = Object.fromEntries(
			locales.map((locale) => [
				locale,
				omitted.includes(locale)
					? ''
					: placeBlocks(texts[locale] ?? '', added, locale, source.legacyId),
			]),
		)
		for (const { photoId, attachmentIds = [], placement } of restores) {
			const placed = locales.filter(
				(locale) => !omitted.includes(locale) && placement[locale] !== undefined,
			)
			if (placed.length > 0)
				restored.push({
					legacyId: source.legacyId,
					photoId,
					attachmentIds,
					locales: placed,
				})
		}
		reportInlineImages(source, restores, added, locales, omitted, report)
		// the approved text replaces the legacy fields wholesale, so an empty authored excerpt removes
		// the legacy one instead of keeping it
		const approvedField = (pick: (text: ApprovedText) => string): LocalizedValue =>
			Object.fromEntries(
				Object.entries(approved).map(([locale, text]) => [locale, pick(text)]),
			)
		const titles = {
			...plainText(source.title.value, site),
			...approvedField((text) => text.title),
		}
		const excerpts = {
			...plainText(source.excerpt.value, site),
			...approvedField((text) => (text.excerpt?.trim() ? text.excerpt : '')),
		}
		if (documentMap.status === 'published') {
			// the texts without the photo blocks: a block of one locale would tell a translation that
			// repeats the reference text apart from it
			assertTranslated(
				source.legacyId,
				{ title: titles, excerpt: excerpts, content: texts },
				site,
			)
		}
		for (const locale of omitted) {
			report.push({
				entity: source.legacyId,
				field: `content.${locale}`,
				action: 'drop',
				detail: `${locale} body omitted by explicit mapping decision; translation deferred`,
			})
		}
		for (const locale of locales) {
			const excerpt = excerpts[locale]
			const serializedBody = serializedBodies[locale]
			// reference fields go to the reference-locale file only (ADR-0013). Documents get no
			// `coverId`: the mapping has no source for it, the cover is authored after import
			const isReference = locale === site.referenceLocale
			const data = {
				translationKey: documentMap.translationKey,
				locale,
				slug: documentMap.slug,
				title: titles[locale],
				...(excerpt ? { excerpt } : {}),
				status: documentMap.status ?? ('draft' as const),
				...(isReference && 'publishedAt' in documentMap && documentMap.publishedAt
					? { publishedAt: documentMap.publishedAt }
					: {}),
				// every imported legacy course is an archive one; integrity requires its
				// courseStatus on the reference locale
				...(isReference && target === 'courses'
					? { courseStatus: 'archive' as const }
					: {}),
				...(isReference ? { legacyId: source.legacyId } : {}),
			}
			result.push({
				collection: target,
				entry: {
					id: `${documentMap.translationKey}-${locale}`,
					data: parseDocumentData(target, data),
				},
				body: bodies[locale] ?? '',
				format: added.length > 0 ? 'mdx' : 'md',
			})
			if (serializedBody === undefined) continue
			if (serializedBody.occurrences.length > 0) {
				report.push({
					entity: source.legacyId,
					field: `content.${locale}.links`,
					action: serializedBody.diagnostics.length > 0 ? 'review' : 'map',
					detail: `authored links preserved; sourceLinkOccurrences=${serializedBody.occurrences.length}; emittedLinkOccurrences=${serializedBody.emittedLinkOccurrences}`,
					sourceLinkOccurrences: serializedBody.occurrences.length,
					emittedLinkOccurrences: serializedBody.emittedLinkOccurrences,
				})
				for (const diagnostic of serializedBody.diagnostics) {
					report.push({
						entity: source.legacyId,
						field: `content.${locale}.links[${diagnostic.ordinal}]`,
						action: 'review',
						detail: `${diagnostic.code}: ${diagnostic.detail}`,
					})
				}
			}
			const content = source.content.value[locale] ?? ''
			if (stripPresentation(content) !== content) {
				report.push({
					entity: source.legacyId,
					field: `content.${locale}`,
					action: 'sanitize',
					detail: 'presentation markup removed; structural Markdown emitted; authored links preserved',
				})
			}
		}
		report.push({
			entity: source.legacyId,
			field: 'status',
			action: documentMap.status ? 'map' : 'default',
			detail: documentMap.status
				? 'published by an explicit mapping decision'
				: `legacy "${source.status}" ignored; imported as draft`,
		})
	}
	return result
}

// every gallery link the corpus cannot resolve: an attachment it lacks, a folder the folder taxonomy
// lacks, and a random gallery no decision puts back
function reportGalleries(
	corpus: NormalizedCorpus,
	{ albums, documents }: ContentImportMapping,
	rules: ImportRules,
	report: ImportReportItem[],
): void {
	const randomOf = new Map(
		[...documents.articles, ...documents.pages].map((document) => [
			document.legacyId,
			new Map((document.randomGalleries ?? []).map((item) => [item.position, item])),
		]),
	)
	const photoIds = new Set(corpus.photos.map((photo) => photo.wordpressId))
	const missingOf = new Map(albums.map((album) => [album.legacyId, album.missingPhotoIds ?? []]))
	const taxonomy = folderTaxonomy(rules)
	const folderIds = new Set(
		corpus.taxonomies.filter((term) => term.taxonomy === taxonomy).map((term) => term.id),
	)
	for (const item of [...corpus.albums, ...corpus.articles, ...corpus.pages]) {
		item.galleries.forEach((gallery, index) => {
			const add = (detail: string, action: ImportReportItem['action'] = 'review') =>
				report.push({
					entity: item.legacyId,
					field: `galleries[${index}]`,
					action,
					detail,
				})
			for (const id of gallery.attachmentIds.filter((value) => !photoIds.has(value)))
				if (missingOf.get(item.legacyId)?.includes(id))
					add(
						`attachment ${id} is missing from the corpus; the album is imported without it (missingAttachments)`,
						'drop',
					)
				else add(`attachment ${id} is missing from the corpus`)
			if (taxonomy !== undefined)
				for (const id of gallery.folderIds)
					if (!folderIds.has(id)) add(`media folder ${id} is missing from ${taxonomy}`)
			const random = randomOf.get(item.legacyId)?.get(index)
			if (random) {
				add(
					`random gallery restored: ${random.randomCount} of ${random.photoIds.length} photos at a time`,
					'map',
				)
				return
			}
			if (gallery.dynamic)
				add(
					`dynamic gallery of ${gallery.folderIds.length > 0 ? `media folders ${gallery.folderIds.join(', ')}` : 'every media folder'}, not expanded`,
				)
			const shown = new Set(galleryPhotoIds(gallery))
			const foldersLeftOut = (gallery.folderAttachmentIds ?? []).filter(
				(id) => !shown.has(id),
			)
			if (foldersLeftOut.length > 0)
				add(
					`photos ${foldersLeftOut.join(', ')} of media folders ${gallery.folderIds.join(', ')} not added: the gallery names attachments`,
				)
			const leftOut = (gallery.tagAttachmentIds ?? []).filter((id) => !shown.has(id))
			if (leftOut.length > 0)
				add(
					`photos ${leftOut.join(', ')} of tag "${gallery.tag}" not added: the gallery names ${gallery.attachmentIds.length > 0 ? 'attachments' : 'media folders'}`,
				)
		})
	}
}

export function parseContentImportMapping(value: unknown): ContentImportMapping {
	return mappingSchema.parse(value)
}

const entriesOf = <T extends DocumentData>(
	documents: ImportedDocument[],
	collection: DocumentCollection,
): ContentEntry<T>[] =>
	documents
		.filter((document) => document.collection === collection)
		.map((document) => ({ id: document.entry.id, data: document.entry.data as T }))

export const sortReport = (report: readonly ImportReportItem[]): ImportReportItem[] =>
	[...report].sort(
		(left, right) =>
			left.entity.localeCompare(right.entity) ||
			left.field.localeCompare(right.field) ||
			left.detail.localeCompare(right.detail),
	)

export function buildImportCandidate(
	corpus: NormalizedCorpus,
	mappingInput: unknown,
	taxonomy: SiteTaxonomy,
	site: ImportSite,
	rules: ImportRules,
): ImportCandidate {
	const mapping = parseContentImportMapping(mappingInput)
	assertUnique(
		mapping.albums.map((value) => value.legacyId),
		'album legacy mapping',
	)
	assertUnique(
		mapping.albums.map((value) => value.id),
		'album canonical mapping',
	)
	assertUnique(
		mapping.photos.map((value) => value.legacyId),
		'photo legacy mapping',
	)
	assertUnique(
		mapping.photos.map((value) => value.id),
		'photo canonical mapping',
	)

	const photoSchemaOfSite = photoSchema(site)
	const albumSchemaOfSite = albumSchema(site)
	const report: ImportReportItem[] = []
	const photoIdByLegacyNumber = new Map<number, string>()
	const photos: ContentEntry<PhotoData>[] = mapping.photos.map((photoMap) => {
		const source = requireByLegacyId(corpus.photos, photoMap.legacyId, 'photo')
		const hasTranslationGap = reportTranslationQuality(
			source.legacyId,
			{
				title: source.title,
				description: source.description,
				caption: source.caption,
				alt: source.alt,
			},
			report,
			site,
		)
		if (photoMap.status === 'published' && hasTranslationGap) {
			throw new Error(`Cannot publish ${source.legacyId} with unconfirmed translation`)
		}
		photoIdByLegacyNumber.set(source.wordpressId, photoMap.id)
		const placeId = canonicalPlace(source, photoMap, mapping, rules, taxonomy.places, report)
		const description = localizedOptional(source.description, site, {
			keepLineBreaks: true,
		})
		const caption = localizedOptional(source.caption, site)
		const alt = localizedOptional(source.alt, site)
		const dimensions = photoDimensions(source, rules, taxonomy.dimensions, report)
		const data = photoSchemaOfSite.parse({
			title: plainText(source.title.value, site),
			...(description ? { description } : {}),
			...(caption ? { caption } : {}),
			...(alt ? { alt } : {}),
			status: photoMap.status ?? 'draft',
			...(placeId ? { placeId } : {}),
			...(photoMap.capturedAt ? { capturedAt: photoMap.capturedAt } : {}),
			...(photoMap.publishedAt ? { publishedAt: photoMap.publishedAt } : {}),
			...(photoMap.colorMode ? { colorMode: photoMap.colorMode } : {}),
			favorite: photoMap.favorite ?? false,
			...(photoMap.unlisted ? { unlisted: true } : {}),
			tags: canonicalTags(source, mapping, rules, report),
			...(dimensions ? { dimensions } : {}),
			legacyId: source.legacyId,
		})
		if (photoMap.unlisted) {
			report.push({
				entity: source.legacyId,
				field: 'unlisted',
				action: 'map',
				detail: 'legacy private media folder → unlisted (embeddable, not enumerated)',
			})
		}
		report.push({
			entity: source.legacyId,
			field: 'status/favorite',
			action: photoMap.status || photoMap.favorite !== undefined ? 'map' : 'default',
			detail: photoMap.status
				? `status=published by an explicit mapping decision; favorite=${photoMap.favorite ?? false}`
				: `legacy "${source.status}" ignored; status=draft, favorite=${photoMap.favorite ?? false}`,
		})
		return { id: photoMap.id, data }
	})

	const albums: ContentEntry<AlbumData>[] = mapping.albums.map((albumMap) => {
		const source = requireByLegacyId(corpus.albums, albumMap.legacyId, 'album')
		const hasTranslationGap = reportTranslationQuality(
			source.legacyId,
			{ title: source.title, excerpt: source.excerpt, content: source.content },
			report,
			site,
		)
		if (albumMap.status === 'published' && hasTranslationGap) {
			throw new Error(`Cannot publish ${source.legacyId} with unconfirmed translation`)
		}
		const members = albumMembers(
			source.galleries,
			albumMap.missingPhotoIds,
			mapping.photoDuplicates,
		)
		if (JSON.stringify(members) !== JSON.stringify(albumMap.photoIds)) {
			throw new Error(`Gallery order drift for ${source.legacyId}`)
		}
		const canonicalPhotoIds = albumMap.photoIds.map((legacyId) => {
			const id = photoIdByLegacyNumber.get(legacyId)
			if (!id) throw new Error(`Unmapped gallery photo ${legacyId} on ${source.legacyId}`)
			return id
		})
		const coverId = photoIdByLegacyNumber.get(albumMap.legacyCoverPhotoId)
		if (!coverId) throw new Error(`Unmapped cover photo on ${source.legacyId}`)
		const excerpt = plainText(source.excerpt.value, site)
		const content = plainText(source.content.value, site)
		const description = Object.fromEntries(
			sortedLocales(site).map((locale) => [locale, excerpt[locale] || content[locale]]),
		)
		report.push({
			entity: source.legacyId,
			field: 'coverId',
			action: 'review',
			detail: `${albumMap.legacyCoverPhotoId} → ${coverId} (${albumMap.coverProvenance})`,
		})
		report.push({
			entity: source.legacyId,
			field: 'status',
			action: albumMap.status ? 'map' : 'default',
			detail: albumMap.status
				? 'published by an explicit mapping decision'
				: `legacy "${source.status}" ignored; imported as draft`,
		})
		return {
			id: albumMap.id,
			data: albumSchemaOfSite.parse({
				category: albumMap.category,
				title: plainText(source.title.value, site),
				description,
				status: albumMap.status ?? 'draft',
				coverId,
				photoIds: canonicalPhotoIds,
				legacyId: source.legacyId,
			}),
		}
	})

	const retainedAlbumNumbers = new Set(
		mapping.albums.map((album) => Number(album.legacyId.split(':').at(-1))),
	)
	const dynamicAlbumNumbers = new Set(
		mapping.albumDrops
			.filter((album) => album.reason === 'dynamic-recent')
			.map((album) => Number(album.legacyId.split(':').at(-1))),
	)
	for (const photoMap of mapping.photos) {
		const source = requireByLegacyId(corpus.photos, photoMap.legacyId, 'photo')
		const allowedOmissions = new Set(photoMap.omittedAlbumIds ?? [])
		for (const albumId of source.albumIds) {
			if (!retainedAlbumNumbers.has(albumId) && !allowedOmissions.has(albumId)) {
				throw new Error(`Unexplained reverse album ${albumId} on ${source.legacyId}`)
			}
			if (allowedOmissions.has(albumId)) {
				report.push({
					entity: source.legacyId,
					field: 'albumIds',
					action: 'drop',
					detail: dynamicAlbumNumbers.has(albumId)
						? `legacy dynamic album ${albumId} replaced by derived recent works`
						: `legacy album ${albumId} is not imported`,
				})
			}
		}
	}

	for (const drop of mapping.documentDrops ?? []) {
		requireByLegacyId(corpus.articles, drop.legacyId, 'article drop')
		report.push({
			entity: drop.legacyId,
			field: 'format',
			action: 'drop',
			detail: `post format ${drop.format} skipped by postFormats of the migration source config`,
		})
	}
	for (const { attachmentId, duplicateOf } of mapping.photoDuplicates ?? [])
		report.push({
			entity: attachmentLegacyId(attachmentId),
			field: 'duplicateOf',
			action: 'map',
			detail: `not imported; shown as photo ${photoIdByLegacyNumber.get(duplicateOf)} of ${attachmentLegacyId(duplicateOf)}`,
		})
	reportGalleries(corpus, mapping, rules, report)

	for (const drop of mapping.albumDrops) {
		requireByLegacyId(corpus.albums, drop.legacyId, 'album drop')
		report.push({
			entity: drop.legacyId,
			field: 'album',
			action: 'drop',
			detail: drop.reason,
		})
	}

	// a restored photo is one of the import, so the document never names a photo the site lacks
	const mappedPhotoIds = new Set(mapping.photos.map((photo) => photo.id))
	for (const document of [...mapping.documents.articles, ...mapping.documents.pages])
		for (const photoId of [
			...(document.restores ?? []).map((restore) => restore.photoId),
			...(document.randomGalleries ?? []).flatMap((gallery) => gallery.photoIds),
		])
			if (!mappedPhotoIds.has(photoId))
				throw new Error(
					`Restore of ${photoId} on ${document.legacyId} names a photo the import lacks`,
				)

	const restored: PlacedRestore[] = []
	const documents = [
		...importDocuments('articles', corpus, mapping.documents.articles, restored, report, site),
		...importDocuments('pages', corpus, mapping.documents.pages, restored, report, site),
	]
	return {
		snapshot: {
			albums,
			photos,
			articles: entriesOf<ArticleData>(documents, 'articles'),
			pages: entriesOf<PageData>(documents, 'pages'),
			courses: entriesOf<CourseData>(documents, 'courses'),
			...taxonomy,
		},
		documents,
		restored,
		report: sortReport(report),
	}
}
