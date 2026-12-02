import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import {
	parseSprintStatus,
	PLANNING_DIR,
	type Spec,
	specKey,
	specStatus,
	SPRINT_STATUS_FILE,
	sprintStatusErrors,
	STORY_KEY,
} from './lib/sprint-status.ts'

// fails when sprint-status.yaml disagrees with the frontmatter status of a story spec (a freeform
// spec, whose key is no `<epic>-<story>`, has no key to match), a parent story with
// the status of its children, or a done epic with its stories

function main(): void {
	let statuses: Map<string, string>
	const specs: Spec[] = []
	try {
		statuses = parseSprintStatus(readFileSync(SPRINT_STATUS_FILE, 'utf8'))
		for (const file of readdirSync(PLANNING_DIR).sort()) {
			const key = specKey(file)
			if (key === undefined || !STORY_KEY.test(key)) continue
			specs.push({
				key,
				status: specStatus(readFileSync(path.join(PLANNING_DIR, file), 'utf8')),
			})
		}
	} catch (error) {
		console.error(`check:sprint-status FAILED: ${(error as Error).message}`)
		process.exitCode = 1
		return
	}
	const errors = sprintStatusErrors(statuses, specs)
	if (errors.length > 0) {
		console.error(`check:sprint-status FAILED: ${SPRINT_STATUS_FILE}`)
		for (const error of errors) console.error(`  - ${error}`)
		process.exitCode = 1
		return
	}
	console.log(`check:sprint-status OK (${statuses.size} keys, ${specs.length} specs)`)
}

main()
