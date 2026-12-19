import path from 'node:path'

import { type CliContext, command, label } from '../../context.ts'
import type { CoreItem } from '../bundle.ts'
import type { ItemState } from '../site-items.ts'
import { extensionSummary, readSiteSkills } from '../site-skills.ts'

// the skills, agents and commit-msg hook of the core and the skills of its extensions in the site are
// the copies of the installed packages: once any of them, or a site file under one of their names, is
// present, every one must equal its package's copy with its version stamp, and no stamped skill may
// stay behind once no installed package ships it. A site without any passes, so the gate holds
// before the first install
export function checkSkills(context: CliContext): number {
	const { core, extensions, items, orphans } = readSiteSkills(context)
	if (orphans.length === 0 && items.every(({ state }) => state.state === 'missing')) {
		context.out('check skills OK (no core skills installed)')
		return 0
	}
	const problem = ({ owner }: CoreItem, state: ItemState): string | undefined => {
		const copy = `${owner.name} ${owner.version}`
		switch (state.state) {
			case 'current':
				return undefined
			case 'missing':
				return 'missing'
			case 'foreign':
				return `not the copy of ${copy}: a file of the site may not take a name of ${owner.name}`
			case 'stale':
				return state.version === owner.version
					? `differs from the copy of ${copy}`
					: `installed by ${owner.name} ${state.version}, the installed ${owner.name === core.name ? 'core' : 'package'} is ${owner.version}`
		}
	}
	const where = (sitePath: string) => label(context, path.join(context.root, sitePath))
	const problems = items.flatMap(({ item, state }) => {
		const detail = problem(item, state)
		return detail === undefined ? [] : [`${where(item.sitePath)}: ${detail}`]
	})
	const leftovers = orphans.map(
		({ sitePath, version }) =>
			`${where(sitePath)}: installed at ${version}, and no installed package ships it any more; remove it`,
	)
	if (problems.length + leftovers.length > 0) {
		context.err(
			'check skills FAIL: the skills, agents and commit-msg hook in the site are not the copies of the installed packages:',
		)
		for (const line of [...problems, ...leftovers]) context.err(`  ${line}`)
		if (problems.length > 0) context.err(`Reinstall them: ${command(context, 'install')}`)
		return 1
	}
	const summaries = [
		`${core.skills.length} skills, ${core.agents.length} agents of ${core.name} ${core.version}`,
		...extensions.map(extensionSummary),
	]
	context.out(`check skills OK (${summaries.join('; ')})`)
	return 0
}
