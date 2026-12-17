import { describe, expect, it } from 'vitest'

import { type Candidate, classifyCandidates, type ImageDescriptor, matchPhoto } from './match.ts'

// one flat signature, so every image scores the same and only the file name tells masters apart
const SIGNATURE = { averageHash: [true], pixels: [0] }

const master = (name: string): ImageDescriptor => ({
	dimensions: '',
	path: `/masters/${name}`,
	sha256: name,
	signatures: [SIGNATURE],
	size: 0,
})

const candidate = (nameScore: number, visualScore: number, combinedScore: number): Candidate => ({
	combinedScore,
	master: master(`${nameScore}-${visualScore}`),
	nameScore,
	visualScore,
})

describe('classifyCandidates', () => {
	it('accepts an exact file name whatever the image says', () => {
		expect(classifyCandidates([candidate(1, 0.1, 0.99), candidate(0, 0.1, 0.07)]).status).toBe(
			'auto-matched',
		)
	})

	it('accepts a near-identical image only with a clear lead over the runner-up', () => {
		expect(classifyCandidates([candidate(0, 0.95, 0.67), candidate(0, 0.2, 0.14)])).toEqual({
			margin: 0.67 - 0.14,
			status: 'auto-matched',
		})
		expect(classifyCandidates([candidate(0, 0.95, 0.67), candidate(0, 0.9, 0.63)]).status).toBe(
			'review',
		)
	})

	it('sends an exact file name that two masters share to review', () => {
		const candidates = [candidate(1, 0.1, 0.99), candidate(1, 0.1, 0.99)]
		expect(classifyCandidates(candidates).status).toBe('auto-matched')
		expect(classifyCandidates(candidates, true)).toEqual({ margin: 0, status: 'review' })
	})

	it('leaves a weak best candidate unmatched and an empty list too', () => {
		expect(classifyCandidates([candidate(0.2, 0.3, 0.27)]).status).toBe('unmatched')
		expect(classifyCandidates([])).toEqual({ margin: 0, status: 'unmatched' })
	})
})

describe('matchPhoto', () => {
	const legacy = {
		file: '2020/05/scan.png',
		legacyId: 'wp:attachment:1',
		mimeType: 'image/png',
		title: { value: { en: '', ru: '' } },
		wordpressId: 1,
	}

	it('excludes a non-JPEG attachment without looking for its preview', () => {
		expect(matchPhoto(legacy, undefined, [master('a.jpg')]).status).toBe('excluded')
	})

	const photo = { ...legacy, file: '2020/05/IMG_1.jpg', mimeType: 'image/jpeg' }
	const preview = master('preview.jpg')

	it('auto-matches the one master whose file name matches', () => {
		const match = matchPhoto(photo, preview, [master('IMG_1.jpg'), master('other.jpg')])
		expect(match.status).toBe('auto-matched')
		expect(match.candidates[0]?.master.path).toBe(master('IMG_1.jpg').path)
	})

	it('sends a file name two masters match to review', () => {
		const twins = [master('IMG_1.jpg'), master('img-1.JPEG')]
		const match = matchPhoto(photo, preview, [...twins, master('other.jpg')])
		expect(match.candidates.filter((candidate) => candidate.nameScore === 1).length).toBe(
			twins.length,
		)
		expect(match.status).toBe('review')
	})

	it('refuses a JPEG photo without a preview', () => {
		expect(() =>
			matchPhoto({ ...legacy, mimeType: 'image/jpeg' }, undefined, [master('a.jpg')]),
		).toThrow('missing preview for WordPress ID 1')
	})
})
