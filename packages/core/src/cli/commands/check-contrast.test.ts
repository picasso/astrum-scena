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

it('names the pairs of the optional tokens the theme sets', async () => {
	const withToken = (color: string) =>
		theme('#9f5a26').replace(
			'@theme {',
			`@theme {\n\t--color-footer-link: ${color};\n\t--color-footer-link-hover: #ffffff;`,
		)
	write(
		'site/src/theme/theme.css',
		withToken('#ffffff').replace(
			"[data-theme='light'] {",
			"[data-theme='light'] {\n\t--color-footer-link: #000000;\n\t--color-footer-link-hover: #000000;",
		),
	)
	const passed = await run()
	expect(passed.status, passed.stderr).toBe(0)
	expect(passed.stdout).toContain(
		'check contrast OK (10 pairs: 3 in dark and light of src/theme/theme.css, and those the theme adds: --color-footer-link on --color-surface, --color-footer-link-hover on --color-surface)',
	)

	write('site/src/theme/theme.css', withToken('#363636'))
	const failed = await run()
	expect(failed.status).toBe(1)
	expect(failed.stderr).toContain(
		'  - src/theme/theme.css: dark --color-footer-link on --color-surface: 1.00:1, below 4.5:1',
	)
})

it('fails a button whose one color of its own does not read with the default other', async () => {
	write(
		'site/src/theme/theme.css',
		theme('#9f5a26').replace(
			'@theme {',
			'@theme {\n\t--color-shade: #000000;\n\t--color-paper: #ffffff;\n\t--cf-button-bg: #fb8f3d;',
		),
	)
	const result = await run()
	expect(result.status).toBe(1)
	expect(result.stderr).toContain(
		'  - src/theme/theme.css: dark --color-paper on --cf-button-bg: 2.30:1, below 4.5:1',
	)
})

const acceptedIn = (themes: string[], text: string, background: string) =>
	`schemaVersion: 1
findings:
${themes
	.map(
		(name) => `    - check: contrast
      theme: ${name}
      text: ${text}
      background: ${background}
      reason: an owner decision of this fixture
`,
	)
	.join('')}`

it('accepts a pair on a shaded background by its two tokens', async () => {
	write(
		'site/src/theme/theme.css',
		theme('#9f5a26').replace(
			'@theme {',
			'@theme {\n\t--color-shade: #000000;\n\t--color-hero-heading: #777777;',
		),
	)
	write(
		'site/accepted-findings.yaml',
		acceptedIn(['dark', 'light'], '--color-hero-heading', '--color-surface'),
	)
	const result = await run()
	expect(result.status, result.stderr).toBe(0)
	expect(result.stdout).toContain(
		'accepted: dark --color-hero-heading on --color-surface with 30% --color-shade',
	)
})

it('keeps a record of the button that only its hover still needs', async () => {
	write(
		'site/src/theme/theme.css',
		theme('#9f5a26').replace(
			'@theme {',
			'@theme {\n\t--color-shade: #000000;\n\t--cf-button-bg: #777777;\n\t--cf-button-text: #000000;',
		),
	)
	write(
		'site/accepted-findings.yaml',
		acceptedIn(['dark', 'light'], '--cf-button-text', '--cf-button-bg'),
	)
	const result = await run()
	expect(result.status, result.stderr).toBe(0)
	expect(result.stderr).not.toContain('now passes')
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

it('holds the menu button to 3:1 on its backing and warns of a record it does not need', async () => {
	const button = (backing: string) =>
		theme('#9f5a26').replace(
			'@theme {',
			`@theme {\n\t--color-menu-button: #ffffff;\n\t--color-menu-button-bg: ${backing};`,
		)
	write(
		'site/accepted-findings.yaml',
		acceptedIn(['light'], '--color-menu-button', '--color-menu-button-bg'),
	)
	// 3.31:1 over the white page of the light theme, below what text needs
	write('site/src/theme/theme.css', button('#21658f'))
	const passed = await run()
	expect(passed.status, passed.stderr).toBe(0)
	expect(passed.stdout).toContain(
		'--color-menu-button on --color-menu-button-bg at 70% opacity over --color-background',
	)
	expect(passed.stderr).toContain('matched a pair that now passes')

	write('site/src/theme/theme.css', button('#4a86ab'))
	const accepted = await run()
	expect(accepted.status, accepted.stderr).toBe(0)
	expect(accepted.stdout).toContain(
		'accepted: light --color-menu-button on --color-menu-button-bg',
	)

	rmSync(path.join(root, 'site/accepted-findings.yaml'))
	const failed = await run()
	expect(failed.status).toBe(1)
	expect(failed.stderr).toContain(
		'light --color-menu-button on --color-menu-button-bg at 70% opacity over --color-background: 2.48:1, below 3:1',
	)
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
