// every environment variable the core reads. `public` ones belong to the site's API: it sets them in its
// build or Cloudflare environment. `internal` ones serve the core's own builds, gates and e2e and may
// change in any release. `pnpm check:api-snapshot` fails on a name the core reads that is not listed
// here, and only the public names enter the API snapshot and the API reference.
export const CONSUMER_ENV = {
	PUBLIC_TURNSTILE_SITE_KEY: {
		scope: 'public',
		description:
			'The Cloudflare Turnstile site key of the contact form widget, inlined at build time: a build variable, set in CI through the `public-env` input of the site workflow.',
	},
	TURNSTILE_SECRET_KEY: {
		scope: 'public',
		description:
			'The Turnstile secret the contact handler verifies a token with. A Cloudflare Pages secret, never in the repository or with a value in `.env.example`; without it the handler answers 500.',
	},
	TELEGRAM_BOT_TOKEN: {
		scope: 'public',
		description:
			'The token of the Telegram bot that delivers a contact message. A Cloudflare Pages secret; without it the handler answers 500.',
	},
	TELEGRAM_CHAT_ID: {
		scope: 'public',
		description:
			'The Telegram chat the bot posts a contact message to. A Cloudflare Pages secret; without it the handler answers 500.',
	},
	TURNSTILE_EXPECTED_ACTION: {
		scope: 'public',
		description: 'The Turnstile action a token must carry; optional, `contact` by default.',
	},
	TURNSTILE_EXPECTED_HOSTNAME: {
		scope: 'public',
		description:
			"The hostname a Turnstile token must have been issued for; optional, the request's own hostname by default, since the form is served from the site's domain.",
	},
	CONTACT_E2E_MOCK_UPSTREAMS: {
		scope: 'internal',
		description:
			'turns on the mock upstreams of the contact e2e; without it the two below are ignored, so a binding left behind in production cannot send the bot token or the Turnstile check elsewhere',
	},
	TURNSTILE_VERIFY_URL: {
		scope: 'internal',
		description: 'the mock Turnstile verification endpoint of the contact e2e',
	},
	TELEGRAM_API_BASE: {
		scope: 'internal',
		description: 'the mock Telegram API of the contact e2e',
	},
	IMAGES_MASTERS_ROOT: {
		scope: 'public',
		description:
			"The directory of the photo masters, outside the site, where the image commands find a master by its sha256. The command's `--masters` option or the site's gitignored `.env` may give it instead; the process environment wins over `.env`.",
	},
	IMAGES_FALLBACK_ROOT: {
		scope: 'public',
		description:
			"The directory of the fallback copies, outside the site, from which the image commands cut a photo whose registry row has the status `fallback` or `later`; optional. The command's `--fallback` option or the site's `.env` may give it instead.",
	},
	IMAGES_IDENTIFY_ROOT: {
		scope: 'public',
		description:
			"The directory of the photo matching tool, outside the site, where `photos identify` runs `pnpm identify --request <file> --result <file>`; only that command needs it. The process environment or the site's `.env` gives it.",
	},
	R2_IMAGES_ACCOUNT_ID: {
		scope: 'public',
		description:
			"The Cloudflare account of the R2 bucket that serves the image derivatives, read by `images sync`, `images prune` and `images check-live` from the environment or the site's `.env`; never printed.",
	},
	R2_IMAGES_ACCESS_KEY_ID: {
		scope: 'public',
		description:
			'The access key id of the R2 token of the image bucket commands; a read-only token is enough for `prune` and `check-live`. Never printed.',
	},
	R2_IMAGES_SECRET_ACCESS_KEY: {
		scope: 'public',
		description:
			'The secret access key of the R2 token of the image bucket commands; never printed.',
	},
	R2_IMAGES_BUCKET: {
		scope: 'public',
		description: 'The name of the R2 bucket of the image derivatives.',
	},
	SITE_LOCK_PATH: {
		scope: 'internal',
		description: "builds the site from another site.lock.yaml (e.g. a test's)",
	},
	IMAGES_LOCAL_MANIFEST: {
		scope: 'internal',
		description: 'a local image manifest for the dev server and e2e',
	},
	IMAGES_LOCAL_ORIGIN: {
		scope: 'internal',
		description: 'a local image origin for the dev server and e2e',
	},
	DEV: { scope: 'internal', description: "vite's own flag, not set by a site" },
	GITHUB_ACTIONS: {
		scope: 'internal',
		description: 'set by GitHub Actions: the fact-check warnings become annotations of the run',
	},
	GITHUB_SHA: {
		scope: 'internal',
		description:
			'set by GitHub Actions: the commit the build labels its pages with; without it the commit comes from git',
	},
	GITHUB_OUTPUT: {
		scope: 'internal',
		description:
			'set by GitHub Actions: `lighthouse shards` also writes the matrix of the site workflow there',
	},
	CI: {
		scope: 'internal',
		description:
			'set by CI services: the gate core-version then requires the core installed from the lockfile',
	},
	npm_config_user_agent: {
		scope: 'internal',
		description:
			"set by the package manager that runs the bin: init takes the site's `packageManager` from it",
	},
} as const satisfies Record<string, { scope: 'public' | 'internal'; description: string }>

export type ConsumerEnvName = keyof typeof CONSUMER_ENV
