import { randomUUID } from 'node:crypto'
import { link, readFile, rm, writeFile } from 'node:fs/promises'

import type { Locale } from '@picasso-ai/astrum-scena/migration'
import { format, resolveConfig } from 'prettier'
import { parse as parseYaml, stringify } from 'yaml'

import {
	type ContentDecisions,
	type ContentDecisionsInput,
	type DecisionAnchors,
	type DecisionInventory,
	parseContentDecisions,
} from './decisions.ts'
import { serializeDecisionsReview } from './decisions-review.ts'
import { dataFile, type MigrationPaths, reportFile } from './paths.ts'

// IO shared by the review writer and the checker. The review is rendered through the site's prettier
// config, so the generated file passes its format check and drift compares byte for byte

export async function loadDecisionsContract(
	paths: MigrationPaths,
	locales: readonly Locale[],
): Promise<ContentDecisions> {
	const raw = await readFile(dataFile(paths, 'decisions'), 'utf8')
	return parseContentDecisions(parseYaml(raw), locales)
}

const DRAFT_HEADER = `# The decision contract of the migration, drafted from the legacy corpus. Go through every reviewItems
# entry: correct the decision it questions, then remove the entry
`

// writes a drafted contract whole or not at all; an existing file holds decisions of the owner, so it
// is never replaced: a hard link, unlike a rename, fails with EEXIST
export async function writeDecisionsDraft(
	paths: MigrationPaths,
	draft: ContentDecisionsInput,
): Promise<void> {
	const file = dataFile(paths, 'decisions')
	const yaml = `${DRAFT_HEADER}${stringify(draft, { aliasDuplicateObjects: false, lineWidth: 0 })}`
	const prettierConfig = await resolveConfig(file)
	const output = await format(yaml, { ...prettierConfig, filepath: file })
	const staged = `${file}.${randomUUID()}.tmp`
	try {
		await writeFile(staged, output, 'utf8')
		await link(staged, file)
	} finally {
		await rm(staged, { force: true })
	}
}

export async function renderDecisionsReview(
	paths: MigrationPaths,
	contract: ContentDecisions,
	inventory: DecisionInventory,
	anchors: DecisionAnchors = {},
): Promise<string> {
	const markdown = serializeDecisionsReview(contract, inventory, anchors)
	const reviewPath = reportFile(paths, 'contentReview')
	const prettierConfig = await resolveConfig(reviewPath)
	return format(markdown, { ...prettierConfig, filepath: reviewPath })
}
