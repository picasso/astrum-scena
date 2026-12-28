import type { Addresses } from '../../config/addresses.ts'
import { RIGHTS_PATH } from '../../config/rights.ts'
import type { Locale } from './schemas.ts'

// the one builder of the site's addresses, and the one reader of a locale out of a path: the pages,
// the modules, the CLI and the `/{lang}/…` templates of site.yaml all go through `siteRoutes`. It is
// pure, so it runs in plain Node too; pages take it bound to their config from i18n/site-routes.ts.
// `check:addresses` fails on an address built anywhere else

export { RIGHTS_PATH }

export const ARTICLES_SEGMENT = 'articles'
export const CONTACTS_SEGMENT = 'contacts'

// public by direct URL but not navigational: no UI links, excluded from the sitemap and marked
// `noindex,follow`; language-neutral like `/rights/`
export const STATUS_PATH = '/status/'

export const NEUTRAL_PATHS: ReadonlySet<string> = new Set([RIGHTS_PATH, STATUS_PATH])

// the core's not-found page: `/404.html` on the default locale and, with the locale prefix,
// `/{locale}/404.html` for each locale, which Cloudflare Pages serves with status 404 for an unknown
// path under them
export const NOT_FOUND_SEGMENT = '404'

// where a template of site.yaml (config/localized-route.ts) takes the locale
const TEMPLATE_ROOT = '/{lang}/'

// `src/pages/[locale]/**` and the pages of modules and drafts
const LOCALE_PARAM = '[locale]'
// a rest parameter takes no segment when its value is undefined. A route without the parameter would
// be static, and Astro calls no getStaticPaths for one, so the page would lose `Astro.props.locale`
const OPTIONAL_LOCALE_PARAM = '[...locale]'

export type AddressConfig = {
	addresses: Addresses
	content: { locales: readonly [Locale, ...Locale[]] }
}

export type LocalizedStaticPath<P extends Record<string, string> = Record<never, string>> = {
	params: P & { locale: Locale | undefined }
	props: { locale: Locale }
}

export type ContentRouteTarget = {
	collection: 'albums' | 'articles' | 'pages'
	slug: string
	linkKind: 'album' | 'page'
}

export type SiteRoutes = {
	readonly localePrefix: boolean
	readonly albumsSegment: string
	// the address below the locale's root, with one trailing slash; without segments, the home page
	path: (locale: Locale, ...segments: string[]) => string
	albumsIndex: (locale: Locale) => string
	album: (albumId: string, locale: Locale) => string
	// the photo route nests under the album because the backlink and related photos depend on the URL's
	// album even when the photo is in several published albums; the alternate locale keeps the same pair
	photo: (albumId: string, photoId: string, locale: Locale) => string
	articlesIndex: (locale: Locale) => string
	article: (slug: string, locale: Locale) => string
	page: (slug: string, locale: Locale) => string
	contacts: (locale: Locale) => string
	content: (target: ContentRouteTarget, locale: Locale) => string
	// a `/{lang}/…` template of site.yaml in a locale
	template: (template: string, locale: Locale) => string
	// the locale of a page's path; undefined for a path of no locale, such as `/rights/`
	localeOf: (pathname: string) => Locale | undefined
	// the same page in another locale, its trailing slash as is; a path of no locale is unchanged,
	// otherwise the link would lead to a missing route
	switchLocale: (pathname: string, target: Locale) => string
	// the root of each locale the addresses start with; none without the prefix
	localeRoots: readonly string[]
	// the not-found pages in the build, where Cloudflare Pages looks for them
	notFoundFiles: readonly string[]
	// crosses the locales with a route's paths. Without `paths` the route is a single page per locale;
	// an empty `paths` yields no pages at all
	staticPaths: <P extends Record<string, string> = Record<never, string>>(
		paths?: readonly { params: P }[],
	) => LocalizedStaticPath<P>[]
	// the pattern Astro serves a page of `pages/[locale]/**` at; undefined for a page the site has not
	pattern: (pattern: string) => string | undefined
}

const withTrailingSlash = (pathname: string): string =>
	pathname.endsWith('/') ? pathname : `${pathname}/`

export function siteRoutes({
	addresses: { localePrefix, albumsSegment },
	content: { locales },
}: AddressConfig): SiteRoutes {
	const path = (locale: Locale, ...segments: string[]): string =>
		`/${[...(localePrefix ? [locale] : []), ...segments].map((segment) => `${segment}/`).join('')}`
	// a leading `/<locale>` segment of one of the site's locales: a two-letter segment such as `/my/` is
	// not a locale of every site
	const prefix = new RegExp(`^/(${locales.join('|')})(?=/|$)`)
	const localeOf = (pathname: string): Locale | undefined => {
		if (localePrefix) return prefix.exec(pathname)?.[1]
		return NEUTRAL_PATHS.has(withTrailingSlash(pathname)) ? undefined : locales[0]
	}
	const album = (albumId: string, locale: Locale) => path(locale, albumsSegment, albumId)
	const article = (slug: string, locale: Locale) => path(locale, ARTICLES_SEGMENT, slug)
	const page = (slug: string, locale: Locale) => path(locale, slug)
	const localeRoots = localePrefix ? locales.map((locale) => path(locale)) : []
	return {
		localePrefix,
		albumsSegment,
		path,
		albumsIndex: (locale) => path(locale, albumsSegment),
		album,
		photo: (albumId, photoId, locale) => path(locale, albumsSegment, albumId, photoId),
		articlesIndex: (locale) => path(locale, ARTICLES_SEGMENT),
		article,
		page,
		contacts: (locale) => path(locale, CONTACTS_SEGMENT),
		content: (target, locale) => {
			if (target.linkKind === 'album') return album(target.slug, locale)
			if (target.collection === 'articles') return article(target.slug, locale)
			return page(target.slug, locale)
		},
		template: (template, locale) => template.replace(TEMPLATE_ROOT, path(locale)),
		localeOf,
		switchLocale: (pathname, target) =>
			localePrefix && localeOf(pathname) !== undefined
				? path(target) + pathname.replace(prefix, '').slice(1)
				: pathname,
		localeRoots,
		notFoundFiles: ['/', ...localeRoots].map(
			(root) => `${root.slice(1)}${NOT_FOUND_SEGMENT}.html`,
		),
		staticPaths: <P extends Record<string, string> = Record<never, string>>(
			paths: readonly { params: P }[] = [{ params: {} as P }],
		) =>
			locales.flatMap((locale) =>
				paths.map(({ params }) => ({
					params: { ...params, locale: localePrefix ? locale : undefined },
					props: { locale },
				})),
			),
		pattern: (pattern) => {
			const [, first, ...rest] = pattern.split('/')
			if (localePrefix || first !== LOCALE_PARAM) return pattern
			// the root `/404` page is the only one
			if (rest[0] === NOT_FOUND_SEGMENT) return undefined
			return ['', OPTIONAL_LOCALE_PARAM, ...rest].join('/')
		},
	}
}
