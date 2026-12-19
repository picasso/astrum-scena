import { describe, expect, it } from 'vitest'

import {
	lhciConfig,
	type LighthouseConfig,
	lighthouseShards,
	parseLighthouseConfig,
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
