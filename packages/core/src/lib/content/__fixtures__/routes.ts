import { type Addresses, DEFAULT_ADDRESSES } from '../../../config/addresses.ts'
import type { Locale } from '../../../config/locale-schema.ts'
import { type SiteRoutes, siteRoutes } from '../routes.ts'

// the addresses of a site with these locales, the default ones unless `addresses` says otherwise
export const routesOf = (
	locales: readonly [Locale, ...Locale[]] = ['en', 'ru'],
	addresses: Partial<Addresses> = {},
): SiteRoutes =>
	siteRoutes({ addresses: { ...DEFAULT_ADDRESSES, ...addresses }, content: { locales } })

// the pages of a one-locale site at the root, its album section renamed
export const ROOT_ROUTES = routesOf(['ru'], { localePrefix: false, albumsSegment: 'albums' })
