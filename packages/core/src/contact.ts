import type { CONSUMER_ENV } from './consumer-env.ts'
import { handleContact as handleWithDeps } from './lib/contact/handle.ts'

// the entry point of the site's Pages Functions: its graph runs in the Workers runtime, so it never
// reaches the integration, Node modules or Astro's virtual modules

export { guardApiHost } from './lib/contact/host.ts'

type ContactEnvName = {
	[Name in keyof typeof CONSUMER_ENV]: Name extends `TURNSTILE_${string}` | `TELEGRAM_${string}`
		? (typeof CONSUMER_ENV)[Name]['scope'] extends 'public'
			? Name
			: never
		: never
}[keyof typeof CONSUMER_ENV]

// the Cloudflare bindings of the form, documented in `consumer-env`; the handler fails on a missing
// secret at run time
export type ContactEnv = Partial<Record<ContactEnvName, string>>

// handles a POST of the contact form: checks the origin and the Turnstile token, then sends the
// message to Telegram and answers JSON
export function handleContact(request: Request, env: ContactEnv): Promise<Response> {
	return handleWithDeps(request, env)
}
