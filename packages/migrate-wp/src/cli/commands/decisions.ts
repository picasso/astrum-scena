import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { loadDecisionsContract, renderDecisionsReview } from '../../content-decisions-io.ts'
import { loadContentInventory } from '../../content-inventory.ts'
import {
	type ContentDecisions,
	type DecisionInventory,
	reconcileDecisions,
} from '../../decisions.ts'
import {
	DATA_FILE,
	type MigrationPaths,
	migrationPaths,
	reportFile,
	sitePath,
} from '../../paths.ts'
import { BIN } from '../registry.ts'
import type { CliContext } from '../run.ts'

// `decisions:review` renders the owner review of the decision contract into `<migration.reportsDir>`;
// `decisions:check` validates the contract against the legacy inventory and fails on a structural
// error, an open blocking item or a review that no longer matches the contract. Neither touches
// `src/content`

type Loaded = {
	root: string
	paths: MigrationPaths
	contract: ContentDecisions
	inventory: DecisionInventory
}

const siteRoot = ({ cwd, options }: CliContext): string =>
	path.resolve(cwd, typeof options['--root'] === 'string' ? options['--root'] : '.')

// the inventory takes the About page from the contract, which names it in `aboutMedia`
async function load(context: CliContext): Promise<Loaded> {
	const root = siteRoot(context)
	const paths = migrationPaths(root)
	let contract: ContentDecisions
	try {
		contract = await loadDecisionsContract(paths)
	} catch (error) {
		throw new Error(
			`the decision contract (${DATA_FILE.decisions}) does not parse: ${(error as Error).message}`,
		)
	}
	const inventory = await loadContentInventory(root, paths, {
		aboutLegacyId: contract.aboutMedia.legacyId,
	})
	return { root, paths, contract, inventory }
}

const bulleted = (items: string[]): string => items.map((item) => `  - ${item}`).join('\n')

export async function decisionsReview(context: CliContext): Promise<number> {
	const { root, paths, contract, inventory } = await load(context)
	const report = reconcileDecisions(contract, inventory)
	if (report.errors.length > 0)
		throw new Error(
			`the decision contract has structural errors, so its review would mislead:\n${bulleted(report.errors)}`,
		)
	const output = reportFile(paths, 'contentReview')
	const markdown = await renderDecisionsReview(paths, contract, inventory)
	await mkdir(path.dirname(output), { recursive: true })
	await writeFile(`${output}.tmp`, markdown, 'utf8')
	await rename(`${output}.tmp`, output)
	context.out(
		`decisions:review OK: ${sitePath(root, output)}, blocking ${report.blocking.length}`,
	)
	return 0
}

export async function decisionsCheck(context: CliContext): Promise<number> {
	const { root, paths, contract, inventory } = await load(context)
	const report = reconcileDecisions(contract, inventory)
	if (report.errors.length > 0) {
		context.err(`decisions:check FAIL: reconciliation errors:\n${bulleted(report.errors)}`)
		return 1
	}
	if (report.blocking.length > 0) {
		context.err(
			`decisions:check FAIL: ${report.blocking.length} unresolved blocking review item(s):\n${bulleted(report.blocking)}`,
		)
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
	if (committed !== (await renderDecisionsReview(paths, contract, inventory))) {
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
