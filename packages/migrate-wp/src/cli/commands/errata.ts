import { readFile } from 'node:fs/promises'

import { loadSiteSection } from '@picasso-ai/astrum-scena/migration'
import { parse as parseYaml } from 'yaml'

import { errataIssues, parseErrata } from '../../errata.ts'
import { dataFile, migrationPaths, sitePath } from '../../paths.ts'
import type { CliContext } from '../run.ts'

// `errata:check` validates the errata log of ADR-0011 against its schema, lists every problem and
// writes nothing

export async function errataCheck({ root, out, err }: CliContext): Promise<number> {
	const file = dataFile(migrationPaths(root), 'errata')
	const name = sitePath(root, file)
	let raw: string
	try {
		raw = await readFile(file, 'utf8')
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
			out(`errata:check OK (no ${name}, so no correction yet)`)
			return 0
		}
		err(`errata:check FAIL: cannot read ${name}: ${(error as Error).message}`)
		return 1
	}
	let value: unknown
	try {
		value = parseYaml(raw)
	} catch (error) {
		err(`errata:check FAIL: ${name} is not valid YAML: ${(error as Error).message}`)
		return 1
	}
	const { referenceLocale } = loadSiteSection(root, 'content')
	const issues = errataIssues(value, referenceLocale)
	if (issues.length > 0) {
		err(
			`errata:check FAIL: ${name} has ${issues.length} problem(s):\n${issues.map((issue) => `  - ${issue}`).join('\n')}`,
		)
		return 1
	}
	out('errata:check OK')
	out(`  corrections: ${parseErrata(value, referenceLocale).corrections.length}`)
	return 0
}
