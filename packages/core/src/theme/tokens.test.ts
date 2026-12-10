import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it, vi } from 'vitest'

import { loadSiteSection } from '../config/loader.ts'
import { siteRoot } from '../config/site-root.ts'
import { GLOBAL_CSS } from '../integration-parts.ts'
import {
	declaredTokens,
	dimensionTokens,
	layoutTokens,
	parseTokenList,
	THEME_FILE,
	themeTokenProblems,
	type TokenList,
} from './tokens.ts'
import { CORE_TOKENS_FILE, themeTokensPlugin } from './tokens-plugin.ts'

const TOKENS: TokenList = {
	'--color-accent': 'required',
	'--color-alt': 'required',
	'--font-sans': 'optional',
	'--container-prose': 'required',
}
const LAYOUT = ['--container-prose']
const VALID = ':root { --color-accent: #fff; --color-alt: #000; }'

const demoTheme = readFileSync(path.join(siteRoot, THEME_FILE), 'utf8')
const coreTokens = parseTokenList(readFileSync(CORE_TOKENS_FILE, 'utf8'), CORE_TOKENS_FILE)
const demoDimensions = Object.keys(loadSiteSection(siteRoot, 'content').taxonomy.dimensions)

describe('themeTokenProblems', () => {
	it("passes the demo's theme against the exported list and its dimensions", () => {
		expect(
			themeTokenProblems(
				demoTheme,
				{ ...coreTokens, ...dimensionTokens(demoDimensions) },
				layoutTokens(),
			),
		).toEqual([])
	})

	it('requires a color token per dimension and rejects one of a dimension the site lacks', () => {
		const tokens = { ...TOKENS, ...dimensionTokens(['events']) }
		expect(themeTokenProblems(VALID, tokens, LAYOUT)).toEqual([
			'src/theme/theme.css: missing required tokens: --color-dimension-events',
		])
		expect(
			themeTokenProblems(
				`${VALID} :root { --color-dimension-events: blue; --color-dimension-people: red; }`,
				tokens,
				LAYOUT,
			),
		).toEqual(['src/theme/theme.css: unknown tokens: --color-dimension-people'])
	})

	it('names an unknown token with the file', () => {
		expect(
			themeTokenProblems(`${VALID} :root { --color-acent: red; }`, TOKENS, LAYOUT),
		).toEqual(['src/theme/theme.css: unknown tokens: --color-acent'])
	})

	it('names a layout token as generated from site.yaml', () => {
		expect(
			themeTokenProblems(`${VALID} :root { --container-prose: 700px; }`, TOKENS, LAYOUT),
		).toEqual([
			'src/theme/theme.css: layout tokens are generated from site.yaml layout.*, not declared in the theme: --container-prose',
		])
	})

	it('names every required token the theme leaves out', () => {
		expect(themeTokenProblems(':root { --font-sans: serif; }', TOKENS, LAYOUT)).toEqual([
			'src/theme/theme.css: missing required tokens: --color-accent, --color-alt',
		])
	})

	it('lets the theme override a token Tailwind defines, or leave it out', () => {
		expect(
			themeTokenProblems(`${VALID} :root { --font-sans: 'Inter'; }`, TOKENS, LAYOUT),
		).toEqual([])
		expect(themeTokenProblems(VALID, TOKENS, LAYOUT)).toEqual([])
	})

	it('reads names only, outside comments, and reports in the given file', () => {
		const css = `/* --color-acent: x; */ ${VALID} .a { color: var(--color-unknown); }`
		expect(themeTokenProblems(css, TOKENS, LAYOUT, 'sites/a/src/theme/theme.css')).toEqual([])
		expect(
			themeTokenProblems(':root{}', TOKENS, LAYOUT, 'sites/a/src/theme/theme.css'),
		).toEqual([
			'sites/a/src/theme/theme.css: missing required tokens: --color-accent, --color-alt',
		])
	})

	it("takes the layout tokens from the generator and lists them in the core's contract", () => {
		expect(layoutTokens()).toEqual([
			'--container-gallery',
			'--container-medium',
			'--container-prose',
			'--container-standard',
		])
		for (const name of layoutTokens()) expect(coreTokens[name]).toBe('required')
		expect(declaredTokens(':root { --b: 1; --a: 2; --b: 3; }')).toEqual(['--a', '--b'])
	})

	it('ignores a name inside a quoted string', () => {
		const css = `${VALID} .a::before { content: "--color-acent: x"; } .b { content: '--color-alt: y'; }`
		expect(declaredTokens(css)).toEqual(['--color-accent', '--color-alt'])
		expect(themeTokenProblems(css, TOKENS, LAYOUT)).toEqual([])
		expect(
			themeTokenProblems(
				`:root { --color-accent: x; } .a { content: '--color-alt: y'; }`,
				TOKENS,
				LAYOUT,
			),
		).toEqual(['src/theme/theme.css: missing required tokens: --color-alt'])
	})
})

describe('theme tokens', () => {
	const UTILITY: TokenList = { ...TOKENS, '--color-menulink': 'theme' }
	const FILE = 'sites/a/src/theme/theme.css'

	it('passes a utility token declared in @theme and overridden outside it', () => {
		const css = `${VALID} @theme { --color-menulink: #aaa; } [data-theme='light'] { --color-menulink: #111; }`
		expect(themeTokenProblems(css, UTILITY, LAYOUT, FILE)).toEqual([])
		expect(
			themeTokenProblems(
				`${VALID} @theme inline { --font-sans: serif; --color-menulink: #aaa; }`,
				UTILITY,
				LAYOUT,
			),
		).toEqual([])
		expect(
			themeTokenProblems(`${VALID} @theme static{--color-menulink:#aaa}`, UTILITY, LAYOUT),
		).toEqual([])
	})

	it('fails a utility token declared only in :root, naming the file and the token', () => {
		expect(
			themeTokenProblems(`${VALID} :root { --color-menulink: #aaa; }`, UTILITY, LAYOUT, FILE),
		).toEqual([
			`${FILE}: tokens a core utility is built on must be declared inside @theme { … }, not only in :root or another rule: --color-menulink`,
		])
	})

	it('takes no other at-rule whose name starts with @theme for @theme', () => {
		expect(
			themeTokenProblems(
				`${VALID} @theme-foo { --color-menulink: #aaa; }`,
				UTILITY,
				LAYOUT,
				FILE,
			),
		).toEqual([
			`${FILE}: tokens a core utility is built on must be declared inside @theme { … }, not only in :root or another rule: --color-menulink`,
		])
	})

	it('reads a commented-out @theme declaration as undeclared', () => {
		expect(
			themeTokenProblems(
				`${VALID} @theme { /* --color-menulink: #aaa; */ }`,
				UTILITY,
				LAYOUT,
				FILE,
			),
		).toEqual([`${FILE}: missing required tokens: --color-menulink`])
	})

	it('leaves a token the core reads with var() free to live in :root', () => {
		expect(
			themeTokenProblems(`:root { --color-accent: x; --color-alt: y; }`, TOKENS, LAYOUT),
		).toEqual([])
	})

	it("marks the core's utility tokens as theme in the exported list", () => {
		expect(coreTokens['--color-menulink']).toBe('theme')
	})
})

describe('parseTokenList', () => {
	it('accepts the three uses', () => {
		expect(
			parseTokenList('{"--a":"required","--b":"optional","--c":"theme"}', 'tokens.json'),
		).toEqual({ '--a': 'required', '--b': 'optional', '--c': 'theme' })
	})

	it('rejects anything but a map of token names to a use', () => {
		expect(() => parseTokenList('["--a"]', 'tokens.json')).toThrow(
			'tokens.json: not a token list',
		)
		expect(() => parseTokenList('{"--a":"maybe"}', 'tokens.json')).toThrow(
			'tokens.json: not a token list',
		)
		expect(() => parseTokenList('{"a":"required"}', 'tokens.json')).toThrow(
			'tokens.json: not a token list',
		)
	})
})

describe('themeTokensPlugin', () => {
	const scratch: string[] = []
	afterAll(() => {
		for (const dir of scratch) rmSync(dir, { force: true, recursive: true })
	})

	// a temporary site with the given theme; the list is the core's own
	function siteWith(theme: string | undefined): string {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-theme-'))
		scratch.push(root)
		if (theme !== undefined) {
			mkdirSync(path.join(root, 'src', 'theme'), { recursive: true })
			writeFileSync(path.join(root, THEME_FILE), theme)
		}
		return root
	}

	const transformOf = (root: string) => {
		const addWatchFile = vi.fn()
		const plugin = themeTokensPlugin(root, demoDimensions)
		const transform = (id: string) => plugin.transform.call({ addWatchFile }, '', id)
		return { transform, addWatchFile }
	}

	it("checks the site's theme when the core stylesheet compiles and watches it", () => {
		const root = siteWith(demoTheme)
		const { transform, addWatchFile } = transformOf(root)
		expect(transform(`${GLOBAL_CSS}?direct`)).toBeUndefined()
		expect(addWatchFile).toHaveBeenCalledWith(path.join(root, THEME_FILE))
	})

	it('fails on an unknown token, with the file and the name', () => {
		const { transform } = transformOf(siteWith(`${demoTheme}\n:root { --color-acent: red; }\n`))
		expect(() => transform(GLOBAL_CSS)).toThrow(
			'src/theme/theme.css: unknown tokens: --color-acent',
		)
	})

	it('fails on a content gap that is not in px, with no Gallery on the site', () => {
		const { transform } = transformOf(
			siteWith(
				demoTheme.replace(/--content-gap-small: [^;]+;/, '--content-gap-small: 0.5rem;'),
			),
		)
		expect(() => transform(GLOBAL_CSS)).toThrow(
			'src/theme/theme.css: --content-gap-small needs one value in px',
		)
	})

	it('runs on the theme itself and ignores other modules', () => {
		const root = siteWith(':root {}')
		const { transform, addWatchFile } = transformOf(root)
		expect(transform(path.join(path.dirname(GLOBAL_CSS), 'prose.css'))).toBeUndefined()
		expect(addWatchFile).not.toHaveBeenCalled()
		expect(() => transform(path.join(root, THEME_FILE))).toThrow(
			/missing required tokens: .*--color-accent/,
		)
	})

	it('fails a theme that declares a core utility token only outside @theme', () => {
		const declaration = '\t--color-menulink: rgba(255, 255, 255, 0.7);\n'
		expect(demoTheme).toContain(declaration)
		const theme = `${demoTheme.replace(declaration, '')}\n:root { --color-menulink: #aaa; }\n`
		const { transform } = transformOf(siteWith(theme))
		expect(() => transform(GLOBAL_CSS)).toThrow(
			/src\/theme\/theme\.css: tokens a core utility is built on must be declared inside @theme .*--color-menulink/,
		)
	})

	it('fails a site without a theme file', () => {
		const { transform } = transformOf(siteWith(undefined))
		expect(() => transform(GLOBAL_CSS)).toThrow(
			'src/theme/theme.css: the site has no theme file',
		)
	})
})
