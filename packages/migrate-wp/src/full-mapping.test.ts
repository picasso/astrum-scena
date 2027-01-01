import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
	loadSyntheticInputs,
	readDataFixture,
	type SyntheticInputs,
} from './__fixtures__/migration/site.ts'
import { removeDir } from './__fixtures__/wordpress/dump.ts'
import type { ContentDecisions } from './decisions.ts'
import {
	buildFullDraftCandidate,
	buildFullMapping,
	randomGalleriesByDocument,
	reconcileFullCandidate,
} from './full-mapping.ts'
import { parseTranslations, type Translations } from './translations.ts'
import type { GalleryRef } from './wordpress/normalize.ts'

let synthetic: SyntheticInputs
let translations: Translations

beforeAll(async () => {
	synthetic = await loadSyntheticInputs()
	translations = parseTranslations(await readDataFixture('translations'), synthetic.site)
})

afterAll(() => removeDir(synthetic.workspace))

const draftCandidate = (inputs = synthetic.inputs, source = synthetic.source) =>
	buildFullDraftCandidate(inputs, synthetic.siteTaxonomy, synthetic.site, source)

// the draft candidate with the given translation contract applied
const translated = (value: Translations, inputs = synthetic.inputs) =>
	draftCandidate({ ...inputs, translations: value })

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
		expect(pier({ ...synthetic.source, media: undefined })?.unlisted).toBeUndefined()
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

describe('album membership', () => {
	type Gallery = SyntheticInputs['corpus']['albums'][number]['galleries'][number]
	const gallery = (attachmentIds: number[], folderIds: number[] = []): Gallery => ({
		attachmentIds,
		folderIds,
		tag: null,
	})
	const withGalleries = (galleries: Gallery[]) => ({
		...synthetic.inputs,
		corpus: {
			...synthetic.corpus,
			albums: synthetic.corpus.albums.map((album) =>
				album.legacyId === 'wp:album:1012' ? { ...album, galleries } : album,
			),
		},
	})
	const saltFlats = (inputs: ReturnType<typeof withGalleries>) =>
		mapping(inputs).albums.find((album) => album.id === 'salt-flats')

	it('takes the photos of every gallery in order, each once, the cover from the first', () => {
		const inputs = withGalleries([gallery([1106, 1107]), gallery([1101, 1107])])
		expect(saltFlats(inputs)).toMatchObject({
			photoIds: [1106, 1107, 1101],
			legacyCoverPhotoId: 1106,
		})
		const album = draftCandidate(inputs).snapshot.albums.find(
			(entry) => entry.id === 'salt-flats',
		)
		expect(album?.data).toMatchObject({
			coverId: 'salt-dawn',
			photoIds: ['salt-dawn', 'salt-crust', 'harbor-pier'],
		})
	})

	it('takes the cover from the first gallery with a photo', () => {
		const inputs = withGalleries([gallery([], [99]), gallery([1107])])
		expect(saltFlats(inputs)).toMatchObject({ photoIds: [1107], legacyCoverPhotoId: 1107 })
	})

	it('fails on an album without a gallery of photos', () => {
		expect(() => mapping(withGalleries([gallery([], [99])]))).toThrow(
			'Album "wp:album:1012" has no gallery to derive membership',
		)
	})
})

describe('translated bodies of a published article', () => {
	const fieldNotes = (inputs = synthetic.inputs) =>
		mapping(inputs).documents.articles.find((entry) => entry.translationKey === 'field-notes')
	const english = (candidate: ReturnType<typeof draftCandidate>) =>
		candidate.documents.find(
			(document) =>
				document.entry.data.translationKey === 'field-notes' &&
				document.entry.data.locale === 'en',
		)

	it('omits a Latin English body sent to translation until the translation is approved', () => {
		expect(fieldNotes()?.omittedBodies).toEqual(['en'])
		const drafts: Translations = {
			version: 1,
			translations: translations.translations.map((entry) => ({
				...entry,
				review: { status: 'draft' as const, reviewedByOwner: false },
			})),
		}
		const candidate = draftCandidate()
		expect(english(candidate)?.body).toBe('')
		expect(english(translated(drafts))?.body).toBe('')
		expect(english(translated(translations))?.body).toBe(
			'The first paragraph, then the second one.',
		)
	})

	it('keeps the English body of an article that needs no translation', () => {
		const decisions: ContentDecisions = {
			...synthetic.decisions,
			articles: synthetic.decisions.articles.map((article) =>
				article.legacyId === 'wp:article:1020'
					? { ...article, translationAction: 'not-needed' as const }
					: article,
			),
		}
		const inputs = { ...synthetic.inputs, decisions }
		expect(fieldNotes(inputs)?.omittedBodies).toBeUndefined()
		expect(english(draftCandidate(inputs))?.body).not.toBe('')
	})
})

describe('approved translations', () => {
	it('returns the candidate unchanged without an approved entry', () => {
		const candidate = draftCandidate()
		const drafts: Translations = {
			version: 1,
			translations: translations.translations.filter(
				(entry) => entry.review.status !== 'approved',
			),
		}
		expect(translated(drafts)).toEqual(candidate)
	})

	it('replaces the legacy English of the approved target only', () => {
		const candidate = draftCandidate()
		const applied = translated(translations)
		const english = (key: string) =>
			applied.documents.find(
				(document) =>
					document.entry.data.translationKey === key &&
					document.entry.data.locale === 'en',
			)
		expect(english('field-notes')?.body).toBe('The first paragraph, then the second one.')
		expect(english('field-notes')?.entry.data.excerpt).toBe('Two paragraphs from the field.')
		const omittedRow = (value: typeof candidate) =>
			value.report.some(
				(item) =>
					item.entity === 'wp:article:1020' &&
					item.field === 'content.en' &&
					item.action === 'drop',
			)
		// the approved body fills the omitted one, so its drop row goes; a draft keeps it
		expect(omittedRow(applied)).toBe(false)
		const drafts: Translations = {
			version: 1,
			translations: translations.translations.filter(
				(entry) => entry.review.status !== 'approved',
			),
		}
		expect(omittedRow(translated(drafts))).toBe(true)
		expect(english('first-snow')?.body).toBe(
			candidate.documents.find(
				(document) =>
					document.entry.data.translationKey === 'first-snow' &&
					document.entry.data.locale === 'en',
			)?.body,
		)
	})

	it('fails on an approved entry without a target document', () => {
		const [approved] = translations.translations
		const stray: Translations = {
			version: 1,
			translations: [{ ...approved!, targetCollection: 'courses' }],
		}
		expect(() => translated(stray)).toThrow(
			'Approved translations have no target document of their locale: field-notes',
		)
	})
})

describe('an approved translation of a Cyrillic English title', () => {
	const cyrillicInputs = () => {
		const reference = synthetic.corpus.articles.find(
			(entry) => entry.legacyId === 'wp:article:1020',
		)
		const title = reference?.title.value[synthetic.site.referenceLocale] ?? ''
		return {
			...synthetic.inputs,
			corpus: {
				...synthetic.corpus,
				articles: synthetic.corpus.articles.map((entry) =>
					entry === reference
						? {
								...entry,
								title: {
									...entry.title,
									value: { ...entry.title.value, en: title },
								},
							}
						: entry,
				),
			},
		}
	}
	const approvedTitle = () =>
		translations.translations.find((entry) => entry.key === 'field-notes')?.text.title

	it('builds the candidate with the approved title in its documents and snapshot', () => {
		const candidate = translated(translations, cyrillicInputs())
		const english =
			(key: string) => (entry: { data: { translationKey: string; locale: string } }) =>
				entry.data.translationKey === key && entry.data.locale === 'en'
		expect(approvedTitle()).toBeTruthy()
		expect(
			candidate.documents.find((document) => english('field-notes')(document.entry))?.entry
				.data.title,
		).toBe(approvedTitle())
		expect(candidate.snapshot.articles.find(english('field-notes'))?.data.title).toBe(
			approvedTitle(),
		)
	})

	it('still refuses the legacy title while the translation is a draft', () => {
		const drafts: Translations = {
			version: 1,
			translations: translations.translations.map((entry) => ({
				...entry,
				review: { status: 'draft' as const, reviewedByOwner: false },
			})),
		}
		expect(() => translated(drafts, cyrillicInputs())).toThrow(
			`Cannot publish wp:article:1020: en title still holds ${synthetic.site.referenceLocale} text`,
		)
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

describe('randomGalleriesByDocument', () => {
	// 1106 and 1103 stand in an open folder; 1103 repeats 1101, which a private folder holds
	function poolOf(gallery: Partial<GalleryRef>) {
		const { corpus, decisions } = synthetic.inputs
		const open = corpus.photos.find((photo) => photo.wordpressId === 1103)!.terms
		const locked = open.map((term) => ({ ...term, id: 399, name: 'X_private' }))
		const terms = new Map([
			[1101, locked],
			[1106, open],
		])
		const row = { position: 0, randomCount: 1, placement: { ru: 'Первый' }, reviewItems: [] }
		const galleries = randomGalleriesByDocument(
			{
				...decisions,
				attachments: decisions.attachments.map((entry) =>
					entry.legacyId === 'wp:attachment:1103'
						? { ...entry, duplicateOf: 'wp:attachment:1101' }
						: entry,
				),
				documentMedia: [
					{
						legacyId: 'wp:article:1020',
						disposition: 'defer',
						reason: 'back into the text',
						restores: [],
						randomGalleries: [row],
						reviewItems: [],
					},
				],
			},
			{
				...corpus,
				photos: corpus.photos.map((photo) => ({
					...photo,
					terms: terms.get(photo.wordpressId) ?? photo.terms,
				})),
				articles: corpus.articles.map((article) => ({
					...article,
					galleries: [
						{ attachmentIds: [], folderIds: [], tag: null, dynamic: true, ...gallery },
					],
				})),
			},
			synthetic.source,
		)
		return galleries.get('wp:article:1020')?.[0]?.photoIds
	}

	it('keeps the private main photo of a repeated upload out of a gallery of every folder', () =>
		expect(poolOf({})).toEqual(['salt-dawn']))

	it('leaves a gallery that names its photos as it is', () =>
		expect(poolOf({ attachmentIds: [1103, 1106] })).toEqual(['harbor-pier', 'salt-dawn']))
})
