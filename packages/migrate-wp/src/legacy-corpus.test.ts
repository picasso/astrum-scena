import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse } from 'yaml'

import {
	makeTempDir,
	parseDumpTables,
	removeDir,
	SOURCE_PATH,
} from './__fixtures__/wordpress/dump.ts'
import {
	CORPUS_FILE,
	loadNormalizedCorpus,
	type NormalizedCorpusContents,
	parseNormalizedCorpus,
} from './legacy-corpus.ts'
import { qtranslateAdapter } from './qtranslate.ts'
import { sourceConfigSchema } from './source-config.ts'
import { normalizeWordPress } from './wordpress/normalize.ts'

const SITE = { locales: ['en', 'ru'], referenceLocale: 'ru' } as const

const KINDS = Object.keys(CORPUS_FILE) as (keyof typeof CORPUS_FILE)[]

// the corpus `normalize` writes for the synthetic dump, as the text of its files
async function dumpContents(): Promise<NormalizedCorpusContents> {
	const config = sourceConfigSchema.parse(parse(await readFile(SOURCE_PATH, 'utf8')))
	const normalized = normalizeWordPress(await parseDumpTables(), {
		...config,
		adapter: qtranslateAdapter(SITE),
	})
	const lines = (rows: unknown[]) => rows.map((row) => `${JSON.stringify(row)}\n`).join('')
	return Object.fromEntries(
		KINDS.map((kind) => [kind, lines(normalized[kind])]),
	) as NormalizedCorpusContents
}

const nonEmptyLineCount = (content: string): number =>
	content.split('\n').filter((line) => line.trim()).length

let directory: string

beforeEach(async () => {
	directory = path.join(await makeTempDir(), 'normalized')
})

afterEach(() => removeDir(path.dirname(directory)))

describe('loadNormalizedCorpus', () => {
	it('validates the corpus in the directory it is given and keeps every entity', async () => {
		const raw = await dumpContents()
		await mkdir(directory, { recursive: true })
		for (const kind of KINDS)
			await writeFile(path.join(directory, CORPUS_FILE[kind]), raw[kind], 'utf8')

		const corpus = await loadNormalizedCorpus(directory, SITE)
		for (const kind of KINDS) {
			expect(nonEmptyLineCount(raw[kind]), kind).toBeGreaterThan(0)
			expect(corpus[kind], kind).toHaveLength(nonEmptyLineCount(raw[kind]))
		}
	})
})

describe('parseNormalizedCorpus', () => {
	it('accepts the other languages of a field and of its blocks', async () => {
		const raw = await dumpContents()
		const [first, ...rest] = raw.albums.trimEnd().split('\n')
		const album = JSON.parse(first!) as Record<string, unknown>
		album.title = {
			value: { ru: 'А[,]Б', en: 'A[,]B' },
			missing: [],
			otherLanguages: ['de'],
			blocks: [
				{ value: { ru: 'А', en: 'A' }, missing: [], otherLanguages: ['de'] },
				{ value: { ru: 'Б', en: 'B' }, missing: [] },
			],
		}
		const albums = [JSON.stringify(album), ...rest].join('\n')
		const corpus = parseNormalizedCorpus({ ...raw, albums }, SITE)
		expect(corpus.albums[0]?.title.otherLanguages).toEqual(['de'])
		expect(corpus.albums[0]?.title.blocks?.[0]?.otherLanguages).toEqual(['de'])
	})

	it('ignores blank and trailing lines without reporting them', async () => {
		const raw = await dumpContents()
		const padded: NormalizedCorpusContents = {
			...raw,
			photos: `\n${raw.photos.trimEnd()}\n\n`,
		}
		expect(parseNormalizedCorpus(padded, SITE).photos).toHaveLength(
			nonEmptyLineCount(raw.photos),
		)
	})

	it('aggregates every malformed line instead of failing on the first', async () => {
		const raw = await dumpContents()
		const brokenPhotos = [
			'{ not valid json',
			JSON.stringify({ legacyId: 'wp:attachment:9001' }),
		].join('\n')
		const brokenTaxonomies = JSON.stringify({ slug: 'orphan', taxonomy: 'category' })
		expect(() =>
			parseNormalizedCorpus(
				{ ...raw, photos: brokenPhotos, taxonomies: brokenTaxonomies },
				SITE,
			),
		).toThrow(
			expect.objectContaining({
				message: expect.stringMatching(
					/Normalized corpus validation failed \(\d+ issues\)[\s\S]*photos\.jsonl:1 invalid JSON[\s\S]*photos\.jsonl:2 [\s\S]*taxonomies\.jsonl:1 /,
				),
			}),
		)
	})
})

describe('parseNormalizedCorpus by the locales of the site', () => {
	it('fails on a corpus written for other locales or with a missing reference locale', async () => {
		const raw = await dumpContents()
		expect(() =>
			parseNormalizedCorpus(raw, { locales: ['en'], referenceLocale: 'en' }),
		).toThrow(/albums\.jsonl:1 title\.value: /)
		const [first, ...rest] = raw.albums.trimEnd().split('\n')
		const album = JSON.parse(first!) as Record<string, unknown>
		album.title = { value: { ru: 'А', en: 'А' }, missing: ['ru'] }
		expect(() =>
			parseNormalizedCorpus(
				{ ...raw, albums: [JSON.stringify(album), ...rest].join('\n') },
				SITE,
			),
		).toThrow('the reference locale is never missing')
	})
})
