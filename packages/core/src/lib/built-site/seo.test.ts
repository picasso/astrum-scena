import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
	cleanSite,
	type DistFiles,
	ORIGIN,
	page,
	SEO_INPUT,
	urlset,
	withDist,
} from './__fixtures__/dist.ts'
import { type SeoInput, seoViolations } from './seo.ts'

const violations = (files: DistFiles, input: Partial<SeoInput> = {}): string[] =>
	withDist(
		files,
		(dist) =>
			seoViolations(dist, { ...SEO_INPUT, publicDir: path.join(dist, 'public'), ...input })
				.violations,
	)

const PUBLIC_ROUTES = ['/en/', '/ru/', '/en/articles/tide/', '/ru/articles/tide/', '/rights/']

describe('seoViolations', () => {
	it('passes a clean build and counts its routes', () => {
		withDist(cleanSite(), (dist) =>
			expect(seoViolations(dist, { ...SEO_INPUT, publicDir: dist })).toEqual({
				indexed: 5,
				emitted: 8,
				violations: [],
			}),
		)
	})

	it('names a published route the sitemap lost', () => {
		const lost = PUBLIC_ROUTES.filter((route) => route !== '/ru/articles/tide/')
		expect(violations(cleanSite({ 'sitemap-0.xml': urlset(lost) }))).toEqual([
			'the built /ru/articles/tide/ is not in the sitemap',
			'the sitemap lacks the published /ru/articles/tide/',
		])
	})

	it('names an unlisted route and /status/ in the sitemap, and a listed route not built', () => {
		const listed = [...PUBLIC_ROUTES, '/en/articles/secret/', '/status/', '/en/gone/']
		const found = violations(
			cleanSite({
				'sitemap-0.xml': urlset(listed),
				'en/articles/secret/index.html': page('/en/articles/secret/', { robots: '' }),
			}),
		)
		expect(found).toContain('the sitemap lists the unlisted /en/articles/secret/')
		expect(found).toContain('the sitemap lists /status/')
		expect(found).toContain('the sitemap lists /en/gone/, which is not built')
		expect(found).toContain(
			'/en/articles/secret/: an unlisted route must be noindex,follow and absent from the sitemap',
		)
	})

	it('names an unlisted page that was not built', () => {
		expect(violations(cleanSite({ 'ru/articles/secret/index.html': undefined }))).toEqual([
			'dist lacks the unlisted page /ru/articles/secret/',
			'/en/articles/secret/: the alternate /ru/articles/secret/ is not built',
		])
	})

	it('names a sitemap on another origin, a duplicate and a route without its trailing slash', () => {
		expect(
			violations(
				cleanSite({
					'sitemap-index.xml': `<sitemapindex><sitemap><loc>https://other.example/sitemap-0.xml</loc></sitemap><sitemap><loc>${ORIGIN}/sitemap-1.xml</loc></sitemap></sitemapindex>`,
					'sitemap-1.xml': urlset([...PUBLIC_ROUTES, '/en/']).replace(
						`${ORIGIN}/rights/`,
						`${ORIGIN}/rights`,
					),
				}),
			),
		).toEqual([
			'sitemap-index.xml names https://other.example/sitemap-0.xml, not a sitemap on https://site.example',
			`the sitemap lists ${ORIGIN}/rights, without a trailing slash`,
			'the sitemap lists /en/ twice',
			'the built /rights/ is not in the sitemap',
			'the sitemap lacks the published /rights/',
		])
	})

	it('names a sitemap of the index that is not a URL and reads the others', () => {
		expect(
			violations(
				cleanSite({
					'sitemap-index.xml': `<sitemapindex><sitemap><loc>/sitemap-1.xml</loc></sitemap><sitemap><loc>${ORIGIN}/sitemap-0.xml</loc></sitemap></sitemapindex>`,
				}),
			),
		).toEqual(['sitemap-index.xml names /sitemap-1.xml, not a URL'])
	})

	it('names a missing sitemap index', () => {
		expect(violations(cleanSite({ 'sitemap-index.xml': undefined }))).toContain(
			'dist lacks sitemap-index.xml',
		)
	})

	it('names a source map, an analytics host and a page outside a route', () => {
		expect(
			violations(
				cleanSite({
					'_astro/app.js.map': '{}',
					'_astro/app.js': 'import("/beacon.min.js")',
					'en/about.html': page('/en/about/'),
				}),
			),
		).toEqual([
			'_astro/app.js names an analytics, preview or local host',
			'dist has the source map _astro/app.js.map',
			"dist has the page en/about.html, not a route's index.html",
		])
	})

	it('takes a root page only as a redirect to the default locale', () => {
		const stub = (target: string) => `<meta http-equiv="refresh" content="0; url=${target}">`
		expect(violations(cleanSite({ 'index.html': stub('/en/') }))).toEqual([])
		expect(violations(cleanSite({ 'index.html': stub('/ru/') }))).toEqual([
			'index.html is not a redirect to /en/',
		])
	})

	it('names a not-found page missing from where Pages looks for it', () => {
		expect(violations(cleanSite({ 'ru/404.html': undefined }))).toEqual([
			'dist lacks the not-found page /ru/404.html',
		])
	})

	it('names the metadata a page lacks or gets wrong', () => {
		const broken = page('/en/articles/tide/', { alternates: false, robots: 'noindex' })
			.replace(/<title>[^<]*<\/title>/, '')
			.replace(`${ORIGIN}/en/articles/tide/"`, `${ORIGIN}/en/"`)
			.replace('lang="en"', 'lang="ru"')
		expect(violations(cleanSite({ 'en/articles/tide/index.html': broken }))).toEqual(
			[
				'expected one nonempty title',
				'expected one self-canonical',
				'html lang is ru',
				'no en alternate',
				'no ru alternate',
				'no x-default alternate',
				'a public route has noindex',
			].map((issue) => `/en/articles/tide/: ${issue}`),
		)
	})

	it('names alternates on a neutral route and a wrong or missing alternate target', () => {
		const neutral = page('/rights/').replace(
			'</head>',
			`<link rel="alternate" hreflang="en" href="${ORIGIN}/en/rights/"></head>`,
		)
		const wrong = page('/ru/').replace(
			`hreflang="x-default" href="${ORIGIN}/en/"`,
			`hreflang="x-default" href="${ORIGIN}/en/missing/"`,
		)
		expect(
			violations(cleanSite({ 'rights/index.html': neutral, 'ru/index.html': wrong })),
		).toEqual([
			'/rights/: a neutral route has hreflang alternates',
			'/rights/: the alternate /en/rights/ is not built',
			'/ru/: the x-default alternate is not https://site.example/en/',
			'/ru/: the alternate /en/missing/ is not built',
		])
	})

	it('names a route outside every active locale', () => {
		const found = violations(
			cleanSite({
				'de/index.html': page('/de/'),
				'sitemap-0.xml': urlset([...PUBLIC_ROUTES, '/de/']),
			}),
		)
		expect(found).toContain('/de/: the route is outside every active locale')
	})

	it('names an internal link to a page not built and an asset not in dist', () => {
		const body =
			'<a href="/en/articles/gone/#top">x</a><img src="/media/a.webp"><a href="https://else.example/x/">y</a>'
		expect(violations(cleanSite({ 'en/index.html': page('/en/', { body }) }))).toEqual([
			'/en/: links to /en/articles/gone/, which is not built',
			'/en/: loads /media/a.webp, which is not in dist',
		])
	})

	it('names a root rule that is not first or not alone, and a redirect off a listed or unbuilt route', () => {
		expect(violations(cleanSite({ _redirects: '/old/ /en/ 301\n' }))).toEqual([
			'_redirects needs "/ /en/ 301" as its first and only rule for /, has: none',
		])
		expect(
			violations(
				cleanSite({ _redirects: '/ /en/ 301\n/ /ru/ 302\n/en/ /ru/ 301\n/x/ /y/ 301\n' }),
			),
		).toEqual([
			'_redirects needs "/ /en/ 301" as its first and only rule for /, has: "/ /en/ 301", "/ /ru/ 302"',
			'_redirects sends away /en/, which the sitemap lists',
			'_redirects sends /x/ to /y/, which is not built',
		])
	})

	it('names robots.txt that differs from the core one, and a missing one', () => {
		expect(
			violations(
				cleanSite({ 'robots.txt': 'Sitemap: https://other.example/sitemap-index.xml\n' }),
			),
		).toEqual(['robots.txt differs from the one the core writes for the origin'])
		expect(violations(cleanSite({ 'robots.txt': undefined }))).toEqual([
			'dist lacks robots.txt',
		])
	})

	it('takes a rights statement on any origin only as a /rights/ page', () => {
		expect(violations(cleanSite(), { webStatement: 'https://old.example/rights/' })).toEqual([])
		expect(violations(cleanSite(), { webStatement: `${ORIGIN}/legal/` })).toEqual([
			`images.rights.webStatement is ${ORIGIN}/legal/, not a /rights/ page like ${ORIGIN}/rights/`,
		])
	})

	it('names a social image missing from public/ or dist', () => {
		expect(
			violations(cleanSite({ 'og.jpg': 'x', 'public/og.jpg': 'x' }), {
				socialImage: '/og.jpg',
			}),
		).toEqual([])
		expect(violations(cleanSite({ 'og.jpg': 'x' }), { socialImage: '/og.jpg' })).toEqual([
			'the social image /og.jpg is not in public/',
		])
		expect(violations(cleanSite({ 'public/og.jpg': 'x' }), { socialImage: '/og.jpg' })).toEqual(
			['the social image /og.jpg is not in dist'],
		)
	})
})
