import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { siteRoot } from '../config/site-root.ts'
import { CORE_ROOT } from '../core-root.ts'
import { THEME_FILE } from '../theme/tokens.ts'
import {
	checkThemeContrast,
	CONTRAST_PAIRS,
	describePair,
	formatRatio,
	THEMES,
} from './contrast.ts'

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
			const always = new Set(CONTRAST_PAIRS.map(describePair))
			expect(results.filter((pair) => always.has(describePair(pair)))).toHaveLength(
				CONTRAST_PAIRS.length * THEMES.length,
			)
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

	const optional = (declarations: string) =>
		checkThemeContrast(theme(`${PASSING}\n${declarations}`), 'theme.css')

	it('measures only the three pairs while the theme sets no optional token', () => {
		expect(optional('').results.map(describePair)).toEqual(
			THEMES.flatMap(() => CONTRAST_PAIRS.map(describePair)),
		)
	})

	it.each([
		['--color-footer-link', '--color-footer-link on --color-surface'],
		['--color-footer-link-hover', '--color-footer-link-hover on --color-surface'],
		['--color-accent-on-surface', '--color-accent-on-surface on --color-surface'],
	])('measures %s on its band once the theme sets it', (token, pair) => {
		const only = (color: string) => optional(`--color-link-hover: #ffffff; ${token}: ${color};`)
		expect(only('#ffffff').results.map(describePair)).toContain(pair)
		expect(only('#363636').problems).toEqual([
			`theme.css: dark ${pair}: 1.00:1, below 4.5:1`,
			`theme.css: light ${pair}: 1.00:1, below 4.5:1`,
		])
	})

	it.each([
		[
			'--color-footer-link: #ffffff; --color-link-hover: #363636;',
			'--color-link-hover on --color-surface',
		],
		[
			'--color-footer-link-hover: #ffffff; --color-link: #363636;',
			'--color-link on --color-surface',
		],
	])(
		'measures the other state of the footer links with its fallback: %s',
		(declarations, pair) => {
			expect(optional(declarations).problems).toContain(
				`theme.css: dark ${pair}: 1.00:1, below 4.5:1`,
			)
		},
	)

	it('measures the button under the pointer on its darkened fill', () => {
		const pair = '--cf-button-text on --cf-button-bg with 10% --color-shade'
		expect(
			optional('--color-shade: #000000; --cf-button-bg: #777777; --cf-button-text: #000000;')
				.problems,
		).toEqual([
			`theme.css: dark ${pair}: 3.94:1, below 4.5:1`,
			`theme.css: light ${pair}: 3.94:1, below 4.5:1`,
		])
	})

	it('measures the hero heading on the surface darkened as the band is', () => {
		const heading = (text: string) =>
			optional(`--color-shade: #000000; --color-hero-heading: ${text};`)
		const pair = '--color-hero-heading on --color-surface with 30% --color-shade'
		expect(heading('#ffffff').problems).toEqual([])
		// 70% of #363636 is #262626
		expect(heading('#262626').problems).toEqual([
			`theme.css: dark ${pair}: 1.00:1, below 4.5:1`,
			`theme.css: light ${pair}: 1.00:1, below 4.5:1`,
		])
		expect(optional('--color-hero-heading: #ffffff;').problems[0]).toBe(
			`theme.css: dark ${pair}: --color-shade is not declared`,
		)
		expect(
			optional('--color-shade: rgba(0, 0, 0, 0.5); --color-hero-heading: #ffffff;')
				.problems[0],
		).toBe(`theme.css: dark ${pair}: --color-shade is translucent; a shade must be opaque`)
	})

	it.each([
		[
			'--cf-button-bg: #fb8f3d; --cf-button-text: #222222;',
			'--cf-button-text on --cf-button-bg',
		],
		['--cf-button-bg: #222222; --color-paper: #ffffff;', '--color-paper on --cf-button-bg'],
		[
			'--cf-button-text: #ffffff; --color-alt-fixed: #222222;',
			'--cf-button-text on --color-alt-fixed',
		],
	])('measures the form button of %s as the form draws it', (declarations, pair) => {
		const { results, problems } = optional(`--color-shade: #000000; ${declarations}`)
		expect(problems).toEqual([])
		expect(results.map(describePair)).toContain(pair)
	})

	it('measures the chips of each taxonomy dimension on the page in both themes', () => {
		const { results, problems } = checkThemeContrast(
			theme(
				`${PASSING}\n--color-dimension-events: #ffffff; --color-dimension-people: #000000;`,
				'--color-dimension-events: #000000; --color-background: #ffffff; --color-foreground: #000000; --color-link: #000000;',
			),
			'theme.css',
		)
		expect(results.map(describePair)).toContain(
			'--color-dimension-events on --color-background',
		)
		expect(problems).toEqual([
			expect.stringContaining('dark --color-dimension-people on --color-background'),
		])
		const light = checkThemeContrast(
			theme(
				`${PASSING}\n--color-dimension-events: #ffffff;`,
				'--color-background: #ffffff; --color-foreground: #000000; --color-link: #000000;',
			),
			'theme.css',
		)
		expect(light.problems).toEqual([
			expect.stringContaining('light --color-dimension-events on --color-background'),
		])
	})

	describe('the menu button', () => {
		const BACKED = '--color-menu-button on --color-menu-button-bg at 70% opacity over'
		const MENU_PAGE = `${PASSING}
			--color-background: #d5ecf5;
			--color-surface: #21658f;
			--color-foreground: #000000;
			--color-link: #000000;
			--color-footer-text: #ffffff;`
		const button = (declarations: string, light = '') =>
			checkThemeContrast(theme(`${MENU_PAGE}\n${declarations}`, light), 'theme.css')

		it('is measured on its backing as it is faded over the page and the bands, to 3:1', () => {
			const { results, problems } = button(
				'--color-menu-button: #ffffff; --color-menu-button-bg: #21658f;',
			)
			expect(problems).toEqual([])
			// at full opacity the pair reads 6.32:1
			expect(
				results
					.filter(({ text, theme }) => text === '--color-menu-button' && theme === 'dark')
					.map((pair) => [describePair(pair), formatRatio(pair.ratio)]),
			).toEqual([
				[`${BACKED} --color-background`, '3.35:1'],
				[`${BACKED} --color-surface`, '4.00:1'],
			])
		})

		it('fails below 3:1, though the pair reads at full opacity', () => {
			expect(
				button('--color-menu-button: #ffffff; --color-menu-button-bg: #4a86ab;').problems,
			).toEqual(
				THEMES.flatMap((name) => [
					`theme.css: ${name} ${BACKED} --color-background: 2.49:1, below 3:1`,
					`theme.css: ${name} ${BACKED} --color-surface: 2.88:1, below 3:1`,
				]),
			)
		})

		it('counts the alpha of translucent lines on the backing', () => {
			const { problems } = button(
				'--color-background: #ffffff; --color-menu-button: rgba(255, 255, 255, 0.5); --color-menu-button-bg: #21658f;',
			)
			expect(problems).toContain(
				`theme.css: dark ${BACKED} --color-background: 1.92:1, below 3:1`,
			)
		})

		it('is not measured without a backing', () => {
			expect(button('--color-menu-button: #d5ecf5;').results).toHaveLength(
				CONTRAST_PAIRS.length * THEMES.length,
			)
		})

		it('takes the lines the core draws in each theme when the theme gives only the backing', () => {
			const { results } = button(
				'--color-on-image: #ffffff; --color-logo: #ffffff; --color-menu-button-bg: #21658f;',
			)
			const lines = (name: string) => [
				...new Set(
					results
						.filter(
							({ theme, background }) =>
								theme === name && background === '--color-menu-button-bg',
						)
						.map(({ text }) => text),
				),
			]
			expect(lines('dark')).toEqual(['--color-on-image'])
			expect(lines('light')).toEqual(['--color-logo'])
		})

		it('needs opaque colors behind its lines', () => {
			expect(
				button(
					'--color-menu-button: #ffffff; --color-menu-button-bg: rgba(33, 101, 143, 0.5);',
				).problems[0],
			).toBe(
				`theme.css: dark ${BACKED} --color-background: --color-menu-button-bg is translucent; a background must be opaque`,
			)
		})
	})

	it('measures a token only the light theme sets in that theme alone', () => {
		const css = theme(PASSING, '--color-footer-link: #ffffff; --color-link-hover: #ffffff;')
		expect(
			checkThemeContrast(css, 'theme.css')
				.results.filter(({ text }) => text === '--color-footer-link')
				.map((result) => result.theme),
		).toEqual(['light'])
	})

	it('fails a translucent background', () => {
		const css = theme(PASSING.replace('#434750', 'rgba(67, 71, 80, 0.5)'))
		expect(checkThemeContrast(css, 'theme.css').problems[0]).toBe(
			'theme.css: dark --color-foreground on --color-background: --color-background is translucent; a background must be opaque',
		)
	})
})
