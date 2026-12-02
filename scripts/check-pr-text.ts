import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

import { identityViolations } from './check-commit-msg.ts'
import {
	checkFingerprint,
	type Denylist,
	FORK_WARNING,
	forkPullRequest,
	listRequired,
	loadDenylist,
	MISSING_DENYLIST_HINT,
} from './lib/identity.ts'

// gate: the title, the body and the branch name of a pull request are published like its commits,
// so they pass the commit-msg identity rules (owner list, domains, hex IDs, local paths). In CI they
// are read from the `pull_request` event at GITHUB_EVENT_PATH, never from step env, which the runner
// prints into the log; locally (the owner's check of a fork's PR) from PR_TITLE, PR_BODY and
// PR_BRANCH. A report names the field and the line, never the text. Every line counts, `#` headings
// of the Markdown body included.

export const PR_FIELDS = [
	['title', 'PR_TITLE'],
	['body', 'PR_BODY'],
	['branch', 'PR_BRANCH'],
] as const

export type PrText = Record<(typeof PR_FIELDS)[number][0], string>

export function prTextViolations(
	text: PrText,
	denylist: Denylist,
	{ ci = listRequired() }: { ci?: boolean } = {},
): string[] {
	if (denylist.entries.length === 0 && ci)
		return [`the owner denylist is missing or empty. ${MISSING_DENYLIST_HINT}`]
	return PR_FIELDS.flatMap(([field]) =>
		identityViolations(text[field], denylist, { cleanup: false, ci: false }).map(
			(violation) => `PR ${field}: ${violation}`,
		),
	)
}

const asText = (value: unknown): string => (typeof value === 'string' ? value : '')

// an empty title or branch means the text never arrived (a failed `gh pr view`), not a clean PR;
// only the body may be empty
export async function readPrText(env: NodeJS.ProcessEnv = process.env): Promise<PrText> {
	let text: PrText
	if (env.GITHUB_EVENT_PATH) {
		const event = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8')) as {
			pull_request?: { title?: unknown; body?: unknown; head?: { ref?: unknown } }
		}
		const pr = event.pull_request
		if (!pr)
			throw new Error('check-pr-text: the event at GITHUB_EVENT_PATH has no pull_request')
		text = { title: asText(pr.title), body: asText(pr.body), branch: asText(pr.head?.ref) }
	} else {
		const missing = PR_FIELDS.filter(([, name]) => env[name] === undefined)
		if (missing.length > 0)
			throw new Error(
				`check-pr-text reads the pull request from ${PR_FIELDS.map(([, name]) => name).join(', ')} outside CI; unset: ${missing.map(([, name]) => name).join(', ')}`,
			)
		text = Object.fromEntries(PR_FIELDS.map(([field, name]) => [field, env[name]!])) as PrText
	}
	const empty = (['title', 'branch'] as const).filter((field) => text[field].trim() === '')
	if (empty.length > 0)
		throw new Error(`check-pr-text: the pull request ${empty.join(' and ')} is empty`)
	return text
}

async function main(): Promise<void> {
	const text = await readPrText()
	const denylist = await loadDenylist()
	if (denylist.entries.length === 0 && !listRequired())
		console.error(
			forkPullRequest()
				? `pr-text WARNING — ${FORK_WARNING}`
				: `pr-text WARNING — the owner denylist is missing or empty, so only the generic patterns are checked; CI checks the list. ${MISSING_DENYLIST_HINT}`,
		)
	const stale = await checkFingerprint(denylist)
	const failures = stale ? [stale] : prTextViolations(text, denylist)
	if (failures.length === 0) {
		console.log('pr-text OK (title, body and branch)')
		return
	}
	console.error('pr-text check FAILED:')
	for (const failure of failures) console.error(`  - ${failure}`)
	process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
