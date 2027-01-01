import { experimental_AstroContainer as AstroContainer } from 'astro/container'
import { expect, it, vi } from 'vitest'

import { site } from '../../config/site.ts'
import { siteRoot } from '../../config/site-root.ts'
import { loadContentSnapshot } from '../../lib/content/files.ts'
import { photoStaticPaths } from '../../lib/portfolio/build-data.ts'
import { buildPhotoPageModel } from '../../lib/portfolio/photo-page.ts'
import AlbumPage from '../../pages/[locale]/portfolio/[album].astro'

// the demo's collections with one photo of a published album made a draft
const { ALBUM, DRAFT } = vi.hoisted(() => ({ ALBUM: 'coastal-light', DRAFT: 'misty-stone-shore' }))
vi.mock('astro:content', async () => {
	const { siteRoot } = await import('../../config/site-root.ts')
	const { loadContentSnapshot } = await import('../../lib/content/files.ts')
	const snapshot = await loadContentSnapshot(siteRoot)
	const photos = snapshot.photos.map((photo) =>
		photo.id === DRAFT ? { ...photo, data: { ...photo.data, status: 'draft' } } : photo,
	)
	return {
		getCollection: async (name: string) =>
			name === 'albums' ? snapshot.albums : name === 'photos' ? photos : [],
	}
})

// what the page tells the footer it already shows
const shown = vi.hoisted(() => [] as string[][])
vi.mock('../../lib/portfolio/footer-promo-build.ts', async (importOriginal) => {
	const actual =
		await importOriginal<typeof import('../../lib/portfolio/footer-promo-build.ts')>()
	return {
		...actual,
		footerPromoContext: (...args: Parameters<typeof actual.footerPromoContext>) => {
			const context = actual.footerPromoContext(...args)
			shown.push([...context.excludePhotoIds])
			return context
		},
	}
})

const album = (await loadContentSnapshot(siteRoot)).albums.find(({ id }) => id === ALBUM)!
const visible = album.data.photoIds.filter((id) => id !== DRAFT)

it('has a draft among the photos of the album', () => {
	expect(visible).toHaveLength(album.data.photoIds.length - 1)
	expect(visible.length).toBeGreaterThan(1)
})

it('shows the album without the draft and gives the footer the other photos', async () => {
	const container = await AstroContainer.create({ astroConfig: { site: 'https://site.test' } })
	const html = await container.renderToString(AlbumPage, {
		params: { locale: 'en', album: ALBUM },
		props: { locale: 'en' },
		request: new Request(`https://site.test/en/portfolio/${ALBUM}/`),
	})
	expect(html).not.toContain(DRAFT)
	for (const id of visible) expect(html).toContain(`/en/portfolio/${ALBUM}/${id}/`)
	expect(shown).toHaveLength(1)
	expect([...shown[0]!].sort()).toEqual([...visible].sort())
})

it('gives no page to the draft, and the pages of the others neither link nor count it', async () => {
	const paths = (await photoStaticPaths()).filter(({ params }) => params.album === ALBUM)
	expect(paths.map(({ params }) => params.photo)).toEqual(visible)
	const model = await buildPhotoPageModel(ALBUM, visible[0]!, 'en', '/', (id) => id, site)
	expect(model.related.map(({ href }) => href)).toEqual(visible.slice(1))
	expect(model.albumPhotoIds).toEqual(visible)
	await expect(buildPhotoPageModel(ALBUM, DRAFT, 'en', '/', (id) => id, site)).rejects.toThrow(
		`photo "${DRAFT}" is not a member of published album "${ALBUM}"`,
	)
})
