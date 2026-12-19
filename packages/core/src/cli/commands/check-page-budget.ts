import path from 'node:path'

import {
	PAGE_BUDGET_PATH,
	readPageBudget,
	unwrittenPages,
} from '../../lib/built-site/page-budget.ts'
import { type CliContext, command, label } from '../context.ts'
import { budgetFileMissing } from './dist-check.ts'

// what the page budget shows before a build: the file is there, parses and records the weights of each
// of its pages. Whether a page outgrew them needs the build, so `dist check` compares them

const GATE = 'check page-budget'

export function checkPageBudget(context: CliContext): number {
	const fail = (message: string): number => {
		context.err(`${GATE} FAIL: ${message}`)
		return 1
	}
	let budget
	try {
		budget = readPageBudget(context.root)
	} catch (error) {
		return fail((error as Error).message)
	}
	if (budget === undefined) return fail(budgetFileMissing(context))
	const unwritten = unwrittenPages(budget)
	if (unwritten.length > 0)
		return fail(
			`${PAGE_BUDGET_PATH} records no budget for ${unwritten.map(({ name, route }) => `${name} ${route}`).join(', ')}; build the site, then run ${command(context, 'dist budget --write')}`,
		)
	context.out(
		`${GATE} OK (${label(context, path.join(context.root, PAGE_BUDGET_PATH))}: ${budget.pages.length} pages)`,
	)
	return 0
}
