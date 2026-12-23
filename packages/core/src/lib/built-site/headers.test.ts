import { describe, expect, it } from 'vitest'

import { headersFile, scriptHash } from '../security-headers.ts'
import { withDist } from './__fixtures__/dist.ts'
import { headersViolations } from './headers.ts'

const SOURCES = { imagesOrigin: 'https://media.test', turnstileOrigin: 'https://challenge.test' }
const SCRIPT = 'document.documentElement.dataset.theme = "dark"'
const PAGES = {
	'en/index.html': `<html><head><script>${SCRIPT}</script></head></html>`,
	'ru/index.html': `<html><head><script>${SCRIPT}</script><script src="/_astro/a.js"></script></head></html>`,
}
const built = (hashes = [scriptHash(SCRIPT)]) => headersFile({ ...SOURCES, scriptHashes: hashes })

const violations = (files: Record<string, string | undefined>) =>
	withDist({ ...PAGES, ...files }, (dist) => headersViolations(dist, SOURCES))

describe('headersViolations', () => {
	it('passes the _headers the build writes for the config and the pages', () => {
		expect(violations({ _headers: built() })).toEqual({ hashes: 1, violations: [] })
	})

	it('holds the Web Analytics sources of _headers to the config', () => {
		const analytics = { ...SOURCES, cloudflareAnalytics: true }
		const enabled = headersFile({ ...analytics, scriptHashes: [scriptHash(SCRIPT)] })
		const checked = (text: string, sources: typeof SOURCES) =>
			withDist({ ...PAGES, _headers: text }, (dist) => headersViolations(dist, sources))
				.violations
		const differs =
			'_headers differs from the file the build generates from the config and the pages; rebuild instead of editing it'
		expect(checked(enabled, analytics)).toEqual([])
		expect(checked(built(), analytics)).toEqual([
			'the CSP script-src lacks https://static.cloudflareinsights.com',
			'the CSP connect-src lacks https://cloudflareinsights.com',
			differs,
		])
		expect(checked(enabled, SOURCES)).toEqual([differs])
	})

	it('names a missing _headers', () => {
		expect(violations({}).violations).toEqual(['dist lacks _headers'])
	})

	it('names each page whose inline script script-src does not allow', () => {
		expect(violations({ _headers: built([]) }).violations).toEqual([
			`en/index.html has an inline script ${scriptHash(SCRIPT)} that script-src does not allow`,
			`ru/index.html has an inline script ${scriptHash(SCRIPT)} that script-src does not allow`,
			'_headers differs from the file the build generates from the config and the pages; rebuild instead of editing it',
		])
	})

	it('names a source the builder never writes', () => {
		const extra = built().replace("img-src 'self'", "img-src 'self' https://cdn.test")
		expect(violations({ _headers: extra }).violations).toEqual([
			'_headers differs from the file the build generates from the config and the pages; rebuild instead of editing it',
		])
	})

	it('names a source the builder never writes and one script-src must not allow', () => {
		const loose = built().replace(
			"script-src 'self'",
			"script-src 'self' 'unsafe-inline' https://cdn.test",
		)
		expect(violations({ _headers: loose }).violations).toEqual([
			"the CSP script-src allows 'unsafe-inline'",
			'_headers differs from the file the build generates from the config and the pages; rebuild instead of editing it',
		])
	})

	it('names a missing directive, security header and cache rule', () => {
		const stripped = built()
			.replace(/; frame-ancestors 'none'/, '')
			.replace(/\n {2}X-Content-Type-Options: nosniff/, '')
			.replace(/\n\n\/fonts\/\*\n.*$/s, '\n')
		expect(violations({ _headers: stripped }).violations).toEqual([
			'_headers /* X-Content-Type-Options is missing, expected nosniff',
			'the CSP lacks the frame-ancestors directive',
			'_headers /fonts/* Cache-Control is missing, expected public, max-age=31536000, immutable',
			'_headers differs from the file the build generates from the config and the pages; rebuild instead of editing it',
		])
	})
})
