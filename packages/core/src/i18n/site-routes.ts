import type { Locale } from '../config/locale-schema.ts'
import { site } from '../config/site.ts'
import { siteRoutes } from '../lib/content/routes.ts'

// the addresses of this site for its pages and components, which import the config singleton; lib and
// the CLI take `siteRoutes(config)` as an argument. The config is read on each call: tests swap it per
// case

export const currentRoutes = () => siteRoutes(site)

export const albumHref = (albumId: string, locale: Locale): string =>
	currentRoutes().album(albumId, locale)

export const photoHref = (albumId: string, photoId: string, locale: Locale): string =>
	currentRoutes().photo(albumId, photoId, locale)

export const pageHref = (slug: string, locale: Locale): string => currentRoutes().page(slug, locale)

export const articleHref = (slug: string, locale: Locale): string =>
	currentRoutes().article(slug, locale)

// the getStaticPaths of a page under `[locale]`
export const localizedStaticPaths = <P extends Record<string, string> = Record<never, string>>(
	paths?: readonly { params: P }[],
) => currentRoutes().staticPaths(paths)
