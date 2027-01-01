import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
	loadSyntheticInputs,
	readDataFixture,
	type SyntheticInputs,
} from './__fixtures__/migration/site.ts'
import { removeDir } from './__fixtures__/wordpress/dump.ts'
import { buildFullDraftCandidate } from './full-mapping.ts'
import type { ImportCandidate } from './importer.ts'
import {
	applyPublicationInput,
	parsePublicationInput,
	type PublicationInput,
	publishGate,
	runPublishGate,
} from './publication-input.ts'

let synthetic: SyntheticInputs
let candidate: ImportCandidate
type AuthoredInput = PublicationInput & Required<Pick<PublicationInput, 'album' | 'photos'>>

let input: AuthoredInput

beforeAll(async () => {
	synthetic = await loadSyntheticInputs()
	candidate = buildFullDraftCandidate(
		synthetic.inputs,
		synthetic.siteTaxonomy,
		synthetic.site,
		synthetic.source,
	)
	input = parsePublicationInput(
		await readDataFixture('publicationInput'),
		synthetic.site.locales,
	) as AuthoredInput
})

afterAll(() => removeDir(synthetic.workspace))

const apply = (overlay: PublicationInput) =>
	applyPublicationInput(candidate.snapshot, overlay, synthetic.site)

describe('publication input', () => {
	it('parses against the locales of the site', () => {
		const raw = structuredClone(input) as unknown as {
			album: { title: Record<string, string> }
		}
		delete raw.album.title.ru
		expect(() => parsePublicationInput(raw, synthetic.site.locales)).toThrow()
	})

	it('adds the editorial and never changes a status', () => {
		const snapshot = apply(input)
		const album = snapshot.albums.find((entry) => entry.id === 'salt-flats')
		expect(album?.data.title.en).toBe('Salt Flats')
		expect(album?.data.status).toBe('draft')
		const dawn = snapshot.photos.find((entry) => entry.id === 'salt-dawn')
		expect(dawn?.data).toMatchObject({ colorMode: 'color', status: 'draft' })
		expect(dawn?.data.description?.en).toBe('The sun over the salt.')
		// the snapshot it was given stays untouched
		expect(candidate.snapshot.albums[0]?.data.description.en).not.toBe(
			'A white plain at first light.',
		)
	})

	it('fails on a category or cover that drifted from the mapping', () => {
		expect(() => apply({ ...input, album: { ...input.album, category: 'studies' } })).toThrow(
			'publication input category "studies" disagrees with mapped album category "journeys"',
		)
		expect(() => apply({ ...input, album: { ...input.album, coverId: 'salt-crust' } })).toThrow(
			'publication input coverId "salt-crust" disagrees',
		)
	})

	it('must cover the album members exactly', () => {
		expect(() => apply({ ...input, photos: input.photos.slice(0, 1) })).toThrow(
			'publication input is missing editorial for album "salt-flats" members: salt-crust',
		)
	})

	it('gates English text that still holds Russian', () => {
		const snapshot = apply({
			...input,
			photos: input.photos.map((photo) =>
				photo.id === 'salt-crust'
					? { ...photo, title: { en: 'Соляная корка', ru: 'Соляная корка' } }
					: photo,
			),
		})
		const album = snapshot.albums.find((entry) => entry.id === 'salt-flats')!
		const members = snapshot.photos.filter((photo) => album.data.photoIds.includes(photo.id))
		expect(() => runPublishGate(album, members, publishGate(synthetic.site, []))).toThrow(
			'photo "salt-crust" title.en still holds ru text; a translation is required',
		)
	})

	it('gates the placeholder markers of the source config as well as the generic ones', () => {
		const snapshot = apply({
			...input,
			photos: input.photos.map((photo) =>
				photo.id === 'salt-crust'
					? {
							...photo,
							description: { en: 'Crust.', ru: 'Пока Ничего Не Придумано.' },
						}
					: photo,
			),
		})
		const album = snapshot.albums.find((entry) => entry.id === 'salt-flats')!
		const members = snapshot.photos.filter((photo) => album.data.photoIds.includes(photo.id))
		expect(() => runPublishGate(album, members, publishGate(synthetic.site, []))).not.toThrow()
		expect(() =>
			runPublishGate(
				album,
				members,
				publishGate(synthetic.site, synthetic.source.placeholderMarkers),
			),
		).toThrow('photo "salt-crust" description.ru contains a placeholder marker')
	})
	it('checks no text of a draft photo in a published album, which is built without it', () => {
		const snapshot = apply({
			...input,
			photos: input.photos.map((photo) =>
				photo.id === 'salt-crust'
					? { ...photo, title: { en: 'Соляная корка', ru: 'Соляная корка' } }
					: photo,
			),
		})
		const album = snapshot.albums.find((entry) => entry.id === 'salt-flats')!
		const gate =
			(albumStatus: 'draft' | 'published', photoStatus: 'draft' | 'published') => () =>
				runPublishGate(
					{ ...album, data: { ...album.data, status: albumStatus } },
					snapshot.photos
						.filter((photo) => album.data.photoIds.includes(photo.id))
						.map((photo) => ({
							...photo,
							data: {
								...photo.data,
								status:
									photo.id === 'salt-crust'
										? photoStatus
										: ('published' as const),
							},
						})),
					publishGate(synthetic.site, []),
				)
		expect(gate('published', 'draft')).not.toThrow()
		expect(gate('published', 'published')).toThrow('photo "salt-crust" title.en')
		expect(gate('draft', 'draft')).toThrow('photo "salt-crust" title.en')
	})
})
