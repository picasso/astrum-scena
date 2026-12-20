import postcss, { type AtRule, type Container, type Rule } from 'postcss'

import {
	type ContrastFinding,
	matchContrastFinding,
	type ResolvedFinding,
} from '../lib/accepted-findings.ts'
import { blend, contrastRatio, parseColor, type Rgba, WCAG_AA_TEXT } from '../theme/contrast.ts'

// pure part of `astrum-scena check contrast`: the text of the site's theme reads on its background in
// both themes. Only the values the theme file itself gives are read, so a pair whose token the core
// defines elsewhere fails as undeclared rather than passing unseen.

export const CONTRAST_PAIRS = [
	{ text: '--color-foreground', background: '--color-background' },
	{ text: '--color-link', background: '--color-background' },
	{ text: '--color-footer-text', background: '--color-surface' },
] as const

export const THEMES = ['dark', 'light'] as const
export type Theme = (typeof THEMES)[number]

type Tokens = ReadonlyMap<string, string>

// `[data-theme='light']`, alone or on `:root` or `html`
const LIGHT_SELECTOR = /^(?::root|html)?\[\s*data-theme\s*=\s*(['"]?)light\1\s*\]$/

// the scope of a declaration: `@theme { … }` and `:root` hold the dark defaults,
// `[data-theme='light']` overrides them
function scopeOf(parent: Container | undefined): 'base' | 'light' | undefined {
	if (parent?.type === 'atrule') return (parent as AtRule).name === 'theme' ? 'base' : undefined
	if (parent?.type !== 'rule') return undefined
	const selectors = (parent as Rule).selectors.map((selector) => selector.trim())
	if (selectors.includes(':root')) return 'base'
	if (selectors.some((selector) => LIGHT_SELECTOR.test(selector))) return 'light'
	return undefined
}

// the custom properties of each theme, a later declaration over an earlier one
export function themeTokens(css: string, file: string): Record<Theme, Tokens> {
	const base = new Map<string, string>()
	const light = new Map<string, string>()
	postcss.parse(css, { from: file }).walkDecls(/^--/, (declaration) => {
		const scope = scopeOf(declaration.parent as Container | undefined)
		if (scope) (scope === 'base' ? base : light).set(declaration.prop, declaration.value.trim())
	})
	return { dark: base, light: new Map([...base, ...light]) }
}

const VAR = /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/

// the token's value with every `var()` replaced by the same theme's value, or the reason it has none
function resolve(tokens: Tokens, name: string, seen: readonly string[] = []): string | Error {
	if (seen.includes(name)) return new Error(`${[...seen, name].join(' -> ')} is a cycle`)
	let value = tokens.get(name)
	if (value === undefined) return new Error(`${name} is not declared`)
	for (let match = VAR.exec(value); match; match = VAR.exec(value)) {
		const [whole, inner, fallback] = match
		const resolved = tokens.has(inner!)
			? resolve(tokens, inner!, [...seen, name])
			: fallback !== undefined
				? fallback.trim()
				: new Error(`${inner} is not declared`)
		if (resolved instanceof Error) return resolved
		value = value.replace(whole, () => resolved)
	}
	return value
}

function color(tokens: Tokens, name: string): Rgba | Error {
	const value = resolve(tokens, name)
	if (value instanceof Error) return value
	return parseColor(value) ?? new Error(`${name}: "${value}" is not a hex or rgb() color`)
}

export type ContrastResult = { theme: Theme; text: string; background: string; ratio: number }
export type ContrastAccepted = ContrastResult & { file: string; reason: string }
export type ContrastReport = {
	results: ContrastResult[]
	problems: string[]
	accepted: ContrastAccepted[]
}

// to two places, a failing ratio rounded down so it never reads as the threshold
export const formatRatio = (ratio: number): string =>
	`${((ratio < WCAG_AA_TEXT ? Math.floor : Math.round)(ratio * 100) / 100).toFixed(2)}:1`

// every pair in each theme: a translucent text is blended over its background first, a background
// must be opaque; `problems` names the theme, the pair and the file of each failure
export function checkThemeContrast(
	css: string,
	file: string,
	acceptedPairs: readonly ResolvedFinding<ContrastFinding>[] = [],
): ContrastReport {
	const themes = themeTokens(css, file)
	const results: ContrastResult[] = []
	const problems: string[] = []
	const accepted: ContrastAccepted[] = []
	for (const theme of THEMES)
		for (const { text, background } of CONTRAST_PAIRS) {
			const pair = `${theme} ${text} on ${background}`
			const under = color(themes[theme], background)
			const over = color(themes[theme], text)
			const failure = [under, over].find((value) => value instanceof Error)
			if (failure) {
				problems.push(`${file}: ${pair}: ${failure.message}`)
				continue
			}
			const ground = under as Rgba
			if (ground.alpha < 1) {
				problems.push(
					`${file}: ${pair}: ${background} is translucent; a background must be opaque`,
				)
				continue
			}
			const ratio = contrastRatio(blend(over as Rgba, ground), ground)
			results.push({ theme, text, background, ratio })
			if (ratio < WCAG_AA_TEXT) {
				const record = matchContrastFinding(acceptedPairs, theme, text, background)
				if (record)
					accepted.push({
						theme,
						text,
						background,
						ratio,
						file: record.file,
						reason: record.reason,
					})
				else
					problems.push(
						`${file}: ${pair}: ${formatRatio(ratio)}, below ${WCAG_AA_TEXT}:1`,
					)
			}
		}
	return { results, problems, accepted }
}
