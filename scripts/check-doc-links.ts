import { existsSync, readFileSync } from 'node:fs'

import { isMain, repositoryFiles } from './lib/cli.ts'
import { checkDocLinks, hasCheckedLinks, linkTargets } from './lib/doc-links.ts'

// gate: every relative link of the repository's Markdown reaches a tracked or new non-ignored file or
// a directory of them (rules in lib/doc-links.ts). `check:api-docs` holds the stricter contract of
// the package docs: their links stay inside the package and their anchors exist

function main(): void {
	// a file deleted in the working tree is still in the index, and a link to it is broken
	const files = repositoryFiles().filter((file) => existsSync(file))
	const targets = linkTargets(files)
	const documents = files.filter(hasCheckedLinks)
	const broken: string[] = []
	let checked = 0
	for (const file of documents) {
		const result = checkDocLinks(file, readFileSync(file, 'utf8'), targets)
		checked += result.checked
		broken.push(...result.broken)
	}
	// a scan that finds no link has lost its input, not proved it sound
	if (checked === 0) broken.push(`no relative link found in ${documents.length} files`)
	if (broken.length > 0) {
		console.error('check:doc-links FAILED:')
		for (const problem of broken) console.error(`  - ${problem}`)
		process.exitCode = 1
		return
	}
	console.log(`check:doc-links OK (${checked} relative links in ${documents.length} files)`)
}

if (isMain(import.meta.url)) main()
