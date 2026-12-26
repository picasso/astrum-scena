import { type APIRequestContext, expect, type Page } from '@playwright/test'

import { TURNSTILE_DEFAULT_ACTION } from '../packages/core/src/lib/contact/env.ts'
import { TURNSTILE_SRC } from '../packages/core/src/lib/contact/turnstile-script.ts'
import { TURNSTILE_TEST_SITE_KEY } from '../scripts/run-e2e.ts'

// the `pages` project: the packed demo under `wrangler pages dev`, which runs the site's Functions and
// applies its `_headers` (astro preview does neither), with the function's upstreams on the local mock
// of e2e/contact-upstream.ts. Everything is on 127.0.0.1: the function checks the Turnstile hostname
// against TURNSTILE_EXPECTED_HOSTNAME and the Origin against the request host

export const PAGES_HOST = '127.0.0.1'
export const PAGES_PORT = 4324
export const UPSTREAM_PORT = 4323
export const PAGES_ORIGIN = `http://${PAGES_HOST}:${PAGES_PORT}`
export const UPSTREAM_ORIGIN = `http://${PAGES_HOST}:${UPSTREAM_PORT}`
export const TURNSTILE_ACTION = TURNSTILE_DEFAULT_ACTION

// only presence matters for the secrets: the upstreams they would reach are the mock; the URL
// bindings count only with CONTACT_E2E_MOCK_UPSTREAMS=1
export const PAGES_BINDINGS: Readonly<Record<string, string>> = {
	TURNSTILE_SECRET_KEY: 'e2e-turnstile-secret',
	TELEGRAM_BOT_TOKEN: 'e2e-telegram-bot-token',
	TELEGRAM_CHAT_ID: 'e2e-chat',
	TURNSTILE_EXPECTED_ACTION: TURNSTILE_ACTION,
	TURNSTILE_EXPECTED_HOSTNAME: PAGES_HOST,
	CONTACT_E2E_MOCK_UPSTREAMS: '1',
	TURNSTILE_VERIFY_URL: `${UPSTREAM_ORIGIN}/siteverify`,
	TELEGRAM_API_BASE: `${UPSTREAM_ORIGIN}/telegram`,
}

// the widget's own origin: the stub frames a page there as the real widget does, so the CSP's
// frame-src is exercised; the browser checks CSP before a request reaches page.route
const TURNSTILE_FRAME = `${new URL(TURNSTILE_SRC).origin}/e2e-turnstile-frame`
export const TURNSTILE_FRAME_TEXT = 'e2e turnstile frame'
export const TURNSTILE_TOKEN = 'e2e-turnstile-token'
// render hands the token to the callback at once and marks the container, but only for the site key the
// demo is built with, as the real widget refuses any other. The frame has the size of
// the real managed widget; reset takes it out, the most a reset can change the layout
const TURNSTILE_STUB = `
var widget;
window.turnstile = {
	render: function (el, opts) {
		var frame = document.createElement('iframe');
		frame.src = ${JSON.stringify(TURNSTILE_FRAME)};
		frame.width = '300';
		frame.height = '65';
		frame.style.border = '0';
		widget = el;
		el.appendChild(frame);
		if (opts.sitekey !== ${JSON.stringify(TURNSTILE_TEST_SITE_KEY)}) {
			el.setAttribute('data-e2e-turnstile', 'wrong-site-key');
			return 'e2e-widget';
		}
		el.setAttribute('data-e2e-turnstile', 'rendered');
		opts.callback(${JSON.stringify(TURNSTILE_TOKEN)});
		return 'e2e-widget';
	},
	reset: function () {
		widget.replaceChildren();
		widget.setAttribute('data-e2e-turnstile', 'reset');
	},
};
`

// every request of the page that leaves the site is aborted and recorded, except the widget script
// and its frame, which are stubbed; a spec fails on any recorded URL
export async function guardNetwork(page: Page): Promise<string[]> {
	const external: string[] = []
	// the route registered last takes precedence, so the catch-all goes first
	await page.route('**/*', (route) => {
		const url = route.request().url()
		if (
			url.startsWith(`${PAGES_ORIGIN}/`) ||
			url.startsWith('data:') ||
			url.startsWith('blob:')
		)
			return route.continue()
		external.push(url)
		return route.abort()
	})
	await page.route(
		(url) => url.href === TURNSTILE_SRC,
		(route) =>
			route.fulfill({
				contentType: 'application/javascript; charset=utf-8',
				body: TURNSTILE_STUB,
			}),
	)
	await page.route(
		(url) => url.href === TURNSTILE_FRAME,
		(route) =>
			route.fulfill({
				contentType: 'text/html; charset=utf-8',
				body: `<p>${TURNSTILE_FRAME_TEXT}</p>`,
			}),
	)
	return external
}

export const expectNoExternalRequests = (external: readonly string[]): void =>
	expect(external, 'requests outside the site').toEqual([])

export const form = {
	name: (page: Page) => page.locator('input[name="name"]'),
	email: (page: Page) => page.locator('input[name="email"]'),
	message: (page: Page) => page.locator('textarea[name="message"]'),
	submit: (page: Page) => page.locator('.contact-form button[type="submit"]'),
	success: (page: Page) => page.locator('.contact-form__summary.is-success'),
	error: (page: Page) => page.locator('.contact-form__summary.is-error'),
	turnstile: (page: Page) => page.locator('.contact-form__turnstile'),
}

// a submit before the script runs is a native POST; the server markup alone has no `data-ready`
export async function waitForForm(page: Page): Promise<void> {
	await expect(page.locator('.contact-form')).toHaveAttribute('data-ready', 'true')
}

// the stub sets the token inside render, so the mark means the token is in place
export async function waitForTurnstile(page: Page): Promise<void> {
	await expect(form.turnstile(page)).toHaveAttribute('data-e2e-turnstile', 'rendered')
}

export const VALID_FIELDS = {
	name: 'Jane Tester',
	email: 'jane@example.com',
	message: 'Hello from the contact e2e.',
} as const

export async function fillValid(page: Page): Promise<void> {
	await waitForForm(page)
	await form.name(page).fill(VALID_FIELDS.name)
	await form.email(page).fill(VALID_FIELDS.email)
	await form.message(page).fill(VALID_FIELDS.message)
	await waitForTurnstile(page)
}

// the honeypot is out of the viewport, so Playwright cannot type into it
export async function fillHoneypot(page: Page): Promise<void> {
	await page.evaluate(() => {
		const input = document.querySelector<HTMLInputElement>('.contact-form__hp input')
		if (!input) throw new Error('honeypot input not found')
		input.value = 'spambot-co'
	})
}

export type UpstreamCalls = { siteverify: number; telegram: number }

export const NO_CALLS: UpstreamCalls = { siteverify: 0, telegram: 0 }

export async function upstreamCalls(request: APIRequestContext): Promise<UpstreamCalls> {
	const response = await request.get(`${UPSTREAM_ORIGIN}/__calls`)
	expect(response.ok()).toBe(true)
	return (await response.json()) as UpstreamCalls
}

export type SentMessage = { botToken: string; chatId: unknown; text: unknown }

// what the function sent to Telegram last; null when nothing was sent since the reset
export async function lastMessage(request: APIRequestContext): Promise<SentMessage | null> {
	const response = await request.get(`${UPSTREAM_ORIGIN}/__last-message`)
	expect(response.ok()).toBe(true)
	return (await response.json()) as SentMessage | null
}

// counters to zero and every upstream back to success
export async function resetUpstream(request: APIRequestContext): Promise<void> {
	expect((await request.post(`${UPSTREAM_ORIGIN}/__reset`)).ok()).toBe(true)
}

export async function failUpstream(
	request: APIRequestContext,
	outcome: 'turnstile' | 'telegram',
): Promise<void> {
	const response = await request.post(`${UPSTREAM_ORIGIN}/__control`, {
		data: { [outcome]: false },
	})
	expect(response.ok()).toBe(true)
}
