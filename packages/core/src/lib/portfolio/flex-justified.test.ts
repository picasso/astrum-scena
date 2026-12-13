import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { GALLERY_FLEX_ROW_HEIGHT_PX } from '../blocks/gallery/geometry.ts'
import { flexJustifiedWidths } from './flex-justified.ts'

// the spacer's huge grow leaves the photos a sliver of a last line's free space, far below a pixel
function expectWidths(actual: number[], expected: number[]) {
	expect(actual).toHaveLength(expected.length)
	actual.forEach((width, index) => expect(width).toBeCloseTo(expected[index]!, 2))
}

describe('flexJustifiedWidths', () => {
	it('stretches a full line across the container, gaps and frames aside', () => {
		// 330 + 16 + 330 fits 800, a third does not: the first line takes (800 - 16) in 3:2 halves
		expectWidths(
			flexJustifiedWidths([1.5, 1.5, 1.5, 1.5], 800, { rowHeight: 220, gap: 16 }),
			[392, 392, 330, 330],
		)
	})

	it('keeps a last line with room for the spacer at the row height', () => {
		// 330 + 16 + 330 + 16 (the spacer's gap) fits 692
		expectWidths(flexJustifiedWidths([1.5, 1.5], 692, { rowHeight: 220, gap: 16 }), [330, 330])
	})

	it('stretches the last line when the spacer wraps to a line of its own', () => {
		expectWidths(flexJustifiedWidths([1.5, 1.5], 680, { rowHeight: 220, gap: 16 }), [332, 332])
	})

	it('counts the frame in the outer width, outside the content box', () => {
		const options = { rowHeight: 100, gap: 0, frame: 5 }
		expectWidths(flexJustifiedWidths([1, 1], 230, options), [100, 100])
		// 110 + 110 overflows 215: the first cell fills its line alone, inside its frame
		expectWidths(flexJustifiedWidths([1, 1], 215, options), [205, 100])
	})

	it('hands a lone portrait only the fraction of the free space its grow below 1 claims', () => {
		// 110 + 330 overflows 300: the 1:2 portrait fills its line alone with grow 0.5, 110 + 190 / 2
		expectWidths(flexJustifiedWidths([0.5, 1.5], 300, { rowHeight: 220, gap: 0 }), [205, 300])
	})

	it('shrinks a cell wider than the container to fit it', () => {
		expectWidths(
			flexJustifiedWidths([3, 1], 500, { rowHeight: 220, gap: 8, frame: 1 }),
			[498, 220],
		)
	})

	it("models the row height gallery.astro's fallback uses", () => {
		const source = readFileSync(
			new URL('../../components/blocks/gallery.astro', import.meta.url),
			'utf8',
		)
		expect(source).toContain(`var(--gallery-row-height, ${GALLERY_FLEX_ROW_HEIGHT_PX}px)`)
	})
})
