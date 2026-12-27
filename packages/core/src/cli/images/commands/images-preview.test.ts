import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	unlinkSync,
	utimesSync,
	writeFileSync,
} from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { siteRoot } from '../../../config/site-root.ts'
import { loadImageCatalog, loadImageRelease } from '../../../lib/images/catalog.ts'
import { type Manifest, serializeManifest } from '../../../lib/images/manifest.ts'
import {
	buildReleaseDescriptor,
	releaseDescriptorPath,
	releaseDirPath,
	releaseManifestPath,
	serializeReleaseDescriptor,
} from '../../../lib/images/release.ts'
import { runAstrumScena } from '../../__fixtures__/index.ts'
import type { ProcessStarter } from '../../context.ts'
import { makeImageSite, syntheticManifest } from '../__fixtures__/index.ts'
import { contentPhotoIds } from '../content-photos.ts'

const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-images-preview-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

const PHOTO = 'boulder-beach-dusk'
const OTHER = 'dune-ridge'

let site: string
let count = 0
beforeEach(() => {
	site = makeImageSite(scratch, `site-${++count}`).site
	symlinkSync(path.join(siteRoot, 'node_modules'), path.join(site, 'node_modules'), 'dir')
})

function writeRelease(id: string, photos: Record<string, string>, written = new Date()): Manifest {
	const bytes = Object.fromEntries(
		Object.entries(photos).map(([photoId, text]) => [photoId, Buffer.from(text)]),
	)
	const manifest = syntheticManifest(bytes)
	const dir = releaseDirPath(site, id)
	for (const [photoId, body] of Object.entries(bytes)) {
		const file = path.join(dir, keyOf(manifest, photoId))
		mkdirSync(path.dirname(file), { recursive: true })
		writeFileSync(file, body)
	}
	writeFileSync(releaseManifestPath(dir), serializeManifest(manifest))
	utimesSync(releaseManifestPath(dir), written, written)
	return manifest
}
const keyOf = (manifest: Manifest, photoId: string): string =>
	manifest.photos[photoId]!.derivatives[0]!.objectKey

type Call = Parameters<ProcessStarter>
// stands for astro dev: `use` is what it does before it exits with `code`
const devServer =
	(calls: Call[], use: (env: Call[2]['env']) => Promise<void> = async () => {}, code = 0) =>
	(...call: Call): ReturnType<ProcessStarter> => {
		calls.push(call)
		return { exited: use(call[2].env).then(() => code), stop: () => {} }
	}

// a raw request, whose path fetch would normalize
const get = (origin: string, target: string, method = 'GET') =>
	new Promise<{ status: number; body: string; type: string | undefined }>((resolve, reject) => {
		const { hostname, port } = new URL(origin)
		request({ hostname, port, path: target, method, agent: false }, (response) => {
			let body = ''
			response.on('data', (chunk) => (body += String(chunk)))
			response.on('end', () =>
				resolve({
					status: response.statusCode!,
					body,
					type: response.headers['content-type'],
				}),
			)
		})
			.on('error', reject)
			.end()
	})

describe('images preview', () => {
	it('runs the astro dev of the site on the manifest and the files of the release', async () => {
		// the descriptor names another set, which the pages must not take
		writeFileSync(
			releaseDescriptorPath(site),
			serializeReleaseDescriptor(
				buildReleaseDescriptor({
					active: true,
					manifest: syntheticManifest({ [OTHER]: Buffer.from('active') }),
				}),
			),
		)
		const manifest = writeRelease('candidate', { [PHOTO]: 'not in the bucket' })
		const calls: Call[] = []
		let origin = ''
		const start = devServer(calls, async (env) => {
			origin = env.IMAGES_LOCAL_ORIGIN!
			const catalog = loadImageCatalog(site, env as NodeJS.ProcessEnv, { dev: true })
			expect(catalog.manifest).toEqual(manifest)
			expect(catalog.originBase).toBe(origin)
			expect(loadImageRelease(site, env as NodeJS.ProcessEnv, { dev: true })).toEqual({
				active: true,
				manifest,
			})
			expect(await get(catalog.originBase, `/${keyOf(catalog.manifest, PHOTO)}`)).toEqual({
				status: 200,
				body: 'not in the bucket',
				type: 'image/avif',
			})
		})
		const result = await runAstrumScena(site, ['images', 'preview', '--release', 'candidate'], {
			env: { KEPT: 'yes' },
			start,
		})
		expect(result.stderr).not.toContain('FAIL')
		expect(result.status).toBe(0)
		expect(calls).toHaveLength(1)
		const [file, args, options] = calls[0]!
		expect(file).toBe(process.execPath)
		expect(existsSync(args[0]!)).toBe(true)
		expect(args.slice(1)).toEqual(['dev', '--ignore-lock'])
		expect(options.cwd).toBe(site)
		expect(options.env.KEPT).toBe('yes')
		await expect(get(origin, '/')).rejects.toThrow('ECONN')
	})

	it("starts the bin of the site's own astro in the site, with the release in its environment", async () => {
		writeRelease('candidate', { [PHOTO]: 'photo' })
		const modules = path.join(site, 'node_modules')
		unlinkSync(modules)
		const astro = path.join(modules, 'astro')
		mkdirSync(astro, { recursive: true })
		writeFileSync(
			path.join(astro, 'package.json'),
			JSON.stringify({ name: 'astro', type: 'module', bin: { astro: './bin.js' } }),
		)
		const record = path.join(site, 'started.json')
		writeFileSync(
			path.join(astro, 'bin.js'),
			`import { writeFileSync } from 'node:fs'
const { IMAGES_LOCAL_MANIFEST, IMAGES_LOCAL_ORIGIN, RECORD } = process.env
const args = process.argv.slice(2)
writeFileSync(RECORD, JSON.stringify({ args, cwd: process.cwd(), IMAGES_LOCAL_MANIFEST, IMAGES_LOCAL_ORIGIN }))
process.exit(3)
`,
		)
		const result = await runAstrumScena(site, ['images', 'preview'], {
			env: { RECORD: record },
		})
		expect(result.stderr).not.toContain('FAIL')
		expect(result.status).toBe(3)
		expect(JSON.parse(readFileSync(record, 'utf8'))).toEqual({
			args: ['dev', '--ignore-lock'],
			cwd: realpathSync(site),
			IMAGES_LOCAL_MANIFEST: releaseManifestPath(releaseDirPath(site, 'candidate')),
			IMAGES_LOCAL_ORIGIN: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+$/) as string,
		})
	})

	it('serves the files of the release alone, on the loopback address', async () => {
		const manifest = writeRelease('candidate', { [PHOTO]: 'photo', [OTHER]: 'outside' })
		const dir = releaseDirPath(site, 'candidate')
		writeFileSync(path.join(dir, 'stray.txt'), 'stray')
		const outside = path.join(dir, keyOf(manifest, OTHER))
		rmSync(outside)
		symlinkSync(path.join(site, 'package.json'), outside)
		const start = devServer([], async (env) => {
			const origin = env.IMAGES_LOCAL_ORIGIN!
			expect(origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
			const photo = `/${keyOf(manifest, PHOTO)}`
			expect((await get(origin, photo)).status).toBe(200)
			expect(await get(origin, photo, 'HEAD')).toMatchObject({ status: 200, body: '' })
			expect((await get(origin, photo, 'POST')).status).toBe(405)
			for (const target of [
				'/',
				'/images-manifest.json',
				'/stray.txt',
				`/${PHOTO}/../stray.txt`,
				'/../../../../package.json',
				'/%2e%2e/%2e%2e/%2e%2e/%2e%2e/package.json',
				`/${keyOf(manifest, OTHER)}`,
			])
				expect((await get(origin, target)).status, target).toBe(404)
		})
		const result = await runAstrumScena(site, ['images', 'preview'], { start })
		expect(result.stderr).not.toContain('FAIL')
		expect(result.status).toBe(0)
	})

	it('takes the release written last without --release, whatever its id, and names it', async () => {
		writeRelease('zz-older', { [PHOTO]: 'older' }, new Date('2026-01-01'))
		writeRelease('aa-newer', { [PHOTO]: 'newer' }, new Date('2026-02-01'))
		// an interrupted build is no release
		mkdirSync(releaseDirPath(site, '.staging-later'), { recursive: true })
		mkdirSync(releaseDirPath(site, 'without-manifest'), { recursive: true })
		const calls: Call[] = []
		const result = await runAstrumScena(site, ['images', 'preview'], {
			start: devServer(calls),
		})
		expect(result.stdout).toContain('images preview: release aa-newer')
		expect(calls[0]![2].env.IMAGES_LOCAL_MANIFEST).toBe(
			releaseManifestPath(releaseDirPath(site, 'aa-newer')),
		)
	})

	it.each([
		['the site has no release', [], 'no release in .cache/images/releases'],
		['the id names none', ['--release', 'nowhere'], 'no release "nowhere"'],
	])('fails with a hint at images build when %s', async (_, options, message) => {
		const calls: Call[] = []
		const result = await runAstrumScena(site, ['images', 'preview', ...options], {
			start: devServer(calls),
		})
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(message)
		expect(result.stderr).toContain('astrum-scena images build')
		expect(calls).toEqual([])
	})

	it('warns with the number of the photos a partial release lacks, and still runs', async () => {
		writeRelease('partial', { [PHOTO]: 'photo' })
		const calls: Call[] = []
		const result = await runAstrumScena(site, ['images', 'preview'], {
			start: devServer(calls),
		})
		const total = contentPhotoIds(site).length
		expect(result.stderr).toContain(`lacks ${total - 1} of the ${total} photos`)
		expect(calls).toHaveLength(1)
	})

	it('exits with the code of astro dev, and with 0 when a signal stopped it', async () => {
		writeRelease('candidate', { [PHOTO]: 'photo' })
		const failed = await runAstrumScena(site, ['images', 'preview'], {
			start: devServer([], undefined, 3),
		})
		expect(failed.status).toBe(3)

		const listeners = process.listenerCount('SIGTERM')
		const stop = vi.fn()
		const stopped = await runAstrumScena(site, ['images', 'preview'], {
			start: () => {
				let exit!: (code: number) => void
				const exited = new Promise<number>((resolve) => (exit = resolve))
				setImmediate(() => process.emit('SIGTERM', 'SIGTERM'))
				return { exited, stop: stop.mockImplementation(() => exit(1)) }
			},
		})
		expect(stop).toHaveBeenCalledTimes(1)
		expect(stopped.status).toBe(0)
		expect(process.listenerCount('SIGTERM')).toBe(listeners)
	})
})
