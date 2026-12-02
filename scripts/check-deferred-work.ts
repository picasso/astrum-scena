import { readFileSync } from 'node:fs'

import {
	DEFERRED_HISTORY_FILE,
	DEFERRED_WORK_FILE,
	EPICS_FILE,
	historyEntryErrors,
	openEntryErrors,
	parseEntries,
} from './lib/deferred-work.ts'
import { parseSprintStatus, SPRINT_STATUS_FILE } from './lib/sprint-status.ts'

// fails when an open deferred-work entry has no single target, or targets a story that is missing,
// done or lacks the epics.md criterion linking the entry's spec, or when a history entry is neither
// closed nor wontfix

function report(file: string, errors: readonly string[]): void {
	if (errors.length === 0) return
	console.error(`check:deferred-work FAILED: ${file}`)
	for (const error of errors) console.error(`  - ${error}`)
	process.exitCode = 1
}

function main(): void {
	let open, history, statuses, epics
	try {
		open = parseEntries(readFileSync(DEFERRED_WORK_FILE, 'utf8'))
		history = parseEntries(readFileSync(DEFERRED_HISTORY_FILE, 'utf8'))
		statuses = parseSprintStatus(readFileSync(SPRINT_STATUS_FILE, 'utf8'))
		epics = readFileSync(EPICS_FILE, 'utf8')
	} catch (error) {
		console.error(`check:deferred-work FAILED: ${(error as Error).message}`)
		process.exitCode = 1
		return
	}
	report(DEFERRED_WORK_FILE, openEntryErrors(open, statuses, epics))
	report(DEFERRED_HISTORY_FILE, historyEntryErrors(history))
	if (!process.exitCode)
		console.log(
			`check:deferred-work OK (${open.length} open entries, ${history.length} closed entries)`,
		)
}

main()
