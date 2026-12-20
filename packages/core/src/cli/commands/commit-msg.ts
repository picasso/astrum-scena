import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import {
	assertCommitRange,
	checkCommitMessage,
	commitLabel,
	parseCommitRules,
} from '../../lib/commit-message.ts'
import { type CliContext, label, stringOption } from '../context.ts'
import { AGENTS_FILE } from '../install/agents-md.ts'

// the commit messages of a site against the types and scopes of the "Commits" section of its AGENTS.md:
// `--file` checks the message the `commit-msg` hook gets, `--range <base>..<head>` every commit of a
// pull request, as the `commits` job of site.yml does. Not a gate: the gates check the files of the
// working tree, and a message exists only in the hook and in the history. Every problem of every
// commit is reported at once

const NAME = 'commit-msg'
const FILE_OPTION = '--file'
const RANGE_OPTION = '--range'

function git(root: string, args: readonly string[]): string {
	const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' })
	if (result.error) throw new Error(`git ${args.join(' ')}: ${result.error.message}`)
	if (result.status !== 0)
		throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim() || result.status}`)
	return result.stdout
}

function rangeMessages(root: string, range: string): { commit: string; message: string }[] {
	assertCommitRange(range)
	return git(root, ['rev-list', '--reverse', range])
		.split('\n')
		.filter(Boolean)
		.map((commit) => ({ commit, message: git(root, ['log', '-1', '--format=%B', commit]) }))
}

export function commitMsg(context: CliContext): number {
	const file = stringOption(context, FILE_OPTION)
	const range = stringOption(context, RANGE_OPTION)
	if ((file === undefined) === (range === undefined))
		throw new Error(`give one of ${FILE_OPTION} <path> or ${RANGE_OPTION} <base>..<head>`)
	const agentsFile = path.join(context.root, AGENTS_FILE)
	const shown = label(context, agentsFile)
	if (!existsSync(agentsFile))
		throw new Error(
			`${shown}: missing; its "Commits" section lists the commit types and scopes of the site`,
		)
	const rules = parseCommitRules(readFileSync(agentsFile, 'utf8'), shown)
	const checked =
		range === undefined
			? [
					{
						name: undefined,
						violations: checkCommitMessage(
							readFileSync(path.resolve(context.cwd, file!), 'utf8'),
							rules,
						),
					},
				]
			: rangeMessages(context.root, range).map(({ commit, message }) => ({
					name: commitLabel(commit, message),
					violations: checkCommitMessage(message, rules, { cleanup: false }),
				}))
	const problems = checked.flatMap(({ name, violations }) =>
		violations.map((violation) => (name === undefined ? violation : `${name}: ${violation}`)),
	)
	if (problems.length > 0) {
		context.err(`${NAME} FAIL (${shown}, ${problems.length}):`)
		for (const problem of problems) context.err(`  - ${problem}`)
		return 1
	}
	context.out(
		range === undefined
			? `${NAME} OK (${shown})`
			: `${NAME} OK (${shown}, ${checked.length} commits of ${range})`,
	)
	return 0
}
