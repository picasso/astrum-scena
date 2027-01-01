import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { startInherited } from '../child-process.ts'
import type { CliContext } from '../context.ts'
import { siteEnv } from '../images/site-env.ts'
import { PHOTO_MATCHES_PATH, type PhotoRequest } from './contract.ts'

// runs the photo matching tool on the terminal of the command. Its page stays open until the owner
// closes it, which may take hours

const ENV_LINE = 'IMAGES_IDENTIFY_ROOT=<directory of the photo matching tool>'

export async function identifyRoot(context: CliContext): Promise<string> {
	const value = siteEnv(context).IMAGES_IDENTIFY_ROOT
	if (value === undefined)
		throw new Error(
			`IMAGES_IDENTIFY_ROOT is not set; add this line to .env at the site root:\n  ${ENV_LINE}`,
		)
	const root = path.resolve(context.root, value)
	const isDirectory = await stat(root).then(
		(stats) => stats.isDirectory(),
		() => false,
	)
	if (!isDirectory)
		throw new Error(
			`the directory of IMAGES_IDENTIFY_ROOT does not exist; correct this line of .env at the site root:\n  ${ENV_LINE}`,
		)
	return root
}

// the terminal sends Ctrl+C to the tool too, which decides what it means: the command only waits
const waitOnly = () => {}

export async function runIdentifyTool(
	context: CliContext,
	toolRoot: string,
	request: PhotoRequest,
): Promise<number> {
	const result = path.join(context.root, PHOTO_MATCHES_PATH)
	await mkdir(path.dirname(result), { recursive: true })
	// outside the site, since the request holds absolute paths
	const scratch = await mkdtemp(path.join(tmpdir(), 'astrum-scena-photos-'))
	let isStopped = false
	let stop = () => {}
	const onStop = () => {
		isStopped = true
		stop()
	}
	process.on('SIGINT', waitOnly)
	process.on('SIGTERM', onStop)
	process.on('SIGHUP', onStop)
	try {
		const requestFile = path.join(scratch, 'request.json')
		await writeFile(requestFile, `${JSON.stringify(request, null, 2)}\n`, 'utf8')
		const tool = (context.start ?? startInherited)(
			'pnpm',
			['identify', '--request', requestFile, '--result', result],
			{ cwd: toolRoot, env: context.env },
		)
		stop = tool.stop
		if (isStopped) stop()
		return await tool.exited
	} finally {
		process.off('SIGINT', waitOnly)
		process.off('SIGTERM', onStop)
		process.off('SIGHUP', onStop)
		await rm(scratch, { recursive: true, force: true })
	}
}
