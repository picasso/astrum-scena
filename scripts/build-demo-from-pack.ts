import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parse as parseYaml, parseDocument, stringify as stringifyYaml } from 'yaml'

import {
	APPROVE_BUILDS_ARGS,
	BUILD_COMMIT_FILE,
	CI_WORKFLOW,
	SITE_PEERS,
} from '../packages/core/src/cli/commands/init.ts'
import { R2_ENV_VARS } from '../packages/core/src/cli/images/r2-env.ts'
import { AGENTS_FILE } from '../packages/core/src/cli/install/agents-md.ts'
import { AGENT_ROOTS, SKILL_ROOTS, stampVersion } from '../packages/core/src/cli/install/bundle.ts'
import { HOOK_FILE } from '../packages/core/src/cli/install/commit-msg-hook.ts'
import { BIN, GATES, IMAGE_COMMANDS } from '../packages/core/src/cli/registry.ts'
import { writeSiteFiles } from '../packages/core/src/config/__fixtures__/site-files.ts'
import { type Addresses, DEFAULT_ADDRESSES } from '../packages/core/src/config/addresses.ts'
import {
	loadSiteConfig,
	loadSiteSection,
	siteLockPath,
} from '../packages/core/src/config/loader.ts'
import { RESOLVE_HINT, SITE_CONFIG_PATH, SITE_LOCK_PATH } from '../packages/core/src/config/lock.ts'
import {
	defaultLocale,
	type SiteConfig,
	siteSchema,
} from '../packages/core/src/config/site-schema.ts'
import { type AlbumLayout, type CardPresentation } from '../packages/core/src/config/variants.ts'
import { LOCK_REPLAY_LOG } from '../packages/core/src/dev-lock.ts'
import { type CoreManifest, declaredSpecifiers } from '../packages/core/src/eslint.ts'
import {
	coreDictionaries,
	languageKey,
	loadDictionaries,
} from '../packages/core/src/i18n/dictionaries.ts'
import { siteDictionaryPath } from '../packages/core/src/i18n/site-dictionary-path.ts'
import {
	DEFAULT_BUDGET_TOLERANCE,
	PAGE_BUDGET_PATH,
} from '../packages/core/src/lib/built-site/page-budget.ts'
import { everyVariantCss } from '../packages/core/src/lib/built-site/variants.ts'
import {
	collectPublishedDocuments,
	documentIn,
} from '../packages/core/src/lib/content/documents.ts'
import { FACTCHECK_RELATIVE_PATH } from '../packages/core/src/lib/content/factcheck.ts'
import { FACTCHECK_REVIEW_RELATIVE_PATH } from '../packages/core/src/lib/content/factcheck-review.ts'
import { loadContentSnapshot } from '../packages/core/src/lib/content/files.ts'
import {
	CONTACTS_SEGMENT,
	type SiteRoutes,
	siteRoutes,
} from '../packages/core/src/lib/content/routes.ts'
import { IMAGES_PUBLIC_RELATIVE_PATH } from '../packages/core/src/lib/images/public-config.ts'
import { LIGHTHOUSE_PATH } from '../packages/core/src/lib/lighthouse.ts'
import {
	getPublishedAlbums,
	indexById,
	resolveAlbumPhotos,
} from '../packages/core/src/lib/portfolio/publication.ts'
import { privacyControllerModel } from '../packages/core/src/lib/privacy/controller.ts'
import {
	readAlbumLayouts,
	selectVariantCss,
	type VariantCssFamily,
} from '../packages/core/src/lib/variant-css.ts'
import { draftFiles, loadDrafts } from '../packages/core/src/modules/drafts.ts'
import type { ModuleManifest } from '../packages/core/src/modules/manifest.ts'
import { enabledModules } from '../packages/core/src/modules/registry.ts'
import {
	BIN as MIGRATE_WP_BIN,
	COMMANDS as MIGRATE_WP_COMMANDS,
} from '../packages/migrate-wp/src/cli/registry.ts'
import { flagValue, isMain } from './lib/cli.ts'

// builds the demo the way a site gets the core: from the `pnpm pack` tarball, installed in a directory
// outside any workspace (ADR-0016). `astro build --root <site>` runs with cwd at the work dir, an
// ancestor of the site, so site files must come from the Astro root and not from cwd; outDir stays
// under cwd as Astro requires. The temp dir is taken by its real path: Astro compares outDir with cwd
// as strings, so a symlinked temp dir (macOS) breaks the build.
// `--keep` leaves the directory for inspection; `--out <dir>` builds into a lasting directory instead,
// which the e2e suite previews and whose `site/`, without node_modules and build outputs, CI hands to
// the core's site.yml as the demo site. `--init-pnpm <version>` runs the site from init on that pnpm
// instead of the repository's; with `--init-site-only` and `--out <dir>` of an earlier build it runs
// only that site, on the tarball the build left there.

const ROOT = fileURLToPath(new URL('..', import.meta.url))
// the lasting build of `pnpm test:e2e`; `.cache/` is gitignored. `E2E_DEMO_DIR` points the runner
// and the Playwright config elsewhere, which only the runner's own test does
export const PACKED_DEMO_DIR = process.env.E2E_DEMO_DIR ?? join(ROOT, '.cache', 'demo-packed')
export const packedSite = (out: string): string => join(out, 'site')
export const siteAstroBin = (site: string): string => join(site, 'node_modules', '.bin', 'astro')
export const siteWranglerBin = (site: string): string =>
	join(site, 'node_modules', '.bin', 'wrangler')
export const siteCoreBin = (site: string): string => join(site, 'node_modules', '.bin', BIN)
const CORE = '@picasso-ai/astrum-scena'
const NOT_COPIED = new Set(['node_modules', 'dist', '.astro'])
const LOCALE_PAGES = ['', 'articles/', 'courses/', 'contacts/']
const SERVICE_PAGES = ['rights/', 'status/']
// the documents of the demo content: a page, an article and a course
const DOCUMENT_PAGES = ['privacy/', 'articles/reading-the-light/', 'courses/night-sky-workshop/']

const run = (cwd: string, ...args: string[]) =>
	execFileSync('pnpm', args, { cwd, stdio: 'inherit' })

// the addresses of a build with these locales; the demo itself has the defaults
const buildRoutes = (locales: readonly string[], addresses: Addresses): SiteRoutes => {
	const [first, ...others] = locales
	if (first === undefined) throw new Error('a site without a locale has no address')
	return siteRoutes({ addresses, content: { locales: [first, ...others] } })
}

const pageFileOf = (address: string): string => `${address.slice(1)}index.html`

// the files of the pages below each locale's root, `''` being the home page
const localePages = (
	locales: readonly string[],
	pages: readonly string[],
	addresses: Addresses = DEFAULT_ADDRESSES,
): string[] =>
	locales.flatMap((locale) =>
		pages.map((page) =>
			pageFileOf(
				buildRoutes(locales, addresses).path(locale, ...page.split('/').filter(Boolean)),
			),
		),
	)

// the pages every demo locale gets from the core, the locale-free service pages and the not-found
// pages where Cloudflare Pages looks for them, the root one and each locale's
export const expectedCorePages = (
	locales: readonly string[],
	addresses: Addresses = DEFAULT_ADDRESSES,
): string[] => [
	...localePages(locales, [...LOCALE_PAGES, addresses.albumsSegment], addresses),
	...SERVICE_PAGES.map((page) => `${page}index.html`),
	...buildRoutes(locales, addresses).notFoundFiles,
]

export type DemoAlbum = { id: string; photoIds: readonly string[] }

// each album page and the page of every photo inside it
const albumPages = (
	albums: readonly DemoAlbum[],
	{ albumsSegment }: Addresses = DEFAULT_ADDRESSES,
): string[] =>
	albums.flatMap((album) => [
		`${albumsSegment}/${album.id}/`,
		...album.photoIds.map((photoId) => `${albumsSegment}/${album.id}/${photoId}/`),
	])

// the core pages plus the demo documents, albums and photos in every locale
export const expectedDemoPages = (
	locales: readonly string[],
	albums: readonly DemoAlbum[],
	addresses: Addresses = DEFAULT_ADDRESSES,
): string[] => [
	...expectedCorePages(locales, addresses),
	...localePages(locales, DOCUMENT_PAGES, addresses),
	...localePages(locales, albumPages(albums, addresses), addresses),
]

// every page of the demo's build, as its address, recorded from the core before `addresses` existed: a
// change of the defaults, or of a route, moves the pages of every site. A page added to or removed from
// the demo changes the file by hand
export const DEMO_ROUTES_FILE = join(ROOT, 'scripts', '__fixtures__', 'demo-routes.txt')

const lines = (text: string): string[] => text.split('\n').filter(Boolean)

export function assertDemoRoutes(
	dist: string,
	recorded: readonly string[] = lines(readFileSync(DEMO_ROUTES_FILE, 'utf8')),
): void {
	if (recorded.length === 0) throw new Error(`${DEMO_ROUTES_FILE} lists no page`)
	const built = htmlFiles(dist).map((file) =>
		`/${file.split(sep).join('/')}`.replace(/\/index\.html$/, '/'),
	)
	const problems = [
		...recorded.filter((route) => !built.includes(route)).map((route) => `lost ${route}`),
		...built.filter((route) => !recorded.includes(route)).map((route) => `new ${route}`),
	]
	if (problems.length > 0)
		throw new Error(
			`the pages of the demo differ from ${relative(ROOT, DEMO_ROUTES_FILE)}:\n  ${problems.join('\n  ')}`,
		)
}

const YAML_FILE = /\.ya?ml$/

export function loadDemoAlbums(site: string): DemoAlbum[] {
	const directory = join(site, 'src', 'content', 'albums')
	return readdirSync(directory)
		.filter((file) => YAML_FILE.test(file))
		.sort()
		.map((file) => {
			const data = parseYaml(readFileSync(join(directory, file), 'utf8')) as {
				photoIds: string[]
			}
			return { id: file.replace(YAML_FILE, ''), photoIds: data.photoIds }
		})
}

export function loadFeaturedSlideCount(site: string): number {
	const file = join(site, 'src', 'content', 'featured', 'home.yaml')
	return (parseYaml(readFileSync(file, 'utf8')) as { slides: unknown[] }).slides.length
}

// the site repeats the workspace build-script allowlist, as a thin site keeps its own
export function allowBuildsSection(workspaceYaml: string): string {
	const section = /^allowBuilds:\n(?:[ \t]+.*\n?)+/m.exec(workspaceYaml)?.[0]
	if (!section) throw new Error('pnpm-workspace.yaml has no allowBuilds section')
	return section.endsWith('\n') ? section : `${section}\n`
}

function packCore(site: string): string {
	run(ROOT, '--filter', CORE, 'build')
	run(join(ROOT, 'packages', 'core'), 'pack', '--pack-destination', site)
	const tarballs = readdirSync(site).filter((file) => file.endsWith('.tgz'))
	if (tarballs.length !== 1) throw new Error(`expected one tarball, got ${tarballs.length}`)
	return tarballs[0]!
}

export type SiteManifest = {
	packageManager?: string
	dependencies: Record<string, string>
	devDependencies?: Record<string, string>
}

export type RootManifest = { packageManager?: string; devDependencies?: Record<string, string> }

// the demo's manifest as a portable site: the core from the tarball beside it, by a relative link the
// lockfile keeps, so the site directory installs with --frozen-lockfile wherever it is copied; pnpm
// and the lint packages at the versions of this repository
export function portableManifest(
	manifest: SiteManifest,
	root: RootManifest,
	tarball: string,
): SiteManifest {
	if (!root.packageManager) throw new Error('the root package.json has no packageManager')
	return {
		...manifest,
		packageManager: root.packageManager,
		dependencies: { ...manifest.dependencies, [CORE]: `file:./${tarball}` },
		devDependencies: { ...manifest.devDependencies, ...siteLintDevDependencies(root) },
	}
}

export const MIGRATE_WP = '@picasso-ai/astrum-scena-migrate-wp'
export const MIGRATION_SITE = 'migration-site'
export const siteMigrateWpBin = (site: string): string =>
	join(site, 'node_modules', '.bin', MIGRATE_WP_BIN)

// the manifest of a site in its migration phase: the packed demo's, with migrate-wp from its tarball
// beside it
export const migrationManifest = (site: SiteManifest, tarball: string): SiteManifest => ({
	...site,
	dependencies: { ...site.dependencies, [MIGRATE_WP]: `file:./${tarball}` },
})

// the subcommands of the registry the installed bin's `--help` does not list, or why it failed
export function migrateWpHelpProblems(
	result: { status: number | null; output: string },
	commands: readonly string[] = MIGRATE_WP_COMMANDS.map(({ name }) => name),
): string[] {
	if (result.status !== 0)
		return [
			`${MIGRATE_WP_BIN} --help exited with ${result.status}:\n${result.output.slice(-2000)}`,
		]
	const listed = new Set(
		result.output.split('\n').flatMap((line) => /^ {2}(\S+) /.exec(line)?.[1] ?? []),
	)
	return commands
		.filter((name) => !listed.has(name))
		.map((name) => `${MIGRATE_WP_BIN} --help does not list ${name}`)
}

// the skill migrate-wp ships, which the core's install puts into a site that depends on it
export const MIGRATION_SKILL = 'import-wp'
const migrationSkillDirs = (site: string): string[] =>
	SKILL_ROOTS.map((root) => join(site, root, MIGRATION_SKILL))

// site.yaml with the migration phase open: a section at the default paths, or the site's own without
// `closed`; its other text kept
export function openMigrationConfig(text: string): string {
	const document = parseDocument(text)
	if (!document.has('migration')) document.set('migration', document.createNode({}))
	else document.deleteIn(['migration', 'closed'])
	return document.toString()
}

// the errata log migrate-wp reads in the migration data directory
// (`DATA_FILE.errata` of its paths module, which loads the core and so is not read as source here)
export const ERRATA_FILE = 'errata.yaml'

// the corrections of the errata log the open phase checks
const ERRATA_CORRECTIONS = [
	{
		date: '2026-12-16',
		docLegacyId: 'wp:article:1',
		field: 'title',
		kind: 'typo',
		summary: 'fixed a misspelled word in the title',
	},
] as const

// the errata log with every correction on the site's reference locale, the only one it corrects
export const errataLog = (referenceLocale: string): string =>
	stringifyYaml({
		version: 1,
		corrections: ERRATA_CORRECTIONS.map((correction) => ({
			...correction,
			locale: referenceLocale,
		})),
	})

// site.yaml with the migration phase closed, its other text kept
export function closedMigrationConfig(text: string): string {
	const document = parseDocument(text)
	document.setIn(['migration', 'closed'], true)
	return document.toString()
}

// the runs of the migration phase of the packed site: the install, the gates, the site's Prettier on
// the installed skills and a migrate-wp command while it is open, the gates, the install and a migrate-wp command once it is closed, then the gates
// with the package removed and its skill left, and with both removed
export type MigrationPhaseRuns = {
	openInstall: BuildResult
	openCheck: BuildResult
	openFormat: BuildResult
	openCommand: BuildResult
	closedCheck: BuildResult
	closedInstall: BuildResult
	closedCommand: BuildResult
	skillLeftCheck: BuildResult
	removedCheck: BuildResult
}

// what the runs of the migration phase got wrong; `stamps` are the versions the installed skill
// directories carry, `version` the version of the core and migrate-wp
export function migrationPhaseProblems(
	runs: MigrationPhaseRuns,
	stamps: readonly (string | undefined)[],
	version: string,
): string[] {
	const problems: string[] = []
	const expect = (what: string, result: BuildResult, status: number, ...texts: string[]) => {
		const missing = texts.filter((text) => !result.output.includes(text))
		if (result.status !== status || missing.length > 0)
			problems.push(
				`${what}: expected exit ${status}${missing.length > 0 ? ` and ${missing.map((text) => JSON.stringify(text)).join(', ')}` : ''}, got exit ${result.status}:\n${result.output.slice(-2000)}`,
			)
	}
	expect(
		`${BIN} install in the open phase`,
		runs.openInstall,
		0,
		`${MIGRATE_WP} ${version}: 1 skills`,
	)
	if (stamps.length !== SKILL_ROOTS.length || stamps.some((stamp) => stamp !== version))
		problems.push(
			`${MIGRATION_SKILL} is not installed into ${SKILL_ROOTS.join(' and ')} with the stamp ${version}: [${stamps.join(', ')}]`,
		)
	expect(
		`${BIN} check in the open phase`,
		runs.openCheck,
		0,
		'check skills OK',
		`${MIGRATE_WP} ${version}: 1 skills)`,
		'check core-version OK',
	)
	expect('Prettier on the skills in the open phase', runs.openFormat, 0)
	expect(
		`${MIGRATE_WP_BIN} errata:check in the open phase`,
		runs.openCommand,
		0,
		'errata:check OK',
		`corrections: ${ERRATA_CORRECTIONS.length}`,
	)
	// the lock decides, and the message names it with the step that carries an edit of site.yaml there
	const closed = `the site closed its migration phase (migration.closed in ${SITE_LOCK_PATH}`
	expect(
		`${BIN} check in the closed phase`,
		runs.closedCheck,
		1,
		`${MIGRATE_WP} ${version} is installed, but ${closed}`,
		RESOLVE_HINT,
	)
	expect(
		`${BIN} install in the closed phase`,
		runs.closedInstall,
		1,
		`install FAIL: ${closed}`,
		RESOLVE_HINT,
	)
	expect(`${MIGRATE_WP_BIN} in the closed phase`, runs.closedCommand, 1, closed, RESOLVE_HINT)
	expect(
		`${BIN} check with ${MIGRATION_SKILL} left`,
		runs.skillLeftCheck,
		1,
		...SKILL_ROOTS.map(
			(root) =>
				`${root}/${MIGRATION_SKILL}: installed at ${version}, and no installed package ships it any more`,
		),
	)
	expect(
		`${BIN} check with migrate-wp and ${MIGRATION_SKILL} removed`,
		runs.removedCheck,
		0,
		'check skills OK',
		'check core-version OK',
	)
	return problems
}

// migrate-wp as a site gets it for its migration phase: its tarball and the core's installed in a copy
// of the packed demo beside it, outside any workspace, where its bin lists every subcommand. The site
// then goes through the phase: with a migration section and an errata log, install puts import-wp in
// with the version stamp, the gates and the site's Prettier pass and errata:check reads the site through the packed core;
// closed, the gates, the install and every migrate-wp command fail; with the package removed the
// stamped skill left behind fails the gates, and with both removed they pass
export function assertMigrateWpPacked(work: string, site: string): void {
	const migration = join(work, MIGRATION_SITE)
	rmSync(migration, { recursive: true, force: true })
	cpSync(site, migration, {
		recursive: true,
		filter: (source) => !NOT_COPIED.has(basename(source)),
	})
	run(ROOT, '--filter', MIGRATE_WP, 'build')
	run(join(ROOT, 'packages', 'migrate-wp'), 'pack', '--pack-destination', migration)
	const coreTarballs = new Set(readdirSync(site).filter((file) => file.endsWith('.tgz')))
	const [tarball, ...more] = readdirSync(migration).filter(
		(file) => file.endsWith('.tgz') && !coreTarballs.has(file),
	)
	if (tarball === undefined || more.length > 0)
		throw new Error(`expected one migrate-wp tarball, got ${more.length + (tarball ? 1 : 0)}`)
	const manifest = JSON.parse(readFileSync(join(site, 'package.json'), 'utf8')) as SiteManifest
	writeFileSync(
		join(migration, 'package.json'),
		`${JSON.stringify(migrationManifest(manifest, tarball), null, '\t')}\n`,
	)
	run(migration, 'install', '--no-frozen-lockfile')
	const migrateWp = (args: readonly string[]): BuildResult => {
		const result = spawnSync(siteMigrateWpBin(migration), args, {
			cwd: migration,
			encoding: 'utf8',
		})
		return { status: result.status, output: `${result.stdout}${result.stderr}` }
	}
	const problems = migrateWpHelpProblems(migrateWp(['--help']))
	if (problems.length > 0) throw new Error(`the packed migrate-wp fails:\n${problems.join('\n')}`)
	console.log(
		`${MIGRATE_WP_BIN} from the packed ${MIGRATE_WP} lists its ${MIGRATE_WP_COMMANDS.length} subcommands`,
	)

	const bin = (args: readonly string[]) => runSiteBin(migration, args, {})
	const resolveConfig = (phase: string) => {
		const resolve = bin(['config', 'resolve'])
		if (resolve.status !== 0)
			throw new Error(
				`${BIN} config resolve failed in the ${phase} migration site:\n${resolve.output}`,
			)
	}
	const config = join(migration, SITE_CONFIG_PATH)
	writeFileSync(config, openMigrationConfig(readFileSync(config, 'utf8')))
	resolveConfig('open')
	const { dataDir } = loadSiteSection(migration, 'migration')!
	const { referenceLocale } = loadSiteSection(migration, 'content')
	mkdirSync(join(migration, dataDir), { recursive: true })
	writeFileSync(join(migration, dataDir, ERRATA_FILE), errataLog(referenceLocale))
	const openInstall = bin(['install'])
	const stamps = migrationSkillDirs(migration).map((directory) => {
		const file = join(directory, 'SKILL.md')
		return existsSync(file) ? stampVersion(readFileSync(file, 'utf8')) : undefined
	})
	const openCheck = bin(['check'])
	const openFormat = runSiteTool(migration, 'prettier', ['--check', ...SKILL_ROOTS])
	const openCommand = migrateWp(['errata:check'])
	writeFileSync(config, closedMigrationConfig(readFileSync(config, 'utf8')))
	resolveConfig('closed')
	const closedCheck = bin(['check'])
	const closedInstall = bin(['install'])
	const closedCommand = migrateWp(['errata:check'])
	run(migration, 'remove', MIGRATE_WP)
	const skillLeftCheck = bin(['check'])
	for (const directory of migrationSkillDirs(migration))
		rmSync(directory, { recursive: true, force: true })
	const removedCheck = bin(['check'])
	const version = (
		JSON.parse(
			readFileSync(
				join(migration, 'node_modules', ...CORE.split('/'), 'package.json'),
				'utf8',
			),
		) as { version: string }
	).version
	const phaseProblems = migrationPhaseProblems(
		{
			openInstall,
			openCheck,
			openFormat,
			openCommand,
			closedCheck,
			closedInstall,
			closedCommand,
			skillLeftCheck,
			removedCheck,
		},
		stamps,
		version,
	)
	if (phaseProblems.length > 0)
		throw new Error(`the migration phase of the packed site:\n  ${phaseProblems.join('\n  ')}`)
	console.log(
		`${MIGRATION_SKILL} installed with ${MIGRATE_WP} ${version}; ${MIGRATE_WP_BIN} errata:check passes the open phase; the closed phase fails the gates and ${MIGRATE_WP_BIN} until both are removed`,
	)
}

// the site directory is portable: the tarball, pnpm-workspace.yaml, .nvmrc and, after the install,
// the lockfile are inside it, which is what the CI artifact of the demo carries
function prepareSite(work: string): string {
	const site = join(work, 'site')
	cpSync(join(ROOT, 'demo'), site, {
		recursive: true,
		filter: (source) => !NOT_COPIED.has(basename(source)),
	})
	const tarball = packCore(site)
	const manifestFile = join(site, 'package.json')
	const manifest = portableManifest(
		JSON.parse(readFileSync(manifestFile, 'utf8')) as SiteManifest,
		JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as RootManifest,
		tarball,
	)
	writeFileSync(manifestFile, `${JSON.stringify(manifest, null, '\t')}\n`)
	const workspaceYaml = readFileSync(join(ROOT, 'pnpm-workspace.yaml'), 'utf8')
	writeFileSync(join(site, 'pnpm-workspace.yaml'), allowBuildsSection(workspaceYaml))
	cpSync(join(ROOT, '.nvmrc'), join(site, '.nvmrc'))
	return site
}

const installedCore = (site: string): string => {
	const installed = realpathSync(join(site, 'node_modules', ...CORE.split('/')))
	if (!installed.startsWith(site + sep))
		throw new Error(`${CORE} resolves to ${installed}, not to the installed tarball`)
	return installed
}

// a path the core ships but does not export: resolving it from the site must fail
export const INTERNAL_SPECIFIER = `${CORE}/src/index.ts`
const NOT_EXPORTED = 'ERR_PACKAGE_PATH_NOT_EXPORTED'

export type Resolution = { specifier: string; url?: string; code?: string }

// the resolver of Node, run from the site directory as the site's code would be; it applies
// `exports` but does not check that the target file exists
export function resolveFromSite(site: string, specifiers: readonly string[]): Resolution[] {
	const code = `const out = []
for (const specifier of ${JSON.stringify(specifiers)}) {
	try { out.push({ specifier, url: import.meta.resolve(specifier) }) }
	catch (error) { out.push({ specifier, code: error.code ?? String(error) }) }
}
console.log(JSON.stringify(out))`
	const output = execFileSync(process.execPath, ['--input-type=module', '-e', code], {
		cwd: site,
		encoding: 'utf8',
	})
	return JSON.parse(output) as Resolution[]
}

// the installed preset, loaded from the site directory as the site's ESLint config loads it: for each
// specifier, whether one of its import patterns restricts it
export function presetVerdicts(
	site: string,
	specifiers: readonly string[],
): Record<string, boolean> {
	const code = `const { deepImportRules } = await import(${JSON.stringify(`${CORE}/eslint`)})
const patterns = deepImportRules().patterns.map((p) => new RegExp(p.regex, p.caseSensitive ? 'u' : 'iu'))
const out = {}
for (const specifier of ${JSON.stringify(specifiers)}) out[specifier] = patterns.some((p) => p.test(specifier))
console.log(JSON.stringify(out))`
	const output = execFileSync(process.execPath, ['--input-type=module', '-e', code], {
		cwd: site,
		encoding: 'utf8',
	})
	return JSON.parse(output) as Record<string, boolean>
}

// the preset allows every declared entry point and restricts an internal path
export function presetProblems(
	manifest: CoreManifest,
	verdicts: Readonly<Record<string, boolean>>,
): string[] {
	const problems = declaredSpecifiers(manifest)
		.filter((specifier) => verdicts[specifier] !== false)
		.map((specifier) => `the installed ${CORE}/eslint preset does not allow ${specifier}`)
	if (verdicts[INTERNAL_SPECIFIER] !== true)
		problems.push(`the installed ${CORE}/eslint preset does not restrict ${INTERNAL_SPECIFIER}`)
	return problems
}

const isFile = (file: string): boolean =>
	statSync(file, { throwIfNoEntry: false })?.isFile() ?? false

// every file path under every condition of `exports`
export const exportTargets = (value: unknown): string[] =>
	typeof value === 'string'
		? [value]
		: value && typeof value === 'object'
			? Object.values(value).flatMap(exportTargets)
			: []

// an entry point with only a `types` condition (`./mdx`) has nothing to import at runtime, so Node
// refuses it; its declaration file is checked as a target of `exports`
export const typesOnlySpecifiers = (manifest: CoreManifest): Set<string> =>
	new Set(
		Object.entries(manifest.exports)
			.filter(
				([, target]) =>
					typeof target === 'object' &&
					target !== null &&
					Object.keys(target).join() === 'types',
			)
			.map(([key]) => (key === '.' ? manifest.name : `${manifest.name}/${key.slice(2)}`)),
	)

// every declared entry point but a types-only one resolves inside the installed package to a file it
// ships, every target of `exports` (types included) is in the package, and an internal path is
// refused by `exports`
export function packageExportProblems(
	packageDir: string,
	manifest: CoreManifest,
	resolutions: readonly Resolution[],
): string[] {
	const problems: string[] = []
	for (const target of [...new Set(exportTargets(manifest.exports))])
		if (!isFile(join(packageDir, target)))
			problems.push(`exports target ${target} is not a file in the package`)
	const bySpecifier = new Map(resolutions.map((entry) => [entry.specifier, entry]))
	const typesOnly = typesOnlySpecifiers(manifest)
	for (const specifier of declaredSpecifiers(manifest)) {
		if (typesOnly.has(specifier)) continue
		const resolution = bySpecifier.get(specifier)
		if (!resolution?.url) {
			problems.push(`${specifier} does not resolve: ${resolution?.code ?? 'not probed'}`)
			continue
		}
		const file = fileURLToPath(resolution.url)
		if (!file.startsWith(packageDir + sep))
			problems.push(`${specifier} resolves outside the package: ${file}`)
		else if (!isFile(file)) problems.push(`${specifier} resolves to a missing file: ${file}`)
	}
	const internal = bySpecifier.get(INTERNAL_SPECIFIER)
	if (internal?.code !== NOT_EXPORTED)
		problems.push(
			`${INTERNAL_SPECIFIER} must fail with ${NOT_EXPORTED}, got ${internal?.url ?? internal?.code ?? 'not probed'}`,
		)
	return problems
}

// the licence and the third-party notices travel with the package; dropping one from `files` would
// pass every other gate
export const LEGAL_FILES = ['LICENSE', 'THIRD_PARTY_NOTICES.md'] as const

export function missingLegalFiles(packageDir: string): string[] {
	return LEGAL_FILES.filter((file) => !isFile(join(packageDir, file))).map(
		(file) => `${file} is not in the package`,
	)
}

// the documentation ships for the version a site installs: its contents page, every guide and every
// reference page the generator writes, which `check:api-docs` keeps equal to the repository's
export const docsFiles = (): string[] => [
	...readdirSync(join(ROOT, 'packages', 'core', 'docs'))
		.filter((file) => file.endsWith('.md'))
		.sort()
		.map((file) => `docs/${file}`),
	...readdirSync(join(ROOT, 'packages', 'core', 'docs', 'reference'))
		.filter((file) => file.endsWith('.md'))
		.sort()
		.map((file) => `docs/reference/${file}`),
]

export function missingDocs(packageDir: string, files: readonly string[] = docsFiles()): string[] {
	return files
		.filter((file) => !isFile(join(packageDir, file)))
		.map((file) => `${file} is not in the package`)
}

// the package `files` leaves out every test and every `__fixtures__` directory of the core's sources
export function packedFixtures(packageDir: string): string[] {
	const found = readdirSync(join(packageDir, 'src'), {
		recursive: true,
		encoding: 'utf8',
	}).flatMap((file) => {
		const segments = ['src', ...file.split(sep)]
		const fixtures = segments.indexOf('__fixtures__')
		if (fixtures >= 0) return [segments.slice(0, fixtures + 1).join('/')]
		return /\.test\.tsx?$/.test(file) ? [segments.join('/')] : []
	})
	return [...new Set(found)]
		.sort()
		.map((file) => `${file} is a test or fixture, which the package must not ship`)
}

function assertPackageExports(site: string): void {
	const packageDir = installedCore(site)
	const manifest = JSON.parse(
		readFileSync(join(packageDir, 'package.json'), 'utf8'),
	) as CoreManifest
	const specifiers = [...declaredSpecifiers(manifest), INTERNAL_SPECIFIER]
	const problems = [
		...packageExportProblems(packageDir, manifest, resolveFromSite(site, specifiers)),
		...presetProblems(manifest, presetVerdicts(site, specifiers)),
		...missingLegalFiles(packageDir),
		...missingDocs(packageDir),
		...packedFixtures(packageDir),
	]
	if (problems.length > 0) throw new Error(`packed ${CORE} exports:\n  ${problems.join('\n  ')}`)
}

// the checks of a built site come from the installed core's `dist check`, the one a site's CI runs
export function assertDistCheck(
	site: string,
	runBin: BinRunner,
	{ dist, what = 'the packed demo' }: { dist?: string; what?: string } = {},
): void {
	const result = runBin(
		site,
		['dist', 'check', ...(dist === undefined ? [] : ['--dist', dist])],
		{},
	)
	if (result.status !== 0)
		throw new Error(`${BIN} dist check failed on ${what}:\n${result.output.slice(-4000)}`)
	if (!new RegExp(`^ {2}budget: \\d+ pages within ${PAGE_BUDGET_PATH}`, 'm').test(result.output))
		throw new Error(
			`${BIN} dist check on ${what} reported no page budget:\n${result.output.slice(-2000)}`,
		)
	process.stdout.write(result.output)
}

// a changed demo weighs otherwise: its build is measured against its own budget, which the restore of
// the site's files drops again
function writeBudget(site: string, runBin: BinRunner, dist: string, what: string): void {
	const result = runBin(site, [...BUDGET_WRITE_ARGS.slice(1), '--dist', dist], {})
	if (result.status !== 0)
		throw new Error(`${BUDGET_WRITE} failed on ${what}:\n${result.output.slice(-2000)}`)
}

// one byte over its page budget, recorded by `dist budget --write` since a fresh install may weigh
// any page of the packed build otherwise than the demo's budget, a build that passes every other
// check passes `dist check` within the default tolerance, naming the page as heavier, and with
// `tolerance: 0` fails on that byte alone; the budget file is restored afterwards
export function assertBudgetOverrunFails(site: string, runBin: BinRunner): void {
	const file = join(site, PAGE_BUDGET_PATH)
	const text = readFileSync(file, 'utf8')
	const recorded = parseDocument(text)
	const page = `${String(recorded.getIn(['pages', 0, 'name']))} ${String(recorded.getIn(['pages', 0, 'route']))}`
	try {
		const measured = runBin(site, BUDGET_WRITE_ARGS.slice(1), {})
		const gzip = Number(
			measured.output
				.split('\n')
				.find((line) => line.startsWith(`  ${page}: `))
				?.match(/\bjs raw \d+, gzip (\d+)/)?.[1],
		)
		if (measured.status !== 0 || !Number.isInteger(gzip))
			throw new Error(
				`${BIN} dist budget on the packed demo measured no js gzip for ${page}:\n${measured.output.slice(-2000)}`,
			)
		const document = parseDocument(readFileSync(file, 'utf8'))
		document.setIn(['pages', 0, 'js', 'gzip'], gzip - 1)
		writeFileSync(file, document.toString())
		const within = runBin(site, ['dist', 'check'], {})
		const heavier = new RegExp(
			`^ {2}budget: .*; heavier than recorded within the ${DEFAULT_BUDGET_TOLERANCE}% tolerance: ${String(document.getIn(['pages', 0, 'name']))}(?:[;,]|$)`,
			'm',
		)
		if (within.status !== 0 || !heavier.test(within.output))
			throw new Error(
				`${BIN} dist check on the packed demo one byte over its budget must pass within the default tolerance and name the page as heavier:\n${within.output.slice(-2000)}`,
			)
		document.set('tolerance', 0)
		writeFileSync(file, document.toString())
		const result = runBin(site, ['dist', 'check'], {})
		const expected = `  - budget: ${page} js gzip: ${gzip} / ${gzip - 1}`
		if (
			result.status !== 1 ||
			!/^dist check FAIL \([^)]*, 1\):$/m.test(result.output) ||
			!result.output.split('\n').includes(expected)
		)
			throw new Error(
				`${BIN} dist check on the packed demo one byte over its budget with tolerance 0 must fail on that alone with "${expected}":\n${result.output.slice(-2000)}`,
			)
	} finally {
		writeFileSync(file, text)
	}
}

async function assertBuiltFromTarball(site: string, runBin: BinRunner): Promise<void> {
	installedCore(site)
	const dist = join(site, 'dist')
	const { locales } = loadSiteSection(site, 'content')
	const albums = loadDemoAlbums(site)
	assertDemoRoutes(dist)
	assertDemoPages(dist, locales, albums)
	assertDemoImages(dist, locales, albums, loadFeaturedSlideCount(site))
	assertNoIslands(dist, locales)
	const drafts = await loadDrafts(site)
	assertDraftPages(dist, locales, drafts)
	assertUnlistedCoverage(locales, await unlistedRoutes(site, loadSiteConfig(site)))
	assertDistCheck(site, runBin)
	assertBudgetOverrunFails(site, runBin)
}

export const UNLISTED_KINDS = ['article', 'album', 'photo'] as const

// the unlisted routes of each kind the content has, in every locale
export type UnlistedRoutes = Readonly<Record<(typeof UNLISTED_KINDS)[number], readonly string[]>>

// the routes of the site's unlisted articles, albums and the photos in those albums
export async function unlistedRoutes(site: string, config: SiteConfig): Promise<UnlistedRoutes> {
	const { content } = config
	const snapshot = await loadContentSnapshot(
		site,
		enabledModules(config),
		content.locales,
		content.taxonomy,
	)
	const articles = collectPublishedDocuments(snapshot.articles, content).filter(
		(document) => documentIn(document, content.referenceLocale).data.unlisted === true,
	)
	const albums = getPublishedAlbums(snapshot.albums).filter(
		(album) => album.data.unlisted === true,
	)
	const photosById = indexById(snapshot.photos)
	const routes = siteRoutes(config)
	const inLocales = (paths: (locale: (typeof content.locales)[number]) => string[]) =>
		content.locales.flatMap((locale) => paths(locale))
	return {
		article: inLocales((locale) =>
			articles.map((document) => routes.article(document.slug, locale)),
		),
		album: inLocales((locale) => albums.map((album) => routes.album(album.id, locale))),
		photo: inLocales((locale) =>
			albums.flatMap((album) =>
				resolveAlbumPhotos(album, photosById).map((photo) =>
					routes.photo(album.id, photo.id, locale),
				),
			),
		),
	}
}

const readIfFile = (file: string): string | undefined =>
	isFile(file) ? readFileSync(file, 'utf8') : undefined

// `dist check` keeps every unlisted route out of the sitemap, which the demo proves only when its
// content has an unlisted article, album and photo in every locale
export function assertUnlistedCoverage(locales: readonly string[], routes: UnlistedRoutes): void {
	const problems = UNLISTED_KINDS.flatMap((kind) =>
		locales
			.filter((locale) => !routes[kind].some((path) => path.startsWith(`/${locale}/`)))
			.map(
				(locale) =>
					`the content has no unlisted ${kind} in ${locale}, so the sitemap filter goes unchecked`,
			),
	)
	if (problems.length > 0) throw new Error(`the demo content:\n  ${problems.join('\n  ')}`)
}

type AlbumLayouts = readonly { layout?: AlbumLayout }[]

// where each family is picked in the config; a compact card look also needs the excerpt off, in
// `portfolio` and in every `moreDocs` block, which selects card looks too
const VARIANT_SETTERS: Record<VariantCssFamily, (config: SiteConfig, value: string) => SiteConfig> =
	{
		'menu-effect': (config, value) => ({
			...config,
			menu: { ...config.menu, animate: value as SiteConfig['menu']['animate'] },
		}),
		'top-pattern': (config, value) => ({
			...config,
			topSection: {
				...config.topSection,
				pattern: value as SiteConfig['topSection']['pattern'],
			},
		}),
		'album-layout': (config, value) => ({
			...config,
			album: { ...config.album, layout: value as AlbumLayout },
		}),
		'card-look': (config, value) => {
			const card = value as CardPresentation
			const excerpt = card === 'details' ? {} : { excerpt: 'off' as const }
			return {
				...config,
				portfolio: { ...config.portfolio, card, ...excerpt },
				moreDocs: Object.fromEntries(
					Object.entries(config.moreDocs).map(([kind, block]) => [
						kind,
						{ ...block, card, ...excerpt },
					]),
				) as SiteConfig['moreDocs'],
			}
		},
		// one mark on with its defaults and the other off
		'footer-mark': (config, value) => ({
			...config,
			footer: {
				...config.footer,
				badge: 'off',
				version: 'off',
				...(value === 'off' ? {} : { [value]: {} }),
			},
		}),
	}

// the values of a family the config may hold: the name of each stylesheet and the value without one
const NO_FILE_VALUES: Record<VariantCssFamily, readonly string[]> = {
	'menu-effect': ['off'],
	'top-pattern': ['off'],
	'album-layout': [],
	'card-look': ['details'],
	'footer-mark': ['off'],
}

export type SwitchedVariants = {
	config: SiteConfig
	picks: Record<VariantCssFamily, string>
	// the albums lose their own layouts when they hold every layout between them
	dropAlbumLayouts: boolean
}

// the config with every family switched to a value that selects a stylesheet the config does not, so
// a second build shows that each family ships what the config selects and drops what it used to. A
// family whose every stylesheet is selected takes the value without one; the album layout has none,
// so it drops the layouts of the albums and takes another site default. `isValid` is the site schema,
// which rejects the names of the shared files (crop.css, compact.css)
export function switchedVariantConfig({
	config,
	albums,
	every,
	isValid,
}: {
	config: SiteConfig
	albums: AlbumLayouts
	every: Record<VariantCssFamily, readonly string[]>
	isValid: (config: SiteConfig) => boolean
}): SwitchedVariants {
	const selected = selectVariantCss(config, albums)
	let switched = config
	let dropAlbumLayouts = false
	const picks = {} as Record<VariantCssFamily, string>
	const pick = (
		family: VariantCssFamily,
		layouts: AlbumLayouts,
		accepts: (files: readonly string[]) => boolean,
	): string | undefined =>
		[...every[family].map((file) => basename(file, '.css')), ...NO_FILE_VALUES[family]].find(
			(value) => {
				const candidate = VARIANT_SETTERS[family](switched, value)
				return isValid(candidate) && accepts(selectVariantCss(candidate, layouts)[family])
			},
		)
	for (const family of Object.keys(VARIANT_SETTERS) as VariantCssFamily[]) {
		const before = new Set(selected[family])
		let value = pick(
			family,
			albums,
			(files) =>
				files.some((file) => !before.has(file)) || (files.length === 0 && before.size > 0),
		)
		if (value === undefined && family === 'album-layout') {
			dropAlbumLayouts = true
			const own = selectVariantCss(config, [])[family]
			value = pick(family, [], (files) => files.some((file) => !own.includes(file)))
		}
		if (value === undefined)
			throw new Error(`${family}: no value the schema accepts selects other stylesheets`)
		switched = VARIANT_SETTERS[family](switched, value)
		picks[family] = value
	}
	return { config: switched, picks, dropAlbumLayouts }
}

const ALBUMS_DIR = join('src', 'content', 'albums')

// the site with every variant family switched (switchedVariantConfig): its config written from the
// lock's effective config and resolved again, the albums without their layouts when the switch needs
// it. Everything is restored whatever `action` does
export function withSwitchedVariants<T>(
	site: string,
	every: Record<VariantCssFamily, readonly string[]>,
	action: (switched: SwitchedVariants) => T,
): T {
	const rootFiles = readdirSync(site).filter((file) => YAML_FILE.test(file))
	const albumFiles = filesUnder(site, ALBUMS_DIR).filter((file) => YAML_FILE.test(file))
	const saved = new Map(
		[...rootFiles, ...albumFiles].map((file) => [file, readFileSync(join(site, file), 'utf8')]),
	)
	try {
		const switched = switchedVariantConfig({
			config: loadSiteConfig(site),
			albums: readAlbumLayouts(site),
			every,
			isValid: (config) => siteSchema.safeParse(config).success,
		})
		writeSiteFiles(site, switched.config)
		if (switched.dropAlbumLayouts)
			for (const file of albumFiles) {
				const document = parseDocument(saved.get(file)!)
				document.delete('layout')
				writeFileSync(join(site, file), document.toString())
			}
		return action(switched)
	} finally {
		for (const [file, text] of saved) writeFileSync(join(site, file), text)
	}
}

export function assertDemoPages(
	dist: string,
	locales: readonly string[],
	albums: readonly DemoAlbum[],
): void {
	const missing = expectedDemoPages(locales, albums).filter(
		(page) => !existsSync(join(dist, page)),
	)
	if (missing.length > 0) throw new Error(`dist lacks demo pages: ${missing.join(', ')}`)
}

// the pages of the site's drafts, built from the tarball on its public API alone: the index of every
// segment of every draft in every locale, each a file. The demo has a draft page, or the check would
// see nothing
export function assertDraftPages(
	dist: string,
	locales: readonly string[],
	drafts: readonly Pick<ModuleManifest, 'id' | 'segments'>[],
	addresses: Addresses = DEFAULT_ADDRESSES,
): void {
	const pages = drafts.flatMap((draft) =>
		localePages(
			locales,
			draft.segments.map((segment) => `${segment}/`),
			addresses,
		),
	)
	if (pages.length === 0) throw new Error('the demo has no draft page, so its pages go unchecked')
	const missing = pages.filter(
		(page) => statSync(join(dist, page), { throwIfNoEntry: false })?.isFile() !== true,
	)
	if (missing.length > 0) throw new Error(`dist lacks draft pages: ${missing.join(', ')}`)
}

// the demo's draft, whose schema alone the check below edits: a transform of the entries' names,
// which reaches the page only when the content layer parses the entries again
export const DRAFT_SCHEMA_PROBE = {
	draft: join('src', 'drafts', 'site-gear', 'draft.ts'),
	content: join('src', 'content', 'site-gear'),
	page: join('site-gear', 'index.html'),
	field: '\t\t\t\tname: z.string(),\n',
	transformed: '\t\t\t\tname: z.string().transform((name) => name.toUpperCase()),\n',
}

// astro keeps a collection's entries between builds with the same config and content.config.ts, and
// a draft's schema lives outside that file: two builds into the same `outDir`, the second after an
// edit of the draft's schema alone, must render the entries the new schema parses. The draft is
// restored whatever happens
export function assertDraftSchemaRebuild(
	site: string,
	locale: string,
	build: () => BuildResult,
	outDir: string,
): void {
	const draftFile = join(site, DRAFT_SCHEMA_PROBE.draft)
	const original = readFileSync(draftFile, 'utf8')
	if (original.split(DRAFT_SCHEMA_PROBE.field).length !== 2)
		throw new Error(
			`${DRAFT_SCHEMA_PROBE.draft}: expected one line ${DRAFT_SCHEMA_PROBE.field.trim()}`,
		)
	const contentDir = join(site, DRAFT_SCHEMA_PROBE.content)
	const names = readdirSync(contentDir)
		.filter((file) => file.endsWith('.yaml'))
		.map(
			(file) =>
				(parseYaml(readFileSync(join(contentDir, file), 'utf8')) as { name: string }).name,
		)
	if (!names.some((name) => name !== name.toUpperCase()))
		throw new Error(`${DRAFT_SCHEMA_PROBE.content}: no entry name the transform changes`)
	const page = join(outDir, locale, DRAFT_SCHEMA_PROBE.page)
	expectBuilt(build(), "the packed demo before the edit of its draft's schema")
	const before = readFileSync(page, 'utf8')
	const missing = names.filter((name) => !before.includes(name))
	if (missing.length > 0)
		throw new Error(
			`${locale}/${DRAFT_SCHEMA_PROBE.page} lacks entries before the edit of the draft's schema: ${missing.join(', ')}`,
		)
	try {
		writeFileSync(
			draftFile,
			original.replace(DRAFT_SCHEMA_PROBE.field, DRAFT_SCHEMA_PROBE.transformed),
		)
		expectBuilt(build(), "the packed demo after the edit of its draft's schema")
		const html = readFileSync(page, 'utf8')
		const stale = names.filter((name) => !html.includes(name.toUpperCase()))
		if (stale.length > 0)
			throw new Error(
				`${locale}/${DRAFT_SCHEMA_PROBE.page} keeps entries parsed by the old schema of the draft after an edit of the schema alone: ${stale.join(', ')}`,
			)
	} finally {
		writeFileSync(draftFile, original)
	}
}

// a photo of the demo that no text, cover or slide names, and an article whose gallery draws it from
// an image set; the check below makes the photo a draft
export const DRAFT_PHOTO_PROBE = {
	album: 'coastal-light',
	photo: 'misty-stone-shore',
	article: 'after-the-shoot',
	imageSet: 'every-photo',
} as const
const PUBLISHED_STATUS = /^status: published$/m

// a published album with a draft photo builds without the photo: no locale has a page of it, the
// album's page shows the other photos and never mentions it, nor does the article, and the output
// names what the album and the article's gallery are shown without. The photo's file is restored
// whatever happens
export function assertBuildLeavesOutDraftPhoto(
	site: string,
	locales: readonly string[],
	build: () => BuildResult,
	outDir: string,
): void {
	const { album, photo, article, imageSet } = DRAFT_PHOTO_PROBE
	const albumFile = join('src', 'content', 'albums', `${album}.yaml`)
	const photoFile = join('src', 'content', 'photos', `${photo}.yaml`)
	const { coverId, photoIds, status } = parseYaml(
		readFileSync(join(site, albumFile), 'utf8'),
	) as { coverId: string; photoIds: string[]; status: string }
	if (status !== 'published') throw new Error(`${albumFile}: the album is not published`)
	if (!photoIds.includes(photo)) throw new Error(`${albumFile}: no photo "${photo}"`)
	if (coverId === photo) throw new Error(`${albumFile}: "${photo}" is the cover`)
	const original = readFileSync(join(site, photoFile), 'utf8')
	if (!PUBLISHED_STATUS.test(original))
		throw new Error(`${photoFile}: the photo is not published already`)
	let result: BuildResult
	try {
		writeFileSync(join(site, photoFile), original.replace(PUBLISHED_STATUS, 'status: draft'))
		result = build()
	} finally {
		writeFileSync(join(site, photoFile), original)
	}
	expectBuilt(result, `the packed demo with the draft photo "${photo}"`)
	const problems = htmlFiles(outDir)
		.filter((file) => file.split(sep).includes(photo))
		.map((file) => `dist has ${file}`)
	const albumsSegment = DEFAULT_ADDRESSES.albumsSegment
	// the page's HTML, empty when the build lacks the page
	const pageWithoutPhoto = (address: string): string => {
		const page = pageFileOf(address)
		if (!existsSync(join(outDir, page))) {
			problems.push(`dist lacks ${page}`)
			return ''
		}
		const html = readFileSync(join(outDir, page), 'utf8')
		if (html.includes(photo)) problems.push(`${page} mentions ${photo}`)
		return html
	}
	const outputLines = result.output.split('\n')
	for (const locale of locales) {
		const albumAddress = `/${locale}/${albumsSegment}/${album}/`
		const html = pageWithoutPhoto(albumAddress)
		for (const id of photoIds)
			if (id !== photo && !html.includes(`${albumAddress}${id}/`))
				problems.push(`${pageFileOf(albumAddress)} lacks ${id}`)
		const articleAddress = `/${locale}/articles/${article}/`
		pageWithoutPhoto(articleAddress)
		const warning = `Gallery on ${articleAddress}: image set "${imageSet}" is shown without its draft photos: ${photo}`
		if (!outputLines.includes(warning)) problems.push(`the output lacks the line "${warning}"`)
	}
	// the whole notice: a gallery that draws from the album names both too
	const notice = `published album "${album}" is built without its draft photos: ${photo}`
	if (!result.output.includes(notice)) problems.push(`the output lacks "${notice}"`)
	if (problems.length > 0)
		throw new Error(`the packed demo with a draft photo:\n  ${problems.join('\n  ')}`)
}

const MEDIA_URL = /\/media\/[^\s"'&,)]+/g
const PICTURE_SOURCES = ['avif', 'webp'].map(
	(format) => `<source type="image/${format}" srcset="/media/`,
)

const htmlFiles = (dist: string): string[] =>
	readdirSync(dist, { recursive: true, encoding: 'utf8' })
		.filter((file) => file.endsWith('.html'))
		.sort()

// album and photo pages render <picture> with AVIF and WebP sources served by the site, every image
// URL of every page is a file of the build, and the home page has a slider with every featured
// slide, not the fallback
export function assertDemoImages(
	dist: string,
	locales: readonly string[],
	albums: readonly DemoAlbum[],
	slides: number,
): void {
	const problems: string[] = []
	for (const page of localePages(locales, albumPages(albums))) {
		const html = readFileSync(join(dist, page), 'utf8')
		if (!html.includes('<picture')) problems.push(`${page} has no <picture>`)
		for (const source of PICTURE_SOURCES)
			if (!html.includes(source)) problems.push(`${page} lacks ${source}…`)
	}
	for (const page of localePages(locales, [''])) {
		const html = readFileSync(join(dist, page), 'utf8')
		if (!html.includes('hero-swiper') || html.includes('home-fallback'))
			problems.push(`${page} shows the fallback home page instead of the slider`)
		const rendered = html.split('class="swiper-slide"').length - 1
		if (rendered !== slides)
			problems.push(`${page} renders ${rendered} slides, featured/home.yaml has ${slides}`)
	}
	const missing = new Set<string>()
	for (const file of htmlFiles(dist))
		for (const [url] of readFileSync(join(dist, file), 'utf8').matchAll(MEDIA_URL))
			if (!existsSync(join(dist, url))) missing.add(url)
	if (missing.size > 0) problems.push(`dist lacks images: ${[...missing].sort().join(', ')}`)
	if (problems.length > 0) throw new Error(`demo images:\n  ${problems.join('\n  ')}`)
}

// what the core's own scripts run on, by the page of each locale that has it
const SCRIPTED_MARKUP: Readonly<Record<string, string>> = {
	'': '<div class="swiper-slide"',
	'contacts/': '<form class="contact-form"',
}

// no page of the build has an island, which would bring a UI framework to the browser, while the
// slides and the contact form are in the HTML
export function assertNoIslands(dist: string, locales: readonly string[]): void {
	const problems = htmlFiles(dist)
		.filter((file) => readFileSync(join(dist, file), 'utf8').includes('<astro-island'))
		.map((file) => `${file} has an astro-island`)
	for (const [segment, markup] of Object.entries(SCRIPTED_MARKUP))
		for (const page of localePages(locales, [segment]))
			if (!readFileSync(join(dist, page), 'utf8').includes(markup))
				problems.push(`${page} lacks ${markup}…`)
	if (problems.length > 0) throw new Error(`demo islands:\n  ${problems.join('\n  ')}`)
}

// an unknown token the theme check of the installed core must reject in a real build
export const BAD_THEME_TOKEN = '--color-acent'
export const BAD_THEME_ERROR = `src/theme/theme.css: unknown tokens: ${BAD_THEME_TOKEN}`

export type BuildResult = { status: number | null; output: string }

// adds the unknown token to the site's theme, builds, and restores the theme whatever happens; the
// build must fail and name the token, which proves the plugin runs on the installed package's modules
export function assertBuildRejectsBadTheme(site: string, build: () => BuildResult): void {
	const theme = join(site, 'src', 'theme', 'theme.css')
	const original = readFileSync(theme, 'utf8')
	writeFileSync(theme, `${original}\n:root {\n\t${BAD_THEME_TOKEN}: red;\n}\n`)
	let result: BuildResult
	try {
		result = build()
	} finally {
		writeFileSync(theme, original)
	}
	if (result.status === 0)
		throw new Error(`the packed demo built with ${BAD_THEME_TOKEN} in its theme`)
	if (!result.output.includes(BAD_THEME_ERROR))
		throw new Error(
			`the packed demo build with a bad theme failed without "${BAD_THEME_ERROR}":\n${result.output.slice(-2000)}`,
		)
}

// a replacement file for a point the core does not know: the gate of point names in the installed
// integration must reject it
export const UNKNOWN_POINT_FILE = join('src', 'overrides', 'footer.astro')
export const UNKNOWN_POINT_ERROR =
	'src/overrides/footer.astro: unknown replacement point "footer"; known: footer-copyright, logo'

// adds the file, builds, and removes it whatever happens; the build must fail and name the file
export function assertBuildRejectsUnknownPoint(site: string, build: () => BuildResult): void {
	const file = join(site, UNKNOWN_POINT_FILE)
	if (existsSync(file)) throw new Error(`${UNKNOWN_POINT_FILE} already exists in the packed demo`)
	mkdirSync(join(file, '..'), { recursive: true })
	writeFileSync(file, '<footer></footer>\n')
	let result: BuildResult
	try {
		result = build()
	} finally {
		rmSync(file)
	}
	if (result.status === 0)
		throw new Error(`the packed demo built with ${UNKNOWN_POINT_FILE}, an unknown point`)
	if (!result.output.includes(UNKNOWN_POINT_ERROR))
		throw new Error(
			`the packed demo build with an unknown point failed without "${UNKNOWN_POINT_ERROR}":\n${result.output.slice(-2000)}`,
		)
}

// the fields the core takes from site.yaml, set in astro.config the way a site of an older Astro
// setup has them: the integration must fail its setup on both in one error
export const ASTRO_CONFIG_FIELDS = `\tsite: 'https://example.com',\n\ti18n: { locales: ['en'], defaultLocale: 'en' },\n`
export const ASTRO_CONFIG_ERROR =
	'astro.config sets what the core takes from site.yaml: `site` from `origin`, `i18n` from `content.locales` (the first locale is the default one); remove them from astro.config'
const ASTRO_CONFIG_ANCHOR = '\tintegrations: [astrumScena()],\n'

// adds the fields to the site's astro.config, builds, and restores the config whatever happens
export function assertBuildRejectsAstroConfigFields(site: string, build: () => BuildResult): void {
	const config = join(site, 'astro.config.mjs')
	const original = readFileSync(config, 'utf8')
	if (!original.includes(ASTRO_CONFIG_ANCHOR))
		throw new Error(`astro.config.mjs of the packed demo has no ${ASTRO_CONFIG_ANCHOR.trim()}`)
	writeFileSync(
		config,
		original.replace(ASTRO_CONFIG_ANCHOR, `${ASTRO_CONFIG_FIELDS}${ASTRO_CONFIG_ANCHOR}`),
	)
	let result: BuildResult
	try {
		result = build()
	} finally {
		writeFileSync(config, original)
	}
	if (result.status === 0)
		throw new Error('the packed demo built with site and i18n in its astro.config')
	if (!result.output.includes(ASTRO_CONFIG_ERROR))
		throw new Error(
			`the packed demo build with site and i18n in astro.config failed without "${ASTRO_CONFIG_ERROR}":\n${result.output.slice(-2000)}`,
		)
}

// an inline module script in the site's logo: the build hook of the installed core must fail and
// name every page that renders the logo, which are the pages of the clean build carrying its mark
export const INLINE_MODULE_FILE = join('src', 'overrides', 'logo.astro')
export const INLINE_MODULE_SCRIPT =
	'\n<script type="module" is:inline>console.log(\'logo\')</script>\n'
export const INLINE_MODULE_ERROR = 'inline <script type="module"> on built pages'
export const LOGO_MARK = 'class="demo-mark'

// the pages the core's error lists: the indented lines after its first line, up to the first other
export function listedPages(output: string): Set<string> {
	const lines = output.slice(output.indexOf(INLINE_MODULE_ERROR)).split('\n').slice(1)
	const end = lines.findIndex((line) => !/^  \S+$/.test(line))
	return new Set((end < 0 ? lines : lines.slice(0, end)).map((line) => line.trim()))
}

export function assertBuildRejectsInlineModuleScript(
	site: string,
	cleanDist: string,
	build: () => BuildResult,
): void {
	const logoPages = htmlFiles(cleanDist).filter((page) =>
		readFileSync(join(cleanDist, page), 'utf8').includes(LOGO_MARK),
	)
	if (logoPages.length === 0) throw new Error(`no page of ${cleanDist} renders ${LOGO_MARK}`)
	const file = join(site, INLINE_MODULE_FILE)
	const original = readFileSync(file, 'utf8')
	writeFileSync(file, `${original}${INLINE_MODULE_SCRIPT}`)
	let result: BuildResult
	try {
		result = build()
	} finally {
		writeFileSync(file, original)
	}
	if (result.status === 0)
		throw new Error(
			`the packed demo built with an inline module script in ${INLINE_MODULE_FILE}`,
		)
	if (!result.output.includes(INLINE_MODULE_ERROR))
		throw new Error(
			`the packed demo build with an inline module script failed without "${INLINE_MODULE_ERROR}":\n${result.output.slice(-2000)}`,
		)
	const named = listedPages(result.output)
	const unnamed = logoPages.filter((page) => !named.has(page))
	if (unnamed.length > 0)
		throw new Error(
			`the packed demo build with an inline module script did not name:\n  ${unnamed.join('\n  ')}`,
		)
}

// the demo without the courses module: its section and menu item leave the config, written from the
// lock's effective config and resolved again, its moreDocs targets leave the documents and its keys
// leave the site dictionaries; the course content stays when `keepContent` is set. Everything is
// restored whatever `action` does
const COURSES_CONTENT = join('src', 'content', 'courses')
const DOCUMENT_DIRS = [join('src', 'content', 'pages'), join('src', 'content', 'articles')]
const DICTIONARY_DIR = join('src', 'i18n')
const COURSE_TARGET = /\n[ \t]*- kind: course\n[ \t]*slug: [a-z0-9-]+/g
const COURSE_KEY = /^courses\.[\w.]+:.*\n/gm

export function withoutCoursesModule<T>(
	site: string,
	{ keepContent }: { keepContent: boolean },
	action: () => T,
): T {
	// the root config files resolve rewrites, and every document that may target a course
	const rootFiles = readdirSync(site).filter((file) => /\.ya?ml$/.test(file))
	const documents = DOCUMENT_DIRS.flatMap((dir) =>
		existsSync(join(site, dir))
			? readdirSync(join(site, dir))
					.filter((file) => /\.mdx?$/.test(file))
					.map((file) => join(dir, file))
			: [],
	)
	const dictionaries = existsSync(join(site, DICTIONARY_DIR))
		? readdirSync(join(site, DICTIONARY_DIR))
				.filter((file) => /\.ya?ml$/.test(file))
				.map((file) => join(DICTIONARY_DIR, file))
		: []
	const saved = new Map(
		[...rootFiles, ...documents, ...dictionaries].map((file) => [
			file,
			readFileSync(join(site, file), 'utf8'),
		]),
	)
	const content = join(site, COURSES_CONTENT)
	const aside = `${site}-courses-aside`
	try {
		const config = loadSiteConfig(site)
		const { courses: _courses, ...modules } = config.modules
		void _courses
		writeSiteFiles(site, {
			...config,
			modules,
			menu: {
				...config.menu,
				items: config.menu.items.filter((item) => item.segment !== 'courses'),
			},
		})
		for (const file of documents)
			writeFileSync(join(site, file), saved.get(file)!.replace(COURSE_TARGET, ''))
		for (const file of dictionaries)
			writeFileSync(join(site, file), saved.get(file)!.replace(COURSE_KEY, ''))
		if (!keepContent) renameSync(content, aside)
		return action()
	} finally {
		if (existsSync(aside)) renameSync(aside, content)
		for (const [file, text] of saved) writeFileSync(join(site, file), text)
	}
}

export const DISABLED_MODULE_CONTENT_ERROR =
	'src/content/courses: content of module "courses", which is not enabled in site.yaml (modules.courses)'

// the course content left in a site that disabled the module must fail the build, naming it
export function assertBuildRejectsDisabledModuleContent(
	site: string,
	build: () => BuildResult,
): void {
	const result = withoutCoursesModule(site, { keepContent: true }, build)
	if (result.status === 0)
		throw new Error('the packed demo built with course content while the module was disabled')
	if (!result.output.includes(DISABLED_MODULE_CONTENT_ERROR))
		throw new Error(
			`the packed demo build with course content of a disabled module failed without "${DISABLED_MODULE_CONTENT_ERROR}":\n${result.output.slice(-2000)}`,
		)
}

// a page in every demo locale whose slug is the route segment of the enabled courses module: the
// collision gate of the installed integration must reject it rather than let the route shadow it
export const SLUG_COLLISION_PAGE = 'slug-collision'
export const SLUG_COLLISION_ERROR = `page "${SLUG_COLLISION_PAGE}": slug "courses" is the route segment of module "courses"`

export function assertBuildRejectsSlugCollision(site: string, build: () => BuildResult): void {
	const pages = join(site, 'src', 'content', 'pages')
	const files = loadSiteSection(site, 'content').locales.map((locale) => ({
		file: join(pages, `${SLUG_COLLISION_PAGE}.${locale}.md`),
		text: [
			'---',
			`translationKey: ${SLUG_COLLISION_PAGE}`,
			`locale: ${locale}`,
			'slug: courses',
			'title: Courses',
			'status: published',
			'---',
			'',
			'A page the courses module would shadow.',
			'',
		].join('\n'),
	}))
	for (const { file } of files)
		if (existsSync(file)) throw new Error(`${file} already exists in the packed demo`)
	let result: BuildResult
	try {
		for (const { file, text } of files) writeFileSync(file, text)
		result = build()
	} finally {
		for (const { file } of files) rmSync(file, { force: true })
	}
	if (result.status === 0)
		throw new Error('the packed demo built with a page whose slug is the courses segment')
	if (!result.output.includes(SLUG_COLLISION_ERROR))
		throw new Error(
			`the packed demo build with a slug collision failed without "${SLUG_COLLISION_ERROR}":\n${result.output.slice(-2000)}`,
		)
}

// a site without the module has no course page and no course URL in its sitemap
export function assertNoCourses(dist: string, locales: readonly string[]): void {
	const problems = locales
		.map((locale) => join(locale, 'courses'))
		.filter((dir) => existsSync(join(dist, dir)))
		.map((dir) => `dist has ${dir}/`)
	for (const file of readdirSync(dist).filter((name) => /^sitemap.*\.xml$/.test(name)))
		if (readFileSync(join(dist, file), 'utf8').includes('/courses/'))
			problems.push(`${file} lists a /courses/ URL`)
	if (problems.length > 0)
		throw new Error(`the packed demo without the courses module:\n  ${problems.join('\n  ')}`)
}

// the demo on one locale the core ships no dictionary for, `de`, made of its Russian: a localized value
// is an object whose every key is a locale of the site, and it keeps the Russian text under `de`, in
// the config (written from the lock's effective config and resolved again) and in the YAML content;
// the Russian documents become the German ones, with the fields only a reference document has taken
// from the English, and the other documents and dictionaries leave the site. The German dictionary
// is the core's, the modules' and the drafts' Russian under the demo's own Russian texts, with the name
// of the language, which the core does not have. Everything is restored whatever `action` does
export const ONE_LOCALE = 'de'
export const ONE_LOCALE_NAME = 'Deutsch'

// the demo's one translation, which the German is made of
export function translationLocale(content: {
	locales: readonly string[]
	referenceLocale: string
}) {
	const translations = content.locales.filter((locale) => locale !== content.referenceLocale)
	if (translations.length !== 1)
		throw new Error(`the demo has ${translations.length} translations, expected one`)
	return translations[0]!
}

const CONTENT_DIR = join('src', 'content')

const isLocalized = (value: object, locales: readonly string[]): boolean => {
	const keys = Object.keys(value)
	return keys.length > 0 && keys.every((key) => locales.includes(key))
}

export function keepLocale(
	value: unknown,
	locales: readonly string[],
	keep: string,
	as: string = keep,
): unknown {
	if (Array.isArray(value)) return value.map((item) => keepLocale(item, locales, keep, as))
	if (!value || typeof value !== 'object') return value
	if (isLocalized(value, locales))
		return Object.hasOwn(value, keep) ? { [as]: (value as Record<string, unknown>)[keep] } : {}
	return Object.fromEntries(
		Object.entries(value).map(([key, item]) => [key, keepLocale(item, locales, keep, as)]),
	)
}

const filesUnder = (site: string, dir: string): string[] =>
	existsSync(join(site, dir))
		? readdirSync(join(site, dir), { recursive: true, encoding: 'utf8' })
				.map((file) => join(dir, file))
				.filter((file) => isFile(join(site, file)))
				.sort()
		: []

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/

const frontmatterOf = (text: string): Record<string, unknown> =>
	(parseYaml(FRONTMATTER.exec(text)?.[1] ?? '') as Record<string, unknown> | null) ?? {}

// a translation made the reference document of `locale`: its own fields over the reference's, without
// the marker only a translation has
export function asReferenceDocument(
	translation: string,
	reference: string | undefined,
	locale: string,
): string {
	const match = FRONTMATTER.exec(translation)
	if (!match) throw new Error('a localized document without frontmatter')
	const own = frontmatterOf(translation)
	const data: Record<string, unknown> = {
		...(reference === undefined ? {} : frontmatterOf(reference)),
		...own,
		...(own.locale === undefined ? {} : { locale }),
	}
	delete data.translatedFromDigest
	return `---\n${stringifyYaml(data)}---\n${translation.slice(match[0].length)}`
}

// the one-locale builds: the album section renamed in both, the locale in the addresses and without it.
// The demo itself is the default; the pair left, no prefix with `portfolio`, is in the core's unit tests
export const ONE_LOCALE_ADDRESSES = {
	prefixed: { localePrefix: true, albumsSegment: 'albums' },
	root: { localePrefix: false, albumsSegment: 'albums' },
} as const satisfies Record<string, Addresses>

// a page of the demo's default addresses at its address in the one-locale site
export function oneLocaleRoute(route: string, demo: SiteRoutes, addresses: Addresses): string {
	const locale = demo.localeOf(route)
	if (locale === undefined) return route
	const [section, ...rest] = route.slice(demo.path(locale).length).split('/').filter(Boolean)
	const segment = section === demo.albumsSegment ? addresses.albumsSegment : section
	return buildRoutes([ONE_LOCALE], addresses).path(
		ONE_LOCALE,
		...(segment === undefined ? [] : [segment]),
		...rest,
	)
}

export function withOneLocale<T>(
	site: string,
	drafts: readonly ModuleManifest[],
	addresses: Addresses,
	action: () => T,
): T {
	const restore = makeOneLocale(site, drafts, addresses)
	try {
		return action()
	} finally {
		restore()
	}
}

// turns the demo into a site of ONE_LOCALE with these addresses and returns what turns it back; a
// failure on the way turns it back itself
export function makeOneLocale(
	site: string,
	drafts: readonly ModuleManifest[],
	addresses: Addresses,
): () => void {
	const content = loadSiteSection(site, 'content')
	const { locales, referenceLocale, catalog } = content
	const translation = translationLocale(content)
	const documentOf = (locale: string) => new RegExp(`\\.${locale}(\\.mdx?)$`)
	const contentFiles = filesUnder(site, CONTENT_DIR)
	const yamlFiles = contentFiles.filter((file) => YAML_FILE.test(file))
	const documents = contentFiles.filter((file) =>
		locales.some((locale) => documentOf(locale).test(file)),
	)
	const dictionaries = locales
		.map((locale) => join(DICTIONARY_DIR, `${locale}.yaml`))
		.filter((file) => isFile(join(site, file)))
	// each German document with the Russian it is made of and the reference document of the demo
	const created = documents
		.filter((file) => documentOf(translation).test(file))
		.map((file) => ({
			file: file.replace(documentOf(translation), `.${ONE_LOCALE}$1`),
			from: file,
			reference: file.replace(documentOf(translation), `.${referenceLocale}$1`),
		}))
	const dictionaryFile = join(DICTIONARY_DIR, `${ONE_LOCALE}.yaml`)
	const rootFiles = readdirSync(site).filter((file) => YAML_FILE.test(file))
	// the findings of an earlier check, about the demo's own reference documents
	const factcheck = [FACTCHECK_RELATIVE_PATH, FACTCHECK_REVIEW_RELATIVE_PATH].filter((file) =>
		isFile(join(site, file)),
	)
	const saved = new Map(
		[...rootFiles, ...yamlFiles, ...documents, ...dictionaries, ...factcheck].map((file) => [
			file,
			readFileSync(join(site, file), 'utf8'),
		]),
	)
	const relocalized = (value: unknown): unknown =>
		keepLocale(value, locales, translation, ONE_LOCALE)
	const source = join(DICTIONARY_DIR, `${translation}.yaml`)
	const demo = loadSiteConfig(site)
	const demoRoutes = siteRoutes(demo)
	const moved = (route: string) => oneLocaleRoute(route, demoRoutes, addresses)
	// site.yaml as the demo writes it, without the defaults the lock spells out
	const written = relocalized(parseYaml(saved.get(SITE_CONFIG_PATH)!)) as Pick<
		SiteConfig,
		'content' | 'menu'
	>
	const dictionary = {
		...coreDictionaries([...enabledModules(demo), ...drafts])[translation],
		...(saved.has(source) ? (parseYaml(saved.get(source)!) as Record<string, unknown>) : {}),
		schemaVersion: 1,
		[languageKey(ONE_LOCALE)]: ONE_LOCALE_NAME,
	}
	const restore = () => {
		for (const file of [...created.map(({ file }) => file), dictionaryFile])
			rmSync(join(site, file), { force: true })
		for (const [file, text] of saved) writeFileSync(join(site, file), text)
	}
	try {
		writeSiteFiles(site, {
			...written,
			// a key that repeats a default fails `check config-defaults`
			addresses: Object.fromEntries(
				Object.entries(addresses).filter(
					([key, value]) => DEFAULT_ADDRESSES[key as keyof Addresses] !== value,
				),
			),
			menu: {
				...written.menu,
				items: written.menu.items.map((item) =>
					item.segment === demo.addresses.albumsSegment
						? { ...item, segment: addresses.albumsSegment }
						: item,
				),
			},
			content: {
				...written.content,
				locales: [ONE_LOCALE],
				referenceLocale: ONE_LOCALE,
				catalog: { [ONE_LOCALE]: catalog[translation]! },
			},
		})
		for (const file of yamlFiles)
			writeFileSync(join(site, file), stringifyYaml(relocalized(parseYaml(saved.get(file)!))))
		for (const file of [...documents, ...dictionaries, ...factcheck]) rmSync(join(site, file))
		for (const { file, from, reference } of created)
			writeFileSync(
				join(site, file),
				asReferenceDocument(saved.get(from)!, saved.get(reference), ONE_LOCALE),
			)
		writeFileSync(join(site, dictionaryFile), stringifyYaml(dictionary))
		movePageFiles(site, moved)
		return restore
	} catch (error) {
		restore()
		throw error
	}
}

// the routes of the page budget and of Lighthouse at their new addresses, once each: the pages of two
// locales fall together
function movePageFiles(site: string, moved: (route: string) => string): void {
	const seen = new Set<string>()
	const first = (route: string) => !seen.has(route) && seen.add(route)
	const edit = <T>(file: string, change: (data: T) => T) => {
		const target = join(site, file)
		writeFileSync(target, stringifyYaml(change(parseYaml(readFileSync(target, 'utf8')) as T)))
	}
	edit<{ pages: { route: string }[] }>(PAGE_BUDGET_PATH, (budget) => ({
		...budget,
		pages: budget.pages
			.map((page) => ({ ...page, route: moved(page.route) }))
			.filter(({ route }) => first(route)),
	}))
	seen.clear()
	edit<{ groups: string[][] }>(LIGHTHOUSE_PATH, (lighthouse) => ({
		...lighthouse,
		groups: lighthouse.groups
			.map((group) => group.map(moved).filter(first))
			.filter((group) => group.length > 0),
	}))
}

export const TRANSLATIONS_METRIC = 'site-status__tone-translations'

const RIGHTS_PAGE = join('rights', 'index.html')

// the one-locale build has every page of its locale, no directory of the demo's locales, no hreflang
// anywhere, no translation freshness on /status/, the site's name of its language on /rights/ and the
// page of every draft; `site` is the restored demo, whose locales the build must lack. Without the locale
// prefix the build has no directory of its own locale either
export function assertOneLocaleBuild(
	dist: string,
	site: string,
	drafts: readonly Pick<ModuleManifest, 'id' | 'segments'>[],
	addresses: Addresses,
): void {
	assertDraftPages(dist, [ONE_LOCALE], drafts, addresses)
	const { locales } = loadSiteSection(site, 'content')
	const problems = expectedDemoPages([ONE_LOCALE], loadDemoAlbums(site), addresses)
		.filter((page) => !existsSync(join(dist, page)))
		.map((page) => `dist lacks ${page}`)
	for (const locale of [...locales, ...(addresses.localePrefix ? [] : [ONE_LOCALE])])
		if (existsSync(join(dist, locale))) problems.push(`dist has ${locale}/`)
	for (const file of htmlFiles(dist))
		if (/\shreflang=/.test(readFileSync(join(dist, file), 'utf8')))
			problems.push(`${file} has an hreflang attribute`)
	const status = join(dist, 'status', 'index.html')
	if (existsSync(status) && readFileSync(status, 'utf8').includes(TRANSLATIONS_METRIC))
		problems.push(`status/index.html shows ${TRANSLATIONS_METRIC}`)
	const rights = join(dist, RIGHTS_PAGE)
	if (existsSync(rights) && !readFileSync(rights, 'utf8').includes(`>${ONE_LOCALE_NAME}<`))
		problems.push(`${RIGHTS_PAGE} does not name the language "${ONE_LOCALE_NAME}"`)
	if (problems.length > 0)
		throw new Error(`the packed demo with one locale:\n  ${problems.join('\n  ')}`)
}

// the package script of the demo that runs every gate of the site through the core's bin
export const SITE_GATES_SCRIPT = 'check:site'

export type ScriptRunner = (site: string, script: string) => BuildResult

// the installed core links its bin into the site, and the site's own package script runs every gate
// with it from node_modules, as a thin site does: the gates scan the core's sources under
// node_modules, never the workspace
export function assertSiteGates(site: string, runScript: ScriptRunner): void {
	if (!existsSync(siteCoreBin(site)))
		throw new Error(`the installed ${CORE} links no ${BIN} bin into node_modules/.bin`)
	const { scripts } = JSON.parse(readFileSync(join(site, 'package.json'), 'utf8')) as {
		scripts?: Record<string, string>
	}
	if (scripts?.[SITE_GATES_SCRIPT] !== `${BIN} check`)
		throw new Error(`the demo's ${SITE_GATES_SCRIPT} script is not "${BIN} check"`)
	const result = runScript(site, SITE_GATES_SCRIPT)
	if (result.status !== 0)
		throw new Error(`${BIN} check failed in the packed demo:\n${result.output.slice(-2000)}`)
	const problems = GATES.filter((gate) => !result.output.includes(`check ${gate} OK`)).map(
		(gate) => `check ${gate} reported no OK`,
	)
	if (!result.output.includes('check color-literals OK (node_modules/'))
		problems.push(`${BIN} check did not scan the core sources under node_modules`)
	if (problems.length > 0)
		throw new Error(`${BIN} check in the packed demo:\n  ${problems.join('\n  ')}`)
}

// the format and Markdown steps of the gates job of site.yml: the site's own scripts, which init writes
export const SITE_FORMAT_SCRIPTS = ['format:check', 'lint:md'] as const

export function assertSiteFormatScripts(
	site: string,
	runScript: (site: string, script: string) => BuildResult,
	where: string,
): void {
	for (const script of SITE_FORMAT_SCRIPTS) {
		const result = runScript(site, script)
		if (result.status !== 0)
			throw new Error(`pnpm run ${script} failed in ${where}:\n${result.output.slice(-2000)}`)
	}
}

export type BinRunner = (
	site: string,
	args: readonly string[],
	env: Readonly<Record<string, string>>,
) => BuildResult

export const CORE_VERSION_PROBE = join('.github', 'workflows', 'core-version-probe.yml')
const PROBE_SHA = '0'.repeat(40)

// a version other than the installed one, for the probe the gate must reject
const foreignVersion = (version: string): string => {
	const [major, minor] = version.split('.')
	return `${major}.${Number(minor) + 1}.0`
}

export const coreVersionProbe = (repository: string, version: string, sha: string): string =>
	[
		'on: push',
		'jobs:',
		'  site:',
		`    uses: ${repository}/.github/workflows/site.yml@${sha} # v${version}`,
		'',
	].join('\n')

// the version, `<owner>/<repo>` and commit of the installed core, as the gate reads them from it
function installedRepository(site: string): {
	repository: string
	version: string
	commit: string
} {
	const root = join(site, 'node_modules', ...CORE.split('/'))
	const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
		version: string
		repository?: { url?: string }
	}
	const repository = /github\.com[/:](.+?)(?:\.git)?$/.exec(manifest.repository?.url ?? '')?.[1]
	if (!repository) throw new Error(`the installed ${CORE} names no GitHub repository`)
	const commit = readFileSync(join(root, 'dist', 'build-commit'), 'utf8').trim()
	return { repository, version: manifest.version, commit }
}

// in CI, with the core installed from the tarball, the gate passes a site workflow that runs site.yml
// of the installed version and commit and fails one whose comment or commit is another
export function assertCoreVersionGate(site: string, runBin: BinRunner): void {
	const { repository, version, commit } = installedRepository(site)
	const ci = { CI: 'true' }
	const probe = join(site, CORE_VERSION_PROBE)
	if (existsSync(join(site, '.github')))
		throw new Error('.github already exists in the packed demo')
	const withWorkflow = (probeVersion: string, sha = commit) => {
		mkdirSync(join(site, '.github', 'workflows'), { recursive: true })
		writeFileSync(probe, coreVersionProbe(repository, probeVersion, sha))
		try {
			return runBin(site, ['check', 'core-version'], ci)
		} finally {
			rmSync(join(site, '.github'), { recursive: true, force: true })
		}
	}
	const problems: string[] = []
	const bare = runBin(site, ['check', 'core-version'], ci)
	if (bare.status !== 0 || !bare.output.includes('check core-version OK'))
		problems.push(`check core-version failed in CI on the installed tarball:\n${bare.output}`)
	const current = withWorkflow(version)
	if (current.status !== 0 || !current.output.includes('the workflows run site.yml'))
		problems.push(`check core-version failed on site.yml # v${version}:\n${current.output}`)
	const other = foreignVersion(version)
	const stale = withWorkflow(other)
	if (
		stale.status !== 1 ||
		!stale.output.includes(`names v${other}, the installed core is ${version}`)
	)
		problems.push(`check core-version did not reject site.yml # v${other}:\n${stale.output}`)
	const moved = withWorkflow(version, PROBE_SHA)
	if (moved.status !== 1 || !moved.output.includes(`pin ${commit}`))
		problems.push(`check core-version did not reject another commit:\n${moved.output}`)
	if (problems.length > 0)
		throw new Error(`${BIN} check core-version in the packed demo:\n  ${problems.join('\n  ')}`)
}

const S3_PACKAGE = '@aws-sdk/client-s3'
const DUMMY_R2_ENV = Object.fromEntries(R2_ENV_VARS.map((name) => [name, 'packed-demo-dummy']))

// the installed bin lists the image commands, and the site, which has no optional S3 SDK, still runs
// every gate while a bucket command fails asking for it: the dummy credentials reach no bucket, since
// the SDK is loaded before any request. `prune` because the demo serves its derivatives itself, which
// sync and check-live reject before opening the bucket
export function assertImageCommands(site: string, runBin: BinRunner): void {
	if (existsSync(join(site, 'node_modules', ...S3_PACKAGE.split('/'))))
		throw new Error(`the packed demo installs ${S3_PACKAGE}, an optional peer it must not get`)
	const problems: string[] = []
	const help = runBin(site, ['images', '--help'], {})
	if (help.status !== 0) problems.push(`${BIN} images --help exited with ${help.status}`)
	for (const { name } of IMAGE_COMMANDS)
		if (!help.output.includes(`  ${name} `))
			problems.push(`${BIN} images --help lists no ${name}`)
	const prune = runBin(site, ['images', 'prune'], DUMMY_R2_ENV)
	if (prune.status !== 1 || !prune.output.includes(`the bucket commands need ${S3_PACKAGE}`))
		problems.push(
			`${BIN} images prune without ${S3_PACKAGE} did not ask to install it:\n${prune.output.slice(-1000)}`,
		)
	if (problems.length > 0)
		throw new Error(`the image commands in the packed demo:\n  ${problems.join('\n  ')}`)
}

const TRANSLATION_MARKER_CHECK = ['content', 'translation-marker', 'check'] as const

// the installed bin reads the documents of the site and reports their translation markers; the
// report is advisory, so it exits 0 whatever it finds
export function assertContentCommands(site: string, runBin: BinRunner): void {
	const command = `${BIN} ${TRANSLATION_MARKER_CHECK.join(' ')}`
	const result = runBin(site, TRANSLATION_MARKER_CHECK, {})
	if (result.status !== 0)
		throw new Error(
			`${command} exited with ${result.status} in the packed demo:\n${result.output.slice(-2000)}`,
		)
	if (!/content translation-marker check — [1-9]\d* pairs/.test(result.output))
		throw new Error(`${command} in the packed demo reported no pairs:\n${result.output}`)
}

const FACTCHECK_RUNS = [
	['content', 'factcheck', 'extract'],
	['content', 'factcheck', 'review'],
	['check', 'factcheck'],
] as const

// the installed bin writes a fact-check ledger and its packet with the prettier the site resolves,
// and its gate then passes on them in the temp site
export function assertFactcheckCommands(site: string, runBin: BinRunner): void {
	for (const args of FACTCHECK_RUNS) {
		const result = runBin(site, args, {})
		if (result.status !== 0)
			throw new Error(
				`${BIN} ${args.join(' ')} exited with ${result.status} in the packed demo:\n${result.output.slice(-2000)}`,
			)
		if (args[0] === 'check' && !/^check factcheck OK$/m.test(result.output))
			throw new Error(
				`${BIN} check factcheck in the packed demo did not check a ledger:\n${result.output}`,
			)
	}
}

export const CORE_WRITER_RUNS = [
	['config', 'resolve'],
	['images', 'public-init'],
	['content', 'factcheck', 'review'],
] as const

// the files the core's commands write into the site, by their path from its root: each of the fixed
// ones must be there
export const CORE_FIXED_FILES = [
	SITE_LOCK_PATH,
	IMAGES_PUBLIC_RELATIVE_PATH,
	FACTCHECK_RELATIVE_PATH,
	FACTCHECK_REVIEW_RELATIVE_PATH,
	AGENTS_FILE,
]

// the core's files with pnpm's lockfile, which the preset also leaves as it is
export const coreWrittenFiles = (site: string): string[] => [
	...CORE_FIXED_FILES,
	'pnpm-lock.yaml',
	...[...SKILL_ROOTS, ...Object.values(AGENT_ROOTS)].flatMap((root) => filesUnder(site, root)),
]

const fileHash = (file: string): string =>
	existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : 'missing'

// the site's Prettier on the core's preset passes on what the core's commands wrote, `--write` leaves
// their bytes as they are, and every gate still passes on them. The copied public image config is
// removed first, so the step proves its writer
export function assertCoreFilesSurviveFormatter(
	site: string,
	runBin: BinRunner,
	runTool: ToolRunner,
): void {
	rmSync(join(site, IMAGES_PUBLIC_RELATIVE_PATH), { force: true })
	for (const args of CORE_WRITER_RUNS) {
		const result = runBin(site, args, {})
		if (result.status !== 0)
			throw new Error(
				`${BIN} ${args.join(' ')} exited with ${result.status} in the packed demo:\n${result.output.slice(-2000)}`,
			)
	}
	const missing = CORE_FIXED_FILES.filter((file) => !existsSync(join(site, file)))
	if (missing.length > 0)
		throw new Error(`the core wrote no ${missing.join(', ')} in the packed demo`)
	const checked = runTool(site, 'prettier', ['--check', '.'])
	if (checked.status !== 0)
		throw new Error(
			`the site's Prettier --check failed on the packed demo:\n${checked.output.slice(-2000)}`,
		)
	const files = coreWrittenFiles(site)
	const before = files.map((file) => fileHash(join(site, file)))
	const written = runTool(site, 'prettier', ['--write', '.'])
	if (written.status !== 0)
		throw new Error(
			`the site's Prettier --write failed on the packed demo:\n${written.output.slice(-2000)}`,
		)
	const changed = files.filter((file, index) => fileHash(join(site, file)) !== before[index])
	if (changed.length > 0)
		throw new Error(
			`the site's Prettier --write changed files the core wrote:\n  ${changed.join('\n  ')}`,
		)
	const gates = runBin(site, ['check'], {})
	if (gates.status !== 0)
		throw new Error(
			`${BIN} check failed after the site's Prettier --write:\n${gates.output.slice(-2000)}`,
		)
}

export const BUILT_PROBE = join('dist', 'index.html')

// the site's .gitignore keeps the build output out of its Prettier
export function assertBuildIgnoredByFormatter(site: string, runTool: ToolRunner): void {
	const result = runTool(site, 'prettier', ['--file-info', BUILT_PROBE])
	let ignored: unknown
	try {
		ignored = (JSON.parse(result.output) as { ignored?: unknown }).ignored
	} catch {
		ignored = undefined
	}
	if (result.status !== 0 || ignored !== true)
		throw new Error(
			`the site's Prettier does not ignore ${BUILT_PROBE}:\n${result.output.slice(-1000)}`,
		)
}

// the dev dependencies a site adds for the core's presets: ESLint and the optional peers of its style,
// Prettier with its Astro plugin and markdownlint, at the versions this repository lints with
export const SITE_LINT_PACKAGES = [
	'eslint',
	'typescript-eslint',
	'eslint-plugin-simple-import-sort',
	'prettier',
	'prettier-plugin-astro',
	'markdownlint-cli2',
]

export function siteLintDevDependencies(rootManifest: {
	devDependencies?: Record<string, string>
}): Record<string, string> {
	return Object.fromEntries(
		SITE_LINT_PACKAGES.map((name) => {
			const version = rootManifest.devDependencies?.[name]
			if (!version) throw new Error(`the root package.json has no devDependency ${name}`)
			return [name, version]
		}),
	)
}

export const AGENTS_BLOCK_MARKERS = ['<!-- astrum-scena:begin -->', '<!-- astrum-scena:end -->']
export const INSTALLED_CONFIGS = ['eslint.config.mjs', 'prettier.config.mjs', '.markdownlint.json']

// the installed bin puts the core's skills, agents, AGENTS.md block and preset configs into the site,
// a second run changes nothing, and the gate `skills` passes on them
export function assertInstall(site: string, runBin: BinRunner): void {
	const problems: string[] = []
	const first = runBin(site, ['install'], {})
	if (first.status !== 0)
		throw new Error(`${BIN} install failed in the packed demo:\n${first.output.slice(-2000)}`)
	const second = runBin(site, ['install'], {})
	if (second.status !== 0 || !/; 0 written,/.test(second.output))
		problems.push(`a second ${BIN} install wrote files:\n${second.output.slice(-1000)}`)
	const check = runBin(site, ['check', 'skills'], {})
	if (check.status !== 0 || !/check skills OK \([1-9]\d* skills, /.test(check.output))
		problems.push(`${BIN} check skills did not pass on the installed skills:\n${check.output}`)
	const agents = join(site, 'AGENTS.md')
	const text = existsSync(agents) ? readFileSync(agents, 'utf8') : ''
	for (const marker of AGENTS_BLOCK_MARKERS)
		if (!text.includes(marker)) problems.push(`AGENTS.md lacks ${marker}`)
	for (const file of INSTALLED_CONFIGS)
		if (!existsSync(join(site, file))) problems.push(`${BIN} install wrote no ${file}`)
	if (stampVersion(readIfFile(join(site, HOOK_FILE))) === undefined)
		problems.push(`${BIN} install wrote no stamped ${HOOK_FILE}`)
	if (problems.length > 0)
		throw new Error(`${BIN} install in the packed demo:\n  ${problems.join('\n  ')}`)
}

// the site a new owner starts from the tarball
export const INIT_SITE = 'init-site'
// pnpm add exits with this code on the build scripts it ignored, naming esbuild's, until the owner
// approves it, as getting started says; init allows the others
export const IGNORED_BUILDS = 'ERR_PNPM_IGNORED_BUILDS'

export type PnpmRunner = (
	cwd: string,
	args: readonly string[],
	env?: Readonly<Record<string, string>>,
) => BuildResult
export type InitSiteRunners = { pnpm: PnpmRunner; build: (site: string) => BuildResult }

// the `pnpm add` the README gives a new site: the core from its tarball and the peers at the demo's
// ranges, every one pinned exactly
export function initSiteAddArgs(tarball: string, demo: SiteManifest): string[] {
	const peers = SITE_PEERS.map((name) => {
		const range = demo.dependencies[name]
		if (range === undefined) throw new Error(`the demo does not depend on ${name}`)
		return `${name}@${range}`
	})
	return ['add', '--save-exact', `./${tarball}`, ...peers]
}

const PACKAGE_MANAGER = /^pnpm@\d+\.\d+\.\d+/
export const EXEC_BEFORE_APPROVAL_ARGS = ['exec', BIN, '--help']
const FONT_FILE = /\.woff2$/
const TEMPLATE_FONTS = join('templates', 'site', 'public', 'fonts', 'ubuntu')

// the gate a site from init fails until a build has measured its pages, and the command that records
// them
export const BUDGET_GATE = 'page-budget'
export const BUDGET_WRITE_ARGS = [BIN, 'dist', 'budget', '--write'] as const
const BUDGET_WRITE = BUDGET_WRITE_ARGS.join(' ')

// a new site as its owner starts it: a directory with a package.json and nothing else, `pnpm add` of
// the core and its peers, `pnpm exec astrum-scena --help` before the approval of esbuild, as the
// guides promise, `pnpm exec astrum-scena init`, `pnpm install`, which updates the lockfile for the
// devDependencies init adds as on the owner's machine, not frozen as pnpm installs under CI, then
// `pnpm check:site` with CI=true, which fails only on the page budget no build has measured yet,
// `astro build`, `astrum-scena dist budget --write`, `astrum-scena dist check` and `pnpm check:site`
// again, with no edit between them. The installed core records
// `commit`, the commit it was built from; init writes the site's packageManager, a workflow that runs
// site.yml of that commit and the contact wrappers, and the build serves the service pages, the
// privacy page the form and the footer link to, the not-found pages of the site's locales and the
// skeleton's fonts
export function assertInitSite(
	site: string,
	tarball: string,
	demo: SiteManifest,
	commit: string,
	runners: InitSiteRunners,
): void {
	const step = (what: string, result: BuildResult, ok = result.status === 0) => {
		if (!ok) throw new Error(`${what} in the site from init:\n${result.output.slice(-2000)}`)
		return result
	}
	const added = runners.pnpm(site, initSiteAddArgs(tarball, demo))
	if (added.status === 0)
		throw new Error(
			`pnpm add exited with 0 in the site from init, not with ${IGNORED_BUILDS} as getting started says:\n${added.output.slice(-2000)}`,
		)
	step(
		'pnpm add',
		added,
		added.output.includes(IGNORED_BUILDS) && added.output.includes('esbuild'),
	)
	const installed = join(site, 'node_modules', ...CORE.split('/'))
	const recorded = readIfFile(join(installed, BUILD_COMMIT_FILE))?.trim()
	if (recorded !== commit)
		throw new Error(
			`the packed ${CORE} records ${recorded ?? 'no'} ${BUILD_COMMIT_FILE}, not the commit ${commit} it was built from`,
		)
	step(
		`pnpm ${EXEC_BEFORE_APPROVAL_ARGS.join(' ')} before pnpm ${APPROVE_BUILDS_ARGS.join(' ')}, which the guides say works,`,
		runners.pnpm(site, EXEC_BEFORE_APPROVAL_ARGS),
	)
	step(`pnpm ${APPROVE_BUILDS_ARGS.join(' ')}`, runners.pnpm(site, APPROVE_BUILDS_ARGS))
	const init = step(`${BIN} init`, runners.pnpm(site, ['exec', BIN, 'init']))
	if (init.output.includes('init WARN'))
		throw new Error(`${BIN} init warned in the site from init:\n${init.output.slice(-2000)}`)
	const { packageManager } = JSON.parse(readFileSync(join(site, 'package.json'), 'utf8')) as {
		packageManager?: string
	}
	if (!PACKAGE_MANAGER.test(packageManager ?? ''))
		throw new Error(
			`${BIN} init wrote no pnpm packageManager into package.json: ${packageManager}`,
		)
	const { repository, version } = installedRepository(site)
	const expected = `${repository}/.github/workflows/site.yml@${commit} # v${version}`
	const uses = (readIfFile(join(site, CI_WORKFLOW)) ?? '')
		.split('\n')
		.map((line) => /^\s*uses:\s*(.*?)\s*$/.exec(line)?.[1])
		.filter((value) => value !== undefined)
	if (uses.length !== 1 || uses[0] !== expected)
		throw new Error(
			`${CI_WORKFLOW} of the site from init runs ${uses.join(', ') || 'nothing'}, not ${expected}`,
		)
	const wrappers = CONTACT_WRAPPERS.filter((file) => !existsSync(join(site, file)))
	if (wrappers.length > 0)
		throw new Error(`${BIN} init wrote no contact wrapper ${wrappers.join(', ')}`)
	step('pnpm install', runners.pnpm(site, ['install', '--no-frozen-lockfile']))
	const unbuilt = runners.pnpm(site, ['run', SITE_GATES_SCRIPT], { CI: 'true' })
	const early = GATES.filter(
		(gate) => gate !== BUDGET_GATE && !unbuilt.output.includes(`check ${gate} OK`),
	)
	if (
		unbuilt.status === 0 ||
		early.length > 0 ||
		!unbuilt.output.includes(`check ${BUDGET_GATE} FAIL`) ||
		!unbuilt.output.includes(BUDGET_WRITE)
	)
		throw new Error(
			`pnpm ${SITE_GATES_SCRIPT} in the site from init, before its page budget is recorded, must fail on ${BUDGET_GATE} alone and name ${BUDGET_WRITE}:\n${unbuilt.output.slice(-2000)}`,
		)
	step('astro build', runners.build(site))
	step(BUDGET_WRITE, runners.pnpm(site, ['exec', ...BUDGET_WRITE_ARGS]))
	assertDistCheck(site, (cwd, args) => runners.pnpm(cwd, ['exec', BIN, ...args]), {
		what: 'the site from init',
	})
	const check = step(
		`pnpm ${SITE_GATES_SCRIPT}`,
		runners.pnpm(site, ['run', SITE_GATES_SCRIPT], { CI: 'true' }),
	)
	const silent = GATES.filter((gate) => !check.output.includes(`check ${gate} OK`))
	if (silent.length > 0)
		throw new Error(
			`${BIN} check in the site from init reported no OK for ${silent.join(', ')}`,
		)
	assertSiteFormatScripts(
		site,
		(cwd, script) => runners.pnpm(cwd, ['run', script]),
		'the site from init',
	)
	const fonts = readdirSync(join(installed, TEMPLATE_FONTS)).filter((file) =>
		FONT_FILE.test(file),
	)
	const { content, privacy } = parseYaml(readFileSync(join(site, 'site.yaml'), 'utf8')) as {
		content?: { locales?: string[] }
		privacy: SiteConfig['privacy']
	}
	const locales = content?.locales ?? []
	if (locales.length === 0) throw new Error('site.yaml of the site from init names no locale')
	const routes = buildRoutes(locales, DEFAULT_ADDRESSES)
	const missing = [
		...SERVICE_PAGES.map((page) => join('dist', page, 'index.html')),
		...locales.map((locale) => join('dist', pageFileOf(routes.path(locale, 'privacy')))),
		...routes.notFoundFiles.map((page) => join('dist', page)),
		...fonts.map((font) => join('dist', 'fonts', 'ubuntu', font)),
	].filter((file) => !existsSync(join(site, file)))
	if (fonts.length === 0 || missing.length > 0)
		throw new Error(
			`astro build of the site from init wrote no ${missing.join(', ') || 'font'}`,
		)
	for (const locale of locales) {
		const file = join('dist', pageFileOf(routes.path(locale, 'privacy')))
		const { name, contactHref } = privacyControllerModel(privacy.controller, locale, routes)
		// the name and the link side by side: the footer has both, each in a place of its own
		const controller = /<span[^>]*>([^<]*)<\/span>[^<]*<a href="([^"]*)"/g
		const page = readFileSync(join(site, file), 'utf8')
		if (
			![...page.matchAll(controller)].some(
				([, n, href]) => n === name && href === contactHref,
			)
		)
			throw new Error(
				`${file} of the site from init does not name the data controller ${name} with a link to ${contactHref}`,
			)
	}
	assertInitSiteEdits(site, runners)
}

// the edits getting started and customization lead a new owner to: the site's name and address in
// site.yaml, the accent of the theme and a replacement point
export const INIT_EDITS = {
	origin: 'https://lumen.example.org',
	title: 'Lumen Field',
	accent: '#2ec4b6',
	point: 'footer-copyright',
} as const
const ACCENT_TOKEN = /(--color-accent-fixed:\s*)#[\da-f]+;/gi
const POINT_MARK = `data-init-edit="${INIT_EDITS.point}"`
const POINT_FILE = join('src', 'overrides', `${INIT_EDITS.point}.astro`)
const POINT_COMPONENT = `---
import type { FooterCopyrightReplacementProps } from '${CORE}'

type Props = FooterCopyrightReplacementProps
const { holder, year } = Astro.props
---

<span ${POINT_MARK}>{holder}, {year}</span>
`

// makes the three edits in the built site from init, resolves the config, reruns its gates and
// builds again; each edit must reach dist, and a failure names the one that did not
export function assertInitSiteEdits(site: string, runners: InitSiteRunners): void {
	const step = (what: string, result: BuildResult) => {
		if (result.status !== 0)
			throw new Error(
				`${what} after the edits of the site from init:\n${result.output.slice(-2000)}`,
			)
		return result
	}
	const configFile = join(site, 'site.yaml')
	const config = parseDocument(readFileSync(configFile, 'utf8'))
	const locale = String(config.getIn(['content', 'locales', 0]))
	config.setIn(['origin'], INIT_EDITS.origin)
	config.setIn(['identity', 'title', locale], INIT_EDITS.title)
	writeFileSync(configFile, config.toString({ indent: 4 }))
	const themeFile = join(site, 'src', 'theme', 'theme.css')
	const theme = readFileSync(themeFile, 'utf8')
	if ((theme.match(ACCENT_TOKEN) ?? []).length !== 1)
		throw new Error(
			'edit "theme accent": the theme of the site from init does not declare --color-accent-fixed once',
		)
	writeFileSync(themeFile, theme.replace(ACCENT_TOKEN, `$1${INIT_EDITS.accent};`))
	mkdirSync(join(site, 'src', 'overrides'), { recursive: true })
	writeFileSync(join(site, POINT_FILE), POINT_COMPONENT)
	step(`${BIN} config resolve`, runners.pnpm(site, ['exec', BIN, 'config', 'resolve']))
	step(
		`pnpm ${SITE_GATES_SCRIPT}`,
		runners.pnpm(site, ['run', SITE_GATES_SCRIPT], { CI: 'true' }),
	)
	step('astro build', runners.build(site))
	const contacts = buildRoutes([locale], DEFAULT_ADDRESSES).path(locale, CONTACTS_SEGMENT)
	const pageFile = join('dist', pageFileOf(contacts))
	const page = readIfFile(join(site, pageFile)) ?? ''
	const missing: string[] = []
	const canonical = `<link rel="canonical" href="${INIT_EDITS.origin}${contacts}">`
	if (!new RegExp(`<title>[^<]*${INIT_EDITS.title}</title>`).test(page))
		missing.push(`"site.yaml" (no ${INIT_EDITS.title} title in ${pageFile})`)
	if (!page.includes(canonical))
		missing.push(`"site.yaml" (no ${INIT_EDITS.origin} canonical in ${pageFile})`)
	const assets = join(site, 'dist', '_astro')
	const css = (existsSync(assets) ? readdirSync(assets) : [])
		.filter((file) => file.endsWith('.css'))
		.map((file) => readFileSync(join(assets, file), 'utf8'))
	const accent = new RegExp(`--color-accent-fixed:${INIT_EDITS.accent}[;}]`, 'i')
	if (!css.some((text) => accent.test(text)))
		missing.push(`"theme accent" (no --color-accent-fixed:${INIT_EDITS.accent} in dist/_astro)`)
	if (
		!new RegExp(
			`class="(?:[^"]*\\s)?site-footer__copyright(?:\\s[^"]*)?"[^>]*>\\s*<span ${POINT_MARK}>`,
		).test(page)
	)
		missing.push(
			`"${INIT_EDITS.point}" (no ${POINT_MARK} in the footer copyright of ${pageFile})`,
		)
	if (missing.length > 0)
		throw new Error(
			`edits of the site from init that did not reach dist: ${missing.join('; ')}`,
		)
}

// the output of a spawned tool, with the reason it could not start
const spawnOutput = (result: ReturnType<typeof spawnSync>): string =>
	`${result.stdout ?? ''}${result.stderr ?? ''}${result.error ? `\n${String(result.error)}` : ''}`

// pnpm gives the scripts it runs, `pnpm demo:packed` among them, a setting that skips the install
// check of every nested `pnpm exec`; an owner's shell has none, so the site from init runs without it
// and fails as the owner's would on a step the docs leave out
export const VERIFY_DEPS_SKIP = 'pnpm_config_verify_deps_before_run'

export const ownerEnv = (
	env: NodeJS.ProcessEnv,
	extra: Readonly<Record<string, string>> = {},
): NodeJS.ProcessEnv => {
	const owner = { ...env, ...extra }
	delete owner[VERIFY_DEPS_SKIP]
	return owner
}

// the pnpm the core supports: these majors from the floor on, the docs name them and the site from
// init is checked on each major. Below the floor every `pnpm exec` fails until the approval of esbuild
export const SUPPORTED_PNPM = { majors: [11, 12], floor: '11.28.0' } as const

// how the guides name the supported pnpm: `pnpm 11.28 or later, or 12`
export const supportedPnpmText = (): string =>
	`pnpm ${SUPPORTED_PNPM.floor.replace(/\.0$/, '')} or later, or ${SUPPORTED_PNPM.majors.slice(1).join(', or ')}`

const PNPM_VERSION = /^(\d+)\.(\d+)\.(\d+)$/

const versionParts = (version: string): number[] | undefined =>
	PNPM_VERSION.exec(version)?.slice(1).map(Number)

const below = (a: readonly number[], b: readonly number[]): boolean => {
	const index = a.findIndex((part, i) => part !== b[i])
	return index !== -1 && a[index]! < b[index]!
}

const repositoryPackageManager = (): string =>
	(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { packageManager: string })
		.packageManager

// the pnpm the site from init runs: `--init-pnpm <version>`, else the repository's packageManager
export function initPnpmVersion(argv: readonly string[], packageManager: string): string {
	const version =
		flagValue(argv, '--init-pnpm', 'a pnpm version') ?? packageManager.replace(/^pnpm@/, '')
	const parts = versionParts(version)
	if (parts === undefined)
		throw new Error(`--init-pnpm needs a version x.y.z of pnpm, not ${version}`)
	if (
		!(SUPPORTED_PNPM.majors as readonly number[]).includes(parts[0]!) ||
		below(parts, versionParts(SUPPORTED_PNPM.floor)!)
	)
		throw new Error(
			`pnpm ${version} is not supported: the core supports ${supportedPnpmText()}`,
		)
	return version
}

// that pnpm through corepack, as an owner's shell with that version runs it; init then writes it as
// the site's packageManager
export const pnpmRunner =
	(version: string): PnpmRunner =>
	(cwd, args, env = {}) => {
		const result = spawnSync('corepack', [`pnpm@${version}`, ...args], {
			cwd,
			encoding: 'utf8',
			env: ownerEnv(process.env, { COREPACK_ENABLE_DOWNLOAD_PROMPT: '0', ...env }),
		})
		return { status: result.status, output: spawnOutput(result) }
	}

const buildSite = (site: string): BuildResult => {
	const result = spawnSync(siteAstroBin(site), ['build'], { cwd: site, encoding: 'utf8' })
	return { status: result.status, output: spawnOutput(result) }
}

// in a temp directory outside the repository, since pnpm would take a directory under it for a
// package of the repository's workspace until init writes the site's own pnpm-workspace.yaml
// reruns only the site from init on the tarball of an earlier `--out` build, on another pnpm
export const INIT_SITE_ONLY = '--init-site-only'

function buildInitSite(site: string, pnpmVersion: string): void {
	console.log(
		`building a site from astrum-scena init on the packed core with pnpm ${pnpmVersion}`,
	)
	const initSite = realpathSync(mkdtempSync(join(tmpdir(), `astrum-scena-${INIT_SITE}-`)))
	try {
		const tarball = readdirSync(site).find((file) => file.endsWith('.tgz'))
		if (tarball === undefined) throw new Error(`no packed core in ${site}`)
		cpSync(join(site, tarball), join(initSite, tarball))
		const manifest = { name: INIT_SITE, private: true }
		writeFileSync(join(initSite, 'package.json'), `${JSON.stringify(manifest, null, '\t')}\n`)
		const demo = JSON.parse(
			readFileSync(join(ROOT, 'demo', 'package.json'), 'utf8'),
		) as SiteManifest
		const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
			cwd: ROOT,
			encoding: 'utf8',
		}).trim()
		assertInitSite(initSite, tarball, demo, commit, {
			pnpm: pnpmRunner(pnpmVersion),
			build: buildSite,
		})
		const { packageManager } = JSON.parse(
			readFileSync(join(initSite, 'package.json'), 'utf8'),
		) as { packageManager?: string }
		if (packageManager !== `pnpm@${pnpmVersion}`)
			throw new Error(
				`the site from init ran on ${packageManager}, not on the pnpm ${pnpmVersion} it was given`,
			)
		console.log(`the site from init passed on pnpm ${pnpmVersion}`)
	} finally {
		rmSync(initSite, { recursive: true, force: true })
	}
}

export const ESLINT_PROBE = join('src', 'eslint-probe.ts')
export const INLINE_CONFIG_RULE = 'astrum-scena/no-inline-config'
const ESLINT_PROBE_CODE =
	'// eslint-disable-next-line prefer-const\nlet probe = 1\nexport { probe }\n'

export type EslintRunner = (site: string, args: readonly string[]) => BuildResult

// the site's ESLint on the installed config passes on the site and reports an inline
// `eslint-disable` as an error of the core's preset, while the rule it names still fires
export function assertSiteEslint(site: string, runEslint: EslintRunner): void {
	const clean = runEslint(site, ['.', '--max-warnings', '0'])
	if (clean.status !== 0)
		throw new Error(
			`the site's ESLint failed on the packed demo:\n${clean.output.slice(-2000)}`,
		)
	const probe = join(site, ESLINT_PROBE)
	if (existsSync(probe)) throw new Error(`${ESLINT_PROBE} already exists in the packed demo`)
	writeFileSync(probe, ESLINT_PROBE_CODE)
	let result: BuildResult
	try {
		result = runEslint(site, [ESLINT_PROBE])
	} finally {
		rmSync(probe)
	}
	if (
		result.status !== 1 ||
		!result.output.includes(INLINE_CONFIG_RULE) ||
		!result.output.includes('prefer-const')
	)
		throw new Error(
			`the site's ESLint did not reject an eslint-disable comment with ${INLINE_CONFIG_RULE}:\n${result.output.slice(-2000)}`,
		)
}

export type ToolRunner = (site: string, tool: string, args: readonly string[]) => BuildResult

export const PRETTIER_PROBE = 'prettier-probe.ts'
// the preset drops semicolons and takes single quotes, which Prettier's defaults keep and change back
const PRETTIER_PROBE_CODE = 'export const probe = { name: "probe" };\n'
export const PRETTIER_PROBE_FORMATTED = "export const probe = { name: 'probe' }\n"
export const MARKDOWN_PROBE = 'markdownlint-probe.md'
// the preset turns the line length rule off and keeps the trailing-space one
const MARKDOWN_PROBE_LONG = `# Probe\n\n${'A long line of the probe. '.repeat(8).trim()}\n`
const MARKDOWN_PROBE_TRAILING = '# Probe\n\nTrailing spaces.   \n'

// writes the probe, runs `action`, and removes the probe whatever happens
function withProbe<T>(site: string, file: string, text: string, action: () => T): T {
	const probe = join(site, file)
	if (existsSync(probe)) throw new Error(`${file} already exists in the packed demo`)
	writeFileSync(probe, text)
	try {
		return action()
	} finally {
		rmSync(probe)
	}
}

// the site's Prettier and markdownlint read the configs install wrote, so the core's presets resolve
// through the installed package: Prettier formats a probe as the preset does, and markdownlint passes a
// long line the preset allows while it still fails trailing spaces
export function assertSiteFormatters(site: string, runTool: ToolRunner): void {
	const problems: string[] = []
	const prettier = withProbe(site, PRETTIER_PROBE, PRETTIER_PROBE_CODE, () =>
		runTool(site, 'prettier', [PRETTIER_PROBE]),
	)
	if (prettier.status !== 0 || prettier.output !== PRETTIER_PROBE_FORMATTED)
		problems.push(
			`Prettier did not format with the core's preset:\n${prettier.output.slice(-1000)}`,
		)
	const long = withProbe(site, MARKDOWN_PROBE, MARKDOWN_PROBE_LONG, () =>
		runTool(site, 'markdownlint-cli2', [MARKDOWN_PROBE]),
	)
	if (long.status !== 0)
		problems.push(
			`markdownlint did not apply the core's preset to a long line:\n${long.output.slice(-1000)}`,
		)
	const trailing = withProbe(site, MARKDOWN_PROBE, MARKDOWN_PROBE_TRAILING, () =>
		runTool(site, 'markdownlint-cli2', [MARKDOWN_PROBE]),
	)
	if (trailing.status === 0 || !trailing.output.includes('MD009'))
		problems.push(
			`markdownlint did not report trailing spaces:\n${trailing.output.slice(-1000)}`,
		)
	if (problems.length > 0)
		throw new Error(`the site's formatters in the packed demo:\n  ${problems.join('\n  ')}`)
}

export const CONTACT_WRAPPERS = [
	'functions/api/contact.ts',
	'functions/api/_middleware.ts',
] as const
export const CONTACT_PROBE = 'contact-probe.ts'
export const CONTACT_PROBE_TSCONFIG = 'tsconfig.contact-probe.json'
// an unused `@ts-expect-error` fails tsc, so an entry point typed `any` fails the step as a missing one
// does
const CONTACT_PROBE_CODE = `import { handleContact } from '${CORE}/contact'

// @ts-expect-error the handler takes the site's environment
export const probe = (request: Request) => handleContact(request)
`
// the Workers runtime as the wrappers see it: no Node or Astro types, so every type comes from the
// tarball's declarations
const CONTACT_PROBE_CONFIG = `${JSON.stringify(
	{
		compilerOptions: {
			target: 'ES2022',
			lib: ['ES2022', 'WebWorker'],
			module: 'ESNext',
			moduleResolution: 'bundler',
			types: [],
			strict: true,
			noEmit: true,
		},
		files: [...CONTACT_WRAPPERS, CONTACT_PROBE],
	},
	null,
	'\t',
)}\n`

// the bundle of a Pages Function: the Workers runtime has no Node modules, so one in the graph of
// `./contact` fails to resolve
export const CONTACT_BUNDLE_ARGS = [
	'--bundle',
	'--platform=neutral',
	'--format=esm',
	'--conditions=workerd,worker,browser',
	'--main-fields=module,main',
] as const

// the site's Pages Function wrappers type-check against `./contact` of the installed tarball and
// bundle for the Workers runtime
export function assertContactExport(site: string, runTool: ToolRunner): void {
	const result = withProbe(site, CONTACT_PROBE_TSCONFIG, CONTACT_PROBE_CONFIG, () =>
		withProbe(site, CONTACT_PROBE, CONTACT_PROBE_CODE, () =>
			runTool(site, 'tsc', ['--noEmit', '-p', CONTACT_PROBE_TSCONFIG]),
		),
	)
	if (result.status !== 0)
		throw new Error(
			`the contact wrappers do not type-check against ${CORE}/contact:\n${result.output.slice(-2000)}`,
		)
	const outdir = mkdtempSync(join(tmpdir(), 'astrum-scena-contact-bundle-'))
	try {
		const bundle = runTool(site, 'esbuild', [
			...CONTACT_WRAPPERS,
			...CONTACT_BUNDLE_ARGS,
			`--outdir=${outdir}`,
		])
		if (bundle.status !== 0)
			throw new Error(
				`the contact wrappers do not bundle for the Workers runtime:\n${bundle.output.slice(-2000)}`,
			)
	} finally {
		rmSync(outdir, { recursive: true, force: true })
	}
}

// without the contact wrappers, the installed bin writes both byte for byte as the demo has them, and
// a second run writes nothing; whatever happens, the demo's own wrappers are back afterwards
export function assertInstallWritesContactWrappers(site: string, runBin: BinRunner): void {
	const originals = CONTACT_WRAPPERS.map((file) => ({
		file,
		text: readFileSync(join(site, file), 'utf8'),
	}))
	const problems: string[] = []
	try {
		for (const { file } of originals) rmSync(join(site, file))
		const left = originals.filter(({ file }) => existsSync(join(site, file)))
		if (left.length > 0)
			throw new Error(
				`the contact wrappers were not removed: ${left.map(({ file }) => file).join(', ')}`,
			)
		const first = runBin(site, ['install'], {})
		if (first.status !== 0)
			throw new Error(
				`${BIN} install without the contact wrappers failed:\n${first.output.slice(-2000)}`,
			)
		const compare = (run: string) => {
			for (const { file, text } of originals) {
				const written = join(site, file)
				if (!existsSync(written)) problems.push(`${run} ${BIN} install left no ${file}`)
				else if (readFileSync(written, 'utf8') !== text)
					problems.push(`${run} ${BIN} install left ${file} unlike the demo's`)
			}
		}
		compare('the first')
		const second = runBin(site, ['install'], {})
		if (second.status !== 0 || !/; 0 written,/.test(second.output))
			problems.push(`a second ${BIN} install wrote files:\n${second.output.slice(-1000)}`)
		compare('the second')
	} finally {
		for (const { file, text } of originals) {
			const target = join(site, file)
			if (!existsSync(target) || readFileSync(target, 'utf8') !== text) {
				mkdirSync(join(target, '..'), { recursive: true })
				writeFileSync(target, text)
			}
		}
	}
	if (problems.length > 0)
		throw new Error(`the contact wrappers in the packed demo:\n  ${problems.join('\n  ')}`)
}

export const MDX_PROBE = join('src', 'mdx-probe.ts')
export const MDX_TYPES_REFERENCE = `/// <reference types="${CORE}/mdx" />`
export const WRONG_PROP_ERROR = 'ts(2322)'
// the MDX language server types a component of an `.mdx` body as `_components.<Name>` of the global
// MDXProvidedComponents; `astro check` does not check an `.mdx` body itself, so a `.ts` probe does
const MDX_PROBE_VALID = `declare const _components: MDXProvidedComponents

export const valid = _components.WrapAround({ imageId: 'probe', position: 'right' })
`
export const MDX_PROBE_WRONG = `${MDX_PROBE_VALID}export const wrong = _components.WrapAround({ imageId: 'probe', position: 'wrong' })
`
const ANSI = /\u001b\[[0-9;]*m/g

// the files `.astro/types.d.ts` references, as `astro check` generated them
export function injectedTypes(site: string): string[] {
	const types = join(site, '.astro', 'types.d.ts')
	if (!existsSync(types)) return []
	return [...readFileSync(types, 'utf8').matchAll(/<reference path="([^"]+)"/g)].flatMap(
		([, file]) => {
			const absolute = join(site, '.astro', file!)
			return existsSync(absolute) ? [readFileSync(absolute, 'utf8')] : []
		},
	)
}

// the core's MDX component types reach the site through `.astro/types.d.ts`: a probe with a valid
// WrapAround passes the site's `astro check` and one with a wrong prop fails it on that prop
export function assertMdxComponentTypes(site: string, runTool: ToolRunner): void {
	console.log('checking the MDX component types of the packed demo')
	const valid = withProbe(site, MDX_PROBE, MDX_PROBE_VALID, () =>
		runTool(site, 'astro', ['check']),
	)
	if (valid.status !== 0)
		throw new Error(
			`astro check failed on a valid MDX component probe:\n${valid.output.slice(-2000)}`,
		)
	if (!injectedTypes(site).some((text) => text.includes(MDX_TYPES_REFERENCE)))
		throw new Error(`.astro/types.d.ts does not reference ${CORE}/mdx`)
	const wrong = withProbe(site, MDX_PROBE, MDX_PROBE_WRONG, () =>
		runTool(site, 'astro', ['check']),
	)
	const output = wrong.output.replace(ANSI, '')
	const onProbe = output
		.split('\n')
		.some((line) => line.includes(`${MDX_PROBE}:`) && line.includes(WRONG_PROP_ERROR))
	if (wrong.status === 0 || !onProbe)
		throw new Error(
			`astro check did not reject a wrong WrapAround prop with ${WRONG_PROP_ERROR}:\n${output.slice(-2000)}`,
		)
}

export type DevServer = { origin: string; output: () => string; stop: () => Promise<void> }
export type DevServerStarter = (site: string) => Promise<DevServer>
// the page's HTML, or undefined while the server does not answer it
export type PageFetcher = (url: string) => Promise<string | undefined>
// `raceMs` is the delay between Astro's log of the restart a draft's edit causes and the lock saved
// during that restart; `settleMs` lets the restart that restores the lock end before the next race
export type DevReloadTimeouts = {
	startMs: number
	reloadMs: number
	intervalMs: number
	raceMs: number
	settleMs: number
}
// a failing run (start, then a few reloads) stays well inside the CI job that runs it
export const DEV_RELOAD_TIMEOUTS: DevReloadTimeouts = {
	startMs: 60_000,
	reloadMs: 30_000,
	intervalMs: 500,
	raceMs: 10,
	settleMs: 2_000,
}
// the lines Astro logs when it restarts the setup and when that setup failed (`core/dev/restart.js`)
export const ASTRO_RESTART_LOG = 'Restarting...'
export const ASTRO_SETUP_FAILED_LOG = 'Continuing with previous valid configuration'
// the requests of the home page after the lock saved during a restart is reported
const RACE_REQUESTS = 3
const RACE_POLL_MS = 5
// the window of a race is a few tens of ms wide, so a race that missed it, which left the core no
// dropped change to replay, is run again
export const RACE_ATTEMPTS = 5
export const DEV_RELOAD_TITLE = 'Dev Reload Probe'
export const DEV_RELOAD_NOTE = 'Dev Reload Note'
export const DEV_RELOAD_INVALID_KEY = 'devReloadProbe'
// the title of the invalid lock, which a page rendering the rejected lock would show
export const DEV_RELOAD_INVALID_TITLE = 'Dev Reload Rejected'
const NOTE_KEY = 'note.title'
const NOTE_KEY_LINE = /^note\.title:.*$/m
// a note that takes its title from the dictionary: no `title` or `notitle` attribute
const DEFAULT_NOTE = /^:::note(?:\{(?![^}]*\b(?:title|notitle)\b)[^}]*\})?[ \t]*$/m

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

const restartLine = (log: string): string | undefined =>
	log
		.replace(ANSI, '')
		.split('\n')
		.find((line) => line.includes(ASTRO_RESTART_LOG))

// the first line of the loader's error for the site's lock, or undefined when the lock loads
function lockError(site: string): string | undefined {
	try {
		loadSiteConfig(site)
		return undefined
	} catch (error) {
		return (error as Error).message.split('\n')[0]
	}
}

// the page of a published article of the locale with a note titled from the dictionary
export function defaultNotePage(site: string, locale: string): string {
	const routes = siteRoutes(loadSiteConfig(site))
	const dir = join(site, 'src', 'content', 'articles')
	const files = existsSync(dir) ? readdirSync(dir).sort() : []
	for (const file of files) {
		if (!new RegExp(`\\.${locale}\\.mdx?$`).test(file)) continue
		const text = readFileSync(join(dir, file), 'utf8')
		const front = /^---\n([\s\S]*?)\n---\n/.exec(text)
		const data = front ? (parseYaml(front[1]!) as { slug?: string; status?: string }) : {}
		if (data.status === 'published' && data.slug && DEFAULT_NOTE.test(text))
			return routes.article(data.slug, locale)
	}
	throw new Error(
		`no published ${locale} article in the packed demo has a :::note without a title`,
	)
}

export const withNoteTitle = (dictionary: string, title: string): string =>
	NOTE_KEY_LINE.test(dictionary)
		? dictionary.replace(NOTE_KEY_LINE, `${NOTE_KEY}: ${title}`)
		: `${dictionary.replace(/\n?$/, '\n')}${NOTE_KEY}: ${title}\n`

async function pollUntil(
	done: () => boolean,
	timeoutMs: number,
	intervalMs: number,
): Promise<boolean> {
	const deadline = Date.now() + timeoutMs
	for (;;) {
		if (done()) return true
		if (Date.now() >= deadline) return false
		await sleep(intervalMs)
	}
}

async function pollPage(
	fetchPage: PageFetcher,
	url: string,
	timeoutMs: number,
	intervalMs: number,
	until: (html: string) => boolean,
): Promise<string | undefined> {
	const deadline = Date.now() + timeoutMs
	let last: string | undefined
	for (;;) {
		last = (await fetchPage(url)) ?? last
		if (last !== undefined && until(last)) return last
		if (Date.now() >= deadline) return undefined
		await sleep(intervalMs)
	}
}

// in a running `astro dev`, without a manual restart: a lock the schema rejects is reported in the
// log while the pages keep the previous configuration; the next edit of the site title in the lock
// reaches the home page, and an edit of `note.title` in the site's dictionary reaches a note. Then the
// race: an invalid lock saved while the edit of a draft restarts the server, an event Astro drops, is
// replayed by the core and reported, and the pages keep the config of the last setup that succeeded;
// a valid lock saved the same way is replayed and reaches the home page. A race that missed the
// restart is run again, a few times. A restart nothing of
// the check caused fails it first, since it would make every step pass or fail by chance; that Astro
// logs its restarts is checked on the check's own edit. The lock, the dictionary and the draft are
// restored and the server stopped whatever happens
export async function assertDevReloadsLock(
	site: string,
	startDev: DevServerStarter,
	fetchPage: PageFetcher,
	timeouts: DevReloadTimeouts = DEV_RELOAD_TIMEOUTS,
): Promise<void> {
	const lockFile = resolve(site, siteLockPath())
	const original = readFileSync(lockFile, 'utf8')
	const config = loadSiteConfig(site)
	const locale = defaultLocale(config)
	const title = config.identity.title[locale]
	const line = `: ${title}\n`
	if (title === undefined || original.split(line).length !== 2)
		throw new Error(`${SITE_LOCK_PATH}: expected one line with the ${locale} title "${title}"`)
	const dictionaryFile = join(site, siteDictionaryPath(locale))
	const dictionary = readFileSync(dictionaryFile, 'utf8')
	const notePath = defaultNotePage(site, locale)
	const noteTitle = loadDictionaries(site, config.content.locales, enabledModules(config))[
		locale
	]?.[NOTE_KEY]
	if (noteTitle === undefined) throw new Error(`no ${NOTE_KEY} for ${locale}`)
	const draftFile = draftFiles(site)[0]
	if (draftFile === undefined)
		throw new Error('the packed demo has no draft whose edit restarts astro dev')
	const draft = readFileSync(draftFile, 'utf8')
	console.log('checking that astro dev of the packed demo reloads an edit of the lock')
	const server = await startDev(site)
	const url = `${server.origin}${siteRoutes(config).path(locale)}`
	const noteUrl = `${server.origin}${notePath}`
	const log = () => server.output().slice(-2000)
	const reload = (target: string, until: (html: string) => boolean) =>
		pollPage(fetchPage, target, timeouts.reloadMs, timeouts.intervalMs, until)
	try {
		const before = await pollPage(
			fetchPage,
			url,
			timeouts.startMs,
			timeouts.intervalMs,
			(html) => html.includes(title),
		)
		if (before === undefined || before.includes(DEV_RELOAD_TITLE))
			throw new Error(
				`astro dev did not serve ${url} with the title "${title}" from the lock:\n${log()}`,
			)
		const foreign = restartLine(server.output())
		if (foreign !== undefined)
			throw new Error(
				`astro dev restarted before the check edited anything ("${foreign.trim()}"): a watched file changed under it, such as a second write of .astro/settings.json by Astro's update check (ASTRO_DISABLE_UPDATE_CHECK) on a synced volume:\n${log()}`,
			)
		const logged = server.output().length
		const invalidLock = `${original.replace(line, `: ${DEV_RELOAD_INVALID_TITLE}\n`)}${DEV_RELOAD_INVALID_KEY}: true\n`
		const keepsTitle = (html: string) =>
			html.includes(title) && !html.includes(DEV_RELOAD_INVALID_TITLE)
		writeFileSync(lockFile, invalidLock)
		const schemaError = lockError(site)
		if (schemaError === undefined)
			throw new Error(`${SITE_LOCK_PATH} with ${DEV_RELOAD_INVALID_KEY} passes the schema`)
		// the setup's own rejection: the content layer, which reads the lock itself after a restart that
		// succeeded, logs the same schema error without it
		const reportedAfter = (offset: number) =>
			pollUntil(
				() => {
					const since = server.output().slice(offset).replace(ANSI, '')
					return since.includes(schemaError) && since.includes(ASTRO_SETUP_FAILED_LOG)
				},
				timeouts.reloadMs,
				timeouts.intervalMs,
			)
		if (!(await reportedAfter(logged)))
			throw new Error(
				`astro dev did not report "${schemaError}" with "${ASTRO_SETUP_FAILED_LOG}" ${timeouts.reloadMs} ms after the lock became invalid:\n${log()}`,
			)
		if (restartLine(server.output().slice(logged)) === undefined)
			throw new Error(
				`astro dev logged no "${ASTRO_RESTART_LOG}" after the lock changed, so the check cannot tell a restart it did not cause:\n${log()}`,
			)
		const kept = await reload(url, keepsTitle)
		if (kept === undefined)
			throw new Error(
				`astro dev did not keep serving ${url} with the previous title "${title}" (and not "${DEV_RELOAD_INVALID_TITLE}") while the lock was invalid:\n${log()}`,
			)
		const titledLock = original.replace(line, `: ${DEV_RELOAD_TITLE}\n`)
		writeFileSync(lockFile, titledLock)
		if ((await reload(url, (html) => html.includes(DEV_RELOAD_TITLE))) === undefined)
			throw new Error(
				`astro dev still serves ${url} without "${DEV_RELOAD_TITLE}" ${timeouts.reloadMs} ms after the lock changed:\n${log()}`,
			)
		const noteBefore = await reload(noteUrl, (html) => html.includes(noteTitle))
		if (noteBefore === undefined || noteBefore.includes(DEV_RELOAD_NOTE))
			throw new Error(
				`astro dev did not serve ${noteUrl} with the note title "${noteTitle}" before the dictionary changed:\n${log()}`,
			)
		writeFileSync(dictionaryFile, withNoteTitle(dictionary, DEV_RELOAD_NOTE))
		if ((await reload(noteUrl, (html) => html.includes(DEV_RELOAD_NOTE))) === undefined)
			throw new Error(
				`astro dev still serves ${noteUrl} without the note title "${DEV_RELOAD_NOTE}" ${timeouts.reloadMs} ms after ${siteDictionaryPath(locale)} changed:\n${log()}`,
			)
		// the lock back to the original, and that restart over, before a race
		const restore = async () => {
			const restored = server.output().length
			writeFileSync(lockFile, original)
			const restarted = await pollUntil(
				() => restartLine(server.output().slice(restored)) !== undefined,
				timeouts.reloadMs,
				timeouts.intervalMs,
			)
			const page = await reload(
				url,
				(html) => keepsTitle(html) && !html.includes(DEV_RELOAD_TITLE),
			)
			if (!restarted || page === undefined)
				throw new Error(
					`astro dev did not serve ${url} with the title "${title}" again ${timeouts.reloadMs} ms after the lock was restored:\n${log()}`,
				)
			await sleep(timeouts.settleMs)
		}
		const draftLabel = relative(site, draftFile)
		// `settled` waits for the outcome of the lock saved during the draft's restart; a race passes
		// only when the core logged that it replayed the change Astro dropped
		const race = async (
			text: string,
			what: string,
			settled: (offset: number) => Promise<void>,
		) => {
			for (let attempt = 1; attempt <= RACE_ATTEMPTS; attempt++) {
				await restore()
				const raced = server.output().length
				writeFileSync(draftFile, draft)
				// the restart reads the lock early and stays in flight for a few tens of ms more, so the
				// lock is saved a fixed delay after Astro logs the restart, not after the edit, whose
				// event comes late
				const restarting = await pollUntil(
					() => restartLine(server.output().slice(raced)) !== undefined,
					timeouts.reloadMs,
					RACE_POLL_MS,
				)
				if (!restarting)
					throw new Error(
						`astro dev did not restart ${timeouts.reloadMs} ms after ${draftLabel} changed:\n${log()}`,
					)
				await sleep(timeouts.raceMs)
				writeFileSync(lockFile, text)
				await settled(raced)
				if (server.output().slice(raced).includes(LOCK_REPLAY_LOG)) return
			}
			throw new Error(
				`astro dev never logged "${LOCK_REPLAY_LOG}" for ${what} saved while ${draftLabel} restarted it, in ${RACE_ATTEMPTS} attempts: each save missed the restart, or the core did not replay a change Astro dropped:\n${log()}`,
			)
		}
		await race(invalidLock, 'an invalid lock', async (raced) => {
			if (!(await reportedAfter(raced)))
				throw new Error(
					`astro dev did not report "${schemaError}" with "${ASTRO_SETUP_FAILED_LOG}" ${timeouts.reloadMs} ms after the lock became invalid while ${draftLabel} restarted it, so no setup read it:\n${log()}`,
				)
			for (let request = 1; request <= RACE_REQUESTS; request++) {
				const html = await fetchPage(url)
				if (html === undefined || !keepsTitle(html))
					throw new Error(
						`astro dev did not keep serving ${url} with the title "${title}" of the last valid setup (request ${request} of ${RACE_REQUESTS}) after a lock saved during a restart:\n${log()}`,
					)
			}
		})
		await race(titledLock, 'a valid lock', async () => {
			if ((await reload(url, (html) => html.includes(DEV_RELOAD_TITLE))) === undefined)
				throw new Error(
					`astro dev still serves ${url} without "${DEV_RELOAD_TITLE}" ${timeouts.reloadMs} ms after a valid lock was saved while ${draftLabel} restarted it:\n${log()}`,
				)
		})
	} finally {
		try {
			writeFileSync(lockFile, original)
			writeFileSync(dictionaryFile, dictionary)
			writeFileSync(draftFile, draft)
		} finally {
			await server.stop()
		}
	}
}

const freePort = (): Promise<number> =>
	new Promise((done, fail) => {
		const server = createServer()
		server.once('error', fail)
		server.listen(0, '127.0.0.1', () => {
			const address = server.address()
			server.close(() =>
				typeof address === 'object' && address
					? done(address.port)
					: fail(new Error('no free port')),
			)
		})
	})

// false once no process of the group is left
const signalGroup = (pid: number, signal: NodeJS.Signals | 0): boolean => {
	try {
		process.kill(-pid, signal)
		return true
	} catch {
		return false
	}
}

const STOP_GRACE_MS = 10_000
const STOP_KILL_MS = 5_000

// the first dev of a fresh site writes the update check into .astro/settings.json; a synced volume
// (Dropbox) reports that write twice, and Astro restarts mid content sync on the second
export const siteDevEnv = (env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv => ({
	...env,
	ASTRO_DISABLE_UPDATE_CHECK: 'true',
})

// `astro dev` of the site in its own process group, so stopping it stops whatever it started.
// `--ignore-lock` keeps it in the foreground: run by an AI agent, Astro would otherwise detach the
// server into a background process this script could not stop
const startSiteDev: DevServerStarter = async (site) => {
	const port = await freePort()
	const child = spawn(
		siteAstroBin(site),
		['dev', '--ignore-lock', '--host', '127.0.0.1', '--port', String(port)],
		{ cwd: site, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: siteDevEnv() },
	)
	await new Promise<void>((done, fail) => {
		child.once('spawn', done)
		child.once('error', fail)
	})
	let output = ''
	child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()))
	child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()))
	const pid = child.pid!
	return {
		origin: `http://127.0.0.1:${port}`,
		output: () => output,
		// the whole group, helpers included, which may still write caches into the site: SIGTERM, then
		// SIGKILL once the grace runs out, and a bounded wait for the group to be gone
		stop: async () => {
			signalGroup(pid, 'SIGTERM')
			const grace = await pollUntil(() => !signalGroup(pid, 0), STOP_GRACE_MS, 100)
			if (grace) return
			signalGroup(pid, 'SIGKILL')
			if (!(await pollUntil(() => !signalGroup(pid, 0), STOP_KILL_MS, 100)))
				throw new Error(`astro dev (process group ${pid}) did not stop`)
		},
	}
}

const FETCH_TIMEOUT_MS = 10_000

const fetchSitePage: PageFetcher = async (url) => {
	try {
		const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
		return response.ok ? await response.text() : undefined
	} catch {
		return undefined
	}
}

const runSiteTool: ToolRunner = (site, tool, args) => {
	const result = spawnSync(join(site, 'node_modules', '.bin', tool), args, {
		cwd: site,
		encoding: 'utf8',
	})
	return { status: result.status, output: `${result.stdout}${result.stderr}` }
}

const runSiteEslint: EslintRunner = (site, args) => runSiteTool(site, 'eslint', args)

const runSiteBin: BinRunner = (site, args, env) => {
	const result = spawnSync(siteCoreBin(site), args, {
		cwd: site,
		encoding: 'utf8',
		env: { ...process.env, ...env },
	})
	return { status: result.status, output: `${result.stdout}${result.stderr}` }
}

const runSiteScript: ScriptRunner = (site, script) => {
	const result = spawnSync('pnpm', ['run', script], { cwd: site, encoding: 'utf8' })
	const output = `${result.stdout}${result.stderr}`
	process.stdout.write(output)
	return { status: result.status, output }
}

// a build into its own outDir, so a failed run cannot touch the demo's dist
function buildInto(site: string, work: string, outDir: string): BuildResult {
	const result = spawnSync(siteAstroBin(site), ['build', '--root', site, '--outDir', outDir], {
		cwd: work,
		encoding: 'utf8',
	})
	return { status: result.status, output: `${result.stdout}${result.stderr}` }
}

// a build into `outDir`, removed after `check` whatever it did, so a failed run cannot touch the
// demo's dist or leave a stale one for the next scenario
function withScratchBuild(
	site: string,
	work: string,
	outDir: string,
	check: (build: () => BuildResult, outDir: string) => void,
): void {
	try {
		check(() => buildInto(site, work, outDir), outDir)
	} finally {
		rmSync(outDir, { recursive: true, force: true })
	}
}

function expectBuilt(result: BuildResult, what: string): void {
	if (result.status !== 0)
		throw new Error(`${what} failed to build:\n${result.output.slice(-2000)}`)
}

// the value of `--out`, resolved against cwd; undefined without the flag
export function outArg(argv: readonly string[]): string | undefined {
	const value = flagValue(argv, '--out', 'a directory')
	return value === undefined ? undefined : resolve(value)
}

// before building, `<out>/site` is removed recursively; `<out>` itself and its other entries stay.
// `checks: false` only installs and builds the site, for e2e in CI, whose demo-site job runs the
// checks on the same tarball; `rootAddresses` builds there the one-locale site without the locale prefix
export async function buildPackedDemo({
	out,
	initPnpm = initPnpmVersion([], repositoryPackageManager()),
	checks = true,
	rootAddresses = false,
}: {
	out: string
	initPnpm?: string
	checks?: boolean
	rootAddresses?: boolean
}): Promise<string> {
	if (rootAddresses && checks)
		throw new Error('the demo with its pages at the root is built only without its checks')
	mkdirSync(out, { recursive: true })
	const work = realpathSync(out)
	rmSync(packedSite(work), { recursive: true, force: true })
	const site = prepareSite(work)
	run(site, 'install', '--no-frozen-lockfile')
	if (!checks) {
		const install = runSiteBin(site, ['install'], {})
		if (install.status !== 0)
			throw new Error(
				`${BIN} install failed in the packed demo:\n${install.output.slice(-2000)}`,
			)
		// the site stays so: its specs read the config and the content it was built from
		if (rootAddresses) makeOneLocale(site, await loadDrafts(site), ONE_LOCALE_ADDRESSES.root)
		execFileSync(siteAstroBin(site), ['build', '--root', site], { cwd: work, stdio: 'inherit' })
		console.log(`demo built from the packed ${CORE} without its checks in ${site}`)
		return site
	}
	assertPackageExports(site)
	assertInstall(site, runSiteBin)
	assertInstallWritesContactWrappers(site, runSiteBin)
	assertSiteEslint(site, runSiteEslint)
	assertSiteFormatters(site, runSiteTool)
	assertContactExport(site, runSiteTool)
	assertMdxComponentTypes(site, runSiteTool)
	assertSiteGates(site, runSiteScript)
	assertSiteFormatScripts(site, runSiteScript, 'the packed demo')
	assertCoreVersionGate(site, runSiteBin)
	assertImageCommands(site, runSiteBin)
	assertContentCommands(site, runSiteBin)
	assertFactcheckCommands(site, runSiteBin)
	assertCoreFilesSurviveFormatter(site, runSiteBin, runSiteTool)
	execFileSync(siteAstroBin(site), ['build', '--root', site], { cwd: work, stdio: 'inherit' })
	await assertBuiltFromTarball(site, runSiteBin)
	assertBuildIgnoredByFormatter(site, runSiteTool)
	const scratch = (
		parent: string,
		name: string,
		check: (build: () => BuildResult, outDir: string) => void,
	) => withScratchBuild(site, work, join(parent, name), check)
	for (const [name, assertRejects] of [
		['bad-theme-dist', assertBuildRejectsBadTheme],
		['astro-config-dist', assertBuildRejectsAstroConfigFields],
		['unknown-point-dist', assertBuildRejectsUnknownPoint],
		['module-content-dist', assertBuildRejectsDisabledModuleContent],
		['slug-collision-dist', assertBuildRejectsSlugCollision],
	] as const)
		scratch(work, name, (build) => assertRejects(site, build))
	// the builds below go inside the site: this one passes the prerender step and fails only in the
	// build hook, and the prerender step of the passing ones imports the site's packages from the
	// outDir, which resolves them only below the site's node_modules
	scratch(site, 'inline-module-dist', (build) =>
		assertBuildRejectsInlineModuleScript(site, join(site, 'dist'), build),
	)
	scratch(site, 'without-module-dist', (build, outDir) => {
		expectBuilt(
			withoutCoursesModule(site, { keepContent: false }, build),
			'the packed demo without the courses module',
		)
		assertNoCourses(outDir, loadSiteSection(site, 'content').locales)
	})
	scratch(site, 'draft-photo-dist', (build, outDir) => {
		console.log(`building the packed demo with the draft photo ${DRAFT_PHOTO_PROBE.photo}`)
		assertBuildLeavesOutDraftPhoto(
			site,
			loadSiteSection(site, 'content').locales,
			build,
			outDir,
		)
	})
	scratch(site, 'draft-schema-dist', (build, outDir) => {
		console.log("rebuilding the packed demo after an edit of its draft's schema alone")
		assertDraftSchemaRebuild(site, defaultLocale(loadSiteConfig(site)), build, outDir)
	})
	const drafts = await loadDrafts(site)
	for (const [name, addresses] of Object.entries(ONE_LOCALE_ADDRESSES))
		scratch(site, `one-locale-${name}-dist`, (build, outDir) => {
			const what = `the packed demo with the one locale ${ONE_LOCALE} and ${name} addresses`
			console.log(`building ${what}`)
			withOneLocale(site, drafts, addresses, () => {
				expectBuilt(build(), what)
				writeBudget(site, runSiteBin, outDir, what)
				assertSiteGates(site, runSiteScript)
				assertDistCheck(site, runSiteBin, { dist: outDir })
			})
			assertOneLocaleBuild(outDir, site, drafts, addresses)
		})
	scratch(site, 'switched-variants-dist', (build, outDir) =>
		withSwitchedVariants(site, everyVariantCss(installedCore(site)), ({ picks }) => {
			console.log(
				`building the packed demo with switched variants: ${Object.entries(picks)
					.map(([family, value]) => `${family} ${value}`)
					.join(', ')}`,
			)
			expectBuilt(build(), 'the packed demo with switched variants')
			writeBudget(site, runSiteBin, outDir, 'the packed demo with switched variants')
			assertDistCheck(site, runSiteBin, { dist: outDir })
		}),
	)
	buildInitSite(site, initPnpm)
	assertMigrateWpPacked(work, site)
	await assertDevReloadsLock(site, startSiteDev, fetchSitePage)
	console.log(`demo built from the packed ${CORE} (outside the workspace) in ${site}`)
	return site
}

async function main(): Promise<void> {
	const out = outArg(process.argv)
	const initPnpm = initPnpmVersion(process.argv, repositoryPackageManager())
	if (process.argv.includes(INIT_SITE_ONLY)) {
		if (!out) throw new Error(`${INIT_SITE_ONLY} needs --out <dir> of a packed demo`)
		buildInitSite(packedSite(realpathSync(out)), initPnpm)
		return
	}
	if (out) {
		await buildPackedDemo({ out, initPnpm })
		return
	}
	const work = realpathSync(mkdtempSync(join(tmpdir(), 'astrum-scena-demo-')))
	try {
		await buildPackedDemo({ out: work, initPnpm })
	} finally {
		if (process.argv.includes('--keep')) console.log(`kept ${work}`)
		else rmSync(work, { recursive: true, force: true })
	}
}

if (isMain(import.meta.url)) await main()
