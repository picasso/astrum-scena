import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterEach, beforeEach, expect, it } from 'vitest'

const script = fileURLToPath(new URL('./check-deferred-work.ts', import.meta.url))
const DIR = '_bmad-output/implementation-artifacts'

let root: string

const write = (file: string, content: string) => {
	mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
	writeFileSync(path.join(root, file), content)
}

const run = () =>
	spawnSync(process.execPath, ['--experimental-strip-types', script], {
		cwd: root,
		encoding: 'utf8',
	})

const epics = (link: string) =>
	[
		'## Epic 6: Core',
		'',
		'### Story 6.16: Release gates',
		'',
		`- [ ] Forks follow the policy${link}.`,
		'',
	].join('\n')

beforeEach(() => {
	root = mkdtempSync(path.join(tmpdir(), 'deferred-work-'))
	write(`${DIR}/sprint-status.yaml`, 'development_status:\n  6-16-release-gates: in-progress\n')
	write(
		`${DIR}/deferred-work.md`,
		[
			'# Deferred Work',
			'',
			'- source_spec: `_bmad-output/implementation-artifacts/spec-6-9c-publication.md`',
			'  summary: forks lack the secret',
			'  target: story 6-16-release-gates',
			'',
		].join('\n'),
	)
	write(
		`${DIR}/deferred-work-history.md`,
		[
			'# Deferred Work History',
			'',
			'- source_spec: `_bmad-output/implementation-artifacts/spec-6-2a-core-skeleton-and-leak-gate.md`',
			'  summary: PR text is not scanned',
			'  closed_by: spec-6-16-release-gates.md',
			'',
		].join('\n'),
	)
})

afterEach(() => {
	rmSync(root, { recursive: true, force: true })
})

it('passes the repository, having read its open and closed entries', () => {
	const result = spawnSync(process.execPath, ['--experimental-strip-types', script], {
		encoding: 'utf8',
	})
	expect(result.status, result.stderr).toBe(0)
	const [, open, closed] =
		/OK \((\d+) open entries, (\d+) closed entries\)/.exec(result.stdout) ?? []
	expect(Number(open)).toBeGreaterThan(0)
	expect(Number(closed)).toBeGreaterThan(0)
})

it('fails an entry whose target story lost its deferred-work link in epics.md', () => {
	write(
		'_bmad-output/planning-artifacts/epics.md',
		epics(' (deferred-work: spec-6-9c-publication.md)'),
	)
	const passed = run()
	expect(passed.status, passed.stderr).toBe(0)
	expect(passed.stdout).toContain('(1 open entries, 1 closed entries)')

	write('_bmad-output/planning-artifacts/epics.md', epics(''))
	const failed = run()
	expect(failed.status).toBe(1)
	expect(failed.stderr).toContain(`check:deferred-work FAILED: ${DIR}/deferred-work.md`)
	expect(failed.stderr).toContain(
		'line 3 (spec-6-9c-publication.md): story 6-16-release-gates in epics.md has no criterion with (deferred-work: spec-6-9c-publication.md)',
	)
})

it('fails a history entry that is neither closed nor wontfix', () => {
	write(
		'_bmad-output/planning-artifacts/epics.md',
		epics(' (deferred-work: spec-6-9c-publication.md)'),
	)
	write(
		`${DIR}/deferred-work-history.md`,
		'- source_spec: `x/spec-6-2a-core-skeleton-and-leak-gate.md`\n  target: triage\n',
	)
	const result = run()
	expect(result.status).toBe(1)
	expect(result.stderr).toContain(`check:deferred-work FAILED: ${DIR}/deferred-work-history.md`)
	expect(result.stderr).toContain(
		'line 1 (spec-6-2a-core-skeleton-and-leak-gate.md): neither closed_by',
	)
})

it('fails without epics.md', () => {
	const result = run()
	expect(result.status).toBe(1)
	expect(result.stderr).toContain('check:deferred-work FAILED')
})
