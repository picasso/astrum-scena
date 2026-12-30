import path from 'node:path'

import { parse } from 'parse5'

import type { Locale } from '../../config/locale-schema.ts'
import { NEUTRAL_PATHS, RIGHTS_PATH, type SiteRoutes, STATUS_PATH } from '../content/routes.ts'
import { robotsTxt, rootRedirectRule } from '../site-files.ts'
import {
	attribute,
	distFiles,
	type Document,
	type Element,
	elements,
	isFile,
	readDist,
	readIfFile,
	textContent,
} from './files.ts'

// the search artifacts of a built site against its config and content: the sitemap lists every
// published route once and no unlisted one, each page carries its own metadata, every internal link,
// alternate and redirect lands on a built page, and robots.txt, `_redirects`, the rights statement and
// the social image are what the config makes

export type SeoInput = {
	origin: string
	// the active locales, the default first: x-default and the language of the neutral routes
	locales: readonly [Locale, ...Locale[]]
	// the addresses of the site (siteRoutes)
	routes: SiteRoutes
	// the published and unlisted routes of the content (buildRedirectRouteSets)
	published: ReadonlySet<string>
	unlisted: ReadonlySet<string>
	// the addresses of `addresses.planned` in every locale: a link to one, or under it, may lead nowhere
	planned?: readonly string[]
	webStatement: string
	socialImage?: string
	publicDir: string
}

export type SeoReport = {
	indexed: number
	emitted: number
	violations: string[]
	// what fails nothing
	warnings: string[]
}

export const SITEMAP_INDEX = 'sitemap-index.xml'
const SITEMAP_PATH = /^\/sitemap-\d+\.xml$/
const NOINDEX = 'noindex,follow'
// a text file of a production build names no analytics or preview host and no local server
const FORBIDDEN_PAYLOAD =
	/cloudflareinsights\.com|beacon\.min\.js|googletagmanager\.com|google-analytics\.com|plausible\.io\/js\/|\.pages\.dev\b|localhost|127\.0\.0\.1/i
const TEXT_FILE = /\.(?:html|js|mjs|css|xml|txt)$/

const locs = (xml: string): string[] =>
	[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, loc]) => loc!.trim())

const contentLines = (text: string): string[] =>
	text
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean)

export function routeFromUrl(url: string, origin: string): string {
	const parsed = new URL(url)
	if (parsed.origin !== origin || parsed.search || parsed.hash)
		throw new Error('off the origin or with a query or hash')
	if (!parsed.pathname.endsWith('/')) throw new Error('without a trailing slash')
	return parsed.pathname
}

// the routes the sitemap index lists, each on the origin, once, with a trailing slash
export function sitemapRoutes(
	dist: string,
	origin: string,
): { routes: Set<string>; violations: string[] } {
	const violations: string[] = []
	const routes = new Set<string>()
	const index = readIfFile(path.join(dist, SITEMAP_INDEX))
	if (index === undefined) return { routes, violations: [`dist lacks ${SITEMAP_INDEX}`] }
	const sitemaps = locs(index)
	if (sitemaps.length === 0) violations.push(`${SITEMAP_INDEX} lists no sitemap`)
	for (const sitemap of sitemaps) {
		let url: URL
		try {
			url = new URL(sitemap)
		} catch {
			violations.push(`${SITEMAP_INDEX} names ${sitemap}, not a URL`)
			continue
		}
		if (url.origin !== origin || !SITEMAP_PATH.test(url.pathname)) {
			violations.push(`${SITEMAP_INDEX} names ${sitemap}, not a sitemap on ${origin}`)
			continue
		}
		const xml = readIfFile(path.join(dist, url.pathname))
		if (xml === undefined) {
			violations.push(`${SITEMAP_INDEX} names ${sitemap}, not in dist`)
			continue
		}
		for (const location of locs(xml)) {
			let route: string
			try {
				route = routeFromUrl(location, origin)
			} catch (error) {
				violations.push(`the sitemap lists ${location}, ${(error as Error).message}`)
				continue
			}
			if (routes.has(route)) violations.push(`the sitemap lists ${route} twice`)
			routes.add(route)
		}
	}
	return { routes, violations }
}

// with the locale prefix the root redirect lives in `_redirects`; a root page, if a site builds one,
// only forwards there, to `root`, the default locale's
export function isRootRedirectStub(html: string, root: string): boolean {
	const target = new RegExp(`^\\s*0\\s*;\\s*url\\s*=\\s*['"]?${root}['"]?\\s*$`, 'i')
	return elements(parse(html), 'meta').some(
		(node) =>
			attribute(node, 'http-equiv')?.toLowerCase() === 'refresh' &&
			target.test(attribute(node, 'content') ?? ''),
	)
}

// the internal paths a page links to or loads: anchors, images and sources on the origin
export function localReferences(html: string, route: string, origin: string): string[] {
	const document = parse(html)
	const references = [
		...elements(document, 'a').map((node) => attribute(node, 'href')),
		...elements(document, 'img').map((node) => attribute(node, 'src')),
		...elements(document, 'source').map((node) => attribute(node, 'src')),
	]
	return references.flatMap((reference) => {
		if (!reference || reference.startsWith('#')) return []
		try {
			const url = new URL(reference, new URL(route, origin))
			return url.origin === origin ? [url.pathname] : []
		} catch {
			return []
		}
	})
}

const alternatesOf = (document: Document): Element[] =>
	elements(document, 'link').filter(
		(node) => attribute(node, 'rel') === 'alternate' && attribute(node, 'hreflang'),
	)

export function alternateIssues(
	html: string,
	emitted: ReadonlySet<string>,
	origin: string,
): string[] {
	return alternatesOf(parse(html)).flatMap((node) => {
		const href = attribute(node, 'href')
		if (!href) return ['an alternate without href']
		try {
			const route = routeFromUrl(href, origin)
			return emitted.has(route) ? [] : [`the alternate ${route} is not built`]
		} catch {
			return [`the alternate ${href} is not a route of the site`]
		}
	})
}

// one title, one description, a self-canonical, the html lang of its locale, an alternate per locale
// plus x-default (none on a neutral route and on a one-locale site), and noindex exactly on /status/ and unlisted routes
export function metadataIssues(
	html: string,
	route: string,
	{ indexed, unlisted }: { indexed: boolean; unlisted: boolean },
	{ origin, locales, routes }: Pick<SeoInput, 'origin' | 'locales' | 'routes'>,
): string[] {
	const routeLocale = routes.localeOf(route)
	const neutral = NEUTRAL_PATHS.has(route)
	const issues: string[] = []
	const document = parse(html)
	const titles = elements(document, 'title')
		.filter((node) => node.parentNode?.nodeName === 'head')
		.map(textContent)
		.filter((value) => value.trim())
	const descriptions = elements(document, 'meta').filter(
		(node) => attribute(node, 'name') === 'description' && attribute(node, 'content')?.trim(),
	)
	const canonicals = elements(document, 'link').filter(
		(node) => attribute(node, 'rel') === 'canonical',
	)
	const htmlElements = elements(document, 'html')
	const lang = htmlElements.length === 1 ? attribute(htmlElements[0]!, 'lang') : undefined
	if (titles.length !== 1) issues.push('expected one nonempty title')
	if (descriptions.length !== 1) issues.push('expected one nonempty description')
	if (
		canonicals.length !== 1 ||
		attribute(canonicals[0]!, 'href') !== new URL(route, origin).href
	)
		issues.push('expected one self-canonical')
	if (lang !== (routeLocale ?? locales[0])) issues.push(`html lang is ${lang ?? 'missing'}`)
	if (!routeLocale && !neutral) issues.push('the route is outside every active locale')

	const alternates = alternatesOf(document)
	if (neutral || !routeLocale) {
		if (alternates.length > 0) issues.push('a neutral route has hreflang alternates')
	} else {
		const localeUrl = (locale: Locale) =>
			new URL(routes.switchLocale(route, locale), origin).href
		const expected = new Map<string, string>(
			locales.length === 1
				? []
				: [
						...locales.map((locale) => [locale, localeUrl(locale)] as const),
						['x-default', localeUrl(locales[0])],
					],
		)
		const seen = new Set<string>()
		for (const alternate of alternates) {
			const hreflang = attribute(alternate, 'hreflang') ?? ''
			if (seen.has(hreflang)) issues.push(`a second ${hreflang} alternate`)
			seen.add(hreflang)
			if (attribute(alternate, 'href') !== expected.get(hreflang))
				issues.push(
					`the ${hreflang} alternate is not ${expected.get(hreflang) ?? 'expected'}`,
				)
		}
		for (const hreflang of expected.keys())
			if (!seen.has(hreflang)) issues.push(`no ${hreflang} alternate`)
	}

	const robots = elements(document, 'meta')
		.filter((node) => attribute(node, 'name') === 'robots')
		.map((node) => attribute(node, 'content'))
	if (route === STATUS_PATH || unlisted) {
		if (robots.length !== 1 || robots[0] !== NOINDEX || indexed)
			issues.push(
				`${route === STATUS_PATH ? 'status' : 'an unlisted'} route must be ${NOINDEX} and absent from the sitemap`,
			)
	} else if (robots.some((value) => value?.includes('noindex'))) {
		issues.push('a public route has noindex')
	}
	return issues
}

// the sitemap against the built pages and the content: each listed route is built and public, each
// built route but /status/ is listed unless unlisted, each published route is listed, each unlisted
// one built
export function routeSetIssues(
	indexed: ReadonlySet<string>,
	emitted: ReadonlySet<string>,
	{ published, unlisted }: Pick<SeoInput, 'published' | 'unlisted'>,
): string[] {
	const issues: string[] = []
	for (const route of [...indexed].sort()) {
		if (!emitted.has(route)) issues.push(`the sitemap lists ${route}, which is not built`)
		if (route === STATUS_PATH) issues.push(`the sitemap lists ${STATUS_PATH}`)
		if (unlisted.has(route)) issues.push(`the sitemap lists the unlisted ${route}`)
	}
	for (const route of [...emitted].sort())
		if (route !== STATUS_PATH && !unlisted.has(route) && !indexed.has(route))
			issues.push(`the built ${route} is not in the sitemap`)
	for (const route of [...published].sort())
		if (route !== STATUS_PATH && !indexed.has(route))
			issues.push(`the sitemap lacks the published ${route}`)
	for (const route of [...unlisted].sort())
		if (!emitted.has(route)) issues.push(`dist lacks the unlisted page ${route}`)
	for (const route of NEUTRAL_PATHS)
		if (!emitted.has(route)) issues.push(`dist lacks the neutral page ${route}`)
	return issues
}

// `_redirects` sends `/` to the default locale with its first and only rule for `/`, or has no such
// rule when `/` is the home page, sends no listed route away and lands every rule on a built page
export function redirectIssues(
	redirects: string,
	indexed: ReadonlySet<string>,
	emitted: ReadonlySet<string>,
	routes: Pick<SiteRoutes, 'localeRoots'>,
): string[] {
	const issues: string[] = []
	const rules = contentLines(redirects).filter((line) => !line.startsWith('#'))
	const expected = rootRedirectRule(routes)
	const rootRules = rules.filter((rule) => rule.split(/\s+/)[0] === '/')
	if (expected !== undefined && (rules[0] !== expected || rootRules.length !== 1))
		issues.push(
			`_redirects needs "${expected}" as its first and only rule for /, has: ${rootRules.length > 0 ? rootRules.map((rule) => `"${rule}"`).join(', ') : 'none'}`,
		)
	for (const rule of rules) {
		const [source, target] = rule.split(/\s+/)
		if (source !== undefined && indexed.has(source))
			issues.push(`_redirects sends away ${source}, which the sitemap lists`)
		if (target?.startsWith('/') && !emitted.has(target))
			issues.push(`_redirects sends ${source} to ${target}, which is not built`)
	}
	return issues
}

// published images embed this URL in their XMP rights, so it names a rights page: the site's own, or
// the one an old origin still serves after a move
export function webStatementIssues(webStatement: string, origin: string): string[] {
	return new URL(webStatement).pathname === RIGHTS_PATH
		? []
		: [
				`images.rights.webStatement is ${webStatement}, not a ${RIGHTS_PATH} page like ${new URL(RIGHTS_PATH, origin).href}`,
			]
}

export function robotsIssues(robots: string | undefined, origin: string): string[] {
	if (robots === undefined) return ['dist lacks robots.txt']
	const actual = contentLines(robots)
	const expected = contentLines(robotsTxt(origin))
	return actual.length === expected.length && actual.every((line, at) => line === expected[at])
		? []
		: ['robots.txt differs from the one the core writes for the origin']
}

export function seoViolations(dist: string, input: SeoInput): SeoReport {
	const origin = new URL(input.origin).origin
	const { routes } = input
	const [root] = routes.localeRoots
	const violations: string[] = []
	const { routes: indexed, violations: sitemapIssues } = sitemapRoutes(dist, origin)
	violations.push(...sitemapIssues)

	const notFound = new Set(routes.notFoundFiles)
	const emitted = new Set<string>()
	const pages = new Map<string, string>()
	for (const file of distFiles(dist)) {
		if (file.endsWith('.map')) violations.push(`dist has the source map ${file}`)
		if (TEXT_FILE.test(file) && FORBIDDEN_PAYLOAD.test(readDist(dist, file)))
			violations.push(`${file} names an analytics, preview or local host`)
		if (!file.endsWith('.html') || notFound.has(file)) continue
		if (file === 'index.html' && root !== undefined) {
			if (!isRootRedirectStub(readDist(dist, file), root))
				violations.push(`index.html is not a redirect to ${root}`)
			continue
		}
		if (!`/${file}`.endsWith('/index.html')) {
			violations.push(`dist has the page ${file}, not a route's index.html`)
			continue
		}
		const route = `/${file.slice(0, -'index.html'.length)}`
		emitted.add(route)
		pages.set(route, readDist(dist, file))
	}
	for (const page of notFound)
		if (!isFile(path.join(dist, page)))
			violations.push(`dist lacks the not-found page /${page}`)

	// a built address excuses nothing any more, so the broken links under it show at once
	const planned = input.planned ?? []
	const awaited = planned.filter((address) => !emitted.has(address))
	const linked = new Set<string>()
	for (const address of planned)
		if (emitted.has(address))
			violations.push(`${address} is built; remove it from addresses.planned of site.yaml`)

	violations.push(...routeSetIssues(indexed, emitted, input))
	for (const [route, html] of pages) {
		const named = (issues: string[]) => issues.map((issue) => `${route}: ${issue}`)
		violations.push(
			...named(
				metadataIssues(
					html,
					route,
					{ indexed: indexed.has(route), unlisted: input.unlisted.has(route) },
					{ origin, locales: input.locales, routes },
				),
			),
			...named(alternateIssues(html, emitted, origin)),
		)
		for (const reference of new Set(localReferences(html, route, origin))) {
			// the root redirect answers it
			if (reference === '/' && root !== undefined) continue
			if (reference.endsWith('/')) {
				if (emitted.has(reference)) continue
				const owners = awaited.filter((address) => reference.startsWith(address))
				for (const address of owners) linked.add(address)
				if (owners.length === 0)
					violations.push(`${route}: links to ${reference}, which is not built`)
			} else if (!isFile(path.join(dist, reference))) {
				violations.push(`${route}: loads ${reference}, which is not in dist`)
			}
		}
	}

	violations.push(
		...redirectIssues(
			readIfFile(path.join(dist, '_redirects')) ?? '',
			indexed,
			emitted,
			routes,
		),
		...webStatementIssues(input.webStatement, origin),
		...robotsIssues(readIfFile(path.join(dist, 'robots.txt')), origin),
	)
	if (input.socialImage !== undefined) {
		if (!isFile(path.join(input.publicDir, input.socialImage)))
			violations.push(`the social image ${input.socialImage} is not in public/`)
		if (!isFile(path.join(dist, input.socialImage)))
			violations.push(`the social image ${input.socialImage} is not in dist`)
	}
	const warnings = awaited
		.filter((address) => !linked.has(address))
		.map((address) => `no page links to ${address} of addresses.planned`)
	return { indexed: indexed.size, emitted: emitted.size, violations, warnings }
}
