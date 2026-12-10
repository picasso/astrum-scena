import { serializeLayoutTokens } from '../lib/layout-tokens.ts'

// the theme contract by names only: a site's theme declares the tokens the core exports in
// `api-snapshot/tokens.json` and nothing else, a `theme` token at least once inside `@theme`. A value is
// never parsed, so a theme stays free to write any CSS a token takes, except the px of each
// `--content-gap-*` that a Gallery's `sizes` reads (content-gaps.ts).

// relative to the site root
export const THEME_FILE = 'src/theme/theme.css'

// `required`: the core reads it without a fallback and nothing else defines it; `optional`: the core
// reads it with a fallback or Tailwind defines it, so the site may override it; `theme`: required, and a
// utility of the core is built on it, which Tailwind generates only from a token declared in `@theme`
export type TokenUse = 'required' | 'optional' | 'theme'
// from the loosest to the strictest: a step up breaks a site's theme
export const TOKEN_USES: readonly TokenUse[] = ['optional', 'required', 'theme']
export type TokenList = Readonly<Record<string, TokenUse>>

// comments and quoted strings, in one left-to-right pass so neither can hide or fake the other
const NOT_DECLARATIONS = /\/\*[\s\S]*?\*\/|'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"/g
const DECLARATION = /(--[\w-]+)\s*:/g

export const declaredTokens = (css: string): string[] =>
	[
		...new Set(
			[...css.replace(NOT_DECLARATIONS, '').matchAll(DECLARATION)].map(([, name]) => name!),
		),
	].sort()

// the values the theme gives a token, in source order, each trimmed and without `!important`
export function tokenValues(css: string, name: string): string[] {
	// a token name is `--` and word characters or dashes, none of them special in a pattern
	const declaration = new RegExp(`(?<![\\w-])${name}\\s*:\\s*([^;{}]*)`, 'g')
	return [...css.replace(NOT_DECLARATIONS, '').matchAll(declaration)].map(([, value]) =>
		value!.replace(/!important\s*$/i, '').trim(),
	)
}

// any `@theme` form (`@theme`, `@theme inline`, `@theme static`, …) up to its opening brace
const THEME_BLOCK = /@theme(?![\w-])[^{};]*\{/g

// the names declared inside the `@theme { … }` blocks, nested braces balanced
export function themeBlockTokens(css: string): string[] {
	const text = css.replace(NOT_DECLARATIONS, '')
	const bodies: string[] = []
	for (const match of text.matchAll(THEME_BLOCK)) {
		const start = match.index + match[0].length
		let depth = 1
		let end = start
		while (end < text.length && depth > 0) {
			if (text[end] === '{') depth++
			else if (text[end] === '}') depth--
			end++
		}
		bodies.push(text.slice(start, depth === 0 ? end - 1 : end))
	}
	return declaredTokens(bodies.join(';'))
}

// the generated layout tokens are named by their generator, whatever the widths
export const layoutTokens = (): string[] =>
	declaredTokens(serializeLayoutTokens({ prose: 0, medium: 0, standard: 0, gallery: 0 }))

// the color of a dimension's chips: the site styles each dimension of `content.taxonomy.dimensions`
// itself, so its token is required beside the exported list and no fallback stands in for it
export const dimensionTokenName = (dimension: string): string => `--color-dimension-${dimension}`

export const dimensionTokens = (dimensions: readonly string[]): TokenList =>
	Object.fromEntries(dimensions.map((dimension) => [dimensionTokenName(dimension), 'required']))

// every way the theme breaks the contract, each line naming the file and the tokens; empty when it holds
export function themeTokenProblems(
	themeCss: string,
	tokens: TokenList,
	layout: readonly string[],
	file = THEME_FILE,
): string[] {
	const declared = declaredTokens(themeCss)
	const generated = new Set(layout)
	const declaredSet = new Set(declared)
	const unknown = declared.filter((name) => !generated.has(name) && !Object.hasOwn(tokens, name))
	const fromLayout = declared.filter((name) => generated.has(name))
	const missing = Object.entries(tokens)
		.filter(
			([name, use]) => use !== 'optional' && !generated.has(name) && !declaredSet.has(name),
		)
		.map(([name]) => name)
		.sort()
	const inTheme = new Set(themeBlockTokens(themeCss))
	const outsideTheme = Object.entries(tokens)
		.filter(([name, use]) => use === 'theme' && declaredSet.has(name) && !inTheme.has(name))
		.map(([name]) => name)
		.sort()
	const problems: string[] = []
	if (unknown.length > 0) problems.push(`${file}: unknown tokens: ${unknown.join(', ')}`)
	if (fromLayout.length > 0)
		problems.push(
			`${file}: layout tokens are generated from site.yaml layout.*, not declared in the theme: ${fromLayout.join(', ')}`,
		)
	if (missing.length > 0) problems.push(`${file}: missing required tokens: ${missing.join(', ')}`)
	if (outsideTheme.length > 0)
		problems.push(
			`${file}: tokens a core utility is built on must be declared inside @theme { … }, not only in :root or another rule: ${outsideTheme.join(', ')}`,
		)
	return problems
}

// the parsed `tokens.json`; anything but a map of names to a use is a broken package
export function parseTokenList(json: string, file: string): TokenList {
	const value = JSON.parse(json) as unknown
	if (
		value === null ||
		typeof value !== 'object' ||
		Array.isArray(value) ||
		!Object.entries(value).every(
			([name, use]) => name.startsWith('--') && TOKEN_USES.includes(use as TokenUse),
		)
	)
		throw new Error(
			`${file}: not a token list (a map of --names to "required" | "optional" | "theme")`,
		)
	return value as TokenList
}
