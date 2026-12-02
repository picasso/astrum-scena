import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterAll, describe, expect, it } from 'vitest'

import { prTextViolations } from './check-pr-text.ts'
import { denylistFingerprint, FINGERPRINT_FILE, parseDenylist } from './lib/identity.ts'

// samples are assembled from parts, so this file does not trip the gate it tests
const OWNER = ['Acme', 'Owner'].join(' ')
const LEAKED_URL = ['https:', '', 'owner-site.dev', 'about'].join('/')
const LOCAL_PATH = ['', 'Users', 'someone', 'site'].join('/')
const DENYLIST = { entries: [OWNER], allowed: [] }
const CLEAN = {
	title: 'feat(ui): add a gallery',
	body: '## Summary\n\nA gallery.',
	branch: 'feat/6-1-x',
}

describe('prTextViolations', () => {
	it('passes clean text', () => {
		expect(prTextViolations(CLEAN, DENYLIST, { ci: true })).toEqual([])
	})

	it('names the field and the line of each leak, never the text', () => {
		const violations = prTextViolations(
			{
				title: `feat: thanks ${OWNER}`,
				body: `## Summary\n\nSee ${LEAKED_URL}\nfrom ${LOCAL_PATH}`,
				branch: `feat/${'ab'.repeat(16)}`,
			},
			DENYLIST,
			{ ci: true },
		)
		expect(violations).toEqual([
			'PR title: line 1 leaks identity (denylist entry #1)',
			'PR body: line 3 leaks identity (domain)',
			'PR body: line 4 leaks a local path',
			'PR branch: line 1 leaks identity (hex-id)',
		])
		expect(violations.join('\n')).not.toMatch(/acme|owner-site|someone/i)
	})

	it('checks `#` lines of the body, which are Markdown headings, not comments', () => {
		expect(
			prTextViolations({ ...CLEAN, body: `# By ${OWNER}` }, DENYLIST, { ci: true }),
		).toEqual(['PR body: line 1 leaks identity (denylist entry #1)'])
	})

	it('fails without the list where it is required, else checks the patterns only', () => {
		const none = { entries: [], allowed: [] }
		expect(prTextViolations(CLEAN, none, { ci: true })).toHaveLength(1)
		expect(prTextViolations({ ...CLEAN, title: `by ${OWNER}` }, none, { ci: false })).toEqual(
			[],
		)
		expect(prTextViolations({ ...CLEAN, body: LEAKED_URL }, none, { ci: false })).toEqual([
			'PR body: line 1 leaks identity (domain)',
		])
	})
})

describe('check-pr-text CLI', () => {
	const script = fileURLToPath(new URL('./check-pr-text.ts', import.meta.url))
	const dir = mkdtempSync(join(tmpdir(), 'check-pr-text-'))
	afterAll(() => rmSync(dir, { recursive: true, force: true }))
	mkdirSync(join(dir, 'scripts'))
	writeFileSync(join(dir, FINGERPRINT_FILE), `${denylistFingerprint(parseDenylist(OWNER))}\n`)

	const run = (
		text: Partial<typeof CLEAN>,
		denylist: string,
		{ ci = true, fork = false, event }: { ci?: boolean; fork?: boolean; event?: unknown } = {},
	) => {
		const env: NodeJS.ProcessEnv = { ...process.env, IDENTITY_DENYLIST: denylist }
		for (const name of [
			'CI',
			'IDENTITY_FORK_PR',
			'PR_TITLE',
			'PR_BODY',
			'PR_BRANCH',
			'GITHUB_EVENT_PATH',
		])
			delete env[name]
		if (event !== undefined) {
			env.GITHUB_EVENT_PATH = join(dir, 'event.json')
			writeFileSync(env.GITHUB_EVENT_PATH, JSON.stringify(event))
		}
		if (ci) env.CI = 'true'
		if (fork) env.IDENTITY_FORK_PR = 'true'
		if (text.title !== undefined) env.PR_TITLE = text.title
		if (text.body !== undefined) env.PR_BODY = text.body
		if (text.branch !== undefined) env.PR_BRANCH = text.branch
		return spawnSync(process.execPath, ['--experimental-strip-types', script], {
			cwd: dir,
			env,
			encoding: 'utf8',
		})
	}

	it('passes a clean pull request, an empty body included', () => {
		expect(run(CLEAN, OWNER).status).toBe(0)
		expect(run({ ...CLEAN, body: '' }, OWNER).status).toBe(0)
	})

	it('exits 1 on a leak in the body, naming field and line only', () => {
		const result = run({ ...CLEAN, body: `ok\n\nby ${OWNER}` }, OWNER)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('PR body: line 3 leaks identity (denylist entry #1)')
		expect(result.stderr).not.toMatch(/acme/i)
	})

	const pullRequest = (text: typeof CLEAN) => ({
		action: 'edited',
		pull_request: { title: text.title, body: text.body, head: { ref: text.branch } },
	})

	it('reads the pull request from the event file in CI, not from env', () => {
		const leaked = run(CLEAN, OWNER, {
			event: pullRequest({ ...CLEAN, branch: `feat/${OWNER.replace(' ', '-')}-${OWNER}` }),
		})
		expect(leaked.status).toBe(1)
		expect(leaked.stderr).toContain('PR branch: line 1 leaks identity (denylist entry #1)')
		expect(leaked.stderr).not.toMatch(/acme/i)
		const clean = run({ ...CLEAN, body: `by ${OWNER}` }, OWNER, { event: pullRequest(CLEAN) })
		expect(clean.status).toBe(0)
		const nullBody = { pull_request: { title: 'x', body: null, head: { ref: 'feat/x' } } }
		expect(run({}, OWNER, { event: nullBody }).status).toBe(0)
	})

	it('checks the body read from the event file, naming its line only', () => {
		const result = run(CLEAN, OWNER, {
			event: pullRequest({ ...CLEAN, body: `## Summary\n\nThanks ${OWNER}.` }),
		})
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('PR body: line 3 leaks identity (denylist entry #1)')
		expect(result.stderr).not.toMatch(/acme/i)
	})

	it('fails on an event without a pull request', () => {
		const result = run({}, OWNER, { event: { action: 'push' } })
		expect(result.status).not.toBe(0)
		expect(result.stderr).toContain('has no pull_request')
	})

	it('fails on an empty title or branch, from env or from the event', () => {
		for (const result of [
			run({ ...CLEAN, title: '' }, OWNER),
			run({ ...CLEAN, branch: ' ' }, OWNER),
			run({}, OWNER, { event: pullRequest({ ...CLEAN, title: '' }) }),
		]) {
			expect(result.status).not.toBe(0)
			expect(result.stderr).toMatch(/the pull request (title|branch) is empty/)
		}
	})

	it('fails when a field is not handed over', () => {
		const result = run({ title: CLEAN.title, body: CLEAN.body }, OWNER)
		expect(result.status).not.toBe(0)
		expect(result.stderr).toContain('unset: PR_BRANCH')
	})

	it('fails in CI without the list, and on a stale secret', () => {
		expect(run(CLEAN, '').stderr).toContain('owner denylist is missing or empty')
		expect(run(CLEAN, '').status).toBe(1)
		const stale = run(CLEAN, `${OWNER}\nanother`)
		expect(stale.status).toBe(1)
		expect(stale.stderr).toContain('IDENTITY_DENYLIST secret is stale')
	})

	it('checks only the patterns in a pull request from a fork, with a warning', () => {
		const clean = run({ ...CLEAN, title: `by ${OWNER}` }, '', { fork: true })
		expect(clean.status).toBe(0)
		expect(clean.stderr).toContain('comes from a fork')
		const leaked = run({ ...CLEAN, body: LEAKED_URL }, '', { fork: true })
		expect(leaked.status).toBe(1)
		expect(leaked.stderr).toContain('PR body: line 1 leaks identity (domain)')
	})
})
