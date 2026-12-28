import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { loadDeployedSite } from '../../config/loader.ts'
import type { Locale } from '../../config/locale-schema.ts'
import { defaultLocale } from '../../config/site-schema.ts'
import { isPagesDevHost } from '../../lib/contact/host.ts'
import { type SiteRoutes, siteRoutes } from '../../lib/content/routes.ts'
import { REDIRECTS_PATH } from '../../lib/redirects/contract.ts'
import {
	ANALYTICS_REPORT_ORIGIN,
	ANALYTICS_SCRIPT_ORIGIN,
	CSP_HEADER,
	parseCsp,
} from '../../lib/security-headers.ts'
import { withRootRedirect } from '../../lib/site-files.ts'
import { type CliContext, flagOption, stringOption } from '../context.ts'
import type { HttpFetch, HttpInit } from '../http.ts'

// the read-only check of a deployed site: its sitemap, redirects, images and contact form against the
// site's config and `public/_redirects`. It sends GET and HEAD, and one empty POST the form's handler
// must reject. What the core cannot know of the hosting, a `www` host and Web Analytics, is checked
// on a flag. A check that finds nothing to check fails; one that fails leaves the others running

const NAME = 'live check'
const ORIGIN_OPTION = '--origin'
const WWW_OPTION = '--www'
const ANALYTICS_OPTION = '--analytics'

const BEACON = 'beacon.min.js'
const ANALYTICS_SOURCES = [
	['script-src', ANALYTICS_SCRIPT_ORIGIN],
	['connect-src', ANALYTICS_REPORT_ORIGIN],
] as const
// written by Pages at a deploy, beside the script of the project's own Web Analytics
const PAGES_ANALYTICS_COMMENT = '<!-- Cloudflare Pages Analytics -->'
const PAGES_ANALYTICS_GUIDE =
	'node_modules/@picasso-ai/astrum-scena/docs/troubleshooting.md#page-views-go-to-pagesdev-and-the-domain-shows-none'
// the form in the page's HTML, the same in a release up to 0.11, whose form was a React island
const CONTACT_FORM = /<form\b[^>]*\sclass="contact-form[\s"]/
const PARALLEL_REQUESTS = 8
const TIMEOUT_MS = 30_000

type Answer = {
	status: number
	location: string | null
	type: string | null
	csp: string | null
	body: string
}

type Live = {
	root: string
	// the origin the requests go to, and the one the config names, which every sitemap URL carries
	origin: string
	siteOrigin: string
	locales: readonly Locale[]
	defaultLocale: Locale
	routes: SiteRoutes
	publicOrigin?: string
	request: (url: string, init?: Partial<HttpInit>) => Promise<Answer>
	ok: (message: string) => void
	skip: (message: string) => void
	warn: (message: string) => void
	fail: (message: string) => void
}

type Check = { name: string; run: (live: Live) => Promise<void> }

// the global fetch says only `fetch failed` and keeps the reason in `cause`
function reason(error: unknown): string {
	const { message, cause } = error as Error
	return cause instanceof Error && cause.message ? `${message}: ${cause.message}` : message
}

async function eachInParallel<T>(
	items: readonly T[],
	run: (item: T) => Promise<void>,
): Promise<void> {
	let next = 0
	await Promise.all(
		Array.from({ length: Math.min(PARALLEL_REQUESTS, items.length) }, async () => {
			while (next < items.length) await run(items[next++]!)
		}),
	)
}

async function okAnswer(live: Live, url: string, init?: Partial<HttpInit>): Promise<Answer> {
	const response = await live.request(url, init)
	if (response.status !== 200) throw new Error(`${response.status} ${url}`)
	return response
}

// an HTML page as a browser asks for it: Cloudflare inserts the Web Analytics script of a domain only
// into the answer to a request that accepts HTML
const pageAnswer = (live: Live, url: string): Promise<Answer> =>
	okAnswer(live, url, { headers: { accept: 'text/html' } })

async function page(live: Live, url: string): Promise<string> {
	return (await pageAnswer(live, url)).body
}

const XML_ENTITIES: Readonly<Record<string, string>> = {
	'&amp;': '&',
	'&lt;': '<',
	'&gt;': '>',
	'&quot;': '"',
	'&apos;': "'",
}

// the URLs a sitemap or its index lists, moved to the origin under check
async function sitemapUrls(live: Live, url: string): Promise<string[]> {
	const { body: xml } = await okAnswer(live, url)
	const urls = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map(([, loc]) =>
		loc!.replace(/&(?:amp|lt|gt|quot|apos);/g, (entity) => XML_ENTITIES[entity]!),
	)
	if (urls.length === 0) throw new Error(`no URLs in ${url}`)
	return urls.map((loc) => {
		const listed = URL.canParse(loc) ? new URL(loc) : undefined
		if (listed?.origin !== live.siteOrigin)
			throw new Error(`${url} lists ${loc}, which is not on ${live.siteOrigin}`)
		return `${live.origin}${listed.pathname}${listed.search}`
	})
}

async function checkSitemap(live: Live): Promise<void> {
	const pages = new Set<string>()
	let failed = 0
	const fail = (message: string) => {
		failed++
		live.fail(`sitemap: ${message}`)
	}
	const sitemaps = await sitemapUrls(live, `${live.origin}/sitemap-index.xml`)
	await eachInParallel(sitemaps, async (sitemap) => {
		try {
			for (const url of await sitemapUrls(live, sitemap)) pages.add(url)
		} catch (error) {
			fail(reason(error))
		}
	})
	await eachInParallel([...pages], async (url) => {
		try {
			await page(live, url)
		} catch (error) {
			const message = reason(error)
			fail(message.includes(url) ? message : `${url}: ${message}`)
		}
	})
	if (failed === 0) live.ok(`sitemap: ${pages.size} URLs return 200`)
}

// whether `from` answers a 301 straight to `to`
async function expectRedirect(live: Live, from: string, to: string): Promise<boolean> {
	let got: string
	try {
		const { status, location } = await live.request(from)
		const target =
			location !== null && URL.canParse(location, from)
				? new URL(location, from).href
				: location
		if (status === 301 && target === to) return true
		got = `${status} -> ${target ?? '(no location)'}`
	} catch (error) {
		got = reason(error)
	}
	live.fail(`redirect: ${from}: expected 301 -> ${to}, got ${got}`)
	return false
}

// a rule with a splat or a placeholder names no single URL to ask for
const isExactRule = ([from, to, status]: readonly string[]): boolean =>
	status === '301' && to !== undefined && !/\*|\/:/.test(from!)

// the rules as deployed: the site's file with the root rule the build adds to a site whose addresses
// start with the locale
function redirectRules(live: Live): { from: string; to: string }[] {
	const file = path.join(live.root, REDIRECTS_PATH)
	const source = existsSync(file) ? readFileSync(file, 'utf8') : ''
	return withRootRedirect(source, live.routes)
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line !== '' && !line.startsWith('#'))
		.map((line) => line.split(/\s+/))
		.filter(isExactRule)
		.map(([from, to]) => ({
			from: new URL(from!, live.origin).href,
			to: new URL(to!, live.origin).href,
		}))
}

async function checkRedirects(live: Live): Promise<void> {
	const rules = redirectRules(live)
	if (rules.length === 0) {
		live.skip(`redirects: / is the home page, and ${REDIRECTS_PATH} has no exact 301 rule`)
		return
	}
	let passed = 0
	await eachInParallel(rules, async ({ from, to }) => {
		if (await expectRedirect(live, from, to)) passed++
	})
	if (passed === rules.length) live.ok(`redirects: 301 to the target of each rule (${passed})`)
}

const wwwOrigin = (origin: string): string => origin.replace('://', '://www.')

async function checkWww(live: Live): Promise<void> {
	const target = `${live.routes.albumsIndex(live.defaultLocale)}?live-check=1`
	const from = `${wwwOrigin(live.origin)}${target}`
	if (await expectRedirect(live, from, `${live.origin}${target}`))
		live.ok(`www: ${from} answers one 301 to ${live.origin} with its path and query`)
}

// what keeps the beacon from loading or reporting. Policies that reach the browser together, joined
// by a comma, all apply, so each of them has to name both sources
function analyticsPolicyIssues(csp: string | null): string[] {
	const policies = (csp ?? '')
		.split(',')
		.filter((policy) => policy.trim() !== '')
		.map(parseCsp)
	if (policies.length === 0) return [`no ${CSP_HEADER} header to check`]
	return ANALYTICS_SOURCES.filter(([directive, source]) =>
		policies.some((policy) => !policy.get(directive)?.includes(source)),
	).map(
		([directive, source]) =>
			`the CSP ${directive} lacks ${source}; set analytics.cloudflare: true in site.yaml`,
	)
}

async function checkAnalytics(live: Live): Promise<void> {
	let passed = 0
	let fromPagesProject = false
	await eachInParallel(live.locales, async (locale) => {
		const route = live.routes.path(locale)
		try {
			const { body, csp } = await pageAnswer(live, `${live.origin}${route}`)
			if (body.includes(PAGES_ANALYTICS_COMMENT)) fromPagesProject = true
			const count = body.split(BEACON).length - 1
			const issues = [
				...(count === 1 ? [] : [` has ${count} ${BEACON}, expected 1`]),
				...analyticsPolicyIssues(csp).map((issue) => `: ${issue}`),
			]
			if (issues.length === 0) passed++
			for (const issue of issues) live.fail(`analytics: ${route}${issue}`)
		} catch (error) {
			live.fail(`analytics: ${route}: ${reason(error)}`)
		}
	})
	if (passed === live.locales.length)
		live.ok(
			`analytics: one ${BEACON} the CSP allows on the home page of each locale (${passed})`,
		)
	if (fromPagesProject && !isPagesDevHost(live.origin))
		live.warn(
			`analytics: the script comes from the Pages project, so page views are counted under its *.pages.dev entry, not the domain's; to move them see ${PAGES_ANALYTICS_GUIDE}`,
		)
}

// one image of the album section's index: that every derivative is served is what `images check-live` checks
async function checkMedia(live: Live): Promise<void> {
	const { publicOrigin } = live
	if (publicOrigin === undefined) {
		live.skip('media: the site serves its images itself (no images.publicOrigin)')
		return
	}
	const url = `${live.origin}${live.routes.albumsIndex(live.defaultLocale)}`
	const html = await page(live, url)
	const image = html
		.split(`${publicOrigin}/`)
		.slice(1)
		.map((rest) => /^[^"'\s,<>&]+\.(?:avif|webp)/.exec(rest)?.[0])
		.find((key) => key !== undefined)
	if (image === undefined) throw new Error(`no image of ${publicOrigin} on ${url}`)
	const imageUrl = `${publicOrigin}/${image}`
	const response = await live.request(imageUrl, { method: 'HEAD' })
	const type = response.type ?? '(no content type)'
	if (response.status !== 200 || !type.startsWith('image/'))
		throw new Error(`expected 200 and an image, got ${response.status} ${type}: ${imageUrl}`)
	live.ok(`media: 200 ${imageUrl}`)
}

// the handler answers 400 to a request of another origin before it reads the body, so the POST names
// its own origin to reach the validation; the empty object fails there, before any upstream is called
async function checkContactApi(live: Live): Promise<void> {
	const response = await live.request(`${live.origin}/api/contact`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', origin: live.origin },
		body: '{}',
	})
	const [expected, where] = isPagesDevHost(live.origin)
		? [403, 'an empty POST to *.pages.dev']
		: [400, 'an empty POST']
	const message = `form: /api/contact answers ${response.status} to ${where}`
	if (response.status === expected) live.ok(message)
	else live.fail(`${message}, expected ${expected}`)
}

async function checkContactPages(live: Live): Promise<void> {
	let passed = 0
	await eachInParallel(live.locales, async (locale) => {
		const route = live.routes.contacts(locale)
		try {
			if (CONTACT_FORM.test(await page(live, `${live.origin}${route}`))) passed++
			else live.fail(`form: ${route} has no contact form`)
		} catch (error) {
			live.fail(`form: ${route}: ${reason(error)}`)
		}
	})
	if (passed === live.locales.length)
		live.ok(`form: the contacts page of each locale has it (${passed})`)
}

// the origin `--origin` names, a trailing slash allowed; undefined when it is more or less than one
function parseOrigin(value: string): string | undefined {
	if (!URL.canParse(value)) return undefined
	const url = new URL(value)
	return /^https?:$/.test(url.protocol) && url.href === `${url.origin}/` ? url.origin : undefined
}

export async function liveCheck(context: CliContext): Promise<number> {
	const deployed = loadDeployedSite(context.root)
	const { origin: siteOrigin, content, images } = deployed
	const given = stringOption(context, ORIGIN_OPTION)
	const origin = given === undefined ? siteOrigin : parseOrigin(given)
	if (origin === undefined) {
		context.err(`${ORIGIN_OPTION} ${given}: expected an origin such as https://example.com`)
		return 2
	}
	const www = flagOption(context, WWW_OPTION)
	if (www && origin !== siteOrigin) {
		context.err(`${WWW_OPTION} checks the www host of ${siteOrigin}, not of ${origin}`)
		return 2
	}

	const client: HttpFetch = context.fetch ?? fetch
	let failures = 0
	const live: Live = {
		root: context.root,
		origin,
		siteOrigin,
		locales: content.locales,
		defaultLocale: defaultLocale({ content }),
		routes: siteRoutes(deployed),
		...(images.publicOrigin === undefined ? {} : { publicOrigin: images.publicOrigin }),
		// the body is read whatever the check needs of the answer: the global fetch keeps the connection
		// of an unread one open
		request: async (url, init = {}) => {
			const response = await client(url, {
				method: 'GET',
				redirect: 'manual',
				signal: AbortSignal.timeout(TIMEOUT_MS),
				...init,
			})
			return {
				status: response.status,
				location: response.headers.get('location'),
				type: response.headers.get('content-type'),
				csp: response.headers.get(CSP_HEADER),
				body: await response.text(),
			}
		},
		ok: (message) => context.out(`ok    ${message}`),
		skip: (message) => context.out(`skip  ${message}`),
		warn: (message) => context.err(`warn  ${message}`),
		fail: (message) => {
			failures++
			context.err(`FAIL  ${message}`)
		},
	}
	const checks: Check[] = [
		{ name: 'sitemap', run: checkSitemap },
		{ name: 'redirects', run: checkRedirects },
		...(www ? [{ name: 'www', run: checkWww }] : []),
		...(flagOption(context, ANALYTICS_OPTION)
			? [{ name: 'analytics', run: checkAnalytics }]
			: []),
		{ name: 'media', run: checkMedia },
		{ name: 'form', run: checkContactApi },
		{ name: 'form', run: checkContactPages },
	]
	context.out(`${NAME}: ${origin}`)
	for (const { name, run } of checks) {
		try {
			await run(live)
		} catch (error) {
			live.fail(`${name}: ${reason(error)}`)
		}
	}
	if (failures > 0) {
		context.err(`${NAME} FAILED: ${failures}`)
		return 1
	}
	context.out(`${NAME} OK`)
	return 0
}
