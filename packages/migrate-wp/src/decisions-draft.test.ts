import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { loadSyntheticInputs, type SyntheticInputs } from './__fixtures__/migration/site.ts'
import { removeDir } from './__fixtures__/wordpress/dump.ts'
import { parseContentDecisions } from './decisions.ts'
import { draftDecisions } from './decisions-draft.ts'
import type { LegacyPhoto } from './wordpress/normalize.ts'

let synthetic: SyntheticInputs

beforeAll(async () => {
	synthetic = await loadSyntheticInputs()
})

afterAll(() => removeDir(synthetic.workspace))

type Changes = {
	photos?: Record<number, Partial<LegacyPhoto>>
	// the texts of the article `wp:article:1020`
	texts?: Record<string, string>
	watermark?: string
}

const image = (id: number) => `<img class="wp-image-${id}" />`
const frame = { file: '2021/02/pier.jpg', width: 1600, height: 1067 }

function draft({ photos = {}, texts, watermark }: Changes) {
	const { corpus, site, source } = synthetic
	const contract = draftDecisions({
		corpus: {
			...corpus,
			photos: corpus.photos.map((photo) => ({ ...photo, ...photos[photo.wordpressId] })),
			articles: corpus.articles.map((article) =>
				texts && article.legacyId === 'wp:article:1020'
					? { ...article, content: { ...article.content, value: texts } }
					: article,
			),
		},
		site,
		rules: { ...source, anchors: { ...source.anchors, ...(watermark ? { watermark } : {}) } },
	})
	// what the command writes is what the check reads
	parseContentDecisions(contract, site.locales)
	return {
		attachment: (id: number) =>
			contract.attachments.find((entry) => entry.legacyId === `wp:attachment:${id}`),
		restores: contract.documentMedia.find((entry) => entry.legacyId === 'wp:article:1020')
			?.restores,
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
