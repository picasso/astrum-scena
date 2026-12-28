import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse } from 'yaml'

import {
	DEFAULT_MIGRATION,
	makeTempDir,
	removeDir,
	SOURCE_PATH,
	writeSite,
} from './__fixtures__/wordpress/dump.ts'
import { type MigrationPaths, migrationPaths } from './paths.ts'
import { type SourceConfig, sourceConfigSchema } from './source-config.ts'
import {
	assertSourceConfigUnchanged,
	NORMALIZE_KEYS,
	SOURCE_MANIFEST,
	sourceConfigDigest,
} from './source-config-digest.ts'

const CONFIG: SourceConfig = sourceConfigSchema.parse(parse(await readFile(SOURCE_PATH, 'utf8')))

// a changed value for each key normalize reads
const NORMALIZE_CHANGES = {
	language: { adapter: 'monolingual' },
	media: undefined,
	roots: { albums: [], articles: [] },
	skipPages: ['faq'],
	tablePrefix: 'blog_',
	taxonomies: { tags: [], places: [], dimensions: {} },
} satisfies Partial<SourceConfig>

const IMPORT_CHANGES = {
	anchors: {},
	placeholderMarkers: ['lorem ipsum'],
	postFormats: { video: 'skip' },
} satisfies Partial<SourceConfig>

// the digests version 0.13.0 records for the fixture config, every key included; never recompute them
// with the current code
const RECORDED_BY_0_13_0 = {
	anchors: 'a925f2375efd4b32b6319e1744b7f9e843cbfacec9e29e2bbe8c2596b93b4a71',
	language: '2a0549937ee1dbec5a8099c9f945a57f724118285fb2d3c4af462f502d3451b3',
	media: '82b08ac5606d0ea6c62db920978a8c4d97ad10ed9c94d589cbd8078efd70e438',
	placeholderMarkers: '517ea8024dc97e1833ee0b655fa5f43785b9dd9e0308e6246d8ed9b0a2b6679e',
	postFormats: '44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a',
	roots: 'cc2124e248deb3ed04ac433af0520fa293e28095684cf31ea79ec276ffdfc872',
	skipPages: '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945',
	tablePrefix: '8a059c8f82544a1c027618c0c7f2a72e51bdacf32d85c64b54cbe450775edf37',
	taxonomies: '4a2068ac2c5fe76b928b9e9cbe1b8280999f366de51734df04fef7c1c91fdb8d',
	version: '6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b',
}

let root: string
let paths: MigrationPaths

beforeEach(async () => {
	root = await makeTempDir()
	await writeSite(root, DEFAULT_MIGRATION)
	paths = migrationPaths(root)
})

afterEach(() => removeDir(root))

async function record(keys: Record<string, string>) {
	await mkdir(paths.legacy, { recursive: true })
	await writeFile(
		path.join(paths.legacy, SOURCE_MANIFEST),
		JSON.stringify({ sourceConfig: { keys } }),
	)
}

describe('the digest of the source config', () => {
	it('covers exactly the keys normalize reads', () => {
		expect([...NORMALIZE_KEYS].sort()).toEqual(Object.keys(NORMALIZE_CHANGES).sort())
		expect(Object.keys(sourceConfigDigest(CONFIG).keys).sort()).toEqual(
			Object.keys(NORMALIZE_CHANGES).sort(),
		)
	})

	it.each(Object.entries(NORMALIZE_CHANGES))(
		'names %s changed since normalize',
		async (key, value) => {
			await record(sourceConfigDigest(CONFIG).keys)
			await expect(
				assertSourceConfigUnchanged(root, paths, { ...CONFIG, [key]: value }),
			).rejects.toThrow(new RegExp(`in keys: ${key}; .*--bootstrap`))
		},
	)

	it('names a key set only after normalize', async () => {
		await record(sourceConfigDigest({ ...CONFIG, media: undefined }).keys)
		await expect(assertSourceConfigUnchanged(root, paths, CONFIG)).rejects.toThrow(
			'in keys: media;',
		)
	})

	it.each(Object.entries(IMPORT_CHANGES))('lets %s change', async (key, value) => {
		await record(sourceConfigDigest(CONFIG).keys)
		await expect(
			assertSourceConfigUnchanged(root, paths, { ...CONFIG, [key]: value }),
		).resolves.toBeUndefined()
	})

	it('accepts the manifest of an earlier version, which records every key', async () => {
		await record(RECORDED_BY_0_13_0)
		await expect(assertSourceConfigUnchanged(root, paths, CONFIG)).resolves.toBeUndefined()
	})
})
