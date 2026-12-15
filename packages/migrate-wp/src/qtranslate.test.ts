import { describe, expect, it } from 'vitest'

import { parseQTranslate, parseQTranslateBlocks, parseQTranslateField } from './qtranslate.ts'

describe('parseQTranslate', () => {
	it('parses [:ru]…[:en]…[:]', () => {
		const r = parseQTranslate('[:ru]Огни гавани[:en]Harbor lights[:]')
		expect(r.value).toEqual({ ru: 'Огни гавани', en: 'Harbor lights' })
		expect(r.enMissing).toBe(false)
	})

	it('a string without markers is the same in both languages', () => {
		expect(parseQTranslate('Тихие холмы')).toEqual({
			value: { ru: 'Тихие холмы', en: 'Тихие холмы' },
			enMissing: false,
		})
		expect(parseQTranslate('Quiet Hills')).toEqual({
			value: { ru: 'Quiet Hills', en: 'Quiet Hills' },
			enMissing: false,
		})
	})

	it('the "-" sentinel yields two empty strings', () => {
		expect(parseQTranslate('-')).toEqual({ value: { ru: '', en: '' }, enMissing: false })
	})

	it('keeps paragraphs of a multi-paragraph body', () => {
		const r = parseQTranslate('[:ru]para1\n\npara2[:en]en1\n\nen2[:]')
		expect(r.value.ru).toBe('para1\n\npara2')
		expect(r.value.en).toBe('en1\n\nen2')
	})

	it('accepts en before ru', () => {
		const r = parseQTranslate('[:en]Hello[:ru]Привет[:]')
		expect(r.value).toEqual({ ru: 'Привет', en: 'Hello' })
		expect(r.enMissing).toBe(false)
	})

	it('tolerates whitespace around markers', () => {
		const r = parseQTranslate('  [:ru] Привет [:en] Hi [:] ')
		expect(r.value).toEqual({ ru: 'Привет', en: 'Hi' })
	})

	it('[:ru]text[:] without en gives en=ru and enMissing=true', () => {
		expect(parseQTranslate('[:ru]текст[:]')).toEqual({
			value: { ru: 'текст', en: 'текст' },
			enMissing: true,
		})
	})

	it('neutral text outside blocks lands in both locales by position', () => {
		const r = parseQTranslate('Photo [:ru]Фото[:en]Foto[:] 2024')
		expect(r.value).toEqual({ ru: 'Photo Фото 2024', en: 'Photo Foto 2024' })
		expect(r.enMissing).toBe(false)
	})

	it('neutral text between blocks is shared by both languages', () => {
		const r = parseQTranslate('[:ru]А[:] и [:en]B[:]')
		expect(r.value).toEqual({ ru: 'А и', en: 'и B' })
	})

	it('neutral text is copied along with ru when en is missing', () => {
		expect(parseQTranslate('Photo [:ru]Фото[:]')).toEqual({
			value: { ru: 'Photo Фото', en: 'Photo Фото' },
			enMissing: true,
		})
	})

	it('accepts HTML comment and brace markers', () => {
		expect(parseQTranslate('<!--:en-->Hello<!--:ru-->Привет<!--:-->').value).toEqual({
			ru: 'Привет',
			en: 'Hello',
		})
		expect(parseQTranslate('{:ru}Фото{:en}Photo{:}').value).toEqual({
			ru: 'Фото',
			en: 'Photo',
		})
	})

	it('parses raw Gutenberg values split by [,]', () => {
		expect(parseQTranslateBlocks('[:en]A[:ru]А[:][,]{:ru}Б{:en}B{:}')).toEqual([
			{ value: { ru: 'А', en: 'A' }, enMissing: false },
			{ value: { ru: 'Б', en: 'B' }, enMissing: false },
		])
		expect(parseQTranslateField('[:en]A[:ru]А[:][,]{:ru}Б{:en}B{:}')).toEqual({
			blocks: [
				{ value: { ru: 'А', en: 'A' }, enMissing: false },
				{ value: { ru: 'Б', en: 'B' }, enMissing: false },
			],
			enMissing: false,
			value: { ru: 'А[,]Б', en: 'A[,]B' },
		})
	})
})

describe('parseQTranslate other languages and empty blocks', () => {
	it('drops a third-language block from both languages and names its language', () => {
		expect(parseQTranslate('[:ru]А[:en]B[:de]C[:]')).toEqual({
			value: { ru: 'А', en: 'B' },
			enMissing: false,
			otherLanguages: ['de'],
		})
	})

	it('a field with only a third-language block is empty in both languages', () => {
		expect(parseQTranslate('[:de]C[:]')).toEqual({
			value: { ru: '', en: '' },
			enMissing: false,
			otherLanguages: ['de'],
		})
	})

	it('an empty English block is a missing translation', () => {
		expect(parseQTranslate('[:ru]Текст[:en][:]')).toEqual({
			value: { ru: 'Текст', en: 'Текст' },
			enMissing: true,
		})
	})

	it('an English block of empty markup is a missing translation', () => {
		expect(parseQTranslate('[:ru]Текст[:en]<p>&nbsp;</p>[:]')).toEqual({
			value: { ru: 'Текст', en: 'Текст' },
			enMissing: true,
		})
	})

	it('an empty Russian block is filled from English like an English-only field', () => {
		expect(parseQTranslate('[:ru][:en]Text[:]')).toEqual({
			value: { ru: 'Text', en: 'Text' },
			enMissing: false,
		})
	})

	it('an empty English block takes the neutral text along with Russian', () => {
		expect(parseQTranslate('Фото [:ru]Причал[:en][:]')).toEqual({
			value: { ru: 'Фото Причал', en: 'Фото Причал' },
			enMissing: true,
		})
	})

	it('joins the other languages of every block of a field', () => {
		expect(
			parseQTranslateField('[:ru]А[:en]A[:de]D[:][,][:ru]Б[:en]B[:fr]F[:de]E[:]'),
		).toMatchObject({
			value: { ru: 'А[,]Б', en: 'A[,]B' },
			enMissing: false,
			otherLanguages: ['de', 'fr'],
		})
		expect(parseQTranslateField('[:ru]А[:en]A[:][,][:ru]Б[:en]B[:]')).not.toHaveProperty(
			'otherLanguages',
		)
	})
})
