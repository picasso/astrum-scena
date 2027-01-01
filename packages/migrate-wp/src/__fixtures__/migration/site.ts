import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { parse, stringify } from 'yaml'

import { runCli } from '../../cli/run.ts'
import { type ContentDecisions, parseContentDecisions } from '../../decisions.ts'
import {
	type FullMappingInputs,
	parseAlbumEditorial,
	parsePhotoEditorial,
} from '../../full-mapping.ts'
import { loadNormalizedCorpus, type NormalizedCorpus } from '../../legacy-corpus.ts'
import { DATA_FILE, type MigrationPaths, migrationPaths } from '../../paths.ts'
import { type ImportSite, loadImportSite, type SiteTaxonomy } from '../../site.ts'
import { loadSourceConfig, type SourceConfig } from '../../source-config.ts'
import { parseTaxonomyAliases } from '../../taxonomy-aliases.ts'
import {
	DEFAULT_MIGRATION,
	makeTempDir,
	monolingualDump,
	singleLocale,
	type SiteLanguagesVariant,
	sourceText,
	trialDump,
	writeSite,
	WXR_PATH,
	zipDump,
} from '../wordpress/dump.ts'

// a whole synthetic site for the importer: the demo's lock, taxonomy config and legal pages, the
// corpus `normalize` writes from the synthetic dump, the synthetic migration data of this directory,
// a master registry and an active image release for the photos the data publishes. Every name, slug
// and ID is made up

export const MIGRATION_FIXTURES = import.meta.dirname

const DEMO_ROOT = path.resolve(MIGRATION_FIXTURES, '../../../../../demo')

// the photos the synthetic contract publishes, so the release must carry them
export const ACTIVE_PHOTO_IDS = ['salt-crust', 'salt-dawn'] as const

const DATA_FIXTURES = [
	'albumEditorial',
	'decisions',
	'errata',
	'photoEditorial',
	'publicationInput',
	'taxonomyAliases',
	'translations',
] as const satisfies readonly (keyof typeof DATA_FILE)[]

export type Migration = { dataDir: string; reportsDir: string }

type DemoDerivative = { objectKey: string; sha256: string; width: number; format: string }
type DemoPhoto = { derivatives: DemoDerivative[] }
type DemoRelease = { manifest: { photos: Record<string, DemoPhoto> } }

// the demo's release with each synthetic photo carrying a copy of one demo photo's derivatives,
// their object keys renamed to the photo
async function writeRelease(root: string): Promise<void> {
	const release = JSON.parse(
		await readFile(path.join(DEMO_ROOT, 'src/generated/images-release.json'), 'utf8'),
	) as DemoRelease
	const [template] = Object.values(release.manifest.photos)
	if (!template) throw new Error('the demo release has no photos')
	const photos: Record<string, DemoPhoto> = {}
	for (const id of ACTIVE_PHOTO_IDS) {
		photos[id] = {
			...template,
			derivatives: template.derivatives.map((derivative) => ({
				...derivative,
				objectKey: `${id}/${derivative.width}w-${derivative.sha256}.${derivative.format}`,
			})),
		}
	}
	release.manifest.photos = photos
	const file = path.join(root, 'src/generated/images-release.json')
	await mkdir(path.dirname(file), { recursive: true })
	await writeFile(file, `${JSON.stringify(release, null, '\t')}\n`, 'utf8')
}

type Fixture = (typeof DATA_FIXTURES)[number]

// the migration data of a site of one locale: no translation contract, articles that need none, and
// the editorial and the errata of that locale
function monolingualData(key: Fixture, value: unknown, locale: 'en' | 'ru'): unknown {
	if (key === 'translations') return { version: 1, translations: [] }
	if (key === 'errata') {
		const errata = value as { corrections: Record<string, unknown>[] }
		return {
			...errata,
			corrections: errata.corrections.map((entry) => ({ ...entry, locale })),
		}
	}
	if (key === 'decisions') {
		const decisions = value as { articles: Record<string, unknown>[] }
		return {
			...decisions,
			articles: decisions.articles.map((article) => ({
				...article,
				translationAction: article.action === 'exclude' ? 'exclude' : 'not-needed',
				provenance: article.provenance ?? {
					source: 'owner-review',
					note: 'a site of one language',
				},
			})),
		}
	}
	return singleLocale(value, locale)
}

// the taxonomy config and the legal pages of the demo, cut down to the site's locale
async function writeSiteContent(root: string, languages: SiteLanguagesVariant): Promise<void> {
	if (languages === 'bilingual') {
		for (const directory of ['src/content/config', 'src/content/legal'])
			await cp(path.join(DEMO_ROOT, directory), path.join(root, directory), {
				recursive: true,
			})
		return
	}
	const config = path.join(root, 'src/content/config')
	await mkdir(config, { recursive: true })
	for (const file of await readdir(path.join(DEMO_ROOT, 'src/content/config'))) {
		const value = parse(
			await readFile(path.join(DEMO_ROOT, 'src/content/config', file), 'utf8'),
		) as unknown
		await writeFile(path.join(config, file), stringify(singleLocale(value, languages)), 'utf8')
	}
	const legal = path.join(root, 'src/content/legal')
	await mkdir(legal, { recursive: true })
	for (const file of await readdir(path.join(DEMO_ROOT, 'src/content/legal'))) {
		if (file.endsWith(`.${languages}.md`))
			await cp(path.join(DEMO_ROOT, 'src/content/legal', file), path.join(legal, file))
	}
}

// another WordPress source of a bilingual site: the text of its dump and of its source config
export type SourceVariant = { sql: string; source: string }

async function normalizeZip(workspace: string, root: string, zip: string): Promise<void> {
	const err: string[] = []
	const code = await runCli(['normalize', '--root', root, '--sql-zip', zip, '--wxr', WXR_PATH], {
		cwd: workspace,
		env: {},
		out: () => {},
		err: (line) => err.push(line),
	})
	if (code !== 0) throw new Error(`normalize failed: ${err.join('\n')}`)
}

// a site of one locale at the start of its migration: the normalized corpus of the trial dump, whose
// album root names a default category, and none of the files the owner writes later
export async function writeTrialSite(workspace: string, root: string): Promise<void> {
	const source = (await sourceText('ru')).replace(
		'albums: [{ page: portfolio }]',
		'albums: [{ page: portfolio, category: journeys }]',
	)
	await writeSite(root, DEFAULT_MIGRATION, { languages: 'ru', source })
	await writeSiteContent(root, 'ru')
	await normalizeZip(workspace, root, await zipDump(workspace, await trialDump()))
	await writeRelease(root)
}

// normalizes the dump into the site, then writes the data the importer reads next to it; a site of
// one locale gets the dump and the data of that language
export async function writeMigrationSite(
	workspace: string,
	root: string,
	migration: Migration = DEFAULT_MIGRATION,
	languages: SiteLanguagesVariant = 'bilingual',
	variant?: SourceVariant,
): Promise<void> {
	await writeSite(root, migration, { languages, ...(variant ? { source: variant.source } : {}) })
	await writeSiteContent(root, languages)
	const zip =
		languages === 'bilingual'
			? await zipDump(workspace, variant?.sql)
			: await zipDump(workspace, await monolingualDump(languages))
	await normalizeZip(workspace, root, zip)
	const dataDir = path.join(root, migration.dataDir)
	for (const key of DATA_FIXTURES) {
		const target = path.join(dataDir, DATA_FILE[key])
		if (languages === 'bilingual')
			await cp(path.join(MIGRATION_FIXTURES, DATA_FILE[key]), target)
		else
			await writeFile(
				target,
				stringify(monolingualData(key, await readDataFixture(key), languages)),
				'utf8',
			)
	}
	await mkdir(path.join(root, 'data/images'), { recursive: true })
	await cp(
		path.join(MIGRATION_FIXTURES, 'masters.jsonl'),
		path.join(root, 'data/images/masters.jsonl'),
	)
	await writeRelease(root)
}

// a fixture of this directory, parsed
export async function readDataFixture(key: Fixture): Promise<unknown> {
	return parse(await readFile(path.join(MIGRATION_FIXTURES, DATA_FILE[key]), 'utf8'))
}

export type SyntheticInputs = {
	workspace: string
	root: string
	paths: MigrationPaths
	corpus: NormalizedCorpus
	decisions: ContentDecisions
	inputs: FullMappingInputs
	site: ImportSite
	siteTaxonomy: SiteTaxonomy
	source: SourceConfig
}

const readYaml = async (file: string): Promise<unknown> => parse(await readFile(file, 'utf8'))

// the parsed inputs of a fresh synthetic site, for the tests of the pure modules; the caller removes
// `workspace`
export async function loadSyntheticInputs(
	languages: SiteLanguagesVariant = 'bilingual',
	variant?: SourceVariant,
): Promise<SyntheticInputs> {
	const workspace = await makeTempDir()
	const root = path.join(workspace, 'site')
	await writeMigrationSite(workspace, root, DEFAULT_MIGRATION, languages, variant)
	const paths = migrationPaths(root)
	const { site, taxonomy: siteTaxonomy } = await loadImportSite(root)
	const [corpus, source] = await Promise.all([
		loadNormalizedCorpus(paths.normalized, site),
		loadSourceConfig(root, paths),
	])
	const data = (key: Fixture) => readYaml(path.join(paths.data, DATA_FILE[key]))
	const decisions = parseContentDecisions(await data('decisions'), site.locales)
	const inputs: FullMappingInputs = {
		corpus,
		decisions,
		albumEditorial: parseAlbumEditorial(await data('albumEditorial')),
		photoEditorial: parsePhotoEditorial(await data('photoEditorial')),
		taxonomy: parseTaxonomyAliases(await data('taxonomyAliases')),
	}
	return { workspace, root, paths, corpus, decisions, inputs, site, siteTaxonomy, source }
}
