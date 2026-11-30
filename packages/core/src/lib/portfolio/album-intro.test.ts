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
} from './album-intro.ts'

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
		expect(layout).toEqual({ columns: 3, tile: MOSAIC_TILE_MAX_PX, gap: 10, radius: 6 })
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

	it('falls back to the minimum tile in a compact block when the text is too short', () => {
		const layout = withMosaic(mosaicLayout(20, text(230), EN))
		expect(layout.tile).toBe(MOSAIC_TILE_MIN_PX)
		expect(layout.columns).toBeLessThan(10)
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
