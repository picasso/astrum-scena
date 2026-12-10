import { DEFAULT_LAYOUT, type LayoutConfig } from '../../config/layout.ts'
import {
	galleryCropScale,
	isMobileContainer,
	resolveActualColumns,
} from '../blocks/gallery/geometry.ts'
import type { ResolvedAlbumLayout } from './album-layout.ts'
import { type PortfolioSurface, SURFACE_MEDIA } from './surface.ts'

function cappedWidth(surface: PortfolioSurface): number {
	const width = SURFACE_MEDIA[surface].maxWidth
	if (width === undefined) throw new Error(`surface "${surface}" has no media width cap`)
	return width
}

// HTML `sizes` follows component geometry; `SURFACE_MEDIA` independently caps selected files.
// Preview surfaces use at most 800 px, footer thumbnails 400 px. Banner, primary photo and
// PhotoSwipe use the full ladder, and so does a Gallery cell, which can span the whole breakout.
// documentListItem at gallery width is the ADR-0008 2× exception.
// galleryCell, wrapAround and contactsAside calculate sizes from their live layout below.
export const SURFACE_SIZES: Record<
	Exclude<PortfolioSurface, 'photoswipeSlide' | 'galleryCell' | 'wrapAround' | 'contactsAside'>,
	string
> = {
	// masonry min-column 300: 1 column below ~640px, 2 up to ~960px, then 4 in the 1440 container
	// (340px; ×2 = 680 stays under the 800 px preview cap)
	portfolioCard: '(max-width: 640px) 100vw, (max-width: 960px) 50vw, 25vw',
	documentCard: '(max-width: 640px) 100vw, (max-width: 960px) 50vw, 25vw',
	// the legacy theme's 45/55 image-text row stacks below the breakpoint; one literal serves both
	// prose and gallery widths, so it takes the upper estimate: slightly generous on prose, never
	// blurry
	documentListItem: '(max-width: 1023px) 100vw, 45vw',
	relatedPhoto: '(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 240px',
	// footer Recent Works: ~160px thumbnails, 3 columns on narrow screens and 6 on wide ones
	footerThumb: '(max-width: 640px) 30vw, 160px',
	albumGrid: '(max-width: 640px) 90vw, (max-width: 1024px) 45vw, 400px',
	bannerHero: '100vw',
	photoPrimary: '(max-width: 1200px) 100vw, 1200px',
}

// the Wrap Around block: the site's `layout.prose` includes two 16px page paddings, so the real column
// is 32px narrower. The container query stacks the float at prose <=480px, i.e. viewport <=512px;
// between 512 and the prose width the media is widthPercent of `(100vw - 32px)`, above it of the fixed
// inner column. `wrap-around.css` never lets a floated media get narrower than `--wrap-min-media`: the
// slot's min-width is `160px - outside` and the figure adds the outside back
const PROSE_INLINE_PADDING_PX = 32
const WRAP_STACK_CONTAINER_WIDTH_PX = 480
const WRAP_STACK_VIEWPORT_WIDTH_PX = WRAP_STACK_CONTAINER_WIDTH_PX + PROSE_INLINE_PADDING_PX
const WRAP_SAFE_SLOT_PERCENT = 50
const WRAP_MIN_MEDIA_PX = 160

function roundLayoutValue(value: number): number {
	return Math.round(value * 100) / 100
}

// up to two decimals, never below the value: a cell must not ask for a smaller file than it renders
function ceilLayoutValue(value: number): number {
	return Math.ceil(value * 100 - 1e-9) / 100
}

// `vw * viewport / 100 + px` up to the viewport `until`; the last segment has no `until`
type LinearSize = { until?: number; vw: number; px: number }

function linearSizeValue({ vw, px }: LinearSize): string {
	if (vw === 0) return `${px}px`
	if (px === 0) return `${vw}vw`
	return `calc(${vw}vw ${px < 0 ? '-' : '+'} ${Math.abs(px)}px)`
}

// raises every segment from `from` on to `floor` where it would fall below it; each segment grows
// with the viewport, so it lies under the floor only up to one crossing point
function floorLinearSizes(segments: LinearSize[], from: number, floor: number): LinearSize[] {
	const result: LinearSize[] = []
	let start = from
	for (const segment of segments) {
		const end = segment.until ?? Number.POSITIVE_INFINITY
		const crossing = segment.vw > 0 ? ((floor - segment.px) * 100) / segment.vw : undefined
		if (crossing === undefined ? segment.px < floor : crossing >= end) {
			result.push({ until: segment.until, vw: 0, px: floor })
		} else if (crossing !== undefined && crossing > start) {
			result.push({ until: roundLayoutValue(crossing), vw: 0, px: floor }, segment)
		} else {
			result.push(segment)
		}
		start = end
	}
	return result.filter((segment, index) => {
		const next = result[index + 1]
		return !(next && next.vw === segment.vw && next.px === segment.px)
	})
}

export function wrapAroundSizes(
	widthPercent: number,
	outsidePercent = 0,
	proseOuterWidth = DEFAULT_LAYOUT.prose,
): string {
	const proseInnerWidth = proseOuterWidth - PROSE_INLINE_PADDING_PX
	// a prose this narrow keeps the block stacked at every viewport
	if (proseInnerWidth <= WRAP_STACK_CONTAINER_WIDTH_PX)
		return (
			`(max-width: ${proseOuterWidth}px) calc(100vw - ${PROSE_INLINE_PADDING_PX}px), ` +
			`${proseInnerWidth}px`
		)
	const fluidProse = (percent: number): LinearSize => ({
		until: proseOuterWidth,
		vw: percent,
		px: -roundLayoutValue((PROSE_INLINE_PADDING_PX * percent) / 100),
	})
	const fixed: LinearSize = { vw: 0, px: Math.ceil((proseInnerWidth * widthPercent) / 100) }

	// without outside there is no safe-collapse mode. With outside, the float slot may grow only to
	// max(50%, width-outside); after that the visual media shrinks while the remaining breakout closes.
	const collapsedPercent = Math.min(
		widthPercent,
		Math.max(WRAP_SAFE_SLOT_PERCENT, widthPercent - outsidePercent),
	)
	let floated: LinearSize[]
	if (outsidePercent <= 0 || collapsedPercent >= widthPercent) {
		floated = [fluidProse(widthPercent), fixed]
	} else {
		const collapsedPx = (proseInnerWidth * collapsedPercent) / 100
		const transitionEnd = roundLayoutValue(
			proseOuterWidth + (2 * proseInnerWidth * (widthPercent - collapsedPercent)) / 100,
		)
		floated = [
			fluidProse(collapsedPercent),
			{
				until: transitionEnd,
				vw: 50,
				px: roundLayoutValue(collapsedPx - proseOuterWidth / 2),
			},
			fixed,
		]
	}

	return [
		`(max-width: ${WRAP_STACK_VIEWPORT_WIDTH_PX}px) calc(100vw - ${PROSE_INLINE_PADDING_PX}px)`,
		...floorLinearSizes(floated, WRAP_STACK_VIEWPORT_WIDTH_PX, WRAP_MIN_MEDIA_PX).map(
			(segment) =>
				segment.until === undefined
					? linearSizeValue(segment)
					: `(max-width: ${segment.until}px) ${linearSizeValue(segment)}`,
		),
	].join(', ')
}

// the contacts image (styles/pages/contacts.css): below 768 it stacks at full width minus 2×16 page
// padding. From 768 the column is widthPercent of `container − gap`, where the container is the
// site's `layout.medium` less the page padding and the gap `clamp(24px, 4vw, 40px)`: under the
// container the row is `96vw − 32px` until the gap stops growing at 1000px and `100vw − 72px` past
// it; above the container the fixed row loses the gap of the narrowest viewport there. `cropScale` is
// how much wider than the column a cover-cropped `<img>` renders when the frame is narrower than the
// photo
const CONTACTS_STACK_BELOW_PX = 768
const CONTACTS_GAP_VW = 4
const CONTACTS_GAP_MIN_PX = 24
const CONTACTS_GAP_MAX_PX = 40
const CONTACTS_GAP_FIXED_FROM_PX = (CONTACTS_GAP_MAX_PX * 100) / CONTACTS_GAP_VW

function contactsGapAt(viewport: number): number {
	return Math.min(
		CONTACTS_GAP_MAX_PX,
		Math.max(CONTACTS_GAP_MIN_PX, (viewport * CONTACTS_GAP_VW) / 100),
	)
}

export function contactsAsideSizes(
	widthPercent: number,
	cropScale = 1,
	mediumOuterWidth = DEFAULT_LAYOUT.medium,
): string {
	const scale = Math.max(1, cropScale)
	const share = (widthPercent / 100) * scale
	const linear = (until: number, vw: number, px: number): LinearSize => ({
		until,
		vw: roundLayoutValue(vw),
		px: -roundLayoutValue(px),
	})
	const segments: LinearSize[] = [
		linear(CONTACTS_STACK_BELOW_PX - 1, 100 * scale, PROSE_INLINE_PADDING_PX * scale),
	]
	if (mediumOuterWidth > CONTACTS_STACK_BELOW_PX)
		segments.push(
			linear(
				Math.min(mediumOuterWidth, CONTACTS_GAP_FIXED_FROM_PX),
				(100 - CONTACTS_GAP_VW) * share,
				PROSE_INLINE_PADDING_PX * share,
			),
		)
	if (mediumOuterWidth > CONTACTS_GAP_FIXED_FROM_PX)
		segments.push(
			linear(
				mediumOuterWidth,
				100 * share,
				(PROSE_INLINE_PADDING_PX + CONTACTS_GAP_MAX_PX) * share,
			),
		)
	const fixedRow =
		mediumOuterWidth -
		PROSE_INLINE_PADDING_PX -
		contactsGapAt(Math.max(mediumOuterWidth, CONTACTS_STACK_BELOW_PX))
	return [
		...segments.map((segment) => `(max-width: ${segment.until}px) ${linearSizeValue(segment)}`),
		`${Math.ceil(fixedRow * share - 1e-9)}px`,
	].join(', ')
}

// a Gallery block cell, from the same prose geometry as Wrap Around. The block spans the prose column
// plus `outside` on each side, capped by the free viewport margin, so its width W is `100vw - 32px` up
// to the viewport where the breakout is complete and the fixed `prose * (1 + 2 * outside)` above it
// (in a prose of 480px or less the breakout is zero). The grid shows `resolveActualColumns` columns
// for W and the gap, the px value of the theme's `--content-gap-*`; with `mobileFirstOnly` a prose of
// 480px or less shows the first cell alone across W. A justified row is sized so the gallery's
// average frame takes the gap-free width / columns, so a cell scales that share by its frame's aspect
// against the average, never more than W; a generous blanket estimate would hand small cells the
// watermarked derivatives. A rect or square cell crops with `object-fit: cover`, so a photo wider
// than the frame renders wider than the cell by `photo / frame` and its share is scaled by that. The
// prose width is the site's `layout.prose`, its outer width with the page padding
export type GallerySizesOptions = {
	outsidePercent?: number
	// the cell's frame and the mean over the gallery's pool, width / height
	aspect?: number
	averageAspect?: number
	proseOuterWidth?: number
	// px between cells
	gap?: number
	mobileFirstOnly?: boolean
}

export function gallerySizes(
	columns: number,
	layout: 'rect' | 'square' | 'justified',
	{
		outsidePercent = 0,
		aspect = 1,
		averageAspect = aspect,
		proseOuterWidth = DEFAULT_LAYOUT.prose,
		gap = 0,
		mobileFirstOnly = false,
	}: GallerySizesOptions = {},
): string {
	const cropScale = galleryCropScale(layout, aspect)
	const share = (count: number) =>
		layout === 'justified' && count > 1
			? Math.min(1, aspect / averageAspect / count)
			: cropScale / count
	const prose = proseOuterWidth - PROSE_INLINE_PADDING_PX
	const outside = isMobileContainer(prose) ? 0 : outsidePercent
	const fullWidth = prose * (1 + (2 * outside) / 100)
	// the fluid range ends at the last whole viewport the cap does not exceed, so a sampled width is
	// never wider than the block can be
	const fluidUntil = Math.floor(fullWidth) + PROSE_INLINE_PADDING_PX
	const countAt = (width: number) =>
		mobileFirstOnly && isMobileContainer(Math.min(width, prose))
			? 1
			: resolveActualColumns(columns, width, gap)
	// a justified cell at the whole-row cap spans W, gaps included
	const gaps = (count: number) =>
		layout === 'justified' && share(count) === 1 ? 0 : (count - 1) * gap
	const fluid = (count: number) => {
		const inset = PROSE_INLINE_PADDING_PX + gaps(count)
		const ratio = ceilLayoutValue(share(count))
		return ratio === 1 ? `calc(100vw - ${inset}px)` : `calc((100vw - ${inset}px) * ${ratio})`
	}

	// walks every viewport of the fluid range and merges the runs that ask for the same size
	const parts: string[] = []
	let previous: string | undefined
	for (let viewport = 1; viewport <= fluidUntil; viewport += 1) {
		const size = fluid(countAt(viewport - PROSE_INLINE_PADDING_PX))
		if (previous !== undefined && size !== previous)
			parts.push(`(max-width: ${viewport - 1}px) ${previous}`)
		previous = size
	}
	parts.push(`(max-width: ${fluidUntil}px) ${previous}`)
	const widest = countAt(fullWidth)
	parts.push(`${Math.ceil((fullWidth - gaps(widest)) * share(widest) - 1e-9)}px`)
	return parts.join(', ')
}

// a MoreDocuments grid cell at the widest container of its `width`: `prose`, `medium` and `wide`
// (`more-documents.css`) are the site's `layout.prose`, `layout.medium` and `layout.standard`
export function moreDocumentsSizes(
	layout: 'grid' | 'masonry' | 'list',
	width: 'prose' | 'medium' | 'wide',
	columns?: number,
	containers: Pick<LayoutConfig, 'prose' | 'medium' | 'standard'> = DEFAULT_LAYOUT,
): string {
	if (layout === 'list') return SURFACE_SIZES.documentListItem
	if (layout === 'masonry')
		return width === 'wide' ? '(max-width: 640px) 100vw, 25vw' : SURFACE_SIZES.documentCard
	const maximum = Math.max(1, columns ?? 1)
	const container =
		width === 'wide'
			? containers.standard
			: width === 'medium'
				? containers.medium
				: containers.prose
	const cell = Math.min(cappedWidth('documentCard'), Math.ceil(container / maximum))
	return `(max-width: 640px) 100vw, ${cell}px`
}

// surface `sizes` for grids in the `.gallery-aside` layout (album list on the side): album page and the
// Portfolio index. The grid width follows the page layout (`.gallery-aside` in gallery-aside.css, inside
// the page's container C, the site's `layout.*` of its surface width, with 16px page padding):
//   • viewport < 1024 — full-width grid: W = min(V, C) − 32;
//   • viewport ≥ 1024 — right column, 75 % minus a 2rem gap: W = 0.75·(min(V, C) − 32) − 32.
// Column count uses the CSS formula: masonry is CSS columns (`column-width` = minimum, `column-count` =
// maximum), crop grids are `auto-fill` with min/max columns. Each viewport range with a fixed column count
// gets the exact cell width, so the browser fetches neither an oversized nor an undersized derivative.
// Justified keeps the previous estimate, since its width depends on aspect ratios.
const ALBUM_ASIDE_BREAKPOINT_PX = 1024
const ALBUM_PAGE_PADDING_PX = 32
const ALBUM_ASIDE_GAP_PX = 32
const ALBUM_TILE_MIN_PX = 240

export type GalleryAsideColumnRule = {
	// must match the CSS formula of the layout mode
	columns: (width: number) => number
	gap: number
}

export function galleryAsideContainerWidth(
	viewport: number,
	containerWidth = DEFAULT_LAYOUT.gallery,
): number {
	const inner = Math.min(viewport, containerWidth) - ALBUM_PAGE_PADDING_PX
	if (viewport < ALBUM_ASIDE_BREAKPOINT_PX) return inner
	return 0.75 * inner - ALBUM_ASIDE_GAP_PX
}

// the widest the `.gallery-aside` main column gets: the aside column at a viewport as wide as the
// container, or, in a container narrower than the breakpoint, the stacked one just below it
export function galleryAsideMaxWidth(containerWidth = DEFAULT_LAYOUT.gallery): number {
	return Math.max(
		galleryAsideContainerWidth(ALBUM_ASIDE_BREAKPOINT_PX - 1, containerWidth),
		galleryAsideContainerWidth(
			Math.max(containerWidth, ALBUM_ASIDE_BREAKPOINT_PX),
			containerWidth,
		),
	)
}

export function masonryColumns(
	width: number,
	settings: { minColumnWidth: number; gap: number; maxColumns: number },
): number {
	const fit = Math.floor((width + settings.gap) / (settings.minColumnWidth + settings.gap))
	return Math.min(settings.maxColumns, Math.max(1, fit))
}

// `.card-grid` shows exactly `columns` from 720px and auto-fits 220px tiles below that
const CARD_GRID_EXACT_FROM_PX = 720
const CARD_GRID_TILE_MIN_PX = 220

export function cardGridColumns(width: number, settings: { columns: number; gap: number }): number {
	if (width >= CARD_GRID_EXACT_FROM_PX) return settings.columns
	return Math.max(1, Math.floor((width + settings.gap) / (CARD_GRID_TILE_MIN_PX + settings.gap)))
}

export function cropGridColumns(
	width: number,
	settings: { columns: number; gap: number; minColumns: number },
): number {
	const fit = Math.floor((width + settings.gap) / (ALBUM_TILE_MIN_PX + settings.gap))
	return Math.min(settings.columns, Math.max(settings.minColumns, fit))
}

// the container regimes of the grid width: fluid full width, fluid aside column, or fixed once the
// viewport reaches the container (below or above the aside breakpoint)
function asideRegime(viewport: number, containerWidth: number): string {
	const aside = viewport >= ALBUM_ASIDE_BREAKPOINT_PX ? 'aside' : 'full'
	return viewport < containerWidth ? `fluid-${aside}` : `fixed-${aside}`
}

function cellExpression(
	viewport: number,
	columns: number,
	gap: number,
	containerWidth: number,
): string {
	const gaps = (columns - 1) * gap
	switch (asideRegime(viewport, containerWidth)) {
		case 'fluid-full':
			return `calc((100vw - ${ALBUM_PAGE_PADDING_PX + gaps}px) / ${columns})`
		case 'fluid-aside': {
			const offset = 0.75 * ALBUM_PAGE_PADDING_PX + ALBUM_ASIDE_GAP_PX + gaps
			return `calc((75vw - ${offset}px) / ${columns})`
		}
		default:
			return `${Math.ceil((galleryAsideContainerWidth(viewport, containerWidth) - gaps) / columns)}px`
	}
}

export function galleryAsideColumnSizes(
	rule: GalleryAsideColumnRule,
	containerWidth = DEFAULT_LAYOUT.gallery,
): string {
	const parts: string[] = []
	let previous: string | undefined
	const last = Math.max(containerWidth, ALBUM_ASIDE_BREAKPOINT_PX)
	// walks every viewport pixel and merges runs with the same container regime and column count
	const keyAt = (viewport: number) =>
		`${asideRegime(viewport, containerWidth)}:${rule.columns(galleryAsideContainerWidth(viewport, containerWidth))}`
	for (let viewport = 1; viewport <= last; viewport += 1) {
		const key = keyAt(viewport)
		if (previous !== undefined && key !== previous) {
			const end = viewport - 1
			const columns = Number(previous.split(':')[1])
			parts.push(
				`(max-width: ${end}px) ${cellExpression(end, columns, rule.gap, containerWidth)}`,
			)
		}
		previous = key
	}
	const columns = rule.columns(galleryAsideContainerWidth(last, containerWidth))
	parts.push(cellExpression(last, columns, rule.gap, containerWidth))
	return parts.join(', ')
}

// shared by album-grid.astro and the album-intro.astro mosaic: identical srcset and sizes make the
// browser pick the same file, so the mosaic reuses the cached grid image instead of a new download.
// `containerWidth` is the album page's container, the site's `layout.*` of `surfaces.album.width`
export function albumGridSizes(
	resolved: ResolvedAlbumLayout,
	containerWidth = DEFAULT_LAYOUT.gallery,
): string {
	switch (resolved.layout) {
		case 'justified':
			return SURFACE_SIZES.albumGrid
		case 'masonry': {
			const settings = resolved.settings
			return galleryAsideColumnSizes(
				{
					columns: (width) => masonryColumns(width, settings),
					gap: settings.gap,
				},
				containerWidth,
			)
		}
		case 'square':
		case 'rect': {
			const settings = resolved.settings
			return galleryAsideColumnSizes(
				{
					columns: (width) => cropGridColumns(width, settings),
					gap: settings.gap,
				},
				containerWidth,
			)
		}
		default: {
			const unreachable: never = resolved
			throw new Error(`album layout "${String(unreachable)}" has no sizes`)
		}
	}
}
