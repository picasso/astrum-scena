import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

import {
	buildPackedDemo,
	PACKED_DEMO_DIR,
	packedSite,
	siteAstroBin,
	siteWranglerBin,
} from './build-demo-from-pack.ts'
import { isMain } from './lib/cli.ts'

// `pnpm test:e2e`: builds the demo from the packed core into PACKED_DEMO_DIR, then runs Playwright
// against `astro preview` of that build and, for the `pages` project, `wrangler pages dev` of it.
// `--no-build` reuses the last build, `--no-demo-checks` builds without the packed demo's checks (CI's
// e2e shards, whose demo-site job runs them); every other argument goes to `playwright test`.

// the public test key of Cloudflare: with a site key the form reserves the place of the widget, which
// the specs stub, so no request carries the key
export const TURNSTILE_TEST_SITE_KEY = '1x00000000000000000000AA'

export const NO_BUILD = '--no-build'
export const NO_DEMO_CHECKS = '--no-demo-checks'

export function parseE2EArgs(argv: readonly string[]): {
	build: boolean
	checks: boolean
	playwright: string[]
} {
	return {
		build: !argv.includes(NO_BUILD),
		checks: !argv.includes(NO_DEMO_CHECKS),
		playwright: argv.filter((arg) => arg !== NO_BUILD && arg !== NO_DEMO_CHECKS),
	}
}

// the preview needs the installed site (its astro and wrangler binaries) and its dist
export function missingBuild(site: string): string | undefined {
	for (const path of [siteAstroBin(site), siteWranglerBin(site), join(site, 'dist')])
		if (!existsSync(path))
			return `no packed demo build at ${site} (${path} is missing); run pnpm test:e2e without ${NO_BUILD}`
	return undefined
}

async function main(): Promise<void> {
	const { build, checks, playwright } = parseE2EArgs(process.argv.slice(2))
	if (build) {
		process.env.PUBLIC_TURNSTILE_SITE_KEY = TURNSTILE_TEST_SITE_KEY
		await buildPackedDemo({ out: PACKED_DEMO_DIR, checks })
	}
	const missing = missingBuild(packedSite(PACKED_DEMO_DIR))
	if (missing) {
		console.error(missing)
		process.exitCode = 1
		return
	}
	try {
		execFileSync('pnpm', ['exec', 'playwright', 'test', ...playwright], { stdio: 'inherit' })
	} catch {
		// the report is already printed by Playwright
		process.exitCode = 1
	}
}

if (isMain(import.meta.url)) await main()
