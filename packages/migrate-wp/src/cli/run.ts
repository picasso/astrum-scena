import { decisionsCheck, decisionsReview } from './commands/decisions.ts'
import { errataCheck } from './commands/errata.ts'
import { importContent } from './commands/import.ts'
import { mastersMap, mastersMatch } from './commands/masters.ts'
import { normalize } from './commands/normalize.ts'
import {
	translationsCheck,
	translationsRefreshDigest,
	translationsReview,
} from './commands/translations.ts'

// the dispatcher of the `astrum-scena-migrate-wp` bin, modeled on the core's: a registry of
// subcommands, each with its options, and one exit code. Exit codes: 0 done, 1 the command failed,
// 2 the command line is wrong

export const BIN = 'astrum-scena-migrate-wp'

export const HELP_OPTION = '--help'

export type CliEnv = {
	cwd: string
	out: (line: string) => void
	err: (line: string) => void
}

export type CliOptions = Readonly<Record<string, string | true>>

export type CliContext = CliEnv & { options: CliOptions }

type Runner = (context: CliContext) => number | Promise<number>

// an option is `--name` (a flag) or `--name <value>`; `required` names the ones that must be given
export type CommandSpec = {
	name: string
	summary: string
	options: readonly string[]
	required: readonly string[]
	run: Runner
}

export const COMMANDS: readonly CommandSpec[] = [
	{
		name: 'normalize',
		summary:
			'parse a WordPress SQL zip and its WXR export into the normalized legacy corpus and its reports',
		options: [
			'--root <dir>',
			'--sql-zip <zip>',
			'--wxr <xml>',
			'--uploads <dir>',
			'--reconciliation <dir>',
			'--bootstrap',
		],
		required: ['--sql-zip', '--wxr'],
		run: normalize,
	},
	{
		name: 'import',
		summary:
			'import the normalized corpus into src/content with the decision contract and the owner editorial',
		options: ['--root <dir>', '--check', '--bootstrap', '--expand-ownership <keys>'],
		required: [],
		run: importContent,
	},
	{
		name: 'decisions:review',
		summary: 'render the owner review of the decision contract',
		options: ['--root <dir>'],
		required: [],
		run: decisionsReview,
	},
	{
		name: 'decisions:check',
		summary: 'check the decision contract against the legacy corpus and its review',
		options: ['--root <dir>'],
		required: [],
		run: decisionsCheck,
	},
	{
		name: 'translations:review',
		summary: 'render the owner review of the import-only translation contract',
		options: ['--root <dir>'],
		required: [],
		run: translationsReview,
	},
	{
		name: 'translations:check',
		summary:
			'check the translation contract against the decisions, the legacy corpus and its review',
		options: ['--root <dir>'],
		required: [],
		run: translationsCheck,
	},
	{
		name: 'translations:refresh-digest',
		summary: 'set the source digest of one translation to its current RU source (ADR-0011)',
		options: ['--root <dir>', '--key <key>'],
		required: ['--key'],
		run: translationsRefreshDigest,
	},
	{
		name: 'errata:check',
		summary: 'check the errata log of the legacy corpus against its schema',
		options: ['--root <dir>'],
		required: [],
		run: errataCheck,
	},
	{
		name: 'masters:match',
		summary:
			'propose a clean master for each WordPress photo of a reconciliation directory, by name and image',
		options: [
			'--root <dir>',
			'--reconciliation <dir>',
			'--masters <dir>',
			'--tracked-output <file>',
		],
		required: ['--reconciliation', '--masters'],
		run: mastersMatch,
	},
	{
		name: 'masters:map',
		summary:
			'map the masters dropped into the masters-found folders of a reconciliation directory',
		options: ['--root <dir>', '--reconciliation <dir>'],
		required: ['--reconciliation'],
		run: mastersMap,
	},
]

const optionName = (option: string): string => option.split(' ')[0]!
const isFlag = (option: string): boolean => !option.includes(' ')

export function usage(): string {
	const width = Math.max(...COMMANDS.map(({ name }) => name.length))
	return [
		`usage: ${BIN} <command> [options]`,
		'',
		'commands:',
		...COMMANDS.map(({ name, summary }) => `  ${name.padEnd(width)}  ${summary}`),
		'',
		`${BIN} <command> ${HELP_OPTION} lists the options of a command`,
	].join('\n')
}

const commandHelp = (spec: CommandSpec): string =>
	[
		`usage: ${BIN} ${spec.name} [options]`,
		'',
		spec.summary,
		'',
		'options:',
		...spec.options.map(
			(option) =>
				`  ${option}${spec.required.includes(optionName(option)) ? ' (required)' : ''}`,
		),
	].join('\n')

// the options of one command: `--name value`, `--name=value` or a flag
export function parseOptions(spec: CommandSpec, argv: readonly string[]): CliOptions {
	const forms = new Map(spec.options.map((option) => [optionName(option), isFlag(option)]))
	const options: Record<string, string | true> = {}
	for (let index = 0; index < argv.length; index++) {
		const arg = argv[index]!
		const equals = arg.indexOf('=')
		const name = equals === -1 ? arg : arg.slice(0, equals)
		const flag = forms.get(name)
		if (flag === undefined) throw new Error(`unknown option of ${spec.name}: ${arg}`)
		if (flag) {
			if (equals !== -1) throw new Error(`${name} takes no value`)
			options[name] = true
			continue
		}
		const value = equals === -1 ? argv[++index] : arg.slice(equals + 1)
		if (value === undefined || value === '' || value.startsWith('--'))
			throw new Error(`${name} needs a value`)
		options[name] = value
	}
	const missing = spec.required.filter((name) => options[name] === undefined)
	if (missing.length > 0) throw new Error(`${spec.name} needs ${missing.join(' and ')}`)
	return options
}

export async function runCli(argv: readonly string[], env: CliEnv): Promise<number> {
	const [command, ...rest] = argv
	const help = argv.includes(HELP_OPTION)
	const spec = COMMANDS.find(({ name }) => name === command)
	if (help && (command === undefined || command === HELP_OPTION || spec)) {
		env.out(spec ? commandHelp(spec) : usage())
		return 0
	}
	if (!spec) {
		env.err(command === undefined ? 'no command given' : `unknown command: ${command}`)
		env.err(usage())
		return 2
	}
	let options: CliOptions
	try {
		options = parseOptions(spec, rest)
	} catch (error) {
		env.err((error as Error).message)
		env.err(commandHelp(spec))
		return 2
	}
	try {
		return await spec.run({ ...env, options })
	} catch (error) {
		env.err(`${spec.name} FAIL: ${(error as Error).message}`)
		return 1
	}
}
