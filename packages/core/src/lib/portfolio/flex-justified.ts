// the justified rows CSS draws without JS (a Gallery's `.gallery__grid`, an album's `.album-justified`):
// a `flex-wrap` container whose items have basis `rowHeight × aspect`, grow ∝ aspect, `min-width: 0`
// and a `frame` px border outside the content box, followed by an `::after` spacer of basis 0 and a
// huge grow. A line takes items while their outer widths and gaps fit; the spacer is the last item
// with its own gap, so it stays on a last line with room for it and keeps that line at `rowHeight`,
// and when it wraps the line before it stretches across the container like a full one. Pure, so
// `sizes` can be computed at build for every container width

export type FlexJustifiedOptions = {
	rowHeight: number
	gap: number
	frame?: number
}

const SPACER_GROW = 1_000_000
// the browser lays out in fractions of a pixel; a line that fits up to this is a fit
const FIT_EPSILON = 1e-6

// the content width of each item, in item order
export function flexJustifiedWidths(
	aspects: readonly number[],
	containerWidth: number,
	{ rowHeight, gap, frame = 0 }: FlexJustifiedOptions,
): number[] {
	// the spacer has no border and no width, only its grow
	const items = [
		...aspects.map((aspect) => ({
			basis: rowHeight * aspect,
			grow: aspect,
			border: 2 * frame,
		})),
		{ basis: 0, grow: SPACER_GROW, border: 0 },
	]
	const widths: number[] = []
	let line: typeof items = []
	let used = 0

	const closeLine = () => {
		const free = containerWidth - used
		if (free >= 0) {
			// grow factors summing below 1 hand out only that fraction of the free space
			const grow = Math.max(
				1,
				line.reduce((sum, item) => sum + item.grow, 0),
			)
			for (const item of line) widths.push(item.basis + (free * item.grow) / grow)
		} else {
			// only a single item wider than the container overflows a line; it shrinks to fit
			const basis = line.reduce((sum, item) => sum + item.basis, 0)
			for (const item of line)
				widths.push(Math.max(0, item.basis + (free * item.basis) / basis))
		}
		line = []
		used = 0
	}

	for (const item of items) {
		const outer = item.basis + item.border
		const next = line.length === 0 ? outer : used + gap + outer
		if (line.length > 0 && next > containerWidth + FIT_EPSILON) closeLine()
		used = line.length === 0 ? outer : used + gap + outer
		line.push(item)
	}
	closeLine()
	// the last width is the spacer's
	return widths.slice(0, aspects.length)
}
