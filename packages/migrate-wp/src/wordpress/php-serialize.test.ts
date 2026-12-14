import { describe, expect, it } from 'vitest'

import { tryUnserializePhp, unserializePhp } from './php-serialize.ts'

describe('unserializePhp', () => {
	it('parses nested WordPress metadata arrays', () => {
		expect(
			unserializePhp(
				'a:3:{s:4:"file";s:8:"x/ф.jpg";s:5:"width";i:1200;s:5:"sizes";a:1:{s:9:"thumbnail";a:1:{s:4:"file";s:9:"x-150.jpg";}}}',
			),
		).toEqual({
			file: 'x/ф.jpg',
			width: 1200,
			sizes: { thumbnail: { file: 'x-150.jpg' } },
		})
	})

	it('safely rejects values that are not serialized', () => {
		expect(tryUnserializePhp('plain text')).toBeNull()
	})

	it('limits the nesting depth of arrays', () => {
		let raw = 'i:1;'
		for (let depth = 0; depth < 130; depth += 1) raw = `a:1:{i:0;${raw}}`
		expect(() => unserializePhp(raw)).toThrow(/nesting exceeds/)
	})
})
