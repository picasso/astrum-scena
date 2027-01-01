import { readFileSync } from 'node:fs'
import os from 'node:os'

import { describe, expect, it } from 'vitest'

import {
	BIN,
	cliSurface,
	COMMANDS as SPECS,
	HELP_OPTION,
	OPTION_DESCRIPTIONS,
	optionName,
} from './registry.ts'
import { COMMANDS, runCli } from './run.ts'

async function run(...argv: string[]) {
	const out: string[] = []
	const err: string[] = []
	const code = await runCli(argv, {
		cwd: os.tmpdir(),
		env: {},
		out: (line) => out.push(line),
		err: (line) => err.push(line),
	})
	return { code, out: out.join('\n'), err: err.join('\n') }
}

const commandNames = COMMANDS.map(({ name }) => name)

describe('runCli', () => {
	it('lists the subcommands on --help', async () => {
		const result = await run('--help')
		expect(result.code).toBe(0)
		for (const name of commandNames) expect(result.out).toContain(name)
	})

	it('lists the subcommands on stderr for an unknown or a missing command', async () => {
		for (const argv of [['foo'], []]) {
			const result = await run(...argv)
			expect(result.code).toBe(2)
			for (const name of commandNames) expect(result.err).toContain(name)
		}
	})

	it('prints the options of a command on its --help', async () => {
		const result = await run('normalize', '--help')
		expect(result.code).toBe(0)
		expect(result.out).toContain('--sql-zip <zip> (required)')
		expect(result.out).toContain('--bootstrap')
	})

	it('rejects an unknown option, a missing value and a missing required option', async () => {
		const cases = [
			['normalize', '--sql-zip', 'a.zip', '--wxr', 'a.xml', '--output', 'x'],
			['normalize', '--sql-zip', '--wxr', 'a.xml'],
			['normalize', '--wxr', 'a.xml'],
			['normalize', '--sql-zip', 'a.zip', '--wxr', 'a.xml', '--bootstrap=yes'],
		]
		for (const argv of cases) {
			const result = await run(...argv)
			expect(result.code, argv.join(' ')).toBe(2)
			expect(result.err).toContain('usage: astrum-scena-migrate-wp normalize')
		}
	})
})

describe('the registry', () => {
	it('imports neither the runners nor the core, so the repository scripts read it as source', () => {
		const source = readFileSync(new URL('./registry.ts', import.meta.url), 'utf8')
		expect(source).not.toMatch(/^import /m)
	})

	it('gives every command a runner and describes every option it takes', () => {
		expect(COMMANDS.map(({ name }) => name)).toEqual(SPECS.map(({ name }) => name))
		for (const { run } of COMMANDS) expect(run).toBeTypeOf('function')
		const options = new Set(SPECS.flatMap((spec) => spec.options.map(optionName)))
		for (const option of [...options, HELP_OPTION])
			expect(OPTION_DESCRIPTIONS[option], option).toBeTruthy()
	})
})

describe('the snapshot of the bin', () => {
	it('marks a required option, so making one required changes its line', () => {
		const normalize = SPECS.find(({ name }) => name === 'normalize')!
		const lines = cliSurface()
		expect(lines).toContain(`${BIN} normalize --sql-zip <zip> (required)`)
		expect(lines).toContain(`${BIN} normalize --table-prefix <prefix>`)
		const stricter = cliSurface([
			{ ...normalize, required: [...normalize.required, '--table-prefix'] },
		])
		expect(stricter).toContain(`${BIN} normalize --table-prefix <prefix> (required)`)
		expect(stricter).not.toContain(`${BIN} normalize --table-prefix <prefix>`)
	})
})
