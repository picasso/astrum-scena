// WCAG 2 contrast of sRGB colors: the relative luminance of each and the ratio of the lighter to the
// darker, from 1 to 21; body text needs 4.5, the parts of a control 3

export type Rgb = { r: number; g: number; b: number }
export type Rgba = Rgb & { alpha: number }

export const WCAG_AA_TEXT = 4.5
export const WCAG_AA_NON_TEXT = 3

function channel(value: number): number {
	const c = value / 255
	return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

export const luminance = ({ r, g, b }: Rgb): number =>
	0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)

export function contrastRatio(a: Rgb, b: Rgb): number {
	const first = luminance(a)
	const second = luminance(b)
	return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

// a translucent color as the screen shows it over an opaque one, 8 bits a channel
export const blend = ({ alpha, ...color }: Rgba, under: Rgb): Rgb => {
	const mix = (over: number, base: number) => Math.round(over * alpha + base * (1 - alpha))
	return { r: mix(color.r, under.r), g: mix(color.g, under.g), b: mix(color.b, under.b) }
}

const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const RGB = /^rgba?\(\s*([^)]*)\)$/i

// a number or a percentage of `scale`, clamped to 0…scale as CSS does
const component = (text: string, scale: number): number | undefined => {
	const match = /^(-?(?:\d+\.?\d*|\.\d+))(%?)$/.exec(text)
	if (!match) return undefined
	const value = Number(match[1])
	return Math.min(scale, Math.max(0, match[2] ? (value / 100) * scale : value))
}

// `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, and `rgb()`/`rgba()` with commas or spaces and an optional
// alpha; anything else, an empty component included, is undefined
export function parseColor(value: string): Rgba | undefined {
	const text = value.trim()
	const hex = HEX.exec(text)
	if (hex) {
		const digits = hex[1]!
		const full =
			digits.length <= 4 ? [...digits].map((digit) => digit + digit).join('') : digits
		const byte = (index: number) => parseInt(full.slice(index * 2, index * 2 + 2), 16)
		return {
			r: byte(0),
			g: byte(1),
			b: byte(2),
			alpha: full.length === 8 ? byte(3) / 255 : 1,
		}
	}
	const rgb = RGB.exec(text)
	if (!rgb) return undefined
	const [channels = '', slashAlpha, ...rest] = rgb[1]!.split('/')
	if (rest.length > 0) return undefined
	const trimmed = channels.trim()
	const parts = trimmed.includes(',') ? trimmed.split(/\s*,\s*/) : trimmed.split(/\s+/)
	const alphaText = slashAlpha === undefined ? parts[3] : slashAlpha.trim()
	if (parts.length !== 3 && !(parts.length === 4 && slashAlpha === undefined)) return undefined
	const [r, g, b] = parts.slice(0, 3).map((part) => component(part, 255))
	const alpha = alphaText === undefined ? 1 : component(alphaText, 1)
	if (r === undefined || g === undefined || b === undefined || alpha === undefined)
		return undefined
	return { r, g, b, alpha }
}
