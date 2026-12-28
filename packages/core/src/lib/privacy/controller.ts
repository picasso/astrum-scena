import type { Locale } from '../../config/locale-schema.ts'
import { localizedLabel } from '../../config/localized-label.ts'
import type { SiteConfig } from '../../config/site-schema.ts'
import type { SiteRoutes } from '../content/routes.ts'

export function privacyControllerModel(
	controller: SiteConfig['privacy']['controller'],
	locale: Locale,
	routes: Pick<SiteRoutes, 'template'>,
): { name: string; contactHref: string } {
	return {
		name: localizedLabel(controller.name, locale),
		contactHref: routes.template(controller.contact.href, locale),
	}
}
