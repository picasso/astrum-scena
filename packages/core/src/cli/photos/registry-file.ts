import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { JSONL_HEADER, parseJsonl } from '../../lib/images/jsonl.ts'
import {
	MASTERS_REGISTRY_PATH,
	parseRegistry,
	type RegistryRow,
} from '../../lib/images/masters-registry.ts'

// the master registry with the text of its rows, so a change of some leaves the others byte for byte

export type RegistryLine = {
	line: number
	row: RegistryRow
	// the row as written, its keys in their order
	value: Readonly<Record<string, unknown>>
}

export type RegistryFile = { raw: string; lines: RegistryLine[] }

// a missing file is an empty registry
export async function readRegistryFile(root: string): Promise<RegistryFile> {
	let raw: string
	try {
		raw = await readFile(path.join(root, MASTERS_REGISTRY_PATH), 'utf8')
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
		raw = JSONL_HEADER
	}
	const rows = parseRegistry(raw)
	return {
		raw,
		lines: parseJsonl(raw, MASTERS_REGISTRY_PATH).map(({ line, value }, index) => ({
			line,
			row: rows[index]!,
			value: value as Record<string, unknown>,
		})),
	}
}

export function editRegistry(
	raw: string,
	changed: ReadonlyMap<number, object>,
	added: readonly object[],
): string {
	const edited = raw
		.split('\n')
		.map((text, index) => {
			const value = changed.get(index + 1)
			if (value === undefined) return text
			return JSON.stringify(value) + (text.endsWith('\r') ? '\r' : '')
		})
		.join('\n')
	if (added.length === 0) return edited
	return (
		(edited.endsWith('\n') ? edited : `${edited}\n`) +
		added.map((value) => `${JSON.stringify(value)}\n`).join('')
	)
}
