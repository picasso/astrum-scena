import path from 'node:path'

import { countByStatus, GENERATED_MAP_FILE, mapMasters } from '../../masters/map.ts'
import { MATCHING_DIR, matchMasters, PROPOSED_MAP_FILE } from '../../masters/match.ts'
import type { CliContext } from '../run.ts'

// `masters:match` proposes a master for each WordPress photo of a reconciliation directory, and
// `masters:map` maps the masters the owner dropped into its `masters-found/` folders. The directory is
// the one `normalize --reconciliation` wrote; relative paths resolve from the site root. Neither
// writes the master registry: the owner moves the rows they accept into it

const siteRoot = ({ cwd, options }: CliContext): string =>
	path.resolve(cwd, typeof options['--root'] === 'string' ? options['--root'] : '.')

function resolveOption(context: CliContext, root: string, name: string): string | undefined {
	const value = context.options[name]
	return typeof value === 'string' ? path.resolve(root, value) : undefined
}

export async function mastersMatch(context: CliContext): Promise<number> {
	const root = siteRoot(context)
	const reconciliation = resolveOption(context, root, '--reconciliation')!
	const summary = await matchMasters({
		masters: resolveOption(context, root, '--masters')!,
		reconciliation,
		trackedOutput: resolveOption(context, root, '--tracked-output'),
	})
	context.out(JSON.stringify(summary, null, 2))
	context.out(`proposed map: ${path.join(reconciliation, MATCHING_DIR, PROPOSED_MAP_FILE)}`)
	return 0
}

export async function mastersMap(context: CliContext): Promise<number> {
	const root = siteRoot(context)
	const reconciliation = resolveOption(context, root, '--reconciliation')!
	const rows = await mapMasters(reconciliation)
	context.out(JSON.stringify(countByStatus(rows), null, 2))
	context.out(`master map: ${path.join(reconciliation, GENERATED_MAP_FILE)}`)
	return 0
}
