import { loadContentInventory } from './content-inventory.ts'
import {
	type ContentDecisions,
	type DecisionInventory,
	type DecisionReport,
	reconcileDecisions,
} from './decisions.ts'
import { loadNormalizedCorpus } from './legacy-corpus.ts'
import { DATA_FILE, dataFile, type MigrationPaths } from './paths.ts'
import { anchorsTranslations, restoreAnchorErrors } from './restore-anchors.ts'
import { loadSiteLanguages } from './site.ts'
import type { SourceConfig } from './source-config.ts'
import { notNeededErrors, parseTranslations } from './translations.ts'
import { EMPTY_TRANSLATIONS, readOptionalYaml } from './yaml-data.ts'

// the reconciliation of the decision contract with the legacy inventory that `decisions:check` runs
// and `import` repeats before it builds anything, so both stop on the same errors with the same text

export type ReconciledDecisions = { inventory: DecisionInventory; report: DecisionReport }

// the inventory takes the About page from the contract, which names it in `aboutMedia`; the About
// anchor of the migration source config, when set, must name the same page. A contract without
// `aboutMedia` treats that page as any document
export async function reconcileSiteDecisions(
	root: string,
	paths: MigrationPaths,
	contract: ContentDecisions,
	source: SourceConfig,
): Promise<ReconciledDecisions> {
	const site = loadSiteLanguages(root)
	const aboutLegacyId = contract.aboutMedia?.legacyId
	const inventory = await loadContentInventory(root, paths, {
		postFormats: source.postFormats,
		...(aboutLegacyId === undefined ? {} : { aboutLegacyId }),
	})
	const report = reconcileDecisions(contract, inventory, source.anchors)
	const errors = [...report.errors]
	const about = source.anchors.about
	if (about !== undefined && aboutLegacyId !== undefined && aboutLegacyId !== about)
		errors.push(
			`the decision contract names the About page ${aboutLegacyId} in aboutMedia, the anchor of ${DATA_FILE.source} is ${about}`,
		)
	const [corpus, translations] = await Promise.all([
		loadNormalizedCorpus(paths.normalized, site),
		anchorsTranslations(contract, site)
			? readOptionalYaml(dataFile(paths, 'translations'), EMPTY_TRANSLATIONS)
			: EMPTY_TRANSLATIONS,
	])
	errors.push(
		...restoreAnchorErrors(
			contract,
			corpus,
			parseTranslations(translations, site),
			site,
			inventory.skippedArticles,
		),
		...notNeededErrors(contract, corpus, site),
	)
	return { inventory, report: { ...report, errors } }
}

const bulleted = (items: readonly string[]): string => items.map((item) => `  - ${item}`).join('\n')

// the reason the contract stops the migration: its structural errors, else its open blocking items
export function decisionsFailure(report: DecisionReport): string | undefined {
	if (report.errors.length > 0) return `reconciliation errors:\n${bulleted(report.errors)}`
	if (report.blocking.length > 0)
		return `${report.blocking.length} unresolved blocking review item(s):\n${bulleted(report.blocking)}`
	return undefined
}
