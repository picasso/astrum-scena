import { describe, expect, it } from 'vitest'

import { DEFAULT_LOCALE_CATALOG } from '../../config/locale-schema.ts'
import {
	descriptionParagraphs,
	estimateTextHeight,
	MOSAIC_MIN_TEXT_LINES,
	MOSAIC_TILE_MAX_PX,
	MOSAIC_TILE_MIN_PX,
	mosaicGap,
	type MosaicLayout,
	mosaicLayout,
	mosaicRadius,
	TEXT_MIN_WIDTH_PX,
	textOnlyWidth,
} from './album-intro.ts'
import { galleryAsideMaxWidth } from './sizes.ts'

const EN = DEFAULT_LOCALE_CATALOG.en.charWidthPx

const text = (...lengths: number[]) => lengths.map((length) => 'x'.repeat(length))
const mosaicHeight = (count: number, layout: MosaicLayout) => {
	const rows = Math.ceil(count / layout.columns)
	return rows * layout.tile + (rows - 1) * layout.gap
}
const mosaicWidth = (layout: MosaicLayout) =>
	layout.columns * layout.tile + (layout.columns - 1) * layout.gap
const withMosaic = (layout: MosaicLayout | undefined): MosaicLayout => {
	if (!layout) throw new Error('expected a mosaic')
	return layout
}

describe('mosaicLayout', () => {
	it('keeps the owner-calibrated 88px square-ish mosaic next to a long text', () => {
		const layout = mosaicLayout(8, text(660, 173, 87, 15), EN)
		expect(layout).toEqual({
			columns: 3,
			tile: MOSAIC_TILE_MAX_PX,
			gap: 10,
			radius: 6,
			width: 284,
			minContainerWidth: 284 + 32 + TEXT_MIN_WIDTH_PX,
		})
	})

	it('shrinks the tiles so many photos stay within a short text', () => {
		const paragraphs = text(900)
		const layout = withMosaic(mosaicLayout(20, paragraphs, EN))
		expect(layout.textMaxWidth).toBeUndefined()
		expect(layout.tile).toBeLessThan(MOSAIC_TILE_MAX_PX)
		expect(layout.tile).toBeGreaterThan(MOSAIC_TILE_MIN_PX)
		const textHeight = estimateTextHeight(paragraphs, 1024 - 32 - mosaicWidth(layout), EN)
		expect(mosaicHeight(20, layout)).toBeLessThanOrEqual(textHeight)
	})

	it("fits the mosaic beside the text of the header of the site's gallery width", () => {
		const header = galleryAsideMaxWidth(1920)
		expect(header).toBe(1384)
		const paragraphs = text(900)
		const textBeside = (layout: MosaicLayout) =>
			estimateTextHeight(paragraphs, header - 32 - mosaicWidth(layout), EN)
		const wide = withMosaic(mosaicLayout(20, paragraphs, EN, header))
		expect(mosaicHeight(20, wide)).toBeLessThanOrEqual(textBeside(wide))
		// the mosaic picked for the default 1024px header stands above the wider header's text
		const narrow = withMosaic(mosaicLayout(20, paragraphs, EN))
		expect(mosaicHeight(20, narrow)).toBeGreaterThan(textBeside(narrow))
		expect(textOnlyWidth(text(2000), EN, header)).toBeGreaterThan(textOnlyWidth(text(2000), EN))
	})

	it('keeps a mosaic one row taller than the narrowest text beside it', () => {
		const paragraphs = text(4 * 40)
		expect(estimateTextHeight(paragraphs, TEXT_MIN_WIDTH_PX, EN)).toBe(4 * 24)
		const layout = withMosaic(mosaicLayout(8, paragraphs, EN))
		expect(layout.textMaxWidth).toBe(TEXT_MIN_WIDTH_PX)
		expect(mosaicHeight(8, layout)).toBeGreaterThan(4 * 24)
		expect(mosaicHeight(8, layout)).toBeLessThanOrEqual(4 * 24 + layout.tile + layout.gap)
	})

	it('drops a mosaic more than a row taller than the narrowest text', () => {
		const paragraphs = text(3 * 40)
		expect(estimateTextHeight(paragraphs, TEXT_MIN_WIDTH_PX, EN)).toBe(3 * 24)
		const rows = 3
		const minimum = rows * MOSAIC_TILE_MIN_PX + (rows - 1) * mosaicGap(MOSAIC_TILE_MIN_PX)
		expect(minimum - 3 * 24).toBeGreaterThan(MOSAIC_TILE_MIN_PX + mosaicGap(MOSAIC_TILE_MIN_PX))
		expect(mosaicLayout(12, paragraphs, EN)).toBeUndefined()
	})

	it('stands above the estimated text beside it by at most one row of its tiles', () => {
		let checked = 0
		for (const count of [1, 2, 3, 5, 6, 8, 12, 20, 40, 80]) {
			for (const paragraphs of [
				text(120),
				text(160),
				text(230),
				text(300),
				text(900),
				text(900, 400),
			]) {
				for (const { charWidthPx } of Object.values(DEFAULT_LOCALE_CATALOG)) {
					const layout = mosaicLayout(count, paragraphs, charWidthPx)
					if (!layout) continue
					const textWidth = layout.textMaxWidth ?? 1024 - 32 - mosaicWidth(layout)
					expect(mosaicHeight(count, layout)).toBeLessThanOrEqual(
						estimateTextHeight(paragraphs, textWidth, charWidthPx) +
							layout.tile +
							layout.gap,
					)
					checked += 1
				}
			}
		}
		expect(checked).toBeGreaterThan(0)
	})

	it('keeps a header without a mosaic at three lines or more, never narrower than the floor', () => {
		for (const paragraphs of [
			text(40),
			text(136),
			text(3 * 40),
			text(230),
			text(900),
			text(60, 60),
		]) {
			for (const { charWidthPx } of Object.values(DEFAULT_LOCALE_CATALOG)) {
				const width = textOnlyWidth(paragraphs, charWidthPx)
				expect(width).toBeGreaterThanOrEqual(TEXT_MIN_WIDTH_PX)
				expect(width).toBeLessThanOrEqual(1024)
				if (width > TEXT_MIN_WIDTH_PX)
					expect(
						estimateTextHeight(paragraphs, width, charWidthPx),
					).toBeGreaterThanOrEqual(MOSAIC_MIN_TEXT_LINES * 24)
			}
		}
		// a short text that would run as one line across the header wraps into a narrow column
		expect(textOnlyWidth(text(136), EN)).toBeLessThan(1024 / 2)
		expect(textOnlyWidth(text(40), EN)).toBe(TEXT_MIN_WIDTH_PX)
	})

	it('hides the mosaic below the header width that keeps 320px of text beside it', () => {
		for (const count of [1, 8, 20]) {
			const layout = withMosaic(mosaicLayout(count, text(900, 400), EN))
			expect(layout.minContainerWidth).toBe(mosaicWidth(layout) + 32 + TEXT_MIN_WIDTH_PX)
		}
	})

	it('stays within the tile range, half the header and a 2.5:1 shape', () => {
		for (const count of [1, 2, 5, 20, 40, 80]) {
			for (const paragraphs of [text(40), text(230), text(900, 400)]) {
				for (const { charWidthPx } of Object.values(DEFAULT_LOCALE_CATALOG)) {
					const layout = mosaicLayout(count, paragraphs, charWidthPx)
					if (!layout) continue
					expect(layout.tile).toBeGreaterThanOrEqual(MOSAIC_TILE_MIN_PX)
					expect(layout.tile).toBeLessThanOrEqual(MOSAIC_TILE_MAX_PX)
					expect(mosaicWidth(layout)).toBeLessThanOrEqual(1024 / 2 - 32)
					expect(layout.columns).toBeLessThanOrEqual(Math.max(1, count))
					const rows = Math.ceil(count / layout.columns)
					expect(mosaicWidth(layout)).toBeLessThanOrEqual(
						2.5 * (rows * layout.tile + (rows - 1) * layout.gap),
					)
				}
			}
		}
	})

	it('narrows a short text to the mosaic height, never below the floor', () => {
		const paragraphs = text(300)
		const layout = withMosaic(mosaicLayout(8, paragraphs, EN))
		expect(layout.textMaxWidth).toBeGreaterThanOrEqual(TEXT_MIN_WIDTH_PX)
		expect(layout.textMaxWidth).toBeLessThan(1024 - 32 - mosaicWidth(layout))
		const height = mosaicHeight(8, layout)
		if (layout.textMaxWidth! > TEXT_MIN_WIDTH_PX)
			expect(estimateTextHeight(paragraphs, layout.textMaxWidth!, EN)).toBeGreaterThanOrEqual(
				height,
			)
	})

	it('keeps the full text width when the mosaic fits beside it', () => {
		expect(withMosaic(mosaicLayout(8, text(660, 173, 87, 15), EN)).textMaxWidth).toBeUndefined()
	})

	it('drops the mosaic when the text stays under the minimum lines at the narrowest column', () => {
		const short = text(40)
		expect(estimateTextHeight(short, TEXT_MIN_WIDTH_PX, EN)).toBeLessThan(
			MOSAIC_MIN_TEXT_LINES * 24,
		)
		expect(mosaicLayout(8, short, EN)).toBeUndefined()
		expect(mosaicLayout(8, [], EN)).toBeUndefined()
	})

	it('scales gap and radius with the tile', () => {
		expect([mosaicGap(88), mosaicRadius(88)]).toEqual([10, 6])
		expect([mosaicGap(56), mosaicRadius(56)]).toEqual([6, 4])
		expect([mosaicGap(24), mosaicRadius(24)]).toEqual([3, 2])
	})
})

describe('descriptionParagraphs', () => {
	it('splits on blank lines and folds inner whitespace', () => {
		expect(descriptionParagraphs('First line\ncontinues.\n\nSecond.\n \nThird.')).toEqual([
			'First line continues.',
			'Second.',
			'Third.',
		])
	})

	it('returns no paragraphs for an empty or missing description', () => {
		expect(descriptionParagraphs('')).toEqual([])
		expect(descriptionParagraphs('  \n\n ')).toEqual([])
		expect(descriptionParagraphs(undefined)).toEqual([])
	})
})
