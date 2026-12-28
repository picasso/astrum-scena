import type { Locale } from '../../config/locale-schema.ts'
import type { SiteRoutes } from '../../lib/content/routes.ts'
import { COURSES_SEGMENT } from './manifest.ts'

export function coursesIndexHref(locale: Locale, routes: SiteRoutes): string {
	return routes.path(locale, COURSES_SEGMENT)
}

export function courseHref(slug: string, locale: Locale, routes: SiteRoutes): string {
	return routes.path(locale, COURSES_SEGMENT, slug)
}
