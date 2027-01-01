import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'
import { parse } from 'yaml'

import { SITE_CONFIG_PATH } from '../../config/lock.ts'
import { CONSUMER_ENV } from '../../consumer-env.ts'
import { CORE_ROOT } from '../../core-root.ts'
import {
	PAGE_BUDGET_PATH,
	parsePageBudget,
	unwrittenPages,
} from '../../lib/built-site/page-budget.ts'
import { parseCommitRules } from '../../lib/commit-message.ts'
import { computeConfigDigest, loadImageConfig } from '../../lib/images/build/config.ts'
import { loadReleaseDescriptor } from '../../lib/images/release.ts'
import { LIGHTHOUSE_PATH, parseLighthouseConfig } from '../../lib/lighthouse.ts'
import {
	declaredTokens,
	layoutTokens,
	parseTokenList,
	THEME_FILE,
	themeTokenProblems,
} from '../../theme/tokens.ts'
import { CORE_TOKENS_FILE } from '../../theme/tokens-plugin.ts'
import { runAstrumScena } from '../__fixtures__/index.ts'
import { S3_PACKAGE } from '../images/s3-client.ts'
import { AGENTS_FILE, BLOCK_BEGIN } from '../install/agents-md.ts'
import { HOOK_COMMAND, HOOK_FILE } from '../install/commit-msg-hook.ts'
import { GATES } from '../registry.ts'
import { type CoreManifest, coreRepository } from './check-core-version.ts'
import {
	BUILD_COMMIT_FILE,
	CI_WORKFLOW,
	COMMITS_SECTION_TEXT,
	GENERATED_FILES,
	mergeManifest,
	mergeWorkspace,
	pnpmFromUserAgent,
	SHA_PLACEHOLDER,
	SITE_OPTIONAL_PEERS,
	SITE_PEERS,
	SITE_SCRIPTS,
	SITE_VERSION,
	siteDevDependencies,
	skeletonFiles,
	TEMPLATE_DIR,
	templateFiles,
	withCommitsSection,
	WORKSPACE_FILE,
} from './init.ts'

const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-init-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

const COMMIT = 'a'.repeat(40)
const core = JSON.parse(
	readFileSync(path.join(CORE_ROOT, 'package.json'), 'utf8'),
) as CoreManifest & { peerDependencies: Record<string, string> }
const template = (file: string): string =>
	readFileSync(path.join(CORE_ROOT, TEMPLATE_DIR, file), 'utf8')

// this checkout as an installed core whose build recorded `commit`, or none
function coreBuiltFrom(commit: string | undefined): string {
	const root = path.join(scratch, `core-${commit ?? 'none'}`)
	mkdirSync(path.join(root, 'dist'), { recursive: true })
	for (const entry of readdirSync(CORE_ROOT))
		if (entry !== 'dist') symlinkSync(path.join(CORE_ROOT, entry), path.join(root, entry))
	if (commit !== undefined) writeFileSync(path.join(root, BUILD_COMMIT_FILE), `${commit}\n`)
	return root
}
const builtCore = coreBuiltFrom(COMMIT)

let sites = 0
function makeRoot(manifest: string | null = '{ "name": "site", "private": true }\n'): string {
	const root = path.join(scratch, `site-${++sites}`)
	mkdirSync(root)
	if (manifest !== null) writeFileSync(path.join(root, 'package.json'), manifest)
	return root
}

const PNPM_AGENT = 'pnpm/11.14.0 npm/? node/v24.13.0 darwin arm64'
const init = (
	root: string,
	coreRoot = builtCore,
	env: Record<string, string> = { npm_config_user_agent: PNPM_AGENT },
) => runAstrumScena(root, ['init'], { coreRoot, env })
const check = (root: string) => runAstrumScena(root, ['check'], { coreRoot: builtCore })

// the step after the build: a stand-in build of the skeleton's pages, measured into its page budget
async function recordBudget(root: string): Promise<void> {
	const budget = parsePageBudget(parse(readFileSync(path.join(root, PAGE_BUDGET_PATH), 'utf8')))
	for (const { route } of budget.pages) {
		mkdirSync(path.join(root, 'dist', route), { recursive: true })
		writeFileSync(path.join(root, 'dist', route, 'index.html'), '<style>p{}</style><p>page</p>')
	}
	const written = await runAstrumScena(root, ['dist', 'budget', '--write'], {
		coreRoot: builtCore,
	})
	expect(written.status, written.stderr).toBe(0)
}

// the reusable workflow the skeleton's ci.yml calls, as this repository ships it
const siteWorkflow = parse(
	readFileSync(path.join(CORE_ROOT, '..', '..', '.github', 'workflows', 'site.yml'), 'utf8'),
) as { on: { workflow_call: { inputs: object; secrets: object } } }

type Watermarked = { images: { watermark: { assets: { file: string; sha256: string }[] } } }

// every file of the tree by its path, to tell whether a run changed any byte
const snapshot = (root: string): Map<string, string> =>
	new Map(
		readdirSync(root, { recursive: true, withFileTypes: true })
			.filter((entry) => entry.isFile())
			.map((entry) => path.join(entry.parentPath, entry.name))
			.map((file) => [path.relative(root, file), readFileSync(file, 'base64')]),
	)

describe('astrum-scena init', () => {
	it('writes the skeleton, on which every gate passes', async () => {
		const root = makeRoot()
		const result = await init(root)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stderr).toBe('')
		for (const file of skeletonFiles(builtCore))
			expect(readdirSync(path.join(root, path.dirname(file)))).toContain(path.basename(file))
		for (const { target } of templateFiles(builtCore))
			expect(result.stdout).toContain(`  wrote ${target}\n`)
		expect(JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))).toEqual({
			name: 'site',
			private: true,
			type: 'module',
			version: '0.1.0',
			packageManager: 'pnpm@11.14.0',
			scripts: {
				dev: 'astro dev',
				build: 'astro build',
				'check:site': 'astrum-scena check',
				'config:resolve': 'astrum-scena config resolve',
				'layout:tokens': 'astrum-scena layout-tokens',
				'photos:identify': 'astrum-scena photos identify',
				format: 'prettier --write .',
				'format:check': 'prettier --check .',
				'lint:md': SITE_SCRIPTS['lint:md'],
				prepare: 'husky',
			},
			// the template CI passes the R2 secrets, and the live checks open the bucket through the SDK;
			// the format and Markdown steps of its gates run the site's Prettier and markdownlint
			devDependencies: {
				husky: '^9.1.7',
				...Object.fromEntries(
					SITE_OPTIONAL_PEERS.map((name) => [name, core.peerDependencies[name]]),
				),
			},
		})
		const agents = readFileSync(path.join(root, AGENTS_FILE), 'utf8')
		expect(agents.startsWith(COMMITS_SECTION_TEXT)).toBe(true)
		expect(agents.indexOf(BLOCK_BEGIN)).toBeGreaterThan(COMMITS_SECTION_TEXT.length - 1)
		expect(parseCommitRules(agents)).toEqual({
			types: [
				'feat',
				'fix',
				'docs',
				'style',
				'refactor',
				'test',
				'chore',
				'perf',
				'build',
				'ci',
				'revert',
			],
			scopes: ['content'],
		})
		expect(readFileSync(path.join(root, HOOK_FILE), 'utf8')).toContain(HOOK_COMMAND)

		const config = parse(readFileSync(path.join(root, SITE_CONFIG_PATH), 'utf8')) as Watermarked
		for (const asset of config.images.watermark.assets) {
			const bytes = readFileSync(path.join(root, asset.file))
			expect(createHash('sha256').update(bytes).digest('hex')).toBe(asset.sha256)
		}

		expect(result.stdout).toContain('then astrum-scena dist budget --write records the weights')

		// before a build has measured its pages only the page budget fails, and names its writer
		const unbuilt = await check(root)
		expect(unbuilt.status).toBe(1)
		for (const gate of GATES.filter((name) => name !== 'page-budget'))
			expect(unbuilt.stdout).toContain(`check ${gate} OK`)
		expect(unbuilt.stderr).toBe(
			`check page-budget FAIL: ${PAGE_BUDGET_PATH} records no budget for home /en/, contacts /en/contacts/; build the site, then run astrum-scena dist budget --write\n`,
		)

		await recordBudget(root)
		const gates = await check(root)
		expect(gates.status, `${gates.stdout}${gates.stderr}`).toBe(0)
		for (const gate of GATES) expect(gates.stdout).toContain(`check ${gate} OK`)
		expect(gates.stdout).toContain('the workflows run site.yml')
	})

	it('passes the format and Markdown scripts the gates job of the CI runs, src/content left out', async () => {
		const root = makeRoot()
		expect((await init(root)).status).toBe(0)
		// the core as the site installs it, and the tools of this repository at the core's ranges
		mkdirSync(path.join(root, 'node_modules', path.dirname(core.name)), { recursive: true })
		symlinkSync(CORE_ROOT, path.join(root, 'node_modules', core.name))
		const bin = path.join(CORE_ROOT, '..', '..', 'node_modules', '.bin')
		const script = (name: string) =>
			spawnSync('sh', ['-c', SITE_SCRIPTS[name]!], {
				cwd: root,
				encoding: 'utf8',
				env: { PATH: `${bin}${path.delimiter}${process.env.PATH ?? ''}` },
			})
		// the skills and agents install wrote are linted with the rest and pass the preset
		expect(readdirSync(path.join(root, '.claude', 'skills')).length).toBeGreaterThan(0)
		for (const name of ['format:check', 'lint:md']) {
			const result = script(name)
			expect(result.status, `${name}: ${result.stdout}${result.stderr}`).toBe(0)
		}

		const content = path.join(root, 'src', 'content', 'legal', 'draft.en.md')
		writeFileSync(content, '#  Draft   \n\n\n* one\n+ two\n')
		for (const name of ['format:check', 'lint:md']) expect(script(name).status, name).toBe(0)

		const ownSkill = path.join(root, '.claude', 'skills', 'site-own')
		mkdirSync(ownSkill)
		writeFileSync(path.join(ownSkill, 'SKILL.md'), '#Own skill\n')
		const skill = script('lint:md')
		expect(skill.status).toBe(1)
		expect(`${skill.stdout}${skill.stderr}`).toContain('.claude/skills/site-own/SKILL.md:1')
		rmSync(ownSkill, { recursive: true })

		writeFileSync(path.join(root, 'README.md'), '#Site\n')
		writeFileSync(
			path.join(root, 'src', 'theme', 'extra.css'),
			'.extra{color:var(--color-accent)}\n',
		)
		const format = script('format:check')
		expect(format.status).toBe(1)
		expect(`${format.stdout}${format.stderr}`).toContain('src/theme/extra.css')
		const markdown = script('lint:md')
		expect(markdown.status).toBe(1)
		expect(`${markdown.stdout}${markdown.stderr}`).toContain('README.md:1')
	})

	it('writes a ci.yml whose caller job runs site.yml with what site.yml declares', async () => {
		const root = makeRoot()
		expect((await init(root)).status).toBe(0)
		const workflow = parse(readFileSync(path.join(root, CI_WORKFLOW), 'utf8')) as {
			name?: string
			jobs: {
				site: {
					uses: string
					permissions: object
					with?: object
					secrets?: object
				}
			}
		}
		// GitHub lists the checks of a workflow without a name under the path of its file
		expect(workflow.name).toBe('CI')
		const { site } = workflow.jobs
		expect(site.uses).toBe(`${coreRepository(core)}/.github/workflows/site.yml@${COMMIT}`)
		expect(readFileSync(path.join(root, CI_WORKFLOW), 'utf8')).toContain(
			`site.yml@${COMMIT} # v${core.version}\n`,
		)
		expect(site.permissions).toEqual({
			contents: 'read',
			actions: 'read',
			deployments: 'write',
		})
		const { inputs, secrets } = siteWorkflow.on.workflow_call
		for (const key of Object.keys(site.with ?? {})) expect(Object.keys(inputs)).toContain(key)
		for (const key of Object.keys(site.secrets ?? {}))
			expect(Object.keys(secrets)).toContain(key)
	})

	it('keeps every gate green after an edit of origin and config resolve', async () => {
		const root = makeRoot()
		expect((await init(root)).status).toBe(0)
		const config = path.join(root, SITE_CONFIG_PATH)
		writeFileSync(
			config,
			readFileSync(config, 'utf8').replace(
				'origin: https://example.com',
				'origin: https://photos.example.org',
			),
		)
		const resolved = await runAstrumScena(root, ['config', 'resolve'], { coreRoot: builtCore })
		expect(resolved.status, resolved.stderr).toBe(0)
		await recordBudget(root)
		expect(loadReleaseDescriptor(root).descriptor.configDigest).not.toBe(
			computeConfigDigest(loadImageConfig(root)),
		)
		const result = await check(root)
		expect(result.status, `${result.stdout}${result.stderr}`).toBe(0)
		for (const gate of GATES) expect(result.stdout).toContain(`check ${gate} OK`)
	})

	it("fails on the site's own skill under a name of the core's and changes nothing", async () => {
		const root = makeRoot()
		const skill = path.join(root, '.claude', 'skills', 'validate')
		mkdirSync(skill, { recursive: true })
		writeFileSync(path.join(skill, 'SKILL.md'), '# my own validate\n')
		const before = snapshot(root)
		const result = await init(root)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain("names of the core's skills, agents and commit-msg hook")
		expect(result.stderr).toContain('  .claude/skills/validate\n')
		expect(snapshot(root)).toEqual(before)
	})

	it('keeps the "Commits" section of an AGENTS.md the site has, which commit-msg reads', async () => {
		const root = makeRoot()
		const own =
			'# Site rules\n\n## Commits\n\n- the types: `feat` — and the scopes: `gallery` —\n'
		writeFileSync(path.join(root, AGENTS_FILE), own)
		const result = await init(root)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).not.toContain('"Commits" section')
		const agents = readFileSync(path.join(root, AGENTS_FILE), 'utf8')
		expect(agents.startsWith(own)).toBe(true)
		expect(agents).toContain(BLOCK_BEGIN)
		writeFileSync(path.join(root, 'MSG'), 'feat(gallery): x\n')
		const ok = await runAstrumScena(root, ['commit-msg', '--file', 'MSG'], {
			coreRoot: builtCore,
		})
		expect(ok.status, ok.stderr).toBe(0)
		writeFileSync(path.join(root, 'MSG'), 'fix(content): x\n')
		const bad = await runAstrumScena(root, ['commit-msg', '--file', 'MSG'], {
			coreRoot: builtCore,
		})
		expect(bad.status).toBe(1)
	})

	it('adds the "Commits" section to an AGENTS.md without one, before the block', async () => {
		const root = makeRoot()
		writeFileSync(path.join(root, AGENTS_FILE), '# Site rules\n')
		const result = await init(root)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain('  added the "Commits" section to AGENTS.md\n')
		const agents = readFileSync(path.join(root, AGENTS_FILE), 'utf8')
		expect(agents.startsWith(`# Site rules\n\n${COMMITS_SECTION_TEXT}\n${BLOCK_BEGIN}`)).toBe(
			true,
		)
	})

	it('adds no packageManager and warns when init does not run under pnpm', async () => {
		const root = makeRoot()
		const result = await init(root, builtCore, { npm_config_user_agent: 'npm/11.0.0 node/v24' })
		expect(result.status, result.stderr).toBe(0)
		expect(result.stderr).toContain('init WARN: package.json: no "packageManager" written')
		const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as object
		expect(manifest).not.toHaveProperty('packageManager')
		const bare = await init(makeRoot(), builtCore, {})
		expect(bare.stderr).toContain('no "packageManager" written')
	})

	it('keeps the packageManager the site has', async () => {
		const root = makeRoot('{ "name": "site", "packageManager": "pnpm@10.0.0" }\n')
		const result = await init(root)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stderr).toBe('')
		const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as object
		expect(manifest).toHaveProperty('packageManager', 'pnpm@10.0.0')
	})

	it('fails on a root that is a site already and changes nothing', async () => {
		const root = makeRoot()
		expect((await init(root)).status).toBe(0)
		const before = snapshot(root)
		const again = await init(root)
		expect(again.status).toBe(1)
		expect(again.stderr).toContain('init FAIL: site.yaml already exists')
		for (const file of skeletonFiles(builtCore)) expect(again.stderr).toContain(`  ${file}\n`)
		expect(snapshot(root)).toEqual(before)
	})

	it('fails on a file of the skeleton and writes nothing', async () => {
		const root = makeRoot()
		mkdirSync(path.join(root, path.dirname(THEME_FILE)), { recursive: true })
		writeFileSync(path.join(root, THEME_FILE), ':root {}\n')
		const before = snapshot(root)
		const result = await init(root)
		expect(result.status).toBe(1)
		expect(result.stderr).toBe(
			`init FAIL: files of the skeleton already exist:\n  ${THEME_FILE}\nNothing was written.\n`,
		)
		expect(snapshot(root)).toEqual(before)
	})

	it('asks for the core and its peers on a root without package.json', async () => {
		const root = makeRoot(null)
		const result = await init(root)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('package.json: missing')
		const peers = SITE_PEERS.map((name) => `'${name}@${core.peerDependencies[name]}'`)
		expect(result.stderr.split('\n').slice(1, 4)).toEqual([
			`  pnpm add --save-exact ${core.name}@${core.version} ${peers.join(' ')}`,
			'  pnpm approve-builds esbuild',
			'  pnpm exec astrum-scena init',
		])
		expect(readdirSync(root)).toEqual([])
	})

	it('needs an existing root', async () => {
		const result = await runAstrumScena(scratch, ['init', '--root', 'missing'])
		expect(result.status).toBe(2)
		expect(result.stderr).toContain('missing: not a directory')
	})

	it('writes a placeholder SHA and warns when the core records no build commit', async () => {
		const root = makeRoot()
		const result = await init(root, coreBuiltFrom(undefined))
		expect(result.status, result.stderr).toBe(0)
		expect(result.stderr).toMatch(
			/^init WARN: \.github\/workflows\/ci\.yml: .* records no build commit/,
		)
		expect(readFileSync(path.join(root, CI_WORKFLOW), 'utf8')).toContain(
			`/.github/workflows/site.yml@${SHA_PLACEHOLDER} # v${core.version}\n`,
		)
	})

	it('merges the allowBuilds of the template into the workspace file pnpm add wrote', async () => {
		const root = makeRoot()
		writeFileSync(
			path.join(root, WORKSPACE_FILE),
			'allowBuilds:\n  esbuild: set this to true or false\n',
		)
		const result = await init(root)
		expect(result.status, result.stderr).toBe(0)
		const allow = (parse(template(WORKSPACE_FILE)) as { allowBuilds: object }).allowBuilds
		expect(parse(readFileSync(path.join(root, WORKSPACE_FILE), 'utf8'))).toEqual({
			allowBuilds: allow,
		})
	})
})

describe('mergeManifest', () => {
	const DEV = siteDevDependencies(core)
	// each package init adds, at a version of the site's own
	const PINNED = Object.fromEntries(Object.keys(DEV).map((name) => [name, '1.0.0']))

	it('takes the range of each optional peer it adds from the core', () => {
		expect(SITE_OPTIONAL_PEERS).toEqual([
			S3_PACKAGE,
			'prettier',
			'prettier-plugin-astro',
			'markdownlint-cli2',
		])
		expect(DEV).toEqual({
			husky: '^9.1.7',
			...Object.fromEntries(
				SITE_OPTIONAL_PEERS.map((name) => [name, core.peerDependencies[name]]),
			),
		})
		for (const name of SITE_OPTIONAL_PEERS) expect(DEV[name], name).toMatch(/^\^\d/)
		expect(() => siteDevDependencies({ ...core, peerDependencies: {} })).toThrow(
			`declares no peer ${S3_PACKAGE}`,
		)
	})

	it('adds only the missing keys and scripts', () => {
		const text = '{\n  "name": "site",\n  "type": "module",\n  "scripts": { "build": "x" }\n}\n'
		const { text: merged, added } = mergeManifest(text, 'pnpm@11.14.0', DEV)
		expect(added).toEqual([
			`"version": "${SITE_VERSION}"`,
			'"packageManager": "pnpm@11.14.0"',
			'script dev',
			'script check:site',
			'script config:resolve',
			'script layout:tokens',
			'script photos:identify',
			'script format',
			'script format:check',
			'script lint:md',
			'script prepare',
			'devDependency husky',
			...SITE_OPTIONAL_PEERS.map((name) => `devDependency ${name}`),
		])
		expect(merged).toMatch(/^\{\n {2}"name"/)
		expect((JSON.parse(merged) as { scripts: object }).scripts).toMatchObject({ build: 'x' })
	})

	it('leaves a complete manifest as it is', () => {
		const text = JSON.stringify({
			type: 'module',
			version: '1.0.0',
			packageManager: 'pnpm@9.0.0',
			scripts: SITE_SCRIPTS,
			devDependencies: PINNED,
		})
		expect(mergeManifest(text, 'pnpm@11.14.0', DEV)).toEqual({ text, added: [] })
	})

	it("keeps the site's own prepare script and its husky among the dependencies", () => {
		const scripts = { ...SITE_SCRIPTS, prepare: 'pnpm build' }
		const text = JSON.stringify({
			type: 'module',
			version: '1.0.0',
			scripts,
			dependencies: PINNED,
		})
		expect(mergeManifest(text, undefined, DEV)).toEqual({ text, added: [] })
		const devOnly = JSON.stringify({
			type: 'module',
			version: '1.0.0',
			scripts,
			devDependencies: { prettier: '3.0.0' },
		})
		const merged = mergeManifest(devOnly, undefined, DEV)
		expect(merged.added).toEqual(
			Object.keys(DEV)
				.filter((name) => name !== 'prettier')
				.map((name) => `devDependency ${name}`),
		)
		expect(JSON.parse(merged.text)).toMatchObject({
			scripts: { prepare: 'pnpm build' },
			devDependencies: { ...DEV, prettier: '3.0.0' },
		})
	})

	it('adds no packageManager when the pnpm running init is unknown', () => {
		const text = JSON.stringify({
			type: 'module',
			version: '1.0.0',
			scripts: SITE_SCRIPTS,
			devDependencies: PINNED,
		})
		expect(mergeManifest(text, undefined, DEV)).toEqual({ text, added: [] })
	})
})

describe('withCommitsSection', () => {
	it('appends the section after a blank line, or makes it the whole file', () => {
		expect(withCommitsSection(undefined)).toBe(COMMITS_SECTION_TEXT)
		expect(withCommitsSection('')).toBe(COMMITS_SECTION_TEXT)
		expect(withCommitsSection('# Rules')).toBe(`# Rules\n\n${COMMITS_SECTION_TEXT}`)
		expect(withCommitsSection('# Rules\n')).toBe(`# Rules\n\n${COMMITS_SECTION_TEXT}`)
	})

	it('leaves a file with a "Commits" section as it is', () => {
		expect(withCommitsSection('# Rules\n\n## Commits\n\nOur own.\n')).toBeUndefined()
		expect(withCommitsSection('# Rules\n\n## Commits and more\n')).toContain('## Commits\n')
	})
})

describe('pnpmFromUserAgent', () => {
	it('reads the version of pnpm only', () => {
		expect(pnpmFromUserAgent(PNPM_AGENT)).toBe('pnpm@11.14.0')
		expect(pnpmFromUserAgent('npm/11.0.0 node/v24.13.0 darwin arm64')).toBeUndefined()
		expect(pnpmFromUserAgent('yarn/4.0.0 npm/? node/v24')).toBeUndefined()
		expect(pnpmFromUserAgent(undefined)).toBeUndefined()
	})
})

describe('mergeWorkspace', () => {
	it('keeps a decided value', () => {
		const text = 'allowBuilds:\n  esbuild: false\n  sharp: true\n  workerd: true\n'
		expect(mergeWorkspace(text, template(WORKSPACE_FILE))).toEqual({ text, added: [] })
	})
})

describe('the site templates', () => {
	it('define every required and theme token of the theme contract', () => {
		const tokens = parseTokenList(readFileSync(CORE_TOKENS_FILE, 'utf8'), CORE_TOKENS_FILE)
		expect(themeTokenProblems(template(THEME_FILE), tokens, layoutTokens())).toEqual([])
		expect(
			declaredTokens(template(THEME_FILE)).some((name) =>
				name.startsWith('--color-dimension-'),
			),
		).toBe(false)
	})

	it('pin the watermark of site.yaml by the sha256 of its file', () => {
		const config = parse(template('site.yaml')) as Watermarked
		for (const asset of config.images.watermark.assets) {
			const bytes = readFileSync(path.join(CORE_ROOT, TEMPLATE_DIR, asset.file))
			expect(createHash('sha256').update(bytes).digest('hex')).toBe(asset.sha256)
		}
	})

	it('list the public environment variables of the core in .env.example', () => {
		const names = [...template('.env.example').matchAll(/^(?:# )?([A-Z][A-Z0-9_]+)=/gm)].map(
			([, name]) => name,
		)
		const publicNames = Object.entries(CONSUMER_ENV)
			.filter(([, { scope }]) => scope === 'public')
			.map(([name]) => name)
		expect(names.sort()).toEqual(publicNames.sort())
	})

	it("write a Lighthouse config and a page budget the core's schemas accept, the budget unrecorded", () => {
		const lighthouse = parseLighthouseConfig(parse(template(LIGHTHOUSE_PATH)))
		const budget = parsePageBudget(parse(template(PAGE_BUDGET_PATH)))
		expect(lighthouse.groups.flat()).toEqual(budget.pages.map(({ route }) => route))
		expect(unwrittenPages(budget)).toEqual(budget.pages)
		for (const file of [LIGHTHOUSE_PATH, PAGE_BUDGET_PATH])
			expect(templateFiles(CORE_ROOT).map(({ target }) => target)).toContain(file)
	})

	it('are named apart from the generated files', () => {
		const targets = templateFiles(CORE_ROOT).map(({ target }) => target)
		expect(targets).toContain('.gitignore')
		for (const file of GENERATED_FILES) expect(targets).not.toContain(file)
	})
})
