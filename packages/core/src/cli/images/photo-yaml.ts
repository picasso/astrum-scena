import { isDeepStrictEqual } from 'node:util'

import { isMap, isScalar, parse, parseDocument, stringify, type YAMLMap } from 'yaml'

import { photoSchemaFor } from '../../lib/content/schemas.ts'
import type { ColorMode } from './colormode.ts'

// the key order does not depend on the locales, so the schema is built with none
const PHOTO_KEY_ORDER = Object.keys(photoSchemaFor([]).shape)

export type SetColorModeResult = { output: string; previous: ColorMode | undefined }

function photoMapping(raw: string, label: string): YAMLMap {
	const doc = parseDocument(raw)
	if (doc.errors.length > 0) throw new Error(`${label}: ${doc.errors[0]!.message}`)
	if (!isMap(doc.contents)) throw new Error(`${label}: photo YAML is not a mapping`)
	return doc.contents
}

const keyOf = (key: unknown): string => String(isScalar(key) ? key.value : key)

// the line goes in the schema's key order, and the rest of the file keeps its bytes
function insertField(raw: string, map: YAMLMap, name: string, text: string, label: string) {
	const order = PHOTO_KEY_ORDER.indexOf(name)
	let insertAt = 0
	map.items.forEach((pair, index) => {
		const keyIndex = PHOTO_KEY_ORDER.indexOf(keyOf(pair.key))
		if (keyIndex >= 0 && keyIndex < order) insertAt = index + 1
	})
	const line = `${name}: ${text}\n`
	const next = map.items[insertAt]?.key
	if (next === undefined) {
		const base = raw.length === 0 || raw.endsWith('\n') ? raw : `${raw}\n`
		return base + line
	}
	const offset = isScalar(next) ? next.range?.[0] : undefined
	if (offset === undefined) throw new Error(`${label}: cannot locate top-level key offset`)
	return raw.slice(0, offset) + line + raw.slice(offset)
}

// an existing value is never replaced: authored and detected colorMode look the same in the YAML,
// and ADR-0010 keeps the owner's override (toned black-and-white) authoritative
export function setPhotoColorMode(raw: string, mode: ColorMode, label: string): SetColorModeResult {
	const map = photoMapping(raw, label)
	const previous = map.get('colorMode')
	if (previous !== undefined) {
		if (previous !== 'color' && previous !== 'black-and-white')
			throw new Error(`${label}: invalid colorMode ${JSON.stringify(previous)}`)
		return { output: raw, previous }
	}

	return { output: insertField(raw, map, 'colorMode', mode, label), previous: undefined }
}

function setField(raw: string, name: string, value: string | undefined, label: string): string {
	const map = photoMapping(raw, label)
	const pair = map.items.find(({ key }) => keyOf(key) === name)
	if (map.get(name) === value) return raw
	const text = value === undefined ? '' : stringify(value, { lineWidth: 0 }).trimEnd()
	if (pair === undefined) return insertField(raw, map, name, text, label)

	const keyStart = isScalar(pair.key) ? pair.key.range?.[0] : undefined
	const range = isScalar(pair.value) ? pair.value.range : undefined
	if (keyStart === undefined || !range) throw new Error(`${label}: cannot locate "${name}"`)
	if (value !== undefined) return raw.slice(0, range[0]) + text + raw.slice(range[1])
	const lineEnd = raw.indexOf('\n', range[1])
	return (
		raw.slice(0, raw.lastIndexOf('\n', keyStart) + 1) +
		(lineEnd === -1 ? '' : raw.slice(lineEnd + 1))
	)
}

// writes the identity of a new master, or takes it out when `identity` is undefined; every other byte
// stays. The result is read back, so an unusual YAML form fails instead of being damaged
export function setPhotoMaster(
	raw: string,
	identity: { sha256: string; master: string } | undefined,
	label: string,
): string {
	const output = setField(
		setField(raw, 'sha256', identity?.sha256, label),
		'master',
		identity?.master,
		label,
	)
	const expected = { ...(parse(raw) as Record<string, unknown>), ...identity }
	if (identity === undefined) {
		delete expected.sha256
		delete expected.master
	}
	if (!isDeepStrictEqual(parse(output), expected))
		throw new Error(`${label}: cannot edit sha256 and master in this YAML form; edit by hand`)
	return output
}
