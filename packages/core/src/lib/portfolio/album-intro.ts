import { galleryAsideMaxWidth } from './sizes.ts'

// album page description header: a decorative mosaic of all album photos beside the description
// text; rendered by album-intro.astro

// an empty description yields no paragraphs, so the header is not rendered
export function descriptionParagraphs(description: string | undefined): string[] {
	return (description ?? '')
		.split(/\n\s*\n/)
		.map((paragraph) => paragraph.replace(/\s+/g, ' ').trim())
		.filter((paragraph) => paragraph !== '')
}

// the mosaic must not be noticeably taller than the text beside it, so at build time the desktop
// text height is estimated from paragraph lengths and columns and tile size are picked to fit it;
// gap and radius scale with the tile (10 and 6 at 88px, owner-calibrated). The estimate is rough
// because the text column width depends on the screen: it prevents a gross mismatch, not an exact
// match
export const MOSAIC_TILE_MAX_PX = 88
// below 56px the photos stop reading as photos (owner decision): a short text gets a narrower text
// column instead of smaller tiles
export const MOSAIC_TILE_MIN_PX = 56

// desktop header geometry: the header is the widest `.gallery-aside` main column of the album page's
// container (`galleryAsideMaxWidth`), 2rem column gap, 16px / 1.5 text, 1em paragraph gap; the mean
// Ubuntu 16px glyph width per locale (`charWidthPx` of the site's `content.catalog`) was measured on a
// real description, and +5 % covers word-wrap loss
export const DEFAULT_HEADER_WIDTH_PX = galleryAsideMaxWidth()
const COLUMN_GAP_PX = 32
const LINE_HEIGHT_PX = 24
const PARAGRAPH_GAP_PX = 16
const WRAP_LOSS = 1.05
// the text keeps at least half the header, so the mosaic stays a narrow side column
const mosaicMaxWidth = (headerWidth: number) => headerWidth / 2 - COLUMN_GAP_PX
// keeps the mosaic from stretching into a strip; only many photos beside short text ever hit it
const MOSAIC_MAX_ASPECT = 2.5

// the narrowest text column beside the mosaic, so a short text never turns into a ribbon of words
export const TEXT_MIN_WIDTH_PX = 320
// a text shorter than this many lines at the narrowest column gets no mosaic: even one row of minimum
// tiles would tower over it
export const MOSAIC_MIN_TEXT_LINES = 3
// how many rows of its own tiles a mosaic may stand above the estimated text beside it: the estimate
// is rough, and a mosaic one row taller still reads as a side column (owner decision), while a
// zero tolerance drops the mosaic over a few pixels
export const MOSAIC_OVERSHOOT_ROWS = 1

export type MosaicLayout = {
	columns: number
	tile: number
	gap: number
	radius: number
	// the mosaic's own width, without the column gap
	width: number
	// below this header width the text beside the mosaic would drop under TEXT_MIN_WIDTH_PX, so the
	// mosaic hides there and the text takes the full width
	minContainerWidth: number
	// set when the mosaic is taller than the full-width text: the text wraps within it to match
	textMaxWidth?: number
}

export function mosaicGap(tile: number): number {
	return Math.max(3, Math.round(tile * 0.115))
}

export function mosaicRadius(tile: number): number {
	return Math.max(2, Math.round(tile * 0.07))
}

function mosaicSize(count: number, columns: number, tile: number) {
	const rows = Math.ceil(count / columns)
	const gap = mosaicGap(tile)
	return {
		rows,
		width: columns * tile + (columns - 1) * gap,
		height: rows * tile + (rows - 1) * gap,
	}
}

export function estimateTextHeight(
	paragraphs: readonly string[],
	textWidth: number,
	charWidthPx: number,
): number {
	const perLine = charWidthPx * WRAP_LOSS
	const lines = paragraphs.reduce(
		(sum, paragraph) => sum + Math.max(1, Math.ceil((paragraph.length * perLine) / textWidth)),
		0,
	)
	return lines * LINE_HEIGHT_PX + Math.max(0, paragraphs.length - 1) * PARAGRAPH_GAP_PX
}

const fullTextWidth = (headerWidth: number, mosaicWidth: number) =>
	headerWidth - COLUMN_GAP_PX - mosaicWidth

type Candidate = Omit<MosaicLayout, 'width' | 'minContainerWidth' | 'textMaxWidth'> & {
	fits: boolean
	overshoot: number
	rows: number
	height: number
}

function pickLayout(
	photos: number,
	headerWidth: number,
	textHeightBeside: (mosaicWidth: number) => number,
): Candidate | undefined {
	let best: Candidate | undefined
	const better = (a: Candidate, b: Candidate | undefined): boolean => {
		if (!b) return true
		if (a.fits !== b.fits) return a.fits
		// prefer a larger tile among fitting layouts, the smallest overshoot when none fits
		if (!a.fits && a.overshoot !== b.overshoot) return a.overshoot < b.overshoot
		if (a.tile !== b.tile) return a.tile > b.tile
		// equal tiles: prefer a squarer mosaic, then fewer empty cells
		const squareness = Math.abs(a.columns - a.rows) - Math.abs(b.columns - b.rows)
		if (squareness !== 0) return squareness < 0
		return a.columns * a.rows - photos < b.columns * b.rows - photos
	}
	for (let columns = 1; columns <= photos; columns += 1) {
		for (let tile = MOSAIC_TILE_MAX_PX; tile >= MOSAIC_TILE_MIN_PX; tile -= 1) {
			const size = mosaicSize(photos, columns, tile)
			if (size.width > mosaicMaxWidth(headerWidth)) continue
			// the aspect barely depends on tile size, so a too-wide column count is skipped whole
			if (size.width > size.height * MOSAIC_MAX_ASPECT) break
			const textHeight = textHeightBeside(size.width)
			const fits = size.height <= textHeight
			if (fits || tile === MOSAIC_TILE_MIN_PX) {
				const candidate: Candidate = {
					columns,
					tile,
					gap: mosaicGap(tile),
					radius: mosaicRadius(tile),
					rows: size.rows,
					height: size.height,
					fits,
					overshoot: size.height - textHeight,
				}
				if (better(candidate, best)) best = candidate
				break
			}
		}
	}
	return best
}

// the widest text column, down to TEXT_MIN_WIDTH_PX, whose estimated text is as tall as the mosaic
function textWidthFor(
	height: number,
	widest: number,
	paragraphs: readonly string[],
	charWidthPx: number,
): number {
	for (let width = widest; width > TEXT_MIN_WIDTH_PX; width -= 8)
		if (estimateTextHeight(paragraphs, width, charWidthPx) >= height) return width
	return TEXT_MIN_WIDTH_PX
}

// the text column of a header without a mosaic: the widest one, up to the header, where the estimated
// text still takes MOSAIC_MIN_TEXT_LINES lines, so a short text does not run as one long line across
// the header; never narrower than TEXT_MIN_WIDTH_PX
export function textOnlyWidth(
	paragraphs: readonly string[],
	charWidthPx: number,
	headerWidth = DEFAULT_HEADER_WIDTH_PX,
): number {
	return textWidthFor(
		MOSAIC_MIN_TEXT_LINES * LINE_HEIGHT_PX,
		headerWidth,
		paragraphs,
		charWidthPx,
	)
}

// undefined: the text is too short for a mosaic, or even minimum tiles beside the text narrowed to
// TEXT_MIN_WIDTH_PX stand above it by more than MOSAIC_OVERSHOOT_ROWS rows, and the header shows the
// text alone
export function mosaicLayout(
	count: number,
	paragraphs: readonly string[],
	charWidthPx: number,
	headerWidth = DEFAULT_HEADER_WIDTH_PX,
): MosaicLayout | undefined {
	const narrowest = estimateTextHeight(paragraphs, TEXT_MIN_WIDTH_PX, charWidthPx)
	if (narrowest < MOSAIC_MIN_TEXT_LINES * LINE_HEIGHT_PX) return undefined
	const photos = Math.max(1, count)
	// first the text at full width; when no mosaic fits beside it, the text may narrow down to
	// TEXT_MIN_WIDTH_PX, so the tiles are picked against its tallest possible height
	let best = pickLayout(photos, headerWidth, (width) =>
		estimateTextHeight(paragraphs, fullTextWidth(headerWidth, width), charWidthPx),
	)
	let narrowed = false
	if (best && !best.fits) {
		best = pickLayout(photos, headerWidth, () => narrowest)
		narrowed = true
	}
	// a single column of minimum tiles always fits width and aspect, so a candidate always exists
	if (!best) throw new Error('mosaicLayout: no candidate layout')
	if (best.overshoot > MOSAIC_OVERSHOOT_ROWS * (best.tile + best.gap)) return undefined
	const width = mosaicSize(photos, best.columns, best.tile).width
	const layout: MosaicLayout = {
		columns: best.columns,
		tile: best.tile,
		gap: best.gap,
		radius: best.radius,
		width,
		minContainerWidth: width + COLUMN_GAP_PX + TEXT_MIN_WIDTH_PX,
	}
	if (narrowed) {
		const widest = fullTextWidth(headerWidth, width)
		layout.textMaxWidth = textWidthFor(best.height, widest, paragraphs, charWidthPx)
	}
	return layout
}
