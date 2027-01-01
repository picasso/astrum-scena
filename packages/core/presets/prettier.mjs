import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// the Prettier preset of the core: a site's `prettier.config.mjs` default-exports it. The Astro
// plugin is an optional peer of the core, resolved from here so the site's config needs no plugin
// list; without it every other file is formatted and `.astro` files are left to the site.
function resolvePlugin(name) {
	try {
		return fileURLToPath(import.meta.resolve(name))
	} catch {
		return undefined
	}
}

const astroPlugin = resolvePlugin('prettier-plugin-astro')

// the entries of a directory of the package, by name
const packageEntries = (dir, directories) =>
	readdirSync(new URL(dir, import.meta.url), { withFileTypes: true })
		.filter((entry) => entry.isDirectory() === directories)
		.map((entry) => entry.name)
		.sort()

// the site directories `astrum-scena install` writes the core's skills and Claude Code agents into,
// the `SKILL_ROOTS` and `AGENT_ROOTS.claude` of the core, which a preset without a build cannot import
const CORE_SKILL_ROOTS = ['.agents/skills', '.claude/skills']
const CORE_AGENT_ROOT = '.claude/agents'

// the skills of migrate-wp, which install stamps and the gates compare the same way: the package is in a
// site only while its migration runs, so the preset names them and cannot read them from it
const MIGRATION_SKILLS = ['import-wp']

const PHOTO_MATCHES = '**/data/images/photo-matches.json'

// the files no one formats by hand, which Prettier formats only with a pragma they never carry: those
// the core's commands write and its gates compare byte for byte, pnpm's lockfile, and the decisions of
// the photo matching tool, which only that tool writes. The core's are the config lock and the stamped
// skills and agents of the core and migrate-wp (a site's own skill is formatted); the Codex agents are
// TOML, which Prettier skips. The paths match at any depth, since a workspace's config sits above the
// site root
const coreWrittenFiles = [
	'site.lock.yaml',
	'pnpm-lock.yaml',
	PHOTO_MATCHES,
	...CORE_SKILL_ROOTS.flatMap((root) =>
		[...packageEntries('../skills/', true), ...MIGRATION_SKILLS].map(
			(skill) => `**/${root}/${skill}/**`,
		),
	),
	...packageEntries('../agents/claude/', false).map((agent) => `**/${CORE_AGENT_ROOT}/${agent}`),
]

export const astrumScenaPrettier = {
	useTabs: true,
	tabWidth: 4,
	semi: false,
	singleQuote: true,
	printWidth: 100,
	trailingComma: 'all',
	arrowParens: 'always',
	endOfLine: 'lf',
	bracketSpacing: true,
	jsxSingleQuote: false,
	quoteProps: 'as-needed',
	plugins: astroPlugin ? [astroPlugin] : [],
	overrides: [
		...(astroPlugin ? [{ files: '*.astro', options: { parser: 'astro' } }] : []),
		{ files: '*.mdx', options: { useTabs: false } },
		{ files: coreWrittenFiles, options: { requirePragma: true } },
		// prettier's JSON parsers take every file as having the pragma, its YAML one reads the file for it
		{ files: PHOTO_MATCHES, options: { parser: 'yaml' } },
		// written as `JSON.stringify` with tabs prints it, every array on its own lines, whatever
		// indentation and line ends a site extending the preset picks
		{
			files: '**/src/generated/images-public.json',
			options: { parser: 'json-stringify', useTabs: true, endOfLine: 'lf' },
		},
	],
}
