import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterEach, beforeEach, expect, it } from 'vitest'

import { badgesFor, renderBadge } from './generate-badges.ts'

const script = fileURLToPath(new URL('./generate-badges.ts', import.meta.url))

const MANIFEST = {
	version: '0.7.1',
	license: 'MIT',
	engines: { node: '>=24' },
	peerDependencies: { astro: '^7.1.1' },
}

let root: string

const run = (...args: string[]) =>
	spawnSync(process.execPath, ['--experimental-strip-types', script, ...args], {
		cwd: root,
		encoding: 'utf8',
	})

beforeEach(() => {
	root = mkdtempSync(path.join(tmpdir(), 'badges-'))
	mkdirSync(path.join(root, 'packages/core'), { recursive: true })
	writeFileSync(path.join(root, 'packages/core/package.json'), JSON.stringify(MANIFEST))
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

it('takes every badge value from the core manifest', () => {
	expect(badgesFor(MANIFEST).map(({ label, message }) => `${label} ${message}`)).toEqual([
		'npm 0.7.1',
		'Node >=24',
		'Astro ^7.1.1',
		'License MIT',
	])
})

it('escapes the message and names it for screen readers', () => {
	const svg = renderBadge({ file: 'x.svg', label: 'Node', message: '>=24', color: '#000' })
	expect(svg).toContain('aria-label="Node: &gt;=24"')
	expect(svg).not.toContain('>=24<')
})

it('writes the badges, then --check passes until the manifest changes', () => {
	expect(run().status).toBe(0)
	expect(readFileSync(path.join(root, '.github/assets/badge-npm.svg'), 'utf8')).toContain('0.7.1')
	expect(run('--check').status).toBe(0)

	writeFileSync(
		path.join(root, 'packages/core/package.json'),
		JSON.stringify({ ...MANIFEST, version: '0.7.2' }),
	)
	const stale = run('--check')
	expect(stale.status).toBe(1)
	expect(stale.stderr).toContain('badge-npm.svg out of date')
})

it('fails on a value the manifest lacks', () => {
	writeFileSync(
		path.join(root, 'packages/core/package.json'),
		JSON.stringify({ version: '1.0.0' }),
	)
	const result = run()
	expect(result.status).toBe(1)
	expect(result.stderr).toContain('badge-node.svg')
})
