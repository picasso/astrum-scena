import type { Teardown } from '../page-lifecycle.ts'
import { TURNSTILE_DEFAULT_ACTION } from './env.ts'
import { contactSubmissionSchema } from './schema.ts'
import { TURNSTILE_SRC } from './turnstile-script.ts'

// the behaviour of the contact form over the server markup of components/contact-form.astro, which
// also carries its settings and texts in `data-*` and its dynamic pieces in `<template>`s; state
// behaviour is taken from the legacy theme's Contact-Plus form (`sass/optionals/_cplus.scss` plus the
// owner's screenshots): a summary banner on top, labels and asterisks coloured by field validity, a
// red glow on errors, a spinner while sending, and values kept after success; validation uses the same
// `contactSubmissionSchema` the server re-checks

export type ContactStrings = {
	send: string
	sending: string
	// disabled-button label while the lazily loaded Turnstile has not yet issued a token
	verifying: string
	// summary banner on top (legacy `.cplus-status`)
	success: string
	mailFailed: string
	summaryError: string
	challenge: string
	// inline errors under the fields (legacy per-field `.validation`)
	requiredName: string
	requiredEmail: string
	requiredMessage: string
	tooLong: string
	invalidEmail: string
}

const ENDPOINT = '/api/contact'

const FIELDS = ['name', 'email', 'message'] as const
type FieldKey = (typeof FIELDS)[number]
type FieldErrors = Partial<Record<FieldKey, string>>
const isField = (key: unknown): key is FieldKey => FIELDS.some((field) => field === key)

// field validation failure / missing Turnstile token / send failure (network or server)
type ErrorKind = 'validation' | 'challenge' | 'mailfail'
type Status = 'idle' | 'submitting' | 'success' | ErrorKind

// minimal type for the Turnstile global, to avoid a types package
type TurnstileApi = {
	render: (
		el: HTMLElement,
		opts: {
			sitekey: string
			action?: string
			callback: (token: string) => void
			'error-callback'?: () => void
			'expired-callback'?: () => void
		},
	) => string
	reset: (id?: string) => void
}
type TurnstileWindow = Window & {
	turnstile?: TurnstileApi
	__turnstileLoading?: Promise<void>
}

const turnstileWindow = (): TurnstileWindow => window

// a load that failed, or brought no `window.turnstile`, leaves nothing behind, so the next call starts
// a new one
function loadTurnstile(): Promise<void> {
	const w = turnstileWindow()
	if (w.turnstile) return Promise.resolve()
	w.__turnstileLoading ??= new Promise<void>((resolve, reject) => {
		const script = document.createElement('script')
		script.src = TURNSTILE_SRC
		script.async = true
		script.defer = true
		const fail = () => {
			script.remove()
			delete w.__turnstileLoading
			reject(new Error('turnstile failed to load'))
		}
		script.addEventListener('load', () => (w.turnstile ? resolve() : fail()))
		script.addEventListener('error', fail)
		document.head.appendChild(script)
	})
	return w.__turnstileLoading
}

function required<T extends Element = HTMLElement>(form: Element, selector: string): T {
	const element = form.querySelector<T>(selector)
	if (!element) throw new Error(`contact form: no ${selector}`)
	return element
}

// a text equal to the one shown is left alone, so a live region does not announce it again
function setText(element: Element, text: string): void {
	if (element.textContent !== text) element.textContent = text
}

export function mountContactForm(root: HTMLElement): Teardown {
	const form = root as HTMLFormElement
	const strings = JSON.parse(form.dataset.strings!) as ContactStrings
	const summary = required(form, '.contact-form__summary')
	const summaryText = required(summary, 'span')
	const masthead = required(form, '.contact-form__masthead')
	const subheading = form.querySelector('.contact-form__subheading')
	const widget = required(form, '.contact-form__turnstile')
	const button = required<HTMLButtonElement>(form, '.contact-form__submit')
	const honeypot = required<HTMLInputElement>(form, '[name="company"]')
	const fields = Object.fromEntries(
		FIELDS.map((key) => [
			key,
			required<HTMLInputElement | HTMLTextAreaElement>(form, `[name="${key}"]`),
		]),
	) as Record<FieldKey, HTMLInputElement | HTMLTextAreaElement>

	const piece = (name: string): Element =>
		required<HTMLTemplateElement>(
			form,
			`template[data-piece="${name}"]`,
		).content.firstElementChild!.cloneNode(true) as Element

	let status: Status = 'idle'
	let errors: FieldErrors = {}
	// fields get validity colours only after the first submit (legacy `.cplus-processed`)
	let processed = false
	let token = ''
	// while the lazy Turnstile is loading, submit is blocked (disabled button, no-op onSubmit); a
	// token that is still missing afterwards, failed or expired, is caught by validation
	let turnstileLoading = false
	let turnstileStarted = false
	let widgetId: string | undefined
	let mounted = true

	const summaryOf: Record<Status, string> = {
		idle: '',
		submitting: '',
		success: strings.success,
		validation: strings.summaryError,
		challenge: strings.challenge,
		mailfail: strings.mailFailed,
	}

	const renderSummary = () => {
		const tone =
			status === 'success' ? 'success' : summaryOf[status] === '' ? undefined : 'error'
		if (!tone || !summary.classList.contains(`is-${tone}`)) {
			summary.classList.remove('is-success', 'is-error')
			summary.querySelector('svg')?.remove()
			if (tone) {
				summary.classList.add(`is-${tone}`)
				summary.prepend(piece(`${tone}-icon`))
			}
		}
		setText(summaryText, summaryOf[status])
		subheading?.classList.toggle('is-concealed', status !== 'idle')
	}

	const renderField = (key: FieldKey, busy: boolean) => {
		const input = fields[key]
		const field = input.parentElement!
		const error = errors[key]
		const state = !processed ? 'idle' : error ? 'error' : 'success'
		for (const name of ['idle', 'error', 'success'])
			field.classList.toggle(`is-${name}`, name === state)
		input.disabled = busy
		let message = field.querySelector('.contact-form__error')
		if (!error) {
			message?.remove()
			input.removeAttribute('aria-invalid')
			input.removeAttribute('aria-describedby')
			return
		}
		if (!message) {
			message = piece('error')
			message.id = `${input.id}-error`
			field.append(message)
		}
		setText(message, error)
		input.setAttribute('aria-invalid', 'true')
		input.setAttribute('aria-describedby', message.id)
	}

	const render = () => {
		const busy = status === 'submitting'
		const blocked = busy || turnstileLoading
		form.classList.toggle('is-submitting', busy)
		renderSummary()
		const loader = masthead.querySelector('.contact-form__loader')
		if (!busy) loader?.remove()
		else if (!loader) masthead.append(piece('loader'))
		for (const key of FIELDS) renderField(key, busy)
		button.disabled = blocked
		button.setAttribute('aria-busy', String(blocked))
		setText(
			button,
			busy ? strings.sending : turnstileLoading ? strings.verifying : strings.send,
		)
	}

	// focuses the summary of a new outcome so AT announces it; a validation failure focuses the first
	// invalid field instead
	const settle = (next: 'success' | 'challenge' | 'mailfail') => {
		const changed = next !== status
		status = next
		render()
		if (changed) summary.focus()
	}

	const setToken = (value: string, loading = turnstileLoading) => {
		token = value
		turnstileLoading = loading
		render()
	}

	// the Turnstile script loads on the first field focus, not on mount, keeping it off the critical
	// path: Lighthouse never interacts with the page, so the script does not drag down /contacts/
	// performance, while a real user has a token by the time the form is filled. A failed load is
	// retried only by the visitor's next focus of a field or submit; one that a submit started reports
	// the failure, which otherwise would look like a button that does nothing
	const startTurnstile = ({ bySubmit = false } = {}) => {
		if (turnstileStarted) return
		turnstileStarted = true
		setToken('', true)
		loadTurnstile()
			.then(() => {
				if (!mounted) return
				widgetId = turnstileWindow().turnstile!.render(widget, {
					sitekey: form.dataset.siteKey ?? '',
					action: TURNSTILE_DEFAULT_ACTION,
					callback: (value) => setToken(value, false),
					'error-callback': () => setToken('', false),
					'expired-callback': () => setToken(''),
				})
			})
			.catch(() => {
				turnstileStarted = false
				if (!mounted) return
				setToken('', false)
				if (bySubmit) settle('challenge')
			})
	}

	const resetTurnstile = () => {
		setToken('')
		const { turnstile } = turnstileWindow()
		if (turnstile && widgetId) turnstile.reset(widgetId)
	}

	// only a field focus starts loading: focusing the submit button would disable it and swallow its
	// own click
	const isTextControl = (target: EventTarget | null): boolean =>
		target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement

	const fieldErrors = (issues: readonly { path: PropertyKey[]; message: string }[]) => {
		const next: FieldErrors = {}
		for (const { path, message } of issues) {
			const key = path[0]
			if (!isField(key)) continue
			if (message.endsWith('too long') || message === 'submission is too large')
				next[key] = strings.tooLong
			else if (key === 'name') next.name = strings.requiredName
			else if (key === 'message') next.message = strings.requiredMessage
			else
				next.email = fields.email.value.trim()
					? strings.invalidEmail
					: strings.requiredEmail
		}
		return next
	}

	const send = async (body: unknown): Promise<boolean> => {
		try {
			const response = await fetch(ENDPOINT, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body),
			})
			return response.ok
		} catch {
			return false
		}
	}

	const onSubmit = async (event: SubmitEvent) => {
		event.preventDefault()
		// the button is disabled too, but Enter in a field still submits
		if (status === 'submitting' || turnstileLoading) return
		processed = true

		const result = contactSubmissionSchema.safeParse({
			locale: form.dataset.locale,
			name: fields.name.value,
			email: fields.email.value,
			message: fields.message.value,
			token,
			company: honeypot.value,
		})
		if (!result.success) {
			errors = fieldErrors(result.error.issues)
			const firstInvalid = FIELDS.find((key) => errors[key])
			if (firstInvalid) {
				status = 'validation'
				render()
				fields[firstInvalid].focus()
			} else if (!turnstileStarted) {
				// autofill can fill the fields without a focus, so Turnstile may not have started
				// yet, or its load failed: start it here and let the user resend once the token
				// arrives, rather than dead-ending on a challenge error that has no recovery
				startTurnstile({ bySubmit: true })
			} else settle('challenge')
			return
		}

		errors = {}
		status = 'submitting'
		render()
		const sent = await send(result.data)
		// a navigation meanwhile took the form away; the message itself is sent
		if (!mounted) return
		// values are kept after success, as in the legacy form
		settle(sent ? 'success' : 'mailfail')
		resetTurnstile()
	}

	form.addEventListener('focusin', (event) => {
		if (isTextControl(event.target)) startTurnstile()
	})
	form.addEventListener('submit', (event) => void onSubmit(event))
	render()
	// a field the visitor entered before the script ran
	if (form.contains(document.activeElement) && isTextControl(document.activeElement))
		startTurnstile()
	form.dataset.ready = 'true'

	return () => {
		mounted = false
	}
}
