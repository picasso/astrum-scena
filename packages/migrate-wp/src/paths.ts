import path from 'node:path'

import { loadSiteSection } from '@picasso-ai/astrum-scena/migration'

// where the migration of a site keeps its data and writes its reports: both directories come from the
// `migration` section of the site config, and the file names inside them are fixed

export const LEGACY_DIR = 'legacy'
export const NORMALIZED_DIR = 'normalized'

// the migration data the importer reads, in `<migration.dataDir>`
export const DATA_FILE = {
	albumEditorial: 'album-editorial.yaml',
	decisions: 'content-decisions.yaml',
	errata: 'errata.yaml',
	importReport: 'import-report.json',
	ownership: 'import-ownership.json',
	photoEditorial: 'photo-editorial.yaml',
	publicationInput: 'publication-input.yaml',
	source: 'source.yaml',
	taxonomyAliases: 'taxonomy-aliases.yaml',
	translations: 'import-translations.yaml',
} as const

// the reports and review packets, in `<migration.reportsDir>`
export const REPORT_FILE = {
	contentReview: 'content-review.md',
	importReport: 'import-report.md',
	translationReview: 'translation-review.md',
} as const

export type MigrationPaths = {
	data: string
	legacy: string
	normalized: string
	reports: string
}

// the migration is an explicit phase of a site, so a site without the section gets no default paths
export function migrationPaths(root: string): MigrationPaths {
	const migration = loadSiteSection(root, 'migration')
	if (!migration)
		throw new Error(
			'the site config has no migration section: add `migration:` to site.yaml and run astrum-scena config resolve',
		)
	const data = path.join(root, migration.dataDir)
	return {
		data,
		legacy: path.join(data, LEGACY_DIR),
		normalized: path.join(data, LEGACY_DIR, NORMALIZED_DIR),
		reports: path.join(root, migration.reportsDir),
	}
}

export const dataFile = (paths: MigrationPaths, name: keyof typeof DATA_FILE): string =>
	path.join(paths.data, DATA_FILE[name])

export const reportFile = (paths: MigrationPaths, name: keyof typeof REPORT_FILE): string =>
	path.join(paths.reports, REPORT_FILE[name])

// a path relative to the site root, with forward slashes, as messages and the ownership sidecar name it
export const sitePath = (root: string, file: string): string =>
	path.relative(root, file).split(path.sep).join('/')
