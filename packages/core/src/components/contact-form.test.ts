import '../__fixtures__/dom.ts'

import { fireEvent, screen, waitFor } from '@testing-library/dom'
import userEvent from '@testing-library/user-event'
import { experimental_AstroContainer as AstroContainer } from 'astro/container'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { hasKeylessForm } from '../lib/built-site/contact-form.ts'
import { type ContactStrings, mountContactForm } from '../lib/contact/form-client.ts'
import { CONTACT_LIMITS } from '../lib/contact/schema.ts'
import type { Teardown } from '../lib/page-lifecycle.ts'
import ContactForm from './contact-form.astro'

// built here rather than taken from the i18n dictionary: the tests cover behaviour, not copy
const strings: ContactStrings = {
	send: 'Send',
	sending: 'Sending…',
	verifying: 'Loading…',
	success: 'Success! Your message was sent.',
	mailFailed: 'Sorry, your message could not be sent. Please try again.',
	summaryError: 'There was a problem with your submission. Errors have been highlighted below.',
	requiredName: 'Please give your name.',
	requiredEmail: 'Please give your email address.',
	requiredMessage: 'Please give a message.',
	tooLong: 'Please shorten your message.',
	invalidEmail: 'Please give a valid email address.',
	challenge: 'Please complete the verification and try again.',
}
const PROPS = {
	locale: 'en',
	siteKey: 'test-key',
	labels: { name: 'Name', email: 'Email', message: 'Message' },
	strings,
	subheading: 'Get in touch.',
	privacyNotice: { lead: 'For details, see the', label: 'Privacy Policy', href: '/en/privacy/' },
}

let container: AstroContainer
let markup: string
beforeAll(async () => {
	container = await AstroContainer.create()
	markup = await container.renderToString(ContactForm, { props: PROPS })
})

const root = () => document.querySelector<HTMLFormElement>('.contact-form')!
const nameField = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' })
const emailField = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Email' })
const messageField = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' })
// selected by role alone because its label changes with state (Send / Sending… / Loading…)
const sendButton = () => screen.getByRole<HTMLButtonElement>('button')
const summary = () => document.querySelector('.contact-form__summary')!
const subheading = () => document.querySelector('.contact-form__subheading')!
const loader = () => document.querySelector('.contact-form__loader')
const fieldStates = () =>
	[...document.querySelectorAll('.contact-form__field')].map(
		(field) => /\bis-(\w+)/.exec(field.className)?.[1],
	)
const turnstileScript = () =>
	document.querySelector<HTMLScriptElement>('script[src*="challenges.cloudflare.com/turnstile"]')

let teardown: Teardown
function mountForm(): void {
	document.body.innerHTML = markup
	teardown = mountContactForm(root())
}
beforeEach(mountForm)

type RenderOptions = {
	sitekey: string
	action?: string
	callback: (token: string) => void
	'error-callback'?: () => void
	'expired-callback'?: () => void
}

// synchronous Turnstile whose render issues the token at once
function stubTurnstile(token = 'turnstile-token') {
	const api = {
		render: vi.fn((_el: HTMLElement, opts: RenderOptions) => {
			opts.callback(token)
			return 'widget-id'
		}),
		reset: vi.fn(),
	}
	vi.stubGlobal('turnstile', api)
	return api
}

const answer = (status: number) => new Response(JSON.stringify({ ok: status < 300 }), { status })

function stubFetch(respond: () => Promise<Response> = async () => answer(200)) {
	const transport = vi.fn<typeof fetch>(respond)
	vi.stubGlobal('fetch', transport)
	return transport
}

async function fillValid(user = userEvent.setup()): Promise<void> {
	await user.type(nameField(), 'Alice')
	await user.type(emailField(), 'alice@example.com')
	await user.type(messageField(), 'Hello, I would like a print.')
}

// emulates autofill or a password manager: the value is set without a focus, so the lazy Turnstile
// start on field focus never fires
function fillWithoutFocus(): void {
	nameField().value = 'Auto Fill'
	emailField().value = 'auto@example.com'
	messageField().value = 'Filled by a password manager without focus.'
}

afterEach(() => {
	vi.unstubAllGlobals()
	// the lazy loader caches its promise on window
	delete (window as unknown as { __turnstileLoading?: Promise<void> }).__turnstileLoading
	turnstileScript()?.remove()
})

describe('the server markup of the form', () => {
	it('has the privacy link in the introductory note before the fields', async () => {
		const html = await container.renderToString(ContactForm, {
			props: {
				...PROPS,
				locale: 'ru',
				subheading: 'Напишите мне о печати.',
				privacyNotice: {
					lead: 'Об обработке данных – в',
					label: 'Политике конфиденциальности',
					href: '/ru/privacy/',
				},
			},
		})
		expect(html.replace(/\s+/g, ' ')).toContain(
			'<p> Напишите мне о печати. Об обработке данных – в <a href="/ru/privacy/">Политике конфиденциальности</a>. </p>',
		)
		expect(html.indexOf('href="/ru/privacy/"')).toBeLessThan(html.indexOf('name="name"'))
	})

	it.each([
		['test-key', 'contact-form__turnstile is-reserved'],
		['', 'contact-form__turnstile'],
	])('reserves the place of the widget only with a site key: "%s"', async (siteKey, name) => {
		const html = await container.renderToString(ContactForm, { props: { ...PROPS, siteKey } })
		expect(html).toContain(`<div class="${name}"></div>`)
	})

	it.each([
		['test-key', false],
		['', true],
	])('is found by `dist check` only without a site key: "%s"', async (siteKey, found) => {
		const html = await container.renderToString(ContactForm, { props: { ...PROPS, siteKey } })
		expect(hasKeylessForm(html)).toBe(found)
	})

	it('never puts a submit that beats the script into the URL', () => {
		document.body.innerHTML = markup
		expect(root().method).toBe('post')
		expect(root().dataset.ready).toBeUndefined()
	})

	it('hides the honeypot field from assistive tech and tab order', () => {
		expect(screen.queryByRole('textbox', { name: /company/i })).toBeNull()
		expect(document.querySelector<HTMLInputElement>('input[name="company"]')?.tabIndex).toBe(-1)
	})

	it('is left as rendered by the script, which marks it ready', () => {
		const mounted = root().cloneNode(true) as HTMLFormElement
		expect(mounted.dataset.ready).toBe('true')
		delete mounted.dataset.ready
		document.body.innerHTML = markup
		expect(mounted.outerHTML).toBe(root().outerHTML)
	})
})

describe('validation', () => {
	it('blocks an empty submit, shows the summary and per-field errors, and never calls the endpoint', async () => {
		const transport = stubFetch()
		await userEvent.setup().click(sendButton())

		expect(transport).not.toHaveBeenCalled()
		expect(summary().className).toBe('contact-form__summary is-error')
		expect(summary().querySelectorAll('svg.contact-form__summary-icon')).toHaveLength(1)
		expect(summary().textContent.trim()).toBe(strings.summaryError)
		expect(subheading().classList.contains('is-concealed')).toBe(true)
		expect(fieldStates()).toEqual(['error', 'error', 'error'])
		for (const [field, text] of [
			[nameField(), strings.requiredName],
			[emailField(), strings.requiredEmail],
			[messageField(), strings.requiredMessage],
		] as const) {
			expect(field.getAttribute('aria-invalid')).toBe('true')
			const error = document.getElementById(field.getAttribute('aria-describedby')!)
			expect(error?.className).toBe('contact-form__error')
			expect(error?.textContent).toBe(text)
		}
		expect(document.activeElement).toBe(nameField())
	})

	it('clears the error of a corrected field on the next submit and keeps the others', async () => {
		stubTurnstile()
		const user = userEvent.setup()
		await user.click(sendButton())
		await user.type(nameField(), 'Alice')
		await user.click(sendButton())

		expect(fieldStates()).toEqual(['success', 'error', 'error'])
		expect(nameField().hasAttribute('aria-invalid')).toBe(false)
		expect(nameField().hasAttribute('aria-describedby')).toBe(false)
		expect(document.querySelectorAll('.contact-form__error')).toHaveLength(2)
		expect(document.activeElement).toBe(emailField())
	})

	it('flags a malformed email and does not submit', async () => {
		stubTurnstile()
		const transport = stubFetch()
		const user = userEvent.setup()
		await user.type(nameField(), 'Alice')
		await user.type(emailField(), 'not-an-email')
		await user.type(messageField(), 'A perfectly valid message body.')
		await user.click(sendButton())

		expect(screen.getByText(strings.invalidEmail)).toBeTruthy()
		expect(transport).not.toHaveBeenCalled()
	})

	it.each([
		['name', 'Ж'.repeat(Math.floor(CONTACT_LIMITS.name / 2) + 1)],
		['message', '😀'.repeat(Math.floor(CONTACT_LIMITS.message / 4) + 1)],
		// within the limit of the field, over the total of the submission
		['message', 'M'.repeat(CONTACT_LIMITS.message)],
	] as const)('shows the length error when %s is too long', async (field, value) => {
		stubTurnstile()
		const transport = stubFetch()
		await fillValid()
		const input = field === 'name' ? nameField() : messageField()
		fireEvent.input(input, { target: { value } })
		await userEvent.setup().click(sendButton())

		expect(screen.getByText(strings.tooLong)).toBeTruthy()
		expect(document.querySelectorAll('.contact-form__error')).toHaveLength(1)
		expect(input.getAttribute('aria-invalid')).toBe('true')
		expect(transport).not.toHaveBeenCalled()
	})
})

describe('Turnstile', () => {
	it('loads on the first field focus, not before and only once', async () => {
		expect(turnstileScript()).toBeNull()
		sendButton().focus()
		expect(turnstileScript()).toBeNull()
		nameField().focus()
		emailField().focus()
		expect(document.querySelectorAll('script[src*="turnstile"]')).toHaveLength(1)
		expect(sendButton().disabled).toBe(true)
		expect(sendButton().getAttribute('aria-busy')).toBe('true')
		expect(sendButton().textContent).toBe(strings.verifying)

		const api = stubTurnstile()
		turnstileScript()!.dispatchEvent(new Event('load'))
		await waitFor(() => expect(sendButton().disabled).toBe(false))
		expect(sendButton().textContent).toBe(strings.send)
		expect(api.render.mock.calls[0]![0].className).toContain('contact-form__turnstile')
		expect(api.render.mock.calls[0]![1]).toMatchObject({
			sitekey: 'test-key',
			action: 'contact',
		})
	})

	it('loads for a field that had the focus before the script ran', () => {
		document.body.innerHTML = markup
		nameField().focus()
		expect(turnstileScript()).toBeNull()
		mountContactForm(root())
		expect(turnstileScript()).not.toBeNull()
	})

	it('starts from the submit when the fields were filled without a focus, and the resend passes', async () => {
		const transport = stubFetch()
		const user = userEvent.setup()
		fillWithoutFocus()
		await user.click(sendButton())

		expect(sendButton().disabled).toBe(true)
		expect(sendButton().textContent).toBe(strings.verifying)
		expect(transport).not.toHaveBeenCalled()
		expect(screen.queryByText(strings.challenge)).toBeNull()

		stubTurnstile('late-token')
		turnstileScript()!.dispatchEvent(new Event('load'))
		await waitFor(() => expect(sendButton().disabled).toBe(false))
		await user.click(sendButton())
		await waitFor(() => expect(screen.getByText(strings.success)).toBeTruthy())
		expect(JSON.parse(transport.mock.calls[0]![1]!.body as string)).toMatchObject({
			token: 'late-token',
		})
	})

	it('ignores Enter in a field while it is loading', async () => {
		const transport = stubFetch()
		await fillValid()
		fireEvent.submit(root())
		expect(transport).not.toHaveBeenCalled()
		expect(fieldStates()).toEqual(['idle', 'idle', 'idle'])
	})

	it.each<[string, string]>([
		['its script fails', 'error'],
		['its script brings no API', 'load'],
	])('loads again on the next submit when %s, and the message is sent', async (_, event) => {
		const transport = stubFetch()
		const user = userEvent.setup()
		await fillValid()
		const failed = turnstileScript()!
		failed.dispatchEvent(new Event(event))
		await waitFor(() => expect(sendButton().disabled).toBe(false))
		expect(turnstileScript()).toBeNull()

		await user.click(sendButton())
		expect(document.querySelectorAll('script[src*="turnstile"]')).toHaveLength(1)
		expect(turnstileScript()).not.toBe(failed)
		expect(sendButton().textContent).toBe(strings.verifying)
		expect(transport).not.toHaveBeenCalled()

		stubTurnstile('second-token')
		turnstileScript()!.dispatchEvent(new Event('load'))
		await waitFor(() => expect(sendButton().disabled).toBe(false))
		await user.click(sendButton())
		await waitFor(() => expect(screen.getByText(strings.success)).toBeTruthy())
		expect(JSON.parse(transport.mock.calls[0]![1]!.body as string)).toMatchObject({
			name: 'Alice',
			email: 'alice@example.com',
			message: 'Hello, I would like a print.',
			token: 'second-token',
		})
	})

	it('loads again on the next focus of a field after a failure, never by itself', async () => {
		nameField().focus()
		turnstileScript()!.dispatchEvent(new Event('error'))
		await waitFor(() => expect(sendButton().disabled).toBe(false))
		await new Promise((resolve) => setTimeout(resolve))
		expect(turnstileScript()).toBeNull()

		emailField().focus()
		fireEvent.submit(root())
		expect(document.querySelectorAll('script[src*="turnstile"]')).toHaveLength(1)
	})

	it('reports a load that a submit started and that failed', async () => {
		const transport = stubFetch()
		fillWithoutFocus()
		await userEvent.setup().click(sendButton())
		turnstileScript()!.dispatchEvent(new Event('error'))
		await waitFor(() => expect(screen.getByText(strings.challenge)).toBeTruthy())
		expect(document.activeElement).toBe(summary())
		expect(sendButton().disabled).toBe(false)
		expect(messageField().value).toBe('Filled by a password manager without focus.')
		expect(transport).not.toHaveBeenCalled()
	})

	it.each(['error-callback', 'expired-callback'] as const)(
		'asks for the verification again after its %s',
		async (callback) => {
			const api = stubTurnstile()
			const transport = stubFetch()
			await fillValid()
			api.render.mock.calls[0]![1][callback]!()
			await userEvent.setup().click(sendButton())
			expect(screen.getByText(strings.challenge)).toBeTruthy()
			expect(transport).not.toHaveBeenCalled()
		},
	)
})

describe('sending', () => {
	it('submits a valid payload, shows success, and keeps the field values (legacy)', async () => {
		const api = stubTurnstile('tok-123')
		const transport = stubFetch()
		await fillValid()
		await userEvent.setup().click(sendButton())

		await waitFor(() => expect(screen.getByText(strings.success)).toBeTruthy())
		expect(transport).toHaveBeenCalledTimes(1)
		const [url, init] = transport.mock.calls[0]!
		expect(url).toBe('/api/contact')
		expect(init?.method).toBe('POST')
		expect(JSON.parse(init?.body as string)).toEqual({
			locale: 'en',
			name: 'Alice',
			email: 'alice@example.com',
			message: 'Hello, I would like a print.',
			token: 'tok-123',
			company: '',
		})
		expect(summary().className).toBe('contact-form__summary is-success')
		expect(document.activeElement).toBe(summary())
		expect(fieldStates()).toEqual(['success', 'success', 'success'])
		expect(nameField().value).toBe('Alice')
		expect(messageField().value).toBe('Hello, I would like a print.')
		expect(api.reset).toHaveBeenCalledWith('widget-id')
	})

	it('sends what a bot put into the honeypot', async () => {
		stubTurnstile()
		const transport = stubFetch()
		await fillValid()
		document.querySelector<HTMLInputElement>('input[name="company"]')!.value = 'spambot-co'
		await userEvent.setup().click(sendButton())
		expect(JSON.parse(transport.mock.calls[0]![1]!.body as string)).toMatchObject({
			company: 'spambot-co',
		})
	})

	it('shows the spinner and locks the form while the request is in flight', async () => {
		stubTurnstile()
		let respond!: (response: Response) => void
		const transport = stubFetch(() => new Promise((resolve) => (respond = resolve)))
		await fillValid()
		await userEvent.setup().click(sendButton())

		expect(loader()?.querySelector('.contact-form__ring')).toBeTruthy()
		expect(root().classList.contains('is-submitting')).toBe(true)
		expect(subheading().classList.contains('is-concealed')).toBe(true)
		expect(sendButton().disabled).toBe(true)
		expect(sendButton().textContent).toBe(strings.sending)
		expect([nameField(), emailField(), messageField()].every((el) => el.disabled)).toBe(true)
		fireEvent.submit(root())
		expect(transport).toHaveBeenCalledTimes(1)

		respond(answer(200))
		await waitFor(() => expect(loader()).toBeNull())
		expect(screen.getByText(strings.success)).toBeTruthy()
		expect(root().classList.contains('is-submitting')).toBe(false)
		expect(nameField().disabled).toBe(false)
	})

	it.each<[string, () => Promise<Response>]>([
		['the endpoint answers 502', async () => answer(502)],
		['the network fails', () => Promise.reject(new TypeError('fetch failed'))],
	])('keeps the values and resets Turnstile when %s', async (_, respond) => {
		const api = stubTurnstile()
		const transport = stubFetch(respond)
		await fillValid()
		await userEvent.setup().click(sendButton())

		await waitFor(() => expect(screen.getByText(strings.mailFailed)).toBeTruthy())
		expect(transport).toHaveBeenCalledTimes(1)
		expect(summary().className).toBe('contact-form__summary is-error')
		expect(document.activeElement).toBe(summary())
		expect(nameField().value).toBe('Alice')
		expect(messageField().value).toBe('Hello, I would like a print.')
		expect(api.reset).toHaveBeenCalledWith('widget-id')
	})
})

describe('a navigation away', () => {
	it('leaves Turnstile alone when its script loads after the form is gone', async () => {
		nameField().focus()
		const script = turnstileScript()!
		teardown()
		const api = stubTurnstile()
		script.dispatchEvent(new Event('load'))
		await new Promise((resolve) => setTimeout(resolve))
		expect(api.render).not.toHaveBeenCalled()
	})

	it('leaves the widget alone when the answer arrives after the form is gone', async () => {
		const api = stubTurnstile()
		let respond!: (response: Response) => void
		const transport = stubFetch(() => new Promise((resolve) => (respond = resolve)))
		await fillValid()
		await userEvent.setup().click(sendButton())
		expect(transport).toHaveBeenCalledTimes(1)
		teardown()
		respond(answer(200))
		await new Promise((resolve) => setTimeout(resolve))
		expect(api.reset).not.toHaveBeenCalled()
	})
})
