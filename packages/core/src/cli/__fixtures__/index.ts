import path from 'node:path'

import { CORE_ROOT } from '../../core-root.ts'
import type { PrettierImport } from '../content/prettier.ts'
import type { ProcessRunner, ProcessStarter } from '../context.ts'
import type { HttpFetch } from '../http.ts'
import type { BucketOpener } from '../images/r2-client.ts'
import type { S3Import } from '../images/s3-client.ts'
import { runCli } from '../run.ts'

export type CliResult = { status: number; stdout: string; stderr: string }

export type RunOptions = {
	// the core the bin runs from, this checkout by default
	coreRoot?: string
	// the process environment the bin sees, empty by default so the host's variables never leak in
	env?: Record<string, string | undefined>
	// fakes of the bucket and of the HTTP client, so no test reaches the network
	openBucket?: BucketOpener
	fetch?: HttpFetch
	// the import of prettier, so a test can run a writing command on a site without it
	importPrettier?: PrettierImport
	// the import of the S3 SDK, so a test can run the gate on a site with or without it
	importS3?: S3Import
	// the child process a command starts, so no test launches lhci and Chrome
	spawn?: ProcessRunner
	// the child process a command works next to, so no test launches astro
	start?: ProcessStarter
}

// the bin in-process: `argv` as typed after `astrum-scena`, run in `cwd`
export async function runAstrumScena(
	cwd: string,
	argv: readonly string[],
	options: RunOptions = {},
): Promise<CliResult> {
	const out: string[] = []
	const err: string[] = []
	const status = await runCli(argv, {
		cwd: path.resolve(cwd),
		coreRoot: path.resolve(options.coreRoot ?? CORE_ROOT),
		env: options.env ?? {},
		...(options.openBucket === undefined ? {} : { openBucket: options.openBucket }),
		...(options.fetch === undefined ? {} : { fetch: options.fetch }),
		...(options.importPrettier === undefined ? {} : { importPrettier: options.importPrettier }),
		...(options.importS3 === undefined ? {} : { importS3: options.importS3 }),
		...(options.spawn === undefined ? {} : { spawn: options.spawn }),
		...(options.start === undefined ? {} : { start: options.start }),
		out: (line) => out.push(line),
		err: (line) => err.push(line),
	})
	const text = (lines: string[]) => lines.map((line) => `${line}\n`).join('')
	return { status, stdout: text(out), stderr: text(err) }
}
