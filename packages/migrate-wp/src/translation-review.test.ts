import { describe, expect, it } from 'vitest'

import type { ContentDecisions } from './decisions.ts'
import type { NormalizedCorpus } from './legacy-corpus.ts'
import { serializeTranslationReview } from './translation-review.ts'
import { parseTranslations, sanitizedSourceDigest } from './translations.ts'
import type { LegacyContent } from './wordpress/normalize.ts'

const SITE = { locales: ['en', 'ru'], referenceLocale: 'ru' } as const

type RawEntry = Record<string, unknown>

function makeArticle(legacyId: string, ru: string, ruTitle = 'RU заголовок'): LegacyContent {
	const field = (value: string) => ({ value: { ru: value, en: value }, missing: [] })
	return {
		content: field(ru),
		date: '2020-01-02T00:00:00.000Z',
		excerpt: field(''),
		galleries: [],
		legacyId,
		parentId: 0,
		slug: legacyId,
		status: 'publish',
		title: field(ruTitle),
		type: 'article',
		url: `https://example.test/${legacyId}`,
		wordpressId: Number(legacyId.split(':').at(-1)),
	}
}

const corpusOf = (articles: LegacyContent[]): NormalizedCorpus => ({
	albums: [],
	articles,
	pages: [],
	photos: [],
	taxonomies: [],
})

const decisions = {
	articles: [
		{
			legacyId: 'wp:article:1020',
			action: 'import',
			canonical: { collection: 'articles', id: 'field-notes' },
			translationAction: 'translate',
		},
		{
			legacyId: 'wp:article:1030',
			action: 'transform',
			canonical: { collection: 'courses', id: 'first-snow' },
			translationAction: 'translate',
		},
		{ legacyId: 'wp:article:1040', action: 'exclude', translationAction: 'exclude' },
		{
			legacyId: 'wp:article:1050',
			action: 'import',
			canonical: { collection: 'articles', id: 'quiet-water' },
			translationAction: 'not-needed',
		},
	],
} as unknown as ContentDecisions

const FIELD_NOTES_RU = 'RU тело полевых заметок'
const FIRST_SNOW_RU = 'RU тело первого снега'

const corpus = corpusOf([
	makeArticle('wp:article:1020', FIELD_NOTES_RU),
	makeArticle('wp:article:1030', FIRST_SNOW_RU),
])

const APPROVED = {
	status: 'approved' as const,
	reviewedByOwner: true,
	provenance: { source: 'owner-review' },
}

function translations(
	overrides: {
		fieldNotes?: RawEntry
		firstSnow?: RawEntry
	} = {},
) {
	const base = (
		key: string,
		legacyId: string,
		targetCollection: 'articles' | 'courses',
		ru: string,
	) => ({
		key,
		sourceLegacyId: legacyId,
		targetCollection,
		sourceLocale: 'ru' as const,
		targetLocale: 'en' as const,
		sourceDigest: sanitizedSourceDigest(makeArticle(legacyId, ru), 'ru'),
		review: { status: 'draft' as const, reviewedByOwner: false },
		en: { title: '', body: '' },
	})
	return parseTranslations(
		{
			version: 1,
			translations: [
				{
					...base('field-notes', 'wp:article:1020', 'articles', FIELD_NOTES_RU),
					...overrides.fieldNotes,
				},
				{
					...base('first-snow', 'wp:article:1030', 'courses', FIRST_SNOW_RU),
					...overrides.firstSnow,
				},
			],
		},
		SITE,
	)
}

describe('serializeTranslationReview', () => {
	it('renders the summary, the groups, each entry with its verification and the reference source', () => {
		const markdown = serializeTranslationReview(translations(), decisions, corpus, SITE)
		expect(markdown).toContain('translated 2 + excluded 1 + not-needed 1 = 4 article sources')
		expect(markdown).toContain('astrum-scena-migrate-wp translations:review')
		expect(markdown.indexOf('`field-notes`')).toBeGreaterThan(markdown.indexOf('## Статьи'))
		expect(markdown.indexOf('`first-snow`')).toBeGreaterThan(
			markdown.indexOf('## Courses (read-only archive)'),
		)
		expect(markdown).toContain('draft — не approved')
		expect(markdown).toContain('en title is empty')
		expect(markdown).toContain(FIELD_NOTES_RU)
		expect(markdown).toContain('Source digest: свеж')
	})

	it('marks a stale source digest', () => {
		const edited = corpusOf([
			makeArticle('wp:article:1020', `${FIELD_NOTES_RU} с правкой`),
			makeArticle('wp:article:1030', FIRST_SNOW_RU),
		])
		const markdown = serializeTranslationReview(translations(), decisions, edited, SITE)
		expect(markdown).toContain('**stale**')
	})

	it('widens the fence so a translated body with a ``` line cannot break out', () => {
		const markdown = serializeTranslationReview(
			translations({
				fieldNotes: {
					review: APPROVED,
					en: {
						title: 'Field Notes',
						body: 'A distinct English intro.\n\n```\ncode block\n```\n\nAnd 42 more.',
					},
				},
			}),
			decisions,
			corpus,
			SITE,
		)
		expect(markdown).toContain('````text')
	})

	it('is deterministic', () => {
		expect(serializeTranslationReview(translations(), decisions, corpus, SITE)).toBe(
			serializeTranslationReview(translations(), decisions, corpus, SITE),
		)
	})

	it('marks an approved entry', () => {
		const markdown = serializeTranslationReview(
			translations({
				fieldNotes: {
					review: APPROVED,
					en: { title: 'Field Notes', body: 'A distinct English body about the field.' },
				},
			}),
			decisions,
			corpus,
			SITE,
		)
		expect(markdown).toContain('approved (owner-review)')
		expect(markdown).toContain('Approved: **1**')
		const start = markdown.indexOf('### `field-notes`')
		const end = markdown.indexOf('###', start + 1)
		expect(start).toBeGreaterThanOrEqual(0)
		expect(markdown.slice(start, end)).toContain('_Field Notes_')
	})

	it('flags a shared reference digest as a legacy duplicate', () => {
		const shared = corpusOf([
			makeArticle('wp:article:1020', 'SAME тело'),
			makeArticle('wp:article:1030', 'SAME тело'),
		])
		const digest = sanitizedSourceDigest(makeArticle('wp:article:1020', 'SAME тело'), 'ru')
		const markdown = serializeTranslationReview(
			translations({
				fieldNotes: { sourceDigest: digest },
				firstSnow: { sourceDigest: digest },
			}),
			decisions,
			shared,
			SITE,
		)
		expect(markdown).toContain('legacy-дубликаты')
		expect(markdown).toContain('`field-notes` = `first-snow`')
	})

	it('names a source the corpus lacks', () => {
		const markdown = serializeTranslationReview(translations(), decisions, corpusOf([]), SITE)
		expect(markdown).toContain('Источник wp:article:1020 отсутствует в корпусе')
	})
})
