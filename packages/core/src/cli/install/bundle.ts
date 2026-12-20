import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { BIN } from '../registry.ts'
import { HOOK_COMMAND, HOOK_FILE } from './commit-msg-hook.ts'

// what `astrum-scena install` puts into a site, read from the installed core: the skills under
// `skills/` (a directory each, the directory of shared rules among them), the agents of each host under
// `agents/<host>/`, the `commit-msg` hook and the text of the managed AGENTS.md block. Every installed
// file but the block carries the version stamp of the core, so the site's copy is the core's copy
// byte for byte. A package the site depends on extends the core when its package.json has the field
// `astrum-scena`: its skills are installed and stamped the same way, at its own version

export const SKILLS_DIR = 'skills'
export const AGENTS_DIR = 'agents'
export const BLOCK_FILE = 'presets/agents-block.md'

// the site directories a skill goes into: the shared one and Claude Code's
export const SKILL_ROOTS = ['.agents/skills', '.claude/skills'] as const

// the agents of each host, by the directory the core keeps them in
export const AGENT_ROOTS = { claude: '.claude/agents', codex: '.codex/agents' } as const

export type CoreItem = {
	// the package that ships the item, at the version its stamp carries
	owner: { name: string; version: string }
	// the path the site sees from its root, a directory for a skill and a file for an agent
	sitePath: string
	kind: 'directory' | 'file'
	// the stamped files by their path inside the directory; one entry under '' for a file
	files: ReadonlyMap<string, string>
	// the file whose stamp marks a directory as the core's
	stampFile: string
}

export type CoreBundle = {
	name: string
	version: string
	skills: readonly string[]
	agents: readonly string[]
	// one per skill root and skill, one per agent, then the hook
	items: readonly CoreItem[]
	block: string
}

export const stampText = (version: string): string =>
	`${BIN} ${version}: installed by ${BIN} install; an edit fails ${BIN} check skills`

const STAMP = new RegExp(`${BIN} (\\S+): installed by ${BIN} install`)

// the version an installed file was stamped with, or undefined for a file the core did not install
export const stampVersion = (content: string | undefined): string | undefined =>
	content === undefined ? undefined : STAMP.exec(content)?.[1]

const FRONTMATTER = /^---\n[\s\S]*?\n---\n/

// markdown gets an HTML comment after its frontmatter, YAML and TOML a `#` comment on the first line
export function stamped(file: string, content: string, version: string): string {
	const text = stampText(version)
	if (file.endsWith('.md')) {
		const frontmatter = FRONTMATTER.exec(content)?.[0] ?? ''
		return `${frontmatter}<!-- ${text} -->\n${content.slice(frontmatter.length)}`
	}
	if (/\.(?:ya?ml|toml)$/.test(file)) return `# ${text}\n${content}`
	return content
}

const posix = (file: string): string => file.split(path.sep).join('/')

// a link to a directory or to nothing has no text, yet it is an entry the core did not install
const UNREADABLE = '\0unreadable'

const readThrough = (file: string): string => {
	try {
		return readFileSync(file, 'utf8')
	} catch {
		return UNREADABLE
	}
}

// every entry under `directory` but its subdirectories, links read through, by its POSIX path inside
// it, sorted
export function filesUnder(directory: string): Map<string, string> {
	const files = readdirSync(directory, { recursive: true, withFileTypes: true })
		.filter((entry) => !entry.isDirectory())
		.map((entry) => path.join(entry.parentPath, entry.name))
		.map((file) => [posix(path.relative(directory, file)), readThrough(file)] as const)
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
	return new Map(files)
}

export const subdirectories = (directory: string): string[] =>
	readdirSync(directory, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => entry.name)
		.sort()

// the skills of a package, one item per skill root and skill
function skillItems(
	owner: CoreItem['owner'],
	skillsDir: string,
): { skills: string[]; items: CoreItem[] } {
	const skills = subdirectories(skillsDir)
	const items = SKILL_ROOTS.flatMap((root) =>
		skills.map((skill): CoreItem => {
			const source = filesUnder(path.join(skillsDir, skill))
			const stampFile = source.has('SKILL.md')
				? 'SKILL.md'
				: [...source.keys()].find((file) => file.endsWith('.md'))
			if (stampFile === undefined)
				throw new Error(
					`${SKILLS_DIR}/${skill} of ${owner.name} has no Markdown file to stamp`,
				)
			return {
				owner,
				sitePath: `${root}/${skill}`,
				kind: 'directory',
				files: new Map(
					[...source].map(([file, text]) => [file, stamped(file, text, owner.version)]),
				),
				stampFile,
			}
		}),
	)
	return { skills, items }
}

export function readCoreBundle(coreRoot: string): CoreBundle {
	const { name, version } = JSON.parse(
		readFileSync(path.join(coreRoot, 'package.json'), 'utf8'),
	) as { name: string; version: string }
	const owner = { name, version }
	const { skills, items } = skillItems(owner, path.join(coreRoot, SKILLS_DIR))
	const agentItems = Object.entries(AGENT_ROOTS).flatMap(([host, root]) =>
		[...filesUnder(path.join(coreRoot, AGENTS_DIR, host))].map(([file, text]): CoreItem => ({
			owner,
			sitePath: `${root}/${file}`,
			kind: 'file',
			files: new Map([['', stamped(file, text, version)]]),
			stampFile: '',
		})),
	)
	const hook: CoreItem = {
		owner,
		sitePath: HOOK_FILE,
		kind: 'file',
		files: new Map([['', `# ${stampText(version)}\n${HOOK_COMMAND}\n`]]),
		stampFile: '',
	}
	return {
		name,
		version,
		skills,
		agents: [...new Set(agentItems.map((item) => path.posix.parse(item.sitePath).name))],
		items: [...items, ...agentItems, hook],
		block: readFileSync(path.join(coreRoot, BLOCK_FILE), 'utf8'),
	}
}

// the field of a package.json that makes a package an extension of the core
export const EXTENSION_FIELD = BIN
// the phase of an extension the site removes once it is over
export const MIGRATION_PHASE = 'migration'
// the phases an extension may name; a misspelt one would keep its package installed for good
export const KNOWN_PHASES: readonly string[] = [MIGRATION_PHASE]

export type Extension = {
	name: string
	version: string
	// the site's phase the package belongs to, or undefined for its whole life
	phase: string | undefined
	skills: readonly string[]
	items: readonly CoreItem[]
}

type ExtensionManifest = {
	name: string
	version: string
	[EXTENSION_FIELD]?: unknown
}

// the fields of the site's package.json whose packages may extend the core
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies'] as const

type SiteManifest = Partial<Record<(typeof DEPENDENCY_FIELDS)[number], Record<string, string>>>

const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T

function extensionOf(packageRoot: string, manifest: ExtensionManifest): Extension | undefined {
	const field = manifest[EXTENSION_FIELD]
	if (field === undefined) return undefined
	const { skills, phase } = (field ?? {}) as { skills?: unknown; phase?: unknown }
	if (
		typeof skills !== 'string' ||
		skills === '' ||
		(phase !== undefined && typeof phase !== 'string')
	)
		throw new Error(
			`${manifest.name}: the field "${EXTENSION_FIELD}" of its package.json is not { "skills": "<dir>", "phase"?: "<phase>" }`,
		)
	if (phase !== undefined && !KNOWN_PHASES.includes(phase))
		throw new Error(
			`${manifest.name}: the phase "${phase}" in the field "${EXTENSION_FIELD}" of its package.json is not one of the known phases: ${KNOWN_PHASES.join(', ')}`,
		)
	const owner = { name: manifest.name, version: manifest.version }
	return {
		...owner,
		phase,
		...skillItems(owner, path.join(packageRoot, skills)),
	}
}

// the extensions among the packages the site's package.json depends on, optionally included, and node_modules holds,
// by name. A skill name another extension or the core already takes fails, naming both packages
export function readExtensions(
	siteRoot: string,
	core: Pick<CoreBundle, 'name' | 'skills'>,
): Extension[] {
	const siteManifest = path.join(siteRoot, 'package.json')
	if (!existsSync(siteManifest)) return []
	const manifest = readJson<SiteManifest>(siteManifest)
	const names = [
		...new Set(DEPENDENCY_FIELDS.flatMap((field) => Object.keys(manifest[field] ?? {}))),
	]
		.filter((name) => name !== core.name)
		.sort()
	const owners = new Map(core.skills.map((skill) => [skill, core.name]))
	return names.flatMap((name) => {
		const packageRoot = path.join(siteRoot, 'node_modules', ...name.split('/'))
		const file = path.join(packageRoot, 'package.json')
		if (!existsSync(file)) return []
		const extension = extensionOf(packageRoot, readJson<ExtensionManifest>(file))
		if (!extension) return []
		for (const skill of extension.skills) {
			const owner = owners.get(skill)
			if (owner !== undefined)
				throw new Error(`the skill ${skill} of ${extension.name} takes a name of ${owner}`)
			owners.set(skill, extension.name)
		}
		return [extension]
	})
}
