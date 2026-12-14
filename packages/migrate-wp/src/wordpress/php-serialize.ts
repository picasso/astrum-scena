export type PhpValue = string | number | boolean | null | PhpValue[] | { [key: string]: PhpValue }

const MAX_INPUT_LENGTH = 16 * 1024 * 1024
const MAX_DEPTH = 128
const MAX_ARRAY_ENTRIES = 1_000_000

export function unserializePhp(raw: string): PhpValue {
	if (raw.length > MAX_INPUT_LENGTH) {
		throw new Error(`PHP serialized input exceeds ${MAX_INPUT_LENGTH} characters`)
	}
	let index = 0

	const expect = (value: string) => {
		if (!raw.startsWith(value, index)) throw new Error(`Expected "${value}" at offset ${index}`)
		index += value.length
	}
	const readUntil = (delimiter: string) => {
		const end = raw.indexOf(delimiter, index)
		if (end === -1) throw new Error(`Missing "${delimiter}" after offset ${index}`)
		const value = raw.slice(index, end)
		index = end + delimiter.length
		return value
	}
	const read = (depth = 0): PhpValue => {
		if (depth > MAX_DEPTH) throw new Error(`PHP serialized nesting exceeds ${MAX_DEPTH}`)
		const type = raw[index]
		index += 2
		if (type === 'N') {
			index -= 1
			expect(';')
			return null
		}
		if (type === 'b') return readUntil(';') === '1'
		if (type === 'i' || type === 'd') return Number(readUntil(';'))
		if (type === 's') {
			const byteLength = Number(readUntil(':'))
			expect('"')
			let end = index
			let bytes = 0
			while (end < raw.length && bytes < byteLength) {
				const codePoint = raw.codePointAt(end)
				if (codePoint === undefined) break
				const char = String.fromCodePoint(codePoint)
				bytes += Buffer.byteLength(char)
				end += char.length
			}
			const value = raw.slice(index, end)
			index = end
			expect('";')
			return value
		}
		if (type === 'a') {
			const length = Number(readUntil(':'))
			if (!Number.isSafeInteger(length) || length < 0 || length > MAX_ARRAY_ENTRIES) {
				throw new Error(`Invalid PHP array length ${length}`)
			}
			expect('{')
			const entries: [string | number, PhpValue][] = []
			for (let entry = 0; entry < length; entry += 1) {
				const key = read(depth + 1)
				if (typeof key !== 'string' && typeof key !== 'number') {
					throw new Error(`Unsupported PHP array key at offset ${index}`)
				}
				entries.push([key, read(depth + 1)])
			}
			expect('}')
			const list = entries.every(([key], entryIndex) => key === entryIndex)
			return list
				? entries.map(([, value]) => value)
				: Object.fromEntries(entries.map(([key, value]) => [String(key), value]))
		}
		throw new Error(`Unsupported PHP serialized type "${type}" at offset ${index - 2}`)
	}

	const value = read()
	if (index !== raw.length) throw new Error(`Trailing PHP serialized data at offset ${index}`)
	return value
}

export function tryUnserializePhp(raw: string): PhpValue | null {
	if (!/^(?:a|s|i|d|b|N):?/.test(raw)) return null
	try {
		return unserializePhp(raw)
	} catch {
		return null
	}
}
