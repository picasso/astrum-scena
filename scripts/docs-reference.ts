import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import {
	collectReference,
	docsPaths,
	GENERATED_NOTICE,
	generateReference,
	packageDirArgument,
} from './lib/api-docs.ts'
import { extractSnapshot } from './lib/api-surface.ts'

// writes the API reference of the core, packages/core/docs/reference/*.md, from the descriptions its
// declarations carry; `pnpm check:api-docs` fails until the committed pages match. `--dir <package>`
// writes another package directory's reference, for the tests

async function main(): Promise<void> {
	const { reference } = docsPaths(packageDirArgument(process.argv.slice(2)))
	const files = await generateReference(collectReference(await extractSnapshot()), reference)
	mkdirSync(reference, { recursive: true })
	// only a page an earlier run wrote is removed; any other file is left to its author
	for (const entry of readdirSync(reference)) {
		const file = `${reference}/${entry}`
		if (
			!files.has(file) &&
			entry.endsWith('.md') &&
			existsSync(file) &&
			readFileSync(file, 'utf8').startsWith(GENERATED_NOTICE)
		)
			rmSync(file)
	}
	for (const [file, text] of files) writeFileSync(file, text, 'utf8')
	console.log(
		`docs:reference OK (${files.size} pages in ${path.relative(process.cwd(), reference) || '.'})`,
	)
}

await main()
