import { afterEach, describe, expect, it, vi } from 'vitest'

import { type ContactEnv, guardApiHost, handleContact } from './contact.ts'

const ORIGIN = 'https://site.test'

const env: ContactEnv = {
	TURNSTILE_SECRET_KEY: 'secret',
	TELEGRAM_BOT_TOKEN: 'bot',
	TELEGRAM_CHAT_ID: '42',
}

function submission(url = `${ORIGIN}/api/contact`): Request {
	return new Request(url, {
		method: 'POST',
		headers: { 'content-type': 'application/json', origin: new URL(url).origin },
		body: JSON.stringify({
			locale: 'en',
			name: 'Jane',
			email: 'jane@example.com',
			message: 'Hello there',
			token: 'tok',
			company: '',
		}),
	})
}

// the public handler takes no deps, so the upstreams are reached through the global fetch
function stubUpstreams() {
	const fetch = vi.fn(async (input: RequestInfo | URL) =>
		String(input).includes('siteverify')
			? Response.json({ success: true, action: 'contact', hostname: 'site.test' })
			: new Response(null, { status: 200 }),
	)
	vi.stubGlobal('fetch', fetch)
	return fetch
}

afterEach(() => {
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
})

describe('the contact entry point', () => {
	it('delivers a submission with the site environment', async () => {
		const fetch = stubUpstreams()
		const response = await handleContact(submission(), env)
		expect(response.status).toBe(200)
		expect(fetch).toHaveBeenCalledTimes(2)
	})

	it('answers 500 without calling the upstreams when a secret is missing', async () => {
		const fetch = stubUpstreams()
		vi.spyOn(console, 'error').mockImplementation(() => {})
		const response = await handleContact(submission(), { ...env, TELEGRAM_CHAT_ID: undefined })
		expect(response.status).toBe(500)
		expect(fetch).not.toHaveBeenCalled()
	})

	it('guards the API on a pages.dev host and passes any other on', async () => {
		const next = vi.fn(async () => new Response('handled'))
		expect(
			(await guardApiHost(submission('https://demo.pages.dev/api/contact'), next)).status,
		).toBe(403)
		expect(next).not.toHaveBeenCalled()
		expect(await (await guardApiHost(submission(), next)).text()).toBe('handled')
	})
})
