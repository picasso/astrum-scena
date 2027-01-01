import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse, stringify } from 'yaml'

import { writeMigrationSite, writeTrialSite } from './__fixtures__/migration/site.ts'
import { DEFAULT_MIGRATION, makeTempDir, removeDir } from './__fixtures__/wordpress/dump.ts'
import { runCli } from './cli/run.ts'
import type { ContentDecisionsInput } from './decisions.ts'
import { CORPUS_FILE } from './legacy-corpus.ts'
import { DATA_FILE, migrationPaths, REPORT_FILE } from './paths.ts'

// the first import of a site of one locale, with nothing but the corpus and the drafted decisions: no
// master registry, no editorial and no translation contract

const ALIASES = {
	version: 1,
	tagAliases: { dusk: 'dusk' },
	tagDrops: [],
	geographicTagDrops: [],
	locationAliases: { 'northern-coast': 'amber-bay' },
	locationDrops: [],
}

let workspace: string
let root: string

beforeEach(async () => {
	workspace = await makeTempDir()
	root = path.join(workspace, 'site')
})

afterEach(() => removeDir(workspace))

async function run(command: string) {
	const out: string[] = []
	const err: string[] = []
	const code = await runCli([command, '--root', root], {
		cwd: workspace,
		env: {},
		out: (line) => out.push(line),
		err: (line) => err.push(line),
	})
	return { code, out: out.join('\n'), err: err.join('\n') }
}

async function succeed(command: string): Promise<string> {
	const result = await run(command)
	expect(result.err).toBe('')
	expect(result.code).toBe(0)
	return result.out
}

const dataPath = (name: string) => path.join(root, DEFAULT_MIGRATION.dataDir, name)
const decisionsPath = () => dataPath(DATA_FILE.decisions)
const read = (...segments: string[]) => readFile(path.join(root, ...segments), 'utf8')

const readDraft = async (): Promise<ContentDecisionsInput> =>
	parse(await readFile(decisionsPath(), 'utf8')) as ContentDecisionsInput

async function editDraft(change: (draft: ContentDecisionsInput) => void): Promise<void> {
	const draft = await readDraft()
	change(draft)
	await writeFile(decisionsPath(), stringify(draft))
}

// the owner's answer to every question of the draft: agreed, and the photo without a place stays out
function answerAll(draft: ContentDecisionsInput): void {
	for (const entry of [
		...draft.albums,
		...draft.attachments,
		...draft.articles,
		...draft.pages,
		...draft.documentMedia,
	])
		delete entry.reviewItems
	for (const media of draft.documentMedia)
		media.restores = (media.restores ?? []).filter((restore) => restore.placement)
}

describe('decisions:draft', () => {
	beforeEach(() => writeTrialSite(workspace, root))

	it('covers every record of the corpus, publishes nothing and signs nothing as the owner', async () => {
		expect(await succeed('decisions:draft')).toContain('coverage: 3/10/4/4')
		const text = await readFile(decisionsPath(), 'utf8')
		expect(text).not.toContain('published\n')
		expect(text).not.toContain('owner-review')
		const draft = await readDraft()
		const dispositions = Object.fromEntries(
			[...draft.albums, ...draft.attachments, ...draft.articles, ...draft.pages].map(
				(entry) => [
					entry.legacyId,
					entry.canonical
						? `${entry.canonical.collection}/${entry.canonical.id}`
						: entry.action,
				],
			),
		)
		expect(dispositions).toEqual({
			'wp:album:1010': 'albums/harbor-lights',
			'wp:album:1011': 'exclude',
			'wp:album:1012': 'albums/salt-flats',
			'wp:attachment:1101': 'photos/harbor-01',
			'wp:attachment:1102': 'photos/harbor-02',
			'wp:attachment:1103': 'photos/harbor-03',
			'wp:attachment:1104': 'exclude',
			'wp:attachment:1105': 'exclude',
			'wp:attachment:1106': 'photos/salt-01',
			'wp:attachment:1107': 'photos/salt-02',
			'wp:attachment:1108': 'exclude',
			'wp:attachment:1109': 'photos/zakat',
			'wp:attachment:1110': 'photos/salt-02-2',
			'wp:article:1020': 'articles/field-notes',
			'wp:article:1030': 'articles/first-snow',
			'wp:article:1040': 'articles/zakat-v-gavani',
			'wp:article:1041': 'exclude',
			'wp:page:1001': 'exclude',
			'wp:page:1002': 'exclude',
			'wp:page:1003': 'pages/about',
			'wp:page:1004': 'pages/contacts',
		})
		expect(draft.albums[0]!.missingAttachments).toEqual([1199])
		expect(draft.attachments.find((entry) => entry.duplicateOf)).toMatchObject({
			legacyId: 'wp:attachment:1108',
			duplicateOf: 'wp:attachment:1101',
		})
	})

	it('leaves what the corpus does not settle to the owner, which keeps the check red', async () => {
		await succeed('decisions:draft')
		const check = await run('decisions:check')
		expect(check.code).toBe(1)
		for (const question of [
			'wp:album:1010: the corpus lacks the photos 1199',
			'wp:album:1011: the album has no photos to import',
			'wp:attachment:1108: compare it with wp:attachment:1101',
			'wp:attachment:1109: the ID is transliterated from a non-ASCII name',
			'wp:attachment:1110: the ID salt-02 was taken',
			'wp:article:1040: the ID is transliterated',
			'wp:page:1004: decide whether the new site needs this page',
			'wp:article:1040 photo 1110: no paragraph of the ru text after the photo',
		])
			expect(check.err).toContain(question)
		expect(check.err).toContain('9 unresolved blocking review item(s)')
	})

	it('refuses to replace a contract and writes nothing', async () => {
		await writeFile(decisionsPath(), 'the work of the owner\n')
		const result = await run('decisions:draft')
		expect(result.code).toBe(1)
		expect(result.err).toContain(`${DATA_FILE.decisions} is there already`)
		expect(await readFile(decisionsPath(), 'utf8')).toBe('the work of the owner\n')
		expect((await readdir(dataPath('.'))).filter((name) => name.endsWith('.tmp'))).toEqual([])
	})
})

describe('the import of the drafted decisions', () => {
	beforeEach(() => writeTrialSite(workspace, root))

	it('brings the site in with no other data than the aliases of its terms', async () => {
		await succeed('decisions:draft')
		await editDraft(answerAll)
		await succeed('decisions:review')
		expect(await succeed('decisions:check')).toContain('masters:  0 matched')

		// a term the owner has not decided still stops the import
		const unmapped = await run('import')
		expect(unmapped.code).toBe(1)
		expect(unmapped.err).toMatch(/Unmapped .*on wp:attachment:/)
		await writeFile(dataPath(DATA_FILE.taxonomyAliases), stringify(ALIASES))
		await succeed('import')

		for (const name of [
			'albumEditorial',
			'photoEditorial',
			'publicationInput',
			'translations',
		] as const)
			expect(existsSync(dataPath(DATA_FILE[name])), name).toBe(false)
		expect(existsSync(path.join(root, 'data/images/masters.jsonl'))).toBe(false)

		// the photo uploaded twice stands once, the one the corpus lacks is skipped
		const album = parse(await read('src/content/albums/harbor-lights.yaml')) as {
			category: string
			photoIds: string[]
		}
		expect(album.category).toBe('journeys')
		expect(album.photoIds).toEqual(['harbor-01', 'harbor-02', 'harbor-03'])
		expect(await readdir(path.join(root, 'src/content/photos'))).not.toContain(
			'harbor-01-2.yaml',
		)

		// each photo is back before its paragraph, the duplicate as the photo it repeats
		const article = await read('src/content/articles/zakat-v-gavani.ru.mdx')
		expect(article.slice(article.indexOf('---', 3) + 3).trim()).toBe(
			[
				'Мы вышли к воде вечером и долго ждали света.',
				'<WrapAround imageId="zakat" />',
				'Мы вышли к воде вечером и увидели маяк на том берегу.',
				'<WrapAround imageId="harbor-01" />',
				'Причал **пустой**, лодки ушли.',
			].join('\n\n'),
		)
		expect(await read('src/content/articles/field-notes.ru.md')).toContain('status: draft')

		const report = await read(DEFAULT_MIGRATION.reportsDir, REPORT_FILE.importReport)
		expect(report).toMatch(/wp:album:1010.*missingAttachments/)
		expect(report).toMatch(/wp:attachment:1108.*shown as photo harbor-01 of wp:attachment:1101/)
		expect(report).toMatch(
			/wp:article:1040.*attachment 1109 → photo zakat before its anchor \(ru\)/,
		)
		expect(report).toContain('возвращено в тексты фото: **2**')
		expect(report).not.toContain('About-страница')

		const review = await read(DEFAULT_MIGRATION.reportsDir, REPORT_FILE.contentReview)
		expect(review).toContain('## Фото, возвращённые в тексты')
		expect(review).toContain('«Мы вышли к воде вечером и увидели»')
		expect(review).toContain('## Повторы фото')
		expect(review).toContain('## Фото, которых нет в корпусе')
		await succeed('translations:review')
		await succeed('translations:check')
	})

	it('names an anchor the text lacks before the import does', async () => {
		await succeed('decisions:draft')
		await editDraft((draft) => {
			answerAll(draft)
			for (const restore of draft.documentMedia[0]!.restores ?? [])
				restore.placement = { ru: `Нет такого ${restore.legacyAttachmentId}` }
		})
		const check = await run('decisions:check')
		expect(check.code).toBe(1)
		expect(check.err).toContain(
			'Restore of zakat on wp:article:1040: the ru body has no block with the anchor "Нет такого 1109"',
		)
		expect(check.err).toContain('Restore of harbor-01 on wp:article:1040')
	})

	it('takes registry rows without a file as photos without a master', async () => {
		await succeed('decisions:draft')
		await editDraft(answerAll)
		await succeed('decisions:review')
		const registry = path.join(root, 'data/images/masters.jsonl')
		await mkdir(path.dirname(registry), { recursive: true })
		await writeFile(
			registry,
			'{"schemaVersion":1}\n{"legacyId":"wp:attachment:1101","masterFilename":null,"masterSha256":null,"status":"missing"}\n',
		)
		await succeed('decisions:review')
		expect(await succeed('decisions:check')).toContain('masters:  0 matched')
	})
})

describe('a site of two locales', () => {
	beforeEach(() => writeMigrationSite(workspace, root))

	// the texts of the article with the approved translation, by locale
	async function editTexts(change: (texts: Record<string, string>) => object): Promise<void> {
		const file = path.join(migrationPaths(root).normalized, CORPUS_FILE.articles)
		const rows = (await readFile(file, 'utf8')).split('\n').map((line) => {
			if (!line.includes('"wp:article:1020"')) return line
			const row = JSON.parse(line) as { content: { value: Record<string, string> } }
			return JSON.stringify({
				...row,
				content: { ...row.content, value: change(row.content.value) },
			})
		})
		await writeFile(file, rows.join('\n'))
	}

	// a photo at the start of each text of the article, put back at the given anchors
	async function addPhoto(placement: Record<string, string>): Promise<void> {
		await editTexts((texts) =>
			Object.fromEntries(
				Object.entries(texts).map(([locale, text]) => [
					locale,
					`<img class="wp-image-1106" />\n\n${text}`,
				]),
			),
		)
		await editDraft((contract) => {
			contract.documentMedia = [
				{
					legacyId: 'wp:article:1020',
					inProseAttachmentIds: [1106],
					disposition: 'defer',
					reason: 'back into the text',
					restores: [{ legacyAttachmentId: 1106, placement }],
				},
			]
		})
		await run('decisions:review')
	}

	const RU = 'Первый абзац'

	it('puts a photo into the approved translation by the anchor of its own text', async () => {
		await addPhoto({ ru: RU, en: 'The first paragraph' })
		await succeed('decisions:check')
		await succeed('import')
		const block = '<WrapAround imageId="salt-dawn" />\n\n'
		expect(await read('src/content/articles/field-notes.en.mdx')).toContain(
			`${block}The first paragraph, then the second one.`,
		)
		expect(await read('src/content/articles/field-notes.ru.mdx')).toContain(`${block}${RU}`)
	})

	it('names an anchor the approved translation lacks', async () => {
		await addPhoto({ ru: RU, en: 'A third paragraph' })
		const check = await run('decisions:check')
		expect(check.code).toBe(1)
		expect(check.err).toContain(
			'Restore of salt-dawn on wp:article:1020: the en body has no block with the anchor "A third paragraph"',
		)
	})

	it('names an anchor of a random gallery alone the approved translation lacks', async () => {
		const file = path.join(migrationPaths(root).normalized, CORPUS_FILE.articles)
		const rows = (await readFile(file, 'utf8')).split('\n').map((line) =>
			line.includes('"wp:article:1020"')
				? JSON.stringify({
						...(JSON.parse(line) as object),
						galleries: [
							{ attachmentIds: [1106], folderIds: [], tag: null, dynamic: true },
						],
					})
				: line,
		)
		await writeFile(file, rows.join('\n'))
		const check = async (en: string) => {
			await editDraft((contract) => {
				contract.documentMedia = [
					{
						legacyId: 'wp:article:1020',
						galleryAttachmentIds: [1106],
						disposition: 'defer',
						reason: 'back into the text',
						randomGalleries: [
							{ position: 0, randomCount: 1, placement: { ru: RU, en } },
						],
					},
				]
			})
			await run('decisions:review')
			return run('decisions:check')
		}
		const good = await check('The first paragraph')
		expect(good.err).toBe('')
		expect(good.code).toBe(0)
		const bad = await check('A third paragraph')
		expect(bad.code).toBe(1)
		expect(bad.err).toMatch(
			/Random gallery .* on wp:article:1020: the en body has no block with the anchor "A third paragraph"/,
		)
	})

	type CorpusRow = { legacyId?: string; id?: number; name?: { value: object }; terms?: object[] }

	async function editRows(name: keyof typeof CORPUS_FILE, change: (rows: CorpusRow[]) => void) {
		const file = path.join(migrationPaths(root).normalized, CORPUS_FILE[name])
		const rows = (await readFile(file, 'utf8'))
			.trimEnd()
			.split('\n')
			.map((line) => JSON.parse(line) as CorpusRow)
		change(rows)
		await writeFile(file, `${rows.map((row) => JSON.stringify(row)).join('\n')}\n`)
	}

	// the article shows a gallery of every folder: both salt photos are in an open folder, the pier is
	// also in a private one, the lighthouse in none
	async function addEveryFolderGallery(): Promise<void> {
		const photo = (rows: CorpusRow[], id: number) =>
			rows.find((row) => row.legacyId === `wp:attachment:${id}`)!
		await editRows('taxonomies', (rows) => {
			const open = rows.find((row) => row.id === 301)!
			rows.push({
				...open,
				id: 399,
				name: { ...open.name, value: { en: 'X_private', ru: 'X_private' } },
			})
		})
		await editRows('photos', (rows) => {
			const [folder] = photo(rows, 1103).terms!
			const locked = { ...folder, id: 399, name: 'X_private', slug: 'x-private' }
			photo(rows, 1106).terms = [folder!]
			photo(rows, 1107).terms = [folder!]
			photo(rows, 1101).terms = [folder!, locked]
		})
		await editRows('articles', (rows) => {
			Object.assign(
				rows.find((row) => row.legacyId === 'wp:article:1020')!,
				{
					galleries: [{ attachmentIds: [], folderIds: [], tag: null, dynamic: true }],
				},
			)
		})
	}

	it('puts back a gallery of every folder without the photos of a private one', async () => {
		await addEveryFolderGallery()
		await editDraft((contract) => {
			contract.documentMedia = [
				{
					legacyId: 'wp:article:1020',
					disposition: 'defer',
					reason: 'back into the text',
					randomGalleries: [
						{
							position: 0,
							randomCount: 2,
							placement: { ru: RU, en: 'The first paragraph' },
						},
					],
				},
			]
		})
		await succeed('decisions:review')
		await succeed('decisions:check')
		await succeed('import')
		const article = await read('src/content/articles/field-notes.ru.mdx')
		expect(article).toMatch(/<Gallery[^>]*salt-dawn[^>]*salt-crust[^>]*randomCount=\{2\}/s)
		expect(article).not.toContain('harbor-pier')
	})

	// the row of the gallery, and the upload 1103 of the open folder as a repeat of the pier, which the
	// private folder holds
	const everyFolderRow = (randomCount: number, en = 'The first paragraph') =>
		editDraft((contract) => {
			contract.documentMedia = [
				{
					legacyId: 'wp:article:1020',
					disposition: 'defer',
					reason: 'back into the text',
					randomGalleries: [{ position: 0, randomCount, placement: { ru: RU, en } }],
				},
			]
			const repeated = contract.attachments.find(
				(entry) => entry.legacyId === 'wp:attachment:1103',
			)!
			repeated.duplicateOf = 'wp:attachment:1101'
		})

	it('keeps a private photo out of a gallery of every folder when an open folder repeats it', async () => {
		await addEveryFolderGallery()
		await everyFolderRow(3)
		expect((await run('decisions:check')).err).toContain(
			'random gallery 0 shows 3 photos, but only 2 of its photos are imported',
		)
		await everyFolderRow(2)
		await succeed('decisions:review')
		// the pier is a draft, so a pool with it would be named in a notice
		await succeed('decisions:check')
		await succeed('import')
		const article = await read('src/content/articles/field-notes.ru.mdx')
		expect(article).toContain('salt-crust')
		expect(article).not.toContain('harbor-pier')
		expect(await read('src/content/photos/harbor-pier.yaml')).toContain('unlisted: true')
	})

	it('names the anchor of a gallery of every folder the text lacks', async () => {
		await addEveryFolderGallery()
		await everyFolderRow(2, 'A third paragraph')
		const check = await run('decisions:check')
		expect(check.code).toBe(1)
		expect(check.err).toMatch(
			/Random gallery .* on wp:article:1020: the en body has no block with the anchor "A third paragraph"/,
		)
	})

	it('takes a contract without a row for a gallery of every folder, which the report names', async () => {
		await addEveryFolderGallery()
		await succeed('decisions:review')
		await succeed('decisions:check')
		await succeed('import')
		expect(await read('src/content/articles/field-notes.ru.md')).not.toContain('<Gallery')
		expect(await read(DEFAULT_MIGRATION.reportsDir, REPORT_FILE.importReport)).toContain(
			'dynamic gallery of every media folder, not expanded',
		)
	})

	it('holds the photo back while the text waits for its translation', async () => {
		const translations = dataPath(DATA_FILE.translations)
		const text = await readFile(translations, 'utf8')
		await writeFile(
			translations,
			text.replace(
				/status: approved\n\s+reviewedByOwner: true\n\s+provenance: .*\n/,
				'status: draft\n          reviewedByOwner: false\n',
			),
		)
		await addPhoto({ ru: RU, en: 'The first paragraph' })
		await succeed('decisions:check')
		await succeed('import')
		expect(await read('src/content/articles/field-notes.en.mdx')).not.toContain('WrapAround')
		expect(await read(DEFAULT_MIGRATION.reportsDir, REPORT_FILE.importReport)).toContain(
			'photo salt-dawn waits for the omitted en body, which shows no image',
		)
	})

	it('drafts a contract without structural errors, a translation where the text is not its own', async () => {
		await rm(decisionsPath())
		await editTexts((texts) => ({ ...texts, en: texts.ru }))
		// the root of the site sets no default category, so the owner gives each album its own
		await writeFile(
			dataPath(DATA_FILE.albumEditorial),
			stringify({
				version: 1,
				albums: ['harbor-lights', 'salt-flats'].map((id) => ({ id, category: 'journeys' })),
			}),
		)
		await succeed('decisions:draft')
		const draft = await readDraft()
		expect(draft.articles.map((entry) => [entry.legacyId, entry.translationAction])).toEqual([
			['wp:article:1020', 'translate'],
			['wp:article:1030', 'not-needed'],
		])
		expect(draft.articles[1]!.provenance?.source).toBe('decisions:draft')
	})

	it('imports an About page without aboutMedia as any page', async () => {
		await editDraft((contract) => {
			delete contract.aboutMedia
		})
		await succeed('decisions:review')
		await succeed('decisions:check')
		await succeed('import')
		expect(await read('src/content/pages/about.ru.md')).toContain('Синтетическая страница.')
	})

	it('publishes by the activation date alone, without an album of the publication input', async () => {
		await writeFile(
			dataPath(DATA_FILE.publicationInput),
			'version: 1\nactivationDate: 2026-03-04\n',
		)
		await succeed('decisions:review')
		await succeed('import')
		expect(await read('src/content/photos/salt-dawn.yaml')).toContain('2026-03-04')
	})
})
