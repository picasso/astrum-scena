import { readFile } from 'node:fs/promises'

import { loadSiteSection } from '@picasso-ai/astrum-scena/migration'
import { parse as parseYaml } from 'yaml'

import type { LanguageAdapter, SiteLanguages } from './language.ts'
import { monolingualAdapter } from './monolingual.ts'
import { dataFile, type MigrationPaths, sitePath } from './paths.ts'
import { qtranslateAdapter } from './qtranslate.ts'
import { type SourceConfig, sourceConfigSchema } from './source-config-schema.ts'

export type { SourceAnchors, SourceConfig } from './source-config-schema.ts'
export { sourceConfigSchema } from './source-config-schema.ts'

type SiteContent = ReturnType<typeof loadSiteSection<'content'>>

const issuePath = (path: readonly PropertyKey[]): string =>
	path.length > 0 ? path.map(String).join('.') : '(root)'

// every problem with its key path; an unknown key is named by its own path
export function sourceConfigIssues(value: unknown): string[] {
	const result = sourceConfigSchema.safeParse(value)
	if (result.success) return []
	return result.error.issues.flatMap((issue) =>
		issue.code === 'unrecognized_keys'
			? issue.keys.map((key) => `${issuePath([...issue.path, key])}: unknown key`)
			: [`${issuePath(issue.path)}: ${issue.message}`],
	)
}

// what the config claims of the site must hold for it: the adapter fits its locales, and the
// categories and dimensions it names are the site's
export function siteIssues(config: SourceConfig, content: SiteContent): string[] {
	const issues: string[] = []
	const { adapter } = config.language
	if (adapter === 'monolingual' && content.locales.length !== 1)
		issues.push(
			`language.adapter: monolingual needs a site of one locale, the site has [${content.locales.join(', ')}]`,
		)
	if (adapter === 'qtranslate' && content.locales.length < 2)
		issues.push(
			`language.adapter: qtranslate needs a site of two or more locales, the site has [${content.locales.join(', ')}]; use monolingual`,
		)
	const categories = new Set(content.taxonomy.categories)
	config.roots.albums.forEach((root, index) => {
		if (root.category !== undefined && !categories.has(root.category))
			issues.push(
				`roots.albums.${index}.category: "${root.category}" is no category of the site [${[...categories].join(', ')}]`,
			)
	})
	const dimensions = Object.keys(content.taxonomy.dimensions)
	for (const dimension of Object.keys(config.taxonomies.dimensions)) {
		if (!dimensions.includes(dimension))
			issues.push(
				`taxonomies.dimensions.${dimension}: no dimension of the site [${dimensions.join(', ')}]`,
			)
	}
	return issues
}

export function parseSourceConfig(
	value: unknown,
	content: SiteContent,
	file: string,
): SourceConfig {
	const fail = (issues: string[]): never => {
		throw new Error(`${file}:${issues.map((issue) => `\n  - ${issue}`).join('')}`)
	}
	const issues = sourceConfigIssues(value)
	if (issues.length > 0) fail(issues)
	const config = sourceConfigSchema.parse(value)
	const mismatches = siteIssues(config, content)
	if (mismatches.length > 0) fail(mismatches)
	return config
}

// the config of the site, checked against its site config before any source is read
export async function loadSourceConfig(root: string, paths: MigrationPaths): Promise<SourceConfig> {
	const file = dataFile(paths, 'source')
	const name = sitePath(root, file)
	let raw: string
	try {
		raw = await readFile(file, 'utf8')
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
		throw new Error(
			`${name}: missing; create the migration source config with \`version: 1\` and \`language.adapter\` (qtranslate or monolingual), and the roots, taxonomies and media folders of the WordPress source`,
		)
	}
	let value: unknown
	try {
		value = parseYaml(raw)
	} catch (error) {
		throw new Error(`${name}: not valid YAML: ${(error as Error).message}`)
	}
	return parseSourceConfig(value, loadSiteSection(root, 'content'), name)
}

export function languageAdapter(config: SourceConfig, site: SiteLanguages): LanguageAdapter {
	return config.language.adapter === 'monolingual'
		? monolingualAdapter(site)
		: qtranslateAdapter(site)
}

// the private media folder rule, or none without media folders or a pattern
export function privateFolderMatcher(
	config: Pick<SourceConfig, 'mediaFolders'>,
): ((term: { name: string; taxonomy: string }) => boolean) | undefined {
	const folders = config.mediaFolders
	if (!folders?.privatePattern) return undefined
	const pattern = new RegExp(folders.privatePattern, 'i')
	return (term) => term.taxonomy === folders.taxonomy && pattern.test(term.name)
}
