import { describe, expect, it } from 'vitest'

import { parseQTranslate, parseQTranslateBlocks, parseQTranslateField } from './qtranslate.ts'

// the first migrated site's languages: Russian is the reference locale
const SITE = { locales: ['en', 'ru'], referenceLocale: 'ru' } as const

describe('parseQTranslate', () => {
	it('parses [:ru]…[:en]…[:]', () => {
		const r = parseQTranslate('[:ru]Огни гавани[:en]Harbor lights[:]', SITE)
		expect(r.value).toEqual({ ru: 'Огни гавани', en: 'Harbor lights' })
		expect(r.missing).toEqual([])
	})

	it('a string without markers is the same in both languages', () => {
		expect(parseQTranslate('Тихие холмы', SITE)).toEqual({
			value: { ru: 'Тихие холмы', en: 'Тихие холмы' },
			missing: [],
		})
		expect(parseQTranslate('Quiet Hills', SITE)).toEqual({
			value: { ru: 'Quiet Hills', en: 'Quiet Hills' },
			missing: [],
		})
	})

	it('the "-" sentinel yields two empty strings', () => {
		expect(parseQTranslate('-', SITE)).toEqual({ value: { ru: '', en: '' }, missing: [] })
	})

	it('keeps paragraphs of a multi-paragraph body', () => {
		const r = parseQTranslate('[:ru]para1\n\npara2[:en]en1\n\nen2[:]', SITE)
		expect(r.value.ru).toBe('para1\n\npara2')
		expect(r.value.en).toBe('en1\n\nen2')
	})

	it('accepts en before ru', () => {
		const r = parseQTranslate('[:en]Hello[:ru]Привет[:]', SITE)
		expect(r.value).toEqual({ ru: 'Привет', en: 'Hello' })
		expect(r.missing).toEqual([])
	})

	it('tolerates whitespace around markers', () => {
		const r = parseQTranslate('  [:ru] Привет [:en] Hi [:] ', SITE)
		expect(r.value).toEqual({ ru: 'Привет', en: 'Hi' })
	})

	it('[:ru]text[:] without en gives en=ru and enMissing=true', () => {
		expect(parseQTranslate('[:ru]текст[:]', SITE)).toEqual({
			value: { ru: 'текст', en: 'текст' },
			missing: ['en'],
		})
	})

	it('neutral text outside blocks lands in both locales by position', () => {
		const r = parseQTranslate('Photo [:ru]Фото[:en]Foto[:] 2024', SITE)
		expect(r.value).toEqual({ ru: 'Photo Фото 2024', en: 'Photo Foto 2024' })
		expect(r.missing).toEqual([])
	})

	it('neutral text between blocks is shared by both languages', () => {
		const r = parseQTranslate('[:ru]А[:] и [:en]B[:]', SITE)
		expect(r.value).toEqual({ ru: 'А и', en: 'и B' })
	})

	it('neutral text is copied along with ru when en is missing', () => {
		expect(parseQTranslate('Photo [:ru]Фото[:]', SITE)).toEqual({
			value: { ru: 'Photo Фото', en: 'Photo Фото' },
			missing: ['en'],
		})
	})

	it('accepts HTML comment and brace markers', () => {
		expect(parseQTranslate('<!--:en-->Hello<!--:ru-->Привет<!--:-->', SITE).value).toEqual({
			ru: 'Привет',
			en: 'Hello',
		})
		expect(parseQTranslate('{:ru}Фото{:en}Photo{:}', SITE).value).toEqual({
			ru: 'Фото',
			en: 'Photo',
		})
	})

	it('parses raw Gutenberg values split by [,]', () => {
		expect(parseQTranslateBlocks('[:en]A[:ru]А[:][,]{:ru}Б{:en}B{:}', SITE)).toEqual([
			{ value: { ru: 'А', en: 'A' }, missing: [] },
			{ value: { ru: 'Б', en: 'B' }, missing: [] },
		])
		expect(parseQTranslateField('[:en]A[:ru]А[:][,]{:ru}Б{:en}B{:}', SITE)).toEqual({
			blocks: [
				{ value: { ru: 'А', en: 'A' }, missing: [] },
				{ value: { ru: 'Б', en: 'B' }, missing: [] },
			],
			missing: [],
			value: { ru: 'А[,]Б', en: 'A[,]B' },
		})
	})
})

describe('parseQTranslate other languages and empty blocks', () => {
	it('drops a third-language block from both languages and names its language', () => {
		expect(parseQTranslate('[:ru]А[:en]B[:de]C[:]', SITE)).toEqual({
			value: { ru: 'А', en: 'B' },
			missing: [],
			otherLanguages: ['de'],
		})
	})

	it('a field with only a third-language block is empty in both languages', () => {
		expect(parseQTranslate('[:de]C[:]', SITE)).toEqual({
			value: { ru: '', en: '' },
			missing: [],
			otherLanguages: ['de'],
		})
	})

	it('an empty English block is a missing translation', () => {
		expect(parseQTranslate('[:ru]Текст[:en][:]', SITE)).toEqual({
			value: { ru: 'Текст', en: 'Текст' },
			missing: ['en'],
		})
	})

	it('an English block of empty markup is a missing translation', () => {
		expect(parseQTranslate('[:ru]Текст[:en]<p>&nbsp;</p>[:]', SITE)).toEqual({
			value: { ru: 'Текст', en: 'Текст' },
			missing: ['en'],
		})
	})

	it('an empty Russian block is filled from English like an English-only field', () => {
		expect(parseQTranslate('[:ru][:en]Text[:]', SITE)).toEqual({
			value: { ru: 'Text', en: 'Text' },
			missing: [],
		})
	})

	it('an empty English block takes the neutral text along with Russian', () => {
		expect(parseQTranslate('Фото [:ru]Причал[:en][:]', SITE)).toEqual({
			value: { ru: 'Фото Причал', en: 'Фото Причал' },
			missing: ['en'],
		})
	})

	it('joins the other languages of every block of a field', () => {
		expect(
			parseQTranslateField('[:ru]А[:en]A[:de]D[:][,][:ru]Б[:en]B[:fr]F[:de]E[:]', SITE),
		).toMatchObject({
			value: { ru: 'А[,]Б', en: 'A[,]B' },
			missing: [],
			otherLanguages: ['de', 'fr'],
		})
		expect(parseQTranslateField('[:ru]А[:en]A[:][,][:ru]Б[:en]B[:]', SITE)).not.toHaveProperty(
			'otherLanguages',
		)
	})
})

describe('parseQTranslate by the locales of the site', () => {
	it('fills an empty block of any translated locale from the reference one', () => {
		const english = { locales: ['en', 'ru'], referenceLocale: 'en' } as const
		expect(parseQTranslate('[:ru][:en]Text[:]', english)).toEqual({
			value: { en: 'Text', ru: 'Text' },
			missing: ['ru'],
		})
		expect(parseQTranslate('[:ru]Текст[:en]Text[:]', english).missing).toEqual([])
	})

	it('keeps a third locale of the site and names only its missing translations', () => {
		const three = { locales: ['ru', 'en', 'de'], referenceLocale: 'ru' } as const
		expect(parseQTranslate('[:ru]А[:de]D[:]', three)).toEqual({
			value: { ru: 'А', en: 'А', de: 'D' },
			missing: ['en'],
		})
		expect(parseQTranslateField('[:ru]А[:en]A[:de]D[:][,][:ru]Б[:]', three)).toMatchObject({
			value: { ru: 'А[,]Б', en: 'A[,]Б', de: 'D[,]Б' },
			missing: ['en', 'de'],
		})
	})

	it('lists the reference locale first', () => {
		expect(Object.keys(parseQTranslate('[:en]B[:ru]А[:]', SITE).value)).toEqual(['ru', 'en'])
	})
})
