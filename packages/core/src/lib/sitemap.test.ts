import { describe, expect, it } from 'vitest'

import { courseHref, coursesIndexHref } from '../modules/courses/routes.ts'
import { ROOT_ROUTES, routesOf } from './content/__fixtures__/routes.ts'
import { RIGHTS_PATH, STATUS_PATH } from './content/routes.ts'
import { canonicalSitemapUrl, createSitemapFilter } from './sitemap.ts'

const routes = routesOf()
const SITE_ORIGIN = 'https://site.test'
const absolute = (path: string): string => new URL(path, SITE_ORIGIN).href
const UNLISTED = new Set([
	courseHref('evening-concert', 'en', routes),
	courseHref('evening-concert', 'ru', routes),
	'/en/portfolio/hidden-album/',
	'/ru/portfolio/listed-album/hidden-photo/',
])
const filter = createSitemapFilter(UNLISTED, routes)

describe('sitemap filter', () => {
	it('keeps canonical public routes, including the language-neutral rights page', () => {
		expect(filter(absolute(RIGHTS_PATH))).toBe(true)
		expect(filter(absolute(coursesIndexHref('en', routes)))).toBe(true)
		expect(filter(absolute(courseHref('paper-lanterns', 'ru', routes)))).toBe(true)
		expect(filter(absolute(routes.article('glass-and-light', 'en')))).toBe(true)
		expect(filter(absolute(routes.page('about', 'ru')))).toBe(true)
	})

	it('drops the language-neutral status page (unlinked, noindex)', () => {
		expect(filter(absolute(STATUS_PATH))).toBe(false)
		expect(filter(`${SITE_ORIGIN}/status`)).toBe(false)
	})

	it('drops the not-found pages, root and per locale', () => {
		for (const path of ['/404/', '/en/404/', '/ru/404/', '/404.html', '/ru/404.html'])
			expect(filter(absolute(path))).toBe(false)
		expect(filter(`${SITE_ORIGIN}/ru/404`)).toBe(false)
		expect(filter(absolute(routes.page('404-notes', 'en')))).toBe(true)
		expect(filter(absolute('/en/portfolio/404/'))).toBe(true)
	})

	it('drops the one not-found page of a site without the locale prefix and keeps its home page', () => {
		const root = createSitemapFilter(new Set(), ROOT_ROUTES)
		expect(root(absolute('/404/'))).toBe(false)
		expect(root(absolute('/status/'))).toBe(false)
		for (const path of ['/', '/albums/', '/rights/']) expect(root(absolute(path))).toBe(true)
	})

	it('drops unlisted documents, albums and photos, with or without a trailing slash', () => {
		for (const path of UNLISTED) expect(filter(absolute(path))).toBe(false)
		expect(filter(`${SITE_ORIGIN}/en/portfolio/hidden-album`)).toBe(false)
		expect(filter(absolute('/en/portfolio/listed-album/'))).toBe(true)
		expect(filter(absolute('/ru/portfolio/listed-album/other-photo/'))).toBe(true)
	})
})

describe('sitemap serialization', () => {
	it('normalizes every entry to a single trailing slash', () => {
		expect(canonicalSitemapUrl(`${SITE_ORIGIN}/en/courses/paper-lanterns`)).toBe(
			absolute(courseHref('paper-lanterns', 'en', routes)),
		)
		expect(canonicalSitemapUrl(absolute(RIGHTS_PATH))).toBe(absolute(RIGHTS_PATH))
		expect(canonicalSitemapUrl(SITE_ORIGIN)).toBe(`${SITE_ORIGIN}/`)
	})
})
