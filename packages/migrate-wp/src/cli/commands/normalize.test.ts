import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
	DEFAULT_MIGRATION,
	makeTempDir,
	monolingualDump,
	prefixedDump,
	removeDir,
	SITE_LOCK,
	SOURCE_FILE,
	sourceText,
	SQL_PATH,
	writeSite,
	WXR_PATH,
	zipDump,
} from '../../__fixtures__/wordpress/dump.ts'
import { CORPUS_FILE } from '../../legacy-corpus.ts'
import { LEGACY_DIR, NORMALIZED_DIR } from '../../paths.ts'
import { runCli } from '../run.ts'
import { INVENTORY_REPORT, QUALITY_REPORT } from './normalize.ts'

let workspace: string
let root: string
let zip: string

beforeEach(async () => {
	workspace = await makeTempDir()
	root = path.join(workspace, 'site')
	zip = await zipDump(workspace)
})

afterEach(() => removeDir(workspace))

async function run(...args: string[]) {
	return runWith(zip, ...args)
}

async function runWith(sqlZip: string, ...args: string[]) {
	const out: string[] = []
	const err: string[] = []
	const code = await runCli(
		['normalize', '--root', root, '--sql-zip', sqlZip, '--wxr', WXR_PATH, ...args],
		{ cwd: workspace, out: (line) => out.push(line), err: (line) => err.push(line) },
	)
	return { code, out: out.join('\n'), err: err.join('\n') }
}

const nonEmptyLines = (content: string): string[] => content.split('\n').filter(Boolean)

const read = (...segments: string[]) => readFile(path.join(root, ...segments), 'utf8')

// every file of the site, relative to its root
const siteFiles = async (): Promise<string[]> =>
	(await readdir(root, { recursive: true, withFileTypes: true }))
		.filter((entry) => entry.isFile())
		.map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)))
		.sort()

const SITE_FILES = [path.join(DEFAULT_MIGRATION.dataDir, SOURCE_FILE), SITE_LOCK]

describe('normalize', () => {
	it('writes the corpus, the manifest and both reports at the default paths of `migration`', async () => {
		await writeSite(root, DEFAULT_MIGRATION)
		const result = await run()
		expect(result.err).toBe('')
		expect(result.code).toBe(0)

		const legacy = path.join(DEFAULT_MIGRATION.dataDir, LEGACY_DIR)
		const albums = nonEmptyLines(await read(legacy, NORMALIZED_DIR, CORPUS_FILE.albums))
		expect(albums.length).toBeGreaterThanOrEqual(1)
		const files = await readdir(path.join(root, legacy, NORMALIZED_DIR))
		expect(files.sort()).toEqual(
			[
				...Object.values(CORPUS_FILE),
				'categories.jsonl',
				'places.jsonl',
				'tags.jsonl',
			].sort(),
		)
		// the WXR permalink, not the GUID of the SQL row
		const album = albums
			.map((line) => JSON.parse(line) as { wordpressId: number; url: string })
			.find((row) => row.wordpressId === 1010)
		expect(album?.url).toBe('https://example.test/harbor-lights/')

		const manifest = JSON.parse(await read(legacy, 'source-manifest.json')) as {
			sources: { filename: string; sha256: string; size: number }[]
		}
		const source = async (file: string) => ({
			filename: path.basename(file),
			sha256: createHash('sha256')
				.update(await readFile(file))
				.digest('hex'),
			size: (await stat(file)).size,
		})
		expect(
			manifest.sources.map(({ filename, sha256, size }) => ({ filename, sha256, size })),
		).toEqual([await source(zip), await source(WXR_PATH)])
		expect(existsSync(path.join(root, legacy, 'fixtures'))).toBe(false)
		expect(JSON.parse(result.out)).toMatchObject({ albums: albums.length })

		const inventory = await read(DEFAULT_MIGRATION.reportsDir, INVENTORY_REPORT)
		const quality = await read(DEFAULT_MIGRATION.reportsDir, QUALITY_REPORT)
		// the album whose English block is missing and the gallery link to an absent attachment
		expect(quality).toContain('`wp:album:1011`')
		expect(quality).toContain('`1199`')
		for (const report of [inventory, quality]) expect(report).not.toMatch(/\bS[67]\b/)
	})

	it('counts the random galleries apart from the documents that have them', async () => {
		await writeSite(root, DEFAULT_MIGRATION)
		const dump = await readFile(SQL_PATH, 'utf8')
		expect(dump).toContain('A blog post.')
		const random = '\\n[gallery randset=\\"true\\"]'
		const sql = dump.replace('A blog post.', `A blog post.${random}${random}`)
		expect((await runWith(await zipDump(workspace, sql))).code).toBe(0)
		expect(await read(DEFAULT_MIGRATION.reportsDir, QUALITY_REPORT)).toContain(
			'- Случайных галерей: **2**, документов с ними: **1**.',
		)
	})

	it('writes to the paths the `migration` section names', async () => {
		const migration = { dataDir: 'data/wp', reportsDir: 'reports/wp' }
		await writeSite(root, migration)
		expect((await run()).code).toBe(0)

		const albums = await read(migration.dataDir, LEGACY_DIR, NORMALIZED_DIR, 'albums.jsonl')
		expect(nonEmptyLines(albums).length).toBeGreaterThanOrEqual(1)
		expect(await read(migration.reportsDir, QUALITY_REPORT)).toContain('`wp:album:1011`')
		expect(existsSync(path.join(root, DEFAULT_MIGRATION.dataDir))).toBe(false)
		expect(existsSync(path.join(root, DEFAULT_MIGRATION.reportsDir))).toBe(false)
	})

	it('fails without the `migration` section and writes nothing', async () => {
		await writeSite(root)
		const result = await run()
		expect(result.code).not.toBe(0)
		expect(result.err).toContain('`migration:`')
		expect(result.err).toContain('astrum-scena config resolve')
		expect(await readdir(root)).toEqual([SITE_LOCK])
	})

	it('refuses to overwrite an existing corpus without --bootstrap and replaces it with it', async () => {
		await writeSite(root, DEFAULT_MIGRATION)
		const corpus = path.join(DEFAULT_MIGRATION.dataDir, LEGACY_DIR, NORMALIZED_DIR)
		const edited = '{"edited":true}\n'
		await mkdir(path.join(root, corpus), { recursive: true })
		await writeFile(path.join(root, corpus, CORPUS_FILE.pages), edited, 'utf8')

		const refused = await run()
		expect(refused.code).not.toBe(0)
		expect(refused.err).toMatch(
			/Refusing to overwrite existing normalized corpus \(pages\.jsonl\)/,
		)
		expect(refused.err).toContain('ADR-0011')
		expect(await read(corpus, CORPUS_FILE.pages)).toBe(edited)
		expect(await readdir(path.join(root, corpus))).toEqual([CORPUS_FILE.pages])
		expect(existsSync(path.join(root, DEFAULT_MIGRATION.reportsDir))).toBe(false)

		expect((await run('--bootstrap')).code).toBe(0)
		expect(await read(corpus, CORPUS_FILE.pages)).not.toBe(edited)
	})

	it('cuts previews and contact sheets from the uploads it finds', async () => {
		await writeSite(root, DEFAULT_MIGRATION)
		const uploads = path.join(workspace, 'uploads')
		await mkdir(path.join(uploads, '2020/05'), { recursive: true })
		await sharp({ create: { width: 48, height: 32, channels: 3, background: '#406080' } })
			.jpeg()
			.toFile(path.join(uploads, '2020/05/harbor-01-150x150.jpg'))
		const reconciliation = path.join(workspace, 'reconciliation')

		const result = await run('--uploads', uploads, '--reconciliation', reconciliation)
		expect(result.err).toBe('')
		expect(JSON.parse(result.out)).toMatchObject({ previewCount: 1 })
		expect(await readdir(path.join(reconciliation, 'previews'))).toEqual(['wp-001101.jpg'])
		expect(await readdir(path.join(reconciliation, 'contact-sheets'))).toEqual(['page-001.jpg'])
		const masterMap = nonEmptyLines(
			await readFile(path.join(reconciliation, 'master-map.csv'), 'utf8'),
		)
		expect(masterMap.slice(1).map((line) => line.split(',')[0])).toContain(
			'"wp:attachment:1105"',
		)
		expect(await read(DEFAULT_MIGRATION.reportsDir, QUALITY_REPORT)).toMatch(/\*\*1\/\d+\*\*/)
	})
})

describe('normalize source dumps', () => {
	const corpusDirectory = () =>
		path.join(root, DEFAULT_MIGRATION.dataDir, LEGACY_DIR, NORMALIZED_DIR)

	async function corpus(): Promise<Record<string, string>> {
		return Object.fromEntries(
			await Promise.all(
				Object.values(CORPUS_FILE).map(async (file) => [
					file,
					await readFile(path.join(corpusDirectory(), file), 'utf8'),
				]),
			),
		)
	}

	it('normalizes a dump of another table prefix into the same corpus', async () => {
		await writeSite(root, DEFAULT_MIGRATION)
		expect((await run()).code).toBe(0)
		const expected = await corpus()

		const prefixed = await zipDump(path.join(workspace, 'prefixed'), await prefixedDump('xy_'))
		const result = await runWith(prefixed, '--table-prefix', 'xy_', '--bootstrap')
		expect(result.err).toBe('')
		expect(result.code).toBe(0)
		expect(await corpus()).toEqual(expected)
	})

	it.each([
		['a table prefix that does not match', async () => prefixedDump('xy_'), /`xy_posts`/],
		[
			'a truncated dump',
			async () =>
				`${await readFile(SQL_PATH, 'utf8')}INSERT INTO \`wp_terms\` VALUES (9,'Cut`,
			/truncated inside INSERT INTO `wp_terms`/,
		],
	])('fails on %s and writes nothing', async (_, dump, message) => {
		await writeSite(root, DEFAULT_MIGRATION)
		const broken = await zipDump(path.join(workspace, 'broken'), await dump())
		const result = await runWith(broken)
		expect(result.code).not.toBe(0)
		expect(result.err).toMatch(message)
		expect(await siteFiles()).toEqual(SITE_FILES)
	})

	it('reads the table prefix of the source config, which --table-prefix overrides', async () => {
		await writeSite(root, DEFAULT_MIGRATION, {
			source: `tablePrefix: xy_\n${await sourceText()}`,
		})
		const prefixed = await zipDump(path.join(workspace, 'prefixed'), await prefixedDump('xy_'))
		expect((await runWith(prefixed)).code).toBe(0)
		const result = await runWith(prefixed, '--table-prefix', 'wp_', '--bootstrap')
		expect(result.code).not.toBe(0)
		expect(result.err).toMatch(/`xy_posts`/)
	})

	it('lists the entities with other-language blocks and missing translations in the quality report', async () => {
		await writeSite(root, DEFAULT_MIGRATION)
		const rows = [
			"(1013,1,'2020-05-01 10:00:00','2020-05-01 10:00:00','','[:ru]Причал[:en]Pier[:de]Kai[:]','','publish','closed','closed','','pier','','','2020-05-01 10:00:00','2020-05-01 10:00:00','',1001,'https://example.test/?p=1013',0,'page','',0)",
			"(1014,1,'2020-05-01 10:00:00','2020-05-01 10:00:00','','[:ru]Маяк[:en][:]','','publish','closed','closed','','lighthouse','','','2020-05-01 10:00:00','2020-05-01 10:00:00','',1001,'https://example.test/?p=1014',0,'page','',0)",
		]
		const dump = `${await readFile(SQL_PATH, 'utf8')}INSERT INTO \`wp_posts\` VALUES ${rows.join(',')};\n`
		const result = await runWith(await zipDump(path.join(workspace, 'languages'), dump))
		expect(result.err).toBe('')
		expect(result.code).toBe(0)

		const albums = nonEmptyLines(
			await read(DEFAULT_MIGRATION.dataDir, LEGACY_DIR, NORMALIZED_DIR, CORPUS_FILE.albums),
		).map((line) => JSON.parse(line) as { wordpressId: number; title: unknown })
		expect(albums.find((album) => album.wordpressId === 1013)?.title).toEqual({
			value: { ru: 'Причал', en: 'Pier' },
			missing: [],
			otherLanguages: ['de'],
		})

		const quality = await read(DEFAULT_MIGRATION.reportsDir, QUALITY_REPORT)
		const section = (heading: string) =>
			quality.split(`### ${heading}`)[1]?.split('### ')[0] ?? ''
		expect(section('Блоки других языков')).toContain('`wp:album:1013`')
		expect(section('Блоки других языков')).not.toContain('`wp:album:1014`')
		expect(section('Отсутствующие переводы')).toContain('`wp:album:1014`')
		expect(section('Отсутствующие переводы')).not.toContain('`wp:album:1013`')
	})
})

describe('normalize by the migration source config', () => {
	it('fails without the source config, naming the file and what to set, and writes nothing', async () => {
		await writeSite(root, DEFAULT_MIGRATION)
		await rm(path.join(root, DEFAULT_MIGRATION.dataDir, SOURCE_FILE))
		const result = await run()
		expect(result.code).not.toBe(0)
		expect(result.err).toContain(`${DEFAULT_MIGRATION.dataDir}/${SOURCE_FILE}: missing`)
		expect(result.err).toContain('language.adapter')
		expect(await siteFiles()).toEqual([SITE_LOCK])
	})

	it('names the path of an unknown key', async () => {
		await writeSite(root, DEFAULT_MIGRATION, {
			source: (await sourceText()).replace(
				'language: { adapter: qtranslate }',
				'language: { adapter: qtranslate, extra: 1 }',
			),
		})
		const result = await run()
		expect(result.code).not.toBe(0)
		expect(result.err).toContain('language.extra: unknown key')
	})

	it('fails on an adapter that does not fit the locales before reading the dump', async () => {
		await writeSite(root, DEFAULT_MIGRATION, { languages: 'en', source: await sourceText() })
		const result = await runWith(path.join(workspace, 'absent.zip'))
		expect(result.code).not.toBe(0)
		expect(result.err).toContain(
			'language.adapter: qtranslate needs a site of two or more locales',
		)
		expect(await siteFiles()).toEqual(SITE_FILES)
	})

	it('lists the skipped pages and the roots it does not find in the quality report', async () => {
		await writeSite(root, DEFAULT_MIGRATION, {
			source: (await sourceText())
				.replace(
					'albums: [{ page: portfolio }]',
					'albums: [{ page: portfolio }, { page: juniors }]',
				)
				.replace('version: 1', 'version: 1\nskipPages: [about]'),
		})
		const result = await run()
		expect(result.err).toBe('')
		const pages = await read(
			DEFAULT_MIGRATION.dataDir,
			LEGACY_DIR,
			NORMALIZED_DIR,
			CORPUS_FILE.pages,
		)
		expect(pages).not.toContain('"slug":"about"')
		const quality = await read(DEFAULT_MIGRATION.reportsDir, QUALITY_REPORT)
		expect(quality).toContain('`about` (`wp:page:1003`)')
		expect(quality).toContain('juniors')
	})

	it.each(['ru', 'en'] as const)(
		'normalizes the dump of a monolingual %s site',
		async (locale) => {
			await writeSite(root, DEFAULT_MIGRATION, { languages: locale })
			const dump = await zipDump(path.join(workspace, locale), await monolingualDump(locale))
			const result = await runWith(dump)
			expect(result.err).toBe('')
			expect(result.code).toBe(0)
			const albums = nonEmptyLines(
				await read(
					DEFAULT_MIGRATION.dataDir,
					LEGACY_DIR,
					NORMALIZED_DIR,
					CORPUS_FILE.albums,
				),
			).map((line) => JSON.parse(line) as { title: { value: object; missing: string[] } })
			expect(albums.length).toBeGreaterThan(0)
			for (const album of albums) {
				expect(Object.keys(album.title.value)).toEqual([locale])
				expect(album.title.missing).toEqual([])
			}
		},
	)
})
