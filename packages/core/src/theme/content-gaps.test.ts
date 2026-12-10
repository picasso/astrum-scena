import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { siteRoot } from '../config/site-root.ts'
import { loadContentGaps, parseContentGaps } from './content-gaps.ts'
import { THEME_FILE } from './tokens.ts'

const theme = (small = '8px') =>
	`:root {\n\t/* --content-gap-small: 99px; */\n\t--content-gap-none: 0px;\n\t--content-gap-tiny: 4px;\n\t--content-gap-small: ${small};\n\t--content-gap-medium: 12px;\n\t--content-gap-large: 16px !important;\n}\n.prose { gap: var(--content-gap-small); }\n`

const scratch: string[] = []
afterAll(() => {
	for (const dir of scratch) rmSync(dir, { force: true, recursive: true })
})

describe('parseContentGaps', () => {
	it('reads the px of every gap of the scale, past comments and uses', () => {
		expect(parseContentGaps(theme())).toEqual({
			none: 0,
			tiny: 4,
			small: 8,
			medium: 12,
			large: 16,
		})
		expect(parseContentGaps(theme('10.5px')).small).toBe(10.5)
	})

	it('fails on a gap that is not in px, naming the file and the token', () => {
		expect(() => parseContentGaps(theme('0.5rem'))).toThrow(
			`${THEME_FILE}: --content-gap-small needs one value in px, which a Gallery's sizes reads at build time; got "0.5rem"`,
		)
		expect(() => parseContentGaps(theme('calc(4px * 2)'))).toThrow('--content-gap-small')
		expect(() => parseContentGaps(theme('8%'))).toThrow('--content-gap-small')
	})

	it('fails on a missing gap and on one declared with two values', () => {
		expect(() => parseContentGaps(theme().replace(/\t--content-gap-tiny: 4px;\n/, ''))).toThrow(
			`${THEME_FILE}: --content-gap-tiny is not declared`,
		)
		expect(() =>
			parseContentGaps(
				`${theme()}@media (width > 60rem) { :root { --content-gap-small: 12px; } }`,
			),
		).toThrow('got "8px", "12px"')
		expect(
			parseContentGaps(`${theme()}[data-theme='dark'] { --content-gap-small: 8px; }`).small,
		).toBe(8)
	})
})

describe('loadContentGaps', () => {
	it("reads the demo's theme", () => {
		expect(loadContentGaps(siteRoot)).toEqual({
			none: 0,
			tiny: 4,
			small: 8,
			medium: 12,
			large: 16,
		})
	})

	it("reads the site's theme file and fails without one", () => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-gaps-'))
		scratch.push(root)
		expect(() => loadContentGaps(root)).toThrow(`${THEME_FILE}: the site has no theme file`)
		mkdirSync(path.join(root, path.dirname(THEME_FILE)), { recursive: true })
		writeFileSync(path.join(root, THEME_FILE), theme('2em'))
		expect(() => loadContentGaps(root)).toThrow('--content-gap-small needs one value in px')
	})
})
