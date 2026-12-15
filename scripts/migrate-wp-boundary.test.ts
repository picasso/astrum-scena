import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

// the core's runtime never imports the migration package: no file the core ships from `src`, `bin`
// or `presets` names it, and the core's manifest does not depend on it

const MIGRATE_WP = '@picasso-ai/astrum-scena-migrate-wp'
const SCANNED = ['src', 'bin', 'presets']
const DEPENDENCY_FIELDS = [
	'dependencies',
	'devDependencies',
	'peerDependencies',
	'optionalDependencies',
] as const

const CORE_ROOT = path.resolve(import.meta.dirname, '../packages/core')

const filesUnder = (directory: string): string[] =>
	readdirSync(directory, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => path.join(entry.parentPath, entry.name))

function boundaryViolations(coreRoot: string): { scanned: number; violations: string[] } {
	const files = SCANNED.flatMap((directory) => filesUnder(path.join(coreRoot, directory)))
	const violations = files
		.filter((file) => readFileSync(file, 'utf8').includes(MIGRATE_WP))
		.map((file) => path.relative(coreRoot, file))
	const manifest = JSON.parse(
		readFileSync(path.join(coreRoot, 'package.json'), 'utf8'),
	) as Record<string, Record<string, string> | undefined>
	for (const field of DEPENDENCY_FIELDS)
		if (manifest[field] && Object.hasOwn(manifest[field], MIGRATE_WP))
			violations.push(`package.json ${field}`)
	return { scanned: files.length, violations }
}

describe('the boundary between the core and migrate-wp', () => {
	it('keeps the core free of the migration package', () => {
		const { scanned, violations } = boundaryViolations(CORE_ROOT)
		expect(scanned).toBeGreaterThan(0)
		expect(violations).toEqual([])
	})

	it('names a core file that imports it and a manifest that depends on it', () => {
		const root = mkdtempSync(path.join(os.tmpdir(), 'migrate-wp-boundary-'))
		try {
			for (const directory of SCANNED) mkdirSync(path.join(root, directory))
			writeFileSync(
				path.join(root, 'src', 'importer.ts'),
				`import { normalize } from '${MIGRATE_WP}'\n`,
			)
			writeFileSync(path.join(root, 'bin', 'clean.js'), '// nothing here\n')
			writeFileSync(
				path.join(root, 'package.json'),
				JSON.stringify({ peerDependencies: { [MIGRATE_WP]: '*' } }),
			)
			expect(boundaryViolations(root)).toEqual({
				scanned: 2,
				violations: [path.join('src', 'importer.ts'), 'package.json peerDependencies'],
			})
		} finally {
			rmSync(root, { recursive: true, force: true })
		}
	})
})
