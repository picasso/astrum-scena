import { spawnSync } from 'node:child_process'
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'

import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { stringify } from 'yaml'

import { writeSiteConfig } from '../../config/__fixtures__/site-files.ts'
import { CORE_ROOT } from '../../core-root.ts'
import { PAGE_BUDGET_PATH, pageFile } from '../../lib/built-site/page-budget.ts'
import { lhciConfig, LIGHTHOUSE_PATH, type LighthouseConfig } from '../../lib/lighthouse.ts'
import { runAstrumScena } from '../__fixtures__/index.ts'
import type { ProcessRunner } from '../context.ts'
import { lhciBin } from './lighthouse.ts'

const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-lighthouse-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

// these commands and gates read only their own file; the dispatcher needs the site config to be there
const site = writeSiteConfig(path.join(scratch, 'site'), 'schemaVersion: 4\n')
const dist = path.join(site, 'dist')

const THRESHOLDS = {
	performance: 0.9,
	accessibility: 0.9,
	cls: 0.1,
	tbt: 300,
	lcp: 3000,
	fcp: 2000,
}
const LIGHTHOUSE: LighthouseConfig = {
	schemaVersion: 1,
	groups: [['/en/', '/en/a/'], ['/ru/']],
	thresholds: THRESHOLDS,
}
const writeLighthouse = (value: unknown) =>
	writeFileSync(path.join(site, LIGHTHOUSE_PATH), stringify(value))
const writeBudget = (value: unknown) =>
	writeFileSync(path.join(site, PAGE_BUDGET_PATH), stringify(value))

beforeEach(() => {
	rmSync(dist, { recursive: true, force: true })
	for (const urlPath of LIGHTHOUSE.groups.flat()) {
		mkdirSync(path.join(dist, urlPath), { recursive: true })
		writeFileSync(path.join(dist, pageFile(urlPath)), '<html></html>')
	}
	writeLighthouse(LIGHTHOUSE)
	writeBudget({
		schemaVersion: 1,
		pages: [{ name: 'home', route: '/en/', css: { raw: 1, gzip: 1 }, js: { raw: 1, gzip: 1 } }],
	})
})

const run = (argv: string[], options: Parameters<typeof runAstrumScena>[2] = {}) =>
	runAstrumScena(site, argv, options)

describe('check lighthouse-config', () => {
	it('passes a file that parses and counts its URLs and shards', async () => {
		const result = await run(['check', 'lighthouse-config'])
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toBe(
			`check lighthouse-config OK (${LIGHTHOUSE_PATH}: 3 URLs in 2 shards)\n`,
		)
	})

	it('fails without the file, naming it', async () => {
		unlinkSync(path.join(site, LIGHTHOUSE_PATH))
		const result = await run(['check', 'lighthouse-config'])
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(`check lighthouse-config FAIL: ${LIGHTHOUSE_PATH} missing`)
	})

	it('fails on a threshold out of range or an extra key, naming the file and the field', async () => {
		writeLighthouse({ ...LIGHTHOUSE, thresholds: { ...THRESHOLDS, performance: 2 } })
		const range = await run(['check', 'lighthouse-config'])
		expect(range.status).toBe(1)
		expect(range.stderr).toContain(`${LIGHTHOUSE_PATH}: thresholds.performance:`)
		writeLighthouse({ ...LIGHTHOUSE, numberOfRuns: 1 })
		const extra = await run(['check', 'lighthouse-config'])
		expect(extra.status).toBe(1)
		expect(extra.stderr).toContain(`${LIGHTHOUSE_PATH}: numberOfRuns: unrecognized key`)
	})
})

describe('check page-budget', () => {
	it('passes a budget that records every page', async () => {
		const result = await run(['check', 'page-budget'])
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toBe(`check page-budget OK (${PAGE_BUDGET_PATH}: 1 pages)\n`)
	})

	it('fails without the file, naming it', async () => {
		unlinkSync(path.join(site, PAGE_BUDGET_PATH))
		const result = await run(['check', 'page-budget'])
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(`check page-budget FAIL: ${PAGE_BUDGET_PATH} missing`)
	})

	it('fails on a page without numbers, naming it and dist budget --write', async () => {
		writeBudget({ schemaVersion: 1, pages: [{ name: 'home', route: '/en/' }] })
		const result = await run(['check', 'page-budget'])
		expect(result.status).toBe(1)
		expect(result.stderr).toBe(
			`check page-budget FAIL: ${PAGE_BUDGET_PATH} records no budget for home /en/; build the site, then run astrum-scena dist budget --write\n`,
		)
	})

	it('fails on a file that breaks its schema, naming the file and the field', async () => {
		writeBudget({ schemaVersion: 1, pages: [{ name: 'home', route: 'en' }] })
		const result = await run(['check', 'page-budget'])
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(`${PAGE_BUDGET_PATH}: pages.0.route:`)
	})
})

describe('lighthouse shards', () => {
	it('prints the matrix and writes it to GITHUB_OUTPUT', async () => {
		const output = path.join(scratch, 'github-output')
		writeFileSync(output, 'earlier=1\n')
		const result = await run(['lighthouse', 'shards'], { env: { GITHUB_OUTPUT: output } })
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toBe('[1,2]\n')
		expect(readFileSync(output, 'utf8')).toBe('earlier=1\nshards=[1,2]\n')
	})

	it('fails without the file, naming it', async () => {
		unlinkSync(path.join(site, LIGHTHOUSE_PATH))
		const result = await run(['lighthouse', 'shards'])
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(`lighthouse shards FAIL: ${LIGHTHOUSE_PATH} missing`)
	})
})

describe('lighthouse run', () => {
	type Call = { command: string; args: readonly string[]; cwd: string; config: unknown }
	const recorder = (status = 0) => {
		const calls: Call[] = []
		const spawn: ProcessRunner = (command, args, { cwd }) => {
			const file = args.find((arg) => arg.startsWith('--config='))!.slice('--config='.length)
			calls.push({ command, args, cwd, config: JSON.parse(readFileSync(file, 'utf8')) })
			return status
		}
		return { calls, spawn }
	}

	it("runs the core's lhci autorun in the site root on the URLs of the shard", async () => {
		const { calls, spawn } = recorder()
		const result = await run(['lighthouse', 'run', '--shard', '2'], { spawn })
		expect(result.status, result.stderr).toBe(0)
		expect(calls).toHaveLength(1)
		const [call] = calls
		expect(call!.command).toBe(process.execPath)
		expect(call!.args.slice(0, 2)).toEqual([lhciBin(CORE_ROOT), 'autorun'])
		// a report that fails to reach the disk fails the shard, not only warns
		expect(call!.args).toContain('--failOnUploadFailure')
		expect(existsSync(lhciBin(CORE_ROOT))).toBe(true)
		expect(call!.cwd).toBe(site)
		// the file lhci reads is the core's config of the shard, assertions and upload included
		expect(call!.config).toEqual(lhciConfig(LIGHTHOUSE, 2, dist))
		expect(call!.config).toMatchObject({
			ci: {
				collect: {
					staticDistDir: dist,
					url: ['http://localhost/ru/'],
					numberOfRuns: 3,
				},
			},
		})
		// the config is written for the run only
		const file = call!.args[2]!.slice('--config='.length)
		expect(existsSync(file)).toBe(false)
	})

	it('fails when lhci fails, so a red median fails the job', async () => {
		const { spawn } = recorder(1)
		const result = await run(['lighthouse', 'run', '--shard', '1'], { spawn })
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('lighthouse run FAIL: lhci exited with 1 on shard 1')
	})

	it('fails on a shard the file has not, naming its shards, and runs nothing', async () => {
		const { calls, spawn } = recorder()
		for (const shard of ['3', '0', 'x']) {
			const result = await run(['lighthouse', 'run', '--shard', shard], { spawn })
			expect(result.status).toBe(1)
			expect(result.stderr).toContain(
				`--shard needs one of the shards of ${LIGHTHOUSE_PATH}: 1, 2, not ${shard}`,
			)
		}
		expect((await run(['lighthouse', 'run'], { spawn })).stderr).toContain('--shard needs')
		expect(calls).toEqual([])
	})

	it('fails on a path of the shard the build has no page for, naming it, and runs nothing', async () => {
		const { calls, spawn } = recorder()
		rmSync(path.join(dist, pageFile('/en/a/')))
		const result = await run(['lighthouse', 'run', '--shard', '1'], { spawn })
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(
			`lighthouse run FAIL: the build dist has no page for /en/a/ (en/a/index.html) of ${LIGHTHOUSE_PATH}`,
		)
		expect(calls).toEqual([])
	})

	it('fails without the file or the build, naming it', async () => {
		const { calls, spawn } = recorder()
		const build = await run(['lighthouse', 'run', '--shard', '1', '--dist', 'none'], { spawn })
		expect(build.status).toBe(1)
		expect(build.stderr).toContain('lighthouse run FAIL: none/ missing; run astro build')
		unlinkSync(path.join(site, LIGHTHOUSE_PATH))
		const file = await run(['lighthouse', 'run', '--shard', '1'], { spawn })
		expect(file.status).toBe(1)
		expect(file.stderr).toContain(`lighthouse run FAIL: ${LIGHTHOUSE_PATH} missing`)
		expect(calls).toEqual([])
	})
})

// the assertions of the core's config, run by the core's own lhci on three synthetic reports, so a
// change of lhci or of the aggregation that lets a red median through fails here, without Chrome
describe("lhci assert on the core's config", () => {
	type Run = {
		performance: number
		accessibility: number
		cls: number
		tbt: number
		lcp: number
		fcp: number
		interactive: number
	}
	const GREEN: Run = {
		performance: 0.95,
		accessibility: 0.95,
		cls: 0.05,
		tbt: 100,
		lcp: 2000,
		fcp: 1000,
		interactive: 2000,
	}
	const report = (values: Run) => ({
		finalUrl: 'http://localhost/en/',
		categories: {
			performance: { id: 'performance', score: values.performance },
			accessibility: { id: 'accessibility', score: values.accessibility },
		},
		audits: Object.fromEntries(
			(
				[
					['cumulative-layout-shift', values.cls],
					['total-blocking-time', values.tbt],
					['largest-contentful-paint', values.lcp],
					['first-contentful-paint', values.fcp],
					['interactive', values.interactive],
				] as const
			).map(([id, numericValue]) => [id, { id, score: 1, numericValue }]),
		),
	})
	const assertRuns = (runs: readonly Partial<Run>[]) => {
		const directory = mkdtempSync(path.join(scratch, 'assert-'))
		mkdirSync(path.join(directory, '.lighthouseci'))
		runs.forEach((values, index) =>
			writeFileSync(
				path.join(directory, '.lighthouseci', `lhr-${index + 1}.json`),
				JSON.stringify(report({ ...GREEN, ...values })),
			),
		)
		const config = path.join(directory, 'lighthouserc.json')
		writeFileSync(config, JSON.stringify(lhciConfig(LIGHTHOUSE, 1, 'dist')))
		const result = spawnSync(
			process.execPath,
			[lhciBin(CORE_ROOT), 'assert', `--config=${config}`],
			{ cwd: directory, encoding: 'utf8' },
		)
		return { status: result.status, stderr: stripVTControlCharacters(result.stderr) }
	}

	it('fails a red median of a score, though the best run passes', () => {
		const result = assertRuns([{ performance: 0.6 }, { performance: 0.7 }, { performance: 1 }])
		expect(result.status, result.stderr).toBe(1)
		expect(result.stderr).toContain('categories.performance failure for minScore')
	})

	it('fails a red median of TBT, though the run with the median FCP and interactive passes', () => {
		const result = assertRuns([
			{ tbt: 100, fcp: 1000, interactive: 2000 },
			{ tbt: 400, fcp: 900, interactive: 1500 },
			{ tbt: 500, fcp: 1100, interactive: 2500 },
		])
		expect(result.status, result.stderr).toBe(1)
		expect(result.stderr).toContain('total-blocking-time failure for maxNumericValue')
	})

	it('passes a green median with one bad run, and LCP and FCP over their thresholds only warn', () => {
		const result = assertRuns([
			{ performance: 0.5, accessibility: 0.5, cls: 0.5, tbt: 900 },
			{ lcp: 9000, fcp: 9000 },
			{ lcp: 9000, fcp: 9000 },
		])
		expect(result.status, result.stderr).toBe(0)
		expect(result.stderr).toContain('largest-contentful-paint warning for maxNumericValue')
		expect(result.stderr).toContain('first-contentful-paint warning for maxNumericValue')
	})
})
