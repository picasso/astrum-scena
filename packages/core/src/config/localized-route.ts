import { z } from 'astro/zod'

// a route of the site in site.yaml; `siteRoutes().template` (lib/content/routes.ts) resolves it in a
// locale, with the locale prefix or without it
export const localizedRouteTemplateSchema = z.string().regex(/^\/\{lang\}\//)

export function isLocalizedRouteTemplate(value: string): boolean {
	return localizedRouteTemplateSchema.safeParse(value).success
}
