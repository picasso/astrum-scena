import { builtinModules } from 'node:module'
import path from 'node:path'

import { build } from 'esbuild'
import { describe, expect, it } from 'vitest'

const BUILTINS = new Set(builtinModules)

const isBuiltin = (specifier: string): boolean =>
	specifier.startsWith('node:') || BUILTINS.has(specifier.split('/')[0] ?? specifier)

// each Node built-in the module's import graph reaches, with the file that imports it
async function nodeImports(entry: string): Promise<string[]> {
	const found: string[] = []
	await build({
		entryPoints: [path.join(import.meta.dirname, entry)],
		bundle: true,
		write: false,
		platform: 'neutral',
		format: 'esm',
		mainFields: ['module', 'main'],
		logLevel: 'silent',
		plugins: [
			{
				name: 'node-builtins',
				setup(builder) {
					builder.onResolve({ filter: /.*/ }, (args) => {
						if (!isBuiltin(args.path)) return undefined
						found.push(
							`${args.path} <- ${path.relative(import.meta.dirname, args.importer)}`,
						)
						return { path: args.path, external: true }
					})
				},
			},
		],
	})
	return found.sort()
}

// the schema of site.yaml validates a config wherever it loads; a file read belongs to the loader and
// the lock, which hand it the parsed object
describe('site schema bundle', () => {
	it('reaches no Node built-in', async () => {
		expect(await nodeImports('site-schema.ts')).toEqual([])
	})

	it('sees the built-ins of the lock, which reads the site', async () => {
		expect(await nodeImports('lock.ts')).toContain('node:fs <- lock.ts')
	})
})
