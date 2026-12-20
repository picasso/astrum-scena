import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { contrastFindings, describeFinding } from '../../lib/accepted-findings.ts'
import { WCAG_AA_TEXT } from '../../theme/contrast.ts'
import { THEME_FILE } from '../../theme/tokens.ts'
import { loadAcceptedFindings } from '../accepted-findings.ts'
import { type CliContext, trees } from '../context.ts'
import { checkThemeContrast, CONTRAST_PAIRS, THEMES } from '../contrast.ts'
import { sitePath } from '../trees.ts'

// the body text, the links and the footer text of the site's theme read on their background in the
// dark and the light theme (WCAG AA, 4.5:1). A pair the owner accepted is named and does not fail;
// a record whose pair now passes only warns

const warningLine = (context: CliContext, text: string): void => {
	context.err(text)
	if (context.env.GITHUB_ACTIONS === 'true') {
		const data = text.replace(/%/g, '%25').replace(/\r?\n/g, '%0A')
		context.out(`::warning::${data}`)
	}
}

export function checkContrast(context: CliContext): number {
	const { siteRoot } = trees(context)
	const file = sitePath(siteRoot, THEME_FILE)
	const themeFile = path.join(context.root, THEME_FILE)
	if (!existsSync(themeFile)) {
		context.err(`check contrast FAILED — no theme file ${file}`)
		return 1
	}
	let records
	try {
		records = contrastFindings(loadAcceptedFindings(context.coreRoot, context.root))
	} catch (error) {
		context.err(`check contrast FAILED — ${(error as Error).message}`)
		return 1
	}
	let report
	try {
		report = checkThemeContrast(readFileSync(themeFile, 'utf8'), file, records)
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
	const accepted =
		report.accepted.length === 0
			? ''
			: `; accepted: ${report.accepted.map((pair) => `${pair.theme} ${pair.text} on ${pair.background}`).join(', ')}`
	context.out(
		`check contrast OK (${report.results.length} pairs: ${CONTRAST_PAIRS.length} in ${THEMES.join(' and ')} of ${file}${accepted})`,
	)
	for (const record of records) {
		const result = report.results.find(
			(entry) =>
				entry.theme === record.theme &&
				entry.text === record.text &&
				entry.background === record.background,
		)
		if (result !== undefined) {
			if (result.ratio >= WCAG_AA_TEXT)
				warningLine(
					context,
					`check contrast WARN: ${describeFinding(record)} matched a pair that now passes`,
				)
		} else
			warningLine(
				context,
				`check contrast WARN: ${describeFinding(record)} matched no contrast pair`,
			)
	}
	return 0
}
