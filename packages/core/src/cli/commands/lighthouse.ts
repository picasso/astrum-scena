import { spawnSync } from 'node:child_process'
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { readOptionalYaml } from '../../config/yaml-file.ts'
import { isFile } from '../../lib/built-site/files.ts'
import { pageFile } from '../../lib/built-site/page-budget.ts'
import {
	lhciConfig,
	LIGHTHOUSE_PATH,
	type LighthouseConfig,
	lighthouseShards,
	parseLighthouseConfig,
} from '../../lib/lighthouse.ts'
import { type CliContext, label, type ProcessRunner, stringOption } from '../context.ts'
import { resolveDist } from './dist-check.ts'

// the lighthouse job of the site's CI: `lighthouse shards` gives its matrix the groups of
// lighthouse.yaml, and `lighthouse run --shard <n>` runs the lhci the core depends on with the config
// the core builds for that group, so the site sets only its URLs and numbers

export const LHCI_PACKAGE = '@lhci/cli'

export function loadLighthouseConfig(context: CliContext): LighthouseConfig {
	const raw = readOptionalYaml(context.root, LIGHTHOUSE_PATH)
	if (raw === undefined)
		throw new Error(
			`${label(context, path.join(context.root, LIGHTHOUSE_PATH))} missing; the lighthouse job of the site's CI measures the URL groups it lists against its thresholds`,
		)
	return parseLighthouseConfig(raw)
}

export function lighthouseShardsCommand(context: CliContext): number {
	const shards = JSON.stringify(lighthouseShards(loadLighthouseConfig(context)))
	const output = context.env.GITHUB_OUTPUT
	if (output !== undefined && output !== '') appendFileSync(output, `shards=${shards}\n`)
	context.out(shards)
	return 0
}

// the bin of lhci among the dependencies of the installed core
export function lhciBin(coreRoot: string): string {
	const manifest = createRequire(path.join(coreRoot, 'package.json')).resolve(
		`${LHCI_PACKAGE}/package.json`,
	)
	const { bin } = JSON.parse(readFileSync(manifest, 'utf8')) as { bin: { lhci: string } }
	return path.join(path.dirname(manifest), bin.lhci)
}

const inherited: ProcessRunner = (command, args, { cwd, env }) =>
	spawnSync(command, args, { cwd, env, stdio: 'inherit' }).status ?? 1

const SHARD = /^[1-9]\d*$/

export function lighthouseRun(context: CliContext): number {
	const fail = (message: string): number => {
		context.err(`lighthouse run FAIL: ${message}`)
		return 1
	}
	const config = loadLighthouseConfig(context)
	const shards = lighthouseShards(config)
	const shard = stringOption(context, '--shard')
	if (shard === undefined || !SHARD.test(shard) || !shards.includes(Number(shard)))
		return fail(
			`--shard needs one of the shards of ${LIGHTHOUSE_PATH}: ${shards.join(', ')}${shard === undefined ? '' : `, not ${shard}`}`,
		)
	const resolved = resolveDist(context, 'lighthouse run')
	if (resolved === undefined) return 1
	// lhci would score the 404 page of a path the build lacks
	const absent = config.groups[Number(shard) - 1]!.filter(
		(urlPath) => !isFile(path.join(resolved.dist, pageFile(urlPath))),
	)
	if (absent.length > 0)
		return fail(
			`the build ${resolved.shown} has no page for ${absent.map((urlPath) => `${urlPath} (${pageFile(urlPath)})`).join(', ')} of ${LIGHTHOUSE_PATH}`,
		)
	const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-lighthouse-'))
	try {
		const file = path.join(scratch, 'lighthouserc.json')
		writeFileSync(
			file,
			JSON.stringify(lhciConfig(config, Number(shard), resolved.dist), null, 2),
		)
		context.out(
			`lighthouse run: shard ${shard} of ${shards.length}, ${config.groups[Number(shard) - 1]!.join(' ')} on ${resolved.shown}`,
		)
		const status = (context.spawn ?? inherited)(
			process.execPath,
			[lhciBin(context.coreRoot), 'autorun', `--config=${file}`, '--failOnUploadFailure'],
			{ cwd: context.root, env: context.env },
		)
		return status === 0 ? 0 : fail(`lhci exited with ${status} on shard ${shard}`)
	} finally {
		rmSync(scratch, { recursive: true, force: true })
	}
}
