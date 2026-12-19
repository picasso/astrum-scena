import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { parse, parseDocument } from 'yaml'

import { siteRoot as demoRoot } from '../../config/site-root.ts'
import {
	allowedBytes,
	DEFAULT_BUDGET_TOLERANCE,
	measurePage,
	PAGE_BUDGET_PATH,
	pageFile,
	parsePageBudget,
} from '../../lib/built-site/page-budget.ts'
import { runAstrumScena } from '../__fixtures__/index.ts'

const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-dist-budget-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

// the demo's config and content, without its build, photos and masters
const site = path.join(scratch, 'site')
cpSync(demoRoot, site, {
	recursive: true,
	filter: (source) =>
		!/(?:^|[\\/])(?:node_modules|dist|\.astro|\.cache|public|masters)$/.test(source),
})
const budgetFile = path.join(site, PAGE_BUDGET_PATH)
const DEMO_BUDGET = readFileSync(path.join(demoRoot, PAGE_BUDGET_PATH), 'utf8')
const routes = parsePageBudget(parse(DEMO_BUDGET)).pages.map(({ route }) => route)

// a stand-in build of the budgeted pages, each with a script and a stylesheet of its own size
const dist = path.join(scratch, 'dist')
function writeBuild(): void {
	rmSync(dist, { recursive: true, force: true })
	mkdirSync(path.join(dist, '_astro'), { recursive: true })
	writeFileSync(path.join(dist, '_astro', 'page.js'), 'export const page = 1')
	routes.forEach((route, index) => {
		mkdirSync(path.join(dist, route), { recursive: true })
		writeFileSync(
			path.join(dist, pageFile(route)),
			`<style>${'p{}'.repeat(index + 1)}</style><script type="module" src="/_astro/page.js"></script>`,
		)
	})
}

// the demo's pages without their numbers, as init writes a budget
const unrecorded = (): string => {
	const document = parseDocument(DEMO_BUDGET)
	routes.forEach((_, index) => {
		document.deleteIn(['pages', index, 'css'])
		document.deleteIn(['pages', index, 'js'])
	})
	return document.toString({ indent: 4 })
}

const run = (...argv: string[]) => runAstrumScena(site, argv)
const budgetProblems = (stderr: string): string[] =>
	stderr
		.split('\n')
		.filter((line) => line.startsWith('  - budget: '))
		.map((line) => line.slice('  - budget: '.length))

beforeEach(() => {
	writeBuild()
	writeFileSync(budgetFile, unrecorded())
})

describe('dist budget', () => {
	it('records what each page weighs, changing only the numbers', async () => {
		const result = await run('dist', 'budget', '--dist', dist, '--write')
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain(`wrote ${PAGE_BUDGET_PATH}, ${routes.length} pages`)
		const text = readFileSync(budgetFile, 'utf8')
		const budget = parsePageBudget(parse(text))
		for (const page of budget.pages)
			expect({ css: page.css, js: page.js }).toEqual(measurePage(dist, page.route))
		// the comments, names, routes and their order stay
		expect(text.startsWith(unrecorded().split('schemaVersion')[0]!)).toBe(true)
		const withoutNumbers = parseDocument(text)
		routes.forEach((_, index) => {
			withoutNumbers.deleteIn(['pages', index, 'css'])
			withoutNumbers.deleteIn(['pages', index, 'js'])
		})
		expect(withoutNumbers.toString({ indent: 4 })).toBe(unrecorded())
	})

	it('replaces recorded numbers with what the pages weigh, lower or higher, keeping the comments', async () => {
		expect((await run('dist', 'budget', '--dist', dist, '--write')).status).toBe(0)
		const document = parseDocument(readFileSync(budgetFile, 'utf8'))
		const first = parsePageBudget(document.toJS()).pages[0]!
		document.setIn(['pages', 0, 'css', 'raw'], first.css!.raw + 1000)
		document.setIn(['pages', 0, 'js', 'gzip'], 1)
		const raw = document.getIn(['pages', 0, 'css', 'raw'], true) as { comment?: string }
		raw.comment = ' kept'
		writeFileSync(budgetFile, document.toString({ indent: 4 }))
		const result = await run('dist', 'budget', '--dist', dist, '--write')
		expect(result.status, result.stderr).toBe(0)
		const text = readFileSync(budgetFile, 'utf8')
		const [page] = parsePageBudget(parse(text)).pages
		expect({ css: page!.css, js: page!.js }).toEqual(measurePage(dist, page!.route))
		expect(text).toContain('# kept')
	})

	it('only measures without --write', async () => {
		const result = await run('dist', 'budget', '--dist', dist)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain(
			`astrum-scena dist budget --write --dist ${dist} records them`,
		)
		expect(readFileSync(budgetFile, 'utf8')).toBe(unrecorded())
	})

	it('fails on a route the build lacks, naming it, and writes nothing', async () => {
		const route = routes.at(-1)!
		rmSync(path.join(dist, pageFile(route)))
		const result = await run('dist', 'budget', '--dist', dist, '--write')
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(`${route}: no ${pageFile(route)}`)
		expect(readFileSync(budgetFile, 'utf8')).toBe(unrecorded())
	})

	it('fails without the budget file, naming it', async () => {
		unlinkSync(budgetFile)
		const result = await run('dist', 'budget', '--dist', dist, '--write')
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(`dist budget FAIL: ${PAGE_BUDGET_PATH} missing`)
	})
})

describe('dist check on the page budget', () => {
	const record = async () =>
		expect((await run('dist', 'budget', '--dist', dist, '--write')).status).toBe(0)

	it('reports no budget problem when the budget is what the pages weigh', async () => {
		await record()
		const result = await run('dist', 'check', '--dist', dist)
		expect(budgetProblems(result.stderr)).toEqual([])
	})

	it('fails a page one byte over in js gzip with tolerance 0, naming page, route, kind and metric', async () => {
		await record()
		const document = parseDocument(readFileSync(budgetFile, 'utf8'))
		const gzip = Number(document.getIn(['pages', 0, 'js', 'gzip']))
		document.set('tolerance', 0)
		document.setIn(['pages', 0, 'js', 'gzip'], gzip - 1)
		writeFileSync(budgetFile, document.toString({ indent: 4 }))
		const result = await run('dist', 'check', '--dist', dist)
		expect(result.status).toBe(1)
		const [page] = parsePageBudget(parse(DEMO_BUDGET)).pages
		expect(budgetProblems(result.stderr)).toEqual([
			`${page!.name} ${page!.route} js gzip: ${gzip} / ${gzip - 1}`,
		])
	})

	it('admits a page within the default tolerance and fails it beyond, naming the allowed bytes', async () => {
		writeFileSync(path.join(dist, '_astro', 'page.js'), 'export const page = 1;\n'.repeat(40))
		await record()
		const document = parseDocument(readFileSync(budgetFile, 'utf8'))
		const raw = Number(document.getIn(['pages', 0, 'js', 'raw']))
		const setRaw = async (budget: number) => {
			document.setIn(['pages', 0, 'js', 'raw'], budget)
			writeFileSync(budgetFile, document.toString({ indent: 4 }))
			return budgetProblems((await run('dist', 'check', '--dist', dist)).stderr)
		}
		let within = raw
		while (allowedBytes(within - 1, DEFAULT_BUDGET_TOLERANCE) >= raw) within -= 1
		expect(within).toBeLessThan(raw)
		expect(await setRaw(within)).toEqual([])
		const [page] = parsePageBudget(parse(DEMO_BUDGET)).pages
		expect(await setRaw(within - 1)).toEqual([
			`${page!.name} ${page!.route} js raw: ${raw} / ${within - 1} (${DEFAULT_BUDGET_TOLERANCE}%: ${allowedBytes(within - 1, DEFAULT_BUDGET_TOLERANCE)})`,
		])
	})

	it('keeps the tolerance of the file when --write records the numbers', async () => {
		const document = parseDocument(unrecorded())
		document.set('tolerance', 5)
		writeFileSync(budgetFile, document.toString({ indent: 4 }))
		await record()
		expect(parsePageBudget(parse(readFileSync(budgetFile, 'utf8'))).tolerance).toBe(5)
	})

	it('fails on a route the build lacks, naming it', async () => {
		await record()
		const route = routes.at(-1)!
		rmSync(path.join(dist, pageFile(route)))
		const result = await run('dist', 'check', '--dist', dist)
		expect(result.status).toBe(1)
		expect(budgetProblems(result.stderr)).toEqual([
			expect.stringMatching(new RegExp(` ${route}: the build has no ${pageFile(route)}$`)),
		])
	})

	it('fails without the budget file, naming it', async () => {
		unlinkSync(budgetFile)
		const result = await run('dist', 'check', '--dist', dist)
		expect(result.status).toBe(1)
		expect(budgetProblems(result.stderr)).toEqual([
			expect.stringMatching(new RegExp(`^${PAGE_BUDGET_PATH} missing; `)),
		])
	})

	it('fails on a page without a recorded budget, naming dist budget --write', async () => {
		const result = await run('dist', 'check', '--dist', dist)
		expect(result.status).toBe(1)
		const problems = budgetProblems(result.stderr)
		expect(problems).toHaveLength(routes.length)
		for (const problem of problems)
			expect(problem).toMatch(
				/: no budget recorded; run astrum-scena dist budget --write --dist \S+$/,
			)
		// the command records the build this check measured
		expect(problems[0]!.endsWith(`--dist ${dist}`)).toBe(true)
	})
})
