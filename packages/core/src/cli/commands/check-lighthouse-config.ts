import path from 'node:path'

import { LIGHTHOUSE_PATH } from '../../lib/lighthouse.ts'
import { type CliContext, label } from '../context.ts'
import { loadLighthouseConfig } from './lighthouse.ts'

// lighthouse.yaml is there and parses, so the lighthouse job of the site's CI does not fail on it after
// the build; what the pages score needs that job

const GATE = 'check lighthouse-config'

export function checkLighthouseConfig(context: CliContext): number {
	let config
	try {
		config = loadLighthouseConfig(context)
	} catch (error) {
		context.err(`${GATE} FAIL: ${(error as Error).message}`)
		return 1
	}
	const paths = config.groups.flat().length
	context.out(
		`${GATE} OK (${label(context, path.join(context.root, LIGHTHOUSE_PATH))}: ${paths} URLs in ${config.groups.length} shards)`,
	)
	return 0
}
