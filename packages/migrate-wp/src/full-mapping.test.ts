import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
	loadSyntheticInputs,
	readDataFixture,
	type SyntheticInputs,
} from './__fixtures__/migration/site.ts'
import { removeDir } from './__fixtures__/wordpress/dump.ts'
import type { ContentDecisions } from './decisions.ts'
import {
	applyApprovedTranslations,
	buildFullDraftCandidate,
	buildFullMapping,
	reconcileFullCandidate,
} from './full-mapping.ts'
import { parseTranslations, type Translations } from './translations.ts'

let synthetic: SyntheticInputs
let translations: Translations

beforeAll(async () => {
	synthetic = await loadSyntheticInputs()
	translations = parseTranslations(await readDataFixture('translations'), synthetic.site)
})

afterAll(() => removeDir(synthetic.workspace))

const draftCandidate = (inputs = synthetic.inputs, source = synthetic.source) =>
	buildFullDraftCandidate(inputs, synthetic.siteTaxonomy, synthetic.site, source)

const mapping = (inputs = synthetic.inputs, source = synthetic.source) =>
	buildFullMapping(inputs, synthetic.site, source)

function withAlbum(
	decisions: ContentDecisions,
	legacyId: string,
	decision: Partial<ContentDecisions['albums'][number]>,
): ContentDecisions {
	return {
		...decisions,
		albums: decisions.albums.map((album) =>
			album.legacyId === legacyId ? { ...album, ...decision } : album,
		),
	}
}

describe('buildFullMapping', () => {
	it('skips an excluded album and records its photos as omitted members', () => {
		const value = mapping()
		expect(value.albums.map((album) => album.id)).toEqual(['salt-flats'])
		const pier = value.photos.find((photo) => photo.id === 'harbor-pier')
		expect(pier?.omittedAlbumIds).toEqual([1010])
	})

	it('routes an article transformed into a course to the courses collection', () => {
		const candidate = draftCandidate()
		const course = candidate.documents.filter((document) => document.collection === 'courses')
		expect(course.map((document) => document.entry.data.translationKey)).toEqual([
			'first-snow',
			'first-snow',
		])
		const reference = course.find((document) => document.entry.data.locale === 'ru')
		expect(reference?.entry.data).toMatchObject({ courseStatus: 'archive', status: 'draft' })
	})

	it('takes the dynamic album anchor from the source config', () => {
		const transformed = withAlbum(synthetic.decisions, 'wp:album:1011', {
			action: 'transform',
			reason: 'the dynamic album of the synthetic site',
		})
		const inputs = { ...synthetic.inputs, decisions: transformed }
		expect(() => mapping(inputs)).toThrow('wp:album:1011')
		const anchored = mapping(inputs, {
			...synthetic.source,
			anchors: { dynamicAlbum: 'wp:album:1011' },
		})
		expect(anchored.albums.map((album) => album.id)).toEqual(['salt-flats'])
	})

	it('gives an album without editorial the default category of its root', () => {
		const inputs = {
			...synthetic.inputs,
			albumEditorial: { version: 1 as const, albums: [] },
		}
		expect(() => mapping(inputs)).toThrow(
			'Album editorial is missing category for "salt-flats", and its root sets no default category',
		)
		const rooted = {
			...synthetic.source,
			roots: {
				...synthetic.source.roots,
				albums: [{ page: 'portfolio', category: 'studies' }],
			},
		}
		expect(mapping(inputs, rooted).albums[0]?.category).toBe('studies')
		// the editorial category overrides the default of the root
		expect(mapping(synthetic.inputs, rooted).albums[0]?.category).toBe('journeys')
	})

	it('takes the default category of an album root even when the root page is skipped', () => {
		const corpus = {
			...synthetic.corpus,
			pages: synthetic.corpus.pages.filter((page) => page.slug !== 'portfolio'),
		}
		const inputs = {
			...synthetic.inputs,
			corpus,
			albumEditorial: { version: 1 as const, albums: [] },
		}
		const rooted = {
			...synthetic.source,
			roots: {
				...synthetic.source.roots,
				albums: [{ page: 'portfolio', category: 'studies' }],
			},
		}
		expect(mapping(inputs, rooted).albums[0]?.category).toBe('studies')
	})

	it('marks a photo of a private media folder unlisted only by the source config', () => {
		const folder = synthetic.corpus.photos.find((photo) => photo.wordpressId === 1101)!
		const corpus = {
			...synthetic.corpus,
			photos: synthetic.corpus.photos.map((photo) =>
				photo === folder
					? {
							...photo,
							terms: [
								...photo.terms,
								{
									id: 9,
									name: 'Notes_private',
									slug: 'notes',
									taxonomy: 'wpmf-category',
								},
							],
						}
					: photo,
			),
		}
		const inputs = { ...synthetic.inputs, corpus }
		const pier = (source = synthetic.source) =>
			mapping(inputs, source).photos.find((photo) => photo.id === 'harbor-pier')
		expect(pier()?.unlisted).toBe(true)
		expect(pier({ ...synthetic.source, mediaFolders: undefined })?.unlisted).toBeUndefined()
	})

	it('keeps the album categories of the site, whatever their names', () => {
		const inputs = {
			...synthetic.inputs,
			albumEditorial: {
				version: 1 as const,
				albums: [{ id: 'salt-flats', category: 'nowhere' }],
			},
		}
		expect(() => draftCandidate(inputs)).toThrow(/category/)
	})
})

describe('applyApprovedTranslations', () => {
	it('returns the candidate unchanged without an approved entry', () => {
		const candidate = draftCandidate()
		const drafts: Translations = {
			version: 1,
			translations: translations.translations.filter(
				(entry) => entry.review.status !== 'approved',
			),
		}
		expect(applyApprovedTranslations(candidate, drafts, synthetic.corpus, synthetic.site)).toBe(
			candidate,
		)
	})

	it('replaces the legacy English of the approved target only', () => {
		const candidate = draftCandidate()
		const applied = applyApprovedTranslations(
			candidate,
			translations,
			synthetic.corpus,
			synthetic.site,
		)
		const english = (key: string) =>
			applied.documents.find(
				(document) =>
					document.entry.data.translationKey === key &&
					document.entry.data.locale === 'en',
			)
		expect(english('field-notes')?.body).toBe('The first paragraph, then the second one.')
		expect(english('field-notes')?.entry.data.excerpt).toBe('Two paragraphs from the field.')
		expect(english('first-snow')?.body).toBe(
			candidate.documents.find(
				(document) =>
					document.entry.data.translationKey === 'first-snow' &&
					document.entry.data.locale === 'en',
			)?.body,
		)
	})

	it('fails on an approved entry without a target document', () => {
		const candidate = draftCandidate()
		const [approved] = translations.translations
		const stray: Translations = {
			version: 1,
			translations: [{ ...approved!, targetCollection: 'courses' }],
		}
		expect(() =>
			applyApprovedTranslations(candidate, stray, synthetic.corpus, synthetic.site),
		).toThrow('Approved translations have no target document of their locale: field-notes')
	})
})

describe('reconcileFullCandidate', () => {
	it('counts every collection, the course among them', () => {
		const reconciliation = reconcileFullCandidate(draftCandidate(), synthetic.decisions)
		expect(reconciliation.imported).toEqual({
			albums: 1,
			photos: 4,
			articles: 1,
			pages: 1,
			courses: 1,
		})
		expect(reconciliation.transformed).toBe(1)
		// two albums, three attachments and two pages
		expect(reconciliation.excluded).toBe(7)
	})

	it('fails when the candidate lacks an imported entity', () => {
		const candidate = draftCandidate()
		const missing = {
			...candidate,
			snapshot: {
				...candidate.snapshot,
				photos: candidate.snapshot.photos.filter((photo) => photo.id !== 'harbor-pier'),
			},
		}
		expect(() => reconcileFullCandidate(missing, synthetic.decisions)).toThrow(
			'Full reconciliation mismatch for photos: missing [harbor-pier], extra []',
		)
	})
})
