import { getContainerRenderer } from '@astrojs/react/container-renderer'
import { experimental_AstroContainer as AstroContainer } from 'astro/container'
import { loadRenderers } from 'astro:container'
import { describe, expect, it, vi } from 'vitest'

import { site } from '../config/site.ts'
import { siteRoot } from '../config/site-root.ts'
import { contactsAsideCropScale } from '../lib/contact/aside.ts'
import { loadImageCatalog } from '../lib/images/catalog.ts'
import { contactsAsideSizes } from '../lib/portfolio/sizes.ts'
import { resolveSurfaceMedia } from '../lib/portfolio/surface.ts'
import Contacts from '../pages/[locale]/contacts.astro'

// the demo's config with a document width other than the core default, so the aside image's `sizes`
// shows whether the page passes the site's `layout.medium` on
const MEDIUM = 1200
vi.mock('../config/site.ts', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../config/site.ts')>()
	return { ...actual, site: { ...actual.site, layout: { ...actual.site.layout, medium: 1200 } } }
})

// `astro:content` is empty in the vitest container, so the collections are the demo's own entries
vi.mock('astro:content', async () => {
	const { siteRoot } = await import('../config/site-root.ts')
	const { loadContentSnapshot } = await import('../lib/content/files.ts')
	const snapshot = await loadContentSnapshot(siteRoot)
	const collections: Record<string, readonly { id: string }[]> = {
		articles: snapshot.articles,
		pages: snapshot.pages,
		photos: snapshot.photos,
		albums: snapshot.albums,
	}
	return {
		getCollection: async (name: string, filter?: (entry: unknown) => boolean) => {
			const entries = collections[name] ?? []
			return filter ? entries.filter(filter) : entries
		},
		getEntry: async (name: string, id: string) =>
			collections[name]?.find((entry) => entry.id === id),
	}
})

describe('contacts page', () => {
	it("sizes the aside image from the site's layout.medium", async () => {
		const { aside } = site.contacts
		expect(aside.image).not.toBe('off')
		const media = resolveSurfaceMedia(
			loadImageCatalog(siteRoot).manifest,
			aside.image,
			'contactsAside',
		)
		const scale = contactsAsideCropScale(aside.ratio, media)
		const expected = contactsAsideSizes(aside.width, scale, MEDIUM)
		expect(expected).not.toBe(contactsAsideSizes(aside.width, scale))
		const container = await AstroContainer.create({
			astroConfig: { site: site.origin },
			renderers: await loadRenderers([getContainerRenderer()]),
		})
		const html = await container.renderToString(Contacts, {
			props: { locale: site.content.locales[0] },
			request: new Request(`${site.origin}/${site.content.locales[0]}/contacts/`),
		})
		expect(html).toContain(`sizes="${expected}"`)
	})
})
