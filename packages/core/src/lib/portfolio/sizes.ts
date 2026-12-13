import { DEFAULT_LAYOUT, type LayoutConfig } from '../../config/layout.ts'
import {
	coverCropScale,
	GALLERY_FLEX_ROW_HEIGHT_PX,
	galleryCropScale,
	isMobileContainer,
	resolveActualColumns,
	resolveGalleryJustified,
} from '../blocks/gallery/geometry.ts'
import type { ResolvedAlbumLayout } from './album-layout.ts'
import { flexJustifiedWidths } from './flex-justified.ts'
import type { JustifiedConfig } from './layout.ts'
import type { PortfolioSurface } from './surface.ts'

// HTML `sizes` follows component geometry; `SURFACE_MEDIA` independently caps selected files.
// Preview surfaces use at most 800 px, footer thumbnails 400 px. Banner, primary photo and
// PhotoSwipe use the full ladder, and so does a Gallery cell, which can span the whole breakout.
// documentListItem at gallery width is the ADR-0008 2× exception.
// galleryCell, wrapAround, contactsAside, albumGrid, the Portfolio cards and the cards of the
// MoreDocuments block and the articles and courses indexes calculate sizes from their live layout below.
export const SURFACE_SIZES: Record<
	Exclude<
		PortfolioSurface,
		| 'photoswipeSlide'
		| 'galleryCell'
		| 'wrapAround'
		| 'contactsAside'
		| 'portfolioCard'
		| 'albumGrid'
		| 'documentCard'
	>,
	string
> = {
	// the legacy theme's 45/55 image-text row stacks below the breakpoint, fractional viewports below
	// it included; one literal serves both prose and gallery widths, so it takes the upper estimate:
	// slightly generous on prose, never blurry
	documentListItem: '(max-width: 1023.98px) 100vw, 45vw',
	relatedPhoto: '(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 240px',
	// footer Recent Works: ~160px thumbnails, 3 columns on narrow screens and 6 on wide ones
	footerThumb: '(max-width: 640px) 30vw, 160px',
	bannerHero: '100vw',
	photoPrimary: '(max-width: 1200px) 100vw, 1200px',
}

// `100vw` and a `max-width` condition count a classic scrollbar (15px, up to 17px on some systems) and a
// fractional viewport takes the condition of the next whole pixel, while the layout gets the width
// without them; a column count sampled at the bare viewport then belongs to a wider container than the
// browser lays out, and promises a smaller cell. Counts take the fewest columns of any container width
// down to this allowance below the viewport's, 17px of scrollbar plus the fraction of a viewport that
// takes the next whole pixel's condition, so the promise only errs wide, by at most allowance/count
const SCROLLBAR_ALLOWANCE_PX = 18

// the Wrap Around block: the site's `layout.prose` includes two 16px page paddings, so the real column
// is 32px narrower. The container query stacks the float at prose <=480px, i.e. a layout width of
// <=512px, which a `max-width` condition sees up to SCROLLBAR_ALLOWANCE_PX wider; between that and the
// prose width the media is widthPercent of `(100vw - 32px)`, above it of the fixed
// inner column. `wrap-around.css` never lets a floated media get narrower than `--wrap-min-media`: the
// slot's min-width is `160px - outside` and the figure adds the outside back
const PROSE_INLINE_PADDING_PX = 32
const WRAP_STACK_CONTAINER_WIDTH_PX = 480
const WRAP_STACK_VIEWPORT_WIDTH_PX =
	WRAP_STACK_CONTAINER_WIDTH_PX + PROSE_INLINE_PADDING_PX + SCROLLBAR_ALLOWANCE_PX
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

	// a segment that ends inside the stacked range is never chosen
	const reachable = floated.filter(
		(segment) => segment.until === undefined || segment.until > WRAP_STACK_VIEWPORT_WIDTH_PX,
	)
	return [
		`(max-width: ${WRAP_STACK_VIEWPORT_WIDTH_PX}px) calc(100vw - ${PROSE_INLINE_PADDING_PX}px)`,
		...floorLinearSizes(reachable, WRAP_STACK_VIEWPORT_WIDTH_PX, WRAP_MIN_MEDIA_PX).map(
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
	// the cell's frame and the mean frame of the row's set, width / height; a random gallery passes
	// the smallest mean a sample with this cell can have (`worstSampleAverageAspect`)
	aspect?: number
	averageAspect?: number
	proseOuterWidth?: number
	// px between cells
	gap?: number
	mobileFirstOnly?: boolean
}

type GalleryBlock = { prose: number; fullWidth: number }

function galleryBlock(proseOuterWidth: number, outsidePercent: number): GalleryBlock {
	const prose = proseOuterWidth - PROSE_INLINE_PADDING_PX
	const outside = isMobileContainer(prose) ? 0 : outsidePercent
	return { prose, fullWidth: prose * (1 + (2 * outside) / 100) }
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
	const { prose, fullWidth } = galleryBlock(proseOuterWidth, outsidePercent)
	// the client packs a justified gallery, and CSS auto-fills a rect or square one, by the width the
	// browser lays out, which the scrollbar narrows (SCROLLBAR_ALLOWANCE_PX), so the count is the fewest
	// over that allowance and the fluid range runs on until the narrowed block reaches the cap
	const allowance = SCROLLBAR_ALLOWANCE_PX
	// the fluid range ends at the last whole viewport the cap does not exceed, so a sampled width is
	// never wider than the block can be
	const fluidUntil = Math.floor(fullWidth) + PROSE_INLINE_PADDING_PX + allowance
	const countAt = (width: number) =>
		mobileFirstOnly && isMobileContainer(Math.min(width, prose))
			? 1
			: resolveActualColumns(columns, width, gap)
	const countAtViewport = (viewport: number) => {
		const width = Math.min(viewport - PROSE_INLINE_PADDING_PX, fullWidth)
		return narrowestColumns(countAt, width, Math.min(width - allowance, fullWidth))
	}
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
		const size = fluid(countAtViewport(viewport))
		if (previous !== undefined && size !== previous)
			parts.push(`(max-width: ${viewport - 1}px) ${previous}`)
		previous = size
	}
	parts.push(`(max-width: ${fluidUntil}px) ${previous}`)
	const widest = countAt(fullWidth)
	parts.push(`${Math.ceil((fullWidth - gaps(widest)) * share(widest) - 1e-9)}px`)
	return parts.join(', ')
}

// the client lays out a random gallery's sample with a row height inverse to the sample's mean frame,
// so a cell is widest in the sample of the narrowest frames: its own and the `count − 1` narrowest of
// the rest of the pool. `index` is the cell's place in `aspects`, the pool
export function worstSampleAverageAspect(
	aspects: readonly number[],
	index: number,
	count: number,
): number {
	const rest = aspects
		.filter((_, other) => other !== index)
		.sort((a, b) => a - b)
		.slice(0, Math.max(0, count - 1))
	return (aspects[index]! + rest.reduce((sum, aspect) => sum + aspect, 0)) / (1 + rest.length)
}

// per-cell `sizes` of a layout whose cell widths jump with the rows they land in, so no `calc` per
// column count follows them: each viewport takes the widest a cell gets over the layout widths the
// scrollbar allowance leaves (row packing is not monotonic in the width), and runs of viewports
// whose widths stay within STEP_RATIO of each other share one step of their widest, `(max-width: V)
// ⌈max⌉px`, the last one without a condition. Viewports below STEP_FROM_VIEWPORT_PX join the first
// step without splitting it. `containerAt(viewport, layout)` is the container at a viewport whose
// layout width is `layout`; it is fixed from `last` on
const STEP_RATIO = 1.25
const STEP_FROM_VIEWPORT_PX = 320

function steppedCellSizes(
	count: number,
	last: number,
	containerAt: (viewport: number, layout: number) => number,
	cellWidths: (container: number) => readonly number[],
): string[] {
	const byContainer = new Map<number, readonly number[]>()
	const widthsIn = (container: number) => {
		let widths = byContainer.get(container)
		if (!widths) {
			widths = cellWidths(container)
			byContainer.set(container, widths)
		}
		return widths
	}
	const widest: number[][] = []
	for (let viewport = 1; viewport <= last; viewport += 1) {
		const widths = Array.from({ length: count }, () => 0)
		for (
			let layout = Math.max(1, viewport - SCROLLBAR_ALLOWANCE_PX);
			layout <= viewport;
			layout += 1
		) {
			const cells = widthsIn(Math.max(1, containerAt(viewport, layout)))
			for (let cell = 0; cell < count; cell += 1)
				widths[cell] = Math.max(widths[cell]!, cells[cell]!)
		}
		widest.push(widths)
	}
	return Array.from({ length: count }, (_, cell) => {
		const steps: { until: number; px: number }[] = []
		let max = 0
		let min = Number.POSITIVE_INFINITY
		for (let viewport = 1; viewport <= last; viewport += 1) {
			const width = Math.max(1, widest[viewport - 1]![cell]!)
			const counted = viewport >= STEP_FROM_VIEWPORT_PX
			if (counted && min !== Number.POSITIVE_INFINITY) {
				if (Math.max(max, width) / Math.min(min, width) > STEP_RATIO) {
					steps.push({ until: viewport - 1, px: Math.ceil(max - 1e-9) })
					// a fractional viewport just below this one fails the previous condition yet lays
					// out like the viewport before, so the step covers that one's widths too
					max = Math.max(1, widest[viewport - 2]![cell]!)
					min = Number.POSITIVE_INFINITY
				}
			}
			max = Math.max(max, width)
			if (counted) min = Math.min(min, width)
		}
		steps.push({ until: last, px: Math.ceil(max - 1e-9) })
		// a step that asks for the same px as the next one adds nothing
		const merged = steps.filter((step, index) => step.px !== steps[index + 1]?.px)
		return merged
			.map((step, index) =>
				index === merged.length - 1
					? `${step.px}px`
					: `(max-width: ${step.until}px) ${step.px}px`,
			)
			.join(', ')
	})
}

// the `sizes` of each cell of a justified Gallery from the rows it can be drawn in: the flex fallback
// of gallery.astro without JS (GALLERY_FLEX_ROW_HEIGHT_PX rows, frame outside the content box) and,
// with `client`, the coordinator's packing of exactly these cells (`resolveGalleryJustified`), each
// at the block width W of `gallerySizes`. With `mobileFirstOnly` a prose of 480px or less shows the
// first cell alone across W, which the coordinator leaves to CSS too
export type JustifiedGallerySizesOptions = Omit<GallerySizesOptions, 'aspect' | 'averageAspect'> & {
	columns: number
	// px of the cell border
	frame?: number
	client: boolean
}

export function justifiedGallerySizes(
	aspects: readonly number[],
	{
		columns,
		client,
		frame = 0,
		outsidePercent = 0,
		proseOuterWidth = DEFAULT_LAYOUT.prose,
		gap = 0,
		mobileFirstOnly = false,
	}: JustifiedGallerySizesOptions,
): string[] {
	const { prose, fullWidth } = galleryBlock(proseOuterWidth, outsidePercent)
	const items = aspects.map((aspect, index) => ({ id: String(index), width: aspect, height: 1 }))
	const cellWidths = (width: number) => {
		// CSS hides every cell but the first (`display: none`)
		if (mobileFirstOnly && isMobileContainer(Math.min(width, prose)))
			return aspects.map((_, index) => (index === 0 ? Math.max(0, width - 2 * frame) : 0))
		const widths = flexJustifiedWidths(aspects, width, {
			rowHeight: GALLERY_FLEX_ROW_HEIGHT_PX,
			gap,
			frame,
		})
		if (client)
			for (const row of resolveGalleryJustified(items, width, { columns, gap, frame }))
				for (const cell of row.cells) {
					const index = Number(cell.id)
					widths[index] = Math.max(widths[index]!, cell.width)
				}
		return widths
	}
	return steppedCellSizes(
		aspects.length,
		Math.ceil(fullWidth) + PROSE_INLINE_PADDING_PX + SCROLLBAR_ALLOWANCE_PX,
		(_, layout) => Math.min(layout - PROSE_INLINE_PADDING_PX, fullWidth),
		cellWidths,
	)
}

// the fewest columns over the container widths a viewport of `width` can lay out; `columns` need not
// grow with the width: `card-grid.css` auto-fits more tracks just below 720px than its exact count
function narrowestColumns(columns: (width: number) => number, width: number, narrowest: number) {
	return Math.min(columns(width), columns(narrowest))
}

// the `sizes` of a cell in a container `100vw − inset` wide up to the viewport where it reaches
// `fixed`, and `fixed` px above it, with `columns(width)` columns `gap` apart: one condition per run of
// viewports with the same column count, the exact cell width in each, times `scale`, how much wider
// than the cell a cover-cropped image renders. The fluid range runs on until even a container
// narrowed by the scrollbar allowance reaches `fixed`
function fluidColumnSizes(
	columns: (width: number) => number,
	gap: number,
	inset: number,
	fixed: number,
	scale = 1,
): string {
	const fluidUntil = fixed + inset + SCROLLBAR_ALLOWANCE_PX - 1
	const cell = (count: number) => {
		const offset = inset + (count - 1) * gap
		if (scale === 1)
			return count === 1
				? `calc(100vw - ${offset}px)`
				: `calc((100vw - ${offset}px) / ${count})`
		return `calc((100vw - ${offset}px) * ${ceilLayoutValue(scale / count)})`
	}
	const countAt = (viewport: number) =>
		narrowestColumns(
			columns,
			Math.min(fixed, viewport - inset),
			Math.min(fixed, viewport - inset - SCROLLBAR_ALLOWANCE_PX),
		)
	const parts: string[] = []
	let previous: string | undefined
	for (let viewport = 1; viewport <= fluidUntil; viewport += 1) {
		const size = cell(countAt(viewport))
		if (previous !== undefined && size !== previous)
			parts.push(`(max-width: ${viewport - 1}px) ${previous}`)
		previous = size
	}
	if (previous !== undefined) parts.push(`(max-width: ${fluidUntil}px) ${previous}`)
	const count = columns(fixed)
	parts.push(`${Math.ceil(((fixed - (count - 1) * gap) / count) * scale - 1e-9)}px`)
	return parts.join(', ')
}

// the card cover frames of `card.css` (`.card__media-frame--*`), width / height; `original` keeps the
// cover's own aspect and never crops
export const CARD_FRAME_ASPECT = {
	pano: 5 / 2,
	vista: 17 / 8,
	landscape: 3 / 2,
	square: 1,
	portrait: 2 / 3,
} as const

export type CardRatio = keyof typeof CARD_FRAME_ASPECT | 'original'

// how much wider than the card its `object-fit: cover` image renders: 1 without a fixed frame or for a
// photo no wider than the frame
export function cardCropScale(ratio: CardRatio | undefined, photoAspect: number): number {
	if (ratio === undefined || ratio === 'original') return 1
	return coverCropScale(CARD_FRAME_ASPECT[ratio], photoAspect)
}

// the list row (`card-list.css`) at its `documentListItem` estimate, each part widened by `cropScale`
export function documentListItemSizes(cropScale = 1): string {
	const scale = Math.max(1, cropScale)
	if (scale === 1) return SURFACE_SIZES.documentListItem
	const wide = (vw: number) => `${ceilLayoutValue(vw * scale)}vw`
	return `(max-width: 1023.98px) ${wide(100)}, ${wide(45)}`
}

// a MoreDocuments card. The block (`more-documents.css`) sits in the prose `.content`: `prose` fills
// its column, `min(V, layout.prose) − 32`; `medium` and `wide` are full-bleed blocks with the 16px page
// padding around an inner box of at most `layout.medium` or `layout.standard`, `min(V − 32, layout.*)`.
// Either is `100vw − 32px` until it reaches its cap. A grid lays the cards out as `card-grid.css`, a
// masonry as `card-masonry.astro`, whose minimum column width MoreDocuments takes from
// `portfolio.masonry`; the files are capped by `SURFACE_MEDIA`, not here
export type MoreDocumentsSizesOptions = {
	layout: 'grid' | 'masonry' | 'list'
	width: 'prose' | 'medium' | 'wide'
	// the block's own; grid and masonry require them
	columns?: number
	gap?: number
	// the number of cards the block shows
	count: number
	minColumnWidth: number
	containers?: Pick<LayoutConfig, 'prose' | 'medium' | 'standard'>
	// `cardCropScale` of the card's cover
	cropScale?: number
}

export function moreDocumentsSizes({
	layout,
	width,
	columns,
	gap,
	count,
	minColumnWidth,
	containers = DEFAULT_LAYOUT,
	cropScale = 1,
}: MoreDocumentsSizesOptions): string {
	if (layout === 'list') return documentListItemSizes(cropScale)
	if (columns === undefined || gap === undefined)
		throw new Error(`a MoreDocuments ${layout} needs columns and gap`)
	const fixed =
		width === 'wide'
			? containers.standard
			: width === 'medium'
				? containers.medium
				: containers.prose - PROSE_INLINE_PADDING_PX
	const columnsAt =
		layout === 'grid'
			? (container: number) => cardGridColumns(container, { columns, gap, count })
			: (container: number) =>
					masonryColumns(container, { minColumnWidth, gap, maxColumns: columns })
	return fluidColumnSizes(columnsAt, gap, PROSE_INLINE_PADDING_PX, fixed, Math.max(1, cropScale))
}

// a card of the articles or courses index, in the page's `.content--<width>` (`layouts/base.css`):
// `min(V, layout.<width>) − 32`, so `100vw − 32px` until it reaches its cap. A masonry lays the cards
// out as `card-masonry.astro` with `portfolio.masonry`, a grid as `card-grid.css` with `portfolio.grid`
// and the number of cards; a list keeps its row estimate
export type DocumentIndexSizesOptions = {
	layout: 'grid' | 'masonry' | 'list'
	// the site's `layout.*` of the index's surface width
	container: number
	masonry: { minColumnWidth: number; gap: number; maxColumns: number }
	grid: { columns: number; gap: number }
	// the number of cards the index shows
	count: number
	// `cardCropScale` of the card's cover
	cropScale?: number
}

export function documentIndexSizes({
	layout,
	container,
	masonry,
	grid,
	count,
	cropScale = 1,
}: DocumentIndexSizesOptions): string {
	if (layout === 'list') return documentListItemSizes(cropScale)
	const fixed = container - PROSE_INLINE_PADDING_PX
	const scale = Math.max(1, cropScale)
	if (layout === 'grid')
		return fluidColumnSizes(
			(width) => cardGridColumns(width, { ...grid, count }),
			grid.gap,
			PROSE_INLINE_PADDING_PX,
			fixed,
			scale,
		)
	return fluidColumnSizes(
		(width) => masonryColumns(width, masonry),
		masonry.gap,
		PROSE_INLINE_PADDING_PX,
		fixed,
		scale,
	)
}

// surface `sizes` for grids in the `.gallery-aside` layout (album list on the side): album page and the
// Portfolio index. The grid width follows the page layout (`.gallery-aside` in gallery-aside.css, inside
// the page's container C, the site's `layout.*` of its surface width, with 16px page padding):
//   • viewport < 1024 — full-width grid: W = min(V, C) − 32;
//   • viewport ≥ 1024 — right column, 75 % minus a 2rem gap: W = 0.75·(min(V, C) − 32) − 32.
// Column count uses the CSS formula: masonry is CSS columns (`column-width` = minimum, `column-count` =
// maximum), crop grids are `auto-fill` with min/max columns. Each viewport range with a fixed column count
// gets the exact cell width, so the browser fetches neither an oversized nor an undersized derivative.
// Justified rows follow the photos' aspects, so justified albums take per-photo steps below.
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

// `.card-grid` shows exactly `columns` from 720px, empty tracks included; below that it auto-fits 220px
// tiles, and `auto-fit` collapses the tracks the `count` cards leave empty
const CARD_GRID_EXACT_FROM_PX = 720
const CARD_GRID_TILE_MIN_PX = 220

export function cardGridColumns(
	width: number,
	settings: { columns: number; gap: number; count: number },
): number {
	if (width >= CARD_GRID_EXACT_FROM_PX) return settings.columns
	const fit = Math.floor((width + settings.gap) / (CARD_GRID_TILE_MIN_PX + settings.gap))
	return Math.max(1, Math.min(settings.count, fit))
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
	// the aside breakpoint is a media query on the viewport, scrollbar included, while the grid gets
	// the width without it (SCROLLBAR_ALLOWANCE_PX)
	const columnsAt = (viewport: number) => {
		const narrowed = Math.min(viewport - SCROLLBAR_ALLOWANCE_PX, containerWidth)
		const narrowest =
			viewport < ALBUM_ASIDE_BREAKPOINT_PX
				? narrowed - ALBUM_PAGE_PADDING_PX
				: 0.75 * (narrowed - ALBUM_PAGE_PADDING_PX) - ALBUM_ASIDE_GAP_PX
		return narrowestColumns(
			rule.columns,
			galleryAsideContainerWidth(viewport, containerWidth),
			narrowest,
		)
	}
	const last = Math.max(containerWidth, ALBUM_ASIDE_BREAKPOINT_PX) + SCROLLBAR_ALLOWANCE_PX
	// walks every viewport pixel and merges runs with the same container regime and column count
	const keyAt = (viewport: number) =>
		`${asideRegime(viewport, containerWidth)}:${columnsAt(viewport)}`
	for (let viewport = 1; viewport <= last; viewport += 1) {
		const key = keyAt(viewport)
		if (previous !== undefined && key !== previous) {
			const end = viewport - 1
			const columns = Number(previous.split(':')[1])
			// the stacked range reaches up to the breakpoint, fractional viewports below it included
			const until =
				end === ALBUM_ASIDE_BREAKPOINT_PX - 1 ? ALBUM_ASIDE_BREAKPOINT_PX - 0.02 : end
			parts.push(
				`(max-width: ${until}px) ${cellExpression(end, columns, rule.gap, containerWidth)}`,
			)
		}
		previous = key
	}
	parts.push(cellExpression(last, columnsAt(last), rule.gap, containerWidth))
	return parts.join(', ')
}

// a justified album (`album-layouts/justified.css`, basis `targetRowHeight × aspect` set by
// photo-item.astro, the album gap, no frame) packs rows like a Gallery's flex fallback, in the grid
// width of `galleryAsideContainerWidth`, whose aside breakpoint follows the viewport and whose width
// the layout width that the scrollbar narrows
function justifiedAlbumSizes(
	aspects: readonly number[],
	settings: JustifiedConfig,
	containerWidth: number,
): string[] {
	return steppedCellSizes(
		aspects.length,
		Math.max(containerWidth, ALBUM_ASIDE_BREAKPOINT_PX) + SCROLLBAR_ALLOWANCE_PX,
		(viewport, layout) => {
			const inner = Math.min(layout, containerWidth) - ALBUM_PAGE_PADDING_PX
			return viewport < ALBUM_ASIDE_BREAKPOINT_PX ? inner : 0.75 * inner - ALBUM_ASIDE_GAP_PX
		},
		(width) =>
			flexJustifiedWidths(aspects, width, {
				rowHeight: settings.targetRowHeight,
				gap: settings.gap,
			}),
	)
}

// the `sizes` of each album photo, in album order, from its `albumGrid` aspect; shared by
// album-grid.astro and the album-intro.astro mosaic: identical srcset and sizes make the browser
// pick the same file, so the mosaic reuses the cached grid image instead of a new download.
// `containerWidth` is the album page's container, the site's `layout.*` of `surfaces.album.width`
export function albumGridSizes(
	resolved: ResolvedAlbumLayout,
	aspects: readonly number[],
	containerWidth = DEFAULT_LAYOUT.gallery,
): string[] {
	const same = (sizes: string) => aspects.map(() => sizes)
	switch (resolved.layout) {
		case 'justified':
			return justifiedAlbumSizes(aspects, resolved.settings, containerWidth)
		case 'masonry': {
			const settings = resolved.settings
			return same(
				galleryAsideColumnSizes(
					{
						columns: (width) => masonryColumns(width, settings),
						gap: settings.gap,
					},
					containerWidth,
				),
			)
		}
		case 'square':
		case 'rect': {
			const settings = resolved.settings
			return same(
				galleryAsideColumnSizes(
					{
						columns: (width) => cropGridColumns(width, settings),
						gap: settings.gap,
					},
					containerWidth,
				),
			)
		}
		default: {
			const unreachable: never = resolved
			throw new Error(`album layout "${String(unreachable)}" has no sizes`)
		}
	}
}
