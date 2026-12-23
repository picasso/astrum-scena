import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, expect, it } from 'vitest'

import { buildSiteConfig } from '../../config/__fixtures__/site-config.ts'
import { writeSiteConfig } from '../../config/__fixtures__/site-files.ts'
import { taxonomyConfigSchema } from '../../config/taxonomy.ts'
import { runAstrumScena } from '../__fixtures__/index.ts'

// a fixture core under `core/` and a site beside it; the bin runs in `site/`

let root: string

const write = (relative: string, content: string) => {
	const file = path.join(root, relative)
	mkdirSync(path.dirname(file), { recursive: true })
	writeFileSync(file, content)
}

const run = (...args: string[]) =>
	runAstrumScena(path.join(root, 'site'), args, { coreRoot: path.join(root, 'core') })

const siteTheme = () => readFileSync(path.join(root, 'site/src/theme/theme.css'), 'utf8')

// the site's lock is what the real core resolves; the gate then reads the fixture core's theme
const writeConfig = (on: boolean, dimensions = false) => {
	const config = buildSiteConfig()
	const taxonomy = taxonomyConfigSchema.parse(
		dimensions ? { dimensions: { events: { label: { en: 'Events', ru: 'События' } } } } : {},
	)
	writeSiteConfig(path.join(root, 'site'), {
		...config,
		content: { ...config.content, taxonomy },
		theme: { ...config.theme, matchCore: on },
	})
}

const matchCore = async (on: boolean, dimensions = false) => {
	writeConfig(on, dimensions)
	const resolved = await runAstrumScena(path.join(root, 'site'), ['config', 'resolve'])
	expect(resolved.status, resolved.stderr).toBe(0)
}

const TEMPLATE = `@theme {
	--color-link: #fff;
	--color-surface: #363636;
}
[data-theme='light'] {
	--color-link: #000;
}
`

beforeEach(async () => {
	root = mkdtempSync(path.join(tmpdir(), 'theme-'))
	write('core/templates/site/src/theme/theme.css', TEMPLATE)
	await matchCore(true)
})

afterEach(() => {
	rmSync(root, { recursive: true, force: true })
})

it('passes for the core theme, whatever its line endings', async () => {
	write('site/src/theme/theme.css', TEMPLATE.replaceAll('\n', '\r\n'))
	const result = await run('check', 'theme')
	expect(result.status).toBe(0)
	expect(result.stdout).toContain('is the core theme')
})

it('names every token that differs, with its scope', async () => {
	write(
		'site/src/theme/theme.css',
		`@theme {
	--color-link: #fff;
	--color-own: red;
}
[data-theme='light'] {
	--color-link: #111;
}
`,
	)
	const result = await run('check', 'theme')
	expect(result.status).toBe(1)
	expect(result.stderr).toContain("--color-link in [data-theme='light']: #111, the core has #000")
	expect(result.stderr).toContain('--color-surface in @theme: missing')
	expect(result.stderr).toContain('--color-own in @theme: not in the core theme')
	expect(result.stderr).not.toContain('--color-link in @theme')
	expect(result.stderr).toContain('theme sync')
})

it('fails on a difference outside the tokens', async () => {
	write('site/src/theme/theme.css', `${TEMPLATE}a { color: red; }\n`)
	const result = await run('check', 'theme')
	expect(result.status).toBe(1)
	expect(result.stderr).toContain('no token differs')
})

it('rewrites the theme from the template, after which the gate passes', async () => {
	write('site/src/theme/theme.css', '@theme {}\n')
	expect((await run('theme', 'sync')).status).toBe(0)
	expect(siteTheme()).toBe(TEMPLATE)
	expect((await run('check', 'theme')).status).toBe(0)
})

it('leaves a theme of its own alone without the option', async () => {
	await matchCore(false)
	write('site/src/theme/theme.css', '@theme {}\n')
	expect((await run('check', 'theme')).status).toBe(0)
	const sync = await run('theme', 'sync')
	expect(sync.status).toBe(1)
	expect(sync.stderr).toContain('theme.matchCore is off')
	expect(siteTheme()).toBe('@theme {}\n')
})

it('does not overwrite a theme when site.yaml turned the option off after the last resolve', async () => {
	write('site/src/theme/theme.css', '@theme {}\n')
	writeConfig(false)
	const sync = await run('theme', 'sync')
	expect(sync.status).toBe(1)
	expect(sync.stderr).toContain('is stale')
	expect(siteTheme()).toBe('@theme {}\n')
})

it('refuses a site with taxonomy dimensions, whose chip colors the template lacks', async () => {
	await matchCore(true, true)
	write('site/src/theme/theme.css', '@theme {}\n')
	for (const args of [
		['check', 'theme'],
		['theme', 'sync'],
	]) {
		const result = await run(...args)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('--color-dimension-*')
	}
	expect(siteTheme()).toBe('@theme {}\n')
})
