import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { expect, type Page, test } from '@playwright/test'

import {
	CSP_HEADER,
	IMMUTABLE_CACHE_CONTROL,
	parseHeadersFile,
	SECURITY_HEADERS_PATH,
	STATIC_SECURITY_HEADERS,
} from '../packages/core/src/lib/security-headers.ts'
import { PACKED_DEMO_DIR, packedSite } from '../scripts/build-demo-from-pack.ts'
import { albums } from './content.ts'
import {
	endsWith,
	href,
	navRoute,
	openMenu,
	overlayPanel,
	referenceLocale,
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

test('pages carry every header of the site-wide rule', async ({ request }) => {
	for (const path of [href(lang, ''), href(lang, 'contacts')]) {
		const response = await request.get(path)
		expect(response.status(), path).toBe(200)
		expectSiteWideHeaders(path, response.headers())
	}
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

test('home hydrates its islands under the policy', async ({ page }) => {
	await page.goto(href(lang, ''))
	await expect(page.locator('astro-island')).not.toHaveCount(0)
	await expect(page.locator('astro-island[ssr]')).toHaveCount(0)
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
