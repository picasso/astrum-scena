import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterEach, beforeEach, expect, it } from 'vitest'

const script = fileURLToPath(new URL('./release-check.ts', import.meta.url))

let root: string

const write = (file: string, content: string) => {
	mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
	writeFileSync(path.join(root, file), content)
}

const git = (...args: string[]) =>
	execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

// each stubbed gate logs its name and arguments and fails when FAIL names it
const STEP = `import { appendFileSync } from 'node:fs'
const [name, ...args] = process.argv.slice(2)
appendFileSync('steps.log', [name, ...args].join(' ') + '\\n')
process.exitCode = process.env.FAIL === name ? 1 : 0
`

const packageJson = (version: string) =>
	JSON.stringify({
		name: 'fixture',
		version,
		private: true,
		type: 'module',
		scripts: {
			'check:api-breaking': 'node step.mjs api-breaking',
			'check:upgrading': 'node step.mjs upgrading',
			'check:identity': 'node step.mjs identity',
		},
	})

const run = (fail?: string) =>
	spawnSync(process.execPath, ['--experimental-strip-types', script], {
		cwd: root,
		encoding: 'utf8',
		env: { ...process.env, FAIL: fail ?? '' },
	})

const commit = (message: string) => {
	git('add', '.')
	git(
		'-c',
		'core.hooksPath=/dev/null',
		'-c',
		'commit.gpgsign=false',
		'-c',
		'user.name=t',
		'-c',
		'user.email=t@example.com',
		'commit',
		'-q',
		'-m',
		message,
	)
}

const steps = () => readFileSync(path.join(root, 'steps.log'), 'utf8').trim().split('\n')

beforeEach(() => {
	root = mkdtempSync(path.join(tmpdir(), 'release-check-'))
	write('step.mjs', STEP)
	write(
		'scripts/check-commit-msg.ts',
		STEP.replace('process.argv.slice(2)', "['commit-msg', ...process.argv.slice(2)]"),
	)
	write('.gitignore', 'steps.log\n')
	write('package.json', packageJson('1.6.15'))
	write('packages/core/package.json', '{ "version": "0.6.15" }\n')
	git('init', '-q', '-b', 'main')
	commit('chore: base')
	git('update-ref', 'refs/remotes/origin/main', 'HEAD')
})

afterEach(() => {
	rmSync(root, { recursive: true, force: true })
})

it('runs every release gate in order when the core is released with its story', () => {
	write('package.json', packageJson('1.6.16'))
	write('packages/core/package.json', '{ "version": "0.6.16" }\n')
	const result = run()
	expect(result.status, result.stderr).toBe(0)
	expect(result.stdout).toContain('package versions OK (core 0.6.16, repository 1.6.16)')
	expect(result.stdout).toContain('release:check OK')
	expect(steps()).toEqual([
		'api-breaking --base origin/main',
		'commit-msg --range origin/main..HEAD',
		'upgrading',
		'identity --require-list',
	])
})

it('stops at the first failing gate', () => {
	const result = run('api-breaking')
	expect(result.status).toBe(1)
	expect(result.stderr).toContain('release:check FAILED at check:api-breaking')
	expect(steps()).toEqual(['api-breaking --base origin/main'])
})

it('fails a core version that is not the story of the repository version, before UPGRADING.md', () => {
	write('packages/core/package.json', '{ "version": "0.6.16" }\n')
	const result = run()
	expect(result.status).toBe(1)
	expect(result.stderr).toContain(
		'is not 0.6.15, the 0.<epic>.<story> of the repository version 1.6.15',
	)
	expect(result.stderr).toContain('release:check FAILED at package versions')
	expect(steps()).toEqual([
		'api-breaking --base origin/main',
		'commit-msg --range origin/main..HEAD',
	])
})

it('fails when the identity gate with the required list fails', () => {
	const result = run('identity')
	expect(result.status).toBe(1)
	expect(result.stderr).toContain('release:check FAILED at check:identity')
	expect(steps().at(-1)).toBe('identity --require-list')
})

it('reads the core version of the merge base, not of HEAD or of origin/main', () => {
	git('checkout', '-q', '-b', 'main-ahead')
	write('packages/core/package.json', '{ "version": "0.6.16" }\n')
	commit('build(core): release elsewhere')
	git('update-ref', 'refs/remotes/origin/main', 'HEAD')
	git('checkout', '-q', 'main')
	write('packages/core/package.json', '{ "version": "0.6.16" }\n')
	write('notes.txt', 'diverged\n')
	commit('build(core): release on the branch')
	const result = run()
	expect(result.status).toBe(1)
	expect(result.stderr).toContain('the core version 0.6.15 → 0.6.16 is not 0.6.15')
	expect(result.stderr).toContain('release:check FAILED at package versions')
})

it('is the release:check script of the root package.json', () => {
	const { scripts } = JSON.parse(
		readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'),
	) as { scripts: Record<string, string> }
	expect(scripts['release:check']).toBe(
		'node --experimental-strip-types scripts/release-check.ts',
	)
})

it('checks the version of a published migrate-wp, naming it, and skips a private one', () => {
	write('package.json', packageJson('1.6.16'))
	write('packages/core/package.json', '{ "version": "0.6.16" }\n')
	write('packages/migrate-wp/package.json', '{ "version": "0.0.0", "private": true }\n')
	const skipped = run()
	expect(skipped.status, skipped.stderr).toBe(0)
	expect(skipped.stdout).toContain('package versions OK (core 0.6.16, repository 1.6.16)')

	write('packages/migrate-wp/package.json', '{ "version": "0.6.15" }\n')
	const failed = run()
	expect(failed.status).toBe(1)
	expect(failed.stderr).toContain('the migrate-wp version (none) → 0.6.15 is not 0.6.16')
	expect(failed.stderr).toContain('release:check FAILED at package versions')

	write('packages/migrate-wp/package.json', '{ "version": "0.6.16" }\n')
	const passed = run()
	expect(passed.status, passed.stderr).toBe(0)
	expect(passed.stdout).toContain(
		'package versions OK (core 0.6.16, migrate-wp 0.6.16, repository 1.6.16)',
	)
})

it('fails a release that bumps the core alone, naming both packages', () => {
	write(
		'packages/migrate-wp/package.json',
		'{ "name": "fixture-migrate-wp", "version": "0.6.15" }\n',
	)
	commit('build: publish migrate-wp')
	git('update-ref', 'refs/remotes/origin/main', 'HEAD')
	write('package.json', packageJson('1.6.16'))
	write('packages/core/package.json', '{ "name": "fixture-core", "version": "0.6.16" }\n')
	const result = run()
	expect(result.status).toBe(1)
	expect(result.stderr).toContain('fixture-core@0.6.16, fixture-migrate-wp@0.6.15')
	expect(result.stderr).toContain('release:check FAILED at package versions')
})
