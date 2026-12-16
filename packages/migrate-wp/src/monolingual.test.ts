import { describe, expect, it } from 'vitest'

import { monolingualAdapter } from './monolingual.ts'

describe('monolingualAdapter', () => {
	it('takes every field as the text of the only locale', () => {
		const adapter = monolingualAdapter({ locales: ['en'], referenceLocale: 'en' })
		expect(adapter.parseField(' Text ')).toEqual({ value: { en: 'Text' }, missing: [] })
		expect(adapter.parse('Тихие холмы')).toEqual({
			value: { en: 'Тихие холмы' },
			missing: [],
		})
		expect(adapter.isAmbiguous('Тихие холмы')).toBe(false)
	})

	it('fails on qTranslate markup, which needs the qtranslate adapter', () => {
		const adapter = monolingualAdapter({ locales: ['ru'], referenceLocale: 'ru' })
		expect(() => adapter.parseField('[:ru]А[:en]B[:]')).toThrow(
			/qTranslate markup in a monolingual source: set language\.adapter to qtranslate/,
		)
	})

	it('needs a site of one locale', () => {
		expect(() => monolingualAdapter({ locales: ['en', 'ru'], referenceLocale: 'en' })).toThrow(
			'needs a site of one locale',
		)
	})
})
