import path from 'node:path'

import { countByStatus, GENERATED_MAP_FILE, mapMasters } from '../../masters/map.ts'
import { MATCHING_DIR, matchMasters, PROPOSED_MAP_FILE } from '../../masters/match.ts'
import { optionPath } from '../option-path.ts'
import type { CliContext } from '../run.ts'

// `masters:match` proposes a master for each WordPress photo of a reconciliation directory, and
// `masters:map` maps the masters the owner dropped into its `masters-found/` folders. The directory is
// the one `normalize --reconciliation` wrote; relative paths resolve from the current directory. Neither
// writes the master registry: the owner moves the rows they accept into it

const resolveOption = ({ cwd, options }: CliContext, name: string): string | undefined =>
	optionPath(cwd, options, name)

export async function mastersMatch(context: CliContext): Promise<number> {
	const reconciliation = resolveOption(context, '--reconciliation')!
	const summary = await matchMasters({
		masters: resolveOption(context, '--masters')!,
		reconciliation,
		trackedOutput: resolveOption(context, '--tracked-output'),
	})
	context.out(JSON.stringify(summary, null, 2))
	context.out(`proposed map: ${path.join(reconciliation, MATCHING_DIR, PROPOSED_MAP_FILE)}`)
	return 0
}

export async function mastersMap(context: CliContext): Promise<number> {
	const reconciliation = resolveOption(context, '--reconciliation')!
	const rows = await mapMasters(reconciliation)
	context.out(JSON.stringify(countByStatus(rows), null, 2))
	context.out(`master map: ${path.join(reconciliation, GENERATED_MAP_FILE)}`)
	return 0
}
