import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { loadSyntheticInputs, type SyntheticInputs } from './__fixtures__/migration/site.ts'
import { removeDir } from './__fixtures__/wordpress/dump.ts'
import { parseContentDecisions } from './decisions.ts'
import { draftDecisions } from './decisions-draft.ts'
import type { GalleryRef, LegacyPhoto } from './wordpress/normalize.ts'

let synthetic: SyntheticInputs

beforeAll(async () => {
	synthetic = await loadSyntheticInputs()
})

afterAll(() => removeDir(synthetic.workspace))

type Changes = {
	photos?: Record<number, Partial<LegacyPhoto>>
	// the texts of the article `wp:article:1020`
	texts?: Record<string, string>
	galleries?: GalleryRef[]
	watermark?: string
}

const image = (id: number) => `<img class="wp-image-${id}" />`
const frame = { file: '2021/02/pier.jpg', width: 1600, height: 1067 }

function draft({ photos = {}, texts, galleries, watermark }: Changes) {
	const { corpus, site, source } = synthetic
	const contract = draftDecisions({
		corpus: {
			...corpus,
			photos: corpus.photos.map((photo) => ({ ...photo, ...photos[photo.wordpressId] })),
			articles: corpus.articles.map((article) =>
				texts && article.legacyId === 'wp:article:1020'
					? {
							...article,
							content: { ...article.content, value: texts },
							...(galleries ? { galleries } : {}),
						}
					: article,
			),
		},
		site,
		rules: { ...source, anchors: { ...source.anchors, ...(watermark ? { watermark } : {}) } },
	})
	// what the command writes is what the check reads
	parseContentDecisions(contract, site.locales)
	const media = contract.documentMedia.find((entry) => entry.legacyId === 'wp:article:1020')
	return {
		attachment: (id: number) =>
			contract.attachments.find((entry) => entry.legacyId === `wp:attachment:${id}`),
		media,
		restores: media?.restores,
	}
}

describe('the photos of a drafted text', () => {
	it('puts no watermark back', () => {
		const texts = {
			ru: `${image(1105)}${image(1106)}\n\nПервый абзац.`,
			en: 'The first paragraph.',
		}
		const { restores, attachment } = draft({ texts, watermark: 'wp:attachment:1105' })
		expect(restores?.map((restore) => restore.legacyAttachmentId)).toEqual([1106])
		expect(attachment(1105)?.action).toBe('exclude')
	})

	it('asks for the place of a photo in a text that waits for its translation', () => {
		const text = `${image(1106)}\n\nПервый абзац.`
		const { restores } = draft({ texts: { ru: text, en: text } })
		expect(restores).toEqual([
			{
				legacyAttachmentId: 1106,
				placement: { ru: 'Первый абзац.' },
				reviewItems: [expect.stringContaining('set placement.en once it is translated')],
			},
		])
	})

	it('gives one place a locale to a photo the text shows by its duplicate too', () => {
		const { restores } = draft({
			photos: { 1101: frame, 1103: frame },
			texts: {
				ru: `${image(1101)}\n\nПервый абзац.\n\n${image(1103)}\n\nВторой абзац.`,
				en: `${image(1103)}\n\nThe first paragraph.`,
			},
		})
		expect(restores).toEqual([
			{ legacyAttachmentId: 1101, placement: { ru: 'Первый абзац.' } },
			{
				legacyAttachmentId: 1103,
				placement: { en: 'The first paragraph.' },
				reviewItems: [
					expect.stringMatching(/ru text .*"Первый абзац\."\D*"Второй абзац\."$/),
				],
			},
		])
	})

	it.each([
		[
			'its image column',
			`[x_col cname="image" single="right"]\n${image(1106)}\n[/x_col]`,
			'right',
		],
		['its alignment', '<img class="alignleft size-medium wp-image-1106" />', 'left'],
		[
			'its caption',
			`[caption id="a" align="alignright"]${image(1106)} Text[/caption]`,
			'right',
		],
		[
			'a closed column before it',
			`[x_col cname="image" single="right"]a[/x_col]${image(1106)}`,
			undefined,
		],
		['a column of text', `[x_col cname="text" single="right"]${image(1106)}`, undefined],
	])('reads the side of a photo from %s', (_, tag, side) => {
		const { restores } = draft({
			texts: { ru: `${tag}\n\nПервый абзац.`, en: 'The first paragraph.' },
		})
		expect(restores?.[0]?.position).toBe(side)
	})

	it('puts a random gallery before the text that follows it, and imports its photos', () => {
		const gallery = {
			attachmentIds: [1103],
			folderIds: [301],
			tag: null,
			dynamic: true as const,
			folderAttachmentIds: [1105, 1106],
		}
		const shortcode = '[gallery randset="true" albums="301" ids="1103"]'
		const texts = {
			ru: `Первый абзац.\n\n${shortcode}\n<h2>Второй раздел</h2>`,
			en: 'The first paragraph.',
		}
		const photos = { 1105: { width: 900, height: 1600 }, 1106: frame }
		const { media, attachment } = draft({ texts, galleries: [gallery], photos })
		expect(media).toMatchObject({
			galleryAttachmentIds: [1103],
			randomGalleries: [{ position: 0, randomCount: 1, placement: { ru: 'Второй раздел' } }],
		})
		expect(media?.reviewItems).toBeUndefined()
		expect(attachment(1106)?.action).toBe('import')

		// two galleries of the document and one in this text: which one it is, the text does not tell
		const unclear = draft({ texts, galleries: [gallery, gallery], photos }).media
		expect(unclear?.randomGalleries?.[1]).toEqual({
			position: 1,
			randomCount: 1,
			reviewItems: [expect.stringContaining('set placement.ru by hand')],
		})
	})

	it('asks a random gallery for no more photos than its pool holds without repeated uploads', () => {
		const gallery = {
			attachmentIds: [1101, 1103, 1106],
			folderIds: [],
			tag: null,
			dynamic: true as const,
		}
		const texts = { ru: '[gallery randset="true"]\n\nПервый абзац.', en: 'A paragraph.' }
		const other = { file: '2021/02/other.jpg', width: 1600, height: 1067 }
		const count = (repeated: Partial<LegacyPhoto>) =>
			draft({
				texts,
				galleries: [gallery],
				photos: { 1101: frame, 1103: repeated, 1106: { ...other, file: '2021/02/a.jpg' } },
			}).media?.randomGalleries?.[0]?.randomCount
		expect(count(other)).toBe(3)
		expect(count(frame)).toBe(2)
	})

	it('proposes a gallery of every folder alone, and imports no photo for it', () => {
		const gallery = { attachmentIds: [], folderIds: [], tag: null, dynamic: true as const }
		const texts = { ru: '[gallery randset="true"]\n\nПервый абзац.', en: 'A paragraph.' }
		const folder = synthetic.corpus.photos.find((photo) => photo.wordpressId === 1103)!.terms
		// albums show 1103 and 1106; nothing shows 1105, though its folder is open
		const { media, attachment } = draft({
			texts,
			galleries: [gallery],
			photos: {
				1103: frame,
				1105: { ...frame, terms: folder },
				1106: { ...frame, file: '2021/02/salt.jpg', terms: folder },
			},
		})
		expect(media).toMatchObject({
			disposition: 'defer',
			randomGalleries: [{ position: 0, randomCount: 2, placement: { ru: 'Первый абзац.' } }],
		})
		expect(media).not.toHaveProperty('galleryAttachmentIds')
		expect(media).not.toHaveProperty('inProseAttachmentIds')
		expect(attachment(1106)?.action).toBe('import')
		expect(attachment(1105)?.action).toBe('exclude')
	})

	it('counts no repeated upload whose main photo a private folder holds', () => {
		const gallery = { attachmentIds: [], folderIds: [], tag: null, dynamic: true as const }
		const texts = { ru: '[gallery randset="true"]\n\nПервый абзац.', en: 'A paragraph.' }
		const folder = synthetic.corpus.photos.find((photo) => photo.wordpressId === 1103)!.terms
		const locked = folder.map((term) => ({ ...term, id: 399, name: 'X_private' }))
		const { media, attachment } = draft({
			texts,
			galleries: [gallery],
			photos: {
				1101: { ...frame, terms: locked },
				1103: frame,
				1106: { ...frame, file: '2021/02/salt.jpg', terms: folder },
			},
		})
		expect(attachment(1103)?.duplicateOf).toBe('wp:attachment:1101')
		expect(media?.randomGalleries?.[0]?.randomCount).toBe(1)
	})

	it('drafts no random gallery only a language the site lacks shows', () => {
		const { media } = draft({
			texts: {
				ru: 'Первый абзац.',
				en: 'A paragraph.',
				de: '[gallery randset="true"]\n\nEin Absatz.',
			},
			galleries: [{ attachmentIds: [1106], folderIds: [], tag: null, dynamic: true }],
			photos: { 1106: frame },
		})
		expect(media?.randomGalleries).toBeUndefined()
		expect(media?.reviewItems).toEqual([expect.stringContaining('loses its galleries')])
	})
})

describe('the photos of a draft', () => {
	const text = (value: string) => ({
		value: { ru: value, en: '' },
		missing: [],
	})

	it('names the texts a repeated upload loses', () => {
		const parsed = (value: string) =>
			({ ...synthetic.corpus.photos[0]!.caption, ...text(value) }) as LegacyPhoto['caption']
		const question = (repeated: Partial<LegacyPhoto>) =>
			draft({
				photos: {
					1101: {
						...frame,
						caption: parsed('Причал'),
						alt: parsed(''),
						description: parsed(''),
					},
					1102: {
						...frame,
						caption: parsed('Причал'),
						alt: parsed(''),
						description: parsed(''),
						...repeated,
					},
				},
				texts: { ru: `${image(1101)}${image(1102)}\n\nПервый абзац.`, en: 'A paragraph.' },
			}).attachment(1102)
		expect(question({})).toMatchObject({ duplicateOf: 'wp:attachment:1101' })
		expect(question({})?.reviewItems?.[0]).not.toContain('not imported')
		expect(question({ caption: parsed('Маяк'), alt: parsed('Вода') })?.reviewItems).toEqual([
			expect.stringContaining(
				'Its caption, alt differ from those of wp:attachment:1101 and are not imported',
			),
		])
	})

	it('reads a Cyrillic look-alike inside a Latin word by its look, another word by its sound', () => {
		const id = (name: string) =>
			draft({ photos: { 1106: { file: `2021/02/${name}.jpg` } } }).attachment(1106)
		expect(id('сlouds')?.canonical?.id).toBe('clouds')
		expect(id('сlouds')?.reviewItems).toEqual([expect.stringContaining('non-ASCII name')])
		expect(id('РHОТО_сосна')?.canonical?.id).toBe('photo-sosna')
	})
})

it('asks before it imports an entry the old site showed only with a password', () => {
	const { corpus, site, source } = synthetic
	const locked = <T extends { legacyId: string }>(rows: T[], legacyId: string): T[] =>
		rows.map((row) => (row.legacyId === legacyId ? { ...row, protected: true } : row))
	const contract = draftDecisions({
		corpus: {
			...corpus,
			albums: locked(corpus.albums, 'wp:album:1012'),
			pages: locked(corpus.pages, 'wp:page:1003'),
		},
		site,
		rules: source,
	})
	expect(contract.pages.find((page) => page.legacyId === 'wp:page:1003')).toMatchObject({
		action: 'exclude',
		reviewItems: [expect.stringContaining('behind a password')],
	})
	expect(
		contract.albums.find((album) => album.legacyId === 'wp:album:1012')?.reviewItems,
	).toContainEqual(expect.stringContaining('only with a password'))
})
