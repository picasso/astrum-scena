import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { type CliContext, label } from '../../context.ts'
import { AGENTS_FILE, renderBlock, withBlock } from '../agents-md.ts'
import { SKILL_ROOTS } from '../bundle.ts'
import { HOOK_FILE, HUSKY, huskyGaps } from '../commit-msg-hook.ts'
import { planConfigs, type PresetConfig } from '../configs.ts'
import { writeItem } from '../site-items.ts'
import {
	closedPhaseExtensions,
	closedPhaseSource,
	extensionSummary,
	readSiteSkills,
} from '../site-skills.ts'

const foreignReason = (config: PresetConfig, packageName: string): string =>
	config.kind === 'preset'
		? `does not extend the core's ${config.tool} preset ${packageName}/${config.entry}`
		: `does not import the core's ${config.tool} from ${packageName}/${config.entry}`

// installs the core's skills, agents and commit-msg hook with its version stamp, the skills of the
// extensions the site depends on with theirs, the managed block of AGENTS.md, the configs that extend
// its presets and the Pages Function wrappers of its contact handler. Everything is checked before
// the first write: a site file under a name of the core or an extension, or a package of a migration
// phase the site has closed, stops the run with nothing written. A file already equal to its
// package's copy is not rewritten, so a second run changes nothing
export function install(context: CliContext): number {
	const { core: bundle, extensions, items, orphans } = readSiteSkills(context)
	const closed = closedPhaseExtensions(context, extensions)
	if (closed.length > 0) {
		context.err(
			`install FAIL: the site closed its migration phase (${closedPhaseSource(context)}), but packages of that phase are installed:`,
		)
		for (const extension of closed)
			context.err(
				`  ${extension.name} ${extension.version}, with the skills ${extension.skills.join(', ')}`,
			)
		context.err(
			`Remove them from the site's dependencies and their skills from ${SKILL_ROOTS.join(' and ')}, then run the install again.`,
		)
		return 1
	}
	const foreign = items.filter(({ state }) => state.state === 'foreign')
	if (foreign.length > 0) {
		const reserved = [
			...bundle.skills,
			...bundle.agents,
			...extensions.flatMap((extension) => extension.skills),
			HOOK_FILE,
		]
		context.err(
			`install FAIL: the names of the core's skills, agents and commit-msg hook are reserved (${reserved.join(', ')}), and the site has its own:`,
		)
		for (const { item } of foreign)
			context.err(`  ${label(context, path.join(context.root, item.sitePath))}`)
		context.err('Rename or remove them, then run the install again.')
		return 1
	}
	const agentsFile = path.join(context.root, AGENTS_FILE)
	const currentAgents = existsSync(agentsFile) ? readFileSync(agentsFile, 'utf8') : undefined
	const nextAgents = withBlock(currentAgents, renderBlock(bundle.block, bundle.version))
	const configs = planConfigs(context.root, bundle.name)

	const written: string[] = []
	for (const { item, state } of items) {
		if (state.state === 'current') continue
		writeItem(item)
		written.push(item.sitePath)
	}
	if (nextAgents !== currentAgents) {
		writeFileSync(agentsFile, nextAgents)
		written.push(AGENTS_FILE)
	}
	for (const plan of configs) {
		if (plan.action === 'write') {
			const file = path.join(context.root, plan.config.file)
			mkdirSync(path.dirname(file), { recursive: true })
			writeFileSync(file, plan.content)
			written.push(plan.config.file)
		} else
			for (const file of plan.foreign)
				context.err(
					`install WARN: ${label(context, path.join(context.root, file))} ${foreignReason(plan.config, bundle.name)}; it is kept as it is`,
				)
	}
	for (const { sitePath, version } of orphans)
		context.err(
			`install WARN: ${label(context, path.join(context.root, sitePath))} was installed at ${version}, and no installed package ships it any more; remove it`,
		)
	const manifestFile = path.join(context.root, 'package.json')
	const gaps = huskyGaps(
		existsSync(manifestFile) ? readFileSync(manifestFile, 'utf8') : undefined,
	)
	if (gaps.length > 0)
		context.err(
			`install WARN: ${label(context, manifestFile)} has ${gaps.join(' and ')}, so git does not run ${HOOK_FILE}; add ${HUSKY} to devDependencies (pnpm add -D ${HUSKY}) and "prepare": "${HUSKY}" to the scripts`,
		)
	for (const file of written)
		context.out(`  wrote ${label(context, path.join(context.root, file))}`)
	const summaries = [
		`${bundle.name} ${bundle.version}: ${bundle.skills.length} skills, ${bundle.agents.length} agents`,
		...extensions.map(extensionSummary),
	]
	context.out(
		`install OK (${summaries.join('; ')}; ${written.length} written, ${items.length + 1 + configs.length - written.length} unchanged)`,
	)
	return 0
}
