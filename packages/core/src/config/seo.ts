import { existsSync } from 'node:fs'
import path from 'node:path'

import { seoSchema } from './seo-schema.ts'
import { site } from './site.ts'
import { siteRoot } from './site-root.ts'

export { seoSchema }

export const seo = site.seo
if (seo.socialImage && !existsSync(path.join(siteRoot, 'public', seo.socialImage.slice(1)))) {
	throw new Error(`SEO social image does not exist in public/: ${seo.socialImage}`)
}
