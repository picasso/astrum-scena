import {
	appendFileSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { parseManifest } from '../../../lib/images/manifest.ts'
import { MASTERS_REGISTRY_PATH } from '../../../lib/images/masters-registry.ts'
import { IMAGES_PUBLIC_RELATIVE_PATH } from '../../../lib/images/public-config.ts'
import { releaseDirPath, releaseManifestPath } from '../../../lib/images/release.ts'
import { runAstrumScena } from '../../__fixtures__/index.ts'
import {
	addMaster,
	type ImageSite,
	makeImageSite,
	masterBytes,
	rootsOptions,
	sha256,
} from '../__fixtures__/index.ts'
import { detectColorMode } from '../colormode.ts'
import { endExifTool } from '../exiftool.ts'

// colormode, ladder-report and the public config on a temporary site with synthetic masters

const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-images-commands-'))
afterAll(async () => {
	await endExifTool()
	rmSync(scratch, { recursive: true, force: true })
})

const PHOTO = 'boulder-beach-dusk'
const RELEASE = 'report-01'

let fixture: ImageSite

beforeAll(async () => {
	fixture = makeImageSite(scratch)
	await addMaster(fixture, { photoId: PHOTO })
	const built = await runAstrumScena(fixture.site, [
		'images',
		'build',
		...rootsOptions(fixture),
		'--release',
		RELEASE,
		'--photos',
		PHOTO,
	])
	expect(built.status, built.stderr).toBe(0)
}, 120_000)

describe('images ladder-report', () => {
	it('reports the ladder and replays every derivative from its master', async () => {
		const result = await runAstrumScena(
			fixture.site,
			['images', 'ladder-report', '--release', RELEASE, '--pixels'],
			{ env: { IMAGES_MASTERS_ROOT: fixture.masters } },
		)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain(`images ladder-report ${RELEASE}`)
		expect(result.stdout).toContain('photos: 1; files: 8;')
		expect(result.stdout).toContain('no watermarked file: (none)')
		expect(result.stdout).toContain('pixel replay: 8 files, diff 0')
	}, 60_000)

	const fileCount = (site: ImageSite, photoId: string): number => {
		const manifest = releaseManifestPath(releaseDirPath(site.site, RELEASE))
		return parseManifest(JSON.parse(readFileSync(manifest, 'utf8'))).photos[photoId]!
			.derivatives.length
	}

	it('names a photo without a master and replays the ones after it', async () => {
		const site = makeImageSite(scratch, 'replay-no-master')
		const [missing, present] = [PHOTO, 'dune-ridge'] as const
		await addMaster(site, { photoId: missing })
		await addMaster(site, { photoId: present, width: 910 })
		const built = await runAstrumScena(site.site, [
			'images',
			'build',
			...rootsOptions(site),
			'--release',
			RELEASE,
			'--photos',
			`${missing},${present}`,
		])
		expect(built.status, built.stderr).toBe(0)
		rmSync(path.join(site.masters, `${missing}.jpg`))
		symlinkSync(path.join(site.masters, 'nowhere'), path.join(site.masters, 'dangling.jpg'))
		const result = await runAstrumScena(
			site.site,
			['images', 'ladder-report', '--release', RELEASE, '--pixels'],
			{ env: { IMAGES_MASTERS_ROOT: site.masters } },
		)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain(`pixel replay: ${fileCount(site, present)} files, diff 0`)
		expect(result.stdout).toContain(`${missing}: [missing-master]`)
		expect(result.stderr).toContain('cannot read "dangling.jpg" under the masters root')
	}, 60_000)

	it('replays a fallback photo with relative roots from the .env of the site', async () => {
		const site = makeImageSite(scratch, 'replay-fallback')
		const bytes = await masterBytes(920, 600)
		const digest = sha256(bytes)
		writeFileSync(path.join(site.fallback, 'web.jpg'), bytes)
		const row = {
			id: PHOTO,
			masterFilename: 'web.jpg',
			masterSha256: digest,
			status: 'fallback',
			fallback: 'web.jpg',
		}
		appendFileSync(path.join(site.site, MASTERS_REGISTRY_PATH), `${JSON.stringify(row)}\n`)
		appendFileSync(
			path.join(site.site, 'src/content/photos', `${PHOTO}.yaml`),
			`sha256: ${digest}\nmaster: web.jpg\n`,
		)
		writeFileSync(
			path.join(site.site, '.env'),
			'IMAGES_MASTERS_ROOT=../masters\nIMAGES_FALLBACK_ROOT=../fallback\n',
		)
		const run = (...argv: string[]) =>
			runAstrumScena(path.dirname(site.site), ['images', ...argv, '--root', 'site'])
		const built = await run('build', '--release', RELEASE, '--photos', PHOTO)
		expect(built.status, built.stderr).toBe(0)
		const result = await run('ladder-report', '--release', RELEASE, '--pixels')
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain(`pixel replay: ${fileCount(site, PHOTO)} files, diff 0`)
		expect(result.stdout).not.toContain('no master')
	}, 60_000)

	it('compares with a release cut before the width ladder', async () => {
		const old = releaseDirPath(fixture.site, 'old-roles')
		mkdirSync(old, { recursive: true })
		writeFileSync(
			releaseManifestPath(old),
			JSON.stringify({
				schemaVersion: 2,
				photos: { a: { roles: { thumb: { derivatives: [{ byteSize: 10 }] } } } },
			}),
		)
		const result = await runAstrumScena(fixture.site, [
			'images',
			'ladder-report',
			'--release',
			RELEASE,
			'--compare',
			'old-roles',
		])
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain('compare old-roles: 1 files, 10 bytes')
	})

	it('needs a release, and the masters for --pixels', async () => {
		const missing = await runAstrumScena(fixture.site, ['images', 'ladder-report'])
		expect(missing.status).toBe(1)
		expect(missing.stderr).toContain('--release <id> names the release to report')
		const noRoots = await runAstrumScena(fixture.site, [
			'images',
			'ladder-report',
			'--release',
			RELEASE,
			'--pixels',
		])
		expect(noRoots.status).toBe(1)
		expect(noRoots.stderr).toContain('IMAGES_MASTERS_ROOT')
		// --masters belongs to build and colormode, not to the report
		const foreign = await runAstrumScena(fixture.site, [
			'images',
			'ladder-report',
			'--release',
			RELEASE,
			...rootsOptions(fixture),
		])
		expect(foreign.status).toBe(2)
		expect(foreign.stderr).toContain('unknown option: --masters')
	})
})

describe('images colormode', () => {
	// the photos of the demo but two, which get synthetic colored masters
	const keepOnly = (site: ImageSite, photos: readonly string[]) => {
		const directory = path.join(site.site, 'src/content/photos')
		for (const file of readdirSync(directory))
			if (!photos.includes(path.basename(file, '.yaml'))) rmSync(path.join(directory, file))
	}

	it('writes the detected colorMode into a photo without one and keeps an authored one', async () => {
		const site = makeImageSite(scratch, 'colormode')
		const [color, authored] = ['boulder-beach-dusk', 'dune-ridge']
		keepOnly(site, [color!, authored!])
		// distinct sizes, so no two masters share a sha256
		for (const [index, photoId] of [color!, authored!].entries())
			await addMaster(site, { photoId, width: 400 + index })
		const file = (photoId: string) =>
			path.join(site.site, 'src/content/photos', `${photoId}.yaml`)
		const authoredSource = readFileSync(file(authored!), 'utf8')
		writeFileSync(
			file(color!),
			readFileSync(file(color!), 'utf8').replace('colorMode: color\n', ''),
		)
		const result = await runAstrumScena(site.site, [
			'images',
			'colormode',
			...rootsOptions(site),
		])
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain(`added:     ${color} (color)`)
		expect(readFileSync(file(color!), 'utf8')).toContain('colorMode: color\n')
		// the authored photo is black-and-white, while its synthetic master is colored
		expect(readFileSync(file(authored!), 'utf8')).toBe(authoredSource)
		expect(result.stdout).toContain(`${authored}: kept black-and-white, detected color`)
	}, 60_000)

	it('leaves out and names a photo without a master, and detects the others', async () => {
		const site = makeImageSite(scratch, 'colormode-no-master')
		const [photo, orphan] = ['boulder-beach-dusk', 'dune-ridge'] as const
		keepOnly(site, [photo, orphan])
		await addMaster(site, { photoId: photo })
		symlinkSync(path.join(site.masters, 'nowhere'), path.join(site.masters, 'dangling.jpg'))
		const file = path.join(site.site, 'src/content/photos', `${photo}.yaml`)
		writeFileSync(file, readFileSync(file, 'utf8').replace('colorMode: color\n', ''))
		const result = await runAstrumScena(site.site, [
			'images',
			'colormode',
			...rootsOptions(site),
		])
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain(`added:     ${photo} (color)`)
		expect(result.stderr).toContain('cannot read "dangling.jpg" under the masters root')
		expect(result.stdout).toContain(`no master, left out:\n    ${orphan}: [not-resolvable]`)
	}, 60_000)

	it('writes nothing when a later photo fails, leaving the earlier files unchanged', async () => {
		const site = makeImageSite(scratch, 'colormode-invalid')
		const photos = ['boulder-beach-dusk', 'tide-pool-ripples']
		keepOnly(site, photos)
		for (const [index, photoId] of photos.entries())
			await addMaster(site, { photoId, width: 400 + index })
		const file = (photoId: string) =>
			path.join(site.site, 'src/content/photos', `${photoId}.yaml`)
		const earlier = readFileSync(file(photos[0]!), 'utf8').replace('colorMode: color\n', '')
		writeFileSync(file(photos[0]!), earlier)
		writeFileSync(
			file(photos[1]!),
			readFileSync(file(photos[1]!), 'utf8').replace('colorMode: color', 'colorMode: sepia'),
		)
		const result = await runAstrumScena(site.site, [
			'images',
			'colormode',
			...rootsOptions(site),
		])
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('invalid colorMode "sepia"')
		expect(readFileSync(file(photos[0]!), 'utf8')).toBe(earlier)
	}, 60_000)

	it('detects black-and-white from a gray master', async () => {
		const gray = await sharp({
			create: { width: 64, height: 64, channels: 3, background: '#808080' },
		})
			.png()
			.toBuffer()
		expect(await detectColorMode(gray)).toBe('black-and-white')
	})
})

describe('images public-init and check images-public-config', () => {
	it('rewrites the same bytes, and the gate fails on a stale or hand-edited file', async () => {
		const { site } = makeImageSite(scratch, 'public')
		const file = path.join(site, IMAGES_PUBLIC_RELATIVE_PATH)
		const original = readFileSync(file, 'utf8')
		const init = await runAstrumScena(site, ['images', 'public-init'])
		expect(init.status, init.stderr).toBe(0)
		expect(readFileSync(file, 'utf8')).toBe(original)

		writeFileSync(file, original.replace('"credit": "', '"credit": "x'))
		const stale = await runAstrumScena(site, ['check', 'images-public-config'])
		expect(stale.status).toBe(1)
		expect(stale.stderr).toContain('public config is stale')
		expect(stale.stderr).toContain('Regenerate: astrum-scena images public-init')

		writeFileSync(file, JSON.stringify(JSON.parse(original)))
		const handEdited = await runAstrumScena(site, ['check', 'images-public-config'])
		expect(handEdited.status).toBe(1)
		expect(handEdited.stderr).toContain('not canonical')
	})
})
