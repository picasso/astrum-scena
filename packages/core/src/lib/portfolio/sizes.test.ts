import { describe, expect, it } from 'vitest'

import { resolveActualColumns } from '../blocks/gallery/geometry.ts'
import type { ResolvedAlbumLayout } from './album-layout.ts'
import {
	albumGridSizes,
	cardGridColumns,
	contactsAsideSizes,
	cropGridColumns,
	galleryAsideColumnSizes,
	galleryAsideContainerWidth,
	galleryAsideMaxWidth,
	gallerySizes,
	masonryColumns,
	moreDocumentsSizes,
	SURFACE_SIZES,
	wrapAroundSizes,
} from './sizes.ts'
import { SURFACE_MEDIA } from './surface.ts'

// the px a `sizes` value asks for at a viewport, as a browser picks it: the first matching
// `(max-width)` condition, else the last value
function sizeAt(sizes: string, viewport: number): number {
	const parts = sizes.split(', ')
	const chosen =
		parts.find((part) => {
			const match = /^\(max-width: ([\d.]+)px\) /.exec(part)
			return match !== null && viewport <= Number(match[1])
		}) ?? parts.at(-1)!
	const expression = chosen
		.replace(/^\(max-width: [\d.]+px\) /, '')
		.replaceAll('calc', '')
		.replace(/([\d.]+)vw/g, `($1 * ${viewport} / 100)`)
		.replace(/([\d.]+)px/g, '$1')
	return Number(new Function(`return ${expression}`)())
}

// sizes.ts is the only home of HTML `sizes`; photoswipeSlide is absent because the island sets it
describe('SURFACE_SIZES', () => {
	it('ADR-0008 fit: typical capped slots have a 2x derivative', () => {
		const slots = {
			portfolioCard: 340,
			documentCard: 340,
			relatedPhoto: 240,
			albumGrid: 400,
			contactsAside: 222,
			footerThumb: 160,
			wrapAround: 292,
		} as const
		for (const [surface, width] of Object.entries(slots)) {
			const cap = SURFACE_MEDIA[surface as keyof typeof slots].maxWidth
			expect(cap, `${surface}: ${width}px slot at 2x`).toBeGreaterThanOrEqual(width * 2)
		}
		// full-bleed, primary, lightbox and a Gallery cell (which can span the whole breakout) have no
		// cap; the ladder's 2000px long-side ceiling makes a 2x guarantee impossible at the widest
		// viewports.
		for (const surface of [
			'bannerHero',
			'photoPrimary',
			'photoswipeSlide',
			'galleryCell',
		] as const) {
			expect(SURFACE_MEDIA[surface].maxWidth).toBeUndefined()
		}
		// the document list on a gallery-width page is the documented exception: its slot can
		// exceed the 800px preview cap at 2x.
		expect(SURFACE_MEDIA.documentListItem.maxWidth).toBe(800)
	})
	it('provides a non-empty sizes literal for every presentation surface', () => {
		for (const [surface, value] of Object.entries(SURFACE_SIZES)) {
			expect(value, surface).toMatch(/\S/)
		}
	})

	it('covers exactly the component-owned surfaces (photoswipeSlide excluded)', () => {
		expect(Object.keys(SURFACE_SIZES).sort()).toEqual([
			'albumGrid',
			'bannerHero',
			'documentCard',
			'documentListItem',
			'footerThumb',
			'photoPrimary',
			'portfolioCard',
			'relatedPhoto',
		])
	})

	it('uses a fixed px anchor for the full-bleed hero and constrained primary', () => {
		expect(SURFACE_SIZES.bannerHero).toBe('100vw')
		expect(SURFACE_SIZES.photoPrimary).toContain('1200px')
	})
})

describe('wrapAroundSizes', () => {
	it('matches the stacked, fluid-float and fixed prose geometries', () => {
		expect(wrapAroundSizes(45)).toBe(
			'(max-width: 512px) calc(100vw - 32px), ' +
				'(max-width: 680px) calc(45vw - 14.4px), 292px',
		)
		expect(wrapAroundSizes(70)).toBe(
			'(max-width: 512px) calc(100vw - 32px), ' +
				'(max-width: 680px) calc(70vw - 22.4px), 454px',
		)
		expect(wrapAroundSizes(80)).toBe(
			'(max-width: 512px) calc(100vw - 32px), ' +
				'(max-width: 680px) calc(80vw - 25.6px), 519px',
		)
	})

	it('tracks the safe collapse of outside media without changing ordinary blocks', () => {
		expect(wrapAroundSizes(70, 40)).toBe(
			'(max-width: 512px) calc(100vw - 32px), ' +
				'(max-width: 939.2px) calc(50vw - 16px), 454px',
		)
		expect(wrapAroundSizes(80, 20)).toBe(
			'(max-width: 512px) calc(100vw - 32px), ' +
				'(max-width: 680px) calc(60vw - 19.2px), ' +
				'(max-width: 939.2px) calc(50vw + 48.8px), 519px',
		)
		expect(wrapAroundSizes(45, 20)).toBe(wrapAroundSizes(45))
	})

	it("follows the site's prose width", () => {
		expect(wrapAroundSizes(45, 0, 960)).toBe(
			'(max-width: 512px) calc(100vw - 32px), ' +
				'(max-width: 960px) calc(45vw - 14.4px), 418px',
		)
		expect(wrapAroundSizes(45, 0, 960)).not.toContain('680px')
		expect(wrapAroundSizes(45, 0, 680)).toBe(wrapAroundSizes(45))
	})
})

describe('wrapAroundSizes minimum', () => {
	it('never asks for less than the 160px a floated media keeps in wrap-around.css', () => {
		for (const [width, outside, prose] of [
			[20, 0, 680],
			[20, 0, 1200],
			[25, 0, 680],
			[30, 20, 680],
			[45, 40, 520],
		] as const) {
			const sizes = wrapAroundSizes(width, outside, prose)
			for (let viewport = 513; viewport <= 2560; viewport += 1)
				expect(sizeAt(sizes, viewport), `${sizes} at ${viewport}`).toBeGreaterThanOrEqual(
					160,
				)
		}
		expect(wrapAroundSizes(20)).toBe('(max-width: 512px) calc(100vw - 32px), 160px')
		expect(wrapAroundSizes(25, 0, 1200)).toBe(
			'(max-width: 512px) calc(100vw - 32px), ' +
				'(max-width: 672px) 160px, (max-width: 1200px) calc(25vw - 8px), 292px',
		)
	})

	it('stays stacked at every viewport in a prose of 480px or less', () => {
		expect(wrapAroundSizes(30, 20, 500)).toBe('(max-width: 500px) calc(100vw - 32px), 468px')
		expect(wrapAroundSizes(45, 0, 480)).toBe('(max-width: 480px) calc(100vw - 32px), 448px')
		expect(wrapAroundSizes(45, 0, 513)).toContain('calc(45vw - 14.4px)')
	})

	it('keeps the fluid width wherever it is above the minimum', () => {
		expect(wrapAroundSizes(45)).toContain('calc(45vw - 14.4px)')
		expect(sizeAt(wrapAroundSizes(25, 0, 1200), 1000)).toBe(242)
	})
})

describe('gallerySizes', () => {
	it('fits the columns of 240px tiles into the 648px prose column', () => {
		expect(gallerySizes(3, 'rect')).toBe(
			'(max-width: 511px) calc(100vw - 32px), ' +
				'(max-width: 680px) calc((100vw - 32px) * 0.5), 324px',
		)
		expect(gallerySizes(5, 'square')).toBe(gallerySizes(3, 'rect'))
	})

	it('widens the block by outside on both sides, fluid until the breakout is complete', () => {
		expect(gallerySizes(3, 'rect', { outsidePercent: 30 })).toBe(
			'(max-width: 511px) calc(100vw - 32px), ' +
				'(max-width: 751px) calc((100vw - 32px) * 0.5), ' +
				'(max-width: 1068px) calc((100vw - 32px) * 0.34), 346px',
		)
		expect(gallerySizes(1, 'rect', { outsidePercent: 40 })).toBe(
			'(max-width: 1198px) calc(100vw - 32px), 1167px',
		)
	})

	it("follows the site's prose width", () => {
		expect(gallerySizes(1, 'rect', { proseOuterWidth: 960 })).toBe(
			'(max-width: 960px) calc(100vw - 32px), 928px',
		)
	})

	it('scales a justified cell by its frame against the mean frame, never past the block', () => {
		const portraits = { aspect: 2 / 3, averageAspect: 2 / 3 }
		expect(gallerySizes(2, 'justified', portraits)).toBe(gallerySizes(2, 'rect'))
		expect(gallerySizes(2, 'justified', { aspect: 3, averageAspect: 1.5 })).toBe(
			'(max-width: 680px) calc(100vw - 32px), 648px',
		)
		expect(gallerySizes(2, 'justified', { aspect: 9, averageAspect: 1.5 })).toBe(
			gallerySizes(2, 'justified', { aspect: 3, averageAspect: 1.5 }),
		)
		expect(gallerySizes(2, 'justified', { aspect: 2 / 3, averageAspect: 1.5 })).toBe(
			'(max-width: 511px) calc(100vw - 32px), ' +
				'(max-width: 680px) calc((100vw - 32px) * 0.23), 144px',
		)
	})

	it('widens a cover-cropped cell by how much wider the photo is than its frame', () => {
		expect(gallerySizes(3, 'square', { aspect: 3 })).toBe(
			'(max-width: 511px) calc((100vw - 32px) * 3), ' +
				'(max-width: 680px) calc((100vw - 32px) * 1.5), 972px',
		)
		expect(gallerySizes(3, 'square', { aspect: 3 })).not.toBe(gallerySizes(3, 'square'))
		expect(gallerySizes(3, 'rect', { aspect: 3 })).toBe(
			'(max-width: 511px) calc((100vw - 32px) * 2), ' +
				'(max-width: 680px) calc(100vw - 32px), 648px',
		)
		expect(gallerySizes(3, 'rect', { aspect: 2, outsidePercent: 30 })).toBe(
			'(max-width: 511px) calc((100vw - 32px) * 1.34), ' +
				'(max-width: 751px) calc((100vw - 32px) * 0.67), ' +
				'(max-width: 1068px) calc((100vw - 32px) * 0.45), 461px',
		)
	})

	it('keeps the cell share when the photo is not wider than its frame', () => {
		expect(gallerySizes(3, 'rect', { aspect: 2 / 3 })).toBe(gallerySizes(3, 'rect'))
		expect(gallerySizes(3, 'rect', { aspect: 1.5 })).toBe(gallerySizes(3, 'rect'))
		expect(gallerySizes(3, 'square', { aspect: 1 })).toBe(gallerySizes(3, 'square'))
	})

	it("assumes the grid's own column count at every gallery width from 320 to 2560px", () => {
		for (const gap of [0, 8, 16]) {
			for (const columns of [2, 3, 5]) {
				// a prose of 1200 broken out by 60 % on each side spans 2569px
				const sizes = gallerySizes(columns, 'rect', {
					gap,
					outsidePercent: 60,
					proseOuterWidth: 1200,
				})
				for (let width = 320; width <= 2560; width += 1) {
					const count = resolveActualColumns(columns, width, gap)
					const cell = (n: number) => (width - (n - 1) * gap) / n
					const size = sizeAt(sizes, width + 32)
					const label = `gap ${gap}, columns ${columns}, width ${width}`
					expect(size, label).toBeGreaterThanOrEqual(cell(count) - 1e-6)
					if (count > 1) expect(size, label).toBeLessThan(cell(count - 1))
				}
			}
		}
	})

	it('never samples a width above the breakout cap', () => {
		// prose 514 broken out by 28 % spans 751.92px: (751.92 + 16) / 256 < 3, two columns
		const sizes = gallerySizes(3, 'rect', { gap: 16, outsidePercent: 28, proseOuterWidth: 514 })
		expect(resolveActualColumns(3, 751.92, 16)).toBe(2)
		expect(sizeAt(sizes, 784)).toBeCloseTo((751.92 - 16) / 2, 0)
		expect(sizes).not.toContain('(100vw - 64px)')
	})

	it('keeps one column up to the threshold the gap moves', () => {
		// gap 16: a 490px gallery still fits one column, (490 + 16) / (240 + 16) < 2
		expect(resolveActualColumns(3, 490, 16)).toBe(1)
		expect(sizeAt(gallerySizes(3, 'rect', { gap: 16 }), 490 + 32)).toBe(490)
		expect(sizeAt(gallerySizes(3, 'rect', { gap: 16 }), 496 + 32)).toBe(240)
		expect(sizeAt(gallerySizes(3, 'rect'), 490 + 32)).toBe(245)
	})

	it('gives the first cell the whole width in a prose of 480px or less with mobileFirstOnly', () => {
		expect(gallerySizes(2, 'rect', { mobileFirstOnly: true })).toBe(
			'(max-width: 512px) calc(100vw - 32px), ' +
				'(max-width: 680px) calc((100vw - 32px) * 0.5), 324px',
		)
		expect(sizeAt(gallerySizes(2, 'rect'), 512)).toBe(240)
		expect(sizeAt(gallerySizes(2, 'rect', { mobileFirstOnly: true }), 512)).toBe(480)
		// a prose this narrow is always a phone: one column, and no breakout
		expect(
			gallerySizes(3, 'justified', {
				mobileFirstOnly: true,
				proseOuterWidth: 512,
				outsidePercent: 30,
			}),
		).toBe('(max-width: 512px) calc(100vw - 32px), 480px')
	})

	it('gives a single column the whole block whatever the layout', () => {
		expect(gallerySizes(1, 'justified', { aspect: 2 / 3, averageAspect: 1.5 })).toBe(
			'(max-width: 680px) calc(100vw - 32px), 648px',
		)
	})
})

describe('contactsAsideSizes', () => {
	it('keeps the legacy 1/4 geometry at width 25', () => {
		expect(contactsAsideSizes(25)).toBe(
			'(max-width: 767px) calc(100vw - 32px), (max-width: 960px) calc(24vw - 8px), 223px',
		)
	})

	it('scales the column with the configured width', () => {
		expect(contactsAsideSizes(20)).toBe(
			'(max-width: 767px) calc(100vw - 32px), (max-width: 960px) calc(19.2vw - 6.4px), 178px',
		)
		expect(contactsAsideSizes(40)).toBe(
			'(max-width: 767px) calc(100vw - 32px), (max-width: 960px) calc(38.4vw - 12.8px), 356px',
		)
	})

	it("follows the site's layout.medium past the 1000px where the gap stops growing", () => {
		const sizes = contactsAsideSizes(25, 1, 1200)
		expect(sizes).toBe(
			'(max-width: 767px) calc(100vw - 32px), (max-width: 1000px) calc(24vw - 8px), ' +
				'(max-width: 1200px) calc(25vw - 18px), 282px',
		)
		// the row is the viewport less the page padding and the 40px gap, a quarter of it the image
		expect(sizeAt(sizes, 1100)).toBe((1100 - 32 - 40) / 4)
		expect(sizeAt(sizes, 1600)).toBe((1200 - 32 - 40) / 4)
	})

	it('widens the candidate when a narrow crop makes the image wider than its column', () => {
		expect(contactsAsideSizes(25, 1.5)).toBe(
			'(max-width: 767px) calc(150vw - 48px), (max-width: 960px) calc(36vw - 12px), 334px',
		)
		expect(contactsAsideSizes(25, 0.5)).toBe(contactsAsideSizes(25))
	})
})

describe('moreDocumentsSizes', () => {
	it('uses the selected MoreDocuments container for grid candidates', () => {
		expect(moreDocumentsSizes('grid', 'prose', 2)).toBe('(max-width: 640px) 100vw, 340px')
		expect(moreDocumentsSizes('grid', 'medium', 3)).toBe('(max-width: 640px) 100vw, 320px')
		expect(moreDocumentsSizes('grid', 'wide', 4)).toBe('(max-width: 640px) 100vw, 300px')
	})

	it("takes the containers from the site's layout, wide from layout.standard", () => {
		const layout = { prose: 760, medium: 1000, standard: 1600 }
		expect(moreDocumentsSizes('grid', 'prose', 2, layout)).toBe(
			'(max-width: 640px) 100vw, 380px',
		)
		expect(moreDocumentsSizes('grid', 'medium', 4, layout)).toBe(
			'(max-width: 640px) 100vw, 250px',
		)
		expect(moreDocumentsSizes('grid', 'wide', 4, layout)).toBe(
			'(max-width: 640px) 100vw, 400px',
		)
	})
})

// album page grid: container width mirrors the page CSS, and each viewport range must yield the
// cell width at the actual column count
describe('album grid sizes', () => {
	it('follows the album page container: full width below 1024, 75% column above, capped', () => {
		expect(galleryAsideContainerWidth(600)).toBe(568)
		expect(galleryAsideContainerWidth(1024)).toBe(712)
		expect(galleryAsideContainerWidth(1100)).toBe(769)
		expect(galleryAsideContainerWidth(1440)).toBe(1024)
		expect(galleryAsideContainerWidth(1920)).toBe(1024)
	})

	it("follows the site's container: a wider gallery widens the column, a narrow one has none", () => {
		expect(galleryAsideContainerWidth(1920, 1920)).toBe(1384)
		expect(galleryAsideContainerWidth(2560, 1920)).toBe(1384)
		expect(galleryAsideMaxWidth()).toBe(1024)
		expect(galleryAsideMaxWidth(1920)).toBe(1384)
		// below the aside breakpoint the container caps the full-width grid, and that stacked header
		// is wider than the aside column above it
		expect(galleryAsideContainerWidth(1000, 960)).toBe(928)
		expect(galleryAsideContainerWidth(1024, 960)).toBe(664)
		expect(galleryAsideMaxWidth(960)).toBe(928)
		const rect: ResolvedAlbumLayout = {
			layout: 'rect',
			settings: { columns: 4, gap: 12, minColumns: 2 },
		}
		const sizes = albumGridSizes(rect, 1920)
		expect(sizes.split(', ').at(-1)).toBe(`${Math.ceil((1384 - 3 * 12) / 4)}px`)
		expect(sizes).toContain('(max-width: 1919px) calc((75vw - ')
		expect(sizes).not.toBe(albumGridSizes(rect))
	})

	it('counts masonry columns like CSS columns (min width, max count)', () => {
		const settings = { minColumnWidth: 300, gap: 12, maxColumns: 5 }
		expect(masonryColumns(568, settings)).toBe(1)
		expect(masonryColumns(712, settings)).toBe(2)
		expect(masonryColumns(1024, settings)).toBe(3)
		expect(masonryColumns(100, settings)).toBe(1)
		expect(masonryColumns(5000, settings)).toBe(5)
	})

	it('counts card-grid columns: exact from 720px, auto-fit by 220px below', () => {
		const settings = { columns: 3, gap: 16 }
		expect(cardGridColumns(720, settings)).toBe(3)
		expect(cardGridColumns(1024, settings)).toBe(3)
		expect(cardGridColumns(719, settings)).toBe(3) // (719+16)/(220+16) = 3.1
		expect(cardGridColumns(568, settings)).toBe(2)
		expect(cardGridColumns(343, settings)).toBe(1)
	})

	it('counts crop-grid columns with a 240px tile floor between the min and max counts', () => {
		const settings = { columns: 4, gap: 12, minColumns: 2 }
		expect(cropGridColumns(343, settings)).toBe(2) // phone: 2 even below a 240 tile
		expect(cropGridColumns(343, { ...settings, minColumns: 1 })).toBe(1)
		expect(cropGridColumns(768, settings)).toBe(3)
		expect(cropGridColumns(1024, settings)).toBe(4)
		expect(cropGridColumns(5000, settings)).toBe(4)
	})

	it('emits one condition per column range and a fixed cap above the gallery width', () => {
		const settings = { minColumnWidth: 300, gap: 12, maxColumns: 5 }
		const sizes = galleryAsideColumnSizes({
			columns: (width) => masonryColumns(width, settings),
			gap: settings.gap,
		})
		const parts = sizes.split(', ')
		expect(parts.at(-1)).toBe(`${Math.ceil((1024 - 2 * 12) / 3)}px`)
		expect(parts.slice(0, -1).every((part) => /^\(max-width: \d+px\) calc\(/.test(part))).toBe(
			true,
		)
		// at 1024 the full-width grid formula gives way to the 75 % column formula
		expect(sizes).toContain('(max-width: 1023px) calc((100vw - 56px) / 3)')
		expect(sizes).toContain('calc((75vw - ')
	})

	it('never promises a cell wider than the real one at sampled viewports', () => {
		const settings = { columns: 4, gap: 12, minColumns: 2 }
		for (const viewport of [320, 375, 768, 1024, 1280, 1440, 1920]) {
			const width = galleryAsideContainerWidth(viewport)
			const columns = cropGridColumns(width, settings)
			const cell = (width - (columns - 1) * settings.gap) / columns
			expect(cell).toBeGreaterThan(0)
			expect(cell).toBeLessThanOrEqual(width)
		}
	})
})
