import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterEach, beforeEach, expect, it } from 'vitest'

const script = fileURLToPath(new URL('./check-sprint-status.ts', import.meta.url))
const DIR = '_bmad-output/implementation-artifacts'

let root: string

const write = (file: string, content: string) => {
	mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
	writeFileSync(path.join(root, file), content)
}

const run = (cwd = root) =>
	spawnSync(process.execPath, ['--experimental-strip-types', script], { cwd, encoding: 'utf8' })

const sprintStatus = (story: string) =>
	[
		'development_status:',
		'  epic-6: in-progress',
		'  6-16-release-gates: in-progress',
		`  6-17-site-guards: ${story}`,
		'',
	].join('\n')

beforeEach(() => {
	root = mkdtempSync(path.join(tmpdir(), 'sprint-status-'))
	write(`${DIR}/spec-6-16-release-gates.md`, "---\ntitle: 'x'\nstatus: 'in-progress'\n---\n")
	write(`${DIR}/spec-6-17-site-guards.md`, "---\ntitle: 'x'\nstatus: 'in-progress'\n---\n")
	write(`${DIR}/spec-refresh-readme.md`, "---\ntitle: 'x'\nstatus: 'done'\n---\n")
})

afterEach(() => {
	rmSync(root, { recursive: true, force: true })
})

it('passes the repository, having read its keys and specs', () => {
	const result = spawnSync(process.execPath, ['--experimental-strip-types', script], {
		encoding: 'utf8',
	})
	expect(result.status, result.stderr).toBe(0)
	const [, keys, specs] = /OK \((\d+) keys, (\d+) specs\)/.exec(result.stdout) ?? []
	expect(Number(keys)).toBeGreaterThan(0)
	expect(Number(specs)).toBeGreaterThan(0)
})

it('fails a key whose status differs from its spec, naming both, and skips a freeform spec', () => {
	write(`${DIR}/sprint-status.yaml`, sprintStatus('in-progress'))
	const passed = run()
	expect(passed.status, passed.stderr).toBe(0)
	expect(passed.stdout).toContain('(3 keys, 2 specs)')

	write(`${DIR}/sprint-status.yaml`, sprintStatus('backlog'))
	const failed = run()
	expect(failed.status).toBe(1)
	expect(failed.stderr).toContain(
		'spec-6-17-site-guards.md is "in-progress", key 6-17-site-guards is "backlog"',
	)
	expect(failed.stderr).not.toContain('6-16-release-gates')
	expect(failed.stderr).not.toContain('refresh-readme')
})

it('fails without sprint-status.yaml', () => {
	const result = run()
	expect(result.status).toBe(1)
	expect(result.stderr).toContain('check:sprint-status FAILED')
})
