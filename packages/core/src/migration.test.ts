import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { CORE_ROOT } from './core-root.ts'
import * as migration from './migration.ts'

// the kind of each runtime export, as a plain Node process sees the built entry through the package's
// own `exports`: no Vite, so a virtual module or a Vite-only import in its graph fails the import
const IMPORT_BUILT = `
const entry = await import('@picasso-ai/astrum-scena/migration')
console.log(JSON.stringify(Object.fromEntries(Object.entries(entry).map(([name, value]) => [name, typeof value]))))
`

describe('the migration entry point', () => {
	it('loads from the built package in plain Node with every runtime export of the source', () => {
		expect(existsSync(path.join(CORE_ROOT, 'dist', 'migration.js')), 'build the core').toBe(
			true,
		)
		const output = execFileSync(process.execPath, ['--input-type=module', '-e', IMPORT_BUILT], {
			cwd: CORE_ROOT,
			env: { PATH: process.env.PATH },
			encoding: 'utf8',
		})
		const kinds = JSON.parse(output) as Record<string, string>

		expect(Object.keys(kinds).sort()).toEqual(Object.keys(migration).sort())
		expect(kinds.loadSiteSection).toBe('function')
		expect(kinds.loadMastersRegistry).toBe('function')
		expect(kinds.LEGAL_CONTENT_DIR).toBe('string')
	})
})
