import { describe, expect, it } from 'vitest'

import { mergeAcceptedFindings, parseAcceptedFindings } from './accepted-findings.ts'
import {
	filterLighthouseReport,
	lhciConfig,
	lhciThemeConfig,
	type LighthouseConfig,
	type LighthouseReport,
	lighthouseShards,
	parseLighthouseConfig,
	unacceptedMessage,
} from './lighthouse.ts'

const THRESHOLDS = {
	performance: 0.5,
	accessibility: 0.6,
	cls: 0.2,
	tbt: 400,
	lcp: 5000,
	fcp: 4000,
}
const CONFIG: LighthouseConfig = {
	schemaVersion: 1,
	groups: [['/a/', '/b/'], ['/'], ['/c/d/']],
	thresholds: THRESHOLDS,
}

describe('lhciConfig', () => {
	it("asserts the core's levels on the median of three runs, whatever numbers the site writes", () => {
		for (const thresholds of [THRESHOLDS, { ...THRESHOLDS, performance: 1, cls: 0.001 }]) {
			const { assert, collect } = lhciConfig({ ...CONFIG, thresholds }, 1, '/site/dist').ci
			expect(collect.numberOfRuns).toBe(3)
			expect(assert.assertions).toEqual({
				'categories:performance': [
					'error',
					{ minScore: thresholds.performance, aggregationMethod: 'median' },
				],
				'categories:accessibility': [
					'error',
					{ minScore: thresholds.accessibility, aggregationMethod: 'median' },
				],
				'cumulative-layout-shift': [
					'error',
					{ maxNumericValue: thresholds.cls, aggregationMethod: 'median' },
				],
				'total-blocking-time': [
					'error',
					{ maxNumericValue: thresholds.tbt, aggregationMethod: 'median' },
				],
				'largest-contentful-paint': [
					'warn',
					{ maxNumericValue: thresholds.lcp, aggregationMethod: 'median' },
				],
				'first-contentful-paint': [
					'warn',
					{ maxNumericValue: thresholds.fcp, aggregationMethod: 'median' },
				],
			})
		}
	})

	it('measures the URLs of its own group on the static build and keeps the reports on disk', () => {
		const { collect, upload } = lhciConfig(CONFIG, 3, '/site/dist').ci
		expect(collect).toMatchObject({
			staticDistDir: '/site/dist',
			url: ['http://localhost/c/d/'],
		})
		expect(lhciConfig(CONFIG, 1, '/site/dist').ci.collect.url).toEqual([
			'http://localhost/a/',
			'http://localhost/b/',
		])
		expect(upload.target).toBe('filesystem')
		expect(JSON.stringify(lhciConfig(CONFIG, 2, 'dist'))).not.toContain(
			'temporary-public-storage',
		)
	})

	it('fails on a shard the file has not, naming its shards', () => {
		expect(() => lhciConfig(CONFIG, 4, 'dist')).toThrow(
			'shard 4 is not in lighthouse.yaml; its shards: 1, 2, 3',
		)
	})
})

describe('lhciThemeConfig', () => {
	it('measures accessibility once with storage kept and a puppeteer script', () => {
		const { collect, assert } = lhciThemeConfig(
			CONFIG,
			1,
			'/site/dist',
			'light',
			'/tmp/theme.cjs',
		).ci
		expect(collect.numberOfRuns).toBe(1)
		expect(collect.puppeteerScript).toBe('/tmp/theme.cjs')
		expect(collect.settings).toEqual({
			onlyCategories: ['accessibility'],
			disableStorageReset: true,
		})
		expect(Object.keys(assert.assertions)).toEqual(['categories:accessibility'])
	})
})

const REPORT = (
	items: { selector: string }[],
	extras: Partial<LighthouseReport> = {},
): LighthouseReport => ({
	finalUrl: 'http://localhost/en/',
	categories: {
		accessibility: {
			score: 0.5,
			auditRefs: [
				{ id: 'color-contrast', weight: 7 },
				{ id: 'label-content-name-mismatch', weight: 0 },
				{ id: 'html-has-lang', weight: 3 },
			],
		},
	},
	audits: {
		'color-contrast': {
			score: items.length === 0 ? 1 : 0,
			scoreDisplayMode: 'binary',
			details: { items: items.map((item) => ({ node: { selector: item.selector } })) },
		},
		'label-content-name-mismatch': {
			score: 0,
			scoreDisplayMode: 'binary',
			details: { items: [{ node: { selector: 'a.lang' } }] },
		},
		'html-has-lang': { score: 1, scoreDisplayMode: 'binary' },
	},
	...extras,
})

const FINDINGS = mergeAcceptedFindings(
	parseAcceptedFindings({
		schemaVersion: 1,
		findings: [
			{
				check: 'lighthouse',
				audit: 'color-contrast',
				selector: '.site-footer__copyright span',
				reason: 'faded copyright',
			},
		],
	}),
	undefined,
).filter((finding) => finding.check === 'lighthouse')

describe('filterLighthouseReport', () => {
	it('passes an audit whose every element is accepted and recomputes the category', () => {
		const original = REPORT([
			{ selector: 'p.site-footer__copyright > span' },
			{ selector: 'p.site-footer__copyright > span:nth-child(2)' },
		])
		const filtered = filterLighthouseReport(original, FINDINGS, 'dark')
		expect(filtered.unaccepted).toEqual([])
		expect(filtered.accepted).toHaveLength(2)
		expect(filtered.report.audits['color-contrast']!.score).toBe(1)
		expect(filtered.report.categories.accessibility!.score).toBe(1)
		expect(original.audits['color-contrast']!.score).toBe(0)
	})

	it('names the unaccepted selector of a partly accepted audit', () => {
		const filtered = filterLighthouseReport(
			REPORT([
				{ selector: 'p.site-footer__copyright > span' },
				{ selector: 'button.contact-form__submit' },
			]),
			FINDINGS,
			'dark',
		)
		expect(filtered.report.audits['color-contrast']!.score).toBe(0)
		expect(filtered.unaccepted).toEqual([
			{
				theme: 'dark',
				url: 'http://localhost/en/',
				audit: 'color-contrast',
				selector: 'button.contact-form__submit',
			},
		])
		expect(unacceptedMessage(filtered.unaccepted[0]!)).toBe(
			'lighthouse: dark http://localhost/en/ color-contrast button.contact-form__submit is not in the accepted findings',
		)
	})

	it('ignores an audit with weight 0', () => {
		const filtered = filterLighthouseReport(REPORT([]), FINDINGS, 'dark')
		expect(filtered.unaccepted).toEqual([])
		expect(filtered.report.audits['label-content-name-mismatch']!.score).toBe(0)
	})

	it('keeps the category unscored when a weighted audit has no score, as lighthouse does', () => {
		const report = REPORT([{ selector: 'p.site-footer__copyright > span' }])
		report.audits['html-has-lang'] = { score: null, scoreDisplayMode: 'error' }
		const filtered = filterLighthouseReport(report, FINDINGS, 'dark')
		expect(filtered.report.audits['color-contrast']!.score).toBe(1)
		expect(filtered.report.categories.accessibility!.score).toBeNull()
	})

	it('accepts a failed audit without elements only through a record without a selector', () => {
		const report = REPORT([])
		report.audits['html-has-lang'] = { score: 0, scoreDisplayMode: 'binary' }
		const bare = filterLighthouseReport(report, FINDINGS, 'dark')
		expect(bare.unaccepted).toEqual([
			{ theme: 'dark', url: 'http://localhost/en/', audit: 'html-has-lang' },
		])
		expect(bare.report.categories.accessibility!.score).toBe(0.7)
		const withRecord = mergeAcceptedFindings(
			parseAcceptedFindings({
				schemaVersion: 1,
				findings: [{ check: 'lighthouse', audit: 'html-has-lang', reason: 'no lang' }],
			}),
			undefined,
		).filter((finding) => finding.check === 'lighthouse')
		const accepted = filterLighthouseReport(report, withRecord, 'dark')
		expect(accepted.unaccepted).toEqual([])
		expect(accepted.accepted).toEqual([
			{ theme: 'dark', url: 'http://localhost/en/', audit: 'html-has-lang' },
		])
		expect(accepted.report.categories.accessibility!.score).toBe(1)
	})
})

describe('lighthouseShards', () => {
	it('numbers each group from 1', () => {
		expect(lighthouseShards(CONFIG)).toEqual([1, 2, 3])
	})
})

describe('parseLighthouseConfig', () => {
	it('accepts the file it describes', () => {
		expect(parseLighthouseConfig(CONFIG)).toEqual(CONFIG)
	})

	it('names the file and the field of each error', () => {
		const fails = (value: unknown, message: string) =>
			expect(() => parseLighthouseConfig(value)).toThrow(message)
		fails(
			{ groups: CONFIG.groups, thresholds: THRESHOLDS },
			'lighthouse.yaml: missing schemaVersion; supported: 1',
		)
		fails({ ...CONFIG, groups: [] }, 'lighthouse.yaml: groups:')
		fails({ ...CONFIG, groups: [[]] }, 'lighthouse.yaml: groups.0:')
		fails(
			{ ...CONFIG, groups: [['/a']] },
			'lighthouse.yaml: groups.0.0: a URL path like /en/articles/x/',
		)
		fails(
			{ ...CONFIG, groups: [['/a/'], ['/b/', '/a/']] },
			'lighthouse.yaml: groups.1.1: /a/ is listed twice',
		)
		fails(
			{ ...CONFIG, thresholds: { ...THRESHOLDS, performance: 1.1 } },
			'lighthouse.yaml: thresholds.performance:',
		)
		fails(
			{ ...CONFIG, thresholds: { ...THRESHOLDS, accessibility: 0 } },
			'lighthouse.yaml: thresholds.accessibility:',
		)
		fails(
			{ ...CONFIG, thresholds: { ...THRESHOLDS, tbt: 0 } },
			'lighthouse.yaml: thresholds.tbt:',
		)
		fails(
			{ ...CONFIG, thresholds: { ...THRESHOLDS, ttfb: 100 } },
			'lighthouse.yaml: thresholds.ttfb: unrecognized key',
		)
		fails({ ...CONFIG, numberOfRuns: 1 }, 'lighthouse.yaml: numberOfRuns: unrecognized key')
	})
})
