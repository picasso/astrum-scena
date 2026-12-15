export type ImageSignature = {
	averageHash: boolean[]
	pixels: number[]
}

function normalizePixels(pixels: Uint8Array): number[] {
	const mean = pixels.reduce((sum, value) => sum + value, 0) / pixels.length
	const variance = pixels.reduce((sum, value) => sum + (value - mean) ** 2, 0) / pixels.length
	const deviation = Math.sqrt(variance) || 1
	return [...pixels].map((value) => (value - mean) / deviation)
}

export function createImageSignature(pixels: Uint8Array): ImageSignature {
	const normalized = normalizePixels(pixels)
	return {
		averageHash: normalized.map((value) => value >= 0),
		pixels: normalized,
	}
}

export function normalizeImageStem(filename: string): string {
	return filename
		.replace(/^.*[\\/]/, '')
		.toLowerCase()
		.replace(/\.[^.]+$/, '')
		.replace(/_r\d+$/i, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
}

function levenshtein(left: string, right: string): number {
	const previous = Array.from({ length: right.length + 1 }, (_, index) => index)
	for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
		let diagonal = previous[0] ?? 0
		previous[0] = leftIndex
		for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
			const above = previous[rightIndex] ?? 0
			const cost = left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1
			previous[rightIndex] = Math.min(
				(previous[rightIndex] ?? 0) + 1,
				(previous[rightIndex - 1] ?? 0) + 1,
				diagonal + cost,
			)
			diagonal = above
		}
	}
	return previous[right.length] ?? 0
}

export function filenameSimilarity(left: string, right: string): number {
	const normalizedLeft = normalizeImageStem(left)
	const normalizedRight = normalizeImageStem(right)
	if (!normalizedLeft || !normalizedRight) return 0
	if (normalizedLeft === normalizedRight) return 1
	const distance = levenshtein(normalizedLeft, normalizedRight)
	return Math.max(0, 1 - distance / Math.max(normalizedLeft.length, normalizedRight.length))
}

export function signatureSimilarity(left: ImageSignature, right: ImageSignature): number {
	if (
		left.pixels.length !== right.pixels.length ||
		left.averageHash.length !== right.averageHash.length
	) {
		throw new Error('Image signatures must have equal lengths')
	}
	const correlation =
		left.pixels.reduce((sum, value, index) => sum + value * (right.pixels[index] ?? 0), 0) /
		left.pixels.length
	const matchingBits = left.averageHash.filter(
		(value, index) => value === right.averageHash[index],
	).length
	const hashSimilarity = matchingBits / left.averageHash.length
	return Math.max(0, Math.min(1, correlation * 0.6 + hashSimilarity * 0.4))
}

export function combinedMatchScore(nameScore: number, visualScore: number): number {
	if (nameScore === 1) return Math.max(0.99, visualScore)
	return nameScore * 0.3 + visualScore * 0.7
}
