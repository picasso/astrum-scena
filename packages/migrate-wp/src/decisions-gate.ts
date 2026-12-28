import { loadContentInventory } from './content-inventory.ts'
import {
	type ContentDecisions,
	type DecisionInventory,
	type DecisionReport,
	reconcileDecisions,
} from './decisions.ts'
import { DATA_FILE, type MigrationPaths } from './paths.ts'
import type { SourceConfig } from './source-config.ts'

// the reconciliation of the decision contract with the legacy inventory that `decisions:check` runs
// and `import` repeats before it builds anything, so both stop on the same errors with the same text

export type ReconciledDecisions = { inventory: DecisionInventory; report: DecisionReport }

// the inventory takes the About page from the contract, which names it in `aboutMedia`; the About
// anchor of the migration source config, when set, must name the same page
export async function reconcileSiteDecisions(
	root: string,
	paths: MigrationPaths,
	contract: ContentDecisions,
	source: SourceConfig,
): Promise<ReconciledDecisions> {
	const about = source.anchors.about
	if (about !== undefined && contract.aboutMedia.legacyId !== about)
		throw new Error(
			`the decision contract names the About page ${contract.aboutMedia.legacyId} in aboutMedia, the anchor of ${DATA_FILE.source} is ${about}`,
		)
	const inventory = await loadContentInventory(root, paths, {
		aboutLegacyId: contract.aboutMedia.legacyId,
	})
	return { inventory, report: reconcileDecisions(contract, inventory, source.anchors) }
}

const bulleted = (items: readonly string[]): string => items.map((item) => `  - ${item}`).join('\n')

// the reason the contract stops the migration: its structural errors, else its open blocking items
export function decisionsFailure(report: DecisionReport): string | undefined {
	if (report.errors.length > 0) return `reconciliation errors:\n${bulleted(report.errors)}`
	if (report.blocking.length > 0)
		return `${report.blocking.length} unresolved blocking review item(s):\n${bulleted(report.blocking)}`
	return undefined
}
