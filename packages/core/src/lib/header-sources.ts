import type { ImageLocation } from '../config/image-location.ts'
import type { SiteConfig } from '../config/site-schema.ts'
import { TURNSTILE_SRC } from './contact/turnstile-script.ts'
import { externalImageOrigin } from './images/public-config.ts'
import type { HeaderSources } from './security-headers.ts'

// the only reading of the CSP sources from the site's config, shared by the build and `dist check`
export function headerSources(
	site: Pick<SiteConfig, 'analytics'>,
	images: ImageLocation,
): HeaderSources {
	const imagesOrigin = externalImageOrigin(images)
	return {
		...(imagesOrigin === undefined ? {} : { imagesOrigin }),
		turnstileOrigin: new URL(TURNSTILE_SRC).origin,
		cloudflareAnalytics: site.analytics?.cloudflare === true,
	}
}
