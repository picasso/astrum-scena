import { describe, expect, it } from 'vitest'

import {
	everyFolderPhotoIds,
	folderTaxonomy,
	galleryFolders,
	privateFolderMatcher,
} from './media.ts'
import type { MediaConfig } from './source-config.ts'
import type { LegacyPhoto, LegacyTaxonomy } from './wordpress/normalize.ts'

const folder = (
	id: number,
	name: string,
	{ parentId = 0, meta = {}, taxonomy = 'folders' }: Partial<LegacyTaxonomy> = {},
): LegacyTaxonomy => ({
	count: 1,
	description: { value: { en: '' }, missing: [] },
	id,
	meta,
	name: { value: { en: name }, missing: [] },
	parentId,
	slug: `folder-${id}`,
	taxonomy,
})

const FOLDERS = [
	folder(1, 'Locked', { meta: { lock: ['1'] } }),
	folder(2, 'Under the locked one', { parentId: 1 }),
	folder(3, 'Open', { meta: { lock: ['0'] } }),
	folder(4, 'Notes_private'),
	folder(5, 'Under the private one', { parentId: 4 }),
]

const ref = (id: number) => {
	const term = FOLDERS.find((item) => item.id === id)!
	return { id, name: term.name.value.en!, slug: term.slug, taxonomy: term.taxonomy }
}

const matcher = (media: MediaConfig) =>
	privateFolderMatcher({ media: { taxonomy: 'folders', ...media } }, FOLDERS)

describe('folderTaxonomy', () => {
	it('takes the taxonomy of the plugin unless the config names another', () => {
		expect(folderTaxonomy({ media: { adapter: 'zu-media' } })).toBe('zumedia-folders')
		expect(folderTaxonomy({ media: { adapter: 'wp-media-folder' } })).toBe('wpmf-category')
		expect(folderTaxonomy({ media: { adapter: 'zu-media', taxonomy: 'folders' } })).toBe(
			'folders',
		)
		expect(folderTaxonomy({})).toBeUndefined()
	})
})

describe('galleryFolders', () => {
	it.each([
		[{ ids: 'folder:7' }, { attachmentIds: [], folderIds: [7], dynamic: false }],
		[{ ids: 'folder:7, 383' }, { attachmentIds: [383], folderIds: [7], dynamic: false }],
		[{ albums: '6' }, { attachmentIds: [], folderIds: [6], dynamic: false }],
		[{ randset: '8' }, { attachmentIds: [], folderIds: [8], dynamic: false }],
		[{ randset: 'true' }, { attachmentIds: [], folderIds: [], dynamic: true }],
		[{ wpmf_folder_id: '4,5' }, { attachmentIds: [], folderIds: [4, 5], dynamic: false }],
		[{ ids: '24,25' }, { attachmentIds: [24, 25], folderIds: [], dynamic: false }],
	])('reads %j', (attributes, expected) => {
		expect(galleryFolders(attributes)).toEqual(expected)
	})
})

describe('privateFolderMatcher', () => {
	it('makes a zu-media folder private by its lock, and its children only with inheritPrivacy', () => {
		const own = matcher({ adapter: 'zu-media' })!
		expect(own(ref(1))).toBe(true)
		expect(own(ref(2))).toBe(false)
		expect(own(ref(3))).toBe(false)
		const inherited = matcher({ adapter: 'zu-media', inheritPrivacy: true })!
		expect(inherited(ref(2))).toBe(true)
		expect(inherited(ref(3))).toBe(false)
	})

	it('reads no lock of WP Media Folder, and matches the private pattern for both adapters', () => {
		expect(matcher({ adapter: 'wp-media-folder' })).toBeUndefined()
		const wpmf = matcher({ adapter: 'wp-media-folder', privatePattern: '_PRIVATE' })!
		expect(wpmf(ref(1))).toBe(false)
		expect(wpmf(ref(4))).toBe(true)
		expect(wpmf(ref(5))).toBe(false)
		const zu = matcher({
			adapter: 'zu-media',
			privatePattern: '_private',
			inheritPrivacy: true,
		})!
		expect(zu(ref(4))).toBe(true)
		expect(zu(ref(5))).toBe(true)
	})

	it('matches only terms of the folder taxonomy', () => {
		const zu = matcher({ adapter: 'zu-media', privatePattern: '_private' })!
		expect(zu({ ...ref(4), taxonomy: 'post_tag' })).toBe(false)
		expect(privateFolderMatcher({}, FOLDERS)).toBeUndefined()
	})
})

describe('everyFolderPhotoIds', () => {
	const photo = (wordpressId: number, ...terms: LegacyPhoto['terms']) =>
		({ legacyId: String(wordpressId), wordpressId, terms }) as LegacyPhoto
	const photos = [
		photo(30, ref(3)),
		photo(10, ref(3), { ...ref(3), taxonomy: 'post_tag' }),
		photo(11, ref(3), ref(1)),
		photo(12, ref(1)),
		photo(13),
		photo(14, { ...ref(3), taxonomy: 'post_tag' }),
	]
	const pool = (media?: MediaConfig, duplicateOf = new Map<string, string>()) =>
		everyFolderPhotoIds(
			media ? { media: { taxonomy: 'folders', ...media } } : {},
			{ photos, taxonomies: FOLDERS },
			duplicateOf,
		)

	it('takes the photos of the folders by ID, without any a private folder holds', () => {
		expect(pool({ adapter: 'zu-media' })).toEqual([10, 30])
		// without a private folder every photo of a folder is there
		expect(pool({ adapter: 'wp-media-folder' })).toEqual([10, 11, 12, 30])
	})

	it('leaves out a repeated upload only when a private folder holds its main photo', () => {
		const repeats = new Map([
			['10', '12'],
			['30', '13'],
		])
		expect(pool({ adapter: 'zu-media' }, repeats)).toEqual([30])
	})

	it('is empty without a media library', () => expect(pool()).toEqual([]))
})
