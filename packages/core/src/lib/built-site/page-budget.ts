import { readFileSync } from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

import { z } from 'astro/zod'

import { KEBAB_CASE_PATTERN } from '../../config/kebab-case.ts'
import { assertSchemaVersion } from '../../config/schema-version.ts'
import { readOptionalYaml, validate } from '../../config/yaml-file.ts'
import { isFile } from './files.ts'

// the CSS and JS byte budget of the site's typical pages: the site names its pages in
// `page-budget.yaml`, `astrum-scena dist budget --write` records what each downloads, and a built page
// heavier than its budget by more than the tolerance, in any kind and metric, fails `dist check`. The
// tolerance absorbs the few bytes builds of the same code differ by: chunk hashes follow the
// directory astro build runs from, and a fresh install may resolve other bundler versions

export const PAGE_BUDGET_PATH = 'page-budget.yaml'
// percent of each recorded number
export const DEFAULT_BUDGET_TOLERANCE = 2
export const BUDGET_KINDS = ['css', 'js'] as const
export const BUDGET_METRICS = ['raw', 'gzip'] as const

export type BudgetKind = (typeof BUDGET_KINDS)[number]

// a route of a page, `/` or `/<segment>/…/`, with no `.` or `..` segment
export const PAGE_ROUTE_PATTERN = /^\/(?:(?!\.{1,2}\/)[^/\s?#]+\/)*$/

const bytes = (description: string) => z.number().int().nonnegative().meta({ description })

const weightSchema = z
	.object({
		raw: bytes('The bytes of every file the page downloads of this kind, as served.'),
		gzip: bytes('The same files gzipped one by one, summed.'),
	})
	.strict()

const pageSchema = z
	.object({
		name: z
			.string()
			.regex(KEBAB_CASE_PATTERN)
			.meta({ description: 'The name of the page in the report, kebab-case, each once.' }),
		route: z.string().regex(PAGE_ROUTE_PATTERN, 'a route like /en/articles/x/').meta({
			description: 'The route of the page in the build, `/<segment>/…/`, each once.',
		}),
		css: weightSchema.optional().meta({
			description:
				'The budget of its stylesheets, linked and inline; `astrum-scena dist budget --write` records it.',
		}),
		js: weightSchema.optional().meta({
			description:
				'The budget of the scripts it loads before any interaction: script tags, islands and their static imports; `astrum-scena dist budget --write` records it.',
		}),
	})
	.strict()

const uniqueBy =
	(key: 'name' | 'route') =>
	(pages: readonly { name: string; route: string }[], context: z.RefinementCtx) => {
		const seen = new Set<string>()
		pages.forEach((page, index) => {
			if (seen.has(page[key]))
				context.addIssue({
					code: 'custom',
					message: `${key} ${page[key]} is listed twice`,
					path: [index, key],
				})
			seen.add(page[key])
		})
	}

export const pageBudgetSchema = z
	.object({
		schemaVersion: z.literal(1).meta({
			description:
				'The version of the file format; the core rejects a missing or unsupported one.',
		}),
		tolerance: z
			.number()
			.min(0)
			.max(100)
			.optional()
			.meta({
				description: `The percent a built page may exceed each recorded number by before \`astrum-scena dist check\` fails; ${DEFAULT_BUDGET_TOLERANCE} by default, 0 fails on one byte over.`,
			}),
		pages: z
			.array(pageSchema)
			.min(1)
			.superRefine(uniqueBy('name'))
			.superRefine(uniqueBy('route'))
			.meta({ description: 'The typical pages of the site, at least one.' }),
	})
	.strict()
	.meta({
		description:
			'The CSS and JS byte budget of the typical pages of the site: `astrum-scena dist check` fails when a built page outgrows any number by more than the tolerance, and `astrum-scena check page-budget` when a page has none recorded.',
	})

export type PageBudget = z.infer<typeof pageBudgetSchema>
export type BudgetPage = PageBudget['pages'][number]
export type Weight = { raw: number; gzip: number }

export function parsePageBudget(raw: unknown, filePath = PAGE_BUDGET_PATH): PageBudget {
	assertSchemaVersion(raw, filePath, pageBudgetSchema)
	return validate(pageBudgetSchema, raw, filePath)
}

// undefined when the site has no budget file
export function readPageBudget(root: string): PageBudget | undefined {
	const raw = readOptionalYaml(root, PAGE_BUDGET_PATH)
	return raw === undefined ? undefined : parsePageBudget(raw)
}

// the pages whose budget of a kind is not recorded yet, as `init` writes them
export const unwrittenPages = (budget: PageBudget): BudgetPage[] =>
	budget.pages.filter((page) => BUDGET_KINDS.some((kind) => page[kind] === undefined))

export const pageFile = (route: string): string => path.posix.join(route.slice(1), 'index.html')

// the routes of the budget the build has no page for
export const missingRoutes = (dist: string, budget: PageBudget): BudgetPage[] =>
	budget.pages.filter((page) => !isFile(path.join(dist, pageFile(page.route))))

const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script>/g
const SRC = /\bsrc="([^"]+)"/
const TYPE = /\btype="([^"]+)"/
const ISLAND_URL = /\b(?:component-url|renderer-url|before-hydration-url)="([^"]+)"/g
// static `import … from "x"`, `import "x"` and `export … from "x"` of bundled output; `import("x")` is
// left out, since a dynamic chunk loads only when the page asks for it
const STATIC_IMPORT = /\b(?:import|export)\s*(?:[\w$*{}\s,]*?\bfrom\s*)?(["'])([^"']+)\1/g
const JS_TYPES = new Set(['module', 'text/javascript', 'application/javascript'])
const LINK = /<link\b[^>]*\brel="stylesheet"[^>]*>/g
const HREF = /\bhref="([^"]+)"/
const STYLE = /<style\b[^>]*>([\s\S]*?)<\/style>/g
// any origin works: only the pathname of a same-site URL is used
const BASE = 'https://page.invalid'

const isLocal = (specifier: string): boolean => /^(?:\.{1,2}\/|\/(?!\/))/.test(specifier)

const pathnameOf = (specifier: string, from: string): string =>
	decodeURIComponent(new URL(specifier, BASE + from).pathname)

const staticImports = (code: string, from: string): string[] =>
	[...code.matchAll(STATIC_IMPORT)]
		.map((match) => match[2]!)
		.filter(isLocal)
		.map((specifier) => pathnameOf(specifier, from))

function readServed(dist: string, route: string, file: string): Buffer {
	const target = path.join(dist, file)
	if (!isFile(target)) throw new Error(`${route} loads ${file}, which the build lacks`)
	return readFileSync(target)
}

const sum = (parts: readonly Buffer[]): Weight => ({
	raw: parts.reduce((total, part) => total + part.length, 0),
	gzip: parts.reduce((total, part) => total + gzipSync(part).length, 0),
})

// what a page downloads as JS before any interaction: its `<script src>` files, its inline script
// bodies, the component, renderer and before-hydration modules of its islands, and every file those
// import statically, each file counted once and gzipped separately. A script from another origin is
// not in the build and stays unmeasured
export function jsWeight(dist: string, route: string): Weight {
	const html = readFileSync(path.join(dist, pageFile(route)), 'utf8')
	const entries: string[] = []
	const inline: Buffer[] = []
	for (const [, attributes, body] of html.matchAll(SCRIPT)) {
		const type = TYPE.exec(attributes!)?.[1]
		if (type !== undefined && !JS_TYPES.has(type)) continue
		const src = SRC.exec(attributes!)?.[1]
		if (src !== undefined) {
			if (isLocal(src)) entries.push(pathnameOf(src, route))
			continue
		}
		inline.push(Buffer.from(body!))
		if (type === 'module') entries.push(...staticImports(body!, route))
	}
	for (const [, url] of html.matchAll(ISLAND_URL))
		if (isLocal(url!)) entries.push(pathnameOf(url!, route))

	const files = new Map<string, Buffer>()
	const queue = [...entries]
	while (queue.length > 0) {
		const file = queue.shift()!
		if (files.has(file)) continue
		const text = readServed(dist, route, file)
		files.set(file, text)
		queue.push(...staticImports(text.toString('utf8'), file))
	}
	return sum([...files.values(), ...inline])
}

// what a page downloads as CSS: its linked stylesheets of the site and its inline `<style>` blocks,
// each gzipped separately
export function cssWeight(dist: string, route: string): Weight {
	const html = readFileSync(path.join(dist, pageFile(route)), 'utf8')
	const linked = [...html.matchAll(LINK)]
		.map(([link]) => HREF.exec(link)?.[1])
		.filter((href): href is string => href !== undefined && isLocal(href))
		.map((href) => pathnameOf(href, route))
	return sum([
		...[...new Set(linked)].map((file) => readServed(dist, route, file)),
		...[...html.matchAll(STYLE)].map(([, body]) => Buffer.from(body!)),
	])
}

export const measurePage = (dist: string, route: string): Record<BudgetKind, Weight> => ({
	css: cssWeight(dist, route),
	js: jsWeight(dist, route),
})

export type BudgetComparison = {
	page: BudgetPage
	actual: Record<BudgetKind, Weight>
	// `<name> <route> <kind> <metric>: <actual> / <budget>` of each number the page exceeds beyond the
	// tolerance, with `(<tolerance>%: <allowed>)` when the tolerance is not 0
	over: string[]
	// whether any number is below its budget
	lighter: boolean
	// whether any number is above its budget but within the tolerance
	heavier: boolean
}

export const budgetTolerance = (budget: PageBudget): number =>
	budget.tolerance ?? DEFAULT_BUDGET_TOLERANCE

// the most bytes a recorded number admits
export const allowedBytes = (limit: number, tolerance: number): number =>
	Math.floor((limit * (100 + tolerance)) / 100)

// every recorded page of the budget against the build; the caller reports the routes the build lacks
// and the pages without a budget first
export function compareBudget(dist: string, budget: PageBudget): BudgetComparison[] {
	const tolerance = budgetTolerance(budget)
	return budget.pages.map((page) => {
		const actual = measurePage(dist, page.route)
		const over: string[] = []
		let lighter = false
		let heavier = false
		for (const kind of BUDGET_KINDS)
			for (const metric of BUDGET_METRICS) {
				const limit = page[kind]?.[metric]
				if (limit === undefined) continue
				const found = actual[kind][metric]
				const allowed = allowedBytes(limit, tolerance)
				if (found > allowed)
					over.push(
						`${page.name} ${page.route} ${kind} ${metric}: ${found} / ${limit}${tolerance === 0 ? '' : ` (${tolerance}%: ${allowed})`}`,
					)
				else if (found > limit) heavier = true
				if (found < limit) lighter = true
			}
		return { page, actual, over, lighter, heavier }
	})
}
