import { realpath, stat } from 'node:fs/promises'
import path from 'node:path'

import { MASTERS_REGISTRY_PATH } from '@picasso-ai/astrum-scena/migration'

import { countByStatus, GENERATED_MAP_FILE, mapMasters } from '../../masters/map.ts'
import { MATCHING_DIR, matchMasters, PROPOSED_MAP_FILE } from '../../masters/match.ts'
import { optionPath } from '../option-path.ts'
import type { CliContext } from '../run.ts'

// `masters:match` proposes a master for each WordPress photo of a reconciliation directory, and
// `masters:map` maps the masters the owner dropped into its `masters-found/` folders. The directory is
// the one `normalize --reconciliation` wrote; relative paths resolve from the current directory. Neither
// writes the master registry: the owner moves the rows they accept into it, and a `--tracked-output`
// that names it is refused before anything is written

const resolveOption = ({ cwd, options }: CliContext, name: string): string | undefined =>
	optionPath(cwd, options, name)

export const REGISTRY_REFUSED = `--tracked-output names the master registry ${MASTERS_REGISTRY_PATH}, which this package never writes: give another file and move the accepted rows into the registry yourself`

const fileId = async (file: string): Promise<string | undefined> => {
	try {
		const { dev, ino } = await stat(file)
		return `${dev}:${ino}`
	} catch {
		return undefined
	}
}

// the path with the symlinks of its deepest existing ancestor resolved, so a file that does not exist
// yet, or a dangling symlink, compares by where it would be written
async function canonicalPath(file: string): Promise<string> {
	const missing: string[] = []
	let existing = path.resolve(file)
	for (;;) {
		try {
			return path.join(await realpath(existing), ...missing)
		} catch {
			const parent = path.dirname(existing)
			if (parent === existing) return path.resolve(file)
			missing.unshift(path.basename(existing))
			existing = parent
		}
	}
}

// the same path once symlinks are resolved, or the same file through another letter case
async function isMastersRegistry(root: string, file: string): Promise<boolean> {
	const registry = path.resolve(root, MASTERS_REGISTRY_PATH)
	if ((await canonicalPath(file)) === (await canonicalPath(registry))) return true
	const id = await fileId(file)
	return id !== undefined && id === (await fileId(registry))
}

export async function mastersMatch(context: CliContext): Promise<number> {
	const trackedOutput = resolveOption(context, '--tracked-output')
	if (trackedOutput && (await isMastersRegistry(context.root, trackedOutput))) {
		context.err(`masters:match FAIL: ${REGISTRY_REFUSED}`)
		return 1
	}
	const reconciliation = resolveOption(context, '--reconciliation')!
	const summary = await matchMasters({
		masters: resolveOption(context, '--masters')!,
		reconciliation,
		trackedOutput,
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
