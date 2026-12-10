import { describe, expect, it, vi } from 'vitest'

import { loadSiteConfig } from '../../../config/loader.ts'
import { siteRoot } from '../../../config/site-root.ts'
import { moreDocumentsSizes } from '../../portfolio/sizes.ts'
import { resolveMoreDocuments } from './resolve.ts'

// `astro:content` is empty in the vitest container, so the collections are the demo's own entries
vi.mock('astro:content', async () => {
	const { siteRoot } = await import('../../../config/site-root.ts')
	const { loadContentSnapshot } = await import('../files.ts')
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

// a card is only its `sizes` here: the block's layout and width choose it, the card renders it
vi.mock('../../cards/build-data.ts', () => ({
	resolveMoreDocumentCard: async (
		_document: unknown,
		_locale: unknown,
		options: { sizes: string },
	) => options.sizes,
}))

const site = loadSiteConfig(siteRoot)

describe('resolveMoreDocuments', () => {
	it("sizes a wide grid from the site's layout.standard", async () => {
		const layout = { ...site.layout, standard: 1600, gallery: 1600 }
		const article = {
			...site.moreDocs.article,
			layout: 'grid' as const,
			width: 'wide' as const,
		}
		const more = await resolveMoreDocuments({
			kind: 'article',
			translationKey: 'none',
			slug: 'none',
			locale: site.content.locales[0]!,
			frontmatter: undefined,
			t: (key) => key,
			siteConfig: { ...site, layout, moreDocs: { ...site.moreDocs, article } },
		})
		const expected = moreDocumentsSizes('grid', 'wide', article.columns, layout)
		expect(expected).not.toBe(moreDocumentsSizes('grid', 'wide', article.columns))
		expect(more?.cards.length).toBeGreaterThan(0)
		for (const sizes of more!.cards) expect(sizes).toBe(expected)
	})
})
