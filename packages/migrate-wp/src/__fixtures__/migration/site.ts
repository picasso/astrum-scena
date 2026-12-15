import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { parse } from 'yaml'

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
import { parseTaxonomyAliases } from '../../taxonomy-aliases.ts'
import { DEFAULT_MIGRATION, makeTempDir, writeSite, WXR_PATH, zipDump } from '../wordpress/dump.ts'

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

// normalizes the dump into the site, then writes the data the importer reads next to it
export async function writeMigrationSite(
	workspace: string,
	root: string,
	migration: Migration = DEFAULT_MIGRATION,
): Promise<void> {
	await writeSite(root, migration)
	for (const directory of ['src/content/config', 'src/content/legal'])
		await cp(path.join(DEMO_ROOT, directory), path.join(root, directory), { recursive: true })
	const zip = await zipDump(workspace)
	const err: string[] = []
	const code = await runCli(['normalize', '--root', root, '--sql-zip', zip, '--wxr', WXR_PATH], {
		cwd: workspace,
		out: () => {},
		err: (line) => err.push(line),
	})
	if (code !== 0) throw new Error(`normalize failed: ${err.join('\n')}`)
	const dataDir = path.join(root, migration.dataDir)
	for (const key of DATA_FIXTURES)
		await cp(path.join(MIGRATION_FIXTURES, DATA_FILE[key]), path.join(dataDir, DATA_FILE[key]))
	await mkdir(path.join(root, 'data/images'), { recursive: true })
	await cp(
		path.join(MIGRATION_FIXTURES, 'masters.jsonl'),
		path.join(root, 'data/images/masters.jsonl'),
	)
	await writeRelease(root)
}

// a fixture of this directory, parsed
export async function readDataFixture(key: (typeof DATA_FIXTURES)[number]): Promise<unknown> {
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
}

// the parsed inputs of a fresh synthetic site, for the tests of the pure modules; the caller removes
// `workspace`
export async function loadSyntheticInputs(): Promise<SyntheticInputs> {
	const workspace = await makeTempDir()
	const root = path.join(workspace, 'site')
	await writeMigrationSite(workspace, root)
	const paths = migrationPaths(root)
	const [corpus, { site, taxonomy: siteTaxonomy }] = await Promise.all([
		loadNormalizedCorpus(paths.normalized),
		loadImportSite(root),
	])
	const decisions = parseContentDecisions(await readDataFixture('decisions'))
	const inputs: FullMappingInputs = {
		corpus,
		decisions,
		albumEditorial: parseAlbumEditorial(await readDataFixture('albumEditorial')),
		photoEditorial: parsePhotoEditorial(await readDataFixture('photoEditorial')),
		taxonomy: parseTaxonomyAliases(await readDataFixture('taxonomyAliases')),
	}
	return { workspace, root, paths, corpus, decisions, inputs, site, siteTaxonomy }
}
