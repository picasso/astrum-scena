import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parse } from 'yaml'

import { R2_ENV_VARS } from '../packages/core/src/cli/images/r2-env.ts'
import { CONSUMER_ENV } from '../packages/core/src/consumer-env.ts'
import { INIT_SITE_ONLY, initPnpmVersion, SUPPORTED_PNPM } from './build-demo-from-pack.ts'
import { CHECK_GROUPS } from './check.ts'

type Step = {
	id?: string
	name?: string
	if?: string
	uses?: string
	run?: string
	env?: Record<string, string>
	with?: Record<string, unknown>
}
type Job = {
	if?: string
	env?: Record<string, string>
	needs?: string | string[]
	uses?: string
	with?: Record<string, unknown>
	secrets?: unknown
	permissions?: Record<string, string>
	concurrency?: Record<string, unknown>
	container?: { image: string }
	'timeout-minutes'?: number
	strategy?: { matrix: Record<string, unknown> }
	steps?: Step[]
}
type Workflow = {
	on: Record<string, unknown>
	jobs: Record<string, Job>
}

const WORKFLOWS = readdirSync(join('.github', 'workflows'))
	.filter((file) => /\.ya?ml$/.test(file))
	.sort()
const text = (file: string): string => readFileSync(join('.github', 'workflows', file), 'utf8')
const workflow = (file: string): Workflow => parse(text(file)) as Workflow
const site = workflow('site.yml')
const steps = (job: string): Step[] => site.jobs[job]!.steps!

const CLOUDFLARE_SECRETS = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']
const PUBLIC_BUILD_ENV = Object.entries(CONSUMER_ENV)
	.filter(([name, { scope }]) => scope === 'public' && name.startsWith('PUBLIC_'))
	.map(([name]) => name)

const PINNED = /^[\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+(\.\d+)*$/

const stepIndex = (job: string, match: (step: Step) => boolean): number => {
	const index = steps(job).findIndex(match)
	if (index < 0) throw new Error(`no such step in ${job}`)
	return index
}

// runs a `run:` script of the workflow with bash, as the runner does
function runScript(script: string, env: Record<string, string>, cwd?: string) {
	const dir = mkdtempSync(join(tmpdir(), 'ci-workflows-'))
	const files = { GITHUB_ENV: join(dir, 'env'), GITHUB_OUTPUT: join(dir, 'output') }
	for (const file of Object.values(files)) writeFileSync(file, '')
	try {
		const result = spawnSync('bash', ['-e', '-c', script], {
			cwd,
			encoding: 'utf8',
			env: { PATH: process.env.PATH ?? '', ...files, ...env },
		})
		return {
			status: result.status,
			stdout: result.stdout,
			githubEnv: readFileSync(files.GITHUB_ENV, 'utf8'),
			output: readFileSync(files.GITHUB_OUTPUT, 'utf8'),
		}
	} finally {
		rmSync(dir, { recursive: true, force: true })
	}
}

// a job condition of the workflow over the contexts it reads, as the runner evaluates it: the
// expression language shares its operators, literals and property access with JavaScript, the run
// is never cancelled here, and a condition without a status function still needs every needed job
// to have succeeded (GitHub's implicit success())
function evaluate(condition: string, scope: Record<string, unknown>): boolean {
	const raw = condition.trim().replace(/^\$\{\{([\s\S]*)\}\}$/, '$1')
	const hasStatusCheck = /(?:success|always|cancelled|failure)\s*\(/.test(raw)
	const expression = raw.replaceAll('cancelled()', 'false')
	if (/[a-z]\(/i.test(expression)) throw new Error(`a function the test cannot run: ${condition}`)
	const matched = Boolean(
		new Function(...Object.keys(scope), `return (${expression})`)(...Object.values(scope)),
	)
	if (!matched || hasStatusCheck) return matched
	const needs = scope.needs as Record<string, { result?: string }> | undefined
	if (!needs) return true
	return Object.values(needs).every((need) => need.result === 'success')
}

const DIST_CHECK = 'pnpm exec astrum-scena dist check $FORM_KEY'

// runs a github-script body as the action does: an async function of its globals
async function runGithubScript(
	script: string,
	github: unknown,
	env: Record<string, string> = {},
	globals: { require?: unknown; fetch?: unknown } = {},
) {
	const outputs: Record<string, unknown> = {}
	const notices: string[] = []
	const summary: string[] = []
	const core = {
		setOutput: (name: string, value: unknown) => (outputs[name] = value),
		notice: (message: string) => notices.push(message),
		summary: {
			buffer: [] as string[],
			addRaw(text: string) {
				this.buffer.push(text)
				return this
			},
			async write() {
				summary.push(...this.buffer.splice(0))
				return this
			},
		},
	}
	const context = {
		sha: 'a'.repeat(40),
		repo: { owner: 'owner', repo: 'repo' },
		serverUrl: 'https://github.example',
		runId: 7,
	}
	const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (
		...args: string[]
	) => (...values: unknown[]) => Promise<unknown>
	await new AsyncFunction('github', 'context', 'core', 'process', 'require', 'fetch', script)(
		github,
		context,
		core,
		{ env },
		globals.require,
		globals.fetch,
	)
	return { outputs, notices, summary }
}

describe('every workflow', () => {
	it.each(WORKFLOWS)('%s passes no secrets: inherit', (file) => {
		expect(text(file)).not.toMatch(/\binherit\b/)
	})

	it.each(WORKFLOWS)('%s pins every external action to a commit SHA with its version', (file) => {
		const refs = [...text(file).matchAll(/^\s*(?:-\s+)?uses:\s*(\S.*)$/gm)].map((m) => m[1]!)
		expect(refs.length).toBeGreaterThan(0)
		for (const ref of refs.filter((ref) => !ref.startsWith('./')))
			expect(ref, `${file}: ${ref}`).toMatch(PINNED)
	})

	it.each(WORKFLOWS)('%s pins every container image by digest', (file) => {
		for (const job of Object.values(workflow(file).jobs))
			if (job.container) expect(job.container.image).toMatch(/@sha256:[0-9a-f]{64}$/)
	})

	// a hung step holds the runner for GitHub's six hours; a job that calls a reusable workflow takes
	// no timeout of its own, the jobs of the called workflow have theirs
	it.each(WORKFLOWS)('%s sets timeout-minutes on every job that runs steps', (file) => {
		const jobs = Object.entries(workflow(file).jobs)
		expect(jobs.length).toBeGreaterThan(0)
		for (const [name, job] of jobs) {
			if (job.uses) {
				expect(job['timeout-minutes'], `${file}: ${name}`).toBeUndefined()
				expect(WORKFLOWS, `${file}: ${name}`).toContain(
					job.uses.replace(/^\.\/\.github\/workflows\//, ''),
				)
				continue
			}
			expect(job['timeout-minutes'], `${file}: ${name}`).toBeGreaterThan(0)
			expect(job['timeout-minutes'], `${file}: ${name}`).toBeLessThanOrEqual(45)
		}
	})

	it.each(WORKFLOWS)('%s runs no command that writes to the bucket', (file) => {
		expect(text(file)).not.toMatch(/images\s+(sync|prune|activate)\b/)
	})
})

describe('site.yml', () => {
	const call = site.on.workflow_call as {
		inputs: Record<string, { type: string; default?: unknown }>
		outputs: Record<string, { value: string }>
		secrets: Record<string, { required: boolean }>
	}

	it('is only a reusable workflow', () => {
		expect(Object.keys(site.on)).toEqual(['workflow_call'])
		expect(Object.keys(call.inputs).sort()).toEqual(
			[
				'deploy',
				'live-checks',
				'node-version-file',
				'public-env',
				'reuse',
				'site-artifact',
			].sort(),
		)
	})

	it('puts no expression into a run script', () => {
		for (const [name, job] of Object.entries(site.jobs))
			for (const step of job.steps ?? []) expect(step.run ?? '', name).not.toContain('${{')
	})

	it('declares each secret by name, none required, and reads no other', () => {
		const declared = [...CLOUDFLARE_SECRETS, ...R2_ENV_VARS]
		expect(Object.keys(call.secrets).sort()).toEqual([...declared].sort())
		for (const secret of Object.values(call.secrets)) expect(secret.required).toBe(false)
		const read = [...text('site.yml').matchAll(/(?<![.\w])secrets\.(\w+)/g)].map((m) => m[1]!)
		expect(new Set(read)).toEqual(new Set(declared))
	})

	it('runs the gates and the build without a secret', () => {
		expect(JSON.stringify(site.jobs.gates)).not.toMatch(/secrets\./)
		const runs = steps('gates').map((step) => step.run ?? '')
		expect(runs).toContain('pnpm install --frozen-lockfile')
		expect(runs).toContain('pnpm exec astrum-scena check')
		expect(runs).toContain('pnpm exec astro build')
	})

	it("checks the site's format and Markdown with its own scripts, never optional, before the gates", () => {
		const runs = steps('gates').map((step) => step.run ?? '')
		const order = [
			'pnpm run --if-present lint',
			'pnpm run --if-present typecheck',
			'pnpm run format:check',
			'pnpm run lint:md',
			'pnpm exec astrum-scena check',
		].map((run) => runs.indexOf(run))
		expect(order).not.toContain(-1)
		expect(order).toEqual([...order].sort((a, b) => a - b))
	})

	it('fails the gates on a lagging fact-check ledger and checks the build it made', () => {
		const runs = steps('gates').map((step) => step.run ?? '')
		const gates = runs.indexOf('pnpm exec astrum-scena check')
		const ledger = runs.indexOf('pnpm exec astrum-scena content factcheck extract --check')
		const build = runs.indexOf('pnpm exec astro build')
		const dist = runs.indexOf(DIST_CHECK)
		expect(ledger).toBeGreaterThan(gates)
		expect(build).toBeGreaterThan(ledger)
		expect(dist).toBeGreaterThan(build)
		expect(dist).toBeLessThan(stepIndex('gates', (step) => step.with?.name === 'dist'))
	})

	it('reads the public build variables before the install and the build', () => {
		const check = stepIndex('gates', (step) => step.env?.PUBLIC_ENV !== undefined)
		expect(check).toBe(0)
		expect(steps('gates')[check]!.env!.PUBLIC_ENV_NAMES!.split(' ')).toEqual(PUBLIC_BUILD_ENV)
	})

	describe('the public-env check', () => {
		const step = steps('gates')[0]!
		const check = (publicEnv: string) =>
			runScript(step.run!, { ...step.env, PUBLIC_ENV: publicEnv } as Record<string, string>)
		const name = PUBLIC_BUILD_ENV[0]!

		it('passes the core names to the build environment', () => {
			const result = check(`${name}=key-1\n\n`)
			expect(result.status).toBe(0)
			expect(result.githubEnv).toBe(`${name}=key-1\n`)
			expect(check('').githubEnv).toBe('')
		})

		it('fails on a name the core does not read and lists the allowed ones', () => {
			const result = check('FOO=1')
			expect(result.status).toBe(1)
			expect(result.stdout).toContain(
				`::error::public-env: FOO is not a public build variable of the core; allowed: ${PUBLIC_BUILD_ENV.join(' ')}`,
			)
			expect(result.githubEnv).toBe('')
			expect(check(name).status).toBe(1)
		})

		it('fails on an empty value', () => {
			const result = check(`${name}=`)
			expect(result.status).toBe(1)
			expect(result.stdout).toContain(`::error::public-env: ${name} has an empty value`)
		})

		it.each([
			['spaces', '   '],
			['a tab', '\t'],
		])('fails on a value of %s as on an empty one', (_, value) => {
			const result = check(`${name}=${value}`)
			expect(result.status).toBe(1)
			expect(result.stdout).toContain(`::error::public-env: ${name} has an empty value`)
			expect(result.githubEnv).toBe('')
		})

		// a pasted key with a stray space or tab would reach the widget and fail only in the browser
		it.each([
			['a space inside', '0x4 AAA'],
			['a tab inside', '0x4\tAAA'],
			['a trailing space', '0x4AAA '],
		])('fails on a value with %s', (_, value) => {
			const result = check(`${name}=${value}`)
			expect(result.status).toBe(1)
			expect(result.stdout).toContain(
				`::error::public-env: ${name} has whitespace in its value`,
			)
			expect(result.githubEnv).toBe('')
		})
	})

	describe('reuse', () => {
		const reuse = site.jobs.reuse!
		const NOT_VERIFIED = "needs.reuse.outputs.verified != 'true'"
		const ON_PULL_REQUEST =
			"inputs.reuse && inputs.site-artifact == '' && github.event_name == 'pull_request'"
		const SKIPPABLE = [
			'pnpm run --if-present lint',
			'pnpm run --if-present typecheck',
			'pnpm run format:check',
			'pnpm run lint:md',
			'pnpm exec astrum-scena check',
			'pnpm exec astrum-scena content factcheck extract --check',
		]

		it('runs only on a push to main with reuse on, with actions: read, and gives verified out', () => {
			expect(call.inputs.reuse).toMatchObject({ type: 'boolean', default: true })
			expect(reuse.if).toBe(
				"inputs.reuse && inputs.site-artifact == '' && github.event_name == 'push' && github.ref == 'refs/heads/main'",
			)
			expect(reuse.permissions).toEqual({ contents: 'read', actions: 'read' })
			expect(reuse.steps).toHaveLength(1)
			expect(reuse.steps![0]!.id).toBe('check')
			expect(reuse.steps![0]!.uses).toMatch(/^actions\/github-script@/)
			expect(reuse).toMatchObject({
				outputs: { verified: '${{ steps.check.outputs.verified }}' },
			})
			expect(call.outputs.verified!.value).toBe('${{ jobs.reuse.outputs.verified }}')
		})

		// runs the step of `gates` in a site with this lock, once with a pnpm that prints its call and
		// once with one that fails
		function runInSite(name: string, lock: string) {
			const step = steps('gates').find((entry) => entry.name === name)!
			const directory = mkdtempSync(join(tmpdir(), 'site-lock-'))
			try {
				writeFileSync(join(directory, 'site.lock.yaml'), lock)
				const script = (pnpm: string) =>
					`cd '${directory}'\npnpm() { ${pnpm}; }\n${step.run}`
				return {
					stdout: runScript(script('echo "pnpm called: $*"'), {}).stdout,
					failingStatus: runScript(script('return 3'), {}).status,
				}
			} finally {
				rmSync(directory, { recursive: true, force: true })
			}
		}

		it.each([
			['strictImport: true', 'pnpm called: exec astrum-scena-migrate-wp import --check\n'],
			['strictImport: false', ''],
			['closed: true\n        strictImport: true', ''],
		])('runs the strict import check of a site whose lock says %s', (value, expected) => {
			expect(runInSite('Strict import', `site:\n    migration:\n        ${value}\n`)).toEqual(
				{ stdout: expected, failingStatus: expected === '' ? 0 : 3 },
			)
		})

		const ERRATA_CHECK = 'pnpm called: exec astrum-scena-migrate-wp errata:check\n'
		it.each([
			['an open migration', '    migration:\n        dataDir: data/wp\n', ERRATA_CHECK],
			['an open flag', '    migration:\n        closed: false\n', ERRATA_CHECK],
			['a closed migration', '    migration:\n        closed: true\n', ''],
			['no migration', '    content:\n        locales: [en]\n', ''],
		])('checks the errata log of a site with %s', (_, section, expected) => {
			expect(runInSite('Errata log', `site:\n${section}`)).toEqual({
				stdout: expected,
				failingStatus: expected === '' ? 0 : 3,
			})
		})

		it('skips only the checks a pull request run proved, never the build, dist check or its upload', () => {
			const gates = site.jobs.gates!
			expect(gates.needs).toBe('reuse')
			expect(gates.if).toBe('${{ !cancelled() }}')
			for (const run of SKIPPABLE)
				expect(steps('gates').find((step) => step.run === run)?.if, run).toBe(NOT_VERIFIED)
			for (const name of ['Strict import', 'Errata log'])
				expect(steps('gates').find((step) => step.name === name)?.if, name).toBe(
					NOT_VERIFIED,
				)
			// the notice of the skipped jobs reads the verdict without being skipped by it
			const rest = steps('gates').filter(
				(step) =>
					!SKIPPABLE.includes(step.run ?? '') &&
					!['Skipped jobs', 'Strict import', 'Errata log'].includes(step.name ?? ''),
			)
			expect(rest.length).toBeGreaterThan(0)
			for (const step of rest)
				expect(JSON.stringify(step), step.name ?? step.uses).not.toContain('verified')
			for (const step of [
				steps('gates').find((step) => step.run === 'pnpm exec astro build'),
				steps('gates').find((step) => step.run === DIST_CHECK),
				steps('gates').find((step) => step.with?.name === 'dist'),
			])
				expect(step).not.toHaveProperty('if')
		})

		it('requires the key of the contact form only of a site it deploys', () => {
			const { env } = steps('gates').find((step) => step.run === DIST_CHECK)!
			expect(env).toEqual({
				FORM_KEY: "${{ inputs.deploy && '--require-form-key' || '' }}",
			})
		})

		it('records the tested tree only on a pull request, with reuse on', () => {
			const tree = steps('gates').find((step) => step.id === 'tree')!
			const upload = steps('gates').find((step) =>
				String(step.with?.name ?? '').startsWith('tested-tree-'),
			)!
			expect(tree.if).toBe(ON_PULL_REQUEST)
			expect(upload.if).toBe(ON_PULL_REQUEST)
			expect(upload.uses).toMatch(/^actions\/upload-artifact@/)
			expect(upload.with).toMatchObject({
				name: 'tested-tree-${{ steps.tree.outputs.sha }}',
				'if-no-files-found': 'error',
				'retention-days': 30,
			})
			const distUpload = stepIndex('gates', (step) => step.with?.name === 'dist')
			expect(stepIndex('gates', (step) => step === tree)).toBeGreaterThan(distUpload)
			expect(stepIndex('gates', (step) => step === upload)).toBeGreaterThan(
				stepIndex('gates', (step) => step === tree),
			)
			// the reuse script is the one reader of the artifact
			const others = Object.values(site.jobs)
				.flatMap((job) => job.steps ?? [])
				.filter((step) => step !== tree && step !== upload && step !== reuse.steps![0])
			expect(JSON.stringify(others)).not.toContain('tested-tree')
		})

		it('records the tree of the checked-out commit where the upload reads it', () => {
			const repo = mkdtempSync(join(tmpdir(), 'ci-workflows-repo-'))
			const runnerTemp = mkdtempSync(join(tmpdir(), 'ci-workflows-temp-'))
			try {
				const env = Object.fromEntries(
					Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
				)
				const git = (...args: string[]) => {
					const result = spawnSync(
						'git',
						[
							'-c',
							'core.hooksPath=/dev/null',
							'-c',
							'commit.gpgsign=false',
							'-c',
							'user.name=ci',
							'-c',
							'user.email=ci@example.com',
							...args,
						],
						{ cwd: repo, encoding: 'utf8', env },
					)
					expect(result.status, result.stderr).toBe(0)
					return result.stdout.trim()
				}
				git('init', '-q')
				writeFileSync(join(repo, 'file'), 'content\n')
				git('add', 'file')
				git('commit', '-qm', 'c')
				const expected = git('rev-parse', 'HEAD^{tree}')
				expect(expected).toMatch(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/)
				const tree = steps('gates').find((step) => step.id === 'tree')!
				const upload = steps('gates').find((step) =>
					String(step.with?.name ?? '').startsWith('tested-tree-'),
				)!
				const result = runScript(tree.run!, { RUNNER_TEMP: runnerTemp }, repo)
				expect(result.status).toBe(0)
				expect(result.output).toBe(`sha=${expected}\n`)
				const path = String(upload.with!.path).replace('${{ runner.temp }}', runnerTemp)
				expect(path).not.toContain('${{')
				expect(readFileSync(join(path, 'tree'), 'utf8')).toBe(`${expected}\n`)
			} finally {
				rmSync(repo, { recursive: true, force: true })
				rmSync(runnerTemp, { recursive: true, force: true })
			}
		})

		it('runs live only after gates passed, past the skipped reuse of a pull request', () => {
			expect(site.jobs.live!.if).toBe(
				"${{ !cancelled() && inputs.live-checks && needs.gates.result == 'success' }}",
			)
			for (const condition of ['!cancelled()', "needs.gates.result == 'success'"])
				expect(site.jobs.deploy!.if).toContain(condition)
		})

		describe('the script', () => {
			const script = String(reuse.steps![0]!.with!.script)
			const MERGE = 'a'.repeat(40)
			const BASE = 'b'.repeat(40)
			const HEAD = 'c'.repeat(40)
			const TREE = 'd'.repeat(40)
			const OTHER_TREE = 'e'.repeat(40)
			const ENV = {
				GITHUB_WORKFLOW_REF: 'owner/repo/.github/workflows/ci.yml@refs/heads/main',
			}
			const RUN_URL = 'https://github.example/owner/repo/actions/runs/11'
			const run = (id: number, repository = 'owner/repo', conclusion = 'success') => ({
				id,
				html_url: `https://github.example/owner/repo/actions/runs/${id}`,
				conclusion,
				head_repository: { full_name: repository },
			})
			type Artifact = { name: string; expired?: boolean }
			type State = {
				parents?: string[]
				workflow?: string
				runs?: ReturnType<typeof run>[]
				artifacts?: Record<number, Artifact[]>
				failing?: string
			}

			// the API of github-script, answering as GitHub does: the artifact name filter is a prefix
			function fakeApi(state: State = {}) {
				const calls: [string, Record<string, unknown>][] = []
				const call = (method: string, params: Record<string, unknown>) => {
					calls.push([method, params])
					if (state.failing === method) throw new Error(`${method}: HTTP 502`)
				}
				const github = {
					rest: {
						git: {
							getCommit: async (params: Record<string, unknown>) => {
								call('getCommit', params)
								return {
									data: {
										tree: { sha: TREE },
										parents: (state.parents ?? [BASE, HEAD]).map((sha) => ({
											sha,
										})),
									},
								}
							},
						},
						actions: {
							listWorkflowRuns: async (params: Record<string, unknown>) => {
								call('listWorkflowRuns', params)
								const runs =
									params.workflow_id === (state.workflow ?? 'ci.yml')
										? (state.runs ?? [run(11)])
										: []
								return { data: { workflow_runs: runs } }
							},
							listWorkflowRunArtifacts: async (params: Record<string, unknown>) => {
								call('listWorkflowRunArtifacts', params)
								const artifacts = state.artifacts?.[params.run_id as number] ?? [
									{ name: `tested-tree-${TREE}`, expired: false },
								]
								return {
									data: {
										artifacts: artifacts.filter((artifact) =>
											artifact.name.startsWith(String(params.name)),
										),
									},
								}
							},
						},
					},
				}
				return { github, calls }
			}

			const decide = async (state: State = {}, env: Record<string, string> = ENV) => {
				const api = fakeApi(state)
				const result = await runGithubScript(script, api.github, env)
				expect(result.notices).toHaveLength(1)
				expect(result.summary).toEqual([`${result.notices[0]}\n`])
				return { ...result, notice: result.notices[0]!, calls: api.calls }
			}

			it('verifies a merge whose passed pull request run recorded its tree', async () => {
				const result = await decide()
				expect(result.outputs).toEqual({ verified: 'true' })
				expect(result.notice).toContain(RUN_URL)
				expect(result.notice).toContain(TREE)
				expect(result.calls).toEqual([
					['getCommit', { owner: 'owner', repo: 'repo', commit_sha: MERGE }],
					[
						'listWorkflowRuns',
						{
							owner: 'owner',
							repo: 'repo',
							workflow_id: 'ci.yml',
							event: 'pull_request',
							head_sha: HEAD,
							status: 'success',
						},
					],
					[
						'listWorkflowRunArtifacts',
						{ owner: 'owner', repo: 'repo', run_id: 11, name: `tested-tree-${TREE}` },
					],
				])
			})

			it('verifies through any passed run of the head, past a run of another tree', async () => {
				const result = await decide({
					runs: [run(10), run(11)],
					artifacts: { 10: [{ name: `tested-tree-${OTHER_TREE}`, expired: false }] },
				})
				expect(result.outputs).toEqual({ verified: 'true' })
				expect(result.notice).toContain(RUN_URL)
			})

			it('verifies through the runs of the caller workflow the ref names', async () => {
				const env = {
					GITHUB_WORKFLOW_REF: 'owner/repo/.github/workflows/checks.yaml@refs/heads/main',
				}
				const result = await decide({ workflow: 'checks.yaml' }, env)
				expect(result.outputs).toEqual({ verified: 'true' })
				expect(result.calls[1]![1]).toMatchObject({ workflow_id: 'checks.yaml' })
				const other = await decide({ workflow: 'ci.yml' }, env)
				expect(other.outputs).toEqual({})
			})

			it.each([
				['no parent', []],
				['one parent (squash)', [BASE]],
				['three parents', [BASE, HEAD, OTHER_TREE]],
			])('runs everything after a commit with %s', async (_, parents) => {
				const result = await decide({ parents })
				expect(result.outputs).toEqual({})
				expect(result.notice).toContain('not a two-parent merge')
				expect(result.calls.map(([method]) => method)).toEqual(['getCommit'])
			})

			it('runs everything when only a fork run recorded the tree', async () => {
				const result = await decide({
					runs: [run(10), run(11, 'fork/repo')],
					artifacts: { 10: [{ name: `tested-tree-${OTHER_TREE}`, expired: false }] },
				})
				expect(result.outputs).toEqual({})
				expect(result.notice).toContain(TREE)
			})

			it.each([
				['no passed run', []],
				['only a run from a fork', [run(11, 'fork/repo')]],
				['only a run that did not succeed', [run(11, 'owner/repo', 'failure')]],
			])('runs everything with %s for the head', async (_, runs) => {
				const result = await decide({ runs })
				expect(result.outputs).toEqual({})
				expect(result.notice).toContain(HEAD)
				expect(result.calls.map(([method]) => method)).not.toContain(
					'listWorkflowRunArtifacts',
				)
			})

			it.each([
				['named by another tree', [{ name: `tested-tree-${OTHER_TREE}`, expired: false }]],
				['expired', [{ name: `tested-tree-${TREE}`, expired: true }]],
				['without an expired field', [{ name: `tested-tree-${TREE}` }]],
				['only prefixed by the tree', [{ name: `tested-tree-${TREE}-x`, expired: false }]],
				['missing', []],
			])('runs everything when the artifact is %s', async (_, artifacts) => {
				const result = await decide({ artifacts: { 11: artifacts } })
				expect(result.outputs).toEqual({})
				expect(result.notice).toContain(TREE)
			})

			it.each(['getCommit', 'listWorkflowRuns', 'listWorkflowRunArtifacts'])(
				'runs everything, without failing, when %s throws',
				async (failing) => {
					const result = await decide({ failing })
					expect(result.outputs).toEqual({})
					expect(result.notice).toContain(`${failing}: HTTP 502`)
				},
			)

			it('runs everything when the workflow of the caller is unknown', async () => {
				const result = await decide({}, {})
				expect(result.outputs).toEqual({})
				expect(result.notice).toContain('GITHUB_WORKFLOW_REF')
				expect(result.calls).toEqual([])
			})
		})
	})

	describe('live without a secret', () => {
		const gate = steps('live')[0]!
		const env = (missing: string, deploy: string) => ({
			...Object.fromEntries(
				R2_ENV_VARS.filter((name) => name !== missing).map((name) => [name, 'x']),
			),
			DEPLOY: deploy,
		})

		it('reads whether the run deploys as the notice of the skipped jobs does', () => {
			const skipped = steps('gates').find((step) => step.name === 'Skipped jobs')!
			expect(gate.env!.DEPLOY).toBe(skipped.env!.DEPLOY)
			expect(Object.keys(gate.env!).sort()).toEqual([...R2_ENV_VARS, 'DEPLOY'].sort())
		})

		it.each([
			['a push to main with deploy: true', true, 'push', 'refs/heads/main', true],
			['a pull request', true, 'pull_request', 'refs/pull/1/merge', false],
			['a push to another branch', true, 'push', 'refs/heads/feature', false],
			['a push to main with deploy: false', false, 'push', 'refs/heads/main', false],
		] as const)('deploys on %s: %s', (_, deploy, event_name, ref, expected) => {
			expect(
				evaluate(gate.env!.DEPLOY!, { inputs: { deploy }, github: { event_name, ref } }),
			).toBe(expected)
		})

		it.each(R2_ENV_VARS)('fails a deploying run without %s', (missing) => {
			const result = runScript(gate.run!, env(missing, 'true'))
			expect(result.status).toBe(1)
			expect(result.stdout).toBe(`::error::live: ${missing} is required to deploy\n`)
			expect(result.output).toBe('')
		})

		it('skips with a notice when the run does not deploy (a pull request, another branch, deploy: false)', () => {
			const result = runScript(gate.run!, env('R2_IMAGES_BUCKET', 'false'))
			expect(result.status).toBe(0)
			expect(result.stdout).toBe(
				'::notice::live: skipped — R2_IMAGES_BUCKET is not available\n',
			)
			expect(result.output).toBe('available=false\n')
		})

		it.each(['true', 'false'])('runs with every secret (deploy %s)', (deploy) => {
			const result = runScript(gate.run!, env('', deploy))
			expect(result.status).toBe(0)
			expect(result.output).toBe('available=true\n')
		})
	})

	it.each([
		['live', R2_ENV_VARS],
		['deploy', CLOUDFLARE_SECRETS],
		['preview', CLOUDFLARE_SECRETS],
	] as const)('%s skips its work with a notice without a secret', (job, secrets) => {
		const [gate, ...rest] = steps(job)
		expect(gate!.id).toBe('secrets')
		expect(
			Object.keys(gate!.env!)
				.filter((name) => name !== 'DEPLOY')
				.sort(),
		).toEqual([...secrets].sort())
		for (const missingName of secrets) {
			const missing = runScript(
				gate!.run!,
				Object.fromEntries(
					secrets.filter((name) => name !== missingName).map((name) => [name, 'x']),
				),
			)
			expect(missing.status).toBe(0)
			expect(missing.stdout).toBe(
				`::notice::${job}: skipped — ${missingName} is not available\n`,
			)
			expect(missing.output).toBe('available=false\n')
		}
		const present = runScript(
			gate!.run!,
			Object.fromEntries(secrets.map((name) => [name, 'x'])),
		)
		expect(present.output).toBe('available=true\n')
		for (const step of rest) {
			expect(step.if, step.name ?? step.uses).toMatch(/^steps\.|^always\(\)/)
			if (step.if?.includes('steps.secrets.outputs.available'))
				expect(step.if, step.name ?? step.uses).toContain(
					"steps.secrets.outputs.available == 'true'",
				)
		}
	})

	describe('commits', () => {
		const commits = site.jobs.commits!

		it('checks every commit of a pull request of a site repository with the full history', () => {
			expect(commits.if).toBe(
				"github.event_name == 'pull_request' && inputs.site-artifact == ''",
			)
			expect(commits.permissions).toEqual({ contents: 'read' })
			expect(commits.needs).toBeUndefined()
			const checkout = commits.steps!.find((step) =>
				step.uses?.startsWith('actions/checkout@'),
			)
			expect(checkout?.with?.['fetch-depth']).toBe(0)
			const runs = commits.steps!.map((step) => step.run ?? '')
			const install = runs.indexOf('pnpm install --frozen-lockfile')
			const check = runs.indexOf(
				'pnpm exec astrum-scena commit-msg --range "$BASE_SHA..$HEAD_SHA"',
			)
			expect(install).toBeGreaterThan(-1)
			expect(check).toBeGreaterThan(install)
			expect(commits.steps![check]!.env).toEqual({
				BASE_SHA: '${{ github.event.pull_request.base.sha }}',
				HEAD_SHA: '${{ github.event.pull_request.head.sha }}',
			})
			expect(JSON.stringify(commits)).not.toMatch(/secrets\./)
		})

		it('is named in a notice of gates when the site comes from an artifact', () => {
			const skipped = steps('gates').find((step) => step.name === 'Skipped jobs')!
			expect(skipped.env!.SITE_ARTIFACT).toBe('${{ inputs.site-artifact }}')
			const env = { ...skipped.env, LIVE_CHECKS: 'true', DEPLOY: 'true', PREVIEW: 'true' }
			const demo = runScript(skipped.run!, { ...env, SITE_ARTIFACT: 'demo-site' })
			expect(demo.status).toBe(0)
			expect(demo.stdout).toBe(
				'::notice::commits: skipped — the site comes from the artifact demo-site, which has no git history\n',
			)
			const repository = runScript(skipped.run!, { ...env, SITE_ARTIFACT: '' })
			expect(repository.status).toBe(0)
			expect(repository.stdout).toBe('')
		})
	})

	describe('lighthouse', () => {
		const list = site.jobs['lighthouse-shards']!
		const shard = site.jobs['lighthouse-shard']!
		const gate = site.jobs.lighthouse!
		const deploy = site.jobs.deploy!
		const NOT_VERIFIED = "needs.reuse.outputs.verified != 'true'"
		const results = ['success', 'failure', 'skipped', 'cancelled'] as const
		const deployScope = (lighthouse: string, verified?: string) => ({
			inputs: { deploy: true },
			github: { event_name: 'push', ref: 'refs/heads/main' },
			needs: {
				reuse: { outputs: verified === undefined ? {} : { verified } },
				gates: { result: 'success' },
				live: { result: 'success' },
				lighthouse: { result: lighthouse },
			},
		})

		it('lists the shards of the site file after gates passed, unless reuse verified the run', () => {
			expect(list.needs).toEqual(['reuse', 'gates'])
			expect(list.if).toBe(
				`\${{ !cancelled() && needs.gates.result == 'success' && ${NOT_VERIFIED} }}`,
			)
			const read = list.steps!.find((step) => step.id === 'shards')!
			expect(read.run).toBe('pnpm exec astrum-scena lighthouse shards')
			expect(list).toMatchObject({
				outputs: { shards: '${{ steps.shards.outputs.shards }}' },
			})
		})

		it('runs one job per shard of the site file on the dist of gates, none stopping the others', () => {
			expect(shard.needs).toBe('lighthouse-shards')
			expect(shard.strategy).toEqual({
				'fail-fast': false,
				matrix: { shard: '${{ fromJSON(needs.lighthouse-shards.outputs.shards) }}' },
			})
			const runs = shard.steps!.map((step) => step.run ?? '')
			const install = runs.indexOf('pnpm install --frozen-lockfile')
			const download = stepIndex('lighthouse-shard', (step) => step.with?.name === 'dist')
			const measure = runs.indexOf('pnpm exec astrum-scena lighthouse run --shard "$SHARD"')
			expect(install).toBeGreaterThan(-1)
			expect(download).toBeGreaterThan(install)
			expect(measure).toBeGreaterThan(download)
			expect(shard.steps![measure]!.env).toEqual({ SHARD: '${{ matrix.shard }}' })
			const reports = shard.steps!.find((step) =>
				String(step.with?.name ?? '').startsWith('lighthouse-'),
			)!
			expect(reports.if).toBe('always()')
			expect(reports.with).toMatchObject({ path: '.lighthouseci/' })
			expect(text('site.yml')).not.toContain('temporary-public-storage')
			expect(JSON.stringify([list, shard, gate])).not.toMatch(/secrets\./)
		})

		it('takes the site from its repository, or from site-artifact when the caller gives one', () => {
			for (const job of ['lighthouse-shards', 'lighthouse-shard', 'lighthouse']) {
				const all = steps(job)
				const checkout = all.find((step) => step.uses?.startsWith('actions/checkout@'))
				expect(checkout?.if, job).toBe("inputs.site-artifact == ''")
				const fetched = all.find(
					(step) => step.with?.name === '${{ inputs.site-artifact }}',
				)
				expect(fetched?.uses, job).toMatch(/^actions\/download-artifact@/)
				expect(fetched?.if, job).toBe("inputs.site-artifact != ''")
				expect(all.indexOf(fetched!), job).toBeLessThan(
					all.findIndex((step) => step.run?.includes('astrum-scena lighthouse')),
				)
			}
		})

		it('fails its one result unless the shards were read and every shard passed', () => {
			expect(gate.needs).toEqual(['reuse', 'lighthouse-shards', 'lighthouse-shard'])
			expect(gate.if).toBe(`\${{ !cancelled() && ${NOT_VERIFIED} }}`)
			const [step] = gate.steps!
			// the script's exit is the job's result
			expect(step).not.toHaveProperty('if')
			expect(step).not.toHaveProperty('continue-on-error')
			expect(gate).not.toHaveProperty('continue-on-error')
			expect(step!.env).toEqual({
				LIST: '${{ needs.lighthouse-shards.result }}',
				SHARDS: '${{ needs.lighthouse-shard.result }}',
			})
			for (const listed of results)
				for (const shards of results)
					expect(
						runScript(step!.run!, { LIST: listed, SHARDS: shards }).status === 0,
						`${listed} ${shards}`,
					).toBe(listed === 'success' && shards === 'success')
		})

		it('downloads every shard artifact and warns about a stale accepted finding', () => {
			const runs = gate.steps!.map((step) => step.run ?? '')
			expect(runs).toContain('pnpm install --frozen-lockfile')
			const download = gate.steps!.find((step) => step.with?.pattern === 'lighthouse-*')
			expect(download?.uses).toMatch(/^actions\/download-artifact@/)
			expect(download?.with).toMatchObject({ path: 'lighthouse-reports' })
			expect(runs).toContain(
				'pnpm exec astrum-scena lighthouse stale --reports lighthouse-reports',
			)
			expect(
				runs.indexOf(
					'pnpm exec astrum-scena lighthouse stale --reports lighthouse-reports',
				),
			).toBeGreaterThan(runs.indexOf('pnpm install --frozen-lockfile'))
		})

		it('is skipped, with a notice, only on a push that reuse verified', () => {
			for (const job of [list, gate]) {
				expect(evaluate(job.if!, deployScope('success', 'true'))).toBe(false)
				expect(evaluate(job.if!, deployScope('success'))).toBe(true)
			}
			const skipped = steps('gates').find((step) => step.name === 'Skipped jobs')!
			// the notice runs on the verified push it reports
			expect(skipped).not.toHaveProperty('if')
			expect(skipped.env!.VERIFIED).toBe('${{ needs.reuse.outputs.verified }}')
			const env = {
				...skipped.env,
				LIVE_CHECKS: 'true',
				DEPLOY: 'true',
				PREVIEW: 'false',
				SITE_ARTIFACT: '',
			}
			expect(runScript(skipped.run!, { ...env, VERIFIED: 'true' }).stdout).toBe(
				'::notice::lighthouse: skipped — reuse verified a passed pull request run of this tree\n' +
					'::notice::preview: skipped — it runs only on a pull request\n',
			)
			expect(runScript(skipped.run!, { ...env, VERIFIED: '' }).stdout).toBe(
				'::notice::preview: skipped — it runs only on a pull request\n',
			)
		})

		it('blocks the deploy unless it passed, or reuse verified the push it skipped', () => {
			expect(deploy.needs).toEqual(expect.arrayContaining(['reuse', 'lighthouse']))
			for (const result of results) {
				expect(evaluate(deploy.if!, deployScope(result)), result).toBe(result === 'success')
				expect(
					evaluate(deploy.if!, deployScope(result, 'true')),
					`${result} verified`,
				).toBe(result === 'success' || result === 'skipped')
			}
		})
	})

	it('checks the bucket only with the read-only check-live', () => {
		const runs = steps('live')
			.map((step) => step.run ?? '')
			.filter((run) => run.includes('astrum-scena'))
		expect(runs).toEqual(['pnpm exec astrum-scena images check-live'])
	})

	describe('deploy', () => {
		const deploy = site.jobs.deploy!

		it('runs only on a push to main with deploy: true', () => {
			for (const condition of [
				'inputs.deploy',
				"github.event_name == 'push'",
				"github.ref == 'refs/heads/main'",
				"needs.gates.result == 'success'",
			])
				expect(deploy.if).toContain(condition)
			expect(deploy.needs).toEqual(['reuse', 'gates', 'live', 'lighthouse'])
			expect(deploy.needs).not.toContain('preview')
		})

		it('queues in production-deploy and is never cancelled', () => {
			expect(deploy.concurrency).toEqual({
				group: 'production-deploy',
				queue: 'max',
				'cancel-in-progress': false,
			})
		})

		it('checks freshness before it registers a deployment or runs Wrangler', () => {
			const freshness = stepIndex('deploy', (step) => step.id === 'freshness')
			const script = String(steps('deploy')[freshness]!.with!.script)
			expect(script).toContain("branch: 'main'")
			expect(script).toContain('data.commit.sha === context.sha')
			expect(script).toContain('throw new Error')
			const register = stepIndex('deploy', (step) =>
				String(step.with?.script ?? '').includes('createDeployment'),
			)
			const wrangler = stepIndex(
				'deploy',
				(step) => step.uses?.startsWith('cloudflare/wrangler-action@') ?? false,
			)
			expect(freshness).toBeLessThan(register)
			expect(freshness).toBeLessThan(wrangler)
			for (const step of steps('deploy').slice(freshness + 1, wrangler + 1))
				expect(step.if, step.name ?? step.uses).toBe(
					"steps.freshness.outputs.current == 'true'",
				)
			const download = stepIndex('deploy', (step) => step.with?.name === 'dist')
			expect(download).toBeLessThan(freshness)
		})

		const scriptOf = (id: string): string =>
			String(steps('deploy').find((step) => step.id === id)!.with!.script)

		const branchApi = (sha: string | undefined) => ({
			rest: { repos: { getBranch: async () => ({ data: { commit: sha ? { sha } : {} } }) } },
		})

		it('the freshness check passes only the head of main and fails without its SHA', async () => {
			const script = scriptOf('freshness')
			const current = await runGithubScript(script, branchApi('a'.repeat(40)))
			expect(current.outputs).toEqual({ current: 'true' })
			expect(current.notices).toEqual([])
			const stale = await runGithubScript(script, branchApi('b'.repeat(40)))
			expect(stale.outputs).toEqual({ current: 'false' })
			expect(stale.notices).toHaveLength(1)
			expect(stale.notices[0]).toContain('b'.repeat(40))
			await expect(runGithubScript(script, branchApi(undefined))).rejects.toThrow(
				'Cannot verify the current main SHA',
			)
		})

		it('the deployment status follows the job status of the registered deployment', async () => {
			const finish = steps('deploy').find((step) => step.name === 'Finish GitHub deployment')!
			const script = String(finish.with!.script)
			for (const [status, state] of [
				['success', 'success'],
				['failure', 'failure'],
				['cancelled', 'failure'],
			]) {
				const sent: Record<string, unknown>[] = []
				const github = {
					rest: {
						repos: {
							createDeploymentStatus: async (params: Record<string, unknown>) => {
								sent.push(params)
							},
						},
					},
				}
				await runGithubScript(script, github, { JOB_STATUS: status!, DEPLOY_ID: '42' })
				expect(sent).toHaveLength(1)
				expect(sent[0]).toMatchObject({ deployment_id: 42, state })
			}
		})

		it("ships the dist of the gates job with the Wrangler of the site's lockfile", () => {
			const download = steps('deploy').find((step) => step.with?.name === 'dist')
			expect(download?.uses).toMatch(/^actions\/download-artifact@/)
			const upload = steps('gates').find((step) => step.with?.name === 'dist')
			expect(upload?.uses).toMatch(/^actions\/upload-artifact@/)
			const runs = steps('deploy').map((step) => step.run ?? '')
			expect(runs.some((run) => run.includes('pnpm exec wrangler --version'))).toBe(true)
			expect(JSON.stringify(steps('deploy'))).not.toContain('wranglerVersion')
			const wrangler = steps('deploy').find((step) =>
				step.uses?.startsWith('cloudflare/wrangler-action@'),
			)
			expect(wrangler?.with?.command).toBe('pages deploy --branch=main')
		})
	})

	describe('preview', () => {
		const preview = site.jobs.preview!
		const deploy = site.jobs.deploy!
		const results = ['success', 'failure', 'skipped', 'cancelled'] as const
		const previewScope = (
			event: string,
			gates: string,
			live: string,
			lighthouse: string,
			deployInput = true,
		) => ({
			inputs: { deploy: deployInput },
			github: { event_name: event, ref: 'refs/heads/feature', head_ref: 'feature' },
			needs: {
				gates: { result: gates },
				live: { result: live },
				lighthouse: { result: lighthouse },
			},
		})

		it('runs only on a pull request after gates, live and lighthouse, independent of deploy', () => {
			expect(preview.needs).toEqual(['gates', 'live', 'lighthouse'])
			expect(preview.if).toContain('!cancelled()')
			expect(preview.if).not.toContain('inputs.deploy')
			expect(preview.permissions).toEqual({ contents: 'read', deployments: 'write' })
			expect(preview.concurrency).toEqual({
				group: 'preview-${{ github.head_ref }}',
				'cancel-in-progress': true,
			})
			expect(
				evaluate(
					preview.if!,
					previewScope('pull_request', 'success', 'success', 'success'),
				),
			).toBe(true)
			expect(
				evaluate(
					preview.if!,
					previewScope('pull_request', 'success', 'skipped', 'success'),
				),
			).toBe(true)
			expect(
				evaluate(
					preview.if!,
					previewScope('pull_request', 'success', 'success', 'success', false),
				),
			).toBe(true)
			expect(
				evaluate(preview.if!, previewScope('push', 'success', 'success', 'success')),
			).toBe(false)
			for (const result of results) {
				expect(
					evaluate(
						preview.if!,
						previewScope('pull_request', result, 'success', 'success'),
					),
					`gates ${result}`,
				).toBe(result === 'success')
				expect(
					evaluate(
						preview.if!,
						previewScope('pull_request', 'success', result, 'success'),
					),
					`live ${result}`,
				).toBe(result === 'success' || result === 'skipped')
				expect(
					evaluate(
						preview.if!,
						previewScope('pull_request', 'success', 'success', result),
					),
					`lighthouse ${result}`,
				).toBe(result === 'success')
			}
		})

		it('is named in a notice of gates when the run is not a pull request', () => {
			const skipped = steps('gates').find((step) => step.name === 'Skipped jobs')!
			expect(skipped.env!.PREVIEW).toBe("${{ github.event_name == 'pull_request' }}")
			const env = {
				...skipped.env,
				LIVE_CHECKS: 'true',
				DEPLOY: 'true',
				SITE_ARTIFACT: '',
				VERIFIED: '',
			}
			expect(runScript(skipped.run!, { ...env, PREVIEW: 'false' }).stdout).toBe(
				'::notice::preview: skipped — it runs only on a pull request\n',
			)
			expect(runScript(skipped.run!, { ...env, PREVIEW: 'true' }).stdout).toBe('')
		})

		it("ships the dist of the gates job with the Wrangler of the site's lockfile", () => {
			const download = steps('preview').find((step) => step.with?.name === 'dist')
			expect(download?.uses).toMatch(/^actions\/download-artifact@/)
			expect(download?.with?.path).toBe('dist')
			const runs = steps('preview').map((step) => step.run ?? '')
			expect(runs.some((run) => run.includes('pnpm exec wrangler --version'))).toBe(true)
			expect(JSON.stringify(steps('preview'))).not.toContain('wranglerVersion')
			const wrangler = steps('preview').find((step) =>
				step.uses?.startsWith('cloudflare/wrangler-action@'),
			)
			expect(wrangler?.uses).toBe(
				steps('deploy').find((step) => step.uses?.startsWith('cloudflare/wrangler-action@'))
					?.uses,
			)
			expect(wrangler?.with?.command).toBe('pages deploy --branch=${{ github.head_ref }}')
			expect(wrangler?.with?.command).not.toContain('--branch=main')
			expect(stepIndex('preview', (step) => step.with?.name === 'dist')).toBeLessThan(
				stepIndex(
					'preview',
					(step) => step.uses?.startsWith('cloudflare/wrangler-action@') ?? false,
				),
			)
		})

		it('registers a GitHub Deployment of the preview environment with the Wrangler URL', async () => {
			const start = steps('preview').find((step) => step.id === 'gh_deploy')!
			const created: Record<string, unknown>[] = []
			const github = {
				rest: {
					repos: {
						createDeployment: async (params: Record<string, unknown>) => {
							created.push(params)
							return { data: { id: 9 } }
						},
					},
				},
			}
			const started = await runGithubScript(String(start.with!.script), github)
			expect(started.outputs).toEqual({ deployment_id: 9 })
			expect(created).toHaveLength(1)
			expect(created[0]).toMatchObject({
				environment: 'preview',
				production_environment: false,
				transient_environment: true,
			})

			const finish = steps('preview').find(
				(step) => step.name === 'Finish GitHub deployment',
			)!
			expect(finish.if).toBe('always() && steps.gh_deploy.outputs.deployment_id')
			expect(finish.env!.WRANGLER_OUTPUT).toBe('${{ steps.deploy.outputs.command-output }}')
			expect(finish.env!.JOB_STATUS).toBe('${{ job.status }}')
			expect(finish.env!.DEPLOY_ID).toBe('${{ steps.gh_deploy.outputs.deployment_id }}')
			const script = String(finish.with!.script)
			for (const [status, state] of [
				['success', 'success'],
				['failure', 'failure'],
				['cancelled', 'failure'],
			]) {
				const sent: Record<string, unknown>[] = []
				const statusGithub = {
					rest: {
						repos: {
							createDeploymentStatus: async (params: Record<string, unknown>) => {
								sent.push(params)
							},
						},
					},
				}
				await runGithubScript(script, statusGithub, {
					JOB_STATUS: status!,
					DEPLOY_ID: '9',
					WRANGLER_OUTPUT:
						status === 'success'
							? 'Deployment complete! https://feature.astrum-scena-demo.pages.dev'
							: '',
				})
				expect(sent).toHaveLength(1)
				expect(sent[0]).toMatchObject({
					deployment_id: 9,
					state,
					...(status === 'success'
						? { environment_url: 'https://feature.astrum-scena-demo.pages.dev' }
						: {}),
				})
			}
		})

		describe('the check of the published preview', () => {
			const URL_OF_PREVIEW = 'https://0a1b2c3d.astrum-scena-demo.pages.dev'
			// neither is the `context.sha` of the script: the build names its commit itself
			const BUILT = 'c'.repeat(40)
			const OLDER = 'd'.repeat(40)
			const page = (label?: string) =>
				`<!DOCTYPE html><html class="x" lang="en"><head>${label ? `<meta name="astrum-scena-build" content="${label}">` : ''}</head></html>`
			const answer = (status: number, body = '', headers: Record<string, string> = {}) => ({
				status,
				headers: new Headers(headers),
				text: async () => body,
			})
			// no answer until the signal of the request aborts
			const PENDING = 'pending'
			type Answer = ReturnType<typeof answer> | Error | typeof PENDING

			const check = () =>
				steps('preview').find((step) => step.name === 'Check the published preview')!

			beforeEach(() => {
				vi.useFakeTimers()
				// the timer of the real one is Node's own, which no fake clock moves
				vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
					const controller = new AbortController()
					setTimeout(() => controller.abort(new Error('timed out')), ms)
					return controller.signal
				})
			})
			afterEach(() => {
				vi.restoreAllMocks()
				vi.useRealTimers()
			})

			// the last answer repeats, and the clock runs as fast as the script waits
			async function run(
				answers: Answer[],
				{ files = { 'dist/en/index.html': page(BUILT) }, output = URL_OF_PREVIEW } = {} as {
					files?: Record<string, string>
					output?: string
				},
			) {
				const fetched: { url: string; init: RequestInit }[] = []
				const fetch = async (url: string, init: RequestInit) => {
					const next = answers[Math.min(fetched.length, answers.length - 1)]!
					fetched.push({ url, init })
					if (next instanceof Error) throw next
					if (next === PENDING)
						return new Promise((_, reject) => {
							const signal = init.signal!
							signal.addEventListener('abort', () => reject(signal.reason as Error))
						})
					return next
				}
				const started = Date.now()
				const fs = {
					readdirSync: () => ['404.html', '_astro', 'status', 'en'],
					existsSync: (file: string) => file in files,
					readFileSync: (file: string) => files[file]!,
				}
				const done = runGithubScript(
					String(check().with!.script),
					{},
					{ WRANGLER_OUTPUT: output },
					{ require: () => fs, fetch },
				).then(
					({ notices }) => ({ notices, error: undefined, elapsed: Date.now() - started }),
					(error: Error) => ({
						notices: [],
						error: error.message,
						elapsed: Date.now() - started,
					}),
				)
				await vi.advanceTimersByTimeAsync(600_000)
				return { ...(await done), fetched }
			}

			it('runs between the upload and the deployment status, on the output of Wrangler', () => {
				const names = steps('preview').map((step) => step.name)
				const at = names.indexOf('Check the published preview')
				expect(names[at - 1]).toBe('Deploy to Cloudflare Pages')
				expect(names[at + 1]).toBe('Finish GitHub deployment')
				expect(check().if).toBe("steps.secrets.outputs.available == 'true'")
				expect(check().env).toEqual({
					WRANGLER_OUTPUT: '${{ steps.deploy.outputs.command-output }}',
				})
			})

			it('compares the page at the root of a site without the locale prefix', async () => {
				const { error, fetched } = await run([answer(200, page(BUILT))], {
					files: {
						'dist/index.html': page(BUILT),
						'dist/status/index.html': page(BUILT),
					},
				})
				expect(error).toBeUndefined()
				expect(fetched[0]!.url).toBe(`${URL_OF_PREVIEW}/`)
				const unlabelled = await run([answer(200, page(BUILT))], {
					files: { 'dist/index.html': page() },
				})
				expect(unlabelled.error).toContain('dist/index.html has no build label')
			})

			it('looks past a root page that only forwards to the locale', async () => {
				const { error, fetched } = await run([answer(200, page(BUILT))], {
					files: {
						'dist/index.html': '<meta http-equiv="refresh" content="0;url=/en/">',
						'dist/en/index.html': page(BUILT),
					},
				})
				expect(error).toBeUndefined()
				expect(fetched[0]!.url).toBe(`${URL_OF_PREVIEW}/en/`)
			})

			it('passes when the home page of the Wrangler URL is the build of dist', async () => {
				const { error, notices, fetched } = await run([answer(200, page(BUILT))], {
					files: {
						'dist/status/index.html': page('e'.repeat(40)),
						'dist/en/index.html': page(BUILT),
					},
					output: `Uploading...\nDeployment complete! Take a peek over at ${URL_OF_PREVIEW}\n`,
				})
				expect(error).toBeUndefined()
				expect(notices).toEqual([expect.stringContaining(BUILT)])
				expect(fetched).toHaveLength(1)
				expect(fetched[0]!.url).toBe(`${URL_OF_PREVIEW}/en/`)
				expect(fetched[0]!.init.redirect).toBe('manual')
				expect(fetched[0]!.init.signal).toBeInstanceOf(AbortSignal)
			})

			describe('of a site with the contact form', () => {
				const files = {
					'dist/en/index.html': page(BUILT),
					'functions/api/contact.ts': '',
				}

				it('passes when the API answers 403 there, after a slow start too', async () => {
					const { error, notices, fetched } = await run(
						[answer(200, page(BUILT)), answer(404), answer(403)],
						{ files },
					)
					expect(error).toBeUndefined()
					expect(notices).toContainEqual(expect.stringContaining('is closed'))
					expect(fetched).toHaveLength(3)
					expect(fetched[2]!.url).toBe(`${URL_OF_PREVIEW}/api/contact`)
					expect(fetched[2]!.init.method).toBe('POST')
				})

				it('gives the API the whole time limit after a page that settled late', async () => {
					const { error, elapsed } = await run(
						[
							...Array<Answer>(8).fill(PENDING),
							answer(200, page(BUILT)),
							...Array<Answer>(8).fill(answer(404)),
							answer(403),
						],
						{ files },
					)
					expect(error).toBeUndefined()
					expect(elapsed).toBeGreaterThan(180_000)
				})

				it('fails when the API answers anything else', async () => {
					const { error } = await run([answer(200, page(BUILT)), answer(400)], { files })
					expect(error).toContain(`${URL_OF_PREVIEW}/api/contact must answer 403`)
					expect(error).toContain('it answers 400')
				})
			})

			it('waits for a slow publication', async () => {
				const { error, fetched } = await run([
					answer(404),
					answer(522),
					new Error('getaddrinfo ENOTFOUND'),
					answer(200, page(OLDER)),
					answer(200, page(BUILT)),
				])
				expect(error).toBeUndefined()
				expect(fetched).toHaveLength(5)
			})

			it.each<[string, Answer, string]>([
				['another build', answer(200, page(OLDER)), `it serves the build ${OLDER}`],
				[
					'the build of the event',
					answer(200, page('a'.repeat(40))),
					'it serves the build',
				],
				['an empty answer', answer(200, ' \n'), 'its answer is empty'],
				['a page without the label', answer(200, page()), 'its page has no build label'],
				['an error status', answer(503), 'it answers 503'],
				['a network error', new Error('socket hang up'), 'socket hang up'],
			])('fails on %s after the time limit, naming it', async (_, last, reason) => {
				const { error, fetched } = await run([last])
				expect(error).toContain(`${URL_OF_PREVIEW}/en/ is not the build ${BUILT}`)
				expect(error).toContain(reason)
				expect(fetched.length).toBeGreaterThan(10)
				expect(fetched.length).toBeLessThan(60)
			})

			// the two quick answers move the last request to 10 s before the limit, less than its own 15 s
			it('cuts a request that hangs at the time limit, not after it', async () => {
				const { error, elapsed } = await run([answer(404), answer(404), PENDING])
				expect(error).toContain('the request failed: timed out')
				expect(elapsed).toBeGreaterThan(170_000)
				expect(elapsed).toBeLessThanOrEqual(180_000)
			})

			it('fails on a login page, naming its host but not the query', async () => {
				const { error } = await run([
					answer(302, '', { location: 'https://team.access.example/login?token=secret' }),
				])
				expect(error).toContain('it redirects to team.access.example;')
				expect(error).toContain('Cloudflare Access')
				expect(error).not.toContain('secret')
			})

			it.each([
				['Wrangler printed no URL', { output: 'Success!' }, 'printed no URL'],
				[
					'dist has no label',
					{ files: { 'dist/en/index.html': page() } },
					'dist/en/index.html has no build label',
				],
				['dist has no home page', { files: {} }, 'no home page to compare'],
			])('fails at once when %s', async (_, options, reason) => {
				const { error, fetched } = await run([answer(200, page(BUILT))], options)
				expect(error).toContain(reason)
				expect(fetched).toEqual([])
			})
		})

		it.each([
			[
				'the Wrangler URL',
				'Deployment complete! https://0a1b2c3d.astrum-scena-demo.pages.dev',
				{ environment_url: 'https://0a1b2c3d.astrum-scena-demo.pages.dev' },
			],
			['no URL when Wrangler printed none', '', {}],
		])('finishes the production GitHub Deployment with %s', async (_, output, url) => {
			const finish = steps('deploy').find((step) => step.name === 'Finish GitHub deployment')!
			expect(finish.env!.WRANGLER_OUTPUT).toBe('${{ steps.deploy.outputs.command-output }}')
			const sent: Record<string, unknown>[] = []
			const github = {
				rest: {
					repos: {
						createDeploymentStatus: async (params: Record<string, unknown>) => {
							sent.push(params)
						},
					},
				},
			}
			await runGithubScript(String(finish.with!.script), github, {
				JOB_STATUS: 'success',
				DEPLOY_ID: '9',
				WRANGLER_OUTPUT: output,
			})
			expect(sent).toEqual([
				{
					owner: 'owner',
					repo: 'repo',
					deployment_id: 9,
					state: 'success',
					log_url: 'https://github.example/owner/repo/actions/runs/7',
					description: 'Deployed to Cloudflare Pages',
					...url,
				},
			])
		})

		it('does not change the production deploy condition, queue or branch', () => {
			expect(deploy.needs).toEqual(['reuse', 'gates', 'live', 'lighthouse'])
			expect(deploy.if).toContain('inputs.deploy')
			expect(deploy.if).toContain("github.event_name == 'push'")
			expect(deploy.if).toContain("github.ref == 'refs/heads/main'")
			expect(deploy.concurrency).toEqual({
				group: 'production-deploy',
				queue: 'max',
				'cancel-in-progress': false,
			})
			const wrangler = steps('deploy').find((step) =>
				step.uses?.startsWith('cloudflare/wrangler-action@'),
			)
			expect(wrangler?.with?.command).toBe('pages deploy --branch=main')
		})
	})
})

describe('ci.yml', () => {
	it('builds the demo through site.yml from the portable site artifact', () => {
		const ci = workflow('ci.yml')
		const demo = Object.values(ci.jobs).find(
			(job) => job.uses === './.github/workflows/site.yml',
		)
		expect(demo?.with?.['site-artifact']).toBeTruthy()
		expect(demo?.with?.deploy).toBe(false)
		expect(demo?.secrets).toBeUndefined()
		// preview uses the same Cloudflare secrets as deploy; the demo passes none, so it skips
		// main checks the core in full, and the site artifact has no git tree to record
		expect(demo?.with?.reuse).toBe(false)
		expect(demo?.permissions).toEqual({
			contents: 'read',
			actions: 'read',
			deployments: 'write',
		})
		const producer = ci.jobs[String(demo?.needs)]!
		const upload = producer.steps!.find(
			(step) => step.with?.name === demo?.with?.['site-artifact'],
		)
		expect(upload?.uses).toMatch(/^actions\/upload-artifact@/)
		expect(producer.steps!.some((step) => step.run?.startsWith('pnpm demo:packed --out'))).toBe(
			true,
		)
	})
	it('checks the site from init on each supported major of pnpm, pnpm 11 at the floor, building the demo once', () => {
		const producer = workflow('ci.yml').jobs['demo-site']!.steps!
		const runs = producer
			.map((step) => step.run ?? '')
			.filter((run) => run.startsWith('pnpm demo:packed'))
		expect(runs.filter((run) => !run.includes(INIT_SITE_ONLY))).toHaveLength(1)
		const { packageManager } = JSON.parse(readFileSync('package.json', 'utf8')) as {
			packageManager: string
		}
		const versions = runs.map((run) => {
			const argv = run.split(' ')
			return initPnpmVersion(argv, packageManager)
		})
		expect(new Set(versions.map((version) => Number(version.split('.')[0])))).toEqual(
			new Set(SUPPORTED_PNPM.majors),
		)
		expect(versions.filter((version) => version.startsWith('11.'))).toEqual([
			SUPPORTED_PNPM.floor,
		])
	})
	const ci = workflow('ci.yml')
	const prText = workflow('pr-text.yml')
	const prJobs = Object.entries({ ...ci.jobs, ...prText.jobs })
	const FORK = '${{ github.event.pull_request.head.repo.full_name != github.repository }}'

	// the four conditions of an API change: the snapshot and the docs in `pnpm check`, the core
	// version and the CHANGELOG entry in check:api-breaking against the merge base of the PR
	it('runs the API gates in the gates job, check:api-breaking on every PR with the full history', () => {
		const gates = ci.jobs.gates!.steps!
		const checkout = gates.find((step) => step.uses?.startsWith('actions/checkout@'))
		expect(checkout?.with?.['fetch-depth']).toBe(0)
		const check = gates.find((step) => step.run === 'pnpm check')
		expect(check).toBeDefined()
		expect(check).not.toHaveProperty('if')
		expect(check).not.toHaveProperty('continue-on-error')
		expect(CHECK_GROUPS.flat()).toEqual(
			expect.arrayContaining(['check:api-snapshot', 'check:api-docs']),
		)
		const breaking = gates.find(
			(step) => step.run === 'pnpm check:api-breaking --base origin/main',
		)
		expect(breaking?.if).toBe("github.event_name == 'pull_request'")
		expect(breaking).not.toHaveProperty('continue-on-error')
		expect(ci.jobs.gates).not.toHaveProperty('if')
		expect(ci.jobs.gates).not.toHaveProperty('continue-on-error')
	})

	// the ruleset requires `e2e` by name; a skipped job reports success, so the gate must run and fail
	// whenever a shard did not pass
	it('runs the e2e specs in shards and on the root variant behind one e2e check that fails unless all passed', () => {
		const shards = ci.jobs['e2e-shard']!
		const count = (shards.strategy!.matrix.shard as number[]).length
		expect(count).toBeGreaterThan(1)
		const run = shards.steps!.find((step) => step.run?.includes('pnpm test:e2e'))!
		expect(run.run!.trim()).toBe(`pnpm test:e2e --no-demo-checks --shard="$SHARD/${count}"`)
		expect(run.env).toEqual({ SHARD: '${{ matrix.shard }}' })
		const root = ci.jobs['e2e-root']!
		expect(root).not.toHaveProperty('continue-on-error')
		expect(root.container).toEqual(shards.container)
		const rootRun = root.steps!.find((step) => step.run?.includes('pnpm test:e2e'))!
		expect(rootRun.run!.trim()).toBe('pnpm test:e2e --root-addresses')
		const gate = ci.jobs.e2e!
		expect(gate.needs).toEqual(['e2e-shard', 'e2e-root'])
		expect(gate.if).toBe('always()')
		expect(gate.steps).toHaveLength(1)
		expect(gate.steps![0]!.run!.trim()).toBe(
			'test "$SHARDS" = success && test "$ROOT" = success',
		)
		expect(gate.steps![0]!.env).toEqual({
			SHARDS: '${{ needs.e2e-shard.result }}',
			ROOT: '${{ needs.e2e-root.result }}',
		})
	})

	it('runs on a PR event that changes its commits, and only pr-text on an edit of its text', () => {
		expect(ci.on.pull_request).toEqual({
			branches: ['main'],
			types: ['opened', 'synchronize', 'reopened'],
		})
		expect(prText.on.pull_request).toEqual({
			branches: ['main'],
			types: ['opened', 'edited', 'synchronize', 'reopened'],
		})
		expect(Object.keys(prText.jobs)).toEqual(['pr-text'])
		// a job skipped on an edit would report success over the result of the head it checked
		for (const file of WORKFLOWS.filter((name) => name !== 'pr-text.yml'))
			expect(
				(workflow(file).on.pull_request as { types?: string[] } | undefined)?.types ?? [],
				file,
			).not.toContain('edited')
	})

	it('checks the title, body and branch of a PR from the event file, failing the job on a leak', () => {
		const job = prText.jobs['pr-text']!
		expect(job).not.toHaveProperty('if')
		const step = job.steps!.find((step) => step.run?.includes('scripts/check-pr-text.ts'))!
		// nothing after the command, so its exit status is the step's
		expect(step.run!.trim()).toBe('node --experimental-strip-types scripts/check-pr-text.ts')
		expect(step.env).toEqual({
			IDENTITY_DENYLIST: '${{ secrets.IDENTITY_DENYLIST }}',
			IDENTITY_FORK_PR: FORK,
		})
		// a failure that may be ignored reports success to the ruleset
		expect(job).not.toHaveProperty('continue-on-error')
		expect(step).not.toHaveProperty('continue-on-error')
	})

	// the runner prints step env into the log, and a long body may exceed one variable
	it('passes no PR text through the env of any step or job', () => {
		for (const [name, job] of prJobs) {
			const envs = [job.env, ...(job.steps ?? []).map((step) => step.env)]
			for (const env of envs)
				for (const value of Object.values(env ?? {}))
					expect(value, name).not.toMatch(
						/pull_request\.(title|body|head\.ref|head\.label)|github\.head_ref/,
					)
		}
	})

	it('puts no expression into a run script', () => {
		for (const [name, job] of prJobs)
			for (const step of job.steps ?? []) expect(step.run ?? '', name).not.toContain('${{')
	})

	it('tells every identity check whether the PR comes from a fork', () => {
		const identitySteps = prJobs
			.flatMap(([, job]) => job.steps ?? [])
			.filter((step) => step.env?.IDENTITY_DENYLIST !== undefined)
		expect(identitySteps).toHaveLength(3)
		for (const step of identitySteps) {
			const fork = step.env!.IDENTITY_FORK_PR
			// the gates job also runs on a push to main, where no pull request exists to compare
			expect([
				FORK,
				FORK.replace('${{ ', "${{ github.event_name == 'pull_request' && "),
			]).toContain(fork)
		}
		const gates = ci.jobs.gates!.steps!.find((step) => step.run === 'pnpm check')!
		expect(gates.env!.IDENTITY_FORK_PR).toContain("github.event_name == 'pull_request' && ")
	})
})
