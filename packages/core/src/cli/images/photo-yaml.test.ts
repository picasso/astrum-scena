import { describe, expect, it } from 'vitest'

import { setPhotoColorMode, setPhotoMaster } from './photo-yaml.ts'

const LABEL = 'src/content/photos/example.yaml'

const WITH_PUBLISHED_AT = `title:
    en: Example
    ru: Пример
status: published
placeId: coastland
capturedAt: '2011'
publishedAt: 2017-03-17
favorite: false
tags:
    - dusk
legacyId: wp:attachment:1
`

const WITHOUT_PUBLISHED_AT = `title:
    en: Example
    ru: Пример
status: draft
placeId: coastland
capturedAt: '2011'
favorite: false
tags: []
legacyId: wp:attachment:1
`

describe('setPhotoColorMode', () => {
	it('inserts colorMode in the schema key order', () => {
		expect(setPhotoColorMode(WITH_PUBLISHED_AT, 'color', LABEL)).toEqual({
			output: WITH_PUBLISHED_AT.replace(
				'publishedAt: 2017-03-17\n',
				'publishedAt: 2017-03-17\ncolorMode: color\n',
			),
			previous: undefined,
		})
		expect(setPhotoColorMode(WITHOUT_PUBLISHED_AT, 'black-and-white', LABEL).output).toBe(
			WITHOUT_PUBLISHED_AT.replace(
				"capturedAt: '2011'\n",
				"capturedAt: '2011'\ncolorMode: black-and-white\n",
			),
		)
	})

	it('keeps folded scalars and comments byte for byte', () => {
		const raw = `title:
    en: Example
    ru: Пример
description:
    en: >-
        A folded line that
        continues here.
# owner note about the status
status: published
publishedAt: 2017-03-17 # activation day
favorite: false
tags: []`
		expect(setPhotoColorMode(raw, 'color', LABEL).output).toBe(
			raw.replace('favorite: false', 'colorMode: color\nfavorite: false'),
		)
	})

	it('appends with a trailing newline when no later key follows', () => {
		expect(setPhotoColorMode('status: draft', 'color', LABEL).output).toBe(
			'status: draft\ncolorMode: color\n',
		)
	})

	it('never replaces an authored colorMode and reports it', () => {
		const raw = WITH_PUBLISHED_AT.replace('favorite:', 'colorMode: black-and-white\nfavorite:')
		expect(setPhotoColorMode(raw, 'color', LABEL)).toEqual({
			output: raw,
			previous: 'black-and-white',
		})
	})

	it('names the file on broken YAML or an invalid value', () => {
		expect(() => setPhotoColorMode('title: [unclosed\n', 'color', LABEL)).toThrow(LABEL)
		expect(() => setPhotoColorMode('colorMode: sepia\n', 'color', LABEL)).toThrow(
			`${LABEL}: invalid colorMode "sepia"`,
		)
	})
})

describe('setPhotoMaster', () => {
	const identity = { sha256: '1'.repeat(64), master: 'Red Hill: #2.jpg' }
	const RAW = `title:
    en: "Red hill"
# the status is the owner's
status: draft # not yet
favorite: false
tags: []
`

	it('adds, replaces and takes out the two fields and keeps every other byte', () => {
		const added = setPhotoMaster(RAW, identity, LABEL)
		// a number-like sha256 and a name with YAML syntax stay strings
		expect(added).toBe(`${RAW}sha256: "${identity.sha256}"\nmaster: "Red Hill: #2.jpg"\n`)
		const commented = added.replace('sha256:', '# before\nsha256:')
		const other = { sha256: 'a'.repeat(64), master: 'b.jpg' }
		expect(setPhotoMaster(commented, other, LABEL)).toBe(
			`${RAW}# before\nsha256: ${other.sha256}\nmaster: b.jpg\n`,
		)
		expect(setPhotoMaster(added, identity, LABEL)).toBe(added)
		expect(setPhotoMaster(added, undefined, LABEL)).toBe(RAW)
		expect(setPhotoMaster(RAW, undefined, LABEL)).toBe(RAW)
	})

	it('fails on a YAML form it cannot edit in place', () => {
		expect(() => setPhotoMaster('{ status: draft }\n', identity, LABEL)).toThrow(LABEL)
	})
})
