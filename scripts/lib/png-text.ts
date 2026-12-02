import { inflateSync } from 'node:zlib'

// text chunks of a PNG, compressed ones inflated, for the identity gate: metadata written by an
// editor (`zTXt`, `iTXt` with XMP) is compressed and invisible to a byte search. An error message
// names the chunk type only, never its text.

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
// a text chunk that inflates past this is no metadata a gate should hold in memory
export const MAX_INFLATED_BYTES = 1024 * 1024

export type PngTextType = 'tEXt' | 'zTXt' | 'iTXt'
// every string a chunk carries; the language tag and the translated keyword exist only in `iTXt`
export type PngText = { type: PngTextType; texts: string[] }

const TEXT_TYPES = new Set<string>(['tEXt', 'zTXt', 'iTXt'])

export const isPng = (bytes: Uint8Array): boolean =>
	bytes.length >= SIGNATURE.length && SIGNATURE.every((byte, index) => bytes[index] === byte)

function inflate(type: PngTextType, data: Buffer): Buffer {
	try {
		return inflateSync(data, { maxOutputLength: MAX_INFLATED_BYTES })
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE')
			throw new Error(`PNG ${type} chunk inflates past ${MAX_INFLATED_BYTES} bytes`)
		throw new Error(`PNG ${type} chunk cannot be inflated`)
	}
}

// splits at the first NUL; a field without its terminator is a malformed chunk
function field(type: PngTextType, data: Buffer, from: number): [Buffer, number] {
	const end = data.indexOf(0, from)
	if (end === -1) throw new Error(`PNG ${type} chunk is malformed`)
	return [data.subarray(from, end), end + 1]
}

function readText(type: PngTextType, data: Buffer): PngText {
	const [keyword, afterKeyword] = field(type, data, 0)
	const name = keyword.toString('latin1')
	if (type === 'tEXt') return { type, texts: [name, data.toString('latin1', afterKeyword)] }
	if (type === 'zTXt') {
		if (data[afterKeyword] === undefined) throw new Error(`PNG ${type} chunk is malformed`)
		return {
			type,
			texts: [name, inflate(type, data.subarray(afterKeyword + 1)).toString('latin1')],
		}
	}
	const compressed = data[afterKeyword]
	if (compressed === undefined || data[afterKeyword + 1] === undefined)
		throw new Error(`PNG ${type} chunk is malformed`)
	const [language, afterLanguage] = field(type, data, afterKeyword + 2)
	const [translated, afterTranslated] = field(type, data, afterLanguage)
	const raw = data.subarray(afterTranslated)
	const text = compressed === 0 ? raw : inflate(type, raw)
	return {
		type,
		texts: [
			name,
			language.toString('latin1'),
			translated.toString('utf8'),
			text.toString('utf8'),
		],
	}
}

export type PngChunk = { type: string; data: Buffer }

// walks the chunks up to `IEND`; a chunk that runs past the end of the file fails like a broken one,
// since the text chunks behind it could not be read. `trailing` holds any bytes after `IEND`.
export function pngChunks(png: Uint8Array): { chunks: PngChunk[]; trailing: Buffer } {
	const buffer = Buffer.from(png.buffer, png.byteOffset, png.byteLength)
	const chunks: PngChunk[] = []
	let at = SIGNATURE.length
	while (at < buffer.length) {
		if (at + 8 > buffer.length) throw new Error('PNG chunk header is truncated')
		const type = buffer.toString('latin1', at + 4, at + 8)
		const start = at + 8
		const end = start + buffer.readUInt32BE(at)
		if (end + 4 > buffer.length) throw new Error('PNG chunk is truncated')
		chunks.push({ type, data: buffer.subarray(start, end) })
		at = end + 4
		if (type === 'IEND') break
	}
	return { chunks, trailing: buffer.subarray(Math.min(at, buffer.length)) }
}

export const textChunks = (chunks: readonly PngChunk[]): PngText[] =>
	chunks
		.filter((chunk) => TEXT_TYPES.has(chunk.type))
		.map((chunk) => readText(chunk.type as PngTextType, chunk.data))

export const pngTextChunks = (png: Uint8Array): PngText[] => textChunks(pngChunks(png).chunks)
