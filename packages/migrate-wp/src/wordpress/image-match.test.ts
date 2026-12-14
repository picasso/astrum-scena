import { describe, expect, it } from 'vitest'

import {
	combinedMatchScore,
	createImageSignature,
	filenameSimilarity,
	normalizeImageStem,
	signatureSimilarity,
} from './image-match.ts'

describe('image matching', () => {
	it('normalizes the WordPress cache suffix and name separators', () => {
		expect(normalizeImageStem('harbor-fog-pano-2_R1500000001.jpg')).toBe('harbor-fog-pano-2')
		expect(filenameSimilarity('2020/05/quiet-harbor-dawn.jpg', 'quiet-harbor-dawn.jpg')).toBe(1)
		expect(filenameSimilarity('sample-north-coast.jpg', 'sample-north coast.jpg')).toBe(1)
	})

	it('treats identical visual signatures as a full match', () => {
		const signature = createImageSignature(Uint8Array.from([0, 64, 128, 255]))
		expect(signatureSimilarity(signature, signature)).toBeCloseTo(1)
	})

	it('does not let a weak name match outweigh a visual difference', () => {
		expect(combinedMatchScore(0.5, 0.2)).toBeCloseTo(0.29)
		expect(combinedMatchScore(1, 0.2)).toBe(0.99)
	})
})
