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
import { createRequire } from 'node:module'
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
	rmSync(path.join(site, '.lighthouseci'), { recursive: true, force: true })
	rmSync(path.join(site, 'accepted-findings.yaml'), { force: true })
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

const passingReport = (selector = 'p.site-footer__copyright > span') => ({
	finalUrl: 'http://localhost/ru/',
	categories: {
		performance: { id: 'performance', score: 1 },
		accessibility: {
			id: 'accessibility',
			score: 0.9,
			auditRefs: [
				{ id: 'color-contrast', weight: 7 },
				{ id: 'label-content-name-mismatch', weight: 0 },
			],
		},
	},
	audits: {
		'color-contrast': {
			id: 'color-contrast',
			score: 0,
			scoreDisplayMode: 'binary',
			details: { items: [{ node: { selector } }] },
		},
		'label-content-name-mismatch': {
			id: 'label-content-name-mismatch',
			score: 0,
			scoreDisplayMode: 'binary',
			details: { items: [{ node: { selector: 'a.lang' } }] },
		},
		'cumulative-layout-shift': { id: 'cumulative-layout-shift', score: 1, numericValue: 0 },
		'total-blocking-time': { id: 'total-blocking-time', score: 1, numericValue: 0 },
		'largest-contentful-paint': { id: 'largest-contentful-paint', score: 1, numericValue: 0 },
		'first-contentful-paint': { id: 'first-contentful-paint', score: 1, numericValue: 0 },
	},
})

describe('check accepted-findings', () => {
	it('passes the core list when the site has no file', async () => {
		const result = await run(['check', 'accepted-findings'])
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain('check accepted-findings OK')
	})

	it('fails on an extra key, a missing reason or a bad selector, naming the file and the field', async () => {
		writeFileSync(
			path.join(site, 'accepted-findings.yaml'),
			stringify({ schemaVersion: 1, findings: [], extra: true }),
		)
		const extra = await run(['check', 'accepted-findings'])
		expect(extra.status).toBe(1)
		expect(extra.stderr).toContain('accepted-findings.yaml: extra: unrecognized key')
		writeFileSync(
			path.join(site, 'accepted-findings.yaml'),
			stringify({
				schemaVersion: 1,
				findings: [{ check: 'lighthouse', audit: 'color-contrast', selector: '.x' }],
			}),
		)
		const reason = await run(['check', 'accepted-findings'])
		expect(reason.status).toBe(1)
		expect(reason.stderr).toContain('accepted-findings.yaml: findings.0.reason:')
		writeFileSync(
			path.join(site, 'accepted-findings.yaml'),
			stringify({
				schemaVersion: 1,
				findings: [
					{
						check: 'lighthouse',
						audit: 'color-contrast',
						selector: 'div > span',
						reason: 'bad',
					},
				],
			}),
		)
		const selector = await run(['check', 'accepted-findings'])
		expect(selector.status).toBe(1)
		expect(selector.stderr).toContain('accepted-findings.yaml: findings.0.selector:')
	})
})

type Call = { command: string; args: readonly string[]; cwd: string; config: unknown }
const recorder = (status = 0, report = passingReport()) => {
	const calls: Call[] = []
	const spawn: ProcessRunner = (command, args, { cwd }) => {
		const file = args.find((arg) => arg.startsWith('--config='))!.slice('--config='.length)
		calls.push({ command, args, cwd, config: JSON.parse(readFileSync(file, 'utf8')) })
		if (args.includes('collect')) {
			mkdirSync(path.join(cwd, '.lighthouseci'), { recursive: true })
			writeFileSync(path.join(cwd, '.lighthouseci', 'lhr-1.json'), JSON.stringify(report))
		}
		if (args.includes('assert'))
			writeFileSync(
				path.join(cwd, '.lighthouseci', 'assertion-results.json'),
				JSON.stringify([{ pass: args[2] }]),
			)
		return status
	}
	return { calls, spawn }
}

describe('lighthouse run', () => {
	it("runs the core's lhci collect, assert and upload in the site root on the URLs of the shard", async () => {
		const { calls, spawn } = recorder()
		const result = await run(['lighthouse', 'run', '--shard', '2'], { spawn })
		expect(result.status, result.stderr).toBe(0)
		expect(calls[0]!.command).toBe(process.execPath)
		expect(calls[0]!.args.slice(0, 2)).toEqual([lhciBin(CORE_ROOT), 'collect'])
		expect(calls.some((call) => call.args.includes('assert'))).toBe(true)
		expect(calls.find((call) => call.args.includes('upload'))!.args.slice(1)).toEqual([
			'upload',
			calls[0]!.args[2],
		])
		expect(existsSync(lhciBin(CORE_ROOT))).toBe(true)
		expect(calls[0]!.cwd).toBe(site)
		expect(calls[0]!.config).toEqual(lhciConfig(LIGHTHOUSE, 2, dist))
		expect(calls[0]!.config).toMatchObject({
			ci: {
				collect: {
					staticDistDir: dist,
					url: ['http://localhost/ru/'],
					numberOfRuns: 3,
				},
			},
		})
		expect(calls.filter((call) => call.args.includes('collect'))).toHaveLength(3)
		const output = path.join(site, '.lighthouseci')
		const lhr = (...parts: string[]) =>
			JSON.parse(
				readFileSync(path.join(output, ...parts, 'lhr-1.json'), 'utf8'),
			) as ReturnType<typeof passingReport>
		expect(lhr('original', 'main')).toEqual(passingReport())
		expect(lhr('main').audits['color-contrast'].score).toBe(1)
		expect(lhr('main').categories.accessibility.score).toBe(1)
		for (const pass of ['main', 'dark', 'light'])
			expect(existsSync(path.join(output, pass, 'assertion-results.json'))).toBe(true)
		expect(
			(
				JSON.parse(readFileSync(path.join(output, 'accepted-findings.json'), 'utf8')) as {
					matched: string[]
				}
			).matched,
		).toEqual([
			expect.stringContaining(':lighthouse:color-contrast:.site-footer__copyright span:'),
		])
		const file = calls[0]!.args[2]!.slice('--config='.length)
		expect(existsSync(file)).toBe(false)
	})

	it('fails a new finding that no record matches', async () => {
		const { spawn } = recorder(0, passingReport('div.unknown-contrast'))
		const result = await run(['lighthouse', 'run', '--shard', '2'], { spawn })
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(
			'lighthouse: dark http://localhost/ru/ color-contrast div.unknown-contrast is not in the accepted findings',
		)
	})

	it('fails a partly accepted audit and names the second selector', async () => {
		const report = passingReport()
		report.audits['color-contrast']!.details = {
			items: [
				{ node: { selector: 'p.site-footer__copyright > span' } },
				{ node: { selector: 'div.unknown-contrast' } },
			],
		}
		const { spawn } = recorder(0, report)
		const result = await run(['lighthouse', 'run', '--shard', '2'], { spawn })
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('div.unknown-contrast is not in the accepted findings')
		expect(result.stderr).not.toContain('site-footer__copyright > span is not')
	})

	it('labels a force-dark page dark in the light pass, so a dark-only record accepts it there', async () => {
		writeFileSync(
			path.join(site, 'accepted-findings.yaml'),
			stringify({
				schemaVersion: 1,
				findings: [
					{
						check: 'lighthouse',
						audit: 'color-contrast',
						selector: '.dark-only',
						theme: 'dark',
						reason: 'a dark-only decision',
					},
				],
			}),
		)
		const light = await run(['lighthouse', 'run', '--shard', '2'], {
			spawn: recorder(0, passingReport('div.dark-only')).spawn,
		})
		expect(light.status).toBe(1)
		expect(light.stderr).toContain(
			'lighthouse: light http://localhost/ru/ color-contrast div.dark-only is not in the accepted findings',
		)
		writeFileSync(
			path.join(dist, pageFile('/ru/')),
			'<html lang="ru" data-theme-mode="force-dark"></html>',
		)
		const forced = await run(['lighthouse', 'run', '--shard', '2'], {
			spawn: recorder(0, passingReport('div.dark-only')).spawn,
		})
		expect(forced.status, forced.stderr).toBe(0)
	})

	it('runs a theme script that fails when the page does not show the saved theme', async () => {
		const { spawn } = recorder()
		expect((await run(['lighthouse', 'run', '--shard', '2'], { spawn })).status).toBe(0)
		const script = createRequire(import.meta.url)(
			path.join(site, '.lighthouseci', 'theme-light.cjs'),
		) as (browser: unknown, context: { url: string }) => Promise<void>
		const browser = (shown: { mode: string; shown: string }) => {
			const saved: string[] = []
			return {
				saved,
				newPage: async () => ({
					goto: async () => undefined,
					reload: async () => undefined,
					close: async () => undefined,
					evaluate: async (
						callback: (value?: string) => unknown,
						value?: string,
					): Promise<unknown> => {
						if (value === undefined) return shown
						saved.push(value)
						return undefined
					},
				}),
			}
		}
		const applied = browser({ mode: 'dark', shown: 'light' })
		await script(applied, { url: 'http://localhost/ru/' })
		expect(applied.saved).toEqual(['light'])
		await expect(
			script(browser({ mode: 'dark', shown: 'dark' }), { url: 'http://localhost/ru/' }),
		).rejects.toThrow('http://localhost/ru/ shows the dark theme after saving light')
		await script(browser({ mode: 'force-dark', shown: 'dark' }), {
			url: 'http://localhost/en/',
		})
	})

	it('drops the passes and the match log of an earlier run before it starts', async () => {
		const output = path.join(site, '.lighthouseci')
		mkdirSync(path.join(output, 'light'), { recursive: true })
		writeFileSync(path.join(output, 'light', 'lhr-9.json'), '{}')
		writeFileSync(path.join(output, 'accepted-findings.json'), '{"matched":[]}')
		const result = await run(['lighthouse', 'run', '--shard', '1'], {
			spawn: recorder(1).spawn,
		})
		expect(result.status).toBe(1)
		expect(existsSync(path.join(output, 'light', 'lhr-9.json'))).toBe(false)
		expect(existsSync(path.join(output, 'accepted-findings.json'))).toBe(false)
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

describe('lighthouse stale', () => {
	it('warns about a record that matched no shard and stays green', async () => {
		const reports = path.join(scratch, 'reports')
		mkdirSync(path.join(reports, 'lighthouse-1'), { recursive: true })
		writeFileSync(
			path.join(reports, 'lighthouse-1', 'accepted-findings.json'),
			JSON.stringify({ matched: [] }),
		)
		const result = await run(['lighthouse', 'stale', '--reports', reports], {
			env: { GITHUB_ACTIONS: 'true' },
		})
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain('::warning::')
		expect(result.stderr).toContain('src/accepted-findings.yaml')
		expect(result.stdout).toContain('lighthouse stale OK')
	})

	it('reads the match logs of every shard and warns only about records no shard matched', async () => {
		writeFileSync(
			path.join(site, 'accepted-findings.yaml'),
			stringify({
				schemaVersion: 1,
				findings: [
					{
						check: 'lighthouse',
						audit: 'color-contrast',
						selector: '.site-footer__copyright',
						reason: 'the site accepts the element the core accepts',
					},
				],
			}),
		)
		const { spawn } = recorder()
		expect((await run(['lighthouse', 'run', '--shard', '2'], { spawn })).status).toBe(0)
		const reports = path.join(scratch, 'shard-reports')
		rmSync(reports, { recursive: true, force: true })
		mkdirSync(path.join(reports, 'lighthouse-1'), { recursive: true })
		mkdirSync(path.join(reports, 'lighthouse-2'), { recursive: true })
		writeFileSync(
			path.join(reports, 'lighthouse-1', 'accepted-findings.json'),
			JSON.stringify({ matched: [] }),
		)
		writeFileSync(
			path.join(reports, 'lighthouse-2', 'accepted-findings.json'),
			readFileSync(path.join(site, '.lighthouseci', 'accepted-findings.json')),
		)
		const result = await run(['lighthouse', 'stale', '--reports', reports])
		expect(result.status, result.stderr).toBe(0)
		expect(result.stderr).not.toContain('.site-footer__copyright span matched no')
		expect(result.stderr).not.toContain('.site-footer__copyright matched no')
		expect(result.stderr).toContain('.wrap-around__caption matched no Lighthouse report')
		expect(result.stdout).toContain('2 shards')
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
