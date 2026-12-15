import os from 'node:os'

import { describe, expect, it } from 'vitest'

import { COMMANDS, runCli } from './run.ts'

async function run(...argv: string[]) {
	const out: string[] = []
	const err: string[] = []
	const code = await runCli(argv, {
		cwd: os.tmpdir(),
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
