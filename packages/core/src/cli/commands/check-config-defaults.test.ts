import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { editSiteConfig, writeSiteConfig } from '../../config/__fixtures__/site-files.ts'
import { CORE_ROOT } from '../../core-root.ts'
import { runAstrumScena } from '../__fixtures__/index.ts'

// the site.yaml `init` writes: only the site's own data, no key a default already gives
const TEMPLATE = readFileSync(path.join(CORE_ROOT, 'templates/site/site.yaml'), 'utf8')

let root: string
const run = () => runAstrumScena(root, ['check', 'config-defaults'])

beforeEach(() => {
	root = writeSiteConfig(mkdtempSync(path.join(tmpdir(), 'config-defaults-')), TEMPLATE)
})

afterEach(() => {
	rmSync(root, { recursive: true, force: true })
})

describe('check config-defaults', () => {
	it('passes the site init writes, whose every key changes the lock or the schema needs', async () => {
		const result = await run()
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain('check config-defaults OK')
	})

	it('names a leaf that repeats a default which depends on a neighbour', async () => {
		editSiteConfig(root, (source) =>
			source.replace('images:\n', 'images:\n    publicPath: /media\n'),
		)
		const result = await run()
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('check config-defaults FAIL')
		expect(result.stderr).toContain('  images.publicPath\n')
	})

	it('names every redundant key, each the only key of its section, and passes one that changes the lock', async () => {
		editSiteConfig(
			root,
			(source) =>
				`${source}viewer:\n    counter: off\ntheme:\n    default: dark\nalbum:\n    justified:\n        targetRowHeight: 220\n`,
		)
		const result = await run()
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('  viewer.counter\n')
		expect(result.stderr).toContain('  theme.default\n')
		expect(result.stderr).not.toContain('album')
		expect(result.stderr).not.toContain('schemaVersion')
	})

	it('names an array that repeats its default as one leaf, and passes another array', async () => {
		editSiteConfig(root, (source) =>
			source.replace('images:\n', 'images:\n    formats:\n        - avif\n        - webp\n'),
		)
		const repeated = await run()
		expect(repeated.status).toBe(1)
		expect(repeated.stderr).toContain('  images.formats\n')

		editSiteConfig(root, (source) => source.replace('        - avif\n', ''))
		const own = await run()
		expect(own.status, own.stderr).toBe(0)
	})

	it('names an empty mapping that changes nothing', async () => {
		editSiteConfig(root, (source) => `${source}viewer: {}\n`)
		const result = await run()
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('  viewer\n')
	})

	it('fails on a site.yaml that does not resolve, naming the key', async () => {
		editSiteConfig(root, (source) => `${source}theme:\n    defualt: light\n`)
		const result = await run()
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('site.yaml: theme.defualt: unrecognized key')
	})
})
