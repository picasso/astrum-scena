#!/usr/bin/env node
import { runCli } from './run.ts'

// the `astrum-scena-migrate-wp` bin, run from the installed package's `dist/` by Node alone
process.exitCode = await runCli(process.argv.slice(2), {
	cwd: process.cwd(),
	env: process.env,
	out: (line) => console.log(line),
	err: (line) => console.error(line),
})
