import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { routesOf } from '../../content/__fixtures__/routes.ts'
import type { SeoInput } from '../seo.ts'

// a synthetic built site for the checks of `dist check`: a file map written into a temp directory,
// and the pages and site files a clean build of a two-locale site has

export type DistFiles = Record<string, string | undefined>

// the files, without those whose value is undefined, in a temp directory removed after `check`
export function withDist<T>(files: DistFiles, check: (dist: string) => T): T {
	const dist = mkdtempSync(path.join(tmpdir(), 'astrum-scena-dist-'))
	try {
		for (const [file, text] of Object.entries(files)) {
			if (text === undefined) continue
			mkdirSync(path.dirname(path.join(dist, file)), { recursive: true })
			writeFileSync(path.join(dist, file), text)
		}
		return check(dist)
	} finally {
		rmSync(dist, { recursive: true, force: true })
	}
}

export const ORIGIN = 'https://site.example'
const LOCALES = ['en', 'ru'] as const
const NEUTRAL = ['/rights/', '/status/']
const UNLISTED = ['/en/articles/secret/', '/ru/articles/secret/']
const PUBLISHED = ['/en/', '/ru/', '/en/articles/tide/', '/ru/articles/tide/', ...NEUTRAL]

export const SEO_INPUT: Omit<SeoInput, 'publicDir'> = {
	origin: ORIGIN,
	locales: LOCALES,
	routes: routesOf(LOCALES),
	published: new Set(PUBLISHED),
	unlisted: new Set(UNLISTED),
	webStatement: `${ORIGIN}/rights/`,
}

export type PageOptions = { head?: string; body?: string; robots?: string; alternates?: boolean }

// a page with the metadata the core writes for its route: one title and description, a
// self-canonical, the lang of its locale, an alternate per locale plus x-default off the neutral
// routes, and noindex on /status/ and the unlisted routes
export function page(route: string, options: PageOptions = {}): string {
	const locale = LOCALES.find((candidate) => route.startsWith(`/${candidate}/`))
	const suffix = locale ? route.slice(locale.length + 1) : ''
	const alternates =
		locale && options.alternates !== false
			? [...LOCALES, 'x-default']
					.map(
						(hreflang) =>
							`<link rel="alternate" hreflang="${hreflang}" href="${ORIGIN}/${hreflang === 'x-default' ? LOCALES[0] : hreflang}${suffix}">`,
					)
					.join('')
			: ''
	const robots =
		options.robots ??
		(route === '/status/' || UNLISTED.includes(route) ? 'noindex,follow' : undefined)
	return [
		`<!DOCTYPE html><html lang="${locale ?? LOCALES[0]}"><head>`,
		`<title>Title of ${route}</title>`,
		`<meta name="description" content="About ${route}">`,
		`<link rel="canonical" href="${ORIGIN}${route}">`,
		alternates,
		robots === undefined ? '' : `<meta name="robots" content="${robots}">`,
		options.head ?? '',
		`</head><body><a href="/${locale ?? LOCALES[0]}/">home</a>${options.body ?? ''}</body></html>`,
	].join('')
}

export const urlset = (routes: readonly string[]): string =>
	`<urlset>${routes.map((route) => `<url><loc>${ORIGIN}${route}</loc></url>`).join('')}</urlset>`

const indexFile = (route: string): string => `${route.slice(1)}index.html`

// the files of a clean build: every page, the sitemap of the public routes, robots.txt, the root
// redirect and the not-found pages
export const cleanSite = (overrides: DistFiles = {}): DistFiles => ({
	...Object.fromEntries(
		[...PUBLISHED, ...UNLISTED].map((route) => [indexFile(route), page(route)]),
	),
	'sitemap-index.xml': `<sitemapindex><sitemap><loc>${ORIGIN}/sitemap-0.xml</loc></sitemap></sitemapindex>`,
	'sitemap-0.xml': urlset(PUBLISHED.filter((route) => route !== '/status/')),
	'robots.txt': `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap-index.xml\n`,
	_redirects: '# legacy rules\n/ /en/ 301\n/old/ /en/articles/tide/ 301\n',
	'404.html': '<html></html>',
	'en/404.html': '<html></html>',
	'ru/404.html': '<html></html>',
	...overrides,
})
