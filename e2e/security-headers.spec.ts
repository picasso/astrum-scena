import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { expect, type Page, test } from '@playwright/test'

import { faviconType } from '../packages/core/src/config/site-schema.ts'
import {
	corePages,
	coreRoutes,
	coreSegments,
	modulePagesDir,
	servedRoutes,
} from '../packages/core/src/integration-parts.ts'
import {
	NOT_FOUND_SEGMENT,
	RIGHTS_PATH,
	STATUS_PATH,
} from '../packages/core/src/lib/content/routes.ts'
import {
	CSP_HEADER,
	IMMUTABLE_CACHE_CONTROL,
	parseHeadersFile,
	SECURITY_HEADERS_PATH,
	STATIC_SECURITY_HEADERS,
} from '../packages/core/src/lib/security-headers.ts'
import { enabledModules } from '../packages/core/src/modules/registry.ts'
import { PACKED_DEMO_DIR, packedSite } from '../scripts/build-demo-from-pack.ts'
import { albums, documents } from './content.ts'
import {
	ALBUMS_SEGMENT,
	demoConfig,
	endsWith,
	escapeRegExp,
	href,
	isCompactViewport,
	locales,
	navRoute,
	navRoutes,
	openMenu,
	overlayPanel,
	referenceLocale,
	routes,
	t,
	textFor,
} from './helpers.ts'
import {
	expectNoExternalRequests,
	fillHoneypot,
	fillValid,
	form,
	guardNetwork,
	TURNSTILE_FRAME_TEXT,
} from './pages.ts'
import { viewerShowsImageOf } from './viewer.ts'

// the `_headers` the build generated, as `wrangler pages dev` serves them: the static headers are the
// core's own values, the CSP (its script hashes depend on the build) is the file's. Under that policy
// no surface of the demo may raise a violation, the stubbed Turnstile widget and its frame included

const lang = referenceLocale

// the route templates the build serves: the core's pages and those of every enabled module, as
// `/[locale]/articles/[slug]`
const modules = enabledModules(demoConfig)
const templates = servedRoutes(
	[
		...corePages(ALBUMS_SEGMENT),
		...modules.flatMap((module) => coreRoutes(modulePagesDir(module))),
	],
	routes,
).map((route) => route.pattern)

// the locale a site without the locale prefix leaves out of the address takes no segment
const segmentsOf = (path: string): string[] =>
	path.split('/').filter((segment) => segment !== '' && !segment.startsWith('[...'))
const isParam = (segment: string): boolean => segment.startsWith('[')

// the template that serves a path: of those matching it, the one with the most static segments, as
// Astro ranks a static segment above a parameter
function templateOf(path: string): string | undefined {
	const parts = segmentsOf(path)
	const staticCount = (template: string) => segmentsOf(template).filter((s) => !isParam(s)).length
	return templates
		.filter((template) => {
			const segments = segmentsOf(template)
			return (
				segments.length === parts.length &&
				segments.every((segment, index) => isParam(segment) || segment === parts[index])
			)
		})
		.sort((left, right) => staticCount(right) - staticCount(left))[0]
}

// the not-found pages answer an unknown path, the root one outside every locale and a locale's one
// under its prefix; their sample is such a path, served with status 404
const UNKNOWN_SEGMENT = 'no-such-page'
const notFoundSamples = new Map([
	[`/${NOT_FOUND_SEGMENT}`, `/${UNKNOWN_SEGMENT}/`],
	...(routes.localePrefix
		? [[`/[locale]/${NOT_FOUND_SEGMENT}`, href(lang, UNKNOWN_SEGMENT)] as const]
		: []),
])

// every page the demo content gives, in the reference locale; the first that a template serves is its
// sample
const candidates = [
	href(lang, ''),
	...[...coreSegments(ALBUMS_SEGMENT), ...modules.flatMap((module) => module.segments)]
		.filter((segment) => segment !== NOT_FOUND_SEGMENT)
		.map((segment) => href(lang, segment)),
	...documents.map((document) => document.href(lang)),
	...albums.flatMap((album) => [
		album.href(lang),
		...album.photos.map((photo) => photo.href(lang)),
	]),
	RIGHTS_PATH,
	STATUS_PATH,
]
const samples = new Map<string, string>(notFoundSamples)
for (const path of candidates) {
	const template = templateOf(path)
	if (template && !samples.has(template)) samples.set(template, path)
}

function headersRule(path: string): Map<string, string> {
	const rule = parseHeadersFile(
		readFileSync(join(packedSite(PACKED_DEMO_DIR), 'dist', '_headers'), 'utf8'),
	).get(path)
	if (!rule) throw new Error(`_headers has no ${path} rule`)
	return rule
}

// the static headers are the core's own values, the CSP is the file's; both must be in the file
function siteWideHeaders(): Record<string, string> {
	const rule = headersRule(SECURITY_HEADERS_PATH)
	const expected = {
		...Object.fromEntries(
			Object.entries(STATIC_SECURITY_HEADERS).map(([name, value]) => [
				name.toLowerCase(),
				value,
			]),
		),
		...Object.fromEntries(rule),
	}
	expect(rule.get(CSP_HEADER.toLowerCase()), `${CSP_HEADER} in _headers`).toBeTruthy()
	for (const name of Object.keys(STATIC_SECURITY_HEADERS))
		expect(rule.get(name.toLowerCase()), `${name} in _headers`).toBe(
			STATIC_SECURITY_HEADERS[name],
		)
	return expected
}

function expectSiteWideHeaders(path: string, headers: Record<string, string>): void {
	for (const [name, value] of Object.entries(siteWideHeaders()))
		expect(headers[name], `${name} on ${path}`).toBe(value)
}

// a route the content gives no page would go unchecked under the policy
test('every route of the core and its modules has a sample page', () => {
	expect(
		templates.filter((template) => !samples.has(template)),
		'route templates without a sample page in the demo content',
	).toEqual([])
})

// `wrangler pages dev` answers an unknown path with the nearest `404.html` up the tree, under the
// site-wide rule: a locale's page under its prefix, the default locale's outside every locale. It is
// the site's shell (header, menu, footer) with no language switcher
const unknownPaths = [
	...(routes.localePrefix
		? locales.map((locale) => ({ path: href(locale, UNKNOWN_SEGMENT), locale }))
		: []),
	{ path: `/${UNKNOWN_SEGMENT}/`, locale: demoConfig.content.locales[0]! },
]
for (const { path, locale } of unknownPaths)
	test(`${path} answers 404 with the ${locale} not-found page and the site-wide headers`, async ({
		page,
	}) => {
		const response = await page.goto(path)
		expect(response, path).not.toBeNull()
		expect(response!.status(), path).toBe(404)
		expectSiteWideHeaders(path, response!.headers())
		expect(page.url()).toMatch(endsWith(path))
		await expect(page.locator('header.site-header')).toHaveCount(1)
		await expect(page.locator('footer.site-footer')).toHaveCount(1)
		await expect(page.locator('html')).toHaveAttribute('lang', locale)
		const text = t(locale)
		await expect(page).toHaveTitle(new RegExp(escapeRegExp(text('notFound.title'))))
		await expect(page.locator('h1')).toHaveText(text('notFound.heading'))
		await expect(page.locator('main')).toContainText(text('notFound.text'))
		const home = page.locator('main a')
		await expect(home).toHaveAttribute('href', href(locale, ''))
		await expect(home).toHaveAccessibleName(text('notFound.home'))
		// noindex, and no URL of its own: no canonical and no language alternates
		await expect(page.locator('meta[name="robots"]')).toHaveCount(1)
		await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
			'content',
			'noindex,follow',
		)
		await expect(page.locator('link[rel="canonical"]')).toHaveCount(0)
		await expect(page.locator('link[rel="alternate"][hreflang]')).toHaveCount(0)
		await expect(
			page.getByRole('navigation', {
				name: text('nav.language.label'),
				exact: true,
				includeHidden: true,
			}),
		).toHaveCount(0)
		// the header's menu bar shows from 1024px; below it the menu is the overlay
		if (!isCompactViewport()) {
			const item = navRoutes[0]!
			const menuLink = page
				.locator('header.site-header')
				.getByRole('link', { name: textFor(item.labels, locale), exact: true })
			await expect(menuLink).toBeVisible()
			await expect(menuLink).toHaveAttribute('href', href(locale, item.segment))
		}
	})

test('pages carry every header of the site-wide rule', async ({ request }) => {
	for (const path of [href(lang, ''), href(lang, 'contacts')]) {
		const response = await request.get(path)
		expect(response.status(), path).toBe(200)
		expectSiteWideHeaders(path, response.headers())
	}
})

// the demo sets `theme.favicon.file`, so pages link that file from public/ in place of the core's
// inline icon, and the file is served
test('pages link the site favicon file and it is served', async ({ page, request }) => {
	const file = demoConfig.theme.favicon.file!
	await page.goto(href(lang, ''))
	const link = page.locator('link[rel="icon"]')
	await expect(link).toHaveAttribute('href', `/${file}`)
	await expect(link).toHaveAttribute('type', faviconType(file))
	const response = await request.get(`/${file}`)
	expect(response.status()).toBe(200)
	expect(response.headers()['content-type']).toContain(faviconType(file))
})

// a hashed script and a font the home page loads: cached for a year, and still under the site-wide
// rule
test('hashed assets and fonts are cached as immutable', async ({ request }) => {
	for (const path of ['/_astro/*', '/fonts/*'])
		expect(headersRule(path).get('cache-control'), path).toBe(IMMUTABLE_CACHE_CONTROL)
	const html = await (await request.get(href(lang, ''))).text()
	const script = /\/_astro\/[^"'\s]+\.js/.exec(html)?.[0]
	const font = /\/fonts\/[^"'\s)]+\.woff2/.exec(html)?.[0]
	expect(script, 'a hashed script on the page').toBeDefined()
	expect(font, 'a font on the page').toBeDefined()
	for (const asset of [script!, font!]) {
		const response = await request.get(asset)
		expect(response.status(), asset).toBe(200)
		expect(response.headers()['cache-control'], asset).toBe(IMMUTABLE_CACHE_CONTROL)
		expectSiteWideHeaders(asset, response.headers())
	}
})

type Violation = { directive: string; blocked: string; source: string }
type ViolationWindow = Window & { __cspViolation: (violation: Violation) => void }

let violations: Violation[] = []
let external: string[] = []

// collected in Node through a binding, so a full navigation does not lose them
test.beforeEach(async ({ page }) => {
	violations = []
	await page.exposeFunction('__cspViolation', (violation: Violation) => {
		violations.push(violation)
	})
	await page.addInitScript(() => {
		document.addEventListener('securitypolicyviolation', (event) => {
			;(window as unknown as ViolationWindow).__cspViolation({
				directive: event.effectiveDirective,
				blocked: event.blockedURI,
				source: `${event.sourceFile}:${event.lineNumber}`,
			})
		})
	})
	external = await guardNetwork(page)
})

test.afterEach(() => expectNoExternalRequests(external))

// a binding report arrives before the reply to a later evaluate
async function expectNoViolations(page: Page): Promise<void> {
	await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)))
	expect(violations, 'CSP violations').toEqual([])
}

async function expectTurnstileRendered(page: Page): Promise<void> {
	await fillValid(page)
	await expect(
		page.frameLocator('.contact-form__turnstile iframe').locator('p'),
		'the Turnstile frame loaded',
	).toHaveText(TURNSTILE_FRAME_TEXT)
}

// the recorder itself: an inline script the policy has no hash for must be reported
test('the recorder reports a script the policy blocks', async ({ page }) => {
	await page.goto(href(lang, ''))
	await page.evaluate(() => {
		const script = document.createElement('script')
		script.textContent = 'window.__blocked = true'
		document.body.append(script)
	})
	await expect
		.poll(() => violations.map((violation) => violation.directive))
		.toContain('script-src-elem')
	expect(
		await page.evaluate(() => (window as unknown as { __blocked?: boolean }).__blocked),
	).toBeUndefined()
})

// the components whose script marks them once it runs
const SCRIPTED = '.hero-shell, .contact-form'

// a direct load of one page per route
for (const [template, path] of samples)
	test(`${template} loads under the policy (${path})`, async ({ page }) => {
		const response = await page.goto(path)
		expect(response, path).not.toBeNull()
		expect(response!.status(), path).toBe(notFoundSamples.has(template) ? 404 : 200)
		// the sample itself was served, not a page it redirects to
		expect(response!.request().redirectedFrom(), `${path} was redirected`).toBeNull()
		expect(page.url()).toMatch(endsWith(path))
		// a page without the policy would raise no violation
		const csp = CSP_HEADER.toLowerCase()
		expect(response!.headers()[csp], `${CSP_HEADER} on ${path}`).toBe(siteWideHeaders()[csp])
		for (const component of await page.locator(SCRIPTED).all())
			await expect(component).toHaveAttribute('data-ready', 'true')
		await expectNoViolations(page)
	})

for (const [segment, selector] of [
	['', '.hero-shell'],
	['contacts', '.contact-form'],
] as const)
	test(`the script of ${selector} runs under the policy`, async ({ page }) => {
		await page.goto(href(lang, segment))
		await expect(page.locator(selector)).toHaveAttribute('data-ready', 'true')
		await expectNoViolations(page)
	})

test('an album opens the viewer under the policy', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' })
	const album = albums[0]!
	await page.goto(album.href(lang))
	const first = await page.locator('a.album-photo').first().getAttribute('href')
	const photo = album.photos.find((entry) => entry.href(lang) === first)
	expect(photo, `${first} is a photo of ${album.id}`).toBeDefined()
	await page.locator('a.album-photo').first().click()
	await expect(page.locator('.pswp')).toHaveClass(/pswp--ui-visible/)
	// the full image, not only the placeholder, has loaded
	await expect.poll(() => viewerShowsImageOf(page, photo!.id)).toBe(true)
	await expectNoViolations(page)
})

test('a direct load of the contacts page renders Turnstile under the policy', async ({ page }) => {
	await page.goto(href(lang, 'contacts'))
	await expectTurnstileRendered(page)
	await expectNoViolations(page)
})

test('a ClientRouter arrival at the contacts page renders Turnstile under the policy', async ({
	page,
}) => {
	await page.goto(href(lang, ''))
	await page.evaluate(() => {
		;(window as unknown as { __sameDocument?: boolean }).__sameDocument = true
	})
	// home navigates through the overlay at every width
	await openMenu(page)
	await overlayPanel(page)
		.getByRole('link', { name: textFor(navRoute('contacts').labels, lang), exact: true })
		.click()
	await expect(page).toHaveURL(endsWith(href(lang, 'contacts')))
	expect(
		await page.evaluate(
			() => (window as unknown as { __sameDocument?: boolean }).__sameDocument,
		),
		'navigation stayed in the ClientRouter document',
	).toBe(true)
	await expectTurnstileRendered(page)
	await expectNoViolations(page)
})

// through the honeypot, so the submit leaves the counters of the contact spec alone
test('the form submits under the policy', async ({ page }) => {
	await page.goto(href(lang, 'contacts'))
	await fillValid(page)
	await fillHoneypot(page)
	await form.submit(page).click()
	await expect(form.success(page)).toBeVisible()
	await expectNoViolations(page)
})
