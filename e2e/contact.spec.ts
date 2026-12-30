import { expect, type Page, test } from '@playwright/test'

import {
	ALBUMS_SEGMENT,
	endsWith,
	href,
	type Lang,
	locales,
	referenceLocale,
	t,
} from './helpers.ts'
import {
	expectNoExternalRequests,
	failUpstream,
	fillHoneypot,
	fillValid,
	form,
	guardNetwork,
	lastMessage,
	NO_CALLS,
	PAGES_BINDINGS,
	PAGES_ORIGIN,
	resetUpstream,
	TURNSTILE_TOKEN,
	upstreamCalls,
	VALID_FIELDS,
	waitForForm,
	waitForTurnstile,
} from './pages.ts'

// the contact form of the packed demo against its Pages Function under `wrangler pages dev`: the
// function calls the mock upstreams, whose counters prove how many siteverify and Telegram calls each
// outcome makes. The counters are shared, so the tests run one after another

test.describe.configure({ mode: 'serial' })

let external: string[] = []

async function openContacts(page: Page, lang: Lang): Promise<void> {
	external = await guardNetwork(page)
	await page.goto(href(lang, 'contacts'))
	await waitForForm(page)
}

test.beforeEach(async ({ request }) => {
	external = []
	await resetUpstream(request)
})

test.afterEach(() => expectNoExternalRequests(external))

// the form's POST to the function, so a test checks the API outcome and not only the banner
async function submitForm(page: Page): Promise<{ status: number; body: unknown }> {
	const [response] = await Promise.all([
		page.waitForResponse(
			(sent) =>
				sent.request().method() === 'POST' &&
				new URL(sent.url()).pathname === '/api/contact',
		),
		form.submit(page).click(),
	])
	return { status: response.status(), body: await response.json() }
}

test('client validation blocks the submit and focuses the first field', async ({
	page,
	request,
}) => {
	await openContacts(page, referenceLocale)
	let posts = 0
	page.on('request', (sent) => {
		if (sent.method() === 'POST' && new URL(sent.url()).pathname === '/api/contact') posts += 1
	})

	await form.submit(page).click()

	await expect(form.name(page)).toBeFocused()
	await expect(form.name(page)).toHaveAttribute('aria-invalid', 'true')
	expect(posts).toBe(0)
	expect(await upstreamCalls(request)).toEqual(NO_CALLS)
})

// from the top of the document, since focusing a field may scroll the page
const submitTop = (page: Page): Promise<number> =>
	form.submit(page).evaluate((button) => button.getBoundingClientRect().top + window.scrollY)

test('the server markup is not marked ready without the script', async ({ page }) => {
	await page.route('**/*.js', (route) => route.abort())
	await page.goto(href(referenceLocale, 'contacts'))
	await expect(form.submit(page)).toBeVisible()
	await expect(page.locator('.contact-form')).not.toHaveAttribute('data-ready')
})

test('the form works after a View Transition brings it and brings it back', async ({
	page,
	request,
}) => {
	external = await guardNetwork(page)
	await page.goto(href(referenceLocale, ALBUMS_SEGMENT))
	// a full document load would drop the sentinel
	type Probe = { __vtSentinel?: boolean }
	await page.evaluate(() => {
		;(window as unknown as Probe).__vtSentinel = true
	})
	const visit = async (segment: string) => {
		await page.evaluate(
			(target) => {
				const link = document.createElement('a')
				link.href = target
				document.body.append(link)
				link.click()
			},
			href(referenceLocale, segment),
		)
		await expect(page).toHaveURL(endsWith(href(referenceLocale, segment)))
	}
	await visit('contacts')
	await waitForForm(page)
	await form.name(page).focus()
	await waitForTurnstile(page)

	await visit(ALBUMS_SEGMENT)
	await expect(page.locator('.contact-form')).toHaveCount(0)
	await visit('contacts')
	await fillValid(page)
	expect((await submitForm(page)).status).toBe(200)
	await expect(form.success(page)).toBeFocused()
	expect(await upstreamCalls(request)).toEqual({ siteverify: 1, telegram: 1 })
	expect(await page.evaluate(() => (window as unknown as Probe).__vtSentinel)).toBe(true)
})

test('the submit button stays in place when the Turnstile widget renders and resets', async ({
	page,
}) => {
	await openContacts(page, referenceLocale)
	await page.evaluate(() => document.fonts.ready)
	await expect(form.turnstile(page)).toBeEmpty()
	const before = await submitTop(page)

	await fillValid(page)
	const frame = await form.turnstile(page).locator('iframe').boundingBox()
	expect(frame).toMatchObject({ width: 300, height: 65 })
	expect(await submitTop(page)).toBe(before)

	expect((await submitForm(page)).status).toBe(200)
	await expect(form.success(page)).toBeVisible()
	await expect(form.turnstile(page)).toHaveAttribute('data-e2e-turnstile', 'reset')
	expect(await submitTop(page)).toBe(before)
})

// a valid submission (the honeypot filled, so it reaches no upstream) with one field broken per case
const VALID_BODY = { locale: referenceLocale, ...VALID_FIELDS, token: TURNSTILE_TOKEN, company: '' }
const INVALID_FIELDS: Record<string, Partial<Record<keyof typeof VALID_BODY, string>>> = {
	locale: { locale: 'not a locale' },
	name: { name: ' ' },
	email: { email: 'not-an-email' },
	message: { message: ' ' },
	token: { token: '' },
}

test('the function accepts the valid body the invalid cases start from', async ({ request }) => {
	const response = await request.post('/api/contact', {
		headers: { origin: PAGES_ORIGIN },
		data: { ...VALID_BODY, company: 'spambot-co' },
	})
	expect(response.status()).toBe(200)
	expect(await response.json()).toEqual({ ok: true })
	expect(await upstreamCalls(request)).toEqual(NO_CALLS)
})

for (const [field, broken] of Object.entries(INVALID_FIELDS)) {
	test(`the function rejects an invalid ${field} without calling an upstream`, async ({
		request,
	}) => {
		const response = await request.post('/api/contact', {
			headers: { origin: PAGES_ORIGIN },
			data: { ...VALID_BODY, ...broken },
		})
		expect(response.status()).toBe(400)
		expect(await response.json()).toEqual({ ok: false, error: 'invalid_request' })
		expect(await upstreamCalls(request)).toEqual(NO_CALLS)
	})
}

test('the honeypot answers with success and calls no upstream', async ({ page, request }) => {
	await openContacts(page, referenceLocale)
	await fillValid(page)
	await fillHoneypot(page)
	expect(await submitForm(page)).toEqual({ status: 200, body: { ok: true } })

	await expect(form.success(page)).toBeVisible()
	expect(await upstreamCalls(request)).toEqual(NO_CALLS)
})

test('a failed Turnstile check shows the error and never reaches Telegram', async ({
	page,
	request,
}) => {
	await failUpstream(request, 'turnstile')
	await openContacts(page, referenceLocale)
	await fillValid(page)
	expect(await submitForm(page)).toEqual({
		status: 400,
		body: { ok: false, error: 'invalid_request' },
	})

	await expect(form.error(page)).toHaveText(t(referenceLocale)('contact.mailFailed'))
	expect(await upstreamCalls(request)).toEqual({ siteverify: 1, telegram: 0 })
})

test('a Telegram failure shows the error after a single attempt', async ({ page, request }) => {
	await failUpstream(request, 'telegram')
	await openContacts(page, referenceLocale)
	await fillValid(page)
	expect(await submitForm(page)).toEqual({
		status: 502,
		body: { ok: false, error: 'delivery_failed' },
	})

	await expect(form.error(page)).toHaveText(t(referenceLocale)('contact.mailFailed'))
	expect(await upstreamCalls(request)).toEqual({ siteverify: 1, telegram: 1 })
})

for (const lang of locales) {
	test(`a valid message is delivered once and announced (${lang})`, async ({ page, request }) => {
		await openContacts(page, lang)
		await fillValid(page)
		await form.submit(page).click()

		const success = form.success(page)
		await expect(success).toHaveText(t(lang)('contact.success'))
		// focus moves to the summary so assistive technology announces the outcome
		await expect(success).toBeFocused()
		expect(await upstreamCalls(request)).toEqual({ siteverify: 1, telegram: 1 })
		// the message reached the bot and chat of the bindings and carries what was submitted
		const sent = await lastMessage(request)
		expect(sent?.botToken).toBe(PAGES_BINDINGS.TELEGRAM_BOT_TOKEN)
		expect(sent?.chatId).toBe(PAGES_BINDINGS.TELEGRAM_CHAT_ID)
		expect(sent?.text).toEqual(expect.stringContaining(VALID_FIELDS.message))
		expect(String(sent?.text).split('\n')[0]).toContain(`(${lang})`)
		expect(String(sent?.text).split('\n')).toContain(`Site: ${new URL(page.url()).host}`)
	})
}
