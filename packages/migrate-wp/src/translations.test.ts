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

beforeAll(async () => {
	synthetic = await loadSyntheticInputs()
	translations = parseTranslations(await readDataFixture('translations'))
})

afterAll(() => removeDir(synthetic.workspace))

const entry = (key: string): TranslationEntry =>
	translations.translations.find((candidate) => candidate.key === key)!

describe('translations', () => {
	it('reconciles the synthetic contract with the decisions and the corpus', () => {
		const report = reconcileTranslations(translations, synthetic.decisions, synthetic.corpus)
		expect(report.errors).toEqual([])
		expect(report.counts).toEqual({
			translated: 2,
			excluded: 0,
			notNeeded: 0,
			total: 2,
			approved: 1,
		})
	})

	it('anchors the digest on the RU body as the importer materializes it', () => {
		const source = synthetic.corpus.articles.find(
			(article) => article.legacyId === 'wp:article:1020',
		)!
		expect(sanitizedSourceDigest(source)).toBe(entry('field-notes').sourceDigest)
	})

	it('names the key of a translation whose RU source changed', () => {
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
		const report = reconcileTranslations(translations, synthetic.decisions, corpus)
		expect(report.errors).toEqual([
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
		const report = reconcileTranslations(wrong, synthetic.decisions, synthetic.corpus)
		expect(report.errors).toEqual([
			'translations "first-snow": targetCollection "articles" disagrees with the decision "courses"',
		])
	})

	it('requires owner provenance and English on an approved entry', () => {
		const approved = entry('field-notes')
		expect(() =>
			parseTranslations({
				version: 1,
				translations: [
					{ ...approved, review: { status: 'approved', reviewedByOwner: false } },
				],
			}),
		).toThrow('review.reviewedByOwner must be true exactly when status is approved')
		expect(() =>
			parseTranslations({
				version: 1,
				translations: [{ ...approved, en: { ...approved.en, body: ' ' } }],
			}),
		).toThrow('approved translation requires a non-empty English body')
	})

	it('blocks Cyrillic in the English body', () => {
		const source = synthetic.corpus.articles.find(
			(article) => article.legacyId === 'wp:article:1020',
		)!
		const ru = serializeLegacyMarkdown(source.content.value.ru, {
			title: source.title.value.ru,
		})
		const approved = entry('field-notes')
		expect(
			verifyTranslation(approved, ru).filter((issue) => issue.severity === 'blocking'),
		).toEqual([])
		const issues = verifyTranslation({ ...approved, en: { ...approved.en, body: ru } }, ru)
		expect(issues.map((issue) => `${issue.field}/${issue.code}`)).toContain('body/cyrillic')
	})
})

describe('loadTranslationReviewInputs', () => {
	it('reads the contract, the decisions and the corpus from the migration data', async () => {
		const inputs = await loadTranslationReviewInputs(synthetic.paths)
		expect(inputs.translations.translations.map((entry) => entry.key)).toEqual([
			'field-notes',
			'first-snow',
		])
		expect(inputs.decisions.articles).toHaveLength(2)
		expect(inputs.corpus.articles).toHaveLength(2)
	})
})
