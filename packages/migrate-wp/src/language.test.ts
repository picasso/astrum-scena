import { describe, expect, it } from 'vitest'

import { containsRussian, countRussianLetters } from './language.ts'

describe('content language contract', () => {
	it.each(['Мордор', 'ё', 'Ё', 'съел', 'About Я me'])(
		'detects Russian letters in %s',
		(value) => {
			expect(containsRussian(value)).toBe(true)
		},
	)

	it.each(['About me', '', '2019-07', 'Ελλάδα', '汉字'])(
		'reports no Russian letters in %s',
		(value) => {
			expect(containsRussian(value)).toBe(false)
		},
	)

	it('deliberately ignores Cyrillic outside the modern Russian alphabet', () => {
		// old Church Slavonic yat, Ukrainian i and Extended-C are outside the contract
		expect(containsRussian('ѣ')).toBe(false)
		expect(containsRussian('і')).toBe(false)
		expect(containsRussian('ᲀ')).toBe(false)
	})

	it('counts every Russian letter without regex state leaking between calls', () => {
		expect(countRussianLetters('Ёж ate 2 apples')).toBe(2)
		expect(countRussianLetters('Ёж ate 2 apples')).toBe(2)
		expect(countRussianLetters('nothing here')).toBe(0)
	})
})
