import { describe, expect, it } from 'vitest'

import { parseColor } from './contrast.ts'

describe('parseColor', () => {
	it('reads hex and rgb() colors with their alpha', () => {
		expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255, alpha: 1 })
		expect(parseColor('rgba(255, 255, 255, 0.7)')).toEqual({
			r: 255,
			g: 255,
			b: 255,
			alpha: 0.7,
		})
		expect(parseColor('rgb(10 20 30 / 50%)')).toEqual({ r: 10, g: 20, b: 30, alpha: 0.5 })
	})

	it('rejects a color with an empty component', () => {
		expect(parseColor('rgb(0,,0,0)')).toBeUndefined()
		expect(parseColor('rgb(0, 0, )')).toBeUndefined()
		expect(parseColor('rgb(0 0 0 / )')).toBeUndefined()
	})

	it('clamps channels to 0–255 and alpha to 0–1, as CSS does', () => {
		expect(parseColor('rgb(600 600 600)')).toEqual({ r: 255, g: 255, b: 255, alpha: 1 })
		expect(parseColor('rgba(-5, 300, 120%, 2)')).toEqual({ r: 0, g: 255, b: 255, alpha: 1 })
		expect(parseColor('rgb(0 0 0 / -1)')).toEqual({ r: 0, g: 0, b: 0, alpha: 0 })
	})
})
