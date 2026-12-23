import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { loadSiteSection } from '../../config/loader.ts'
import { themeTokenDifferences } from '../../theme/template-diff.ts'
import { THEME_FILE } from '../../theme/tokens.ts'
import { type CliContext, command, trees } from '../context.ts'
import { sitePath } from '../trees.ts'
import { TEMPLATE_DIR } from './init.ts'

export const themeTemplate = (context: CliContext): string =>
	path.join(context.coreRoot, TEMPLATE_DIR, THEME_FILE)

// the template declares no chip colors, so a site with taxonomy dimensions cannot use it: it would
// pass the gate and fail the build
export const dimensionsProblem = (context: CliContext): string | undefined =>
	Object.keys(loadSiteSection(context.root, 'content').taxonomy.dimensions).length === 0
		? undefined
		: 'theme.matchCore is on, but the core theme declares no --color-dimension-* token and the site has taxonomy dimensions; turn it off'

// a checkout may turn line endings into CRLF
const normalized = (css: string): string => css.replace(/\r\n/g, '\n')

// a site that takes the core theme unchanged would otherwise keep the values of an older core
// without a word
export function checkTheme(context: CliContext): number {
	if (!loadSiteSection(context.root, 'theme').matchCore) {
		context.out("check theme OK (theme.matchCore is off: the theme is the site's own)")
		return 0
	}
	const problem = dimensionsProblem(context)
	if (problem) {
		context.err(`check theme FAILED — ${problem}`)
		return 1
	}
	const file = sitePath(trees(context).siteRoot, THEME_FILE)
	const themeFile = path.join(context.root, THEME_FILE)
	const sync = `Rewrite it: ${command(context, 'theme sync')}.`
	if (!existsSync(themeFile)) {
		context.err(`check theme FAILED — no theme file ${file}. ${sync}`)
		return 1
	}
	const own = normalized(readFileSync(themeFile, 'utf8'))
	const template = normalized(readFileSync(themeTemplate(context), 'utf8'))
	if (own === template) {
		context.out(`check theme OK (${file} is the core theme)`)
		return 0
	}
	context.err(`check theme FAILED — ${file} differs from the theme of the installed core:`)
	try {
		const differences = themeTokenDifferences(own, template, file)
		for (const difference of differences) context.err(`  - ${difference}`)
		if (differences.length === 0)
			context.err('  - no token differs: the difference is in comments, fonts or rules')
	} catch (error) {
		context.err(`  - the file does not parse: ${(error as Error).message}`)
	}
	context.err(`${sync} To keep your own values, turn theme.matchCore off.`)
	return 1
}
