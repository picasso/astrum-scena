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
		options: { sizes: (cropScale: number) => string },
	) => options.sizes(1),
}))

const site = loadSiteConfig(siteRoot)

describe('resolveMoreDocuments', () => {
	const resolve = (siteConfig: typeof site) =>
		resolveMoreDocuments({
			kind: 'article',
			translationKey: 'none',
			slug: 'none',
			locale: site.content.locales[0]!,
			frontmatter: undefined,
			t: (key) => key,
			siteConfig,
		})

	it("sizes a grid from the site's layout.standard, its gap and the number of cards", async () => {
		const layout = { ...site.layout, standard: 1600, gallery: 1600 }
		const article = {
			...site.moreDocs.article,
			layout: 'grid' as const,
			width: 'wide' as const,
		}
		const more = await resolve({ ...site, layout, moreDocs: { ...site.moreDocs, article } })
		expect(more?.cards.length).toBeGreaterThan(0)
		const options = {
			layout: article.layout,
			width: article.width,
			columns: article.columns,
			gap: article.gap,
			count: more!.cards.length,
			minColumnWidth: site.portfolio.masonry.minColumnWidth,
		}
		const expected = moreDocumentsSizes({ ...options, containers: layout })
		expect(expected).not.toBe(moreDocumentsSizes(options))
		for (const sizes of more!.cards) expect(sizes).toBe(expected)
	})

	it('counts the cards of a grid limited to one, not its columns', async () => {
		const article = {
			...site.moreDocs.article,
			layout: 'grid' as const,
			width: 'medium' as const,
			ratio: 'landscape' as const,
			columns: 3,
			limit: 1,
		}
		const more = await resolve({ ...site, moreDocs: { ...site.moreDocs, article } })
		expect(more?.cards).toHaveLength(1)
		const options = {
			layout: article.layout,
			width: article.width,
			columns: article.columns,
			gap: article.gap,
			minColumnWidth: site.portfolio.masonry.minColumnWidth,
			containers: site.layout,
		}
		const expected = moreDocumentsSizes({ ...options, count: 1 })
		expect(expected).not.toBe(moreDocumentsSizes({ ...options, count: article.columns }))
		expect(more!.cards[0]).toBe(expected)
	})

	it("passes the block's own gap", async () => {
		const article = {
			...site.moreDocs.article,
			layout: 'grid' as const,
			width: 'medium' as const,
			ratio: 'landscape' as const,
			gap: 64,
		}
		const more = await resolve({ ...site, moreDocs: { ...site.moreDocs, article } })
		expect(more!.cards.length).toBeGreaterThan(1)
		const options = {
			layout: article.layout,
			width: article.width,
			columns: article.columns,
			count: more!.cards.length,
			minColumnWidth: site.portfolio.masonry.minColumnWidth,
			containers: site.layout,
		}
		const expected = moreDocumentsSizes({ ...options, gap: 64 })
		expect(expected).not.toBe(moreDocumentsSizes({ ...options, gap: 16 }))
		for (const sizes of more!.cards) expect(sizes).toBe(expected)
	})

	it("sizes a masonry from the minimum column width of the site's portfolio.masonry", async () => {
		const article = {
			...site.moreDocs.article,
			layout: 'masonry' as const,
			ratio: 'original' as const,
		}
		const portfolio = {
			...site.portfolio,
			masonry: { ...site.portfolio.masonry, minColumnWidth: 200 },
		}
		const more = await resolve({ ...site, portfolio, moreDocs: { ...site.moreDocs, article } })
		const options = {
			layout: article.layout,
			width: article.width,
			columns: article.columns,
			gap: article.gap,
			count: more!.cards.length,
			containers: site.layout,
		}
		const expected = moreDocumentsSizes({ ...options, minColumnWidth: 200 })
		expect(expected).not.toBe(
			moreDocumentsSizes({
				...options,
				minColumnWidth: site.portfolio.masonry.minColumnWidth,
			}),
		)
		for (const sizes of more!.cards) expect(sizes).toBe(expected)
	})
})
