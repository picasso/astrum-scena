// pure geometry for masonry and justified grids, free of site config, Astro and DOM so it is fully
// testable; it never reorders items because DOM, focus and viewer order belong to the caller

export type LayoutItem = {
	id: string
	width: number
	height: number
}

export type MasonryConfig = {
	minColumnWidth: number
	gap: number
	maxColumns: number
}

export type JustifiedConfig = {
	targetRowHeight: number
	gap: number
}

const aspectRatio = (item: LayoutItem): number => {
	if (!(item.width > 0) || !(item.height > 0)) {
		throw new Error(`layout item "${item.id}" must have positive width and height`)
	}
	return item.width / item.height
}

// --- Masonry ---------------------------------------------------------------------------------------

export type MasonryItem = {
	id: string
	aspectRatio: number
}

// CSS lays out the columns itself; the exact count serves the SSR hint and deterministic tests
export function resolveMasonryColumns(containerWidth: number, config: MasonryConfig): number {
	if (!(containerWidth > 0)) return 1
	const raw = Math.floor((containerWidth + config.gap) / (config.minColumnWidth + config.gap))
	return Math.min(Math.max(raw, 1), config.maxColumns)
}

export function resolveMasonryItems(items: readonly LayoutItem[]): MasonryItem[] {
	return items.map((item) => ({ id: item.id, aspectRatio: aspectRatio(item) }))
}

// --- Justified -------------------------------------------------------------------------------------

export type JustifiedCell = {
	id: string
	width: number
	height: number
}

export type JustifiedRow = {
	cells: JustifiedCell[]
	height: number
	isLastRow: boolean
}

export function flattenJustifiedOrder(rows: readonly JustifiedRow[]): string[] {
	return rows.flatMap((row) => row.cells.map((cell) => cell.id))
}
