import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type { Locale } from '@picasso-ai/astrum-scena/migration'
import { z } from 'astro/zod'

import type { SiteLanguages } from './language.ts'
import type { LegacyContent, LegacyPhoto, LegacyTaxonomy } from './wordpress/normalize.ts'

// the normalized corpus `normalize` writes, read back whole. Rows are validated against schemas
// mirroring the legacy types of `wordpress/normalize.ts`, and errors are aggregated so one broken
// row does not mask the rest

// a localized value holds exactly the site's locales, and `missing` only non-reference ones; a field
// of the adapter may add its blocks
const corpusSchemasFor = ({ locales, referenceLocale }: SiteLanguages) => {
	const localeSchema = z.enum(locales as [Locale, ...Locale[]])
	const localizedValueSchema = z
		.object(Object.fromEntries(locales.map((locale) => [locale, z.string()])))
		.strict()
	const parseResultSchema = z
		.object({
			value: localizedValueSchema,
			missing: z.array(
				localeSchema.refine(
					(locale) => locale !== referenceLocale,
					'the reference locale is never missing',
				),
			),
			otherLanguages: z.array(z.string()).optional(),
		})
		.strict()
	const parseFieldResultSchema = parseResultSchema
		.extend({ blocks: z.array(parseResultSchema).optional() })
		.strict()

	const galleryRefSchema = z
		.object({
			attachmentIds: z.array(z.number()),
			folderIds: z.array(z.number()),
			tag: z.string().nullable(),
			dynamic: z.literal(true).optional(),
			folderAttachmentIds: z.array(z.number()).optional(),
			tagAttachmentIds: z.array(z.number()).optional(),
		})
		.strict()

	const legacyTermRefSchema = z
		.object({
			id: z.number(),
			name: z.string(),
			slug: z.string(),
			taxonomy: z.string(),
		})
		.strict()

	return {
		content: z
			.object({
				content: parseFieldResultSchema,
				date: z.string(),
				excerpt: parseFieldResultSchema,
				format: z.string().min(1).optional(),
				galleries: z.array(galleryRefSchema),
				legacyId: z.string(),
				parentId: z.number(),
				protected: z.literal(true).optional(),
				root: z.string().min(1).optional(),
				slug: z.string(),
				status: z.string(),
				title: parseFieldResultSchema,
				type: z.enum(['album', 'article', 'page']),
				url: z.string(),
				wordpressId: z.number(),
			})
			.strict(),
		photo: z
			.object({
				albumIds: z.array(z.number()),
				alt: parseFieldResultSchema,
				caption: parseFieldResultSchema,
				description: parseFieldResultSchema,
				dominantColor: z.string().nullable(),
				file: z.string().nullable(),
				height: z.number().nullable(),
				legacyId: z.string(),
				mimeType: z.string(),
				previewFile: z.string().nullable(),
				slug: z.string(),
				status: z.string(),
				terms: z.array(legacyTermRefSchema),
				title: parseFieldResultSchema,
				url: z.string(),
				width: z.number().nullable(),
				wordpressId: z.number(),
			})
			.strict(),
		taxonomy: z
			.object({
				count: z.number(),
				description: parseResultSchema,
				id: z.number(),
				meta: z.record(z.string(), z.array(z.string())),
				name: parseResultSchema,
				parentId: z.number(),
				slug: z.string(),
				taxonomy: z.string(),
			})
			.strict(),
	}
}

// every entity of the corpus, by kind
export type NormalizedCorpus = {
	albums: LegacyContent[]
	articles: LegacyContent[]
	pages: LegacyContent[]
	photos: LegacyPhoto[]
	taxonomies: LegacyTaxonomy[]
}

// the raw text of each corpus file
export type NormalizedCorpusContents = Record<
	'albums' | 'articles' | 'pages' | 'photos' | 'taxonomies',
	string
>

export const CORPUS_FILE = {
	albums: 'albums.jsonl',
	articles: 'articles.jsonl',
	pages: 'pages.jsonl',
	photos: 'photos.jsonl',
	taxonomies: 'taxonomies.jsonl',
} as const

// collects errors instead of throwing so the report covers every bad line
function validateLines<Schema extends z.ZodTypeAny>(
	file: string,
	content: string,
	schema: Schema,
	issues: string[],
): z.infer<Schema>[] {
	const rows: z.infer<Schema>[] = []
	content.split('\n').forEach((line, index) => {
		const trimmed = line.trim()
		if (!trimmed) return
		const lineNumber = index + 1
		let json: unknown
		try {
			json = JSON.parse(trimmed)
		} catch (error) {
			issues.push(`${file}:${lineNumber} invalid JSON: ${(error as Error).message}`)
			return
		}
		const parsed = schema.safeParse(json)
		if (!parsed.success) {
			for (const issue of parsed.error.issues) {
				const location = issue.path.join('.') || '(root)'
				issues.push(`${file}:${lineNumber} ${location}: ${issue.message}`)
			}
			return
		}
		rows.push(parsed.data)
	})
	return rows
}

// the corpus of the site's locales: a corpus written for other locales fails, since `normalize` must
// write it again from the dump
export function parseNormalizedCorpus(
	contents: NormalizedCorpusContents,
	site: SiteLanguages,
): NormalizedCorpus {
	const issues: string[] = []
	const schemas = corpusSchemasFor(site)
	const validate = <Row>(kind: keyof typeof CORPUS_FILE, schema: z.ZodTypeAny): Row[] =>
		validateLines(CORPUS_FILE[kind], contents[kind], schema, issues) as Row[]
	const corpus: NormalizedCorpus = {
		albums: validate<LegacyContent>('albums', schemas.content),
		articles: validate<LegacyContent>('articles', schemas.content),
		pages: validate<LegacyContent>('pages', schemas.content),
		photos: validate<LegacyPhoto>('photos', schemas.photo),
		taxonomies: validate<LegacyTaxonomy>('taxonomies', schemas.taxonomy),
	}
	if (issues.length > 0) {
		throw new Error(
			`Normalized corpus validation failed (${issues.length} issue${
				issues.length === 1 ? '' : 's'
			}):\n${issues.join('\n')}`,
		)
	}
	return corpus
}

// `directory` is the `normalized/` directory of the corpus
export async function loadNormalizedCorpus(
	directory: string,
	site: SiteLanguages,
): Promise<NormalizedCorpus> {
	const [albums, articles, pages, photos, taxonomies] = await Promise.all([
		readFile(path.join(directory, CORPUS_FILE.albums), 'utf8'),
		readFile(path.join(directory, CORPUS_FILE.articles), 'utf8'),
		readFile(path.join(directory, CORPUS_FILE.pages), 'utf8'),
		readFile(path.join(directory, CORPUS_FILE.photos), 'utf8'),
		readFile(path.join(directory, CORPUS_FILE.taxonomies), 'utf8'),
	])
	return parseNormalizedCorpus({ albums, articles, pages, photos, taxonomies }, site)
}
