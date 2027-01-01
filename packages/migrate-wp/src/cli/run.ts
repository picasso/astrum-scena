import { isMigrationClosed } from '@picasso-ai/astrum-scena/migration'

import { decisionsCheck, decisionsDraft, decisionsReview } from './commands/decisions.ts'
import { errataCheck } from './commands/errata.ts'
import {
	hasImportTransaction,
	IMPORT_CACHE_DIR,
	importContent,
	rollbackImport,
} from './commands/import.ts'
import { normalize } from './commands/normalize.ts'
import { photosList } from './commands/photos.ts'
import {
	translationsCheck,
	translationsRefreshDigest,
	translationsReview,
} from './commands/translations.ts'
import { optionPath } from './option-path.ts'
import {
	BIN,
	type CommandName,
	COMMANDS as SPECS,
	type CommandSpec as Spec,
	HELP_OPTION,
	optionLine,
	optionName,
} from './registry.ts'

// the dispatcher of the `astrum-scena-migrate-wp` bin, modeled on the core's: the registry's
// subcommands, each with its runner, and one exit code. Exit codes: 0 done, 1 the command failed, 2 the
// command line is wrong

export type CliEnv = {
	cwd: string
	// the process environment, which only the bin gives
	env: Readonly<Record<string, string | undefined>>
	out: (line: string) => void
	err: (line: string) => void
}

export type CliOptions = Readonly<Record<string, string | true>>

// `root` is the site root, computed once from `--root` or the current directory
export type CliContext = CliEnv & { options: CliOptions; root: string }

type Runner = (context: CliContext) => number | Promise<number>

export type CommandSpec = Spec & { run: Runner }

const RUNNERS: Record<CommandName, Runner> = {
	normalize,
	import: importContent,
	'decisions:draft': decisionsDraft,
	'decisions:review': decisionsReview,
	'decisions:check': decisionsCheck,
	'translations:review': translationsReview,
	'translations:check': translationsCheck,
	'translations:refresh-digest': translationsRefreshDigest,
	'errata:check': errataCheck,
	'photos:list': photosList,
}

export const COMMANDS: readonly CommandSpec[] = SPECS.map((spec) => ({
	...spec,
	run: RUNNERS[spec.name],
}))

// a site that closed its migration phase lets no command run, so nothing reaches src/content again.
// The lock decides, and an edit of site.yaml reaches it only through resolve
export const CLOSED_PHASE =
	'the site closed its migration phase (migration.closed in site.lock.yaml; after an edit of site.yaml, run astrum-scena config resolve), so nothing is written: remove this package from its dependencies and the import-wp skill from .agents/skills and .claude/skills'

// an import interrupted before the phase closed keeps its rollback: `import` only rolls it back
export const PENDING_TRANSACTION = `an interrupted import transaction is left in ${IMPORT_CACHE_DIR}: run ${BIN} import first, which now only rolls it back`
export const ROLLED_BACK = `rolled back the interrupted import transaction in ${IMPORT_CACHE_DIR} and imported nothing`
export const LOCK_REMOVED = `removed the expired import lock in ${IMPORT_CACHE_DIR} and imported nothing`

// once the phase is closed only the rollback of an interrupted import runs; `import --check` writes
// nothing, so it is refused like any other command
async function closedPhase(spec: CommandSpec, context: CliContext): Promise<number> {
	if (!(await hasImportTransaction(context))) {
		context.err(`${spec.name} FAIL: ${CLOSED_PHASE}`)
		return 1
	}
	if (spec.name !== 'import' || context.options['--check'] === true) {
		context.err(`${spec.name} FAIL: ${CLOSED_PHASE}; ${PENDING_TRANSACTION}`)
		return 1
	}
	const rolledBack = await rollbackImport(context)
	context.err(`import FAIL: ${rolledBack ? ROLLED_BACK : LOCK_REMOVED}; ${CLOSED_PHASE}`)
	return 1
}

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
		...spec.options.map((option) => `  ${optionLine(spec, option)}`),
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
		const root = optionPath(env.cwd, options, '--root') ?? env.cwd
		const context = { ...env, options, root }
		if (isMigrationClosed(root)) return await closedPhase(spec, context)
		return await spec.run(context)
	} catch (error) {
		env.err(`${spec.name} FAIL: ${(error as Error).message}`)
		return 1
	}
}
