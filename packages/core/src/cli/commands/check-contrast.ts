import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { THEME_FILE } from '../../theme/tokens.ts'
import { type CliContext, trees } from '../context.ts'
import { checkThemeContrast, CONTRAST_PAIRS, THEMES } from '../contrast.ts'
import { sitePath } from '../trees.ts'

// the body text, the links and the footer text of the site's theme read on their background in the
// dark and the light theme (WCAG AA, 4.5:1)
export function checkContrast(context: CliContext): number {
	const { siteRoot } = trees(context)
	const file = sitePath(siteRoot, THEME_FILE)
	const themeFile = path.join(context.root, THEME_FILE)
	if (!existsSync(themeFile)) {
		context.err(`check contrast FAILED — no theme file ${file}`)
		return 1
	}
	let report
	try {
		report = checkThemeContrast(readFileSync(themeFile, 'utf8'), file)
	} catch (error) {
		context.err(`check contrast FAILED — ${file}: ${(error as Error).message}`)
		return 1
	}
	if (report.problems.length > 0) {
		context.err('check contrast FAILED — theme text below WCAG AA on its background:')
		for (const problem of report.problems) context.err(`  - ${problem}`)
		context.err(`Darken or lighten the text token in ${file} until each pair reaches 4.5:1.`)
		return 1
	}
	context.out(
		`check contrast OK (${report.results.length} pairs: ${CONTRAST_PAIRS.length} in ${THEMES.join(' and ')} of ${file})`,
	)
	return 0
}
