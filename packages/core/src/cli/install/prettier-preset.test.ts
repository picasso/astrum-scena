import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { check, format, getFileInfo, type Options, resolveConfig } from 'prettier'
import { afterAll, describe, expect, it } from 'vitest'

import { resolveSiteLock } from '../../config/lock.ts'
import { siteRoot as demoRoot } from '../../config/site-root.ts'
import { CORE_ROOT } from '../../core-root.ts'
import { loadImageConfig } from '../../lib/images/build/config.ts'
import {
	buildImagePublicConfig,
	IMAGES_PUBLIC_RELATIVE_PATH,
	serializeImagePublicConfig,
} from '../../lib/images/public-config.ts'
import { loadDrafts } from '../../modules/drafts.ts'
import { PHOTO_MATCHES_PATH } from '../photos/contract.ts'
import {
	AGENT_ROOTS,
	filesUnder,
	readCoreBundle,
	SKILL_ROOTS,
	SKILLS_DIR,
	stamped,
	subdirectories,
} from './bundle.ts'
import { HOOK_FILE } from './commit-msg-hook.ts'

// a site's Prettier on the core's preset leaves the files the core's commands write as they are

const PRESET_URL = pathToFileURL(
	fileURLToPath(new URL('../../../presets/prettier.mjs', import.meta.url)),
).href
const { astrumScenaPrettier: preset } = (await import(PRESET_URL)) as {
	astrumScenaPrettier: { overrides: { files: string | string[]; options: object }[] }
}

const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-prettier-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

function writeConfig(dir: string, config: string): void {
	mkdirSync(dir, { recursive: true })
	writeFileSync(
		path.join(dir, 'prettier.config.mjs'),
		`import { astrumScenaPrettier } from ${JSON.stringify(PRESET_URL)}\nexport default ${config}\n`,
	)
}

// a site with its own config, a site of a workspace whose config sits one directory above it, and a
// site whose config extends the preset with other indentation and line ends
const site = path.join(scratch, 'site')
writeConfig(site, 'astrumScenaPrettier')
const workspace = path.join(scratch, 'workspace')
writeConfig(workspace, 'astrumScenaPrettier')
const workspaceSite = path.join(workspace, 'site')
const extending = path.join(scratch, 'extending')
writeConfig(extending, "{ ...astrumScenaPrettier, useTabs: false, endOfLine: 'crlf' }")

const bundle = readCoreBundle(CORE_ROOT)

// the files of the bundle by their path from the site root
const bundleFiles = bundle.items.flatMap((item) =>
	[...item.files].map(([file, text]) => ({
		file: item.kind === 'file' ? item.sitePath : `${item.sitePath}/${file}`,
		text,
	})),
)

// the skills migrate-wp ships, which install puts into a site beside the core's, by the same paths
const migrationSkillsDir = path.resolve(CORE_ROOT, '..', 'migrate-wp', SKILLS_DIR)
const migrationSkills = subdirectories(migrationSkillsDir)
const migrationFiles = SKILL_ROOTS.flatMap((root) =>
	migrationSkills.flatMap((skill) =>
		[...filesUnder(path.join(migrationSkillsDir, skill))].map(([file, text]) => ({
			file: `${root}/${skill}/${file}`,
			text: stamped(file, text, bundle.version),
		})),
	),
)

// the options the site's Prettier formats `file` of `root` with; undefined for a file it does not format
async function optionsFor(root: string, file: string, text: string): Promise<Options | undefined> {
	const filepath = path.join(root, file)
	mkdirSync(path.dirname(filepath), { recursive: true })
	writeFileSync(filepath, text)
	const { inferredParser } = await getFileInfo(filepath, { resolveConfig: true })
	return inferredParser === null ? undefined : { ...(await resolveConfig(filepath)), filepath }
}

// whether the site's Prettier leaves `text` at `file` as it is; undefined for a file it does not format
async function survives(file: string, text: string, root = site): Promise<boolean | undefined> {
	const options = await optionsFor(root, file, text)
	return options && check(text, options)
}

describe('the Prettier preset on the files the core writes', () => {
	it('leaves the config lock of the demo as config resolve writes it', async () => {
		const text = resolveSiteLock(demoRoot, await loadDrafts(demoRoot))
		for (const root of [site, workspaceSite])
			expect([root, await survives('site.lock.yaml', text, root)]).toEqual([root, true])
	})

	it('leaves the public image config of the demo as images public-init writes it', async () => {
		const text = serializeImagePublicConfig(buildImagePublicConfig(loadImageConfig(demoRoot)))
		for (const root of [site, workspaceSite, extending])
			expect([root, await survives(IMAGES_PUBLIC_RELATIVE_PATH, text, root)]).toEqual([
				root,
				true,
			])
	})

	it('leaves the decisions of the photo matching tool as the tool writes them', async () => {
		const photos = [{ key: 'photo:a', status: 'skip', rejected: [1, 2] }]
		const text = `${JSON.stringify({ version: 1, project: 'site', photos }, null, 2)}\n`
		for (const root of [site, workspaceSite, extending])
			expect([root, await survives(PHOTO_MATCHES_PATH, text, root)]).toEqual([root, true])
	})

	it('leaves every skill and agent install writes, the Codex TOML and the hook unformatted', async () => {
		for (const root of [site, workspaceSite])
			for (const { file, text } of bundleFiles)
				expect([root, file, await survives(file, text, root)]).toEqual([
					root,
					file,
					file.endsWith('.toml') || file === HOOK_FILE ? undefined : true,
				])
	})

	it('leaves the skills of migrate-wp as install writes them', async () => {
		expect(migrationFiles.length).toBeGreaterThan(0)
		for (const root of [site, workspaceSite, extending])
			for (const { file, text } of migrationFiles)
				expect([root, file, await survives(file, text, root)]).toEqual([root, file, true])
	})

	it('formats a skill of the site', async () => {
		const text = '#   My skill\n\n*   one\n'
		for (const root of SKILL_ROOTS) {
			const options = await optionsFor(site, `${root}/my-skill/SKILL.md`, text)
			expect([root, await format(text, options)]).toEqual([root, '# My skill\n\n- one\n'])
		}
	})

	it('names the skills and agents of the packages under the roots install writes them to', () => {
		const pragma = preset.overrides.find((override) => 'requirePragma' in override.options)
		expect(pragma?.files).toEqual([
			'site.lock.yaml',
			'pnpm-lock.yaml',
			`**/${PHOTO_MATCHES_PATH}`,
			...SKILL_ROOTS.flatMap((root) =>
				[...bundle.skills, ...migrationSkills].map((skill) => `**/${root}/${skill}/**`),
			),
			...bundleFiles
				.map(({ file }) => file)
				.filter((file) => file.startsWith(`${AGENT_ROOTS.claude}/`))
				.map((file) => `**/${file}`),
		])
	})
})
