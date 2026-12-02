import { deflateSync } from 'node:zlib'

import { describe, expect, it } from 'vitest'

import { chunk, iTXt, png, pngAfterIdat, tEXt, zTXt } from './png-fixture.ts'
import { isPng, MAX_INFLATED_BYTES, pngTextChunks } from './png-text.ts'

// samples are assembled from parts, so this file does not trip the gate it tests
const URL = ['https:', '', 'owner-site.dev', 'about'].join('/')

describe('isPng', () => {
	it('tells a PNG by its signature', () => {
		expect(isPng(png())).toBe(true)
		expect(isPng(Buffer.from('GIF89a\0'))).toBe(false)
		expect(isPng(png().subarray(0, 7))).toBe(false)
	})
})

describe('pngTextChunks', () => {
	it('reads tEXt, inflates zTXt and iTXt, and reads an uncompressed iTXt', () => {
		const chunks = pngTextChunks(
			png(
				tEXt('Comment', `plain ${URL}`),
				zTXt('Source', `deflated ${URL}`),
				iTXt('XML:com.adobe.xmp', `<x>${URL}</x>`, {
					language: 'en',
					translated: 'Métadonnées',
				}),
				iTXt('Title', 'raw', { compressed: false }),
			),
		)
		expect(chunks).toEqual([
			{ type: 'tEXt', texts: ['Comment', `plain ${URL}`] },
			{ type: 'zTXt', texts: ['Source', `deflated ${URL}`] },
			{ type: 'iTXt', texts: ['XML:com.adobe.xmp', 'en', 'Métadonnées', `<x>${URL}</x>`] },
			{ type: 'iTXt', texts: ['Title', '', '', 'raw'] },
		])
	})

	it('returns nothing for a PNG with image chunks only', () => {
		expect(pngTextChunks(png())).toEqual([])
	})

	it('stops at IEND, ignoring trailing bytes', () => {
		expect(pngTextChunks(Buffer.concat([png(tEXt('a', 'b')), Buffer.from('junk')]))).toEqual([
			{ type: 'tEXt', texts: ['a', 'b'] },
		])
	})

	it('fails on a compressed chunk that cannot be inflated, naming only its type', () => {
		const broken = chunk('zTXt', Buffer.from(`Source\0\0${URL}`, 'latin1'))
		expect(() => pngTextChunks(png(broken))).toThrow('PNG zTXt chunk cannot be inflated')
		const iBroken = chunk('iTXt', Buffer.from(`Title\0\x01\0\0\0${URL}`, 'latin1'))
		expect(() => pngTextChunks(png(iBroken))).toThrow('PNG iTXt chunk cannot be inflated')
	})

	it('fails on a chunk that inflates past the limit', () => {
		const bomb = chunk(
			'zTXt',
			Buffer.concat([
				Buffer.from('Big\0\0'),
				deflateSync(Buffer.alloc(MAX_INFLATED_BYTES + 1)),
			]),
		)
		expect(() => pngTextChunks(png(bomb))).toThrow(`inflates past ${MAX_INFLATED_BYTES} bytes`)
	})

	it('fails on a malformed or truncated chunk', () => {
		expect(() => pngTextChunks(png(chunk('tEXt', Buffer.from('no terminator'))))).toThrow(
			'PNG tEXt chunk is malformed',
		)
		expect(() => pngTextChunks(png(chunk('iTXt', Buffer.from('Title\0\x01'))))).toThrow(
			'PNG iTXt chunk is malformed',
		)
		const whole = png(tEXt('a', 'b'))
		expect(() => pngTextChunks(whole.subarray(0, whole.length - 20))).toThrow('truncated')
	})

	it('reads a compressed text chunk that follows the image data', () => {
		expect(pngTextChunks(pngAfterIdat(zTXt('Source', URL)))).toEqual([
			{ type: 'zTXt', texts: ['Source', URL] },
		])
	})
})
