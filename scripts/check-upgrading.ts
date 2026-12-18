import { readFileSync } from 'node:fs'

import { readOptionalText } from './lib/cli.ts'
import {
	checkUpgrading,
	publishedVersions,
	REPO_MANIFEST,
	UPGRADING_FILE,
	versionErrors,
} from './lib/upgrading.ts'

// fails when UPGRADING.md is not a list of complete transitions, one section per breaking release of
// the core's npm version, newest first, or when the repository, the core and migrate-wp differ in
// version

const CORE_PACKAGE = 'packages/core/package.json'

function main(): void {
	const markdown = readOptionalText(UPGRADING_FILE)
	if (markdown === undefined) {
		console.error(`check:upgrading FAILED: ${UPGRADING_FILE} cannot be read`)
		process.exitCode = 1
		return
	}
	const { version } = JSON.parse(readFileSync(CORE_PACKAGE, 'utf8')) as { version: string }
	const repo = JSON.parse(readFileSync(REPO_MANIFEST, 'utf8')) as { version: string }
	const errors = [
		...checkUpgrading(markdown, version),
		...versionErrors(repo.version, publishedVersions(readOptionalText)),
	]
	if (errors.length > 0) {
		console.error(`check:upgrading FAILED: ${UPGRADING_FILE}`)
		for (const error of errors) console.error(`  - ${error}`)
		process.exitCode = 1
		return
	}
	console.log(`check:upgrading OK (core ${version})`)
}

main()
