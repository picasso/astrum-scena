import { describe, expect, it } from 'vitest'

import { type Candidate, classifyCandidates, type ImageDescriptor, matchPhoto } from './match.ts'

const master = (name: string): ImageDescriptor => ({
	dimensions: '',
	path: `/masters/${name}`,
	sha256: name,
	signatures: [],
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

	it('refuses a JPEG photo without a preview', () => {
		expect(() =>
			matchPhoto({ ...legacy, mimeType: 'image/jpeg' }, undefined, [master('a.jpg')]),
		).toThrow('missing preview for WordPress ID 1')
	})
})
