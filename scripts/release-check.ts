import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

import { readOptionalText } from './lib/cli.ts'
import { type ReleaseStep, releaseSteps, runSteps } from './lib/release-check.ts'
import { publishedVersions, REPO_MANIFEST, versionErrors } from './lib/upgrading.ts'

// repeats before the release PR the gates CI would show only after a push: the API and release gate
// and the commit messages against origin/main, the versions of the published packages against the
// repository version, UPGRADING.md and the identity gate with the owner's list required. Stops at the
// first failure.

function packageVersionsStep(): boolean {
	const repoVersion = (JSON.parse(readFileSync(REPO_MANIFEST, 'utf8')) as { version: string })
		.version
	const published = publishedVersions(readOptionalText)
	const errors = versionErrors(repoVersion, published)
	for (const error of errors) console.error(`  - ${error}`)
	if (errors.length === 0) {
		const versions = published.map(({ name, version }) => `${name} ${version}`).join(', ')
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
