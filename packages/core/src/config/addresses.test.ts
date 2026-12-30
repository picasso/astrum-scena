import { describe, expect, it } from 'vitest'

import { coreSegments } from '../integration-parts.ts'
import { buildSiteConfig, contentConfig } from './__fixtures__/site-config.ts'
import { CORE_SECTIONS, DEFAULT_ADDRESSES, serviceNames } from './addresses.ts'
import { type SiteConfig, siteSchema } from './site-schema.ts'

const issues = (overrides: Partial<SiteConfig>): string[] => {
	const result = siteSchema.safeParse(buildSiteConfig(overrides))
	return result.success
		? []
		: result.error.issues.map(({ path, message }) => `${path.join('.')}: ${message}`)
}
const { menu, modules } = buildSiteConfig()
// the menu of the fixture without the album section, whose segment these cases change
const otherItems = {
	...menu,
	items: menu.items.filter(({ segment }) => segment !== DEFAULT_ADDRESSES.albumsSegment),
}
const albums = (albumsSegment: string, overrides: Partial<SiteConfig> = {}): string[] =>
	issues({
		addresses: { localePrefix: true, albumsSegment },
		menu: otherItems,
		...overrides,
	})

describe('addresses', () => {
	it('defaults to the locale prefix and `portfolio`', () => {
		const config: Partial<SiteConfig> = buildSiteConfig()
		delete config.addresses
		expect(siteSchema.parse(config).addresses).toEqual({
			localePrefix: true,
			albumsSegment: 'portfolio',
		})
		expect(
			siteSchema.parse({ ...config, addresses: { albumsSegment: 'albums' } }).addresses,
		).toEqual({ localePrefix: true, albumsSegment: 'albums' })
	})

	it('drops the prefix only on a one-locale site', () => {
		const addresses = { localePrefix: false, albumsSegment: 'portfolio' }
		expect(issues({ addresses })).toEqual([
			'addresses.localePrefix: false needs a single locale; content.locales has 2: en, ru',
		])
		const paths = issues({ addresses, content: contentConfig(['ru'], 'ru') })
		expect(paths.filter((issue) => issue.startsWith('addresses'))).toEqual([])
	})

	it('takes planned addresses as templates of sections, each once', () => {
		const planned = (...addresses: string[]) =>
			issues({ addresses: { ...DEFAULT_ADDRESSES, planned: addresses } })
		expect(planned('/{lang}/tours/', '/{lang}/albums/video/')).toEqual([])
		for (const address of ['/{lang}/', '/{lang}/tours', '/tours/', '/{lang}/../', 'tours'])
			expect(planned(address).length, address).toBeGreaterThan(0)
		expect(planned('/{lang}/tours/', '/{lang}/tours/')).toEqual([
			'addresses.planned: addresses.planned must not repeat an address',
		])
	})

	it('takes a free segment and refuses one that is no path segment', () => {
		expect(albums('albums')).toEqual([])
		for (const segment of ['Albums', 'al/bums', '', '[slug]'])
			expect(
				albums(segment).some((issue) => issue.startsWith('addresses.albumsSegment: ')),
				segment,
			).toBe(true)
	})

	it.each([
		['articles', "the core's articles section"],
		['contacts', "the core's contacts section"],
		['404', "the core's not-found page"],
		['rights', "the core's /rights/ page"],
		['status', "the core's /status/ page"],
		['api', "the site's functions (/api/)"],
		['cdn-cgi', 'Cloudflare (/cdn-cgi/)'],
		['courses', 'module "courses"'],
	])('refuses the taken segment %s, naming its owner', (segment, owner) => {
		expect(modules).toHaveProperty('courses')
		expect(albums(segment)).toEqual([
			`addresses.albumsSegment: "${segment}" is taken by ${owner}`,
		])
	})

	it("refuses the first segment of the site's own images", () => {
		const { images } = buildSiteConfig()
		const local = { ...images, publicOrigin: undefined, publicPath: '/media/photos' }
		expect(albums('media', { images: local as SiteConfig['images'] })).toEqual([
			'addresses.albumsSegment: "media" is taken by the images (images.publicPath /media/photos)',
		])
	})

	it('takes the segment of a module the site has not enabled, in the menu too', () => {
		const item = menu.items[0]!
		expect(
			albums('courses', {
				modules: {},
				menu: { ...menu, items: [{ ...item, segment: 'courses' }] },
			}),
		).toEqual([])
	})

	// the schema reads no disk, so its list is written out
	it("lists the sections of the core's pages", () => {
		const own = coreSegments().filter(
			(segment) => segment !== DEFAULT_ADDRESSES.albumsSegment && segment !== '404',
		)
		expect([...CORE_SECTIONS].sort()).toEqual(own.sort())
		expect(serviceNames({}).has('404')).toBe(true)
	})
})
