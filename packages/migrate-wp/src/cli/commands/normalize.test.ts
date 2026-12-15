import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
	DEFAULT_MIGRATION,
	makeTempDir,
	prefixedDump,
	removeDir,
	SITE_LOCK,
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
		expect(await readdir(root)).toEqual([SITE_LOCK])
	})

	it('lists the entities with other-language blocks and empty English blocks in the quality report', async () => {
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
			enMissing: false,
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
