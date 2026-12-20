import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterAll, describe, expect, it } from 'vitest'

import { parseScopes, parseTypes } from '../packages/core/src/lib/commit-message.ts'
import { identityViolations } from './check-commit-msg.ts'
import { denylistFingerprint, FINGERPRINT_FILE, parseDenylist } from './lib/identity.ts'

// samples are assembled from parts, so this file does not trip the gate it tests
const OWNER = ['Acme', 'Owner'].join(' ')
const LEAKED_URL = ['https:', '', 'owner-site.dev', 'about'].join('/')

const CORE_RULE = '../packages/core/src/lib/commit-message.ts'

describe('the rule of this repository', () => {
	it('reads non-empty kebab-case type and scope lists from the real AGENTS.md', () => {
		const agentsMd = readFileSync(new URL('../AGENTS.md', import.meta.url), 'utf8')
		for (const list of [parseTypes(agentsMd), parseScopes(agentsMd)]) {
			expect(list.length).toBeGreaterThan(0)
			for (const item of list) expect(item).toMatch(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
		}
	})

	// one rule for the repository and the sites: the script adds only the identity checks
	it("imports the core's rule and keeps no copy of it", () => {
		const script = readFileSync(new URL('./check-commit-msg.ts', import.meta.url), 'utf8')
		expect(script).toContain(`from '${CORE_RULE}'`)
		for (const name of ['HEADER', 'GIT_GENERATED', 'AI_TOOL', 'TRAILER', 'MADE_WITH'])
			expect(script, name).not.toMatch(new RegExp(`\\bconst ${name}\\b`))
		for (const name of ['checkCommitMessage', 'parseList', 'madeWithTool', 'headerViolations'])
			expect(script, name).not.toMatch(new RegExp(`\\bfunction ${name}\\b`))
	})
})

describe('identityViolations', () => {
	it('flags owner strings and pattern leaks by line, past comments and the scissors line', () => {
		const message = [
			'chore: x',
			'',
			`made for ${OWNER.toLowerCase()}`,
			`# ${OWNER} in a comment`,
			`see ${LEAKED_URL}`,
			'# ------------------------ >8 ------------------------',
			OWNER,
		].join('\n')
		expect(identityViolations(message, { entries: [OWNER], allowed: [] })).toEqual([
			'line 3 leaks identity (denylist entry #1)',
			'line 5 leaks identity (domain)',
		])
	})

	it('flags a local path by line without repeating it', () => {
		const path = ['', 'Users', 'someone', 'notes'].join('/')
		expect(
			identityViolations(`chore: x\n\nfrom ${path}`, { entries: [OWNER], allowed: [] }),
		).toEqual(['line 3 leaks a local path'])
	})

	it('passes a clean message and fails closed without a denylist in CI', () => {
		expect(
			identityViolations('chore: x\n\nSee https://example.com/a', {
				entries: [OWNER],
				allowed: [],
			}),
		).toEqual([])
		const none = { entries: [], allowed: [] }
		expect(identityViolations('chore: x', none, { ci: true })).toHaveLength(1)
	})

	it('checks only the generic patterns without a denylist outside CI', () => {
		const none = { entries: [], allowed: [] }
		expect(identityViolations(`chore: x\n\nThanks ${OWNER}.`, none, { ci: false })).toEqual([])
		expect(identityViolations(`chore: x\n\nSee ${LEAKED_URL}`, none, { ci: false })).toEqual([
			'line 3 leaks identity (domain)',
		])
	})
})

describe('check-commit-msg CLI', () => {
	const script = fileURLToPath(new URL('./check-commit-msg.ts', import.meta.url))
	const dir = mkdtempSync(join(tmpdir(), 'check-commit-msg-'))
	afterAll(() => rmSync(dir, { recursive: true, force: true }))
	const env = (denylist: string, ci = false) => {
		const vars: NodeJS.ProcessEnv = { ...process.env, IDENTITY_DENYLIST: denylist }
		delete vars.CI
		delete vars.IDENTITY_FORK_PR
		return ci ? { ...vars, CI: 'true' } : vars
	}
	// the gate reads the committed fingerprint from cwd, the repository root
	const recordFingerprint = (cwd: string, denylist: string) => {
		mkdirSync(join(cwd, 'scripts'), { recursive: true })
		writeFileSync(
			join(cwd, FINGERPRINT_FILE),
			`${denylistFingerprint(parseDenylist(denylist))}\n`,
		)
	}
	const run = (message: string, denylist = OWNER, { ci = false } = {}) => {
		const file = join(dir, 'COMMIT_EDITMSG')
		writeFileSync(file, message)
		recordFingerprint(dir, OWNER)
		return spawnSync(process.execPath, ['--experimental-strip-types', script, file], {
			cwd: dir,
			env: env(denylist, ci),
			encoding: 'utf8',
		})
	}
	const git = (repo: string, ...args: string[]) =>
		spawnSync('git', args, { cwd: repo, encoding: 'utf8' }).stdout.trim()
	const repoWith = (...messages: string[]) => {
		const repo = mkdtempSync(join(dir, 'repo-'))
		git(repo, 'init', '-q')
		for (const message of ['chore: base', ...messages])
			git(
				repo,
				'-c',
				'user.name=t',
				'-c',
				'user.email=t@x.dev',
				'-c',
				'core.hooksPath=/dev/null',
				'commit',
				'-q',
				'--allow-empty',
				'--cleanup=verbatim',
				'-m',
				message,
			)
		return repo
	}
	const runRange = (repo: string, range: string) => {
		recordFingerprint(repo, OWNER)
		return spawnSync(
			process.execPath,
			['--experimental-strip-types', script, '--range', range],
			{
				cwd: repo,
				env: env(OWNER),
				encoding: 'utf8',
			},
		)
	}

	it('exits 1 on a leaked owner string or URL without printing it', () => {
		for (const message of [`chore: x\n\nThanks ${OWNER}.\n`, `fix: x\n\nSee ${LEAKED_URL}\n`]) {
			const leaked = run(message)
			expect(leaked.status).toBe(1)
			expect(leaked.stderr).toContain('line 3 leaks identity')
			expect(leaked.stderr).not.toContain(OWNER)
			expect(leaked.stderr).not.toContain(LEAKED_URL)
		}
	})

	it('exits 1 in CI with a hint when no owner denylist is given', () => {
		const missing = run('chore: x\n', '', { ci: true })
		expect(missing.status).toBe(1)
		expect(missing.stderr).toContain('owner denylist is missing')
	})

	it('passes outside CI without a denylist, warning, and still fails on a pattern leak', () => {
		const clean = run('chore: x\n', '')
		expect(clean.status).toBe(0)
		expect(clean.stderr).toContain('commit-msg WARNING')
		expect(clean.stderr).toContain('.identity-denylist')
		const leaked = run(`fix: x\n\nSee ${LEAKED_URL}\n`, '')
		expect(leaked.status).toBe(1)
		expect(leaked.stderr).toContain('line 3 leaks identity')
	})

	it('names a leaking commit of a --range by its hash only', () => {
		const repo = repoWith(`feat(ui): thanks ${OWNER}`)
		const failed = runRange(repo, 'HEAD~1..HEAD')
		expect(failed.status).toBe(1)
		expect(failed.stderr).toMatch(/[0-9a-f]{7}: line 1 leaks identity/)
		expect(failed.stderr).not.toContain(OWNER)
	})

	it('prints only the leak of a message that also breaks another rule', () => {
		const message = `feat(ui):x thanks ${OWNER}`
		const file = run(`${message}\n`)
		const range = runRange(repoWith(message), 'HEAD~1..HEAD')
		for (const result of [file, range]) {
			expect(result.status).toBe(1)
			expect(result.stderr).toContain('leaks identity')
			expect(result.stderr).not.toContain(OWNER)
		}
	})

	it('exits 1 with the reason for an unlisted scope or an AI co-author', () => {
		const scope = run('feat(gallery): x\n')
		expect(scope.status).toBe(1)
		expect(scope.stderr).toContain('scope "gallery" is not allowed')
		const coAuthor = run('chore: x\n\nCo-authored-by: Codex <codex@openai.com>\n')
		expect(coAuthor.status).toBe(1)
		expect(coAuthor.stderr).toContain('AI attribution is not allowed')
	})

	it('exits 1 for an unlisted type or a malformed header', () => {
		const type = run('wip(ui): x\n')
		expect(type.status).toBe(1)
		expect(type.stderr).toContain('type "wip" is not allowed')
		expect(run('feat(ui):x\n').status).toBe(1)
	})

	it('exits 0 for a valid message', () => {
		expect(run('chore: x\n').status).toBe(0)
	})

	it('checks every commit of a --range and names the offending one', () => {
		const repo = repoWith('feat(ui): good', 'wip(ui): bad', 'fix: x\n\nAssisted-by: Claude')
		const base = git(repo, 'rev-list', '--max-parents=0', 'HEAD')
		const failed = runRange(repo, `${base}..HEAD`)
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('wip(ui): bad: type "wip" is not allowed')
		expect(failed.stderr).toContain('AI attribution is not allowed: "Assisted-by: Claude"')
		expect(failed.stderr).not.toContain('chore: base')
		expect(runRange(repo, 'HEAD~3..HEAD~2').status).toBe(0)
		expect(runRange(repo, `${base}...HEAD`).status).not.toBe(0)
	})

	it('reads a stored commit whole in --range mode, past a scissors line and # lines', () => {
		const repo = repoWith(
			'feat(ui): x\n\n# ------------------------ >8 ------------------------\nCo-authored-by: Claude <noreply@anthropic.com>',
		)
		const failed = runRange(repo, 'HEAD~1..HEAD')
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('AI attribution is not allowed')
	})

	it('finds a leak in a stored # line and past the scissors line in --range mode', () => {
		const repo = repoWith(
			`feat(ui): x\n\n# by ${OWNER}`,
			`feat(ui): y\n\n# ------------------------ >8 ------------------------\n${OWNER}`,
		)
		const failed = runRange(repo, 'HEAD~2..HEAD')
		expect(failed.status).toBe(1)
		expect(failed.stderr).toMatch(/[0-9a-f]{7}: line 3 leaks identity/)
		expect(failed.stderr).toMatch(/[0-9a-f]{7}: line 4 leaks identity/)
		expect(failed.stderr).not.toContain(OWNER)
	})

	it('runs from the husky hook with the denylist given only in .env', () => {
		const hook = fileURLToPath(new URL('../.husky/commit-msg', import.meta.url))
		const site = mkdtempSync(join(dir, 'hook-'))
		// copies, not a symlink: the entry guard compares the script path with its resolved URL
		for (const file of [
			'AGENTS.md',
			'scripts/check-commit-msg.ts',
			'scripts/lib/cli.ts',
			'scripts/lib/identity.ts',
			'scripts/lib/local-paths.ts',
			'scripts/lib/png-text.ts',
			CORE_RULE.slice('../'.length),
		])
			cpSync(fileURLToPath(new URL(`../${file}`, import.meta.url)), join(site, file))
		writeFileSync(join(site, '.env'), `IDENTITY_DENYLIST=${OWNER}\n`)
		recordFingerprint(site, OWNER)
		const hookEnv = { ...process.env }
		delete hookEnv.IDENTITY_DENYLIST
		const commit = (message: string) => {
			writeFileSync(join(site, 'COMMIT_EDITMSG'), message)
			return spawnSync('sh', [hook, 'COMMIT_EDITMSG'], {
				cwd: site,
				env: hookEnv,
				encoding: 'utf8',
			})
		}
		expect(commit('chore: x\n').status).toBe(0)
		const leaked = commit(`chore: x\n\nThanks ${OWNER}.\n`)
		expect(leaked.status).toBe(1)
		expect(leaked.stderr).toContain('line 3 leaks identity')
	})
	it('fails a list that differs from the committed fingerprint, never printing it', () => {
		const stale = run('chore: x\n', `${OWNER}\nanother\n`)
		expect(stale.status).toBe(1)
		expect(stale.stderr).toContain('local list is stale')
		expect(stale.stderr).not.toContain(OWNER)
		const secret = run('chore: x\n', `${OWNER}\nanother\n`, { ci: true })
		expect(secret.status).toBe(1)
		expect(secret.stderr).toContain('IDENTITY_DENYLIST secret is stale')
	})

	it('checks only the patterns in the CI of a pull request from a fork, with a warning', () => {
		const forkEnv = (denylist: string) => ({ ...env(denylist, true), IDENTITY_FORK_PR: 'true' })
		const file = join(dir, 'COMMIT_EDITMSG')
		const fork = (message: string) => {
			writeFileSync(file, message)
			return spawnSync(process.execPath, ['--experimental-strip-types', script, file], {
				cwd: dir,
				env: forkEnv(''),
				encoding: 'utf8',
			})
		}
		const clean = fork(`chore: x\n\nThanks ${OWNER}.\n`)
		expect(clean.status).toBe(0)
		expect(clean.stderr).toContain('comes from a fork')
		const leaked = fork(`fix: x\n\nSee ${LEAKED_URL}\n`)
		expect(leaked.status).toBe(1)
		expect(leaked.stderr).toContain('line 3 leaks identity')
	})
})
