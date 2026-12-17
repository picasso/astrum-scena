import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
	loadSyntheticInputs,
	readDataFixture,
	type SyntheticInputs,
} from './__fixtures__/migration/site.ts'
import { removeDir } from './__fixtures__/wordpress/dump.ts'
import { loadTranslationReviewInputs } from './content-translations-io.ts'
import { serializeLegacyMarkdown } from './importer.ts'
import {
	parseTranslations,
	reconcileTranslations,
	sanitizedSourceDigest,
	type TranslationEntry,
	type Translations,
	verifyTranslation,
} from './translations.ts'

let synthetic: SyntheticInputs
let translations: Translations
// the raw entries of the contract, as the owner writes them
let raw: Record<string, unknown>[]

beforeAll(async () => {
	synthetic = await loadSyntheticInputs()
	const fixture = (await readDataFixture('translations')) as {
		translations: Record<string, unknown>[]
	}
	raw = fixture.translations
	translations = parseTranslations(fixture, synthetic.site)
})

const rawEntry = (key: string): Record<string, unknown> =>
	structuredClone(raw.find((candidate) => candidate.key === key)!)

afterAll(() => removeDir(synthetic.workspace))

const entry = (key: string): TranslationEntry =>
	translations.translations.find((candidate) => candidate.key === key)!

describe('translations', () => {
	it('reconciles the synthetic contract with the decisions and the corpus', () => {
		const report = reconcileTranslations(
			translations,
			synthetic.decisions,
			synthetic.corpus,
			synthetic.site,
		)
		expect(report.errors).toEqual([])
		expect(report.stale).toEqual([])
		expect(report.counts).toEqual({
			translated: 2,
			excluded: 0,
			notNeeded: 0,
			total: 2,
			approved: 1,
		})
	})

	it('anchors the digest on the reference body as the importer materializes it', () => {
		const source = synthetic.corpus.articles.find(
			(article) => article.legacyId === 'wp:article:1020',
		)!
		expect(sanitizedSourceDigest(source, 'ru')).toBe(entry('field-notes').sourceDigest)
	})

	it('names the key of a translation whose reference source changed apart from the errors', () => {
		const corpus = {
			...synthetic.corpus,
			articles: synthetic.corpus.articles.map((article) =>
				article.legacyId === 'wp:article:1020'
					? {
							...article,
							content: {
								...article.content,
								value: { ...article.content.value, ru: 'Новое тело.' },
							},
						}
					: article,
			),
		}
		const report = reconcileTranslations(
			translations,
			synthetic.decisions,
			corpus,
			synthetic.site,
		)
		expect(report.errors).toEqual([])
		expect(report.stale).toEqual([
			'translations "field-notes": sourceDigest is stale (source "wp:article:1020" has changed); re-translate and refresh the digest',
		])
	})

	it('targets the courses collection for a transformed article', () => {
		const wrong: Translations = {
			version: 1,
			translations: translations.translations.map((candidate) =>
				candidate.key === 'first-snow'
					? { ...candidate, targetCollection: 'articles' }
					: candidate,
			),
		}
		const report = reconcileTranslations(
			wrong,
			synthetic.decisions,
			synthetic.corpus,
			synthetic.site,
		)
		expect(report.errors).toEqual([
			'translations "first-snow": targetCollection "articles" disagrees with the decision "courses"',
		])
	})

	it('requires owner provenance and the target text on an approved entry', () => {
		const parse = (entry: Record<string, unknown>) =>
			parseTranslations({ version: 1, translations: [entry] }, synthetic.site)
		const approved = rawEntry('field-notes')
		expect(() =>
			parse({ ...approved, review: { status: 'approved', reviewedByOwner: false } }),
		).toThrow('review.reviewedByOwner must be true exactly when status is approved')
		expect(() =>
			parse({ ...approved, review: { status: 'approved', reviewedByOwner: true } }),
		).toThrow('approved translation requires owner provenance')
		const text = approved.en as Record<string, string>
		expect(() => parse({ ...approved, en: { ...text, body: ' ' } })).toThrow(
			'approved translation requires a non-empty body',
		)
	})

	it('takes the source and target locales from the site', () => {
		const parse = (entry: Record<string, unknown>) =>
			parseTranslations({ version: 1, translations: [entry] }, synthetic.site)
		const approved = rawEntry('field-notes')
		expect(() => parse({ ...approved, sourceLocale: 'en' })).toThrow()
		expect(() => parse({ ...approved, targetLocale: 'ru' })).toThrow()
		const { en, ...withoutText } = approved
		expect(() => parse(withoutText)).toThrow(/the text of the target locale .*en.* is missing/)
		expect(parse({ ...withoutText, en }).translations[0]?.text.title).toBe('Field Notes')
		// a site whose reference locale is English translates into Russian
		const english = { locales: ['en', 'ru'], referenceLocale: 'en' } as const
		const reversed = { ...withoutText, sourceLocale: 'en', targetLocale: 'ru', ru: en }
		expect(
			parseTranslations({ version: 1, translations: [reversed] }, english).translations[0]
				?.targetLocale,
		).toBe('ru')
	})

	it('blocks reference-language text in the translated body', () => {
		const source = synthetic.corpus.articles.find(
			(article) => article.legacyId === 'wp:article:1020',
		)!
		const ru = serializeLegacyMarkdown(source.content.value.ru!, {
			title: source.title.value.ru!,
		})
		const approved = entry('field-notes')
		expect(
			verifyTranslation(approved, ru).filter((issue) => issue.severity === 'blocking'),
		).toEqual([])
		const issues = verifyTranslation({ ...approved, text: { ...approved.text, body: ru } }, ru)
		expect(issues.map((issue) => `${issue.field}/${issue.code}`)).toContain(
			'body/reference-script',
		)
	})
})

describe('loadTranslationReviewInputs', () => {
	it('reads the contract, the decisions and the corpus from the migration data', async () => {
		const inputs = await loadTranslationReviewInputs(synthetic.paths, synthetic.site)
		expect(inputs.translations.translations.map((entry) => entry.key)).toEqual([
			'field-notes',
			'first-snow',
		])
		expect(inputs.decisions.articles).toHaveLength(2)
		expect(inputs.corpus.articles).toHaveLength(2)
	})
})
