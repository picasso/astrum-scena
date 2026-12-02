import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

import {
	coreVersionErrors,
	RELEASE_BASE,
	type ReleaseStep,
	releaseSteps,
	runSteps,
} from './lib/release-check.ts'

// repeats before the release PR the gates CI would show only after a push: the API and core release
// gate and the commit messages against origin/main, the core version against the repository version,
// UPGRADING.md and the identity gate with the owner's list required. Stops at the first failure.

const CORE_PACKAGE = 'packages/core/package.json'

const git = (...args: string[]): string =>
	execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

const versionOf = (text: string) => (JSON.parse(text) as { version: string }).version

function coreVersionStep(): boolean {
	const mergeBase = git('merge-base', RELEASE_BASE, 'HEAD').trim()
	let coreFrom: string | undefined
	try {
		coreFrom = versionOf(git('show', `${mergeBase}:${CORE_PACKAGE}`))
	} catch {
		coreFrom = undefined
	}
	const repoVersion = versionOf(readFileSync('package.json', 'utf8'))
	const coreTo = versionOf(readFileSync(CORE_PACKAGE, 'utf8'))
	const errors = coreVersionErrors(repoVersion, coreFrom, coreTo)
	for (const error of errors) console.error(`  - ${error}`)
	if (errors.length === 0) console.log(`core version OK (${coreTo}, repository ${repoVersion})`)
	return errors.length === 0
}

function runStep(step: ReleaseStep): boolean {
	console.log(`release:check → ${step.name}`)
	if (!step.command) {
		try {
			return coreVersionStep()
		} catch (error) {
			console.error(`  - ${(error as Error).message}`)
			return false
		}
	}
	const [command, ...args] = step.command
	const result = spawnSync(command!, args, { stdio: 'inherit' })
	if (result.error) console.error(`  - ${result.error.message}`)
	return result.status === 0
}

const failed = runSteps(releaseSteps(process.execPath), runStep)
if (failed) {
	console.error(`release:check FAILED at ${failed}`)
	process.exitCode = 1
} else console.log('release:check OK')
