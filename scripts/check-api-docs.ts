import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import {
	collectReference,
	type DocsPaths,
	docsPaths,
	GENERATE,
	generateReference,
	linkProblems,
	missingDescriptions,
	missingPages,
	namesPerSurface,
	packageDirArgument,
	readmeHeadingProblems,
	staleFiles,
} from './lib/api-docs.ts'
import { extractSnapshot, type Snapshot, SURFACES } from './lib/api-surface.ts'
import { isMain } from './lib/cli.ts'

// always-on gate of the core's documentation: every name of the API snapshot, and every command and
// option of the migrate-wp bin, that needs a description
// has one in its declaration, the generated reference in packages/core/docs/reference/ is what
// `pnpm docs:reference` writes, every surface has a page, the README keeps to its storefront sections,
// and every relative link of the docs and the README reaches its file and anchor inside the package.
// `--dir <package>` checks another package directory, for the tests

// a directory reads as empty text, so a link to one resolves
const read = (file: string): string | undefined => {
	if (!existsSync(file)) return undefined
	return statSync(file).isDirectory() ? '' : readFileSync(file, 'utf8')
}

const markdownFiles = (dir: string): string[] =>
	existsSync(dir)
		? readdirSync(dir, { recursive: true, encoding: 'utf8' })
				.filter((file) => file.endsWith('.md'))
				.map((file) => `${dir}/${file.split(path.sep).join('/')}`)
				.sort()
		: []

// every problem of the docs of the package at `paths` for the snapshot, and the names per surface
export async function docsProblems(
	snapshot: Snapshot,
	paths: DocsPaths,
): Promise<{ problems: string[]; counts: ReturnType<typeof namesPerSurface> }> {
	const problems: string[] = []

	const reference = collectReference(snapshot)
	problems.push(...reference.problems)
	for (const surface of missingPages(reference.pages))
		problems.push(`${surface}: the reference generator writes no page for the surface`)
	for (const { surface, page, name } of missingDescriptions(reference.pages))
		problems.push(`${surface}: ${name} has no description (${paths.reference}/${page})`)

	const generated = await generateReference(reference, paths.reference)
	for (const file of staleFiles(generated, read, markdownFiles(paths.reference)))
		problems.push(
			generated.has(file)
				? `${file} is not what the generator writes; run ${GENERATE}`
				: `${file} is not a page of the reference; run ${GENERATE}`,
		)

	const readme = read(paths.readme)
	if (readme === undefined) problems.push(`${paths.readme}: missing`)
	else problems.push(...readmeHeadingProblems(readme, paths.readme))
	for (const file of [
		...(readme === undefined ? [] : [paths.readme]),
		...markdownFiles(paths.docs),
	])
		problems.push(
			...linkProblems(file, generated.get(file) ?? read(file) ?? '', read, paths.root),
		)
	return { problems, counts: namesPerSurface(reference.pages) }
}

async function main(): Promise<void> {
	const { problems, counts } = await docsProblems(
		await extractSnapshot(),
		docsPaths(packageDirArgument(process.argv.slice(2))),
	)
	if (problems.length > 0) {
		console.error('check:api-docs FAILED:')
		for (const problem of problems) console.error(`  - ${problem}`)
		process.exitCode = 1
		return
	}
	console.log(
		`check:api-docs OK (${SURFACES.map((surface) => `${surface} ${counts[surface] ?? 0}`).join(', ')})`,
	)
}

if (isMain(import.meta.url)) await main()
