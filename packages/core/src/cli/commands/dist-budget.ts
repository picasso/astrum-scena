import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { isMap, parseDocument } from 'yaml'

import {
	BUDGET_KINDS,
	measurePage,
	missingRoutes,
	PAGE_BUDGET_PATH,
	pageFile,
	readPageBudget,
	type Weight,
} from '../../lib/built-site/page-budget.ts'
import { type CliContext, flagOption, label } from '../context.ts'
import { budgetFileMissing, budgetWriteCommand, resolveDist } from './dist-check.ts'

// measures the pages page-budget.yaml names in the built site and, with --write, records the weights
// there as the budget: only the numbers change, the pages, their order and the comments stay. The
// owner runs it after a build; CI only compares (`dist check`) and never raises a budget

const NAME = 'dist budget'

const weightText = ({ raw, gzip }: Weight): string => `raw ${raw}, gzip ${gzip}`

// the indentation of the first indented line, so the written file keeps the site's style
const indentOf = (text: string): number => /^( +)\S/m.exec(text)?.[1]?.length ?? 4

export async function distBudget(context: CliContext): Promise<number> {
	const resolved = resolveDist(context, NAME)
	if (resolved === undefined) return 1
	const { dist, shown } = resolved
	const fail = (message: string): number => {
		context.err(`${NAME} FAIL: ${message}`)
		return 1
	}
	let budget
	try {
		budget = readPageBudget(context.root)
	} catch (error) {
		return fail((error as Error).message)
	}
	if (budget === undefined) return fail(budgetFileMissing(context))
	const missing = missingRoutes(dist, budget)
	if (missing.length > 0) {
		context.err(
			`${NAME} FAIL: the build ${shown} has no page for these routes; nothing written:`,
		)
		for (const { name, route } of missing)
			context.err(`  - ${name} ${route}: no ${pageFile(route)}`)
		return 1
	}
	const measured = budget.pages.map((page) => ({ page, actual: measurePage(dist, page.route) }))
	for (const { page, actual } of measured)
		context.out(
			`  ${page.name} ${page.route}: ${BUDGET_KINDS.map((kind) => `${kind} ${weightText(actual[kind])}`).join('; ')}`,
		)

	const file = path.join(context.root, PAGE_BUDGET_PATH)
	if (!flagOption(context, '--write')) {
		context.out(
			`${NAME} OK (${shown}: ${measured.length} pages measured; ${budgetWriteCommand(context)} records them in ${label(context, file)})`,
		)
		return 0
	}
	const text = readFileSync(file, 'utf8')
	const document = parseDocument(text)
	measured.forEach(({ actual }, index) => {
		for (const kind of BUDGET_KINDS) {
			const current = document.getIn(['pages', index, kind], true)
			if (isMap(current)) {
				current.set('raw', actual[kind].raw)
				current.set('gzip', actual[kind].gzip)
				continue
			}
			const node = document.createNode(actual[kind])
			node.flow = true
			document.setIn(['pages', index, kind], node)
		}
	})
	writeFileSync(file, document.toString({ indent: indentOf(text) }))
	context.out(`${NAME} OK (${shown}: wrote ${label(context, file)}, ${measured.length} pages)`)
	return 0
}
