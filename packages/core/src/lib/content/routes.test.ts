import { existsSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { loadSiteConfig } from '../../config/loader.ts'
import { siteRoot } from '../../config/site-root.ts'
import { CORE_ROOT } from '../../core-root.ts'
import { courseHref, coursesIndexHref } from '../../modules/courses/routes.ts'
import { loadImageConfig } from '../images/build/config.ts'
import { ROOT_ROUTES, routesOf } from './__fixtures__/routes.ts'
import { RIGHTS_PATH, siteRoutes, STATUS_PATH } from './routes.ts'

const routes = routesOf()

describe('portfolio href builders', () => {
	it('builds album and photo routes with a single trailing slash under each locale', () => {
		expect(routes.album('sunrises', 'en')).toBe('/en/portfolio/sunrises/')
		expect(routes.album('sunrises', 'ru')).toBe('/ru/portfolio/sunrises/')
		expect(routes.photo('sunrises', 'quiet-light', 'en')).toBe(
			'/en/portfolio/sunrises/quiet-light/',
		)
	})

	it('stays consistent with routes.content for albums', () => {
		expect(routes.album('sunrises', 'en')).toBe(
			routes.content({ collection: 'albums', slug: 'sunrises', linkKind: 'album' }, 'en'),
		)
	})
})

describe('document href builders', () => {
	it('builds article and generic page routes under each locale', () => {
		expect(routes.articlesIndex('en')).toBe('/en/articles/')
		expect(routes.article('glass-and-light', 'ru')).toBe('/ru/articles/glass-and-light/')
		expect(routes.page('about', 'en')).toBe('/en/about/')
	})

	it('stays consistent with routes.content for articles and generic pages', () => {
		expect(routes.article('glass-and-light', 'en')).toBe(
			routes.content(
				{ collection: 'articles', slug: 'glass-and-light', linkKind: 'page' },
				'en',
			),
		)
		expect(routes.page('about', 'ru')).toBe(
			routes.content({ collection: 'pages', slug: 'about', linkKind: 'page' }, 'ru'),
		)
	})

	it('keeps courses on their own segment instead of a flat page URL', () => {
		expect(coursesIndexHref('en', routes)).toBe('/en/courses/')
		expect(courseHref('paper-lanterns', 'ru', routes)).toBe('/ru/courses/paper-lanterns/')
		// a course is no page, so a flat course URL is a 404 and the two links must differ
		expect(courseHref('paper-lanterns', 'en', routes)).not.toBe(
			routes.page('paper-lanterns', 'en'),
		)
	})
})

// `/rights/` is no ordinary page: its URL is already embedded in the XMP of published derivatives, so
// the path is pinned here; that the built page actually serves it is covered by e2e
describe('language-neutral rights route', () => {
	it('keeps the exact path embedded into published image metadata', () => {
		expect(RIGHTS_PATH).toBe('/rights/')
		expect(new URL(RIGHTS_PATH, 'https://site.test').href).toBe('https://site.test/rights/')
	})

	it("matches the webStatement URL the site's image config embeds", () => {
		// the path is the code contract; the host is the site's and is not pinned here
		const { webStatement } = loadImageConfig(siteRoot).rights
		expect(new URL(webStatement).pathname).toBe(RIGHTS_PATH)
	})

	it('is served by a language-neutral core page instead of a locale route', () => {
		const pages = path.join(CORE_ROOT, 'src', 'pages')
		expect(existsSync(path.join(pages, 'rights.astro'))).toBe(true)
		expect(existsSync(path.join(pages, '[locale]', 'rights.astro'))).toBe(false)
		expect(existsSync(path.join(pages, '[locale]', 'rights'))).toBe(false)
	})
})

describe('language-neutral status route', () => {
	it('is a single trailing-slash path with no locale prefix', () => {
		expect(STATUS_PATH).toBe('/status/')
		expect(new URL(STATUS_PATH, 'https://site.test').href).toBe('https://site.test/status/')
	})

	it('is served by a language-neutral core page instead of a locale route', () => {
		const pages = path.join(CORE_ROOT, 'src', 'pages')
		expect(existsSync(path.join(pages, 'status.astro'))).toBe(true)
		expect(existsSync(path.join(pages, '[locale]', 'status.astro'))).toBe(false)
		expect(existsSync(path.join(pages, '[locale]', 'status'))).toBe(false)
	})
})

describe('switchLocale on nested routes', () => {
	it('preserves the album/photo suffix and a single trailing slash', () => {
		const enPhoto = routes.photo('sunrises', 'quiet-light', 'en')
		expect(routes.switchLocale(enPhoto, 'ru')).toBe('/ru/portfolio/sunrises/quiet-light/')
		expect(routes.switchLocale(routes.album('sunrises', 'ru'), 'en')).toBe(
			'/en/portfolio/sunrises/',
		)
	})

	it('preserves article and course suffixes', () => {
		expect(routes.switchLocale(routes.article('glass-and-light', 'en'), 'ru')).toBe(
			routes.article('glass-and-light', 'ru'),
		)
		expect(routes.switchLocale(courseHref('paper-lanterns', 'ru', routes), 'en')).toBe(
			courseHref('paper-lanterns', 'en', routes),
		)
	})
})

describe('staticPaths', () => {
	const paths = [{ params: { slug: 'a' } }, { params: { slug: 'b' } }]

	it('crosses every configured locale with the paths, in locale order', () => {
		expect(routesOf(['en', 'ru']).staticPaths(paths)).toEqual([
			{ params: { slug: 'a', locale: 'en' }, props: { locale: 'en' } },
			{ params: { slug: 'b', locale: 'en' }, props: { locale: 'en' } },
			{ params: { slug: 'a', locale: 'ru' }, props: { locale: 'ru' } },
			{ params: { slug: 'b', locale: 'ru' }, props: { locale: 'ru' } },
		])
	})

	it('yields only the configured locale on a one-locale site', () => {
		expect(
			routesOf(['ru'])
				.staticPaths(paths)
				.map((p) => p.params.locale),
		).toEqual(['ru', 'ru'])
		expect(routesOf(['ru']).staticPaths()).toEqual([
			{ params: { locale: 'ru' }, props: { locale: 'ru' } },
		])
	})

	it('yields one page per locale without paths and none for empty paths', () => {
		expect(routesOf(['en', 'ru']).staticPaths()).toHaveLength(2)
		expect(routesOf(['en', 'ru']).staticPaths([])).toEqual([])
	})
})

// `addresses` of site.yaml: the album section renamed, and the pages at the root of a one-locale site
describe('the settings of the addresses', () => {
	const renamed = routesOf(['en', 'ru'], { albumsSegment: 'albums' })
	const root = routesOf(['ru'], { localePrefix: false })

	it('names the album section by the setting under the locale', () => {
		expect(renamed.albumsIndex('en')).toBe('/en/albums/')
		expect(renamed.photo('tides', 'dawn', 'ru')).toBe('/ru/albums/tides/dawn/')
		expect(
			renamed.content({ collection: 'albums', slug: 'tides', linkKind: 'album' }, 'en'),
		).toBe('/en/albums/tides/')
		expect(renamed.switchLocale('/en/albums/tides/', 'ru')).toBe('/ru/albums/tides/')
	})

	// the one pair no build of the demo covers
	it('puts every page at the root without the prefix, under the default album segment too', () => {
		expect(root.path('ru')).toBe('/')
		expect(root.albumsIndex('ru')).toBe('/portfolio/')
		expect(root.photo('tides', 'dawn', 'ru')).toBe('/portfolio/tides/dawn/')
		expect(root.article('known', 'ru')).toBe('/articles/known/')
		expect(root.page('about', 'ru')).toBe('/about/')
		expect(root.contacts('ru')).toBe('/contacts/')
		expect(courseHref('paper-lanterns', 'ru', root)).toBe('/courses/paper-lanterns/')
		expect(ROOT_ROUTES.album('tides', 'ru')).toBe('/albums/tides/')
	})

	it('resolves a template of site.yaml in both modes', () => {
		expect(routes.template('/{lang}/contacts/', 'ru')).toBe('/ru/contacts/')
		expect(root.template('/{lang}/contacts/', 'ru')).toBe('/contacts/')
		expect(root.template('/{lang}/', 'ru')).toBe('/')
	})

	it('reads the locale of a path, none on the neutral pages', () => {
		expect(routes.localeOf('/ru/about/')).toBe('ru')
		expect(routes.localeOf('/ru')).toBe('ru')
		for (const path of ['/', '/my/', '/rights/']) expect(routes.localeOf(path)).toBeUndefined()
		for (const path of ['/', '/about/', '/404/', '/ru/']) expect(root.localeOf(path)).toBe('ru')
		for (const path of ['/rights/', '/status/', '/status'])
			expect(root.localeOf(path)).toBeUndefined()
		expect(root.switchLocale('/about/', 'ru')).toBe('/about/')
	})

	it('keeps the locale in the props of a page whose address has none', () => {
		expect(root.staticPaths([{ params: { slug: 'a' } }])).toEqual([
			{ params: { slug: 'a', locale: undefined }, props: { locale: 'ru' } },
		])
	})

	it('serves the pages of a locale with a parameter that takes no segment, and one not-found page', () => {
		expect(root.pattern('/[locale]')).toBe('/[...locale]')
		expect(root.pattern('/[locale]/portfolio/[album]')).toBe('/[...locale]/portfolio/[album]')
		expect(root.pattern('/[locale]/404')).toBeUndefined()
		for (const path of ['/404', '/rights', '/status']) expect(root.pattern(path)).toBe(path)
		expect(root.notFoundFiles).toEqual(['404.html'])
		for (const path of ['/[locale]', '/[locale]/404', '/404'])
			expect(routes.pattern(path)).toBe(path)
		expect(routes.notFoundFiles).toEqual(['404.html', 'en/404.html', 'ru/404.html'])
	})

	it('has a root per locale only with the prefix', () => {
		expect(routes.localeRoots).toEqual(['/en/', '/ru/'])
		expect(root.localeRoots).toEqual([])
	})

	it('has the addresses of every release before it by default', () => {
		const { addresses, content } = loadSiteConfig(siteRoot)
		expect(addresses).toEqual({ localePrefix: true, albumsSegment: 'portfolio' })
		expect(siteRoutes({ addresses, content }).albumsIndex('en')).toBe('/en/portfolio/')
	})
})
