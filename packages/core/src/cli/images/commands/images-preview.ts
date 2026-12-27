import { spawn } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

import {
	IMAGE_RELEASES_RELATIVE_PATH,
	loadManifestFile,
	releaseDirPath,
	releaseManifestPath,
} from '../../../lib/images/release.ts'
import { type CliContext, command, type ProcessStarter } from '../../context.ts'
import { contentPhotoIds } from '../content-photos.ts'
import { serveRelease } from '../release-server.ts'
import { releaseOption, runImageCommand } from './image-command.ts'

// `astro dev` on a cache release that no bucket holds yet: the pages read its manifest instead of the
// release descriptor and take its files from a server of this command (the local mode of
// lib/images/catalog.ts, set by the environment alone). No tracked file of the site is
// written, so whatever stops the command leaves nothing to restore

const NAME = 'images preview'

const STOP_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const

// the release whose manifest was written last: an id may be any name, so it gives no order
function newestRelease(root: string): string | undefined {
	const directory = path.join(root, IMAGE_RELEASES_RELATIVE_PATH)
	if (!existsSync(directory)) return undefined
	return readdirSync(directory, { withFileTypes: true })
		.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
		.flatMap(({ name }) => {
			const manifest = statSync(releaseManifestPath(path.join(directory, name)), {
				throwIfNoEntry: false,
			})
			return manifest ? [{ name, written: manifest.mtimeMs }] : []
		})
		.sort((a, b) => b.written - a.written)[0]?.name
}

function subjectRelease(context: CliContext): string {
	const build = `cut one with ${command(context, 'images build')}`
	const asked = releaseOption(context)
	if (asked === undefined) {
		const newest = newestRelease(context.root)
		if (newest === undefined)
			throw new Error(`no release in ${IMAGE_RELEASES_RELATIVE_PATH}; ${build}`)
		return newest
	}
	if (!existsSync(releaseManifestPath(releaseDirPath(context.root, asked))))
		throw new Error(`no release "${asked}" in ${IMAGE_RELEASES_RELATIVE_PATH}; ${build}`)
	return asked
}

// the astro the site itself depends on
function astroBin(root: string): string {
	const manifest = createRequire(path.join(root, 'package.json')).resolve('astro/package.json')
	const { bin } = JSON.parse(readFileSync(manifest, 'utf8')) as { bin: { astro: string } }
	return path.join(path.dirname(manifest), bin.astro)
}

const inherited: ProcessStarter = (file, args, { cwd, env }) => {
	const child = spawn(file, args, { cwd, env, stdio: 'inherit' })
	return {
		exited: new Promise((resolve, reject) => {
			child.once('error', reject)
			child.once('exit', (code) => resolve(code ?? 1))
		}),
		stop: () => void child.kill('SIGTERM'),
	}
}

export function imagesPreview(context: CliContext): Promise<number> {
	return runImageCommand(context, NAME, async () => {
		const { root } = context
		const releaseId = subjectRelease(context)
		const releaseDir = releaseDirPath(root, releaseId)
		const manifestPath = releaseManifestPath(releaseDir)
		const { manifest } = loadManifestFile(manifestPath)
		const astro = astroBin(root)

		context.out(`${NAME}: release ${releaseId}`)
		const photos = contentPhotoIds(root)
		const missing = photos.filter((id) => !Object.hasOwn(manifest.photos, id)).length
		if (missing > 0)
			context.err(
				`${NAME}: warning: the release lacks ${missing} of the ${photos.length} photos of the site; a page that needs one of them fails or leaves it out`,
			)

		const server = await serveRelease(releaseDir, manifest)
		let stopped = false
		let stop = () => {}
		const onSignal = () => {
			stopped = true
			stop()
		}
		for (const signal of STOP_SIGNALS) process.on(signal, onSignal)
		try {
			// `--ignore-lock` keeps it in the foreground also when an agent runs the command, and lets it
			// run next to another dev server of the site
			const dev = (context.start ?? inherited)(
				process.execPath,
				[astro, 'dev', '--ignore-lock'],
				{
					cwd: root,
					env: {
						...context.env,
						IMAGES_LOCAL_MANIFEST: manifestPath,
						IMAGES_LOCAL_ORIGIN: server.origin,
					},
				},
			)
			stop = dev.stop
			if (stopped) stop()
			const code = await dev.exited
			return stopped ? 0 : code
		} finally {
			for (const signal of STOP_SIGNALS) process.off(signal, onSignal)
			await server.close()
		}
	})
}
