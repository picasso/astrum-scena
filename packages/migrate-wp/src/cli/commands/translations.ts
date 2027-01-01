import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

import {
	loadTranslationReviewInputs,
	refreshTranslationDigest,
	renderTranslationReview,
	type TranslationReviewInputs,
} from '../../content-translations-io.ts'
import {
	DATA_FILE,
	type MigrationPaths,
	migrationPaths,
	reportFile,
	sitePath,
} from '../../paths.ts'
import { loadSiteLanguages } from '../../site.ts'
import {
	reconcileTranslations,
	translationFailures,
	type TranslationReport,
} from '../../translations.ts'
import { BIN } from '../registry.ts'
import type { CliContext } from '../run.ts'

// `translations:review` renders the owner review of the import-only translation overlay into
// `<migration.reportsDir>`, a stale source digest marked in it and warned about;
// `translations:check` fails when the contract does not parse, does not cover the decision
// translate-set exactly, carries a stale source digest, is approved without owner provenance, or its
// review no longer matches it; `translations:refresh-digest` is the manual digest sync of ADR-0011,
// after which the owner approves the translation again.
// None touches `src/content`

type Loaded = {
	root: string
	paths: MigrationPaths
	inputs: TranslationReviewInputs
	report: TranslationReport
}

const bulleted = (items: string[]): string => items.map((item) => `  - ${item}`).join('\n')

async function load(context: CliContext): Promise<Loaded> {
	const { root } = context
	const paths = migrationPaths(root)
	let inputs: TranslationReviewInputs
	try {
		inputs = await loadTranslationReviewInputs(paths, loadSiteLanguages(root))
	} catch (error) {
		throw new Error(
			`the translation contract (${DATA_FILE.translations}) or its inputs do not parse: ${(error as Error).message}`,
		)
	}
	const report = reconcileTranslations(
		inputs.translations,
		inputs.decisions,
		inputs.corpus,
		inputs.site,
	)
	return { root, paths, inputs, report }
}

export async function translationsReview(context: CliContext): Promise<number> {
	const { root, paths, inputs, report } = await load(context)
	if (report.errors.length > 0)
		throw new Error(
			`the translation contract has reconciliation errors, so its review would mislead:\n${bulleted(report.errors)}`,
		)
	const output = reportFile(paths, 'translationReview')
	const markdown = await renderTranslationReview(paths, inputs)
	await mkdir(path.dirname(output), { recursive: true })
	await writeFile(`${output}.tmp`, markdown, 'utf8')
	await rename(`${output}.tmp`, output)
	context.out(
		`translations:review OK: ${sitePath(root, output)}, approved ${report.counts.approved}/${report.counts.translated}`,
	)
	if (report.stale.length > 0)
		context.err(
			`translations:review WARN: the source of these translations changed, and the review marks them stale. The owner reads each again and corrects or confirms it; only then run ${BIN} translations:refresh-digest --key <key>, which returns an approved translation to draft for the owner to approve again:\n${bulleted(report.stale)}`,
		)
	return 0
}

export async function translationsCheck(context: CliContext): Promise<number> {
	const { root, paths, inputs, report } = await load(context)
	const failures = translationFailures(report)
	if (failures.length > 0) {
		context.err(`translations:check FAIL: reconciliation errors:\n${bulleted(failures)}`)
		return 1
	}
	const reviewPath = reportFile(paths, 'translationReview')
	const regenerate = `regenerate it with ${BIN} translations:review`
	let committed: string
	try {
		committed = await readFile(reviewPath, 'utf8')
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
		context.err(
			`translations:check FAIL: the review ${sitePath(root, reviewPath)} is missing; ${regenerate}`,
		)
		return 1
	}
	if (committed !== (await renderTranslationReview(paths, inputs))) {
		context.err(
			`translations:check FAIL: the review ${sitePath(root, reviewPath)} differs from the contract; ${regenerate}`,
		)
		return 1
	}
	const { counts } = report
	context.out('translations:check OK')
	context.out(
		`  reconciliation: translated ${counts.translated} + excluded ${counts.excluded} + not-needed ${counts.notNeeded} = ${counts.total}`,
	)
	context.out(`  approved: ${counts.approved}/${counts.translated}`)
	return 0
}

export async function translationsRefreshDigest(context: CliContext): Promise<number> {
	const key = context.options['--key']
	if (typeof key !== 'string') throw new Error('translations:refresh-digest needs --key <key>')
	const { root } = context
	const { wasApproved, previous, next } = await refreshTranslationDigest(
		migrationPaths(root),
		key,
		loadSiteLanguages(root),
	)
	if (previous === next) {
		context.out(`translations:refresh-digest OK (${key}: already current)`)
		return 0
	}
	context.out(`translations:refresh-digest OK (${key})`)
	context.out(`  ${previous} -> ${next}`)
	if (wasApproved)
		context.out(
			'  the translation is a draft again: the import leaves its text out until the owner reads it against the changed source and approves it',
		)
	context.out(
		`  next: ${wasApproved ? 'the approval of the owner, ' : ''}${BIN} translations:review, then ${BIN} translations:check before ${BIN} import`,
	)
	return 0
}
