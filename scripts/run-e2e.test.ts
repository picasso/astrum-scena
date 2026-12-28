import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import { PAGES_BINDINGS, UPSTREAM_ORIGIN } from '../e2e/pages.ts'
import { siteAstroBin, siteWranglerBin } from './build-demo-from-pack.ts'
import { missingBuild, parseE2EArgs } from './run-e2e.ts'

describe('parseE2EArgs', () => {
	it('builds by default and passes every argument to Playwright', () => {
		expect(parseE2EArgs(['home', '--project=mobile-375'])).toEqual({
			build: true,
			checks: true,
			rootAddresses: false,
			playwright: ['home', '--project=mobile-375'],
		})
	})

	it('skips the build with --no-build and keeps it from Playwright', () => {
		expect(parseE2EArgs(['--no-build', 'viewer'])).toEqual({
			build: false,
			checks: true,
			rootAddresses: false,
			playwright: ['viewer'],
		})
	})

	it('builds without the demo checks with --no-demo-checks and keeps it from Playwright', () => {
		expect(parseE2EArgs(['--no-demo-checks', '--shard=1/2'])).toEqual({
			build: true,
			checks: false,
			rootAddresses: false,
			playwright: ['--shard=1/2'],
		})
	})
})

describe('parseE2EArgs --root-addresses', () => {
	it('builds the root variant without the demo checks and keeps the flag from Playwright', () => {
		expect(parseE2EArgs(['--root-addresses', 'navigation'])).toEqual({
			build: true,
			checks: false,
			rootAddresses: true,
			playwright: ['navigation'],
		})
	})
})

describe('missingBuild', () => {
	const withSite = (files: string[], check: (site: string) => void) => {
		const site = mkdtempSync(join(tmpdir(), 'e2e-site-'))
		try {
			for (const file of files) {
				mkdirSync(dirname(join(site, file)), { recursive: true })
				writeFileSync(join(site, file), '')
			}
			check(site)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	}
	const ASTRO = 'node_modules/.bin/astro'
	const WRANGLER = 'node_modules/.bin/wrangler'

	it('accepts an installed site with its dist', () => {
		withSite([ASTRO, WRANGLER, 'dist/index.html'], (site) =>
			expect(missingBuild(site)).toBeUndefined(),
		)
	})

	it('names the missing piece and how to build it', () => {
		withSite([WRANGLER, 'dist/index.html'], (site) =>
			expect(missingBuild(site)).toContain(`${siteAstroBin(site)} is missing`),
		)
		// the pages project serves the build through the site's own wrangler
		withSite([ASTRO, 'dist/index.html'], (site) =>
			expect(missingBuild(site)).toContain(`${siteWranglerBin(site)} is missing`),
		)
		withSite([ASTRO, WRANGLER], (site) => {
			const message = missingBuild(site)
			expect(message).toContain(`${join(site, 'dist')} is missing`)
			expect(message).toContain('without --no-build')
		})
	})
})

// the browsers of the container must be the ones @playwright/test drives, so the image tag carries
// its exact version, and CI and the local docker runs (compare and update) use one image pinned by
// digest: the baselines they write are the ones CI compares
describe('Playwright image', () => {
	const IMAGE = /mcr\.microsoft\.com\/playwright:v(\d+\.\d+\.\d+)-[a-z]+@sha256:[0-9a-f]{64}/g
	const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as {
		scripts: Record<string, string>
		devDependencies: Record<string, string>
	}
	const images = (text: string) => [...text.matchAll(IMAGE)]

	it('matches the exact @playwright/test version in CI and in both docker scripts', () => {
		const version = manifest.devDependencies['@playwright/test']
		expect(version).toMatch(/^\d+\.\d+\.\d+$/)
		const ci = images(readFileSync('.github/workflows/ci.yml', 'utf8'))
		const docker = ['test:e2e:docker', 'test:e2e:docker:update'].flatMap((name) => {
			const found = images(manifest.scripts[name] ?? '')
			expect(found, name).toHaveLength(1)
			return found
		})
		expect(ci.length).toBeGreaterThan(0)
		const found = [...ci, ...docker]
		for (const [image, imageVersion] of found) {
			expect(imageVersion, image).toBe(version)
			expect(image).toBe(found[0]![0])
		}
	})
})

describe('run-e2e.ts', () => {
	it('exits non-zero when Playwright fails', () => {
		const demo = mkdtempSync(join(tmpdir(), 'e2e-demo-'))
		try {
			for (const file of [
				'site/node_modules/.bin/astro',
				'site/node_modules/.bin/wrangler',
				'site/dist/index.html',
			]) {
				mkdirSync(dirname(join(demo, file)), { recursive: true })
				writeFileSync(join(demo, file), '')
			}
			// an unknown option makes `playwright test` fail before it starts the preview
			const result = spawnSync(
				process.execPath,
				[
					'--experimental-strip-types',
					'scripts/run-e2e.ts',
					'--no-build',
					'--no-such-playwright-option',
				],
				{ encoding: 'utf8', env: { ...process.env, E2E_DEMO_DIR: demo } },
			)
			expect(result.stderr).not.toContain('no packed demo build')
			expect(result.stderr).toContain('no-such-playwright-option')
			expect(result.status).not.toBe(0)
		} finally {
			rmSync(demo, { recursive: true, force: true })
		}
	})
})

// CI must fail on a missing baseline rather than write it; elsewhere a new surface gets its baseline
describe('playwright.config.ts', () => {
	const loadConfig = async (ci: string | undefined) => {
		vi.resetModules()
		vi.stubEnv('CI', ci)
		try {
			return (await import('../playwright.config.ts')).default
		} finally {
			vi.unstubAllEnvs()
		}
	}

	it('only compares baselines in CI and writes missing ones elsewhere', async () => {
		expect((await loadConfig('true')).updateSnapshots).toBe('none')
		expect((await loadConfig('')).updateSnapshots).toBe('missing')
	})

	// touch input needs a touch device, and the touch devices run nothing but the touch spec
	it('runs the touch spec only on the touch projects', async () => {
		const projects = (await loadConfig('')).projects ?? []
		const touch = projects.filter((project) => project.use?.hasTouch)
		expect(touch.map((project) => project.name)).toEqual(['mobile-touch', 'tablet-touch'])
		for (const project of touch) {
			expect(project.use?.isMobile).toBe(true)
			expect(project.testMatch).toBe('**/viewer-touch.spec.ts')
		}
		for (const project of projects.filter(
			(entry) => !entry.use?.hasTouch && entry.name !== 'pages',
		))
			expect(project.testIgnore).toContain('**/viewer-touch.spec.ts')
	})

	// the Functions and `_headers` run only under wrangler, so their specs run only on its project
	it('runs the contact and headers specs only on the pages project', async () => {
		const config = await loadConfig('')
		const pagesSpecs = ['**/contact.spec.ts', '**/security-headers.spec.ts']
		const projects = config.projects ?? []
		const pages = projects.find((project) => project.name === 'pages')
		expect(pages?.testMatch).toEqual(pagesSpecs)
		expect(pages?.use?.baseURL).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
		for (const project of projects.filter((entry) => entry !== pages && !entry.use?.hasTouch))
			expect(project.testIgnore).toEqual(expect.arrayContaining(pagesSpecs))
		expect(pages?.testIgnore).toBeUndefined()
	})

	// without the mock switch the function would send the fake secrets to Cloudflare and Telegram
	it('keeps the function on the loopback mock', async () => {
		const servers = [(await loadConfig('')).webServer ?? []].flat()
		const wrangler = servers.find((server) => server.command.includes('pages dev dist'))
		expect(wrangler?.command).toContain('--binding "CONTACT_E2E_MOCK_UPSTREAMS=1"')
		expect(new URL(UPSTREAM_ORIGIN).hostname).toBe('127.0.0.1')
		for (const name of ['TURNSTILE_VERIFY_URL', 'TELEGRAM_API_BASE']) {
			const value = PAGES_BINDINGS[name]
			expect(value?.startsWith(`${UPSTREAM_ORIGIN}/`), name).toBe(true)
			expect(wrangler?.command).toContain(`--binding "${name}=${value}"`)
		}
	})
})

describe('test:e2e:docker', () => {
	// a site outside the workspace has no packageManager, and corepack would give it the latest pnpm
	it('makes the workspace pnpm the default for directories outside it', () => {
		const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as {
			packageManager: string
			scripts: Record<string, string>
		}
		for (const name of ['test:e2e:docker', 'test:e2e:docker:update'])
			expect(manifest.scripts[name], name).toContain(
				`corepack install -g ${manifest.packageManager} &&`,
			)
	})
})

describe('test:e2e:docker:update', () => {
	it('is test:e2e:docker that rewrites the baselines', () => {
		const scripts = (
			JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }
		).scripts
		expect(scripts['test:e2e:docker:update']).toBe(
			scripts['test:e2e:docker']!.replace(
				'pnpm test:e2e"',
				'pnpm test:e2e --update-snapshots"',
			),
		)
	})
})
