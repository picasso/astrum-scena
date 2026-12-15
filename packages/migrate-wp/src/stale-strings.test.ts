import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

// the package takes its paths from the site's `migration:` section and its working directory from
// `CliEnv.cwd` alone, and names no planning stage of the site it came from. The patterns are joined at run
// time, so this file does not match itself

const SOURCE_ROOT = import.meta.dirname

const BANNED = [
	['migration', 'data'].join('/'),
	['docs', 'migration'].join('/'),
	['data', 'migration'].join('/'),
	['S12', '/'].join(''),
	['plan', '7'].join(' '),
	['S8', ' '].join(''),
	['process', 'cwd()'].join('.'),
]

// the bin entry is the one place that fills `CliEnv.cwd` from the process
const CWD_ALLOWED = new Set([path.join('cli', 'index.ts')])

async function staleStringHits(root: string): Promise<{ files: number; hits: string[] }> {
	const entries = await readdir(root, { recursive: true, withFileTypes: true })
	const hits: string[] = []
	let files = 0
	for (const entry of entries) {
		if (!entry.isFile() || !/\.(ts|ya?ml|jsonl?|sql|xml|md)$/.test(entry.name)) continue
		files += 1
		const file = path.join(entry.parentPath, entry.name)
		const relative = path.relative(root, file)
		const content = await readFile(file, 'utf8')
		for (const pattern of BANNED) {
			if (!content.includes(pattern)) continue
			if (pattern === BANNED.at(-1) && CWD_ALLOWED.has(relative)) continue
			hits.push(`${relative}: ${pattern}`)
		}
	}
	return { files, hits }
}

describe('stale strings', () => {
	it('keeps site paths, stage names and the process working directory out of the package sources', async () => {
		const { files, hits } = await staleStringHits(SOURCE_ROOT)
		expect(files).toBeGreaterThan(0)
		expect(hits).toEqual([])
	})
})
