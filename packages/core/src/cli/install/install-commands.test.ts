import {
	existsSync,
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

import { buildSiteConfig } from '../../config/__fixtures__/site-config.ts'
import { writeSiteConfig, writeSiteFiles } from '../../config/__fixtures__/site-files.ts'
import { SITE_EDIT_HINT, SITE_LOCK_PATH } from '../../config/lock.ts'
import { CORE_ROOT } from '../../core-root.ts'
import { runAstrumScena } from '../__fixtures__/index.ts'
import { AGENTS_FILE, BLOCK_BEGIN, BLOCK_END, withBlock } from './agents-md.ts'
import {
	EXTENSION_FIELD,
	KNOWN_PHASES,
	MIGRATION_PHASE,
	readCoreBundle,
	SKILL_ROOTS,
	stamped,
	stampVersion,
} from './bundle.ts'
import { HOOK_COMMAND, HOOK_FILE, HUSKY, HUSKY_RANGE, huskyGaps } from './commit-msg-hook.ts'
import { PRESET_CONFIGS } from './configs.ts'

// `install` and the gate `skills` on temporary sites: neither reads the site config, so a site is a
// directory with a site.yaml

const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-install-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

// a site that runs husky from `prepare`, as init leaves it
const HUSKY_MANIFEST = JSON.stringify({
	scripts: { prepare: HUSKY },
	devDependencies: { [HUSKY]: HUSKY_RANGE },
})

let sites = 0
function makeSite(manifest: string | null = HUSKY_MANIFEST): string {
	const root = writeSiteConfig(path.join(scratch, `site-${++sites}`), 'schemaVersion: 3\n')
	if (manifest !== null) writeFileSync(path.join(root, 'package.json'), manifest)
	return root
}

const bundle = readCoreBundle(CORE_ROOT)
const install = (root: string, coreRoot?: string) =>
	runAstrumScena(root, ['install'], coreRoot ? { coreRoot } : {})
const checkSkills = (root: string) => runAstrumScena(root, ['check', 'skills'])

// every file of the site by its path, to tell which bytes a command changed
function snapshot(root: string): Map<string, string> {
	return new Map(
		readdirSync(root, { recursive: true, withFileTypes: true })
			.filter((entry) => entry.isFile())
			.map((entry) => path.join(entry.parentPath, entry.name))
			.map((file) => [path.relative(root, file), readFileSync(file, 'utf8')]),
	)
}

const write = (file: string, text: string) => {
	mkdirSync(path.dirname(file), { recursive: true })
	writeFileSync(file, text)
}

// a core like the installed one at another version
function coreAt(version: string): string {
	const root = path.join(scratch, `core-${version}`)
	if (existsSync(root)) return root
	mkdirSync(root)
	const manifest = JSON.parse(
		readFileSync(path.join(CORE_ROOT, 'package.json'), 'utf8'),
	) as object
	writeFileSync(path.join(root, 'package.json'), JSON.stringify({ ...manifest, version }))
	for (const directory of ['skills', 'agents', 'presets'])
		symlinkSync(path.join(CORE_ROOT, directory), path.join(root, directory))
	return root
}

const EXTENSION = 'site-extension'
const EXTENSION_SKILL = 'import-demo'

// a package of the site that extends the core with one skill, in node_modules and in the site's
// package.json; `field` replaces the whole extension field
function addExtension(
	root: string,
	{
		version = bundle.version,
		phase,
		field = { skills: 'skills', ...(phase ? { phase } : {}) },
	}: { version?: string; phase?: string; field?: unknown } = {},
): void {
	const packageRoot = path.join(root, 'node_modules', EXTENSION)
	write(
		path.join(packageRoot, 'package.json'),
		JSON.stringify({
			name: EXTENSION,
			version,
			[EXTENSION_FIELD]: field,
		}),
	)
	write(
		path.join(packageRoot, 'skills', EXTENSION_SKILL, 'SKILL.md'),
		`---\nname: ${EXTENSION_SKILL}\n---\n\nImports the demo.\n`,
	)
	write(
		path.join(root, 'package.json'),
		JSON.stringify({ devDependencies: { [EXTENSION]: version } }),
	)
}

// the package gone from node_modules and the site's package.json, its installed skills left behind
function removeExtension(root: string): void {
	rmSync(path.join(root, 'node_modules', EXTENSION), { recursive: true })
	write(path.join(root, 'package.json'), '{}')
}

const closeMigration = (root: string) =>
	writeSiteFiles(root, { ...buildSiteConfig(), migration: { closed: true } })

describe('astrum-scena install', () => {
	it('installs the skills, agents, AGENTS.md block and configs, which check skills passes', async () => {
		const root = makeSite()
		const result = await install(root)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stderr).toBe('')
		for (const skillRoot of SKILL_ROOTS)
			for (const skill of bundle.skills) {
				const directory = path.join(root, skillRoot, skill)
				expect(existsSync(directory), directory).toBe(true)
			}
		const skill = readFileSync(path.join(root, '.claude/skills/validate/SKILL.md'), 'utf8')
		expect(stampVersion(skill)).toBe(bundle.version)
		expect(skill.startsWith('---\nname: validate\n')).toBe(true)
		for (const agent of bundle.agents) {
			expect(existsSync(path.join(root, '.claude/agents', `${agent}.md`))).toBe(true)
			expect(existsSync(path.join(root, '.codex/agents', `${agent}.toml`))).toBe(true)
		}
		const agents = readFileSync(path.join(root, AGENTS_FILE), 'utf8')
		expect(agents.startsWith(`${BLOCK_BEGIN}\n`)).toBe(true)
		expect(agents.endsWith(`${BLOCK_END}\n`)).toBe(true)
		expect(stampVersion(agents)).toBe(bundle.version)
		expect(agents).toContain('accepted-findings.yaml')
		expect(agents).toContain('only the owner writes a')
		for (const config of PRESET_CONFIGS)
			expect(readFileSync(path.join(root, config.file), 'utf8')).toContain(
				`${bundle.name}/${config.entry}`,
			)
		const check = await checkSkills(root)
		expect(check.status, check.stderr).toBe(0)
		expect(check.stdout).toContain(
			`check skills OK (${bundle.skills.length} skills, ${bundle.agents.length} agents of ${bundle.name} ${bundle.version})`,
		)
		const all = await runAstrumScena(root, ['check'])
		expect(all.stdout).toContain('check skills OK')
	})

	it('changes nothing on a second run', async () => {
		const root = makeSite()
		expect((await install(root)).status).toBe(0)
		const before = snapshot(root)
		const again = await install(root)
		expect(again.status, again.stderr).toBe(0)
		expect(again.stdout).toContain('; 0 written,')
		expect(snapshot(root)).toEqual(before)
	})

	it('writes the stamped commit-msg hook that runs the commit-msg command', async () => {
		const root = makeSite()
		const result = await install(root)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain(`  wrote ${HOOK_FILE}\n`)
		const hook = readFileSync(path.join(root, HOOK_FILE), 'utf8')
		expect(hook).toBe(
			`# astrum-scena ${bundle.version}: installed by astrum-scena install; an edit fails astrum-scena check skills\n${HOOK_COMMAND}\n`,
		)
		expect(HOOK_COMMAND).toBe('pnpm exec astrum-scena commit-msg --file "$1"')
		const again = await install(root)
		expect(again.stdout).not.toContain(HOOK_FILE)
		expect(again.stdout).toContain('; 0 written,')
	})

	it('warns, and still installs the hook, when the site does not run husky', async () => {
		const NO_DEPENDENCY = 'no husky in devDependencies'
		const NO_PREPARE = 'no "prepare" script that runs husky'
		for (const [manifest, gaps] of [
			[null, `${NO_DEPENDENCY} and ${NO_PREPARE}`],
			[JSON.stringify({ scripts: { prepare: HUSKY } }), NO_DEPENDENCY],
			[JSON.stringify({ devDependencies: { [HUSKY]: HUSKY_RANGE } }), NO_PREPARE],
		] as const) {
			const root = makeSite(manifest)
			const result = await install(root)
			expect(result.status, result.stderr).toBe(0)
			expect(result.stderr, gaps).toContain(
				`install WARN: package.json has ${gaps}, so git does not run ${HOOK_FILE}`,
			)
			expect(readFileSync(path.join(root, HOOK_FILE), 'utf8')).toContain(HOOK_COMMAND)
		}
	})

	it("refuses the site's own commit-msg hook, naming it, and writes nothing", async () => {
		const root = makeSite()
		write(path.join(root, HOOK_FILE), 'pnpm lint-staged\n')
		const before = snapshot(root)
		const result = await install(root)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(`  ${HOOK_FILE}\n`)
		expect(snapshot(root)).toEqual(before)
	})

	it('refuses a site directory under a core skill name, naming it, and writes nothing', async () => {
		const root = makeSite()
		const own = path.join(root, '.agents/skills/factcheck/SKILL.md')
		write(own, '---\nname: factcheck\n---\n\nThe site skill.\n')
		const before = snapshot(root)
		const result = await install(root)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(
			"the names of the core's skills, agents and commit-msg hook are reserved",
		)
		expect(result.stderr).toContain('  .agents/skills/factcheck\n')
		expect(snapshot(root)).toEqual(before)
		const check = await checkSkills(root)
		expect(check.status).toBe(1)
		expect(check.stderr).toContain('.agents/skills/factcheck: not the copy of')
	})

	it('refuses a site agent under a core agent name', async () => {
		const root = makeSite()
		write(path.join(root, '.claude/agents/factcheck-reviewer.md'), '# my reviewer\n')
		const result = await install(root)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('  .claude/agents/factcheck-reviewer.md\n')
		expect(existsSync(path.join(root, AGENTS_FILE))).toBe(false)
	})

	it('leaves a skill of the site alone', async () => {
		const root = makeSite()
		const own = path.join(root, '.agents/skills/site-notes/SKILL.md')
		write(own, '---\nname: site-notes\n---\n\nNotes.\n')
		expect((await install(root)).status).toBe(0)
		expect(readFileSync(own, 'utf8')).toBe('---\nname: site-notes\n---\n\nNotes.\n')
		expect((await checkSkills(root)).status).toBe(0)
		expect(readFileSync(own, 'utf8')).toBe('---\nname: site-notes\n---\n\nNotes.\n')
	})

	it('keeps the text of AGENTS.md outside the markers byte for byte', async () => {
		const root = makeSite()
		const file = path.join(root, AGENTS_FILE)
		const head = '# AGENTS.md\n\nRules of the site.\n\n'
		const tail = '\n\n## More rules\n\nThe end.\n'
		write(file, `${head}${BLOCK_BEGIN}\nan old block\n${BLOCK_END}${tail}`)
		expect((await install(root)).status).toBe(0)
		const text = readFileSync(file, 'utf8')
		expect(text.startsWith(`${head}${BLOCK_BEGIN}\n<!-- `)).toBe(true)
		expect(text.endsWith(`${BLOCK_END}${tail}`)).toBe(true)
		expect(text).not.toContain('an old block')
	})

	it('fails on broken markers in AGENTS.md before writing anything', async () => {
		const root = makeSite()
		write(path.join(root, AGENTS_FILE), `# Rules\n\n${BLOCK_BEGIN}\nno end\n`)
		const before = snapshot(root)
		const result = await install(root)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(`expected one ${BLOCK_BEGIN} … ${BLOCK_END} block`)
		expect(snapshot(root)).toEqual(before)
	})

	it('keeps a config of the site, warning that it does not extend the preset', async () => {
		const root = makeSite()
		const own = path.join(root, 'eslint.config.mjs')
		write(own, 'export default []\n')
		const extending = path.join(root, '.prettierrc.json')
		write(extending, `"${bundle.name}/prettier"\n`)
		const result = await install(root)
		expect(result.status, result.stderr).toBe(0)
		expect(readFileSync(own, 'utf8')).toBe('export default []\n')
		expect(result.stderr).toContain(
			`install WARN: eslint.config.mjs does not extend the core's ESLint preset ${bundle.name}/eslint`,
		)
		expect(result.stderr).not.toContain('prettier')
		expect(existsSync(path.join(root, 'prettier.config.mjs'))).toBe(false)
	})

	it('keeps a Prettier config in package.json, warning that it does not extend the preset', async () => {
		const root = makeSite()
		const manifest = path.join(root, 'package.json')
		const text = `${JSON.stringify({ name: 'site', prettier: { semi: true } }, null, '\t')}\n`
		write(manifest, text)
		const result = await install(root)
		expect(result.status, result.stderr).toBe(0)
		expect(existsSync(path.join(root, 'prettier.config.mjs'))).toBe(false)
		expect(readFileSync(manifest, 'utf8')).toBe(text)
		expect(result.stderr).toContain(
			`install WARN: package.json does not extend the core's Prettier preset ${bundle.name}/prettier`,
		)

		const extending = makeSite()
		write(
			path.join(extending, 'package.json'),
			JSON.stringify({ prettier: `${bundle.name}/prettier` }),
		)
		const quiet = await install(extending)
		expect(quiet.status, quiet.stderr).toBe(0)
		expect(quiet.stderr).not.toContain('Prettier')
		expect(existsSync(path.join(extending, 'prettier.config.mjs'))).toBe(false)
	})

	it('writes both contact wrappers into a site without functions/api', async () => {
		const root = makeSite()
		const wrappers = PRESET_CONFIGS.filter((config) => config.kind === 'wrapper')
		expect(wrappers.map((config) => config.file)).toEqual([
			'functions/api/contact.ts',
			'functions/api/_middleware.ts',
		])
		const result = await install(root)
		expect(result.status, result.stderr).toBe(0)
		for (const config of wrappers) {
			expect(readFileSync(path.join(root, config.file), 'utf8')).toBe(
				config.content(bundle.name),
			)
			expect(result.stdout).toContain(`  wrote ${config.file}\n`)
		}
		const again = await install(root)
		expect(again.stdout).toContain('; 0 written,')
	})

	it("keeps the site's own wrapper, warning that it does not import the core's handler", async () => {
		const root = makeSite()
		const own = path.join(root, 'functions/api/contact.ts')
		write(own, 'export const onRequestPost = () => new Response(null)\n')
		write(path.join(root, 'functions/api/_middleware.js'), `import '${bundle.name}/contact'\n`)
		const result = await install(root)
		expect(result.status, result.stderr).toBe(0)
		expect(readFileSync(own, 'utf8')).toBe(
			'export const onRequestPost = () => new Response(null)\n',
		)
		expect(result.stderr).toBe(
			`install WARN: functions/api/contact.ts does not import the core's contact handler from ${bundle.name}/contact; it is kept as it is\n`,
		)
		expect(existsSync(path.join(root, 'functions/api/_middleware.ts'))).toBe(false)
	})

	it('takes contact.mjs or contact/index.ts as the contact wrapper of the site', async () => {
		for (const existing of ['functions/api/contact.mjs', 'functions/api/contact/index.ts']) {
			const root = makeSite()
			const text = `import { handleContact } from '${bundle.name}/contact'\n`
			write(path.join(root, existing), text)
			const result = await install(root)
			expect(result.status, result.stderr).toBe(0)
			expect(result.stderr, existing).toBe('')
			expect(existsSync(path.join(root, 'functions/api/contact.ts')), existing).toBe(false)
			expect(readFileSync(path.join(root, existing), 'utf8')).toBe(text)
			expect(existsSync(path.join(root, 'functions/api/_middleware.ts'))).toBe(true)
		}
	})

	it('writes the one missing wrapper and keeps the other byte for byte', async () => {
		const wrappers = PRESET_CONFIGS.filter((config) => config.kind === 'wrapper')
		for (const present of wrappers) {
			const root = makeSite()
			const text = `${present.content(bundle.name)}// the site's own line\n`
			write(path.join(root, present.file), text)
			const result = await install(root)
			expect(result.status, result.stderr).toBe(0)
			expect(readFileSync(path.join(root, present.file), 'utf8')).toBe(text)
			for (const missing of wrappers.filter((config) => config !== present)) {
				expect(readFileSync(path.join(root, missing.file), 'utf8')).toBe(
					missing.content(bundle.name),
				)
				expect(result.stdout).toContain(`  wrote ${missing.file}\n`)
			}
			expect(result.stdout).not.toContain(`  wrote ${present.file}\n`)
		}
	})

	it('writes a skill once when one skill root links to the other', async () => {
		const root = makeSite()
		mkdirSync(path.join(root, '.claude/skills'), { recursive: true })
		mkdirSync(path.join(root, '.agents'))
		symlinkSync('../.claude/skills', path.join(root, '.agents/skills'))
		const result = await install(root)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout.match(/ wrote \S+\/validate\n/g)).toHaveLength(1)
		expect(existsSync(path.join(root, '.agents/skills/validate/SKILL.md'))).toBe(true)
		expect((await checkSkills(root)).status).toBe(0)
	})

	it("installs an extension's skills with its version stamp, which check skills passes", async () => {
		const root = makeSite()
		addExtension(root, { phase: MIGRATION_PHASE })
		const result = await install(root)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain(`${EXTENSION} ${bundle.version}: 1 skills;`)
		for (const skillRoot of SKILL_ROOTS) {
			const skill = readFileSync(
				path.join(root, skillRoot, EXTENSION_SKILL, 'SKILL.md'),
				'utf8',
			)
			expect(stampVersion(skill), skillRoot).toBe(bundle.version)
		}
		const check = await checkSkills(root)
		expect(check.status, check.stderr).toBe(0)
		expect(check.stdout).toContain(`; ${EXTENSION} ${bundle.version}: 1 skills)`)
		expect((await install(root)).stdout).toContain('; 0 written,')
	})

	it('refuses a package of the migration phase the site closed, writing nothing', async () => {
		const root = makeSite()
		addExtension(root, { phase: MIGRATION_PHASE })
		closeMigration(root)
		const before = snapshot(root)
		const result = await install(root)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(
			`the site closed its migration phase (migration.closed in ${SITE_LOCK_PATH}; ${SITE_EDIT_HINT})`,
		)
		expect(result.stderr).toContain(
			`  ${EXTENSION} ${bundle.version}, with the skills ${EXTENSION_SKILL}\n`,
		)
		expect(snapshot(root)).toEqual(before)
	})

	it('refuses an extension field of the wrong shape, naming the package and writing nothing', async () => {
		for (const field of [
			{ skills: 1 },
			{ skills: '' },
			{ skills: 'skills', phase: 1 },
			'skills',
		]) {
			const root = makeSite()
			addExtension(root, { field })
			const before = snapshot(root)
			const result = await install(root)
			expect(result.status, JSON.stringify(field)).toBe(1)
			expect(result.stderr).toContain(
				`${EXTENSION}: the field "${EXTENSION_FIELD}" of its package.json is not`,
			)
			expect(snapshot(root)).toEqual(before)
		}
	})

	it('refuses an unknown phase, naming the package and the known phases', async () => {
		const root = makeSite()
		addExtension(root, { phase: `${MIGRATION_PHASE}x` })
		const before = snapshot(root)
		const result = await install(root)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(
			`${EXTENSION}: the phase "${MIGRATION_PHASE}x" in the field "${EXTENSION_FIELD}" of its package.json is not one of the known phases: ${KNOWN_PHASES.join(', ')}`,
		)
		expect(snapshot(root)).toEqual(before)
	})

	it('reads an extension of optionalDependencies too', async () => {
		const root = makeSite()
		addExtension(root)
		write(
			path.join(root, 'package.json'),
			JSON.stringify({ optionalDependencies: { [EXTENSION]: bundle.version } }),
		)
		const result = await install(root)
		expect(result.status, result.stderr).toBe(0)
		expect(existsSync(path.join(root, '.claude/skills', EXTENSION_SKILL))).toBe(true)
	})

	it('installs a package of a phase the site has not closed, and one of no phase', async () => {
		for (const phase of [MIGRATION_PHASE, undefined]) {
			const root = makeSite()
			writeSiteFiles(root, { ...buildSiteConfig(), migration: {} })
			addExtension(root, phase ? { phase } : {})
			const result = await install(root)
			expect(result.status, result.stderr).toBe(0)
			expect(existsSync(path.join(root, '.claude/skills', EXTENSION_SKILL))).toBe(true)
		}
		const closed = makeSite()
		addExtension(closed)
		closeMigration(closed)
		expect((await install(closed)).status).toBe(0)
	})

	it('fails on an extension skill under a name of the core', async () => {
		const root = makeSite()
		addExtension(root)
		write(
			path.join(root, 'node_modules', EXTENSION, 'skills', 'validate', 'SKILL.md'),
			'# validate\n',
		)
		const result = await install(root)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(
			`the skill validate of ${EXTENSION} takes a name of ${bundle.name}`,
		)
	})

	it('warns about a stamped skill no installed package ships, and keeps it', async () => {
		const root = makeSite()
		addExtension(root)
		expect((await install(root)).status).toBe(0)
		removeExtension(root)
		const result = await install(root)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stderr).toContain(
			`install WARN: .agents/skills/${EXTENSION_SKILL} was installed at ${bundle.version}, and no installed package ships it any more; remove it`,
		)
		expect(existsSync(path.join(root, '.agents/skills', EXTENSION_SKILL))).toBe(true)
	})

	it('replaces a skill of an older core, a file added to it included', async () => {
		const root = makeSite()
		expect((await install(root, coreAt('0.0.0-old'))).status).toBe(0)
		write(path.join(root, '.claude/skills/validate/notes.md'), 'mine\n')
		const result = await install(root)
		expect(result.status, result.stderr).toBe(0)
		expect(existsSync(path.join(root, '.claude/skills/validate/notes.md'))).toBe(false)
		expect((await checkSkills(root)).status).toBe(0)
	})
})

describe('check skills', () => {
	it('passes a site with no core skills', async () => {
		const result = await checkSkills(makeSite())
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain('check skills OK (no core skills installed)')
	})

	it('fails on an edited skill, naming its path and the install command', async () => {
		const root = makeSite()
		expect((await install(root)).status).toBe(0)
		const file = path.join(root, '.claude/skills/fixcontent/SKILL.md')
		writeFileSync(file, `${readFileSync(file, 'utf8')}\nA local rule.\n`)
		const result = await checkSkills(root)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(
			`.claude/skills/fixcontent: differs from the copy of ${bundle.name} ${bundle.version}`,
		)
		expect(result.stderr).toContain('Reinstall them: astrum-scena install')
	})

	it('fails on a link added to an installed skill', async () => {
		const root = makeSite()
		expect((await install(root)).status).toBe(0)
		const skill = path.join(root, '.claude/skills/validate')
		symlinkSync('SKILL.md', path.join(skill, 'copy.md'))
		symlinkSync('nowhere', path.join(skill, 'dangling.md'))
		const result = await checkSkills(root)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(
			`.claude/skills/validate: differs from the copy of ${bundle.name} ${bundle.version}`,
		)
	})

	it('fails on skills of another core version, naming both versions', async () => {
		const root = makeSite()
		expect((await install(root, coreAt('9.9.9'))).status).toBe(0)
		const result = await checkSkills(root)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(
			`.agents/skills/validate: installed by ${bundle.name} 9.9.9, the installed core is ${bundle.version}`,
		)
	})

	it('fails on the skills of a removed package of the closed phase, naming each directory', async () => {
		const root = makeSite()
		addExtension(root, { phase: MIGRATION_PHASE })
		expect((await install(root)).status).toBe(0)
		removeExtension(root)
		closeMigration(root)
		const result = await checkSkills(root)
		expect(result.status).toBe(1)
		for (const skillRoot of SKILL_ROOTS)
			expect(result.stderr).toContain(
				`  ${skillRoot}/${EXTENSION_SKILL}: installed at ${bundle.version}, and no installed package ships it any more; remove it\n`,
			)
		expect(result.stderr).not.toContain('Reinstall them')
		for (const skillRoot of SKILL_ROOTS)
			rmSync(path.join(root, skillRoot, EXTENSION_SKILL), { recursive: true })
		const clean = await checkSkills(root)
		expect(clean.status, clean.stderr).toBe(0)
	})

	it('fails on a stamped skill alone, with nothing else installed', async () => {
		const root = makeSite()
		write(
			path.join(root, '.claude/skills/old-skill/SKILL.md'),
			stamped('SKILL.md', '---\nname: old-skill\n---\n', '0.0.1'),
		)
		const result = await checkSkills(root)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('.claude/skills/old-skill: installed at 0.0.1')
	})

	it('fails on a removed or edited commit-msg hook, naming it and the install command', async () => {
		const root = makeSite()
		expect((await install(root)).status).toBe(0)
		const hook = path.join(root, HOOK_FILE)
		const installed = readFileSync(hook, 'utf8')
		writeFileSync(hook, `${installed}pnpm lint-staged\n`)
		const edited = await checkSkills(root)
		expect(edited.status).toBe(1)
		expect(edited.stderr).toContain(
			`  ${HOOK_FILE}: differs from the copy of ${bundle.name} ${bundle.version}\n`,
		)
		expect(edited.stderr).toContain('Reinstall them: astrum-scena install')
		rmSync(hook)
		const removed = await checkSkills(root)
		expect(removed.status).toBe(1)
		expect(removed.stderr).toContain(`  ${HOOK_FILE}: missing\n`)
		expect((await install(root)).status).toBe(0)
		expect(readFileSync(hook, 'utf8')).toBe(installed)
		expect((await checkSkills(root)).status).toBe(0)
	})

	it('fails on the hook of another core version', async () => {
		const root = makeSite()
		expect((await install(root)).status).toBe(0)
		const stale = readCoreBundle(coreAt('9.9.9')).items.find(
			(item) => item.sitePath === HOOK_FILE,
		)!
		writeFileSync(path.join(root, HOOK_FILE), stale.files.get('')!)
		const result = await checkSkills(root)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(
			`  ${HOOK_FILE}: installed by ${bundle.name} 9.9.9, the installed core is ${bundle.version}\n`,
		)
	})

	it('fails on a missing skill once any is installed', async () => {
		const root = makeSite()
		expect((await install(root)).status).toBe(0)
		rmSync(path.join(root, '.codex'), { recursive: true })
		const result = await checkSkills(root)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('.codex/agents/factcheck-researcher.toml: missing')
	})
})

describe('huskyGaps', () => {
	it('names a missing husky dependency and a prepare script that does not run it', () => {
		expect(huskyGaps(HUSKY_MANIFEST)).toEqual([])
		expect(
			huskyGaps(
				JSON.stringify({
					dependencies: { husky: '9.1.7' },
					scripts: { prepare: 'pnpm build && husky' },
				}),
			),
		).toEqual([])
		expect(huskyGaps(undefined)).toHaveLength(2)
		expect(
			huskyGaps(
				JSON.stringify({ devDependencies: { husky: '9' }, scripts: { prepare: 'huskyx' } }),
			),
		).toEqual(['no "prepare" script that runs husky'])
	})
})

describe('withBlock', () => {
	const block = `${BLOCK_BEGIN}\nnew\n${BLOCK_END}`

	it('makes a missing or empty file the block alone', () => {
		expect(withBlock(undefined, block)).toBe(`${block}\n`)
		expect(withBlock('', block)).toBe(`${block}\n`)
	})

	it('appends the block to a file without one, after a blank line', () => {
		expect(withBlock('# Rules', block)).toBe(`# Rules\n\n${block}\n`)
		expect(withBlock('# Rules\n', block)).toBe(`# Rules\n\n${block}\n`)
		expect(withBlock('# Rules\n\n', block)).toBe(`# Rules\n\n${block}\n`)
	})

	it('replaces only the text between the markers', () => {
		expect(withBlock(`a\n${BLOCK_BEGIN}\nold\n${BLOCK_END}\nb`, block)).toBe(`a\n${block}\nb`)
	})

	it('refuses a lone, repeated or reversed marker', () => {
		for (const text of [
			`${BLOCK_BEGIN}\n`,
			`${BLOCK_END}\n`,
			`${BLOCK_END}\n${BLOCK_BEGIN}\n`,
			`${block}\n${block}\n`,
		])
			expect(() => withBlock(text, block), text).toThrow('expected one')
	})
})
