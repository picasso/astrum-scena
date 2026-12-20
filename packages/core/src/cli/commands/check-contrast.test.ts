import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, expect, it } from 'vitest'

import { runAstrumScena } from '../__fixtures__/index.ts'

// a fixture core under `core/` and a site beside it; the bin runs in `site/`

let root: string

const write = (relative: string, content: string) => {
	const file = path.join(root, relative)
	mkdirSync(path.dirname(file), { recursive: true })
	writeFileSync(file, content)
}

const run = (...args: string[]) =>
	runAstrumScena(path.join(root, 'site'), ['check', 'contrast', ...args], {
		coreRoot: path.join(root, 'core'),
	})

const theme = (lightLink: string) => `@theme {
	--color-background: #434750;
	--color-surface: #363636;
	--color-foreground: #b5b5bf;
	--color-link: rgba(255, 255, 255, 0.7);
	--color-footer-text: #b5b5bf;
}
[data-theme='light'] {
	--color-background: #ffffff;
	--color-surface: #ededed;
	--color-foreground: #767676;
	--color-link: ${lightLink};
	--color-footer-text: #6b6b6b;
}
`

beforeEach(() => {
	root = mkdtempSync(path.join(tmpdir(), 'contrast-'))
	for (const site of ['site', 'other']) write(`${site}/site.yaml`, 'schemaVersion: 4\n')
	mkdirSync(path.join(root, 'core/src'), { recursive: true })
	write('core/src/accepted-findings.yaml', 'schemaVersion: 1\nfindings: []\n')
})

afterEach(() => {
	rmSync(root, { recursive: true, force: true })
})

it('passes a theme whose pairs reach 4.5:1 and counts them', async () => {
	write('site/src/theme/theme.css', theme('#9f5a26'))
	const result = await run()
	expect(result.status, result.stderr).toBe(0)
	expect(result.stdout).toContain(
		'check contrast OK (6 pairs: 3 in dark and light of src/theme/theme.css)',
	)
})

it('fails a pair below 4.5:1 with the theme, the pair, the file and the ratio', async () => {
	write('site/src/theme/theme.css', theme('#e59254'))
	const result = await run()
	expect(result.status).toBe(1)
	expect(result.stderr).toContain(
		'  - src/theme/theme.css: light --color-link on --color-background: 2.45:1, below 4.5:1',
	)
})

it('fails a site without a theme file', async () => {
	const result = await run()
	expect(result.status).toBe(1)
	expect(result.stderr).toContain('no theme file src/theme/theme.css')
})

it('passes a pair below 4.5:1 that the site accepted and names it', async () => {
	write('site/src/theme/theme.css', theme('#e59254'))
	write(
		'site/accepted-findings.yaml',
		`schemaVersion: 1
findings:
    - check: contrast
      theme: light
      text: --color-link
      background: --color-background
      reason: the light link of this fixture is an owner decision
`,
	)
	const result = await run()
	expect(result.status, result.stderr).toBe(0)
	expect(result.stdout).toContain('accepted: light --color-link on --color-background')
})

it('fails a pair below 4.5:1 that the site accepted only in the other theme', async () => {
	write('site/src/theme/theme.css', theme('#e59254'))
	write(
		'site/accepted-findings.yaml',
		`schemaVersion: 1
findings:
    - check: contrast
      theme: dark
      text: --color-link
      background: --color-background
      reason: a dark-only decision
`,
	)
	const result = await run()
	expect(result.status).toBe(1)
	expect(result.stderr).toContain(
		'  - src/theme/theme.css: light --color-link on --color-background: 2.45:1, below 4.5:1',
	)
})

it('warns about a contrast record whose pair now passes', async () => {
	write('site/src/theme/theme.css', theme('#9f5a26'))
	write(
		'site/accepted-findings.yaml',
		`schemaVersion: 1
findings:
    - check: contrast
      theme: light
      text: --color-link
      background: --color-background
      reason: leftover record
`,
	)
	const result = await run()
	expect(result.status, result.stderr).toBe(0)
	expect(result.stderr).toContain(
		'accepted-findings.yaml contrast light --color-link on --color-background',
	)
	expect(result.stderr).toContain('matched a pair that now passes')
})

it('reads the theme of the site --root names', async () => {
	write('site/src/theme/theme.css', theme('#9f5a26'))
	write('other/src/theme/theme.css', theme('#e59254'))
	const result = await run('--root', '../other')
	expect(result.status).toBe(1)
	expect(result.stderr).toContain(
		'  - ../other/src/theme/theme.css: light --color-link on --color-background: 2.45:1, below 4.5:1',
	)
})
