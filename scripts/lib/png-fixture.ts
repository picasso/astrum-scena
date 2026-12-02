import { crc32, deflateSync } from 'node:zlib'

// PNG files for tests, assembled chunk by chunk with valid lengths and CRCs

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

export function chunk(type: string, data: Buffer = Buffer.alloc(0)): Buffer {
	const head = Buffer.alloc(8)
	head.writeUInt32BE(data.length, 0)
	head.write(type, 4, 'latin1')
	const crc = Buffer.alloc(4)
	crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0)
	return Buffer.concat([head, data, crc])
}

const IHDR = chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]))
const IDAT = chunk('IDAT', deflateSync(Buffer.from([0, 0])))

export const png = (...chunks: Buffer[]): Buffer =>
	Buffer.concat([SIGNATURE, IHDR, ...chunks, IDAT, chunk('IEND')])

// text chunks may also follow the image data
export const pngAfterIdat = (...chunks: Buffer[]): Buffer =>
	Buffer.concat([SIGNATURE, IHDR, IDAT, ...chunks, chunk('IEND')])

const nul = Buffer.from([0])

export const tEXt = (keyword: string, text: string): Buffer =>
	chunk('tEXt', Buffer.concat([Buffer.from(keyword, 'latin1'), nul, Buffer.from(text, 'latin1')]))

export const zTXt = (keyword: string, text: string): Buffer =>
	chunk(
		'zTXt',
		Buffer.concat([
			Buffer.from(keyword, 'latin1'),
			nul,
			nul,
			deflateSync(Buffer.from(text, 'latin1')),
		]),
	)

export function iTXt(
	keyword: string,
	text: string,
	{ compressed = true, language = '', translated = '' } = {},
): Buffer {
	const body = Buffer.from(text, 'utf8')
	return chunk(
		'iTXt',
		Buffer.concat([
			Buffer.from(keyword, 'latin1'),
			nul,
			Buffer.from([compressed ? 1 : 0, 0]),
			Buffer.from(language, 'latin1'),
			nul,
			Buffer.from(translated, 'utf8'),
			nul,
			compressed ? deflateSync(body) : body,
		]),
	)
}
