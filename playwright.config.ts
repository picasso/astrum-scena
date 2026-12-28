import { fileURLToPath } from 'node:url'

import { defineConfig, devices } from '@playwright/test'

import { demoConfig, href } from './e2e/helpers.ts'
import {
	PAGES_BINDINGS,
	PAGES_HOST,
	PAGES_ORIGIN,
	PAGES_PORT,
	TURNSTILE_ACTION,
	UPSTREAM_ORIGIN,
	UPSTREAM_PORT,
} from './e2e/pages.ts'
import {
	PACKED_DEMO_DIR,
	packedSite,
	siteAstroBin,
	siteWranglerBin,
} from './scripts/build-demo-from-pack.ts'

// e2e of the core against the demo built from the packed core (`pnpm test:e2e` builds it first,
// `--no-build` reuses it) and served by `astro preview` of that installed site; the `pages` project
// runs on `wrangler pages dev` of the same site with the contact upstreams mocked (e2e/pages.ts). The
// visual baselines are rendered only in the Linux Playwright image, so their path has no platform
// segment

const isCI = !!process.env.CI
// not 4321: a running astro dev server there injects its dev toolbar (shadow DOM) into the markup
const PORT = 4322
const site = packedSite(PACKED_DEMO_DIR)
const { referenceLocale } = demoConfig.content

// `pnpm test:e2e --root-addresses`: what differs there is where the pages are, so it runs one compact and
// one wide viewport and the Pages runtime, without the baselines and the font checks of the demo's design
const ROOT_PROJECTS = ['mobile-375', 'desktop-1440', 'pages']
const DESIGN_SPECS = ['**/visual.spec.ts', '**/fonts.spec.ts']
const rootAddresses = process.env.E2E_SITE_ROOT !== undefined

// touch input runs only on the touch device projects, and those run nothing else
const TOUCH_SPEC = '**/viewer-touch.spec.ts'
// the Functions and `_headers` run only under `wrangler pages dev`, so these run only on `pages`
const PAGES_SPECS = ['**/contact.spec.ts', '**/security-headers.spec.ts']
// what the Pages runtime of the pinned wrangler emulates; its workerd must support the date
const COMPATIBILITY_DATE = '2026-11-01'

// specs read `metadata.width` to enable scenarios only where they apply (the drawer below 1024px)
const viewport = (name: string, width: number, height: number) => ({
	name,
	use: { ...devices['Desktop Chrome'], viewport: { width, height } },
	metadata: { width },
	testIgnore: [TOUCH_SPEC, ...PAGES_SPECS, ...(rootAddresses ? DESIGN_SPECS : [])],
})

// isMobile and hasTouch devices of the Chromium family: the touch spec drives swipes through CDP
const touchDevice = (name: string, device: string) => ({
	name,
	use: { ...devices[device] },
	metadata: { width: devices[device]!.viewport.width },
	testMatch: TOUCH_SPEC,
})

export default defineConfig({
	testDir: 'e2e',
	// `*.test.ts` in e2e/ are the Vitest tests of the helpers
	testMatch: '**/*.spec.ts',
	fullyParallel: true,
	forbidOnly: isCI,
	// CI retries only to record a trace; a test that passes on a retry still fails the run
	retries: isCI ? 2 : 0,
	failOnFlakyTests: isCI,
	reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
	use: { baseURL: `http://localhost:${PORT}`, trace: 'on-first-retry' },
	snapshotPathTemplate: 'e2e/__screenshots__/{testFileName}/{projectName}-{arg}{ext}',
	// a pixel counts as changed past a YIQ distance of 0.02, so a token shift of a few levels fails; the
	// default 0.2 lets the page background drift by ~50 levels unnoticed
	expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01, threshold: 0.02 } },
	// CI only compares: a missing baseline fails there instead of being written; locally (in Docker)
	// a new surface gets its baseline, and `test:e2e:docker:update` rewrites the existing ones
	updateSnapshots: isCI ? 'none' : 'missing',
	projects: [
		viewport('mobile-375', 375, 812),
		viewport('tablet-768', 768, 1024),
		viewport('desktop-1440', 1440, 900),
		viewport('wide-1920', 1920, 1080),
		touchDevice('mobile-touch', 'Pixel 5'),
		touchDevice('tablet-touch', 'Galaxy Tab S4'),
		{
			name: 'pages',
			use: { ...devices['Desktop Chrome'], baseURL: PAGES_ORIGIN },
			metadata: { width: devices['Desktop Chrome'].viewport.width },
			testMatch: PAGES_SPECS,
		},
	].filter(({ name }) => !rootAddresses || ROOT_PROJECTS.includes(name)),
	webServer: [
		// with the locale prefix the root redirect lives in `_redirects`, which `astro preview` ignores, so
		// readiness waits on the reference locale's home; cwd is the build's work dir, as in the build itself.
		// `--ignore-lock` keeps the server in the foreground, where Playwright owns it: run by an AI
		// agent, astro preview otherwise detaches into a background server and the command exits at once
		{
			command: `${JSON.stringify(siteAstroBin(site))} preview --root ${JSON.stringify(site)} --port ${PORT} --ignore-lock`,
			cwd: PACKED_DEMO_DIR,
			url: `http://localhost:${PORT}${href(referenceLocale, '')}`,
			// always the fresh packed build, never a stale or unrelated server on the port
			reuseExistingServer: false,
			timeout: 60_000,
		},
		// the function's upstreams; it answers siteverify with the hostname and action the bindings
		// expect
		{
			command: `node --experimental-strip-types ${JSON.stringify(fileURLToPath(new URL('e2e/contact-upstream.ts', import.meta.url)))}`,
			url: `${UPSTREAM_ORIGIN}/health`,
			env: {
				CONTACT_UPSTREAM_PORT: String(UPSTREAM_PORT),
				CONTACT_MOCK_HOSTNAME: PAGES_HOST,
				CONTACT_MOCK_ACTION: TURNSTILE_ACTION,
			},
			reuseExistingServer: false,
			timeout: 15_000,
		},
		// the site as Pages serves it: `dist` with its `_headers`, and `functions/` beside it; the
		// bindings are the function's only environment, so no real secret takes part
		{
			command: [
				JSON.stringify(siteWranglerBin(site)),
				'pages dev dist',
				`--ip ${PAGES_HOST} --port ${PAGES_PORT}`,
				`--compatibility-date ${COMPATIBILITY_DATE}`,
				...Object.entries(PAGES_BINDINGS).map(
					([name, value]) => `--binding ${JSON.stringify(`${name}=${value}`)}`,
				),
			].join(' '),
			cwd: site,
			url: `${PAGES_ORIGIN}${href(referenceLocale, 'contacts')}`,
			env: { WRANGLER_SEND_METRICS: 'false' },
			reuseExistingServer: false,
			timeout: 120_000,
		},
	],
})
