import { LAYOUT_TOKENS_RELATIVE_PATH } from '../lib/layout-tokens.ts'
import { THEME_FILE } from '../theme/tokens.ts'
import { sitePath, type SourceFile } from './trees.ts'

// pure part of `astrum-scena check color-literals`: finds color literals in CSS declarations. Colors live in the
// site's theme file only; core rules reach them through `var(--…)` (optionally inside `color-mix`).
// Selectors, at-rule preludes, comments, strings, `url(…)` and mask properties are not color values. An
// `.astro` file is also scanned outside its `<style>` blocks, where colors hide in strings, and so is a
// `.tsx`/`.jsx` component.

export type ColorLiteral = { line: number; value: string }
export type ColorLiteralViolation = ColorLiteral & { file: string }

// relative to the site root; the core's CSS has no exempt file
export { THEME_FILE }
const SITE_EXEMPT_FILES = [THEME_FILE, LAYOUT_TOKENS_RELATIVE_PATH]

export const exemptFiles = (siteRoot: string): ReadonlySet<string> =>
	new Set(SITE_EXEMPT_FILES.map((file) => sitePath(siteRoot, file)))

const MASK_PROPERTIES = new Set(['mask', 'mask-image', '-webkit-mask', '-webkit-mask-image'])

const COLOR_FUNCTION = /(?<![\w.-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi
const HEX = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi
const IDENTIFIER = /(?<![\w-])-?[a-z_][\w-]*/gi
const DECLARATION = /^\s*(--[\w-]+|-?[a-z][\w-]*)\s*:([\s\S]*)$/i

// CSS Color 4 named colors; `transparent` and `currentColor` are allowed keywords, not literals
const NAMED_COLORS = new Set(
	(
		'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown ' +
		'burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan ' +
		'darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid ' +
		'darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet ' +
		'deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ' +
		'ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki ' +
		'lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow ' +
		'lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray ' +
		'lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine ' +
		'mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen ' +
		'mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace ' +
		'olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred ' +
		'papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue ' +
		'saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey ' +
		'snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow ' +
		'yellowgreen'
	).split(' '),
)

// replaces a span with spaces, keeping newlines so offsets still map to source lines
const blank = (text: string): string => text.replace(/[^\n]/g, ' ')

// comments, strings and `url(…)` in one left-to-right pass, so none can hide or fake another; escapes
// (`\"`, `\)`) stay inside their token
export const NON_COLOR_TOKEN =
	/\/\*[\s\S]*?(?:\*\/|$)|'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"|url\(\s*(?:'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"|(?:\\[\s\S]|[^)\\])*)\s*\)/gi

const stripNonColorTokens = (css: string): string => css.replace(NON_COLOR_TOKEN, blank)

// the text from the bracket at `start` to the one closing it, nested brackets balanced
function balanced(text: string, start: number, open = '(', close = ')'): string {
	let depth = 0
	for (let index = start; index < text.length; index++) {
		if (text[index] === open) depth++
		else if (text[index] === close && --depth === 0) return text.slice(start, index + 1)
	}
	return text.slice(start)
}

type Found = { offset: number; value: string }

function hexAndFunctions(text: string): Found[] {
	const found: Found[] = []
	for (const match of text.matchAll(COLOR_FUNCTION))
		found.push({ offset: match.index, value: balanced(text, match.index) })
	for (const match of text.matchAll(HEX)) found.push({ offset: match.index, value: match[0] })
	return found
}

const namedColors = (text: string): Found[] =>
	[...text.replace(/url\([^)]*\)/gi, blank).matchAll(IDENTIFIER)]
		.filter((match) => NAMED_COLORS.has(match[0].toLowerCase()))
		.map((match) => ({ offset: match.index, value: match[0] }))

const literalsInValue = (value: string): Found[] =>
	[...hexAndFunctions(value), ...namedColors(value)].sort((a, b) => a.offset - b.offset)

export function findColorLiterals(css: string, firstLine = 1): ColorLiteral[] {
	const text = stripNonColorTokens(css)
	const lineAt = (offset: number): number =>
		firstLine + (text.slice(0, offset).match(/\n/g)?.length ?? 0)
	const found: ColorLiteral[] = []
	let segmentStart = 0
	for (let index = 0; index <= text.length; index++) {
		const char = text[index]
		if (index < text.length && char !== '{' && char !== '}' && char !== ';') continue
		// a segment closed by `{` is a selector or at-rule prelude, never a declaration
		const segment = text.slice(segmentStart, index)
		const declaration = char === '{' ? null : DECLARATION.exec(segment)
		const [, property, value] = declaration ?? []
		if (property && value !== undefined && !MASK_PROPERTIES.has(property.toLowerCase())) {
			const valueStart = segmentStart + segment.length - value.length
			for (const literal of literalsInValue(value))
				found.push({ line: lineAt(valueStart + literal.offset), value: literal.value })
		}
		segmentStart = index + 1
	}
	return found
}

const STYLE_BLOCK = /(<style\b[^>]*>)([\s\S]*?)<\/style>/gi

const lineOf = (source: string, offset: number): number =>
	1 + (source.slice(0, offset).match(/\n/g)?.length ?? 0)

// `<style>` blocks of an `.astro` file are CSS, scanned as such with their own source line numbers.
// The rest (frontmatter, markup, scripts) builds inline styles and SVG attributes out of strings, so
// any hex color or color function in it is a literal; a named color there is ordinary text
export function findAstroColorLiterals(source: string): ColorLiteral[] {
	const found: ColorLiteral[] = []
	for (const match of source.matchAll(STYLE_BLOCK)) {
		const [, open = '', body = ''] = match
		const bodyStart = match.index + open.length
		found.push(...findColorLiterals(body, lineOf(source, bodyStart)))
	}
	const outside = source.replace(STYLE_BLOCK, blank)
	for (const { offset, value } of hexAndFunctions(outside))
		found.push({ line: lineOf(outside, offset), value })
	return found.sort((a, b) => a.line - b.line)
}

// `style="…"` or the opening brace of `style={…}`
const STYLE_ATTRIBUTE = /(?<![\w-])style\s*=\s*(?:"([^"]*)"|'([^']*)'|\{)/g
const STRING_LITERAL = /'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"|`(?:\\[\s\S]|[^`\\])*`/g

// a `.tsx`/`.jsx` component builds its inline styles in code, so a hex color or color function anywhere
// in it is a literal. A named color is one only in a `style` value, the strings of a `style={…}`
// expression, as elsewhere it is ordinary text or an identifier
export function findTsxColorLiterals(source: string): ColorLiteral[] {
	const found = hexAndFunctions(source)
	for (const match of source.matchAll(STYLE_ATTRIBUTE)) {
		const quoted = match[1] ?? match[2]
		if (quoted !== undefined) {
			const start = match.index + match[0].length - 1 - quoted.length
			for (const named of namedColors(quoted))
				found.push({ offset: start + named.offset, value: named.value })
			continue
		}
		const open = match.index + match[0].length - 1
		for (const string of balanced(source, open, '{', '}').matchAll(STRING_LITERAL))
			for (const named of namedColors(string[0]))
				found.push({ offset: open + string.index + named.offset, value: named.value })
	}
	return found
		.sort((a, b) => a.offset - b.offset)
		.map(({ offset, value }) => ({ line: lineOf(source, offset), value }))
}

// `.css`, `.astro`, `.tsx` and `.jsx` sources, paths relative to one base; `exempt` holds the site's
// theme file and layout tokens
export function findColorLiteralViolations(
	files: readonly SourceFile[],
	exempt: ReadonlySet<string>,
): ColorLiteralViolation[] {
	return files.flatMap(({ file, source }) => {
		if (exempt.has(file)) return []
		const found = file.endsWith('.astro')
			? findAstroColorLiterals(source)
			: file.endsWith('.css')
				? findColorLiterals(source)
				: /\.[jt]sx$/.test(file)
					? findTsxColorLiterals(source)
					: []
		return found.map((literal) => ({ file, ...literal }))
	})
}
