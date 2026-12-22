import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

// the command `pnpm check:doc-links` runs, started in a throwaway repository
const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as {
	scripts: Record<string, string>
}
const [COMMAND, ...ARGS] = scripts['check:doc-links']!.split(' ').map((part) =>
	part.startsWith('scripts/') ? path.resolve(part) : part,
)

let root: string

beforeEach(() => {
	root = mkdtempSync(path.join(tmpdir(), 'doc-links-'))
	execFileSync('git', ['init', '-q'], { cwd: root })
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const write = (file: string, text: string) => {
	mkdirSync(path.join(root, path.dirname(file)), { recursive: true })
	writeFileSync(path.join(root, file), text)
}

const run = () => spawnSync(COMMAND!, ARGS, { cwd: root, encoding: 'utf8' })

describe('check:doc-links', () => {
	it('passes with the number of links it checked', () => {
		write('docs/a.md', '[b](../packages/core/docs/b.md)\n')
		write('packages/core/docs/b.md', '[a](../../../docs/a.md)\n')
		const result = run()
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain('check:doc-links OK (2 relative links in 2 files)')
	})

	it.each(['docs/a.md', 'packages/core/docs/a.md'])('fails on a broken link in %s', (file) => {
		write(file, 'text\n[b](gone.md)\n')
		const result = run()
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(`${file}:2: gone.md`)
	})

	it('fails on a link to an ignored or a deleted file', () => {
		write('.gitignore', '/build/\n')
		write('build/out.md', 'x\n')
		write('gone.md', 'x\n')
		write('a.md', '[out](build/out.md)\n[gone](gone.md)\n')
		execFileSync('git', ['add', '.'], { cwd: root })
		rmSync(path.join(root, 'gone.md'))
		const result = run()
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('a.md:1: build/out.md')
		expect(result.stderr).toContain('a.md:2: gone.md')
	})

	it('fails when it finds no link at all', () => {
		write('a.md', 'no links\n')
		const result = run()
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('no relative link found in 1 files')
	})
})
