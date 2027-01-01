import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { experimental_AstroContainer as AstroContainer } from 'astro/container'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { buildSiteConfig } from '../../config/__fixtures__/site-config.ts'
import { localeEntry } from '../../config/locale-schema.ts'
import type { SiteConfig } from '../../config/site-schema.ts'
import type { AlbumData, PhotoData } from '../../lib/content/schemas.ts'
import type { ImageCatalog } from '../../lib/images/catalog.ts'
import { parseManifest } from '../../lib/images/manifest.ts'
import { buildPictureModel } from '../../lib/images/media.ts'
import {
	descriptionParagraphs,
	mosaicLayout,
	TEXT_MIN_WIDTH_PX,
	textOnlyWidth,
} from '../../lib/portfolio/album-intro.ts'
import { resolveAlbumLayout } from '../../lib/portfolio/album-layout.ts'
import { resolvePortfolioLayout } from '../../lib/portfolio/portfolio-layout.ts'
import type { AlbumEntry, PhotoEntry } from '../../lib/portfolio/publication.ts'
import { resolveAlbumPhotos } from '../../lib/portfolio/publication.ts'
import {
	albumGridSizes,
	cardGridColumns,
	galleryAsideColumnSizes,
	galleryAsideMaxWidth,
	masonryColumns,
} from '../../lib/portfolio/sizes.ts'
import { resolveSurfaceMedia } from '../../lib/portfolio/surface.ts'
import AlbumCards from './album-cards.astro'
import AlbumGrid from './album-grid.astro'
import AlbumIntro from './album-intro.astro'
import PhotoItem from './photo-item.astro'
import ResponsivePicture from './responsive-picture.astro'

// the components read the site singleton; they render under a test-built config whose grid and album
// defaults differ from the usual ones, so a test cannot pass on a hardcoded or real site.yaml value.
// The config is rebuilt before every case, so a case may switch `portfolio.layout`
const config = vi.hoisted(() => ({ site: undefined as unknown as SiteConfig }))
vi.mock('../../config/site.ts', async () => ({
	...(await import('../../config/site-schema.ts')),
	get site() {
		return config.site
	},
}))
beforeEach(() => {
	const base = buildSiteConfig()
	config.site = buildSiteConfig({
		portfolio: { ...base.portfolio, grid: { columns: 4, gap: 20, ratio: 'landscape' } },
		album: { ...base.album, layout: 'rect' },
	})
})

const manifest = parseManifest(
	JSON.parse(
		readFileSync(
			fileURLToPath(
				new URL('../../lib/images/__fixtures__/s9-ladder-manifest.json', import.meta.url),
			),
			'utf8',
		),
	),
)

const ORIGIN = 'https://img.example.test'

const catalog: ImageCatalog = {
	manifest,
	originBase: ORIGIN,
	copyright: '© Test',
	credit: 'Test Credit',
}

// real ids from the fixture manifest
const PHOTO_IDS = ['morning-ridge', 'square-moon', 'snow-and-stones', 'prairie-sunrise'] as const

function photoEntry(id: string): PhotoEntry {
	const data: PhotoData = {
		title: { en: `Title ${id}`, ru: `Заголовок ${id}` },
		status: 'published',
		favorite: false,
		tags: [],
	} as PhotoData
	return { id, data }
}

const photosById = new Map<string, PhotoEntry>(PHOTO_IDS.map((id) => [id, photoEntry(id)]))

// any explicit `sizes` a component passes through
const SIZES = '(max-width: 640px) 90vw, 400px'

// the `albumGrid` frame of each fixture photo, in album order
const ALBUM_ASPECTS = PHOTO_IDS.map((id) => {
	const media = resolveSurfaceMedia(manifest, id, 'albumGrid')
	return media.width / media.height
})

// the type, srcset and sizes of each `<source>` in render order
const sourceAttributes = (html: string): string[][] =>
	[...html.matchAll(/<source\b[^>]*>/g)].map((match) =>
		['type', 'srcset', 'sizes'].map(
			(name) => new RegExp(`\\s${name}="([^"]*)"`).exec(match[0])?.[1] ?? '',
		),
	)

// the `sizes` of each `<img>` in render order
const imgSizes = (html: string): string[] =>
	[...html.matchAll(/<img\b[^>]*?\ssizes="([^"]+)"/g)].map((match) => match[1]!)

const album: AlbumEntry = {
	id: 'sunrises',
	data: {
		category: 'series',
		title: { en: 'Early Light', ru: 'Ранний свет' },
		description: { en: 'desc', ru: 'опис' },
		status: 'published',
		coverId: 'morning-ridge',
		photoIds: [...PHOTO_IDS],
	} as AlbumData,
}

const albumTwo: AlbumEntry = {
	id: 'second-album',
	data: {
		category: 'series',
		title: { en: 'Second', ru: 'Второй' },
		description: { en: 'desc', ru: 'опис' },
		status: 'published',
		coverId: 'square-moon',
		photoIds: ['square-moon'],
	} as AlbumData,
}

let container: AstroContainer

beforeAll(async () => {
	container = await AstroContainer.create()
})

const hrefs = (html: string): string[] => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!)

describe('ResponsivePicture', () => {
	it('renders avif-before-webp sources with the explicit sizes on <source> and <img>', async () => {
		const media = resolveSurfaceMedia(manifest, 'morning-ridge', 'albumGrid')
		const model = buildPictureModel(media, {
			originBase: ORIGIN,
			alt: 'Alt text',
			sizes: SIZES,
		})
		const html = await container.renderToString(ResponsivePicture, { props: { model } })

		expect(html.indexOf('image/avif')).toBeGreaterThan(-1)
		expect(html.indexOf('image/avif')).toBeLessThan(html.indexOf('image/webp'))
		// the component owns `sizes`, so it lands on every source and on the img
		expect(html.split(SIZES).length - 1).toBeGreaterThanOrEqual(2)
		expect(html).toContain('alt="Alt text"')
		expect(html).toContain('aspect-ratio:')
		expect(html).toContain('decoding="async"')
	})

	it('gives a priority image no async decoding hint', async () => {
		const media = resolveSurfaceMedia(manifest, 'morning-ridge', 'albumGrid')
		const model = buildPictureModel(media, { originBase: ORIGIN, alt: 'a', sizes: 'x' })
		const html = await container.renderToString(ResponsivePicture, {
			props: { model, loading: 'eager', fetchpriority: 'high' },
		})
		expect(html).toContain('fetchpriority="high"')
		expect(html).not.toContain('decoding=')
	})

	it('surfaces data-rights-fallback matching the model', async () => {
		const media = resolveSurfaceMedia(manifest, 'morning-ridge', 'albumGrid')
		const model = buildPictureModel(media, { originBase: ORIGIN, alt: 'a', sizes: 'x' })
		const html = await container.renderToString(ResponsivePicture, { props: { model } })
		expect(html.includes('data-rights-fallback="true"')).toBe(model.rightsFallbackNeeded)
	})
})

describe('PhotoItem', () => {
	it('anchors to the contextual photo route with sanitized viewer data-pswp-* and grid sizes', async () => {
		const html = await container.renderToString(PhotoItem, {
			props: {
				catalog,
				albumId: 'sunrises',
				photo: photoEntry('morning-ridge'),
				locale: 'en',
				layout: 'justified',
				sizes: SIZES,
			},
		})
		// without JS the anchor still leads to the contextual photo page
		expect(html).toContain('href="/en/portfolio/sunrises/morning-ridge/"')
		expect(html).toContain('data-pswp-width="')
		expect(html).toContain('data-pswp-height="')
		expect(html).toContain('data-pswp-src="' + ORIGIN + '/')
		expect(html).toContain('data-pswp-srcset="')
		expect(html).toContain(SIZES)
		expect(html).toContain('fetchpriority="low"')
		expect(html).toMatch(/flex-grow:/)
	})

	it('uses the locale in the contextual href', async () => {
		const html = await container.renderToString(PhotoItem, {
			props: {
				catalog,
				albumId: 'sunrises',
				photo: photoEntry('morning-ridge'),
				locale: 'ru',
				layout: 'justified',
				sizes: SIZES,
			},
		})
		expect(html).toContain('href="/ru/portfolio/sunrises/morning-ridge/"')
	})
})

describe('AlbumCards', () => {
	// the layout comes from `portfolio.layout` only
	const render = (layout: 'masonry' | 'grid', byId = photosById, albums = [album, albumTwo]) => {
		config.site = { ...config.site, portfolio: { ...config.site.portfolio, layout } }
		return container.renderToString(AlbumCards, {
			props: {
				catalog,
				albums,
				photosById: byId,
				locale: 'en',
				presentation: 'details',
			},
		})
	}

	it('renders one card per published album in input order in both layouts', async () => {
		for (const layout of ['masonry', 'grid'] as const) {
			const html = await render(layout)
			expect(hrefs(html)).toEqual(['/en/portfolio/sunrises/', '/en/portfolio/second-album/'])
		}
		expect(await render('masonry')).toContain('--portfolio-max-columns:')
	})

	it("sizes the cards from the Portfolio index's container in the site's layout", async () => {
		const base = config.site
		for (const layout of ['masonry', 'grid'] as const) {
			config.site = {
				...base,
				layout: { ...base.layout, medium: 1000 },
				surfaces: {
					...base.surfaces,
					portfolioIndex: { ...base.surfaces.portfolioIndex, width: 'medium' },
				},
			}
			const resolved = resolvePortfolioLayout({ ...config.site.portfolio, layout })
			const rule =
				resolved.layout === 'masonry'
					? {
							columns: (width: number) => masonryColumns(width, resolved.settings),
							gap: resolved.settings.gap,
						}
					: {
							columns: (width: number) =>
								cardGridColumns(width, { ...resolved.settings, count: 2 }),
							gap: resolved.settings.gap,
						}
			const expected = galleryAsideColumnSizes(rule, 1000)
			expect(expected).not.toBe(galleryAsideColumnSizes(rule))
			expect(await render(layout), layout).toContain(`sizes="${expected}"`)
		}
	})

	it('gives a lone album of the grid the auto-fit width the collapsed tracks leave it', async () => {
		const settings = config.site.portfolio.grid
		const rule = (count: number) => ({
			columns: (width: number) => cardGridColumns(width, { ...settings, count }),
			gap: settings.gap,
		})
		const container = config.site.layout[config.site.surfaces.portfolioIndex.width]
		const lone = galleryAsideColumnSizes(rule(1), container)
		expect(lone).not.toBe(galleryAsideColumnSizes(rule(2), container))
		expect(await render('grid', photosById, [album])).toContain(`sizes="${lone}"`)
	})

	it('grid uses the configured columns, gap and preview ratio with per-range sizes', async () => {
		const html = await render('grid')
		expect(html).toContain('--card-grid-columns:4;')
		expect(html).toContain('--card-grid-gap:20px;')
		expect(html).toContain('card__media-frame--landscape')
		expect(html).toMatch(/sizes="\(max-width: \d+px\) calc\(/)
		expect(await render('masonry')).not.toContain('card__media-frame--')
	})

	it('shows the album excerpt in details only when portfolio.excerpt is on', async () => {
		const renderWith = (excerpt: 'on' | 'off') =>
			container.renderToString(AlbumCards, {
				props: {
					catalog,
					albums: [album],
					photosById,
					locale: 'en',
					presentation: 'details',
					excerpt,
				},
			})
		expect(await renderWith('on')).toContain('card__excerpt')
		const without = await renderWith('off')
		expect(without).not.toContain('card__excerpt')
		expect(without).toContain('card__body--title-only')
	})

	it('shows an authored album excerpt in details rather than one from the description', async () => {
		const excerptOf = async (entry: AlbumEntry) =>
			/<p class="card__excerpt"[^>]*>([^<]*)<\/p>/.exec(
				await container.renderToString(AlbumCards, {
					props: {
						catalog,
						albums: [entry],
						photosById,
						locale: 'en',
						presentation: 'details',
						excerpt: 'on',
					},
				}),
			)?.[1]
		expect(await excerptOf(album)).toBe('desc')
		const authored = { ...album.data, excerpt: { en: 'Authored EN.', ru: 'Автор RU.' } }
		expect(await excerptOf({ ...album, data: authored })).toBe('Authored EN.')
	})

	it('crops the grid preview at the cover focalPoint, centre when absent', async () => {
		const focused = new Map(photosById)
		const cover = photoEntry('morning-ridge')
		focused.set('morning-ridge', {
			...cover,
			data: { ...cover.data, focalPoint: { x: 20, y: 70 } },
		})
		expect(await render('grid', focused)).toContain('--card-focal:20% 70%;')
		expect(await render('grid')).not.toContain('--card-focal')
	})
})

// the mode is set on the album, so the shipped site.yaml value is never pinned
describe('AlbumGrid', () => {
	const withLayout = (layout?: 'justified' | 'masonry' | 'square' | 'rect'): AlbumEntry => ({
		...album,
		data: { ...album.data, ...(layout ? { layout } : {}) },
	})
	const render = (layout: 'justified' | 'masonry' | 'square' | 'rect') =>
		container.renderToString(AlbumGrid, {
			props: { catalog, album: withLayout(layout), photosById, locale: 'en' },
		})
	it('renders every mode in album.photoIds order inside one .album-grid container', async () => {
		for (const layout of ['justified', 'masonry', 'square', 'rect'] as const) {
			const html = await render(layout)
			expect(hrefs(html)).toEqual(PHOTO_IDS.map((id) => `/en/portfolio/sunrises/${id}/`))
			expect(html).toContain(`class="album-grid album-${layout}"`)
			expect(html).toContain('data-copyright="© Test"')
			expect(html).toContain('data-pswp-options=')
			expect(html.split(`album-${layout}__item`).length - 1).toBe(PHOTO_IDS.length)
		}
	})

	it('shows a published album without its draft photo', async () => {
		const [draftId, ...others] = PHOTO_IDS.toReversed()
		const draft = photoEntry(draftId!)
		draft.data.status = 'draft'
		const html = await container.renderToString(AlbumGrid, {
			props: {
				catalog,
				album: withLayout(),
				photosById: new Map(photosById).set(draftId!, draft),
				locale: 'en',
			},
		})
		expect(hrefs(html)).toEqual(
			others.toReversed().map((id) => `/en/portfolio/sunrises/${id}/`),
		)
	})

	it('justified keeps the row-height variable and flex-grow cells', async () => {
		const html = await render('justified')
		expect(html).toContain('--justified-row-height:')
		expect(html).toMatch(/flex-grow:/)
	})

	it('sizes each justified photo from the rows its own frame lands in', async () => {
		const expected = albumGridSizes(
			resolveAlbumLayout(config.site.album, 'justified'),
			ALBUM_ASPECTS,
			config.site.layout[config.site.surfaces.album.width],
		)
		expect(new Set(expected).size).toBeGreaterThan(1)
		expect(imgSizes(await render('justified'))).toEqual(expected)
	})

	it('masonry uses CSS column variables, natural cells and per-range sizes', async () => {
		const html = await render('masonry')
		expect(html).toContain('--album-col-width:')
		expect(html).toContain('--album-max-columns:')
		expect(html).not.toMatch(/flex-grow:/)
		expect(html).toMatch(/sizes="\(max-width: \d+px\) calc\(/)
	})

	it('crop modes expose the column bounds, crop at the focal point and open the viewer with fade', async () => {
		for (const layout of ['square', 'rect'] as const) {
			const html = await render(layout)
			expect(html).toContain('--album-columns:')
			expect(html).toContain('--album-min-columns:')
			expect(html).toContain('--album-focal:50% 50%')
			expect(html).toMatch(/&quot;showHideAnimationType&quot;:&quot;fade&quot;/)
		}
	})

	it("sizes the cells from the album page's container in the site's layout", async () => {
		config.site = { ...config.site, layout: { ...config.site.layout, gallery: 1920 } }
		expect(config.site.surfaces.album.width).toBe('gallery')
		const rect = resolveAlbumLayout(config.site.album, 'rect')
		const [expected] = albumGridSizes(rect, ALBUM_ASPECTS, 1920)
		expect(expected).not.toBe(albumGridSizes(rect, ALBUM_ASPECTS)[0])
		expect(await render('rect')).toContain(`sizes="${expected}"`)
	})

	// the site default is read from the config, not pinned
	it('lets the album layout win over the site default', async () => {
		const classOf = async (entry: AlbumEntry) =>
			(
				await container.renderToString(AlbumGrid, {
					props: { catalog, album: entry, photosById, locale: 'en' },
				})
			).match(/class="album-grid album-([a-z]+)"/)?.[1]

		expect(await classOf(withLayout())).toBe(config.site.album.layout)
		for (const layout of ['justified', 'masonry', 'square', 'rect'] as const) {
			expect(await classOf(withLayout(layout))).toBe(layout)
		}
	})
})

describe('AlbumIntro', () => {
	// one short paragraph: the mosaic tile follows the estimated text height
	const tileOf = async () => {
		const html = await container.renderToString(AlbumIntro, {
			props: { catalog, album, photosById, description: 'x'.repeat(200), locale: 'en' },
		})
		return /--mosaic-tile:(\d+)px/.exec(html)?.[1]
	}

	it("sizes the mosaic by the glyph width of the site's catalog", async () => {
		const byDefault = await tileOf()
		const { catalog: locales } = config.site.content
		config.site.content = {
			...config.site.content,
			catalog: { ...locales, en: { ...locales.en!, charWidthPx: 40 } },
		}
		const wider = await tileOf()
		expect(byDefault).toBeDefined()
		expect(Number(wider)).toBeGreaterThan(Number(byDefault))
	})

	const renderIntro = (description: string) =>
		container.renderToString(AlbumIntro, {
			props: { catalog, album, photosById, description, locale: 'en' },
		})
	const layoutFor = (description: string) =>
		mosaicLayout(
			resolveAlbumPhotos(album, photosById).length,
			descriptionParagraphs(description),
			localeEntry(config.site.content.catalog, 'en').charWidthPx,
		)

	it("fits the mosaic to the header of the album page's container in the site's layout", async () => {
		config.site = { ...config.site, layout: { ...config.site.layout, gallery: 1920 } }
		const header = galleryAsideMaxWidth(1920)
		const charWidthPx = localeEntry(config.site.content.catalog, 'en').charWidthPx
		const count = resolveAlbumPhotos(album, photosById).length
		const description = [300, 400, 500, 600, 700, 900, 1200]
			.map((length) => 'x'.repeat(length))
			.find((text) => {
				const wide = mosaicLayout(count, descriptionParagraphs(text), charWidthPx, header)
				const narrow = mosaicLayout(count, descriptionParagraphs(text), charWidthPx)
				return wide !== undefined && JSON.stringify(wide) !== JSON.stringify(narrow)
			})
		expect(description).toBeDefined()
		const wide = mosaicLayout(count, descriptionParagraphs(description!), charWidthPx, header)!
		const html = await renderIntro(description!)
		expect(html).toContain(`--mosaic-tile:${wide.tile}px`)
		expect(html).toContain(`data-mosaic-min="${wide.minContainerWidth}"`)
		// the mosaic and the grid ask for the same file, so the grid's image comes from cache
		const grid = await container.renderToString(AlbumGrid, {
			props: { catalog, album, photosById, locale: 'en' },
		})
		const expected = albumGridSizes(resolveAlbumLayout(config.site.album), ALBUM_ASPECTS, 1920)
		expect(imgSizes(html)).toEqual(expected)
		expect(imgSizes(grid)).toEqual(expected)
	})

	it('gives each justified photo the same sizes in the mosaic as in the grid', async () => {
		const justified = { ...album, data: { ...album.data, layout: 'justified' as const } }
		const intro = await container.renderToString(AlbumIntro, {
			props: {
				catalog,
				album: justified,
				photosById,
				description: 'x'.repeat(400),
				locale: 'en',
			},
		})
		const grid = await container.renderToString(AlbumGrid, {
			props: { catalog, album: justified, photosById, locale: 'en' },
		})
		expect(new Set(imgSizes(grid)).size).toBeGreaterThan(1)
		expect(imgSizes(intro)).toEqual(imgSizes(grid))
		expect(sourceAttributes(grid).length).toBeGreaterThanOrEqual(PHOTO_IDS.length)
		expect(sourceAttributes(intro)).toEqual(sourceAttributes(grid))
	})

	it('narrows the text to the width the mosaic layout gives', async () => {
		const description = [120, 200, 300, 400, 500, 700]
			.map((length) => 'x'.repeat(length))
			.find((text) => layoutFor(text)?.textMaxWidth !== undefined)
		expect(description).toBeDefined()
		const html = await renderIntro(description!)
		expect(html).toContain(`--album-intro-text-max:${layoutFor(description!)!.textMaxWidth}px`)
		expect(html).toContain('album-intro__mosaic')
	})

	it('hides the mosaic below its own header width threshold', async () => {
		const description = 'x'.repeat(600)
		const layout = layoutFor(description)!
		const threshold = layout.minContainerWidth
		const html = await renderIntro(description)
		expect(html).toContain(`data-mosaic-min="${threshold}"`)
		expect(html).toContain(
			`@container (width < calc(${layout.width + TEXT_MIN_WIDTH_PX}px + 2rem))`,
		)
		const scoped = `.album-intro[data-mosaic-min="${threshold}"]`
		// a hidden mosaic alone would leave the text in the narrower track beside an empty one
		expect(html).toContain(
			`${scoped} .album-intro__row { grid-template-columns: minmax(0, 1fr); }`,
		)
		expect(html).toContain(`${scoped} .album-intro__mosaic { display: none; }`)
		expect(html).toContain(`${scoped} .album-intro__text { max-width: none; }`)
	})

	it('shows a text too short for a mosaic alone', async () => {
		expect(layoutFor('x'.repeat(20))).toBeUndefined()
		const html = await renderIntro('x'.repeat(20))
		expect(html).toContain('album-intro--text-only')
		expect(html).not.toContain('album-intro__mosaic')
		const width = textOnlyWidth(
			descriptionParagraphs('x'.repeat(20)),
			localeEntry(config.site.content.catalog, 'en').charWidthPx,
		)
		expect(html).toContain(`--album-intro-text-max:${width}px;`)
	})
})
