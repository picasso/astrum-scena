import { loadContentInventory } from './content-inventory.ts'
import {
	type ContentDecisions,
	type DecisionInventory,
	type DecisionReport,
	mainPhotos,
	reconcileDecisions,
} from './decisions.ts'
import { parseAlbumEditorial } from './full-mapping.ts'
import { loadNormalizedCorpus, type NormalizedCorpus } from './legacy-corpus.ts'
import { DATA_FILE, dataFile, type MigrationPaths } from './paths.ts'
import { anchorsTranslations, restoreAnchorErrors } from './restore-anchors.ts'
import { loadImportSite, loadSiteLanguages } from './site.ts'
import type { SourceConfig } from './source-config.ts'
import { notNeededErrors, parseTranslations } from './translations.ts'
import { EMPTY_ALBUM_EDITORIAL, EMPTY_TRANSLATIONS, readOptionalYaml } from './yaml-data.ts'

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
		media: source.media,
		duplicateOf: mainPhotos(contract),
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
			source,
		),
		...notNeededErrors(contract, corpus, site),
	)
	errors.push(...(await categoryErrors(root, paths, contract, corpus, source)))
	return { inventory, report: { ...report, errors } }
}

// every imported album without a category, or with one the site has not: that of the album editorial, or
// the default one of its album root
async function categoryErrors(
	root: string,
	paths: MigrationPaths,
	contract: ContentDecisions,
	corpus: NormalizedCorpus,
	source: SourceConfig,
): Promise<string[]> {
	const { categories } = (await loadImportSite(root)).site
	const editorial = parseAlbumEditorial(
		await readOptionalYaml(dataFile(paths, 'albumEditorial'), EMPTY_ALBUM_EDITORIAL),
	)
	const authored = new Map(editorial.albums.map((album) => [album.id, album.category]))
	const rootOf = new Map(corpus.albums.map((album) => [album.legacyId, album.root]))
	const defaults = new Map(source.roots.albums.map((album) => [album.page, album.category]))
	return contract.albums.flatMap(({ action, canonical, legacyId }) => {
		if (action !== 'import' || !canonical) return []
		const own = authored.get(canonical.id)
		const category = own ?? defaults.get(rootOf.get(legacyId) ?? '')
		if (category === undefined)
			return [
				`album "${canonical.id}" has no category: ${DATA_FILE.albumEditorial} gives it none, and its root in roots.albums of ${DATA_FILE.source} sets no default`,
			]
		if (categories.includes(category)) return []
		const from =
			own === undefined ? `roots.albums of ${DATA_FILE.source}` : DATA_FILE.albumEditorial
		return [
			`album "${canonical.id}": ${from} gives it the category "${category}", which the site does not have; it has ${categories.join(', ') || 'none'}`,
		]
	})
}

const bulleted = (items: readonly string[]): string => items.map((item) => `  - ${item}`).join('\n')

// the reason the contract stops the migration: its structural errors, else its open blocking items
export function decisionsFailure(report: DecisionReport): string | undefined {
	if (report.errors.length > 0) return `reconciliation errors:\n${bulleted(report.errors)}`
	if (report.blocking.length > 0)
		return `${report.blocking.length} unresolved blocking review item(s):\n${bulleted(report.blocking)}`
	return undefined
}

// prints what the site is built without on stderr; a command that fails prints its error alone
export const printNotices = (
	err: (line: string) => void,
	command: string,
	notices: readonly string[],
): void => {
	for (const notice of notices) err(`${command} WARN: ${notice}`)
}
