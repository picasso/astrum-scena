import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { siteRoot } from '../config/site-root.ts'
import { CORE_ROOT } from '../core-root.ts'
import { THEME_FILE } from '../theme/tokens.ts'
import { checkThemeContrast, CONTRAST_PAIRS, formatRatio, THEMES } from './contrast.ts'

const themes = {
	demo: readFileSync(path.join(siteRoot, THEME_FILE), 'utf8'),
	'init template': readFileSync(path.join(CORE_ROOT, 'templates/site', THEME_FILE), 'utf8'),
}

const theme = (dark: string, light = '') =>
	`@theme {\n${dark}\n}\n@layer theme {\n\t[data-theme='light'] {\n${light}\n\t}\n}\n`

const PASSING = `
	--color-background: #434750;
	--color-surface-fixed: #363636;
	--color-surface: var(--color-surface-fixed);
	--color-foreground: #b5b5bf;
	--color-link: rgba(255, 255, 255, 0.7);
	--color-footer-text: #b5b5bf;`

const ratios = (css: string) =>
	Object.fromEntries(
		checkThemeContrast(css, 'theme.css').results.map(({ theme, text, ratio }) => [
			`${theme} ${text}`,
			formatRatio(ratio),
		]),
	)

describe('theme contrast', () => {
	it.each(Object.entries(themes))(
		'passes every pair of the %s theme in both themes',
		(_, css) => {
			const { results, problems } = checkThemeContrast(css, THEME_FILE)
			expect(problems).toEqual([])
			expect(results).toHaveLength(CONTRAST_PAIRS.length * THEMES.length)
		},
	)

	it.each(Object.entries(themes))(
		'fails the %s theme with its former light palette',
		(_, css) => {
			const former = css
				.replace(/(\[data-theme='light'\][^}]*--color-foreground:) #767676/, '$1 #9d9d9d')
				.replace(/(\[data-theme='light'\][^}]*--color-link:) #9f5a26/, '$1 #e59254')
				.replace(/(\[data-theme='light'\][^}]*--color-footer-text:) #6b6b6b/, '$1 #9d9d9d')
			expect(checkThemeContrast(former, THEME_FILE).problems).toEqual([
				`${THEME_FILE}: light --color-foreground on --color-background: 2.71:1, below 4.5:1`,
				`${THEME_FILE}: light --color-link on --color-background: 2.45:1, below 4.5:1`,
				`${THEME_FILE}: light --color-footer-text on --color-surface: 2.31:1, below 4.5:1`,
			])
		},
	)

	it('blends a translucent text over its background and resolves var() in the same theme', () => {
		expect(ratios(theme(PASSING))).toMatchObject({
			'dark --color-foreground': '4.58:1',
			'dark --color-link': '5.56:1',
			'dark --color-footer-text': '5.94:1',
		})
		// the light surface comes from a token the light rule redefines
		const light = `
		--color-surface-fixed: #ededed;
		--color-background: #ffffff;
		--color-foreground: #767676;
		--color-link: #9f5a26;
		--color-footer-text: #6b6b6b;`
		expect(ratios(theme(PASSING, light))).toMatchObject({
			'light --color-footer-text': '4.55:1',
		})
	})

	it('reads the dark theme from @theme and :root, the light one over it', () => {
		const css = `@theme {\n${PASSING}\n}\n:root { --color-link: #000000; }\n[data-theme="light"] { --color-link: #ffffff; }`
		const { problems } = checkThemeContrast(css, 'theme.css')
		expect(problems).toEqual([
			'theme.css: dark --color-link on --color-background: 2.25:1, below 4.5:1',
		])
	})

	it.each([":root[data-theme='light']", 'html[data-theme="light"]'])(
		'reads %s as the light theme',
		(selector) => {
			const css = `@theme {\n${PASSING}\n}\n${selector} { --color-link: #e59254; --color-background: #ffffff; }`
			expect(checkThemeContrast(css, 'theme.css').problems).toEqual([
				'theme.css: light --color-foreground on --color-background: 2.03:1, below 4.5:1',
				'theme.css: light --color-link on --color-background: 2.45:1, below 4.5:1',
			])
		},
	)

	it('fails a ratio just below 4.5 that would round to it, shown rounded down', () => {
		const css = theme(
			PASSING,
			'--color-background: #ffffff; --color-foreground: #777777; --color-link: #000000; --color-footer-text: #000000; --color-surface: #ffffff;',
		)
		expect(checkThemeContrast(css, 'theme.css').problems).toEqual([
			'theme.css: light --color-foreground on --color-background: 4.47:1, below 4.5:1',
		])
	})

	it('resolves a var() whose value holds replacement patterns literally', () => {
		const css = theme(
			PASSING.replace(
				'--color-link: rgba(255, 255, 255, 0.7);',
				() => "--color-link: var(--x);\n\t--x: '$&';",
			),
		)
		expect(checkThemeContrast(css, 'theme.css').problems).toContain(
			`theme.css: dark --color-link on --color-background: --color-link: "'$&'" is not a hex or rgb() color`,
		)
	})

	it('fails a pair whose token is not declared or not a color, by its name', () => {
		const css = theme(
			PASSING.replace('--color-footer-text: #b5b5bf;', '').replace(
				'--color-link: rgba(255, 255, 255, 0.7);',
				'--color-link: color-mix(in srgb, white 70%, transparent);',
			),
		)
		const { problems } = checkThemeContrast(css, 'theme.css')
		expect(problems).toContain(
			'theme.css: dark --color-footer-text on --color-surface: --color-footer-text is not declared',
		)
		expect(problems).toContain(
			'theme.css: light --color-link on --color-background: --color-link: "color-mix(in srgb, white 70%, transparent)" is not a hex or rgb() color',
		)
		expect(
			checkThemeContrast(
				theme(PASSING.replace('#434750', 'var(--color-missing)')),
				'theme.css',
			).problems,
		).toContain(
			'theme.css: dark --color-foreground on --color-background: --color-missing is not declared',
		)
	})

	it('fails a translucent background', () => {
		const css = theme(PASSING.replace('#434750', 'rgba(67, 71, 80, 0.5)'))
		expect(checkThemeContrast(css, 'theme.css').problems[0]).toBe(
			'theme.css: dark --color-foreground on --color-background: --color-background is translucent; a background must be opaque',
		)
	})
})
