import { describe, expect, it } from 'vitest'

import {
	demoConfig,
	languageSwitchPlace,
	parseSizes,
	perLocale,
	siteData,
	textFor,
} from './helpers.ts'

const { locales, referenceLocale } = demoConfig.content
const other = locales.find((locale) => locale !== referenceLocale)

describe('siteData', () => {
	it('labels every menu item and the title in every active locale of the demo', () => {
		const data = siteData(demoConfig)
		expect(data.navRoutes.map((route) => route.segment)).toEqual(
			demoConfig.menu.items.map((item) => item.segment),
		)
		for (const texts of [data.siteTitle, ...data.navRoutes.map((route) => route.labels)])
			expect(Object.keys(texts)).toEqual([...locales])
	})

	it('gives no text for a locale the config does not hold', () => {
		expect(other, 'the demo has a second locale to drop').toBeDefined()
		const oneLocale = siteData({
			...demoConfig,
			content: { ...demoConfig.content, locales: [referenceLocale] },
		})
		expect(oneLocale.locales).toEqual([referenceLocale])
		for (const texts of [oneLocale.siteTitle, ...oneLocale.navRoutes.map((r) => r.labels)]) {
			expect(Object.keys(texts)).toEqual([referenceLocale])
			expect(() => textFor(texts, other!)).toThrow(`no "${other}" text`)
			expect(textFor(texts, referenceLocale)).not.toBe('')
		}
	})
})

describe('perLocale', () => {
	it('maps only the given locales', () => {
		expect(perLocale([referenceLocale], (lang) => `/${lang}/`)).toEqual({
			[referenceLocale]: `/${referenceLocale}/`,
		})
	})
})

describe('languageSwitchPlace', () => {
	type Mode = typeof demoConfig.menu.lang
	const withModes = (menu: Mode, footer: Mode) => ({
		menu: { ...demoConfig.menu, lang: menu },
		footer: { ...demoConfig.footer, lang: footer },
	})

	it('uses the overlay below lg whatever the header and footer settings', () => {
		for (const [menu, footer] of [
			['full', 'full'],
			['off', 'off'],
		] as const)
			expect(languageSwitchPlace(withModes(menu, footer), true)).toBe('overlay')
	})

	it('uses the header at lg and up unless menu.lang is off', () => {
		expect(languageSwitchPlace(withModes('full', 'off'), false)).toBe('header')
		expect(languageSwitchPlace(withModes('code', 'code'), false)).toBe('header')
	})

	it('falls back to the footer when menu.lang is off', () => {
		expect(languageSwitchPlace(withModes('off', 'code'), false)).toBe('footer')
		expect(languageSwitchPlace(withModes('off', 'full'), false)).toBe('footer')
	})

	it('finds no switcher at lg and up when both are off', () => {
		expect(languageSwitchPlace(withModes('off', 'off'), false)).toBeUndefined()
	})
})

describe('parseSizes', () => {
	it('splits the entries at top-level commas and keeps a calc whole', () => {
		expect(
			parseSizes('(max-width: 991px) calc((100vw - 64px) / 3), (min-width: 2px) 50vw, 310px'),
		).toEqual([
			{ media: '(max-width: 991px)', length: 'calc((100vw - 64px) / 3)' },
			{ media: '(min-width: 2px)', length: '50vw' },
			{ length: '310px' },
		])
	})

	it('reads a value without conditions as its length', () => {
		expect(parseSizes('100vw')).toEqual([{ length: '100vw' }])
	})
})
