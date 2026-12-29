// the subcommands of the `astrum-scena-migrate-wp` bin, a public API of the package: the API snapshot
// lists each with its options (`pnpm api:snapshot`), so removing one is a breaking change. The
// registry imports neither the runners nor the core, so the repository's scripts read it as source

export const BIN = 'astrum-scena-migrate-wp'

export const HELP_OPTION = '--help'

// an option is `--name` (a flag) or `--name <value>`; `required` names the ones that must be given;
// one name takes the same form in every command
export type CommandSpec = {
	name: string
	summary: string
	options: readonly string[]
	required: readonly string[]
}

const ROOT_OPTION = '--root <dir>'
const RECONCILIATION_OPTION = '--reconciliation <dir>'

export const COMMANDS = [
	{
		name: 'normalize',
		summary:
			'parse a WordPress SQL zip and its WXR export into the normalized legacy corpus and its reports',
		options: [
			ROOT_OPTION,
			'--sql-zip <zip>',
			'--table-prefix <prefix>',
			'--wxr <xml>',
			'--uploads <dir>',
			RECONCILIATION_OPTION,
			'--bootstrap',
		],
		required: ['--sql-zip', '--wxr'],
	},
	{
		name: 'import',
		summary:
			'import the normalized corpus into src/content with the decision contract and the owner editorial',
		options: [ROOT_OPTION, '--check', '--bootstrap', '--expand-ownership <keys>'],
		required: [],
	},
	{
		name: 'decisions:draft',
		summary:
			'write a first decision contract over the whole legacy corpus, its open questions as review items',
		options: [ROOT_OPTION],
		required: [],
	},
	{
		name: 'decisions:review',
		summary: 'render the owner review of the decision contract',
		options: [ROOT_OPTION],
		required: [],
	},
	{
		name: 'decisions:check',
		summary: 'check the decision contract against the legacy corpus and its review',
		options: [ROOT_OPTION],
		required: [],
	},
	{
		name: 'translations:review',
		summary: 'render the owner review of the import-only translation contract',
		options: [ROOT_OPTION],
		required: [],
	},
	{
		name: 'translations:check',
		summary:
			'check the translation contract against the decisions, the legacy corpus and its review',
		options: [ROOT_OPTION],
		required: [],
	},
	{
		name: 'translations:refresh-digest',
		summary:
			'set the source digest of one translation to its current reference-locale source (ADR-0011)',
		options: [ROOT_OPTION, '--key <key>'],
		required: ['--key'],
	},
	{
		name: 'errata:check',
		summary: 'check the errata log of the legacy corpus against its schema',
		options: [ROOT_OPTION],
		required: [],
	},
	{
		name: 'masters:match',
		summary:
			'propose a clean master for each WordPress photo of a reconciliation directory, by name and image',
		options: [ROOT_OPTION, RECONCILIATION_OPTION, '--masters <dir>', '--tracked-output <file>'],
		required: ['--reconciliation', '--masters'],
	},
	{
		name: 'masters:map',
		summary:
			'map the masters dropped into the masters-found folders of a reconciliation directory',
		options: [ROOT_OPTION, RECONCILIATION_OPTION],
		required: ['--reconciliation'],
	},
] as const satisfies readonly CommandSpec[]

export type CommandName = (typeof COMMANDS)[number]['name']

export const optionName = (option: string): string => option.split(' ')[0]!

// what each option means, by its name, for the API reference in the core's docs: one name takes one
// form and one meaning in every command that has it
export const OPTION_DESCRIPTIONS: Readonly<Record<string, string>> = {
	'--root':
		'The site root the command works on, as a path from the current directory; the current directory by default. Its `migration:` section names the data and reports directories.',
	'--help':
		'Prints the help of the command it follows, with its purpose and options; alone, every command. Runs nothing.',
	'--sql-zip':
		'The SQL zip of the WordPress host, with the dump at `wp-content/mysql.sql`, as a path from the current directory.',
	'--table-prefix':
		'The table prefix of the WordPress install in the SQL dump, `wp_` by default; the command fails when the dump has no rows of `<prefix>posts` and names the `posts` tables it found.',
	'--wxr': 'The WXR export of the WordPress site, as a path from the current directory.',
	'--uploads':
		'The WordPress uploads directory the reconciliation previews are cut from, as a path from the current directory.',
	'--reconciliation':
		'The reconciliation directory of the masters, as a path from the current directory: `normalize` writes its catalog, previews and contact sheets there, `masters:match` and `masters:map` read it and write their maps into it.',
	'--bootstrap':
		'Re-creates on purpose what the command refuses to overwrite: `normalize` the corpus from the export, `import` the content over an earlier import.',
	'--check':
		'Writes nothing: checks the inputs and the candidate, and compares it with `src/content` while no imported file is edited since the import.',
	'--expand-ownership':
		'A comma-separated list of source keys whose new paths join the import ownership; without it every new path joins.',
	'--key': 'The key of one translation of the import-only translation contract.',
	'--masters':
		'The flat directory of the clean masters to score, as a path from the current directory.',
	'--tracked-output':
		'A JSONL file to write the proposal to as well, with master file names only, as a path from the current directory; it is replaced whole, and the master registry of the site is refused before anything is written.',
}

// the marker `--help` and the snapshot put after a required option
export const REQUIRED_MARK = '(required)'

// one option of a command as `--help` and the snapshot print it
export const optionLine = (spec: CommandSpec, option: string): string =>
	spec.required.includes(optionName(option)) ? `${option} ${REQUIRED_MARK}` : option

// the snapshot form: the bin with each command, and each command with each of its options, a required
// one marked, so an option that becomes required is a removed line and an added one
export const cliSurface = (commands: readonly CommandSpec[] = COMMANDS): string[] =>
	[
		`${BIN} ${HELP_OPTION}`,
		...commands.flatMap((spec) => [
			`${BIN} ${spec.name}`,
			...spec.options.map((option) => `${BIN} ${spec.name} ${optionLine(spec, option)}`),
		]),
	].sort()
