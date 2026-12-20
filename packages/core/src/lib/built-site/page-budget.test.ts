import { gzipSync } from 'node:zlib'

import { describe, expect, it } from 'vitest'

import { withDist } from './__fixtures__/dist.ts'
import {
	allowedBytes,
	compareBudget,
	cssWeight,
	DEFAULT_BUDGET_TOLERANCE,
	jsWeight,
	missingRoutes,
	type PageBudget,
	parsePageBudget,
	unwrittenPages,
} from './page-budget.ts'

const weight = (...parts: string[]) => ({
	raw: parts.reduce((sum, part) => sum + Buffer.byteLength(part), 0),
	gzip: parts.reduce((sum, part) => sum + gzipSync(Buffer.from(part)).length, 0),
})

const ENTRY = 'import "./shared.js";import{a}from"/_astro/util.js";import("/_astro/lazy.js")'
const SHARED = 'export const s=1'
const UTIL = 'import "./shared.js";import "./leaf.js";export const a=2'
// reachable only through UTIL
const LEAF = 'export const l=4'
const ISLAND = 'export default function I(){}'
const INLINE = 'console.log(1)'
const CSS = 'p{color:red}'
const STYLE = 'h1{margin:0}'

// a page with every kind of script and stylesheet a build writes, and some it must not count
const PAGE = [
	'<link rel="stylesheet" href="/_astro/page.css">',
	'<link href="https://fonts.example/x.css" rel="stylesheet">',
	'<link rel="preload" href="/_astro/other.css">',
	`<style>${STYLE}</style>`,
	'<script type="module" src="/_astro/entry.js"></script>',
	'<script src="https://cdn.example/x.js"></script>',
	`<script>${INLINE}</script>`,
	'<script type="application/ld+json">{"@type":"Thing"}</script>',
	'<astro-island component-url="/_astro/island.js" renderer-url="/_astro/entry.js"></astro-island>',
	'<astro-island component-url="https://cdn.example/island.js"></astro-island>',
].join('')

const BUILD = {
	'en/index.html': PAGE,
	'_astro/page.css': CSS,
	'_astro/other.css': 'a{}',
	'_astro/entry.js': ENTRY,
	'_astro/shared.js': SHARED,
	'_astro/util.js': UTIL,
	'_astro/leaf.js': LEAF,
	'_astro/island.js': ISLAND,
	'_astro/lazy.js': 'export const lazy=3',
}

const budgetFor = (pages: PageBudget['pages'], tolerance?: number): PageBudget =>
	tolerance === undefined ? { schemaVersion: 1, pages } : { schemaVersion: 1, tolerance, pages }

describe('jsWeight and cssWeight', () => {
	it('count every script before interaction once, static imports transitively, each gzipped apart', () => {
		withDist(BUILD, (dist) => {
			expect(jsWeight(dist, '/en/')).toEqual(
				weight(ENTRY, SHARED, UTIL, LEAF, ISLAND, INLINE),
			)
			expect(cssWeight(dist, '/en/')).toEqual(weight(CSS, STYLE))
		})
	})

	it('name a file of the site a page loads that the build lacks', () => {
		withDist({ ...BUILD, '_astro/util.js': undefined }, (dist) =>
			expect(() => jsWeight(dist, '/en/')).toThrow(
				'/en/ loads /_astro/util.js, which the build lacks',
			),
		)
	})
})

describe('compareBudget', () => {
	const exact = { css: weight(CSS, STYLE), js: weight(ENTRY, SHARED, UTIL, LEAF, ISLAND, INLINE) }

	it('passes a page whose budget is what it weighs', () => {
		withDist(BUILD, (dist) => {
			const [page] = compareBudget(
				dist,
				budgetFor([{ name: 'home', route: '/en/', ...exact }]),
			)
			expect(page!.over).toEqual([])
			expect(page!.lighter).toBe(false)
		})
	})

	it('fails a page one byte over in one metric with tolerance 0, naming page, route, kind and metric', () => {
		const tight = { ...exact, js: { ...exact.js, gzip: exact.js.gzip - 1 } }
		withDist(BUILD, (dist) => {
			const [page] = compareBudget(
				dist,
				budgetFor([{ name: 'home', route: '/en/', ...tight }], 0),
			)
			expect(page!.over).toEqual([
				`home /en/ js gzip: ${exact.js.gzip} / ${exact.js.gzip - 1}`,
			])
		})
	})

	it('passes a page within the default tolerance as heavier and fails it one byte beyond', () => {
		const found = exact.js.raw
		// the smallest budget the default tolerance still admits the page under, and the one below it
		let within = found
		while (allowedBytes(within - 1, DEFAULT_BUDGET_TOLERANCE) >= found) within -= 1
		const beyond = within - 1
		expect(within).toBeLessThan(found)
		withDist(BUILD, (dist) => {
			const at = (raw: number) =>
				compareBudget(
					dist,
					budgetFor([
						{ name: 'home', route: '/en/', ...exact, js: { ...exact.js, raw } },
					]),
				)[0]!
			expect(at(within)).toMatchObject({ over: [], heavier: true, lighter: false })
			expect(at(beyond).over).toEqual([
				`home /en/ js raw: ${found} / ${beyond} (${DEFAULT_BUDGET_TOLERANCE}%: ${allowedBytes(beyond, DEFAULT_BUDGET_TOLERANCE)})`,
			])
			expect(at(found)).toMatchObject({ over: [], heavier: false, lighter: false })
		})
	})

	it('lists every number every page exceeds', () => {
		const zero = { raw: 0, gzip: 0 }
		withDist({ ...BUILD, 'ru/index.html': PAGE }, (dist) => {
			const pages = compareBudget(
				dist,
				budgetFor([
					{ name: 'home', route: '/en/', css: zero, js: exact.js },
					{ name: 'home-ru', route: '/ru/', css: exact.css, js: zero },
				]),
			)
			const limit = ` / 0 (${DEFAULT_BUDGET_TOLERANCE}%: 0)`
			expect(pages.flatMap(({ over }) => over)).toEqual([
				`home /en/ css raw: ${exact.css.raw}${limit}`,
				`home /en/ css gzip: ${exact.css.gzip}${limit}`,
				`home-ru /ru/ js raw: ${exact.js.raw}${limit}`,
				`home-ru /ru/ js gzip: ${exact.js.gzip}${limit}`,
			])
		})
	})

	it('tells a page lighter than its budget', () => {
		const loose = { ...exact, css: { ...exact.css, raw: exact.css.raw + 1 } }
		withDist(BUILD, (dist) => {
			const [page] = compareBudget(
				dist,
				budgetFor([{ name: 'home', route: '/en/', ...loose }]),
			)
			expect(page!.over).toEqual([])
			expect(page!.lighter).toBe(true)
		})
	})
})

describe('allowedBytes', () => {
	it('adds the percent to the recorded number, rounded down', () => {
		expect(allowedBytes(18861, 2)).toBe(19238)
		expect(allowedBytes(50, 2)).toBe(51)
		expect(allowedBytes(49, 2)).toBe(49)
		expect(allowedBytes(1000, 0)).toBe(1000)
		expect(allowedBytes(1000, 0.5)).toBe(1005)
	})
})

describe('missingRoutes and unwrittenPages', () => {
	it('find the routes the build lacks and the pages without a recorded budget', () => {
		const budget = budgetFor([
			{ name: 'home', route: '/en/' },
			{ name: 'gone', route: '/en/gone/', css: { raw: 1, gzip: 1 }, js: { raw: 1, gzip: 1 } },
		])
		withDist(BUILD, (dist) =>
			expect(missingRoutes(dist, budget).map(({ route }) => route)).toEqual(['/en/gone/']),
		)
		expect(unwrittenPages(budget).map(({ name }) => name)).toEqual(['home'])
	})

	it('count a page with only one kind recorded as unwritten', () => {
		const recorded = { raw: 1, gzip: 1 }
		const budget = budgetFor([
			{ name: 'css-only', route: '/a/', css: recorded },
			{ name: 'js-only', route: '/b/', js: recorded },
		])
		expect(unwrittenPages(budget).map(({ name }) => name)).toEqual(['css-only', 'js-only'])
	})
})

describe('parsePageBudget', () => {
	const page = { name: 'home', route: '/en/' }

	it('accepts pages without numbers, as init writes them', () => {
		expect(parsePageBudget({ schemaVersion: 1, pages: [page] }).pages).toEqual([page])
	})

	it('accepts a tolerance from 0 to 100 percent', () => {
		for (const tolerance of [0, 2.5, 100])
			expect(parsePageBudget({ schemaVersion: 1, tolerance, pages: [page] }).tolerance).toBe(
				tolerance,
			)
	})

	it('names the file and the field of each error', () => {
		const fails = (value: unknown, message: string) =>
			expect(() => parsePageBudget(value)).toThrow(message)
		fails({ pages: [page] }, 'page-budget.yaml: missing schemaVersion; supported: 1')
		fails({ schemaVersion: 1, pages: [] }, 'page-budget.yaml: pages:')
		fails({ schemaVersion: 1, tolerance: -1, pages: [page] }, 'page-budget.yaml: tolerance:')
		fails({ schemaVersion: 1, tolerance: 101, pages: [page] }, 'page-budget.yaml: tolerance:')
		fails({ schemaVersion: 1, tolerance: '2%', pages: [page] }, 'page-budget.yaml: tolerance:')
		fails(
			{ schemaVersion: 1, pages: [page], extra: 1 },
			'page-budget.yaml: extra: unrecognized key',
		)
		fails(
			{ schemaVersion: 1, pages: [{ ...page, css: { raw: 1, gzip: 1, brotli: 1 } }] },
			'page-budget.yaml: pages.0.css.brotli: unrecognized key',
		)
		fails(
			{ schemaVersion: 1, pages: [{ ...page, js: { raw: -1, gzip: 0 } }] },
			'page-budget.yaml: pages.0.js.raw:',
		)
		fails(
			{ schemaVersion: 1, pages: [{ ...page, route: '/en/../x/' }] },
			'page-budget.yaml: pages.0.route: a route like /en/articles/x/',
		)
		fails(
			{ schemaVersion: 1, pages: [page, { name: 'home', route: '/x/' }] },
			'page-budget.yaml: pages.1.name: name home is listed twice',
		)
		fails(
			{ schemaVersion: 1, pages: [page, { name: 'other', route: '/en/' }] },
			'page-budget.yaml: pages.1.route: route /en/ is listed twice',
		)
	})
})
