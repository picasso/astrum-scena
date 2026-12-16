import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parse } from 'yaml'

import {
	loadSyntheticInputs,
	readDataFixture,
	type SyntheticInputs,
} from './__fixtures__/migration/site.ts'
import {
	DEFAULT_MIGRATION,
	mediaDump,
	mediaSource,
	type MediaVariant,
	removeDir,
} from './__fixtures__/wordpress/dump.ts'
import { QUALITY_REPORT } from './cli/commands/normalize.ts'
import { type ContentDecisions, parseContentDecisions } from './decisions.ts'
import { buildFullDraftCandidate, reconcileFullCandidate } from './full-mapping.ts'
import type { ImportCandidate } from './importer.ts'
import { qtranslateAdapter } from './qtranslate.ts'
import { type SourceConfig, sourceConfigSchema } from './source-config.ts'
import { parseSqlStream } from './wordpress/mysql-dump.ts'
import { type NormalizedWordPress, normalizeWordPress } from './wordpress/normalize.ts'

// the synthetic dumps of both media library plugins, each with a video post and a post with an
// embed, normalized by the CLI into a synthetic site and built into the import candidate

const DECISIONS_OF_POSTS = [
	{
		legacyId: 'wp:article:1032',
		action: 'import',
		canonical: { collection: 'articles', id: 'pier-video' },
		reason: 'a video post',
		translationAction: 'translate',
	},
	{
		legacyId: 'wp:article:1033',
		action: 'import',
		canonical: { collection: 'articles', id: 'harbor-player' },
		reason: 'a post with an embedded player',
		translationAction: 'translate',
	},
]

type Variant = {
	sql: string
	synthetic: SyntheticInputs
	decisions: ContentDecisions
	normalized: NormalizedWordPress
}

const variants = new Map<MediaVariant, Variant>()

async function loadVariant(variant: MediaVariant): Promise<Variant> {
	const [sql, source] = await Promise.all([mediaDump(variant), mediaSource(variant)])
	const synthetic = await loadSyntheticInputs('bilingual', { sql, source })
	const raw = (await readDataFixture('decisions')) as { articles: unknown[] }
	const decisions = parseContentDecisions(
		{ ...raw, articles: [...raw.articles, ...DECISIONS_OF_POSTS] },
		synthetic.site.locales,
	)
	const config = sourceConfigSchema.parse(parse(source))
	const normalized = normalizeWordPress(await parseSqlStream(Readable.from([sql])), {
		...config,
		adapter: qtranslateAdapter(synthetic.site),
	})
	return { sql, synthetic, decisions, normalized }
}

beforeAll(async () => {
	for (const variant of ['zu-media', 'wp-media-folder'] as const)
		variants.set(variant, await loadVariant(variant))
}, 60_000)

afterAll(async () => {
	for (const { synthetic } of variants.values()) await removeDir(synthetic.workspace)
})

const variantOf = (variant: MediaVariant): Variant => variants.get(variant)!

function candidateOf(
	variant: MediaVariant,
	changes: { source?: Partial<SourceConfig>; corpus?: SyntheticInputs['corpus'] } = {},
): ImportCandidate {
	const { synthetic, decisions } = variantOf(variant)
	return buildFullDraftCandidate(
		{ ...synthetic.inputs, decisions, ...(changes.corpus ? { corpus: changes.corpus } : {}) },
		synthetic.siteTaxonomy,
		synthetic.site,
		{ ...synthetic.source, ...changes.source },
	)
}

const albumPhotos = (candidate: ImportCandidate, id: string) =>
	candidate.snapshot.albums.find((album) => album.id === id)?.data.photoIds

const unlisted = (candidate: ImportCandidate) =>
	candidate.snapshot.photos
		.filter((photo) => photo.data.unlisted)
		.map((photo) => photo.id)
		.sort()

const reportOf = (candidate: ImportCandidate, entity: string) =>
	candidate.report.filter((item) => item.entity === entity)

describe('the media library adapters', () => {
	it('zu-media: a folder gallery fills the album, a locked folder and its child are unlisted', () => {
		const candidate = candidateOf('zu-media')
		expect(albumPhotos(candidate, 'salt-flats')).toEqual(['salt-dawn', 'salt-crust'])
		expect(unlisted(candidate)).toEqual(['harbor-lighthouse', 'harbor-pier'])
		const { normalized } = variantOf('zu-media')
		const photo = (id: number) => normalized.photos.find((item) => item.wordpressId === id)
		// a randset of one folder joins its photos to the album
		expect(photo(1103)?.albumIds).toEqual([1010])
		expect(normalized.taxonomies.find((term) => term.id === 303)?.meta).toMatchObject({
			lock: ['1'],
		})
	})

	it('WP Media Folder: the photos of every folder of the gallery fill the album', () => {
		const candidate = candidateOf('wp-media-folder')
		expect(albumPhotos(candidate, 'salt-flats')).toEqual(['salt-dawn', 'salt-crust'])
		// private by its name; the lock zu-media keeps means nothing to this plugin
		expect(unlisted(candidate)).toEqual(['harbor-pier'])
	})

	it.each(['zu-media', 'wp-media-folder'] as const)(
		'%s: reconciles the candidate with the decisions',
		(variant) => {
			const reconciliation = reconcileFullCandidate(
				candidateOf(variant),
				variantOf(variant).decisions,
			)
			expect(reconciliation.imported).toMatchObject({ albums: 1, photos: 4, articles: 3 })
			expect(reconciliation.skipped).toBe(0)
		},
	)

	it.each(['zu-media', 'wp-media-folder'] as const)(
		'%s: lists the missing media and the missing folder in both reports',
		async (variant) => {
			const { normalized, synthetic } = variantOf(variant)
			expect(normalized.quality).toMatchObject({
				brokenGalleryAttachmentIds: [1199],
				brokenGalleryFolderIds: [399],
			})
			const quality = await readFile(
				path.join(synthetic.root, DEFAULT_MIGRATION.reportsDir, QUALITY_REPORT),
				'utf8',
			)
			expect(quality).toContain('`399`')
			const details = reportOf(candidateOf(variant), 'wp:album:1010').map(
				(item) => item.detail,
			)
			expect(details).toContain('attachment 1199 is missing from the corpus')
			expect(details).toEqual(
				expect.arrayContaining([
					expect.stringMatching(/^media folder 399 is missing from /),
				]),
			)
		},
	)

	it('zu-media: lists a gallery of every folder as dynamic instead of expanding it', () => {
		expect(variantOf('zu-media').normalized.quality.dynamicGalleries).toEqual(['wp:album:1010'])
		expect(reportOf(candidateOf('zu-media'), 'wp:album:1010')).toContainEqual({
			entity: 'wp:album:1010',
			field: 'galleries[4]',
			action: 'review',
			detail: 'dynamic gallery of every media folder, not expanded',
		})
	})
})

describe('the post formats', () => {
	const document = (candidate: ImportCandidate, key: string, locale: string) =>
		candidate.documents.find(
			(item) => item.entry.data.translationKey === key && item.entry.data.locale === locale,
		)

	it('keeps the corpus format of each article, standard without a term', () => {
		const { synthetic } = variantOf('zu-media')
		const format = (id: string) =>
			synthetic.corpus.articles.find((article) => article.legacyId === id)?.format
		expect(format('wp:article:1032')).toBe('video')
		expect(format('wp:article:1033')).toBe('standard')
		expect(format('wp:article:1020')).toBe('standard')
	})

	it('imports a video post as an article whose embed stays a link, listed for review', () => {
		const candidate = candidateOf('zu-media')
		const english = document(candidate, 'pier-video', 'en')
		expect(english?.collection).toBe('articles')
		expect(english?.body).toContain('(<https://video.example/1>)')
		expect(reportOf(candidate, 'wp:article:1032')).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ field: 'format', action: 'review' }),
				{
					entity: 'wp:article:1032',
					field: 'content.en.embed',
					action: 'review',
					detail: 'video embed kept as a link: https://video.example/1',
				},
			]),
		)
	})

	it('lists an embed the import strips from another article as dropped', () => {
		const candidate = candidateOf('zu-media')
		expect(document(candidate, 'harbor-player', 'en')?.body).toBe('A post with an embed.')
		expect(reportOf(candidate, 'wp:article:1033')).toContainEqual({
			entity: 'wp:article:1033',
			field: 'content.en.embed',
			action: 'drop',
			detail: 'embed removed: https://video.example/2',
		})
	})

	it('leaves out an article of a skipped format and lists it', () => {
		const candidate = candidateOf('zu-media', { source: { postFormats: { video: 'skip' } } })
		expect(document(candidate, 'pier-video', 'en')).toBeUndefined()
		expect(reportOf(candidate, 'wp:article:1032')).toEqual([
			{
				entity: 'wp:article:1032',
				field: 'format',
				action: 'drop',
				detail: 'post format video skipped by postFormats of the migration source config',
			},
		])
		const reconciliation = reconcileFullCandidate(candidate, variantOf('zu-media').decisions)
		expect(reconciliation.skipped).toBe(1)
		expect(reconciliation.imported.articles).toBe(2)
	})

	it('fails before the import on a format the config does not name', async () => {
		const { sql, synthetic } = variantOf('zu-media')
		const tables = await parseSqlStream(
			Readable.from([sql.replaceAll('post-format-video', 'post-format-chat')]),
		)
		const normalized = normalizeWordPress(tables, {
			...synthetic.source,
			adapter: qtranslateAdapter(synthetic.site),
		})
		const corpus = { ...synthetic.corpus, articles: normalized.articles }
		expect(corpus.articles.find((article) => article.wordpressId === 1032)?.format).toBe('chat')
		expect(() => candidateOf('zu-media', { corpus })).toThrow(
			'Post formats missing from postFormats of the migration source config, which names each as article or skip: wp:article:1032 (chat)',
		)
		expect(() => candidateOf('zu-media', { source: { postFormats: {} } })).toThrow(
			'wp:article:1032 (video)',
		)
	})
})
