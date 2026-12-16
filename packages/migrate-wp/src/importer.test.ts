import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { loadSyntheticInputs, type SyntheticInputs } from './__fixtures__/migration/site.ts'
import { removeDir } from './__fixtures__/wordpress/dump.ts'
import { buildFullMapping } from './full-mapping.ts'
import {
	buildImportCandidate,
	parseDocumentData,
	serializeLegacyMarkdown,
	serializeLegacyPlainText,
} from './importer.ts'

let synthetic: SyntheticInputs

beforeAll(async () => {
	synthetic = await loadSyntheticInputs()
})

afterAll(() => removeDir(synthetic.workspace))

const mapping = () => buildFullMapping(synthetic.inputs, synthetic.site, synthetic.source)

const build = (value = mapping()) =>
	buildImportCandidate(
		synthetic.corpus,
		value,
		synthetic.siteTaxonomy,
		synthetic.site,
		synthetic.source,
	)

describe('legacy text', () => {
	it('decodes `&amp;` last, so an escaped entity stays text', () => {
		expect(serializeLegacyPlainText('Fish &amp;lt;b&amp;gt; chips &amp; peas <i>x</i>')).toBe(
			'Fish &lt;b&gt; chips & peas x',
		)
		expect(serializeLegacyMarkdown('Fish &amp;lt;b&amp;gt; chips', { title: 'Fish' })).toBe(
			'Fish &lt;b&gt; chips',
		)
	})

	it('escapes Markdown metacharacters of legacy text', () => {
		expect(serializeLegacyMarkdown('Первый абзац[,]Второй абзац', { title: 'x' })).toBe(
			'Первый абзац\\[,\\]Второй абзац',
		)
	})
})

describe('parseDocumentData', () => {
	it('validates a course as a page with its course status', () => {
		const course = parseDocumentData('courses', {
			translationKey: 'first-snow',
			locale: 'en',
			slug: 'first-snow',
			title: 'First Snow',
			status: 'draft',
			courseStatus: 'archive',
		})
		expect(course).toMatchObject({ courseStatus: 'archive' })
		expect(() =>
			parseDocumentData('courses', {
				translationKey: 'first-snow',
				locale: 'en',
				slug: 'first-snow',
				title: 'First Snow',
				status: 'draft',
				courseStatus: 'someday',
			}),
		).toThrow()
	})
})

describe('buildImportCandidate', () => {
	it('builds draft albums and photos with their legacy ids and mapped places', () => {
		const candidate = build()
		const album = candidate.snapshot.albums.find((entry) => entry.id === 'salt-flats')
		expect(album?.data).toMatchObject({
			status: 'draft',
			category: 'journeys',
			coverId: 'salt-dawn',
			photoIds: ['salt-dawn', 'salt-crust'],
			legacyId: 'wp:album:1012',
		})
		const pier = candidate.snapshot.photos.find((entry) => entry.id === 'harbor-pier')
		expect(pier?.data).toMatchObject({ status: 'draft', placeId: 'amber-bay' })
		expect(candidate.report).toContainEqual(
			expect.objectContaining({
				entity: 'wp:attachment:1101',
				field: 'albumIds',
				action: 'drop',
				detail: 'legacy album 1010 is not imported',
			}),
		)
	})

	it('writes the course status on the reference locale only', () => {
		const course = build().documents.filter((document) => document.collection === 'courses')
		const byLocale = new Map(course.map((document) => [document.entry.data.locale, document]))
		expect(byLocale.get('ru')?.entry.data).toMatchObject({ courseStatus: 'archive' })
		expect(byLocale.get('en')?.entry.data).not.toHaveProperty('courseStatus')
	})

	it('fails on a mapping that names a legacy record the corpus lacks', () => {
		const value = mapping()
		const [album] = value.albums
		expect(() =>
			build({ ...value, albums: [{ ...album!, legacyId: 'wp:album:1099' }] }),
		).toThrow('matched 0 corpus records')
	})

	it('fails on a legacy tag without an alias or a drop', () => {
		expect(() => build({ ...mapping(), tagAliases: {} })).toThrow('Unmapped post_tag "dusk"')
	})

	it('maps the terms of a dimension taxonomy to the values of the site dimension by slug', () => {
		const term = { id: 77, name: 'Worlds 2018', slug: 'worlds-2018', taxonomy: 'competition' }
		const corpus = {
			...synthetic.corpus,
			photos: synthetic.corpus.photos.map((photo) =>
				photo.wordpressId === 1101 ? { ...photo, terms: [...photo.terms, term] } : photo,
			),
		}
		const rules = {
			...synthetic.source,
			taxonomies: { ...synthetic.source.taxonomies, dimensions: { events: 'competition' } },
		}
		const events = synthetic.siteTaxonomy.dimensions.events!
		const taxonomy = {
			...synthetic.siteTaxonomy,
			dimensions: {
				...synthetic.siteTaxonomy.dimensions,
				events: [...events, { ...events[0]!, id: 'worlds-2018' }],
			},
		}
		const pier = (candidate: ReturnType<typeof build>) =>
			candidate.snapshot.photos.find((entry) => entry.id === 'harbor-pier')?.data
		const value = mapping()
		const candidate = buildImportCandidate(corpus, value, taxonomy, synthetic.site, rules)
		expect(pier(candidate)?.dimensions).toEqual({ events: ['worlds-2018'] })
		// without the taxonomy in the source config the term is not read
		expect(
			pier(buildImportCandidate(corpus, value, taxonomy, synthetic.site, synthetic.source))
				?.dimensions,
		).toBeUndefined()
		expect(() =>
			buildImportCandidate(corpus, value, synthetic.siteTaxonomy, synthetic.site, rules),
		).toThrow('Unmapped competition "worlds-2018" on wp:attachment:1101')
	})
})
