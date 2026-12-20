import path from 'node:path'

import { ACCEPTED_FINDINGS_PATH, CORE_ACCEPTED_FINDINGS_PATH } from '../../lib/accepted-findings.ts'
import { loadAcceptedFindings } from '../accepted-findings.ts'
import { type CliContext, label } from '../context.ts'

// the core list and the optional site file parse, so Lighthouse and check contrast do not fail later
// on a broken record; a missing site file is an empty list

const GATE = 'check accepted-findings'

export function checkAcceptedFindings(context: CliContext): number {
	let findings
	try {
		findings = loadAcceptedFindings(context.coreRoot, context.root)
	} catch (error) {
		context.err(`${GATE} FAIL: ${(error as Error).message}`)
		return 1
	}
	const site = path.join(context.root, ACCEPTED_FINDINGS_PATH)
	context.out(
		`${GATE} OK (${findings.length} records: ${CORE_ACCEPTED_FINDINGS_PATH} and ${label(context, site)})`,
	)
	return 0
}
