import postcss, { type AtRule, type Container, type Rule } from 'postcss'

import {
	type ContrastFinding,
	matchContrastFinding,
	type ResolvedFinding,
} from '../lib/accepted-findings.ts'
import {
	blend,
	contrastRatio,
	parseColor,
	type Rgb,
	type Rgba,
	WCAG_AA_NON_TEXT,
	WCAG_AA_TEXT,
} from '../theme/contrast.ts'
import { dimensionTokenName } from '../theme/tokens.ts'

// pure part of `astrum-scena check contrast`: the text of the site's theme reads on its background in
// both themes. Only the values the theme file itself gives are read, so a pair whose token the core
// defines elsewhere fails as undeclared rather than passing unseen. An optional token joins with a pair
// of its own once the theme sets it; left out, it repeats a color the core draws by default.

export const CONTRAST_PAIRS = [
	{ text: '--color-foreground', background: '--color-background' },
	{ text: '--color-link', background: '--color-background' },
	{ text: '--color-footer-text', background: '--color-surface' },
] as const

export type ContrastPair = {
	text: string
	background: string
	// the share of `--color-shade` the core mixes into the background, 0 without it
	shade?: number
	// the opacity the core draws both colors at and the color that shows through them
	faded?: { opacity: number; over: string }
	// the ratio to reach, that of text without it
	minimum?: number
}

export const minimumOf = ({ minimum = WCAG_AA_TEXT }: ContrastPair): number => minimum

// `.page-hero` in components/page-hero.css draws its band as 70% surface and 30% shade
const HERO_SHADE = 0.3

// `.contact-form__submit:hover` in components/contact-form.css mixes 10% shade into the fill
const BUTTON_HOVER_SHADE = 0.1

// `.menu-overlay-toggle` in components/menu-overlay.css draws the closed button at this opacity
const MENU_BUTTON_OPACITY = 0.7

// the pages and the bands the fixed menu button passes over
const MENU_BUTTON_GROUNDS = ['--color-background', '--color-surface'] as const

// what the lines of the closed menu button take in each theme while the site's theme gives them no color
const MENU_BUTTON_LINES: Record<Theme, string> = { dark: '--color-on-image', light: '--color-logo' }

// the states of a footer link, each with the token the footer falls back to
const FOOTER_LINK = [
	['--color-footer-link', '--color-link'],
	['--color-footer-link-hover', '--color-link-hover'],
] as const

// the pairs of the optional tokens the theme sets; a footer link or a button with one token of its own
// is measured whole, the other color being the one the core falls back to
function optionalPairs(tokens: ReadonlyMap<string, string>, theme: Theme): ContrastPair[] {
	const pairs: ContrastPair[] = []
	if (FOOTER_LINK.some(([token]) => tokens.has(token)))
		for (const [token, fallback] of FOOTER_LINK)
			pairs.push({
				text: tokens.has(token) ? token : fallback,
				background: '--color-surface',
			})
	if (tokens.has('--color-accent-on-surface'))
		pairs.push({ text: '--color-accent-on-surface', background: '--color-surface' })
	if (tokens.has('--color-hero-heading'))
		pairs.push({
			text: '--color-hero-heading',
			background: '--color-surface',
			shade: HERO_SHADE,
		})
	if (tokens.has('--cf-button-bg') || tokens.has('--cf-button-text')) {
		const button = {
			text: tokens.has('--cf-button-text') ? '--cf-button-text' : '--color-paper',
			background: tokens.has('--cf-button-bg') ? '--cf-button-bg' : '--color-alt-fixed',
		}
		pairs.push(button, { ...button, shade: BUTTON_HOVER_SHADE })
	}
	// the chips of the photo page, each drawn in the color of its dimension
	for (const token of tokens.keys())
		if (token.startsWith(dimensionTokenName('')))
			pairs.push({ text: token, background: '--color-background' })
	// without a backing the lines lie on whatever the page scrolls under them
	if (tokens.has('--color-menu-button-bg'))
		for (const over of MENU_BUTTON_GROUNDS)
			pairs.push({
				text: tokens.has('--color-menu-button')
					? '--color-menu-button'
					: MENU_BUTTON_LINES[theme],
				background: '--color-menu-button-bg',
				faded: { opacity: MENU_BUTTON_OPACITY, over },
				minimum: WCAG_AA_NON_TEXT,
			})
	return pairs
}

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

export type ContrastResult = ContrastPair & { theme: Theme; ratio: number }
export type ContrastAccepted = ContrastResult & { file: string; reason: string }
export type ContrastReport = {
	results: ContrastResult[]
	problems: string[]
	accepted: ContrastAccepted[]
}

export const describePair = ({ text, background, shade, faded }: ContrastPair): string =>
	`${text} on ${background}${shade ? ` with ${shade * 100}% --color-shade` : ''}${
		faded ? ` at ${faded.opacity * 100}% opacity over ${faded.over}` : ''
	}`

// the color under the text, or the reason it is not one the text can be measured against
function groundOf(tokens: Tokens, { background, shade }: ContrastPair): Rgba | Error {
	const under = color(tokens, background)
	if (under instanceof Error) return under
	if (under.alpha < 1)
		return new Error(`${background} is translucent; a background must be opaque`)
	if (!shade) return under
	const over = color(tokens, '--color-shade')
	if (over instanceof Error) return over
	if (over.alpha < 1) return new Error('--color-shade is translucent; a shade must be opaque')
	return { ...blend({ ...over, alpha: shade }, under), alpha: 1 }
}

// the color that shows through a faded pair, or the reason it cannot be told
function throughOf(tokens: Tokens, over: string): Rgba | Error {
	const through = color(tokens, over)
	if (through instanceof Error || through.alpha === 1) return through
	return new Error(`${over} is translucent; a background must be opaque`)
}

// the ratio of a pair as the screen shows it, or the reason it has none
function measure(tokens: Tokens, pair: ContrastPair): number | Error {
	const ground = groundOf(tokens, pair)
	if (ground instanceof Error) return ground
	const over = color(tokens, pair.text)
	if (over instanceof Error) return over
	const text = blend(over, ground)
	if (!pair.faded) return contrastRatio(text, ground)
	const { opacity } = pair.faded
	const through = throughOf(tokens, pair.faded.over)
	if (through instanceof Error) return through
	const shown = (drawn: Rgb) => blend({ ...drawn, alpha: opacity }, through)
	return contrastRatio(shown(text), shown(ground))
}

// to two places, a failing ratio rounded down so it never reads as the threshold
export const formatRatio = (ratio: number, minimum: number = WCAG_AA_TEXT): string =>
	`${((ratio < minimum ? Math.floor : Math.round)(ratio * 100) / 100).toFixed(2)}:1`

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
		for (const checked of [...CONTRAST_PAIRS, ...optionalPairs(themes[theme], theme)]) {
			const { text, background } = checked
			const pair = `${theme} ${describePair(checked)}`
			const minimum = minimumOf(checked)
			const ratio = measure(themes[theme], checked)
			if (ratio instanceof Error) {
				problems.push(`${file}: ${pair}: ${ratio.message}`)
				continue
			}
			const result: ContrastResult = { ...checked, theme, ratio }
			results.push(result)
			if (ratio < minimum) {
				const record = matchContrastFinding(acceptedPairs, theme, text, background)
				if (record) accepted.push({ ...result, file: record.file, reason: record.reason })
				else
					problems.push(
						`${file}: ${pair}: ${formatRatio(ratio, minimum)}, below ${minimum}:1`,
					)
			}
		}
	return { results, problems, accepted }
}
