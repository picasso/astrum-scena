import { describe, expect, it } from 'vitest'

import {
	countLetters,
	hasReferenceScript,
	isUntranslated,
	referenceFirst,
	untranslatedLetters,
} from './language.ts'

const untranslatedInEnglish = (value: string): boolean => isUntranslated(value, '', 'ru', 'en')

describe('untranslated text by the script of the reference language', () => {
	it.each(['Мордор', 'ё', 'Ё', 'съел', 'About Я me'])(
		'detects Russian letters in %s',
		(value) => {
			expect(untranslatedInEnglish(value)).toBe(true)
		},
	)

	it.each(['About me', '', '2019-07', 'Ελλάδα', '汉字'])(
		'reports no Russian letters in %s',
		(value) => {
			expect(untranslatedInEnglish(value)).toBe(false)
		},
	)

	it('deliberately ignores Cyrillic outside the modern Russian alphabet', () => {
		// old Church Slavonic yat, Ukrainian i and Extended-C are outside the contract
		expect(untranslatedInEnglish('ѣ')).toBe(false)
		expect(untranslatedInEnglish('і')).toBe(false)
		expect(untranslatedInEnglish('ᲀ')).toBe(false)
	})

	it('counts every Russian letter without regex state leaking between calls', () => {
		const letters = untranslatedLetters('ru', 'en')!
		expect(countLetters('Ёж ate 2 apples', letters)).toBe(2)
		expect(countLetters('Ёж ate 2 apples', letters)).toBe(2)
		expect(countLetters('nothing here', letters)).toBe(0)
	})

	it('checks a language without a script entry only against the reference text', () => {
		expect(untranslatedLetters('en', 'de')).toBeUndefined()
		expect(isUntranslated('Harbor', 'Harbor', 'en', 'de')).toBe(true)
		expect(isUntranslated('Hafen', 'Harbor', 'en', 'de')).toBe(false)
		// a Russian translation of English text may hold Latin names
		expect(isUntranslated('Порт Harbor', 'Harbor', 'en', 'ru')).toBe(false)
	})

	it('does not check a translation written in the same script', () => {
		expect(untranslatedLetters('ru', 'uk')).toBeUndefined()
		expect(isUntranslated('Гавань', 'Гавань', 'ru', 'uk')).toBe(true)
		expect(isUntranslated('Гавань', 'Порт', 'ru', 'uk')).toBe(false)
	})

	it('finds the script of the reference language in neutral text', () => {
		expect(hasReferenceScript('Холм', 'ru')).toBe(true)
		expect(hasReferenceScript('Hill', 'ru')).toBe(false)
		expect(hasReferenceScript('Hill', 'en')).toBe(false)
	})

	it('lists the reference locale first', () => {
		expect(referenceFirst({ locales: ['en', 'de', 'ru'], referenceLocale: 'ru' })).toEqual([
			'ru',
			'en',
			'de',
		])
	})
})
