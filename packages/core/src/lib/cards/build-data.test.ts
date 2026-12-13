import { describe, expect, it, vi } from 'vitest'

import { loadSiteConfig } from '../../config/loader.ts'
import { siteRoot } from '../../config/site-root.ts'
import { loadPublishedArticles } from '../content/build-data.ts'
import type { DocumentEntry, PublishedDocument } from '../content/documents.ts'
import { loadImageCatalog } from '../images/catalog.ts'
import { cardCropScale } from '../portfolio/sizes.ts'
import { resolveSurfaceMedia } from '../portfolio/surface.ts'
import { resolveMoreDocumentCard } from './build-data.ts'

// `astro:content` is empty in the vitest container, so the collections are the demo's own entries
vi.mock('astro:content', async () => {
	const { siteRoot } = await import('../../config/site-root.ts')
	const { loadContentSnapshot } = await import('../content/files.ts')
	const snapshot = await loadContentSnapshot(siteRoot)
	const collections: Record<string, readonly unknown[]> = {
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
	}
})

const site = loadSiteConfig(siteRoot)

describe('resolveMoreDocumentCard', () => {
	it('widens the sizes of a cover wider than its fixed frame by cardCropScale', async () => {
		const { manifest } = loadImageCatalog(siteRoot)
		const articles = (await loadPublishedArticles(
			site,
		)) as readonly PublishedDocument<DocumentEntry>[]
		const reference = site.content.referenceLocale
		const coverAspect = (document: PublishedDocument<DocumentEntry>) => {
			const coverId = document.byLocale[reference]?.data.coverId
			if (!coverId || !manifest.photos[coverId]) return undefined
			const media = resolveSurfaceMedia(manifest, coverId, 'documentCard')
			// the widest file the browser may pick: derivatives round their height
			return Math.max(...media.derivatives.map((item) => item.width / item.height))
		}
		const article = articles.find((document) => (coverAspect(document) ?? 0) > 1)
		if (!article) throw new Error('the demo has no article with a landscape cover')
		const scale = cardCropScale('portrait', coverAspect(article)!)
		expect(scale).toBeGreaterThan(1)

		const card = await resolveMoreDocumentCard(article, reference, {
			href: (slug) => `/${slug}/`,
			surface: 'documentCard',
			collection: 'articles',
			sizes: (cropScale) => `crop ${cropScale}`,
			includeExcerpt: false,
			includeMedia: true,
			ratio: 'portrait',
			siteConfig: site,
		})
		expect(card.media?.sizes).toBe(`crop ${scale}`)
	})
})
