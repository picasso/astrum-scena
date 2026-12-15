import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

import { describe, expect, it } from 'vitest'

import { BIN, COMMANDS } from './registry.ts'

// the committed launcher runs the built `dist/`, as Node runs it in a site: `pnpm typecheck` and
// `pnpm build` build it first
const PACKAGE_ROOT = path.resolve(import.meta.dirname, '../..')
const LAUNCHER = path.join(PACKAGE_ROOT, 'bin', `${BIN}.js`)
const BUILT_ENTRY = path.join(PACKAGE_ROOT, 'dist', 'cli', 'index.js')

const execFileAsync = promisify(execFile)

const runBin = async (...argv: string[]) => {
	try {
		const { stdout, stderr } = await execFileAsync(process.execPath, [LAUNCHER, ...argv])
		return { code: 0, stdout, stderr }
	} catch (error) {
		const failed = error as { code: number; stdout: string; stderr: string }
		return { code: failed.code, stdout: failed.stdout, stderr: failed.stderr }
	}
}

describe('the built bin', () => {
	it('is built', () => {
		expect(existsSync(BUILT_ENTRY), `${BUILT_ENTRY} is missing: run pnpm build`).toBe(true)
	})

	it('lists the subcommands on --help', async () => {
		const result = await runBin('--help')
		expect(result.stderr).toBe('')
		expect(result.code).toBe(0)
		for (const { name } of COMMANDS) expect(result.stdout).toContain(name)
	})

	it('fails on an unknown subcommand and lists the subcommands on stderr', async () => {
		const result = await runBin('foo')
		expect(result.code).not.toBe(0)
		expect(result.stderr).toContain('unknown command: foo')
		for (const { name } of COMMANDS) expect(result.stderr).toContain(name)
	})
})
