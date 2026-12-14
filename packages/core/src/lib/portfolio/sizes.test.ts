import { describe, expect, it } from 'vitest'

import {
	GALLERY_FLEX_ROW_HEIGHT_PX,
	resolveActualColumns,
	resolveGalleryJustified,
} from '../blocks/gallery/geometry.ts'
import type { ResolvedAlbumLayout } from './album-layout.ts'
import { flexJustifiedWidths } from './flex-justified.ts'
import {
	albumGridSizes,
	cardCropScale,
	cardGridColumns,
	contactsAsideSizes,
	cropGridColumns,
	documentIndexSizes,
	documentListItemSizes,
	galleryAsideColumnSizes,
	galleryAsideContainerWidth,
	galleryAsideMaxWidth,
	gallerySizes,
	justifiedGallerySizes,
	masonryColumns,
	moreDocumentsSizes,
	SURFACE_SIZES,
	worstSampleAverageAspect,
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
			'bannerHero',
			'documentListItem',
			'footerThumb',
			'photoPrimary',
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
			'(max-width: 530px) calc(100vw - 32px), ' +
				'(max-width: 680px) calc(45vw - 14.4px), 292px',
		)
		expect(wrapAroundSizes(70)).toBe(
			'(max-width: 530px) calc(100vw - 32px), ' +
				'(max-width: 680px) calc(70vw - 22.4px), 454px',
		)
		expect(wrapAroundSizes(80)).toBe(
			'(max-width: 530px) calc(100vw - 32px), ' +
				'(max-width: 680px) calc(80vw - 25.6px), 519px',
		)
	})

	it('tracks the safe collapse of outside media without changing ordinary blocks', () => {
		expect(wrapAroundSizes(70, 40)).toBe(
			'(max-width: 530px) calc(100vw - 32px), ' +
				'(max-width: 939.2px) calc(50vw - 16px), 454px',
		)
		expect(wrapAroundSizes(80, 20)).toBe(
			'(max-width: 530px) calc(100vw - 32px), ' +
				'(max-width: 680px) calc(60vw - 19.2px), ' +
				'(max-width: 939.2px) calc(50vw + 48.8px), 519px',
		)
		expect(wrapAroundSizes(45, 20)).toBe(wrapAroundSizes(45))
	})

	it("follows the site's prose width", () => {
		expect(wrapAroundSizes(45, 0, 960)).toBe(
			'(max-width: 530px) calc(100vw - 32px), ' +
				'(max-width: 960px) calc(45vw - 14.4px), 418px',
		)
		expect(wrapAroundSizes(45, 0, 960)).not.toContain('680px')
		expect(wrapAroundSizes(45, 0, 680)).toBe(wrapAroundSizes(45))
	})
})

describe('wrapAroundSizes stacking', () => {
	it('promises the stacked width wherever a scrollbar or a fractional viewport stacks the block', () => {
		// a 520px viewport with a 15px scrollbar lays out a 473px prose, which stacks the block
		expect(sizeAt(wrapAroundSizes(45), 520)).toBeGreaterThanOrEqual(520 - 32)
		for (const [width, outside, prose] of [
			[45, 0, 680],
			[70, 40, 680],
			[25, 0, 1200],
			[45, 0, 513],
		] as const) {
			const sizes = wrapAroundSizes(width, outside, prose)
			for (let pixel = 320; pixel <= 1400; pixel += 1)
				for (const viewport of [pixel, pixel + 0.5])
					for (const scrollbar of [0, 15, 17]) {
						const container = Math.min(viewport - scrollbar, prose) - 32
						if (container > 480) continue
						expect(
							sizeAt(sizes, Math.ceil(viewport)),
							`${sizes} at ${viewport} (scrollbar ${scrollbar})`,
						).toBeGreaterThanOrEqual(container)
					}
		}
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
			for (let viewport = 531; viewport <= 2560; viewport += 1)
				expect(sizeAt(sizes, viewport), `${sizes} at ${viewport}`).toBeGreaterThanOrEqual(
					160,
				)
		}
		expect(wrapAroundSizes(20)).toBe('(max-width: 530px) calc(100vw - 32px), 160px')
		expect(wrapAroundSizes(25, 0, 1200)).toBe(
			'(max-width: 530px) calc(100vw - 32px), ' +
				'(max-width: 672px) 160px, (max-width: 1200px) calc(25vw - 8px), 292px',
		)
	})

	it('stays stacked at every viewport in a prose of 480px or less', () => {
		expect(wrapAroundSizes(30, 20, 500)).toBe('(max-width: 500px) calc(100vw - 32px), 468px')
		expect(wrapAroundSizes(45, 0, 480)).toBe('(max-width: 480px) calc(100vw - 32px), 448px')
		// a prose of 513px floats from a 513px layout, which the stacked range covers with the scrollbar
		expect(wrapAroundSizes(45, 0, 513)).toBe('(max-width: 530px) calc(100vw - 32px), 217px')
	})

	it('keeps the fluid width wherever it is above the minimum', () => {
		expect(wrapAroundSizes(45)).toContain('calc(45vw - 14.4px)')
		expect(sizeAt(wrapAroundSizes(25, 0, 1200), 1000)).toBe(242)
	})
})

describe('gallerySizes', () => {
	it('fits the columns of 240px tiles into the 648px prose column', () => {
		expect(gallerySizes(3, 'rect')).toBe(
			'(max-width: 529px) calc(100vw - 32px), ' +
				'(max-width: 698px) calc((100vw - 32px) * 0.5), 324px',
		)
		expect(gallerySizes(5, 'square')).toBe(gallerySizes(3, 'rect'))
	})

	it('widens the block by outside on both sides, fluid until the breakout is complete', () => {
		expect(gallerySizes(3, 'rect', { outsidePercent: 30 })).toBe(
			'(max-width: 529px) calc(100vw - 32px), ' +
				'(max-width: 769px) calc((100vw - 32px) * 0.5), ' +
				'(max-width: 1086px) calc((100vw - 32px) * 0.34), 346px',
		)
		expect(gallerySizes(1, 'rect', { outsidePercent: 40 })).toBe(
			'(max-width: 1216px) calc(100vw - 32px), 1167px',
		)
	})

	it("follows the site's prose width", () => {
		expect(gallerySizes(1, 'rect', { proseOuterWidth: 960 })).toBe(
			'(max-width: 978px) calc(100vw - 32px), 928px',
		)
	})

	it('scales a justified cell by its frame against the mean frame, never past the block', () => {
		// the client packs by the width the scrollbar leaves, so each column count holds 18px longer
		const portraits = { aspect: 2 / 3, averageAspect: 2 / 3 }
		expect(gallerySizes(2, 'justified', portraits)).toBe(
			'(max-width: 529px) calc(100vw - 32px), ' +
				'(max-width: 698px) calc((100vw - 32px) * 0.5), 324px',
		)
		expect(gallerySizes(2, 'justified', { aspect: 3, averageAspect: 1.5 })).toBe(
			'(max-width: 698px) calc(100vw - 32px), 648px',
		)
		expect(gallerySizes(2, 'justified', { aspect: 9, averageAspect: 1.5 })).toBe(
			gallerySizes(2, 'justified', { aspect: 3, averageAspect: 1.5 }),
		)
		expect(gallerySizes(2, 'justified', { aspect: 2 / 3, averageAspect: 1.5 })).toBe(
			'(max-width: 529px) calc(100vw - 32px), ' +
				'(max-width: 698px) calc((100vw - 32px) * 0.23), 144px',
		)
	})

	it('widens a cover-cropped cell by how much wider the photo is than its frame', () => {
		expect(gallerySizes(3, 'square', { aspect: 3 })).toBe(
			'(max-width: 529px) calc((100vw - 32px) * 3), ' +
				'(max-width: 698px) calc((100vw - 32px) * 1.5), 972px',
		)
		expect(gallerySizes(3, 'square', { aspect: 3 })).not.toBe(gallerySizes(3, 'square'))
		expect(gallerySizes(3, 'rect', { aspect: 3 })).toBe(
			'(max-width: 529px) calc((100vw - 32px) * 2), ' +
				'(max-width: 698px) calc(100vw - 32px), 648px',
		)
		expect(gallerySizes(3, 'rect', { aspect: 2, outsidePercent: 30 })).toBe(
			'(max-width: 529px) calc((100vw - 32px) * 1.34), ' +
				'(max-width: 769px) calc((100vw - 32px) * 0.67), ' +
				'(max-width: 1086px) calc((100vw - 32px) * 0.45), 461px',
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
					// the browser lays out the viewport less a scrollbar of up to the allowance
					const count = Math.min(
						resolveActualColumns(columns, width, gap),
						resolveActualColumns(columns, width - 18, gap),
					)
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

	it('keeps one column up to the threshold the gap moves, past the scrollbar allowance', () => {
		// gap 16: a 490px gallery still fits one column, (490 + 16) / (240 + 16) < 2
		expect(resolveActualColumns(3, 490, 16)).toBe(1)
		expect(sizeAt(gallerySizes(3, 'rect', { gap: 16 }), 490 + 32 + 18)).toBe(508)
		expect(sizeAt(gallerySizes(3, 'rect', { gap: 16 }), 496 + 32 + 18)).toBe((546 - 48) / 2)
		expect(sizeAt(gallerySizes(3, 'rect'), 490 + 32 + 18)).toBe(254)
	})

	it('promises a rect cell the one column a scrollbar leaves the block', () => {
		// a 535px viewport with a 15px scrollbar lays out a 488px block: (488 + 16) / 256 < 2
		const sizes = gallerySizes(3, 'rect', { gap: 16 })
		expect(resolveActualColumns(3, 535 - 15 - 32, 16)).toBe(1)
		expect(sizeAt(sizes, 535)).toBeGreaterThanOrEqual(488)
		for (let viewport = 320; viewport <= 1200; viewport += 1)
			for (const scrollbar of [0, 15, 17]) {
				const width = Math.min(viewport - scrollbar - 32, 648)
				const count = resolveActualColumns(3, width, 16)
				const drawn = (width - (count - 1) * 16) / count
				expect(
					sizeAt(sizes, viewport),
					`${viewport} (scrollbar ${scrollbar})`,
				).toBeGreaterThanOrEqual(drawn - 1e-6)
			}
	})

	it('gives the first cell the whole width in a prose of 480px or less with mobileFirstOnly', () => {
		expect(gallerySizes(2, 'rect', { mobileFirstOnly: true })).toBe(
			'(max-width: 530px) calc(100vw - 32px), ' +
				'(max-width: 698px) calc((100vw - 32px) * 0.5), 324px',
		)
		// a 530px viewport lays out a 480px prose under a scrollbar
		expect(sizeAt(gallerySizes(2, 'rect'), 530)).toBe(249)
		expect(sizeAt(gallerySizes(2, 'rect', { mobileFirstOnly: true }), 530)).toBe(498)
		// a prose this narrow is always a phone: one column, and no breakout
		expect(
			gallerySizes(3, 'justified', {
				mobileFirstOnly: true,
				proseOuterWidth: 512,
				outsidePercent: 30,
			}),
		).toBe('(max-width: 530px) calc(100vw - 32px), 480px')
	})

	it('gives a single column the whole block whatever the layout', () => {
		expect(gallerySizes(1, 'justified', { aspect: 2 / 3, averageAspect: 1.5 })).toBe(
			'(max-width: 698px) calc(100vw - 32px), 648px',
		)
	})
})

// a random justified gallery: the client packs a sample of `randomCount` with a row height inverse to
// the sample's mean frame, so a cell is widest beside the narrowest frames of the pool
describe('random justified gallery sizes', () => {
	const pool = [1, 1, 3, 3]

	it("takes a cell's own frame and the narrowest rest of the pool as the sample's mean", () => {
		expect(worstSampleAverageAspect(pool, 0, 2)).toBe(1)
		expect(worstSampleAverageAspect(pool, 2, 2)).toBe(2)
		expect(worstSampleAverageAspect(pool, 2, 3)).toBe(5 / 3)
		expect(worstSampleAverageAspect(pool, 0, 1)).toBe(1)
	})

	it('promises a square the 316px it draws beside the other square in a 648px block', () => {
		// two squares in two columns of 648px with a 16px gap: each (648 - 16) / 2 wide
		const rows = resolveGalleryJustified(
			[
				{ id: 'a', width: 1, height: 1 },
				{ id: 'b', width: 1, height: 1 },
			],
			648,
			{ columns: 2, gap: 16, frame: 0 },
		)
		expect(rows[0]!.cells[0]!.width).toBe(316)
		const options = { aspect: 1, gap: 16 }
		const worst = worstSampleAverageAspect(pool, 0, 2)
		expect(
			sizeAt(gallerySizes(2, 'justified', { ...options, averageAspect: worst }), 680),
		).toBeGreaterThanOrEqual(316)
		// the pool's mean of 2 promises half of it
		expect(
			sizeAt(gallerySizes(2, 'justified', { ...options, averageAspect: 2 }), 680),
		).toBeLessThan(316)
	})

	it('covers every sample of the pool at every block width', () => {
		const aspects = [0.67, 1, 1.5, 2.4, 3]
		const count = 3
		const samples = [
			[0, 1, 2],
			[0, 1, 3],
			[0, 1, 4],
			[0, 2, 3],
			[0, 2, 4],
			[0, 3, 4],
			[1, 2, 3],
			[1, 2, 4],
			[1, 3, 4],
			[2, 3, 4],
		]
		const options = { gap: 8, outsidePercent: 30 }
		const sizes = aspects.map((aspect, index) =>
			gallerySizes(3, 'justified', {
				...options,
				aspect,
				averageAspect: worstSampleAverageAspect(aspects, index, count),
			}),
		)
		for (let viewport = 320; viewport <= 1200; viewport += 1) {
			const width = Math.min(viewport - 32, 648 * 1.6)
			for (const sample of samples) {
				const items = sample.map((index) => ({
					id: String(index),
					width: aspects[index]!,
					height: 1,
				}))
				for (const row of resolveGalleryJustified(items, width, {
					columns: 3,
					gap: 8,
					frame: 0,
				}))
					for (const cell of row.cells)
						expect(
							sizeAt(sizes[Number(cell.id)]!, viewport),
							`cell ${cell.id} of ${sample.join(',')} at ${viewport}px`,
						).toBeGreaterThanOrEqual(cell.width - 1e-6)
			}
		}
	})
})

// a justified gallery without JS draws the flex fallback of gallery.astro; a static one is then packed
// by the coordinator, so its cells take the wider of the two
describe('justifiedGallerySizes', () => {
	const fourLandscapes = [1.5, 1.5, 1.5, 1.5]
	// prose 832 is an 800px block from an 832px viewport on
	const options = { columns: 3, gap: 16, proseOuterWidth: 832 }

	it('promises the 392px the flex fallback stretches a first row of two to', () => {
		expect(
			flexJustifiedWidths(fourLandscapes, 800, {
				rowHeight: GALLERY_FLEX_ROW_HEIGHT_PX,
				gap: 16,
			}).slice(0, 2),
		).toEqual([392, 392])
		const sizes = justifiedGallerySizes(fourLandscapes, { ...options, client: true })
		expect(sizeAt(sizes[0]!, 1440)).toBeGreaterThanOrEqual(392)
		expect(sizeAt(sizes[1]!, 1440)).toBeGreaterThanOrEqual(392)
		// the coordinator alone packs three to a row, 256px each
		const rows = resolveGalleryJustified(
			fourLandscapes.map((aspect, index) => ({
				id: String(index),
				width: aspect,
				height: 1,
			})),
			800,
			{ columns: 3, gap: 16, frame: 0 },
		)
		expect(rows[0]!.cells.map((cell) => cell.width)).toEqual([256, 256, 256])
	})

	it('covers the flex fallback and, for a static gallery, the coordinator at every width', () => {
		const aspects = [0.67, 1.5, 3, 1, 2.4, 0.8, 1.5]
		for (const frame of [0, 5]) {
			const layout = { columns: 3, gap: 8, frame, outsidePercent: 30 }
			const fallback = justifiedGallerySizes(aspects, { ...layout, client: false })
			const both = justifiedGallerySizes(aspects, { ...layout, client: true })
			const items = aspects.map((aspect, index) => ({
				id: String(index),
				width: aspect,
				height: 1,
			}))
			for (let viewport = 320; viewport <= 1200; viewport += 1) {
				const width = Math.min(viewport - 32, 648 * 1.6)
				const label = `frame ${frame} at ${viewport}px`
				const flex = flexJustifiedWidths(aspects, width, {
					rowHeight: GALLERY_FLEX_ROW_HEIGHT_PX,
					gap: 8,
					frame,
				})
				flex.forEach((drawn, index) => {
					expect(sizeAt(fallback[index]!, viewport), label).toBeGreaterThanOrEqual(drawn)
					expect(sizeAt(both[index]!, viewport), label).toBeGreaterThanOrEqual(drawn)
				})
				for (const row of resolveGalleryJustified(items, width, layout))
					for (const cell of row.cells)
						expect(
							sizeAt(both[Number(cell.id)]!, viewport),
							label,
						).toBeGreaterThanOrEqual(cell.width)
			}
		}
	})

	it('also covers the layout a scrollbar narrows the viewport to', () => {
		const aspects = [1.5, 1.5, 1.5, 1.5]
		const sizes = justifiedGallerySizes(aspects, { ...options, client: true })
		for (let viewport = 400; viewport <= 900; viewport += 1)
			for (const scrollbar of [15, 17]) {
				const width = Math.min(viewport - scrollbar - 32, 800)
				const drawn = flexJustifiedWidths(aspects, width, {
					rowHeight: GALLERY_FLEX_ROW_HEIGHT_PX,
					gap: 16,
				})
				drawn.forEach((cell, index) =>
					expect(sizeAt(sizes[index]!, viewport)).toBeGreaterThanOrEqual(cell),
				)
			}
	})

	it('gives the first cell the whole block in a prose of 480px or less with mobileFirstOnly', () => {
		const sizes = justifiedGallerySizes([3, 1, 1], {
			columns: 3,
			client: true,
			frame: 3,
			mobileFirstOnly: true,
			proseOuterWidth: 512,
			outsidePercent: 30,
		})
		for (const viewport of [360, 400, 512, 1440])
			expect(sizeAt(sizes[0]!, viewport)).toBeGreaterThanOrEqual(
				Math.min(viewport, 512) - 32 - 6,
			)
	})

	it('steps the promise, so a cell gets a few conditions, not one per row change', () => {
		const sizes = justifiedGallerySizes([0.67, 1.5, 3, 1, 2.4, 0.8, 1.5], {
			columns: 3,
			client: true,
			outsidePercent: 30,
		})
		for (const value of sizes) {
			expect(value).toMatch(/^(\(max-width: \d+px\) \d+px, )*\d+px$/)
			expect(value.split(', ').length).toBeLessThan(25)
		}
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
	const block = { columns: 3, gap: 16, count: 6, minColumnWidth: 300 }

	// the drawn width of a card at a layout width (the viewport less its scrollbar), from the CSS: the
	// block's container, then the columns of `card-grid.css` (auto-fit below 720px, collapsing the
	// tracks the cards leave empty) or of the `card-masonry.css` multicol
	function drawnCard(
		options: Parameters<typeof moreDocumentsSizes>[0],
		viewport: number,
	): number {
		const containers = options.containers ?? { prose: 680, medium: 960, standard: 1200 }
		const container =
			options.width === 'prose'
				? Math.min(viewport, containers.prose) - 32
				: Math.min(
						viewport - 32,
						options.width === 'medium' ? containers.medium : containers.standard,
					)
		const gap = options.gap!
		let columns: number
		if (options.layout === 'grid') {
			columns =
				container >= 720
					? options.columns!
					: Math.max(1, Math.min(options.count, Math.floor((container + gap) / 236)))
		} else {
			const fit = Math.floor((container + gap) / (options.minColumnWidth + gap))
			columns = Math.min(options.columns!, Math.max(1, fit))
		}
		return (container - (columns - 1) * gap) / columns
	}

	it('auto-fits a narrow grid like card-grid.css: two 316px tracks, not a quarter', () => {
		const options = {
			...block,
			layout: 'grid',
			width: 'prose',
			columns: 4,
			count: 4,
		} as const
		const sizes = moreDocumentsSizes(options)
		expect(sizeAt(sizes, 680)).toBe(316)
		expect(sizes.split(', ').at(-1)).toBe('316px')
	})

	it('gives a single card of an auto-fit grid the whole container', () => {
		const containers = { prose: 680, medium: 700, standard: 1200 }
		const sizes = moreDocumentsSizes({
			...block,
			layout: 'grid',
			width: 'medium',
			count: 1,
			containers,
		})
		expect(cardGridColumns(700, { columns: 3, gap: 16, count: 1 })).toBe(1)
		expect(sizes.split(', ').at(-1)).toBe('700px')
		expect(sizeAt(sizes, 732)).toBe(700)
	})

	it('splits a grid of at least 720px into exactly its columns', () => {
		const sizes = moreDocumentsSizes({ ...block, layout: 'grid', width: 'medium' })
		expect(sizes.split(', ').at(-1)).toBe('310px')
		expect(sizeAt(sizes, 1400)).toBe(310)
	})

	it('sizes a one-column wide masonry at the block width, not 25vw', () => {
		const sizes = moreDocumentsSizes({ ...block, layout: 'masonry', width: 'wide', columns: 1 })
		expect(sizeAt(sizes, 1000)).toBe(968)
	})

	it('counts the masonry columns of a medium block from its minimum column width', () => {
		const sizes = moreDocumentsSizes({ ...block, layout: 'masonry', width: 'medium' })
		expect(sizes).toContain('(max-width: 1009px) calc((100vw - 64px) / 3)')
		expect(sizes.split(', ').at(-1)).toBe('310px')
		// from 992 the 960px block holds 3 columns of 309.33; the fixed tail waits out the scrollbar
		expect(sizeAt(sizes, 992)).toBeCloseTo((960 - 32) / 3)
		expect(sizeAt(sizes, 1010)).toBe(310)
	})

	it("takes the containers from the site's layout, wide from layout.standard", () => {
		const containers = { prose: 760, medium: 1000, standard: 1600 }
		const last = (options: Parameters<typeof moreDocumentsSizes>[0]) =>
			moreDocumentsSizes(options).split(', ').at(-1)
		expect(last({ ...block, layout: 'grid', width: 'prose', columns: 2, containers })).toBe(
			'356px',
		)
		expect(last({ ...block, layout: 'grid', width: 'medium', columns: 4, containers })).toBe(
			'238px',
		)
		expect(last({ ...block, layout: 'grid', width: 'wide', columns: 4, containers })).toBe(
			'388px',
		)
	})

	it('never promises less than the card draws, with a scrollbar or a fractional viewport', () => {
		for (const layout of ['grid', 'masonry'] as const)
			for (const width of ['prose', 'medium', 'wide'] as const)
				for (const columns of [1, 2, 3, 4])
					for (const count of [1, 2, 5]) {
						const options = { ...block, layout, width, columns, count }
						const sizes = moreDocumentsSizes(options)
						for (let pixel = 320; pixel <= 1920; pixel += 1)
							for (const viewport of [pixel, pixel + 0.5])
								for (const scrollbar of [0, 15]) {
									const drawn = drawnCard(options, viewport - scrollbar)
									const promised = sizeAt(sizes, viewport)
									if (promised < drawn - 1e-6)
										expect.fail(
											`${layout} ${width} ${columns}x${count} at ${viewport} (scrollbar ${scrollbar}): ${promised} for ${drawn}`,
										)
								}
					}
	})

	it('widens every part by the crop of a cover in a fixed frame', () => {
		const options = { ...block, layout: 'grid', width: 'medium' } as const
		const sizes = moreDocumentsSizes({ ...options, cropScale: 2 })
		for (let viewport = 320; viewport <= 1400; viewport += 1)
			for (const scrollbar of [0, 15])
				expect(sizeAt(sizes, viewport)).toBeGreaterThanOrEqual(
					2 * drawnCard(options, viewport - scrollbar) - 1e-6,
				)
		expect(sizes.split(', ').at(-1)).toBe(`${Math.ceil(((960 - 32) / 3) * 2)}px`)
	})

	it('keeps the list literal', () => {
		expect(
			moreDocumentsSizes({ layout: 'list', width: 'prose', count: 3, minColumnWidth: 300 }),
		).toBe(SURFACE_SIZES.documentListItem)
	})
})

describe('cardCropScale', () => {
	it('widens a cover by how much wider the photo is than its frame', () => {
		expect(cardCropScale('portrait', 3 / 2)).toBeCloseTo(9 / 4)
		expect(cardCropScale('square', 3 / 2)).toBeCloseTo(3 / 2)
		expect(cardCropScale('vista', 3)).toBeCloseTo(3 / (17 / 8))
	})

	it('is 1 without a fixed frame or for a photo no wider than the frame', () => {
		expect(cardCropScale(undefined, 3)).toBe(1)
		expect(cardCropScale('original', 3)).toBe(1)
		expect(cardCropScale('landscape', 3 / 2)).toBe(1)
		expect(cardCropScale('pano', 3 / 2)).toBe(1)
	})
})

describe('documentListItemSizes', () => {
	it('keeps the row estimate and widens each part by the crop', () => {
		expect(documentListItemSizes()).toBe(SURFACE_SIZES.documentListItem)
		expect(documentListItemSizes(0.5)).toBe(SURFACE_SIZES.documentListItem)
		expect(documentListItemSizes(1.5)).toBe('(max-width: 1023.98px) 150vw, 67.5vw')
	})

	it('keeps the stacked full width up to the 1024px break of card-list.css, fractions included', () => {
		for (const viewport of [1023, 1023.5, 1023.98])
			expect(sizeAt(documentListItemSizes(), viewport), `at ${viewport}`).toBe(viewport)
		expect(sizeAt(documentListItemSizes(), 1024)).toBeCloseTo(0.45 * 1024)
	})
})

describe('documentIndexSizes', () => {
	const masonry = { minColumnWidth: 300, gap: 24, maxColumns: 3 }
	const grid = { columns: 3, gap: 16 }
	const options = { container: 1200, masonry, grid, count: 6 }

	// the drawn width of a card at a layout width (the viewport less its scrollbar): the page's
	// `.content--<width>`, then the columns of `card-grid.css` or of the `card-masonry.css` multicol
	function drawnCard(layout: 'grid' | 'masonry', container: number, viewport: number): number {
		const width = Math.min(viewport, container) - 32
		const columns =
			layout === 'grid'
				? width >= 720
					? grid.columns
					: Math.max(1, Math.min(options.count, Math.floor((width + grid.gap) / 236)))
				: Math.min(
						masonry.maxColumns,
						Math.max(
							1,
							Math.floor(
								(width + masonry.gap) / (masonry.minColumnWidth + masonry.gap),
							),
						),
					)
		const gap = layout === 'grid' ? grid.gap : masonry.gap
		return (width - (columns - 1) * gap) / columns
	}

	it('gives a masonry card of a 641px viewport the one column it draws, not half of it', () => {
		const sizes = documentIndexSizes({ ...options, layout: 'masonry' })
		expect(sizeAt(sizes, 641)).toBeGreaterThanOrEqual(609)
		expect(sizes.split(', ').at(-1)).toBe(`${Math.ceil((1168 - 48) / 3)}px`)
	})

	it('counts the grid columns from portfolio.grid and the number of cards', () => {
		const sizes = documentIndexSizes({ ...options, layout: 'grid' })
		expect(sizes.split(', ').at(-1)).toBe(`${Math.ceil((1168 - 32) / 3)}px`)
		const one = documentIndexSizes({ ...options, layout: 'grid', count: 1 })
		expect(sizeAt(one, 700)).toBe(668)
	})

	it('keeps the list estimate', () => {
		expect(documentIndexSizes({ ...options, layout: 'list' })).toBe(
			SURFACE_SIZES.documentListItem,
		)
	})

	it('widens a cropped cover: a 3:2 photo in a 2:3 frame of a 300px card asks for 675px', () => {
		const cropped = { ...options, container: 964, layout: 'grid' as const }
		expect(sizeAt(documentIndexSizes(cropped), 1440)).toBe(300)
		const sizes = documentIndexSizes({ ...cropped, cropScale: cardCropScale('portrait', 1.5) })
		expect(sizeAt(sizes, 1440)).toBeGreaterThanOrEqual(675)
		for (let viewport = 320; viewport <= 1000; viewport += 1)
			expect(sizeAt(sizes, viewport), `at ${viewport}`).toBeGreaterThanOrEqual(
				drawnCard('grid', 964, viewport) * 2.25 - 1e-6,
			)
	})

	it('never promises less than the card draws, with a scrollbar or a fractional viewport', () => {
		for (const layout of ['grid', 'masonry'] as const)
			for (const container of [680, 960, 1200, 1440]) {
				const sizes = documentIndexSizes({ ...options, container, layout })
				for (let pixel = 320; pixel <= 1920; pixel += 1)
					for (const viewport of [pixel, pixel + 0.5])
						for (const scrollbar of [0, 15]) {
							const drawn = drawnCard(layout, container, viewport - scrollbar)
							const promised = sizeAt(sizes, viewport)
							if (promised < drawn - 1e-6)
								expect.fail(
									`${layout} ${container} at ${viewport} (scrollbar ${scrollbar}): ${promised} for ${drawn}`,
								)
						}
			}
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
		const [sizes] = albumGridSizes(rect, [1.5], 1920)
		expect(sizes!.split(', ').at(-1)).toBe(`${Math.ceil((1384 - 3 * 12) / 4)}px`)
		expect(sizes).toContain('(max-width: 1919px) calc((75vw - ')
		expect(sizes).not.toBe(albumGridSizes(rect, [1.5])[0])
	})

	it('covers a photo a fractional viewport below the aside breakpoint still stacks', () => {
		// at 1023px the 800px stacked grid shrinks a 900px-wide 3:1 photo to 800; at 1023.5px the
		// browser fails `(max-width: 1023px)` but still lays out the stacked grid
		const justified: ResolvedAlbumLayout = {
			layout: 'justified',
			settings: { targetRowHeight: 300, gap: 12, tolerance: 0.25 },
		}
		const [sizes] = albumGridSizes(justified, [3], 832)
		expect(sizeAt(sizes!, 1023)).toBeGreaterThanOrEqual(800)
		expect(sizeAt(sizes!, 1024)).toBeGreaterThanOrEqual(800)
	})

	it('sizes a justified photo from its row, not a blanket 400px', () => {
		const justified: ResolvedAlbumLayout = {
			layout: 'justified',
			settings: { targetRowHeight: 300, gap: 12, tolerance: 0.25 },
		}
		const [wide] = albumGridSizes(justified, [2])
		expect(sizeAt(wide!, 1440)).toBeGreaterThanOrEqual(600)
	})

	it('covers every justified photo at every viewport, the scrollbar included', () => {
		const settings = { targetRowHeight: 240, gap: 12, tolerance: 0.25 }
		const aspects = [1.5, 0.67, 2.4, 1, 3, 1.5, 0.8]
		for (const container of [960, 1440, 1920]) {
			const sizes = albumGridSizes({ layout: 'justified', settings }, aspects, container)
			for (let viewport = 320; viewport <= container + 100; viewport += 1)
				for (const scrollbar of [0, 15]) {
					const inner = Math.min(viewport - scrollbar, container) - 32
					const width = viewport < 1024 ? inner : 0.75 * inner - 32
					flexJustifiedWidths(aspects, width, {
						rowHeight: 240,
						gap: 12,
					}).forEach((drawn, index) =>
						expect(
							sizeAt(sizes[index]!, viewport),
							`photo ${index} in ${container} at ${viewport}px`,
						).toBeGreaterThanOrEqual(drawn),
					)
				}
		}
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
		const settings = { columns: 3, gap: 16, count: 6 }
		expect(cardGridColumns(720, settings)).toBe(3)
		expect(cardGridColumns(1024, settings)).toBe(3)
		expect(cardGridColumns(719, settings)).toBe(3) // (719+16)/(220+16) = 3.1
		expect(cardGridColumns(568, settings)).toBe(2)
		expect(cardGridColumns(343, settings)).toBe(1)
	})

	it('collapses the auto-fit tracks the cards leave empty, never the exact ones', () => {
		expect(cardGridColumns(619, { columns: 3, gap: 16, count: 1 })).toBe(1)
		expect(cardGridColumns(619, { columns: 3, gap: 16, count: 2 })).toBe(2)
		expect(cardGridColumns(720, { columns: 3, gap: 16, count: 1 })).toBe(3)
	})

	it('gives a lone Portfolio album the whole main column, many albums the grid columns', () => {
		const rule = (count: number) => ({
			columns: (width: number) => cardGridColumns(width, { columns: 3, gap: 16, count }),
			gap: 16,
		})
		// the main column is 619px at a 651px viewport
		expect(galleryAsideContainerWidth(651)).toBe(619)
		expect(sizeAt(galleryAsideColumnSizes(rule(1)), 651)).toBeCloseTo(619)
		expect(sizeAt(galleryAsideColumnSizes(rule(6)), 651)).toBeCloseTo((619 - 16) / 2)
		// from a 720px column the grid has its 3 columns, whatever the count
		for (const viewport of [800, 1100, 1440])
			expect(sizeAt(galleryAsideColumnSizes(rule(1)), viewport)).toBe(
				sizeAt(galleryAsideColumnSizes(rule(6)), viewport),
			)
		expect(sizeAt(galleryAsideColumnSizes(rule(6)), 1440)).toBe(Math.ceil((1024 - 2 * 16) / 3))
	})

	it('gives a lone Portfolio album its whole track at a fractional viewport or with a scrollbar', () => {
		const settings = { columns: 3, gap: 16 }
		// the grid at a layout width (the viewport less its scrollbar); the aside breakpoint is a media
		// query on the viewport itself
		const drawn = (viewport: number, scrollbar: number, count: number) => {
			const inner = Math.min(viewport - scrollbar, 1440) - 32
			const width = viewport < 1024 ? inner : 0.75 * inner - 32
			const columns = cardGridColumns(width, { ...settings, count })
			return (width - (columns - 1) * settings.gap) / columns
		}
		const sizesOf = (count: number) =>
			galleryAsideColumnSizes({
				columns: (width) => cardGridColumns(width, { ...settings, count }),
				gap: settings.gap,
			})
		const lone = sizesOf(1)
		// a 719.88px column at 1034.5px and a 716.5px one at 1045px with a 15px scrollbar: one track each
		expect(sizeAt(lone, 1034.5)).toBeGreaterThanOrEqual(drawn(1034.5, 0, 1))
		expect(drawn(1034.5, 0, 1)).toBeCloseTo(719.875)
		expect(sizeAt(lone, 1045)).toBeGreaterThanOrEqual(drawn(1045, 15, 1))
		expect(drawn(1045, 15, 1)).toBeCloseTo(716.5)
		for (const count of [1, 2, 6]) {
			const sizes = sizesOf(count)
			for (let pixel = 320; pixel <= 1920; pixel += 1)
				for (const viewport of [pixel, pixel + 0.5])
					for (const scrollbar of [0, 15]) {
						const card = drawn(viewport, scrollbar, count)
						if (sizeAt(sizes, viewport) < card - 1e-6)
							expect.fail(
								`${count} albums at ${viewport} (scrollbar ${scrollbar}): ${sizeAt(sizes, viewport)} for ${card}`,
							)
					}
		}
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
		expect(
			parts.slice(0, -1).every((part) => /^\(max-width: [\d.]+px\) calc\(/.test(part)),
		).toBe(true)
		// at 1024 the full-width grid formula gives way to the 75 % column formula
		expect(sizes).toContain('(max-width: 1023.98px) calc((100vw - 56px) / 3)')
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
