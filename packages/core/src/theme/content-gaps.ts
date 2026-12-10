import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { CONTENT_GAPS, type ContentGap } from '../lib/blocks/content-gap.ts'
import { THEME_FILE, tokenValues } from './tokens.ts'

// the one exception to a theme value never being parsed: a Gallery's `sizes` counts its columns as the
// CSS grid does, from the gap between cells, so the build needs each `--content-gap-*` in px
const PX_VALUE = /^(\d+(?:\.\d+)?|\.\d+)px$/

export type ContentGaps = Readonly<Record<ContentGap, number>>

export function parseContentGaps(css: string, file = THEME_FILE): ContentGaps {
	const gaps = {} as Record<ContentGap, number>
	for (const gap of CONTENT_GAPS) {
		const name = `--content-gap-${gap}`
		const values = [...new Set(tokenValues(css, name))]
		if (values.length === 0) throw new Error(`${file}: ${name} is not declared`)
		const value = values[0]!
		const px = PX_VALUE.exec(value)
		if (values.length > 1 || !px)
			throw new Error(
				`${file}: ${name} needs one value in px, which a Gallery's sizes reads at build time; got ${values.map((item) => `"${item}"`).join(', ')}`,
			)
		gaps[gap] = Number(px[1])
	}
	return gaps
}

export function loadContentGaps(siteRoot: string): ContentGaps {
	const file = path.resolve(siteRoot, THEME_FILE)
	if (!existsSync(file)) throw new Error(`${THEME_FILE}: the site has no theme file`)
	return parseContentGaps(readFileSync(file, 'utf8'))
}
