import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

import { git } from './lib/cli.ts'
import {
	RELEASE_BASE,
	type ReleasedPackage,
	type ReleaseStep,
	releaseSteps,
	releaseVersionErrors,
	runSteps,
} from './lib/release-check.ts'

// repeats before the release PR the gates CI would show only after a push: the API and release gate
// and the commit messages against origin/main, the versions of the published packages against the
// repository version and against each other, UPGRADING.md and the identity gate with the owner's list required. Stops at the
// first failure.

// the published packages; one missing or marked `private` is not released
const PACKAGES = [
	{ label: 'core', manifest: 'packages/core/package.json' },
	{ label: 'migrate-wp', manifest: 'packages/migrate-wp/package.json' },
] as const

type Manifest = { name?: string; version: string; private?: boolean }

const manifestOf = (text: string) => JSON.parse(text) as Manifest

function packageVersionsStep(): boolean {
	const mergeBase = git('merge-base', RELEASE_BASE, 'HEAD').trim()
	const repoVersion = manifestOf(readFileSync('package.json', 'utf8')).version
	const released: ReleasedPackage[] = []
	for (const { label, manifest } of PACKAGES) {
		if (!existsSync(manifest)) continue
		const head = manifestOf(readFileSync(manifest, 'utf8'))
		if (head.private === true) continue
		let from: string | undefined
		try {
			from = manifestOf(git('show', `${mergeBase}:${manifest}`)).version
		} catch {
			from = undefined
		}
		released.push({ label, name: head.name ?? label, from, to: head.version })
	}
	const errors = releaseVersionErrors(repoVersion, released)
	for (const error of errors) console.error(`  - ${error}`)
	if (errors.length === 0) {
		const versions = released.map(({ label, to }) => `${label} ${to}`).join(', ')
		console.log(`package versions OK (${versions}, repository ${repoVersion})`)
	}
	return errors.length === 0
}

function runStep(step: ReleaseStep): boolean {
	console.log(`release:check → ${step.name}`)
	if (!step.command) {
		try {
			return packageVersionsStep()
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
