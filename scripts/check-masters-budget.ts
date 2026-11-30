import path from 'node:path'

import { DEMO_MASTERS_DIR } from './lib/demo-masters.ts'
import { MASTERS_BUDGET_BYTES, measureMasters, megabytes } from './lib/masters-budget.ts'
import { siteRootArg } from './lib/site-root.ts'

// gate: the committed masters of the demo (`--site <dir>`, the demo by default) fit the budget

function main(): void {
	const directory = path.join(siteRootArg(), DEMO_MASTERS_DIR)
	const { total, files, ok } = measureMasters(directory)
	const summary = `${files} files, ${megabytes(total)} of ${megabytes(MASTERS_BUDGET_BYTES)}`
	if (!ok) {
		console.error(`check:masters-budget FAILED: ${directory} holds ${summary}`)
		process.exitCode = 1
		return
	}
	console.log(`check:masters-budget OK (${directory}: ${summary})`)
}

main()
