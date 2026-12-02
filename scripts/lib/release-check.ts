import { parseVersion } from './upgrading.ts'

export const RELEASE_BASE = 'origin/main'
export const CORE_VERSION_STEP = 'core version'

export type ReleaseStep = { name: string; command?: readonly string[] }

// the release gates CI shows only after a push, in the order a failure is cheapest to read
export function releaseSteps(node: string): ReleaseStep[] {
	return [
		{
			name: 'check:api-breaking',
			command: ['pnpm', 'check:api-breaking', '--base', RELEASE_BASE],
		},
		{
			name: 'commit messages',
			command: [
				node,
				'--experimental-strip-types',
				'--env-file-if-exists=.env',
				'scripts/check-commit-msg.ts',
				'--range',
				`${RELEASE_BASE}..HEAD`,
			],
		},
		{ name: CORE_VERSION_STEP },
		{ name: 'check:upgrading', command: ['pnpm', 'check:upgrading'] },
		{ name: 'check:identity', command: ['pnpm', 'check:identity', '--require-list'] },
	]
}

// a branch that changes the core's npm version releases it as `0.<epic>.<story>` of the story,
// which is the repository version `1.<epic>.<story>`
export function coreVersionErrors(
	repoVersion: string,
	coreFrom: string | undefined,
	coreTo: string,
): string[] {
	if (coreFrom === coreTo) return []
	const repo = parseVersion(repoVersion)
	if (!repo) return [`the repository version "${repoVersion}" is not <major>.<minor>.<patch>`]
	const expected = `0.${repo.minor}.${repo.patch}`
	if (coreTo === expected) return []
	return [
		`the core version ${coreFrom ?? '(none)'} → ${coreTo} is not ${expected}, the 0.<epic>.<story> of the repository version ${repoVersion}`,
	]
}

// runs the steps in order and returns the name of the first that fails
export function runSteps(
	steps: readonly ReleaseStep[],
	run: (step: ReleaseStep) => boolean,
): string | undefined {
	for (const step of steps) if (!run(step)) return step.name
	return undefined
}
