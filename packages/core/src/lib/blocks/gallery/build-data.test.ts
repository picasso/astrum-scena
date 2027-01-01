import { describe, expect, it } from 'vitest'

import { ROOT_ROUTES } from '../../content/__fixtures__/routes.ts'
import {
	gallerySizes,
	justifiedGallerySizes,
	worstSampleAverageAspect,
} from '../../portfolio/sizes.ts'
import { albums, galleryContext } from './__fixtures__/index.ts'
import { GALLERY_FRAME_PX, resolveGallery } from './build-data.ts'
import { parseGalleryProps } from './schema.ts'

const ids = (candidates: { imageId: string }[]): string[] => candidates.map((c) => c.imageId)
const aspects = (candidates: { width: number; height: number }[]): number[] =>
	candidates.map((c) => c.width / c.height)
const sizesOf = (candidates: { model: { sizes: string } }[]): string[] =>
	candidates.map((c) => c.model.sizes)

describe('resolveGallery — static', () => {
	it('preserves the requested symmetric outside breakout in the view model', () => {
		const vm = resolveGallery(
			parseGalleryProps({ albumId: 'al-a', outside: 20 }),
			galleryContext(),
		)
		expect(vm.outside).toBe(20)
	})

	it('renders a full album pool in canonical order, no template candidates', () => {
		const vm = resolveGallery(parseGalleryProps({ albumId: 'al-a' }), galleryContext())
		expect(vm.dynamic).toBe(false)
		expect(ids(vm.active)).toEqual(['p-land', 'p-square'])
		expect(vm.candidates).toEqual([])
		// a Gallery cell takes the full ladder: the block can span the whole breakout
		expect(vm.active[0]!.model.width).toBe(1500)
	})

	it('sizes a static justified cell from the rows of the whole set, with JS and without', () => {
		const contentGaps = { none: 0, tiny: 4, small: 8, medium: 12, large: 16 }
		const vm = resolveGallery(
			parseGalleryProps({
				imageSetId: 'set-main',
				layout: 'justified',
				columns: 2,
				gap: 'small',
				frame: 'medium',
				outside: 20,
			}),
			galleryContext({ contentGaps }),
		)
		const expected = justifiedGallerySizes(aspects(vm.active), {
			columns: 2,
			client: true,
			gap: 8,
			frame: GALLERY_FRAME_PX.medium,
			outsidePercent: 20,
			mobileFirstOnly: true,
		})
		expect(sizesOf(vm.active)).toEqual(expected)
		expect(new Set(expected).size).toBeGreaterThan(1)
		// without the coordinator's rows the promise differs
		expect(expected).not.toEqual(
			justifiedGallerySizes(aspects(vm.active), {
				columns: 2,
				client: false,
				gap: 8,
				frame: GALLERY_FRAME_PX.medium,
				outsidePercent: 20,
				mobileFirstOnly: true,
			}),
		)
	})

	it("sizes a lone justified cell for the whole block of the site's prose width", () => {
		const vm = resolveGallery(
			parseGalleryProps({
				images: ['p-land'],
				layout: 'justified',
				columns: 1,
				frame: 'none',
			}),
			galleryContext({ proseOuterWidth: 960 }),
		)
		// the coordinator stretches the lone cell across the 928px block
		const desktop = Number(/(\d+)px$/.exec(vm.active[0]!.model.sizes)![1])
		expect(desktop).toBeGreaterThanOrEqual(928)
	})

	it("bounds a cell by the site's prose width", () => {
		const vm = resolveGallery(
			parseGalleryProps({ albumId: 'al-a', columns: 1 }),
			galleryContext({ proseOuterWidth: 960 }),
		)
		expect(vm.active[0]!.model.sizes).toBe(gallerySizes(1, 'rect', { proseOuterWidth: 960 }))
	})

	it("counts the columns with the theme's px of the block's gap and its mobileFirstOnly", () => {
		const contentGaps = { none: 0, tiny: 4, small: 8, medium: 12, large: 16 }
		const sizesOf = (props: object) =>
			resolveGallery(
				parseGalleryProps({ albumId: 'al-a', layout: 'rect', columns: 3, ...props }),
				galleryContext({ contentGaps }),
			).active[1]!.model.sizes
		expect(sizesOf({ gap: 'large' })).toBe(
			gallerySizes(3, 'rect', { gap: 16, mobileFirstOnly: true }),
		)
		expect(sizesOf({ gap: 'none', mobileFirstOnly: false })).toBe(gallerySizes(3, 'rect'))
		expect(sizesOf({ gap: 'large' })).not.toBe(sizesOf({ gap: 'none' }))
	})

	it('widens a square cell by the crop of a landscape photo, not a square one', () => {
		const vm = resolveGallery(
			parseGalleryProps({ albumId: 'al-a', layout: 'square', columns: 3 }),
			galleryContext(),
		)
		const { width, height } =
			galleryContext().catalog.manifest.photos['p-land']!.derivatives[0]!
		expect(width / height).toBeGreaterThan(1)
		const sizes = new Map(vm.active.map((item) => [item.imageId, item.model.sizes]))
		expect(sizes.get('p-land')).toBe(
			gallerySizes(3, 'square', { aspect: width / height, mobileFirstOnly: true }),
		)
		expect(sizes.get('p-land')).not.toBe(sizes.get('p-square'))
		expect(sizes.get('p-square')).toBe(gallerySizes(3, 'square', { mobileFirstOnly: true }))
	})

	it('applies image-set order + priority to the full static pool', () => {
		const vm = resolveGallery(
			parseGalleryProps({ imageSetId: 'set-main', layout: 'square' }),
			galleryContext(),
		)
		// pool source order [p-land, p-square, p-tall, p-land2]; favorites-first -> [p-tall,p-land2,p-land,p-square];
		// priority [p-tall] already on top.
		expect(ids(vm.active)).toEqual(['p-tall', 'p-land2', 'p-land', 'p-square'])
		expect(vm.candidates).toEqual([])
	})
})

describe('resolveGallery — dynamic', () => {
	it('keeps the full pool as template candidates and a canonical first-N noscript slice', () => {
		const vm = resolveGallery(
			parseGalleryProps({ imageSetId: 'set-main', layout: 'square', randomCount: 3 }),
			galleryContext(),
		)
		expect(vm.dynamic).toBe(true)
		expect(ids(vm.candidates)).toEqual(['p-land', 'p-square', 'p-tall', 'p-land2'])
		// noscript = order+priority then first 3
		expect(ids(vm.active)).toEqual(['p-tall', 'p-land2', 'p-land'])
		expect(vm.order).toBe('favorites-first')
		expect(vm.priorityPhotoIds).toEqual(['p-tall'])
	})

	it('sizes a random justified cell for the widest sample it can land in, its noscript copy for the fallback rows', () => {
		const vm = resolveGallery(
			parseGalleryProps({
				imageSetId: 'set-main',
				layout: 'justified',
				columns: 3,
				randomCount: 2,
				frame: 'thin',
			}),
			galleryContext(),
		)
		const pool = aspects(vm.candidates)
		expect(sizesOf(vm.candidates)).toEqual(
			pool.map((aspect, index) =>
				gallerySizes(3, 'justified', {
					aspect,
					averageAspect: worstSampleAverageAspect(pool, index, 2),
					mobileFirstOnly: true,
				}),
			),
		)
		expect(sizesOf(vm.active)).toEqual(
			justifiedGallerySizes(aspects(vm.active), {
				columns: 3,
				client: false,
				frame: GALLERY_FRAME_PX.thin,
				mobileFirstOnly: true,
			}),
		)
		// a `<noscript>` cell is a copy: its pool entry keeps the sample promise
		const first = vm.active[0]!
		const pooled = vm.candidates.find((candidate) => candidate.imageId === first.imageId)!
		expect(pooled).not.toBe(first)
		expect(pooled.model.sizes).not.toBe(first.model.sizes)
	})

	it('filters a dynamic rect gallery to width/height >= 4/3 before the pool check', () => {
		const vm = resolveGallery(
			parseGalleryProps({ imageSetId: 'set-main', layout: 'rect', randomCount: 2 }),
			galleryContext(),
		)
		// p-square (1.0) and p-tall (0.667) dropped; landscapes remain
		expect(ids(vm.candidates)).toEqual(['p-land', 'p-land2'])
	})

	it('errors when the permanent pool is smaller than randomCount', () => {
		expect(() =>
			resolveGallery(
				parseGalleryProps({ imageSetId: 'set-main', layout: 'rect', randomCount: 3 }),
				galleryContext(),
			),
		).toThrow(/pool has 2 images after permanent filters but randomCount=3/)
	})

	it('reports ignored lower sources but keeps the top source', () => {
		const vm = resolveGallery(
			parseGalleryProps({
				imageSetId: 'set-main',
				albumId: 'al-a',
				layout: 'square',
				randomCount: 2,
			}),
			galleryContext(),
		)
		expect(vm.ignoredSources).toEqual(['album'])
	})
})

describe('resolveGallery — overrides, focal point and captions', () => {
	it('applies explicit image overrides (alt="", caption=false, action, focalPoint)', () => {
		const vm = resolveGallery(
			parseGalleryProps({
				images: [
					{
						imageId: 'p-tall',
						alt: '',
						caption: false,
						action: { type: 'album', albumId: 'al-a' },
						focalPoint: { x: 10, y: 20 },
					},
					'p-square',
				],
			}),
			galleryContext(),
		)
		const tall = vm.active[0]!
		expect(tall.model.alt).toBe('')
		expect(tall.caption).toBeUndefined()
		expect(tall.focalPoint).toEqual({ x: 10, y: 20 })
		expect(tall.action.kind).toBe('link')
		if (tall.action.kind === 'link') {
			expect(tall.action.href).toContain('/al-a/')
			// decorative image still gets an accessible name from the catalog
			expect(tall.action.label).toBeTruthy()
		}

		const square = vm.active[1]!
		expect(square.caption).toBe('Square caption')
		expect(square.action.kind).toBe('lightbox')
	})

	it('links an album action by the addresses of the site', () => {
		const vm = resolveGallery(
			parseGalleryProps({
				images: [{ imageId: 'p-tall', action: { type: 'album', albumId: 'al-a' } }],
			}),
			galleryContext({ locale: 'ru', routes: ROOT_ROUTES }),
		)
		expect(vm.active[0]!.action).toMatchObject({ kind: 'link', href: '/albums/al-a/' })
	})

	it('reads focal point from the catalog for album/set sources and defaults to centre', () => {
		const vm = resolveGallery(parseGalleryProps({ albumId: 'al-b' }), galleryContext())
		const byId = new Map(vm.active.map((c) => [c.imageId, c]))
		expect(byId.get('p-tall')!.focalPoint).toEqual({ x: 42.5, y: 30 })
		expect(byId.get('p-square')!.focalPoint).toEqual({ x: 50, y: 50 })
	})
})

describe('resolveGallery — actions and lightbox', () => {
	it('builds lightbox pswp payload with the resolved caption when enabled', () => {
		const vm = resolveGallery(parseGalleryProps({ images: ['p-square'] }), galleryContext())
		const action = vm.active[0]!.action
		expect(action.kind).toBe('lightbox')
		if (action.kind === 'lightbox') {
			expect(action.pswp.width).toBe(1000)
			expect(action.pswp.caption).toBe('Square caption')
			expect(action.pswp.srcset).toContain('1000w')
		}
		expect(vm.hasLightbox).toBe(true)
	})

	it('resolves a single-album photo action and errors on ambiguous / orphan photos', () => {
		const single = resolveGallery(
			parseGalleryProps({ images: [{ imageId: 'p-land', action: 'photo' }] }),
			galleryContext(),
		)
		if (single.active[0]!.action.kind === 'link') {
			expect(single.active[0]!.action.href).toContain('/al-a/p-land/')
		}
		expect(() =>
			resolveGallery(
				parseGalleryProps({ images: [{ imageId: 'p-square', action: 'photo' }] }),
				galleryContext(),
			),
		).toThrow(/ambiguous/)
		expect(() =>
			resolveGallery(
				parseGalleryProps({ images: [{ imageId: 'p-orphan', action: 'photo' }] }),
				galleryContext(),
			),
		).toThrow(/no routable/)
	})

	it('errors on an unsafe custom link and an unpublished album target', () => {
		expect(() =>
			resolveGallery(
				parseGalleryProps({
					images: [
						{
							imageId: 'p-land',
							action: { type: 'custom', href: 'javascript:alert(1)' },
						},
					],
				}),
				galleryContext(),
			),
		).toThrow(/not an allowed link/)
		expect(() =>
			resolveGallery(
				parseGalleryProps({
					images: [
						{ imageId: 'p-land', action: { type: 'album', albumId: 'al-orphan' } },
					],
				}),
				galleryContext(),
			),
		).toThrow(/not a published album/)
	})

	it('marks action=none non-interactive and excludes it from the lightbox group', () => {
		const vm = resolveGallery(
			parseGalleryProps({ albumId: 'al-a', action: 'none' }),
			galleryContext(),
		)
		expect(vm.active.every((c) => c.action.kind === 'none')).toBe(true)
		expect(vm.hasLightbox).toBe(false)
	})
})

describe('resolveGallery — drafts', () => {
	// al-a with the draft between its two published photos
	const withDraft = () =>
		galleryContext({
			albums: albums.map((album) =>
				album.id === 'al-a'
					? {
							...album,
							data: { ...album.data, photoIds: ['p-land', 'p-draft', 'p-square'] },
						}
					: album,
			),
		})

	it('shows an album without its draft and names it', () => {
		const vm = resolveGallery(parseGalleryProps({ albumId: 'al-a' }), withDraft())
		expect(ids(vm.active)).toEqual(['p-land', 'p-square'])
		expect(vm.draftPhotoIds).toEqual(['p-draft'])
	})

	it('draws a random gallery of images from the published ones alone', () => {
		const images = ['p-land', 'p-draft', 'p-square']
		const vm = resolveGallery(
			parseGalleryProps({ images, randomCount: 2, layout: 'square' }),
			galleryContext(),
		)
		expect(ids(vm.candidates)).toEqual(['p-land', 'p-square'])
		expect(vm.draftPhotoIds).toEqual(['p-draft'])
	})

	it('names the drafts left out when fewer than randomCount photos remain', () => {
		expect(() =>
			resolveGallery(
				parseGalleryProps({ albumId: 'al-a', randomCount: 3, layout: 'square' }),
				withDraft(),
			),
		).toThrow(
			'pool has 2 images after permanent filters but randomCount=3; drafts left out: p-draft',
		)
	})

	it('names the draft when it and the rect filter leave fewer than randomCount photos', () => {
		expect(() =>
			resolveGallery(
				parseGalleryProps({ albumId: 'al-a', randomCount: 2, layout: 'rect' }),
				withDraft(),
			),
		).toThrow(
			'pool has 1 images after permanent filters but randomCount=2; drafts left out: p-draft',
		)
	})

	it('errors on an unknown photo of images with randomCount', () => {
		expect(() =>
			resolveGallery(
				parseGalleryProps({ images: ['p-land', 'p-ghost'], randomCount: 1 }),
				galleryContext(),
			),
		).toThrow(/image "p-ghost" is not a published, embeddable managed photo/)
	})
})

describe('resolveGallery — embeddability, animation and tokens', () => {
	it('errors when an explicit image is a draft (non-embeddable)', () => {
		expect(() =>
			resolveGallery(parseGalleryProps({ images: ['p-draft'] }), galleryContext()),
		).toThrow(/not a published, embeddable managed photo/)
	})

	it('errors when an image set references an unknown direct photo', () => {
		const ctx = galleryContext({ imageSets: { bad: { photoIds: ['p-ghost'] } } })
		expect(() => resolveGallery(parseGalleryProps({ imageSetId: 'bad' }), ctx)).toThrow(
			/unknown photoId "p-ghost"/,
		)
	})

	it('derives lightbox animation from layout and maps gap/frame tokens to px', () => {
		expect(
			resolveGallery(parseGalleryProps({ albumId: 'al-a' }), galleryContext()).animation,
		).toBe('fade')
		expect(
			resolveGallery(
				parseGalleryProps({ albumId: 'al-a', layout: 'justified' }),
				galleryContext(),
			).animation,
		).toBe('zoom')
		const vm = resolveGallery(
			parseGalleryProps({ albumId: 'al-a', gap: 'large', frame: 'thick' }),
			galleryContext(),
		)
		expect(vm.gap).toBe('large')
		expect(vm).not.toHaveProperty('gapPx')
		expect(vm.framePx).toBe(5)
	})
})
