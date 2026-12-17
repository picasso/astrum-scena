import { readFile } from 'node:fs/promises'
import { Readable } from 'node:stream'

import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

import { monolingualDump, parseDumpTables, SOURCE_PATH } from '../__fixtures__/wordpress/dump.ts'
import { monolingualAdapter } from '../monolingual.ts'
import { qtranslateAdapter } from '../qtranslate.ts'
import { type SourceConfig, sourceConfigSchema } from '../source-config.ts'
import { type ParsedTables, parseSqlStream, type SqlRecord } from './mysql-dump.ts'
import { extractGalleryRefs, type NormalizeSource, normalizeWordPress } from './normalize.ts'

const SITE = { locales: ['en', 'ru'], referenceLocale: 'ru' } as const

const CONFIG: SourceConfig = sourceConfigSchema.parse(parse(await readFile(SOURCE_PATH, 'utf8')))

// the dump's source config with the given changes, read by the qTranslate adapter
const source = (changes: Partial<SourceConfig> = {}): NormalizeSource => ({
	...CONFIG,
	...changes,
	adapter: qtranslateAdapter(SITE),
})

function post(ID: number, postType: string, overrides: Partial<SqlRecord> = {}): SqlRecord {
	return {
		ID,
		guid: `https://example.test/?p=${ID}`,
		post_content: '',
		post_date: '2020-01-01 00:00:00',
		post_excerpt: '',
		post_mime_type: '',
		post_name: `item-${ID}`,
		post_parent: 0,
		post_status: 'publish',
		post_title: `Item ${ID}`,
		post_type: postType,
		...overrides,
	}
}

function emptyTables(): ParsedTables {
	return {
		wp_postmeta: [],
		wp_posts: [],
		wp_term_relationships: [],
		wp_term_taxonomy: [],
		wp_termmeta: [],
		wp_terms: [],
	}
}

describe('extractGalleryRefs', () => {
	it('extracts ids, folders and tag from a legacy shortcode', () => {
		expect(
			extractGalleryRefs(
				'[gallery kind="justified" ids="1101,1102" albums="5" tag="recent"]',
			),
		).toEqual([{ attachmentIds: [1101, 1102], folderIds: [5], tag: 'recent' }])
	})

	it('reads an unquoted attribute value', () => {
		expect(extractGalleryRefs('[gallery wpmf_folder_id=4]')).toEqual([
			{ attachmentIds: [], folderIds: [4], tag: null },
		])
	})

	it('reads the folder links of both media plugins and flags a gallery of every folder', () => {
		expect(
			extractGalleryRefs(
				'[gallery ids="folder:7,383" randset="true"][gallery wpmf_folder_id="4,5"]',
			),
		).toEqual([
			{ attachmentIds: [383], folderIds: [7], tag: null, dynamic: true },
			{ attachmentIds: [], folderIds: [4, 5], tag: null },
		])
	})

	it('normalizes the case of shortcode attributes', () => {
		expect(extractGalleryRefs('[gallery IDS="24,25" ALBUMS="5" TAG="Recent"]')).toEqual([
			{ attachmentIds: [24, 25], folderIds: [5], tag: 'Recent' },
		])
	})
})

describe('normalizeWordPress', () => {
	it('keeps Gutenberg blocks and termmeta and links tag and folder galleries to photos', () => {
		const tables = emptyTables()
		tables.wp_posts = [
			post(1, 'page', { post_name: 'portfolio' }),
			post(2, 'page', { post_name: 'articles' }),
			post(10, 'page', {
				post_content: '[gallery tag="featured"][gallery albums="101"]',
				post_name: 'album',
				post_parent: 1,
			}),
			post(11, 'page', {
				post_content: '[:ru]Первый[:en]First[:][,][:ru]Второй[:en]Second[:]',
				post_name: 'story',
				post_parent: 2,
			}),
			post(12, 'page', { post_name: 'about' }),
			post(20, 'attachment', {
				post_mime_type: 'image/jpeg',
				post_name: 'tag-photo',
			}),
			post(21, 'attachment', {
				post_mime_type: 'image/jpeg',
				post_name: 'folder-photo',
			}),
		]
		tables.wp_postmeta = [
			{ meta_id: 1, post_id: 20, meta_key: '_wp_attached_file', meta_value: 'tag.jpg' },
			{
				meta_id: 2,
				post_id: 21,
				meta_key: '_wp_attached_file',
				meta_value: 'folder.jpg',
			},
		]
		tables.wp_terms = [
			{ term_id: 100, name: 'Featured', slug: 'featured', term_group: 0 },
			{ term_id: 101, name: 'Folder', slug: 'folder', term_group: 0 },
		]
		tables.wp_term_taxonomy = [
			{
				term_taxonomy_id: 1000,
				term_id: 100,
				taxonomy: 'post_tag',
				description: '',
				parent: 0,
				count: 1,
			},
			{
				term_taxonomy_id: 1001,
				term_id: 101,
				taxonomy: 'wpmf-category',
				description: '',
				parent: 0,
				count: 1,
			},
		]
		tables.wp_term_relationships = [
			{ object_id: 20, term_taxonomy_id: 1000, term_order: 0 },
			{ object_id: 21, term_taxonomy_id: 1001, term_order: 0 },
		]
		tables.wp_termmeta = [
			{ meta_id: 1, term_id: 101, meta_key: 'folder_color', meta_value: '#fff' },
		]

		const normalized = normalizeWordPress(tables, source())
		expect(normalized.articles[0]?.content.blocks).toHaveLength(2)
		expect(normalized.photos.find((photo) => photo.wordpressId === 20)?.albumIds).toEqual([10])
		expect(normalized.photos.find((photo) => photo.wordpressId === 21)?.albumIds).toEqual([10])
		expect(normalized.taxonomies.find((taxonomy) => taxonomy.id === 101)?.meta).toEqual({
			folder_color: ['#fff'],
		})
	})

	it('adds the photos of a tag only to a gallery that names no attachments and no folder photos', () => {
		const tables = emptyTables()
		tables.wp_posts = [
			post(1, 'page', { post_name: 'portfolio' }),
			post(10, 'page', { post_content: '[gallery tag="dusk"]', post_parent: 1 }),
			post(11, 'page', { post_content: '[gallery ids="20" tag="dusk"]', post_parent: 1 }),
			post(12, 'page', {
				post_content: '[gallery albums="101" tag="dusk"]',
				post_parent: 1,
			}),
			post(20, 'attachment', { post_mime_type: 'image/jpeg' }),
			post(21, 'attachment', { post_mime_type: 'image/jpeg' }),
			post(22, 'attachment', { post_mime_type: 'image/jpeg' }),
		]
		tables.wp_terms = [
			{ term_id: 100, name: 'Dusk', slug: 'dusk', term_group: 0 },
			{ term_id: 101, name: 'Folder', slug: 'folder', term_group: 0 },
		]
		tables.wp_term_taxonomy = [
			{
				term_taxonomy_id: 1001,
				term_id: 101,
				taxonomy: CONFIG.media?.taxonomy ?? '',
				description: '',
				parent: 0,
				count: 1,
			},
			{
				term_taxonomy_id: 1000,
				term_id: 100,
				taxonomy: CONFIG.taxonomies.tags[0] ?? '',
				description: '',
				parent: 0,
				count: 1,
			},
		]
		tables.wp_term_relationships = [
			{ object_id: 21, term_taxonomy_id: 1000, term_order: 0 },
			{ object_id: 22, term_taxonomy_id: 1001, term_order: 0 },
		]

		const normalized = normalizeWordPress(tables, source())
		const album = (id: number) => normalized.albums.find((item) => item.wordpressId === id)
		expect(album(10)?.galleries[0]?.tagAttachmentIds).toEqual([21])
		expect(album(11)?.galleries[0]?.tagAttachmentIds).toEqual([21])
		const photo = (id: number) => normalized.photos.find((item) => item.wordpressId === id)
		// a gallery of a folder and a tag takes the folder photos only
		expect(album(12)?.galleries[0]).toMatchObject({
			folderAttachmentIds: [22],
			tagAttachmentIds: [21],
		})
		expect(photo(21)?.albumIds).toEqual([10])
		expect(photo(20)?.albumIds).toEqual([11])
		expect(photo(22)?.albumIds).toEqual([12])
	})

	it('does not classify pages as albums or articles when the roots are missing', () => {
		const tables = emptyTables()
		tables.wp_posts = [post(12, 'page', { post_name: 'about' })]

		const normalized = normalizeWordPress(tables, source())
		expect(normalized.albums).toHaveLength(0)
		expect(normalized.articles).toHaveLength(0)
		expect(normalized.pages.map((page) => page.wordpressId)).toEqual([12])
		expect(normalized.quality.missingClassificationRoots).toEqual(['portfolio', 'articles'])
	})

	it('classifies the synthetic dump and reports its quality issues', async () => {
		const normalized = normalizeWordPress(await parseDumpTables(), source())
		const ids = (items: { wordpressId: number }[]) => items.map((item) => item.wordpressId)
		expect(ids(normalized.albums)).toEqual([1010, 1011, 1012])
		expect(ids(normalized.articles)).toEqual([1020, 1030])
		expect(ids(normalized.pages)).toEqual([1001, 1002, 1003])
		// the PDF attachment is not a photo
		expect(ids(normalized.photos)).toEqual([1101, 1102, 1103, 1104, 1105, 1106, 1107])
		const photo = (id: number) => normalized.photos.find((item) => item.wordpressId === id)
		// by gallery ids, by tag and by media folder
		expect(photo(1101)?.albumIds).toEqual([1010])
		expect(photo(1102)?.albumIds).toEqual([1010])
		expect(photo(1103)?.albumIds).toEqual([1010])
		expect(photo(1101)).toMatchObject({
			width: 1600,
			height: 1067,
			previewFile: '2020/05/harbor-01-150x150.jpg',
		})
		expect(normalized.articles[0]?.content.blocks).toHaveLength(2)
		expect(normalized.taxonomies.map((taxonomy) => taxonomy.taxonomy).sort()).toEqual([
			'category',
			'location',
			'post_tag',
			'wpmf-category',
		])
		expect(normalized.quality).toMatchObject({
			brokenGalleryAttachmentIds: [1199],
			missingClassificationRoots: [],
			unparsedAttachmentMetadata: [],
			orphanPhotoIds: [1104, 1105],
		})
		expect(normalized.quality.missingTranslations).toEqual(
			expect.arrayContaining([
				{ id: 'wp:album:1011', locales: ['en'] },
				{ id: 'wp:attachment:1105', locales: ['en'] },
			]),
		)
		expect(normalized.quality.ambiguousNeutralLanguage).toEqual(
			expect.arrayContaining(['wp:attachment:1104', 'wp:attachment:1104:alt']),
		)
	})

	it('lists the entities whose fields carry blocks of other languages', () => {
		const tables = emptyTables()
		tables.wp_posts = [
			post(1, 'page', { post_name: 'portfolio' }),
			post(2, 'page', { post_name: 'articles' }),
			post(10, 'page', { post_parent: 1, post_title: '[:ru]Причал[:en]Pier[:de]Kai[:]' }),
			post(11, 'page', { post_parent: 1, post_title: '[:ru]Маяк[:en]Lighthouse[:]' }),
			post(20, 'attachment', {
				post_excerpt: '[:ru]Подпись[:en]Caption[:fr]Légende[:]',
				post_mime_type: 'image/jpeg',
			}),
		]
		tables.wp_terms = [
			{ term_id: 100, name: '[:ru]Море[:en]Sea[:it]Mare[:]', slug: 'sea', term_group: 0 },
			{ term_id: 101, name: '[:ru]Берег[:en][:]', slug: 'shore', term_group: 0 },
		]
		tables.wp_term_taxonomy = [
			{
				term_taxonomy_id: 1000,
				term_id: 100,
				taxonomy: 'post_tag',
				description: '',
				parent: 0,
				count: 0,
			},
			{
				term_taxonomy_id: 1001,
				term_id: 101,
				taxonomy: 'post_tag',
				description: '',
				parent: 0,
				count: 0,
			},
		]

		const normalized = normalizeWordPress(tables, source())
		expect(normalized.albums.find((album) => album.wordpressId === 10)?.title).toEqual({
			value: { ru: 'Причал', en: 'Pier' },
			missing: [],
			otherLanguages: ['de'],
		})
		expect(normalized.quality.foreignLanguageBlocks).toEqual([
			'wp:album:10',
			'wp:attachment:20',
			'wp:post_tag:100',
		])
		const missing = normalized.quality.missingTranslations.map((item) => item.id)
		expect(missing).toContain('wp:post_tag:101')
		expect(missing).not.toContain('wp:post_tag:100')
	})
})

describe('normalizeWordPress by the migration source config', () => {
	it('classifies under every root it names and lists the roots it does not find', () => {
		const tables = emptyTables()
		tables.wp_posts = [
			post(1, 'page', { post_name: 'men' }),
			post(2, 'page', { post_name: 'women' }),
			post(3, 'page', { post_name: 'notes' }),
			post(10, 'page', { post_parent: 1 }),
			post(11, 'page', { post_parent: 2 }),
			post(12, 'page', { post_parent: 3 }),
		]
		const normalized = normalizeWordPress(
			tables,
			source({
				roots: {
					albums: [{ page: 'men' }, { page: 'women' }, { page: 'juniors' }],
					articles: [{ page: 'notes' }],
				},
			}),
		)
		expect(normalized.albums.map((album) => album.wordpressId)).toEqual([10, 11])
		expect(normalized.articles.map((article) => article.wordpressId)).toEqual([12])
		expect(normalized.quality.missingClassificationRoots).toEqual(['juniors'])
	})

	it('keeps the albums of a skipped root, each with the slug of its root', () => {
		const tables = emptyTables()
		tables.wp_posts = [
			post(1, 'page', { post_name: 'portfolio' }),
			post(10, 'page', { post_parent: 1 }),
		]
		const normalized = normalizeWordPress(tables, source({ skipPages: ['portfolio'] }))
		expect(normalized.pages).toEqual([])
		expect(normalized.albums.map((album) => [album.wordpressId, album.root])).toEqual([
			[10, 'portfolio'],
		])
	})

	it('leaves the skipped pages out of the corpus and lists them', () => {
		const tables = emptyTables()
		tables.wp_posts = [
			post(1, 'page', { post_name: 'portfolio' }),
			post(2, 'page', { post_name: 'faq' }),
			post(3, 'page', { post_name: 'about' }),
		]
		const normalized = normalizeWordPress(tables, source({ skipPages: ['faq'] }))
		expect(normalized.pages.map((page) => page.slug)).toEqual(['portfolio', 'about'])
		expect(normalized.quality.skippedPages).toEqual([{ id: 'wp:page:2', slug: 'faq' }])
	})

	it('joins no photo to an album through a folder without media folders', async () => {
		const normalized = normalizeWordPress(await parseDumpTables(), source({ media: undefined }))
		const photo = normalized.photos.find((item) => item.wordpressId === 1103)
		expect(photo?.albumIds).toEqual([])
		expect(normalized.quality.orphanPhotoIds).toContain(1103)
	})

	it.each(['en', 'ru'] as const)(
		'reads the %s dump of a monolingual site with the monolingual adapter',
		async (locale) => {
			const tables = await parseSqlStream(Readable.from([await monolingualDump(locale)]))
			const normalized = normalizeWordPress(tables, {
				...CONFIG,
				adapter: monolingualAdapter({ locales: [locale], referenceLocale: locale }),
			})
			expect(normalized.albums.length).toBeGreaterThan(0)
			expect(normalized.articles.length).toBeGreaterThan(0)
			expect(normalized.photos.length).toBeGreaterThan(0)
			const album = normalized.albums.find((item) => item.wordpressId === 1012)
			expect(album?.title).toEqual({
				value: { [locale]: locale === 'en' ? 'Salt Flats' : 'Солончак' },
				missing: [],
			})
			expect(normalized.quality.missingTranslations).toEqual([])
			expect(normalized.quality.ambiguousNeutralLanguage).toEqual([])
		},
	)
})
