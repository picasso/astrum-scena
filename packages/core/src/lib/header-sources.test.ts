import { describe, expect, it } from 'vitest'

import { headerSources } from './header-sources.ts'

const TURNSTILE = 'https://challenges.cloudflare.com'

describe('headerSources', () => {
	it.each([
		['no section', {}, false],
		['the setting off', { analytics: { cloudflare: false } }, false],
		['the setting on', { analytics: { cloudflare: true } }, true],
	])('reads Web Analytics from a config with %s', (_, site, cloudflareAnalytics) => {
		expect(headerSources(site, { publicOrigin: 'https://media.test' })).toEqual({
			imagesOrigin: 'https://media.test',
			turnstileOrigin: TURNSTILE,
			cloudflareAnalytics,
		})
	})

	it('names no image origin for a site that serves its images itself', () => {
		expect(headerSources({}, { publicPath: '/media' })).not.toHaveProperty('imagesOrigin')
	})
})
