import { readFile } from 'node:fs/promises'

import {
	assertCommitRange,
	checkCommitMessage,
	commitLabel,
	type CommitRules,
	parseCommitRules,
	SCISSORS,
} from '../packages/core/src/lib/commit-message.ts'
import { git, isMain } from './lib/cli.ts'
import {
	checkFingerprint,
	type Denylist,
	describeLeak,
	findLeaks,
	FORK_WARNING,
	forkPullRequest,
	listRequired,
	loadDenylist,
	MISSING_DENYLIST_HINT,
} from './lib/identity.ts'
import { findLocalPaths } from './lib/local-paths.ts'

// commit-msg gate of this repository: the core's rule of a commit message (format, the types and
// scopes of the AGENTS.md "Commits" section, no AI attribution), and on top of it no line leaks the
// reference-site identity or a local path (check:identity and check:local-paths rules: commit
// messages are published with the history). `--range <base>..<head>` checks every commit of a range,
// as CI does for a PR.

const AGENTS_MD = new URL('../AGENTS.md', import.meta.url)

// a leak is reported by line and rule, never by its text, so logs do not repeat it; the line number
// is that of the message file, counted before cleanup drops comments and the scissors part. Without
// the owner's list only CI fails, as in check:identity, and not in a pull request from a fork;
// elsewhere the generic patterns still apply
export function identityViolations(
	message: string,
	denylist: Denylist,
	{ cleanup = true, ci = listRequired() }: { cleanup?: boolean; ci?: boolean } = {},
): string[] {
	if (denylist.entries.length === 0 && ci)
		return [`the owner denylist is missing or empty. ${MISSING_DENYLIST_HINT}`]
	const all = message.replaceAll('\r\n', '\n').split('\n')
	const scissors = cleanup ? all.indexOf(SCISSORS) : -1
	const kept = scissors === -1 ? all : all.slice(0, scissors)
	return kept.flatMap((line, index) =>
		cleanup && line.trim().startsWith('#')
			? []
			: [
					...findLeaks(line, denylist).map(
						(leak) => `line ${index + 1} leaks identity (${describeLeak(leak)})`,
					),
					...findLocalPaths(line).map(() => `line ${index + 1} leaks a local path`),
				],
	)
}

// other violations quote the message, so a message that leaks reports only its leaks
function messageViolations(
	message: string,
	rules: CommitRules,
	denylist: Denylist,
	cleanup: boolean,
): { leaks: boolean; violations: string[] } {
	const leaks = identityViolations(message, denylist, { cleanup })
	if (leaks.length > 0) return { leaks: true, violations: leaks }
	return { leaks: false, violations: checkCommitMessage(message, rules, { cleanup }) }
}

function rangeMessages(range: string): { commit: string; message: string }[] {
	assertCommitRange(range)
	return git('rev-list', '--reverse', range)
		.split('\n')
		.filter(Boolean)
		.map((commit) => ({ commit, message: git('log', '-1', '--format=%B', commit) }))
}

async function main(): Promise<void> {
	const [first, second] = process.argv.slice(2)
	if (!first || (first === '--range' && !second))
		throw new Error(
			'usage: check-commit-msg <commit-message-file> | check-commit-msg --range <base>..<head>',
		)
	const rules = parseCommitRules(await readFile(AGENTS_MD, 'utf8'))
	const denylist = await loadDenylist()
	if (denylist.entries.length === 0 && !listRequired())
		console.error(
			forkPullRequest()
				? `commit-msg WARNING — ${FORK_WARNING}`
				: `commit-msg WARNING — the owner denylist is missing or empty, so only the generic patterns are checked; CI checks the list. ${MISSING_DENYLIST_HINT}`,
		)
	const stale = await checkFingerprint(denylist)
	if (stale) {
		console.error(`commit-msg check FAILED — ${stale}`)
		process.exitCode = 1
		return
	}
	const failures =
		first === '--range'
			? rangeMessages(second!).flatMap(({ commit, message }) => {
					const { leaks, violations } = messageViolations(message, rules, denylist, false)
					const label = leaks ? commit.slice(0, 7) : commitLabel(commit, message)
					return violations.map((violation) => `${label}: ${violation}`)
				})
			: messageViolations(await readFile(first, 'utf8'), rules, denylist, true).violations
	if (failures.length === 0) return
	console.error('commit-msg check FAILED:')
	for (const failure of failures) console.error(`  - ${failure}`)
	process.exitCode = 1
}

if (isMain(import.meta.url)) await main()
