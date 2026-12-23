import { describe, expect, it } from 'vitest'

import {
	type LayoutItem,
	type MasonryConfig,
	resolveMasonryColumns,
	resolveMasonryItems,
} from './layout.ts'

const item = (id: string, width: number, height: number): LayoutItem => ({ id, width, height })

const landscape = (id: string) => item(id, 300, 200)
const portrait = (id: string) => item(id, 200, 300)
const square = (id: string) => item(id, 100, 100)

const MASONRY: MasonryConfig = { minColumnWidth: 300, gap: 16, maxColumns: 5 }

describe('resolveMasonryColumns', () => {
	it('clamps floor((W + gap) / (minColumnWidth + gap)) into [1, maxColumns]', () => {
		expect(resolveMasonryColumns(1440, MASONRY)).toBe(4) // floor(1456/316) = 4
		expect(resolveMasonryColumns(300, MASONRY)).toBe(1) // floor(316/316) = 1
		expect(resolveMasonryColumns(768, MASONRY)).toBe(2) // floor(784/316) = 2
		expect(resolveMasonryColumns(1280, MASONRY)).toBe(4) // floor(1296/316) = 4
	})

	it('never exceeds maxColumns even on very wide containers', () => {
		expect(resolveMasonryColumns(4000, MASONRY)).toBe(5) // floor(4016/316) = 12 → clamp 5
	})

	it('falls back to a single column for non-positive width', () => {
		expect(resolveMasonryColumns(0, MASONRY)).toBe(1)
		expect(resolveMasonryColumns(-500, MASONRY)).toBe(1)
	})
})

describe('resolveMasonryItems', () => {
	it('maps intrinsic dimensions to aspect ratios', () => {
		const items = resolveMasonryItems([landscape('a'), portrait('b'), square('c')])
		expect(items).toEqual([
			{ id: 'a', aspectRatio: 1.5 },
			{ id: 'b', aspectRatio: 200 / 300 },
			{ id: 'c', aspectRatio: 1 },
		])
	})

	it('throws on non-positive dimensions', () => {
		expect(() => resolveMasonryItems([item('bad', 0, 100)])).toThrow(/positive/)
		expect(() => resolveMasonryItems([item('bad', 100, -1)])).toThrow(/positive/)
	})
})
