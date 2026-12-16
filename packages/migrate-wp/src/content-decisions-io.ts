import { readFile } from 'node:fs/promises'

import type { Locale } from '@picasso-ai/astrum-scena/migration'
import { format, resolveConfig } from 'prettier'
import { parse as parseYaml } from 'yaml'

import {
	type ContentDecisions,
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
