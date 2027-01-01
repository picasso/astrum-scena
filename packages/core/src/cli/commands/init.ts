import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { parse, parseDocument } from 'yaml'

import { SITE_CONFIG_PATH, SITE_LOCK_PATH } from '../../config/lock.ts'
import { PAGE_BUDGET_PATH } from '../../lib/built-site/page-budget.ts'
import { COMMITS_SECTION } from '../../lib/commit-message.ts'
import { FACTCHECK_REVIEW_RELATIVE_PATH } from '../../lib/content/factcheck-review.ts'
import { computeConfigDigest, loadImageConfig } from '../../lib/images/build/config.ts'
import { buildEmptyManifest } from '../../lib/images/manifest.ts'
import { IMAGES_PUBLIC_RELATIVE_PATH } from '../../lib/images/public-config.ts'
import {
	buildReleaseDescriptor,
	RELEASE_DESCRIPTOR_RELATIVE_PATH,
	serializeReleaseDescriptor,
} from '../../lib/images/release.ts'
import { LAYOUT_TOKENS_RELATIVE_PATH } from '../../lib/layout-tokens.ts'
import { type CliContext, command, label } from '../context.ts'
import { imagesPublicInit } from '../images/commands/images-public-init.ts'
import { S3_PACKAGE } from '../images/s3-client.ts'
import { AGENTS_FILE } from '../install/agents-md.ts'
import { readCoreBundle } from '../install/bundle.ts'
import { install } from '../install/commands/install.ts'
import { HUSKY, HUSKY_RANGE } from '../install/commit-msg-hook.ts'
import { inspect, siteItems } from '../install/site-items.ts'
import { BIN } from '../registry.ts'
import { type CoreManifest, coreRepository } from './check-core-version.ts'
import { configResolve } from './config-resolve.ts'
import { layoutTokens } from './layout-tokens.ts'

// writes the skeleton of a new site into a root without site.yaml: the templates the core ships, the
// missing keys of the site's package.json, then the files the other commands generate from the
// templates and the "Commits" section of AGENTS.md when it has none, so `astro build` passes right
// after it, and `check` once `dist budget --write` has recorded the weights of the pages the skeleton's
// page-budget.yaml names, which only a build can measure. Every check runs before the first write; an
// existing file of the skeleton stops the run with nothing written. pnpm-workspace.yaml is
// the exception: the `pnpm add` that installs the core writes it with the build scripts it ignored
// left undecided, so init merges the template's `allowBuilds` into it

const NAME = 'init'

// relative to the core's root
export const TEMPLATE_DIR = 'templates/site'
// the commit the package was built from, written by its build; absent from a build outside git
export const BUILD_COMMIT_FILE = 'dist/build-commit'

// a template whose own name a package manager would treat as its ignore file, and the name it takes
const RENAMED: Readonly<Record<string, string>> = { gitignore: '.gitignore' }

export const CI_WORKFLOW = '.github/workflows/ci.yml'
export const WORKSPACE_FILE = 'pnpm-workspace.yaml'
const WORKFLOW_PLACEHOLDER = '__SITE_WORKFLOW__'
export const SHA_PLACEHOLDER = '<sha>'
const SHA = /^[0-9a-f]{40}$/

// written by the commands init runs after the templates
export const GENERATED_FILES = [
	SITE_LOCK_PATH,
	LAYOUT_TOKENS_RELATIVE_PATH,
	IMAGES_PUBLIC_RELATIVE_PATH,
	RELEASE_DESCRIPTOR_RELATIVE_PATH,
] as const

export const SITE_VERSION = '0.1.0'

// the Markdown markdownlint skips besides the ignored directories: the authors' content, which the
// content skills own, and the fact-check packet the core writes; the skills and agents install writes
// pass the preset, so a site's own skills and agents beside them are linted
export const MARKDOWN_IGNORED = [
	'**/node_modules/**',
	'dist/**',
	'.astro/**',
	'.cache/**',
	'src/content/**',
	FACTCHECK_REVIEW_RELATIVE_PATH,
]

// the site's CI runs format:check and lint:md, with the configs of the core's presets install writes
export const SITE_SCRIPTS: Readonly<Record<string, string>> = {
	dev: 'astro dev',
	build: 'astro build',
	'check:site': `${BIN} check`,
	'config:resolve': `${BIN} config resolve`,
	'layout:tokens': `${BIN} layout-tokens`,
	'photos:identify': `${BIN} photos identify`,
	format: 'prettier --write .',
	'format:check': 'prettier --check .',
	'lint:md': [
		'markdownlint-cli2 "**/*.md"',
		...MARKDOWN_IGNORED.map((glob) => `"!${glob}"`),
	].join(' '),
	prepare: HUSKY,
}

// the commit types and an example scope a new site starts from, in the format
// `astrum-scena commit-msg` reads: the site edits the lists, and init never touches a "Commits"
// section it already has
export const COMMITS_SECTION_TEXT = [
	COMMITS_SECTION,
	'',
	`- Commit messages are \`type(scope)?!?: subject\`; the \`commit-msg\` hook and the site's CI check them`,
	`  with \`${BIN} commit-msg\` against the lists below. The types:`,
	'  `feat` · `fix` · `docs` · `style` · `refactor` · `test` · `chore` · `perf` · `build` · `ci` ·',
	'  `revert` — the Conventional Commits set; and the scopes:',
	'  `content` — domain scopes in kebab-case, the site adds its own.',
	'',
].join('\n')

// AGENTS.md with the "Commits" section appended, or undefined when it has one
export function withCommitsSection(current: string | undefined): string | undefined {
	if (current !== undefined && new RegExp(`^${COMMITS_SECTION}\\s*$`, 'm').test(current))
		return undefined
	if (current === undefined || current === '') return COMMITS_SECTION_TEXT
	const separator = current.endsWith('\n\n') ? '' : current.endsWith('\n') ? '\n' : '\n\n'
	return `${current}${separator}${COMMITS_SECTION_TEXT}`
}

// the peers of the core a site installs with it
export const SITE_PEERS = ['astro'] as const

// the build script pnpm ignores until the site allows it, which init needs before it runs
export const APPROVE_BUILDS_ARGS = ['approve-builds', 'esbuild'] as const

type InstallManifest = CoreManifest & { peerDependencies?: Record<string, string> }

// the commands that install the core and its peers at the core's ranges, then run init: the hint of
// init without package.json and the install block of the README and getting started
export function installCommands(core: InstallManifest): string[] {
	const peers = SITE_PEERS.map((name) => {
		const range = core.peerDependencies?.[name]
		if (range === undefined) throw new Error(`${core.name} declares no peer ${name}`)
		return `'${name}@${range}'`
	})
	return [
		`pnpm add --save-exact ${core.name}@${core.version} ${peers.join(' ')}`,
		`pnpm ${APPROVE_BUILDS_ARGS.join(' ')}`,
		`pnpm exec ${BIN} ${NAME}`,
	]
}

// the optional peers of the core init gives a site, at the core's ranges: the S3 SDK opens the bucket
// for the R2 secrets the template CI always passes, Prettier with its Astro plugin and markdownlint run
// the format:check and lint:md scripts the site's CI runs
export const SITE_OPTIONAL_PEERS = [
	S3_PACKAGE,
	'prettier',
	'prettier-plugin-astro',
	'markdownlint-cli2',
] as const

// the devDependencies init gives a site: husky runs the commit-msg hook install writes, and the
// optional peers of SITE_OPTIONAL_PEERS
export function siteDevDependencies(core: InstallManifest): Record<string, string> {
	const peers = SITE_OPTIONAL_PEERS.map((name) => {
		const range = core.peerDependencies?.[name]
		if (range === undefined) throw new Error(`${core.name} declares no peer ${name}`)
		return [name, range] as const
	})
	return { [HUSKY]: HUSKY_RANGE, ...Object.fromEntries(peers) }
}

type SiteManifest = {
	type?: unknown
	version?: unknown
	packageManager?: unknown
	scripts?: Record<string, string>
	dependencies?: Record<string, string>
	devDependencies?: Record<string, string>
}

// `pnpm@<version>` of the pnpm that runs init, from the user agent it gives its scripts and bins
// (`pnpm/11.14.0 npm/? node/v24.13.0 darwin arm64`); undefined under another package manager
export const pnpmFromUserAgent = (agent: string | undefined): string | undefined => {
	const version = /^pnpm\/(\d+\.\d+\.\d+\S*)/.exec(agent ?? '')?.[1]
	return version === undefined ? undefined : `pnpm@${version}`
}

// each template by the path it takes in the site, sorted
export function templateFiles(coreRoot: string): { source: string; target: string }[] {
	const directory = path.join(coreRoot, TEMPLATE_DIR)
	return readdirSync(directory, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => {
			const source = path.join(entry.parentPath, entry.name)
			const relative = path.relative(directory, source).split(path.sep)
			relative[relative.length - 1] = RENAMED[entry.name] ?? entry.name
			return { source, target: relative.join('/') }
		})
		.sort((a, b) => (a.target < b.target ? -1 : a.target > b.target ? 1 : 0))
}

// the files whose presence stops init
export const skeletonFiles = (coreRoot: string): string[] =>
	[...templateFiles(coreRoot).map(({ target }) => target), ...GENERATED_FILES]
		.filter((file) => file !== WORKSPACE_FILE)
		.sort()

export function readBuildCommit(coreRoot: string): string | undefined {
	const file = path.join(coreRoot, BUILD_COMMIT_FILE)
	const commit = existsSync(file) ? readFileSync(file, 'utf8').trim() : ''
	return SHA.test(commit) ? commit : undefined
}

// the `uses` value of the site's workflow: site.yml of the core at the commit it was built from
export const siteWorkflowRef = (core: CoreManifest, commit: string | undefined): string =>
	`${coreRepository(core)}/.github/workflows/site.yml@${commit ?? SHA_PLACEHOLDER} # v${core.version}`

// the indentation of the first indented line, so the merged file keeps the site's style
const indentOf = (text: string): string => /^([ \t]+)\S/m.exec(text)?.[1] ?? '\t'

// the keys init adds to the site's package.json, none of which it overwrites: each of
// `devDependencies` the site does not already depend on; `packageManager` only when the pnpm running
// init is known
export function mergeManifest(
	text: string,
	packageManager: string | undefined,
	devDependencies: Record<string, string>,
): { text: string; added: string[] } {
	const manifest = JSON.parse(text) as SiteManifest
	const added: string[] = []
	const next: SiteManifest & Record<string, unknown> = { ...manifest }
	if (manifest.type === undefined) {
		next.type = 'module'
		added.push('"type": "module"')
	}
	if (manifest.version === undefined) {
		next.version = SITE_VERSION
		added.push(`"version": "${SITE_VERSION}"`)
	}
	if (manifest.packageManager === undefined && packageManager !== undefined) {
		next.packageManager = packageManager
		added.push(`"packageManager": "${packageManager}"`)
	}
	const scripts = { ...manifest.scripts }
	for (const [name, script] of Object.entries(SITE_SCRIPTS))
		if (scripts[name] === undefined) {
			scripts[name] = script
			added.push(`script ${name}`)
		}
	next.scripts = scripts
	for (const [name, range] of Object.entries(devDependencies))
		if (
			manifest.dependencies?.[name] === undefined &&
			manifest.devDependencies?.[name] === undefined
		) {
			next.devDependencies = { ...next.devDependencies, [name]: range }
			added.push(`devDependency ${name}`)
		}
	if (added.length === 0) return { text, added }
	return { text: `${JSON.stringify(next, null, indentOf(text))}\n`, added }
}

// the template's `allowBuilds` entries the site's workspace file lacks or leaves undecided (pnpm writes
// a placeholder string for an ignored build); a value the site decided stays
export function mergeWorkspace(text: string, template: string): { text: string; added: string[] } {
	const allow = (parse(template) as { allowBuilds: Record<string, boolean> }).allowBuilds
	const document = parseDocument(text)
	const added: string[] = []
	for (const [name, value] of Object.entries(allow))
		if (typeof document.getIn(['allowBuilds', name]) !== 'boolean') {
			document.setIn(['allowBuilds', name], value)
			added.push(name)
		}
	return added.length === 0 ? { text, added } : { text: document.toString(), added }
}

function writeDescriptor(context: CliContext): void {
	const digest = computeConfigDigest(loadImageConfig(context.root))
	const file = path.join(context.root, RELEASE_DESCRIPTOR_RELATIVE_PATH)
	mkdirSync(path.dirname(file), { recursive: true })
	writeFileSync(
		file,
		serializeReleaseDescriptor(
			buildReleaseDescriptor({ active: false, manifest: buildEmptyManifest(digest) }),
		),
	)
	context.out(`  wrote ${label(context, file)}`)
}

export async function init(context: CliContext): Promise<number> {
	const core = JSON.parse(
		readFileSync(path.join(context.coreRoot, 'package.json'), 'utf8'),
	) as InstallManifest
	const manifestFile = path.join(context.root, 'package.json')
	if (!existsSync(manifestFile)) {
		context.err(
			`${NAME} FAIL: ${label(context, manifestFile)}: missing; install the core and its peers first:`,
		)
		for (const line of installCommands(core)) context.err(`  ${line}`)
		return 1
	}
	const manifestText = readFileSync(manifestFile, 'utf8')
	const packageManager = pnpmFromUserAgent(context.env.npm_config_user_agent)
	const merged = mergeManifest(manifestText, packageManager, siteDevDependencies(core))
	const missingPackageManager =
		(JSON.parse(manifestText) as SiteManifest).packageManager === undefined &&
		packageManager === undefined

	const existing = skeletonFiles(context.coreRoot).filter((file) =>
		existsSync(path.join(context.root, file)),
	)
	if (existing.length > 0) {
		context.err(
			existing.includes(SITE_CONFIG_PATH)
				? `${NAME} FAIL: ${SITE_CONFIG_PATH} already exists: the root is a site already, and these files of the skeleton exist:`
				: `${NAME} FAIL: files of the skeleton already exist:`,
		)
		for (const file of existing)
			context.err(`  ${label(context, path.join(context.root, file))}`)
		context.err('Nothing was written.')
		return 1
	}
	const foreign = siteItems(context.root, readCoreBundle(context.coreRoot).items).filter(
		(item) => inspect(item).state === 'foreign',
	)
	if (foreign.length > 0) {
		context.err(
			`${NAME} FAIL: the site has its own files under the names of the core's skills, agents and commit-msg hook:`,
		)
		for (const item of foreign)
			context.err(`  ${label(context, path.join(context.root, item.sitePath))}`)
		context.err('Nothing was written.')
		return 1
	}

	const workspaceFile = path.join(context.root, WORKSPACE_FILE)
	const workspace = existsSync(workspaceFile)
		? mergeWorkspace(
				readFileSync(workspaceFile, 'utf8'),
				readFileSync(path.join(context.coreRoot, TEMPLATE_DIR, WORKSPACE_FILE), 'utf8'),
			)
		: undefined

	const commit = readBuildCommit(context.coreRoot)
	const workflowRef = siteWorkflowRef(core, commit)
	for (const { source, target } of templateFiles(context.coreRoot)) {
		if (target === WORKSPACE_FILE && workspace !== undefined) continue
		const file = path.join(context.root, target)
		mkdirSync(path.dirname(file), { recursive: true })
		const bytes = readFileSync(source)
		writeFileSync(
			file,
			target === CI_WORKFLOW
				? bytes.toString('utf8').replace(WORKFLOW_PLACEHOLDER, workflowRef)
				: bytes,
		)
		context.out(`  wrote ${label(context, file)}`)
	}
	if (merged.added.length > 0) {
		writeFileSync(manifestFile, merged.text)
		context.out(`  added to ${label(context, manifestFile)}: ${merged.added.join(', ')}`)
	}
	if (workspace !== undefined && workspace.added.length > 0) {
		writeFileSync(workspaceFile, workspace.text)
		context.out(
			`  added to ${label(context, workspaceFile)}: allowBuilds ${workspace.added.join(', ')}`,
		)
	}

	for (const step of [configResolve, layoutTokens, imagesPublicInit]) {
		const code = await step(context)
		if (code !== 0) return code
	}
	writeDescriptor(context)
	// before install, so the block of the core lands after the site's own section
	const agentsFile = path.join(context.root, AGENTS_FILE)
	const agents = withCommitsSection(
		existsSync(agentsFile) ? readFileSync(agentsFile, 'utf8') : undefined,
	)
	if (agents !== undefined) {
		writeFileSync(agentsFile, agents)
		context.out(`  added the "Commits" section to ${label(context, agentsFile)}`)
	}
	const installed = install(context)
	if (installed !== 0) return installed

	if (missingPackageManager)
		context.err(
			`${NAME} WARN: ${label(context, manifestFile)}: no "packageManager" written, since init did not run under pnpm; the site's CI needs "packageManager": "pnpm@<version>"`,
		)
	if (commit === undefined)
		context.err(
			`${NAME} WARN: ${label(context, path.join(context.root, CI_WORKFLOW))}: ${core.name} ${core.version} records no build commit (built outside git); replace ${SHA_PLACEHOLDER} with the commit of https://github.com/${coreRepository(core)} that released ${core.version}, the merge on main that sets its version`,
		)
	const where = context.root === context.cwd ? '' : ` in ${label(context, context.root)}`
	context.out(`${NAME} OK (${core.name} ${core.version})`)
	context.out(
		`  next: run pnpm install${where}, which now runs the build scripts the skeleton allows;`,
	)
	context.out(
		`  replace the example values of ${SITE_CONFIG_PATH}, then run ${command(context, 'config resolve')};`,
	)
	context.out(
		`  astro build passes on the skeleton as it is; then ${command(context, 'dist budget --write')} records the weights of the pages of ${PAGE_BUDGET_PATH},`,
	)
	context.out(
		commit === undefined
			? `  and ${command(context, 'check')} passes once ${SHA_PLACEHOLDER} in ${CI_WORKFLOW} is replaced`
			: `  and ${command(context, 'check')} passes`,
	)
	return 0
}
