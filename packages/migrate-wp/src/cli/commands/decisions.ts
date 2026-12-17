import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { loadDecisionsContract, renderDecisionsReview } from '../../content-decisions-io.ts'
import type {
	ContentDecisions,
	DecisionAnchors,
	DecisionInventory,
	DecisionReport,
} from '../../decisions.ts'
import { decisionsFailure, reconcileSiteDecisions } from '../../decisions-gate.ts'
import {
	DATA_FILE,
	type MigrationPaths,
	migrationPaths,
	reportFile,
	sitePath,
} from '../../paths.ts'
import { loadSiteLanguages } from '../../site.ts'
import { loadSourceConfig } from '../../source-config.ts'
import { assertSourceConfigUnchanged } from '../../source-config-digest.ts'
import { BIN } from '../registry.ts'
import type { CliContext } from '../run.ts'

// `decisions:review` renders the owner review of the decision contract into `<migration.reportsDir>`;
// `decisions:check` validates the contract against the legacy inventory and fails on a source config
// changed since `normalize`, a structural error, an open blocking item or a review that no longer
// matches the contract. Neither touches `src/content`

type Loaded = {
	root: string
	paths: MigrationPaths
	contract: ContentDecisions
	inventory: DecisionInventory
	anchors: DecisionAnchors
	report: DecisionReport
}

async function load({ root }: CliContext): Promise<Loaded> {
	const paths = migrationPaths(root)
	const source = await loadSourceConfig(root, paths)
	await assertSourceConfigUnchanged(root, paths, source)
	let contract: ContentDecisions
	try {
		contract = await loadDecisionsContract(paths, loadSiteLanguages(root).locales)
	} catch (error) {
		throw new Error(
			`the decision contract (${DATA_FILE.decisions}) does not parse: ${(error as Error).message}`,
		)
	}
	const { inventory, report } = await reconcileSiteDecisions(root, paths, contract, source)
	return { root, paths, contract, inventory, anchors: source.anchors, report }
}

export async function decisionsReview(context: CliContext): Promise<number> {
	const { root, paths, contract, inventory, anchors, report } = await load(context)
	if (report.errors.length > 0)
		throw new Error(
			`the decision contract has structural errors, so its review would mislead:\n${report.errors.map((error) => `  - ${error}`).join('\n')}`,
		)
	const output = reportFile(paths, 'contentReview')
	const markdown = await renderDecisionsReview(paths, contract, inventory, anchors)
	await mkdir(path.dirname(output), { recursive: true })
	await writeFile(`${output}.tmp`, markdown, 'utf8')
	await rename(`${output}.tmp`, output)
	context.out(
		`decisions:review OK: ${sitePath(root, output)}, blocking ${report.blocking.length}`,
	)
	return 0
}

export async function decisionsCheck(context: CliContext): Promise<number> {
	const { root, paths, contract, inventory, anchors, report } = await load(context)
	const failure = decisionsFailure(report)
	if (failure) {
		context.err(`decisions:check FAIL: ${failure}`)
		return 1
	}
	const reviewPath = reportFile(paths, 'contentReview')
	const regenerate = `regenerate it with ${BIN} decisions:review`
	let committed: string
	try {
		committed = await readFile(reviewPath, 'utf8')
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
		context.err(
			`decisions:check FAIL: the review ${sitePath(root, reviewPath)} is missing; ${regenerate}`,
		)
		return 1
	}
	if (committed !== (await renderDecisionsReview(paths, contract, inventory, anchors))) {
		context.err(
			`decisions:check FAIL: the review ${sitePath(root, reviewPath)} differs from the contract; ${regenerate}`,
		)
		return 1
	}
	const { counts } = report
	context.out('decisions:check OK')
	context.out(
		`  coverage: ${counts.albums}/${counts.attachments}/${counts.articles}/${counts.pages} (albums/attachments/articles/pages)`,
	)
	context.out(`  masters:  ${counts.masterMatched} matched + ${counts.extraMasters} extra`)
	context.out(
		`  imported: ${counts.imported}, published: ${counts.published}, excluded: ${counts.excluded}`,
	)
	return 0
}
