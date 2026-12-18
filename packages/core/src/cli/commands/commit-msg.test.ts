import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { writeSiteConfig } from '../../config/__fixtures__/site-files.ts'
import { runAstrumScena } from '../__fixtures__/index.ts'
import { AGENTS_FILE } from '../install/agents-md.ts'
import { COMMITS_SECTION_TEXT } from './init.ts'

// `astrum-scena commit-msg` on temporary sites: the command reads no site config, so a site is a
// directory with a site.yaml, an AGENTS.md and, for `--range`, a git repository

const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-commit-msg-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

const AGENTS = [
	'# Rules',
	'',
	'## Commits',
	'',
	'- the types: `feat` · `fix` · `chore` — and the scopes: `ui` · `content` —',
	'',
	'## More',
	'',
].join('\n')

let sites = 0
function makeSite(agents: string | null = AGENTS): string {
	const root = writeSiteConfig(path.join(scratch, `site-${++sites}`), 'schemaVersion: 3\n')
	if (agents !== null) writeFileSync(path.join(root, AGENTS_FILE), agents)
	return root
}

// git without the variables of a hook or CI the tests may run under
const GIT_ENV = Object.fromEntries(
	Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
)
function git(root: string, ...args: string[]): string {
	const result = spawnSync(
		'git',
		[
			'-c',
			'core.hooksPath=/dev/null',
			'-c',
			'commit.gpgsign=false',
			'-c',
			'user.name=t',
			'-c',
			'user.email=t@example.com',
			...args,
		],
		{ cwd: root, encoding: 'utf8', env: GIT_ENV },
	)
	expect(result.status, result.stderr).toBe(0)
	return result.stdout.trim()
}
const commit = (root: string, message: string) =>
	git(root, 'commit', '-q', '--allow-empty', '--cleanup=verbatim', '-m', message)

// a repository on main with a base commit, then `messages` on the branch `work`; its base sha
function repoWith(...messages: string[]): { root: string; base: string } {
	const root = makeSite()
	git(root, 'init', '-q', '-b', 'main')
	commit(root, 'chore: base')
	const base = git(root, 'rev-parse', 'HEAD')
	git(root, 'checkout', '-q', '-b', 'work')
	for (const message of messages) commit(root, message)
	return { root, base }
}

const checkFile = (root: string, message: string) => {
	writeFileSync(path.join(root, 'COMMIT_EDITMSG'), message)
	return runAstrumScena(root, ['commit-msg', '--file', 'COMMIT_EDITMSG'])
}
const checkRange = (root: string, range: string) =>
	runAstrumScena(root, ['commit-msg', '--range', range])

describe('astrum-scena commit-msg --file', () => {
	it('passes a listed type and scope', async () => {
		const result = await checkFile(makeSite(), 'feat(ui): add x\n')
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toBe('commit-msg OK (AGENTS.md)\n')
	})

	it('fails on an unlisted type or scope, naming the allowed ones', async () => {
		const root = makeSite()
		const type = await checkFile(root, 'feet(ui): x\n')
		expect(type.status).toBe(1)
		expect(type.stderr).toBe(
			'commit-msg FAIL (AGENTS.md, 1):\n  - type "feet" is not allowed; use one of: feat, fix, chore\n',
		)
		const scope = await checkFile(root, 'feat(foo): x\n')
		expect(scope.status).toBe(1)
		expect(scope.stderr).toContain('scope "foo" is not allowed; use one of: ui, content')
	})

	it('fails on AI attribution, quoting the line', async () => {
		const root = makeSite()
		const trailer = await checkFile(
			root,
			'feat(ui): x\n\nBody.\n\nCo-authored-by: Claude <noreply@anthropic.com>\n',
		)
		expect(trailer.status).toBe(1)
		expect(trailer.stderr).toContain(
			'AI attribution is not allowed: "Co-authored-by: Claude <noreply@anthropic.com>"',
		)
		const generated = await checkFile(root, 'fix: x\n\nGenerated with some tool\n')
		expect(generated.status).toBe(1)
		expect(generated.stderr).toContain('"Generated with" attribution is not allowed')
	})

	it('reads the file from the current directory and skips git comments', async () => {
		const root = makeSite()
		writeFileSync(
			path.join(scratch, 'MSG'),
			'chore: x\n# Co-authored-by: Claude <noreply@anthropic.com>\n',
		)
		const result = await runAstrumScena(scratch, [
			'commit-msg',
			'--root',
			path.relative(scratch, root),
			'--file',
			'MSG',
		])
		expect(result.status, result.stderr).toBe(0)
	})

	it('fails without the lists, naming the file and the format', async () => {
		for (const agents of ['# Rules\n', '## Commits\n\n- the types: `feat` —\n']) {
			const result = await checkFile(makeSite(agents), 'feat(ui): x\n')
			expect(result.status, agents).toBe(1)
			expect(result.stderr).toMatch(
				/^commit-msg FAIL: cannot read commit (types|scopes) from the AGENTS\.md "Commits" section \(expected `(type|scope)` tokens between/,
			)
		}
		const missing = await checkFile(makeSite(null), 'feat(ui): x\n')
		expect(missing.status).toBe(1)
		expect(missing.stderr).toContain('commit-msg FAIL: AGENTS.md: missing')
	})

	it('reads the "Commits" section init writes', async () => {
		const root = makeSite(COMMITS_SECTION_TEXT)
		expect((await checkFile(root, 'feat(content): x\n')).status).toBe(0)
		expect((await checkFile(root, 'revert: x\n')).status).toBe(0)
		expect((await checkFile(root, 'feat(ui): x\n')).status).toBe(1)
	})

	it('takes exactly one of --file and --range', async () => {
		const root = makeSite()
		writeFileSync(path.join(root, 'COMMIT_EDITMSG'), 'feat: x\n')
		for (const args of [[], ['--file', 'COMMIT_EDITMSG', '--range', 'a..b']]) {
			const result = await runAstrumScena(root, ['commit-msg', ...args])
			expect(result.status).toBe(1)
			expect(result.stderr).toContain('give one of --file <path> or --range <base>..<head>')
		}
	})
})

describe('astrum-scena commit-msg --range', () => {
	it('names the one bad commit of three by its short hash and header', async () => {
		const { root, base } = repoWith('feat(ui): good', 'wip(ui): bad', 'fix: fine')
		const result = await checkRange(root, `${base}..HEAD`)
		expect(result.status).toBe(1)
		expect(result.stderr).toMatch(
			/^commit-msg FAIL \(AGENTS\.md, 1\):\n {2}- [0-9a-f]{7} wip\(ui\): bad: type "wip" is not allowed; use one of: feat, fix, chore\n$/,
		)
	})

	it('reports every problem of every commit at once', async () => {
		const { root, base } = repoWith('feet(foo): x', 'fix: y\n\nAssisted-by: Claude', 'chore: z')
		const result = await checkRange(root, `${base}..HEAD`)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('commit-msg FAIL (AGENTS.md, 3):')
		expect(result.stderr).toContain('feet(foo): x: type "feet" is not allowed')
		expect(result.stderr).toContain('feet(foo): x: scope "foo" is not allowed')
		expect(result.stderr).toContain(
			'fix: y: AI attribution is not allowed: "Assisted-by: Claude"',
		)
		expect(result.stderr).not.toContain('chore: base')
	})

	it('passes a merge of main into the branch', async () => {
		const { root, base } = repoWith('feat(ui): one')
		git(root, 'checkout', '-q', 'main')
		commit(root, 'fix(content): on main')
		git(root, 'checkout', '-q', 'work')
		git(root, 'merge', '-q', '--no-ff', '--no-edit', 'main')
		expect(git(root, 'log', '-1', '--format=%s')).toMatch(/^Merge branch 'main'/)
		const result = await checkRange(root, `${base}..HEAD`)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toBe(`commit-msg OK (AGENTS.md, 3 commits of ${base}..HEAD)\n`)
	})

	it('reads a stored message whole, past a scissors line', async () => {
		const { root, base } = repoWith(
			'feat(ui): x\n\n# ------------------------ >8 ------------------------\nCo-authored-by: Claude <noreply@anthropic.com>',
		)
		const result = await checkRange(root, `${base}..HEAD`)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('AI attribution is not allowed')
	})

	it('fails on a range that is not <base>..<head> and on one git cannot read', async () => {
		const { root, base } = repoWith('feat(ui): x')
		const dots = await checkRange(root, `${base}...HEAD`)
		expect(dots.status).toBe(1)
		expect(dots.stderr).toContain('--range expects <base>..<head>')
		const unknown = await checkRange(root, 'nowhere..HEAD')
		expect(unknown.status).toBe(1)
		expect(unknown.stderr).toContain(
			'commit-msg FAIL: git rev-list --reverse nowhere..HEAD failed',
		)
	})
})
