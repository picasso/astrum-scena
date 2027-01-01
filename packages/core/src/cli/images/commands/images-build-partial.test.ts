import {
	appendFileSync,
	existsSync,
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { JSONL_HEADER } from '../../../lib/images/jsonl.ts'
import { type Manifest, parseManifest } from '../../../lib/images/manifest.ts'
import { MASTERS_REGISTRY_PATH } from '../../../lib/images/masters-registry.ts'
import {
	loadReleaseDescriptor,
	releaseDirPath,
	releaseManifestPath,
} from '../../../lib/images/release.ts'
import { runAstrumScena } from '../../__fixtures__/index.ts'
import {
	type ImageSite,
	makeEmptyImageSite,
	makeImageSite,
	masterBytes,
	rootsOptions,
	sha256,
} from '../__fixtures__/index.ts'
import { endExifTool } from '../exiftool.ts'

// a release cut from an unfinished registry: what is encoded, carried over, left out and refused

const encoded = vi.hoisted((): string[] => [])
vi.mock('../../../lib/images/build/engine.ts', async (importOriginal) => {
	const engine = await importOriginal<typeof import('../../../lib/images/build/engine.ts')>()
	return {
		...engine,
		buildPhotoLadder: (input: Parameters<typeof engine.buildPhotoLadder>[0]) => {
			encoded.push(input.photoId)
			return engine.buildPhotoLadder(input)
		},
	}
})

const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-images-partial-'))
afterAll(async () => {
	await endExifTool()
	rmSync(scratch, { recursive: true, force: true })
})
beforeEach(() => {
	encoded.length = 0
})

type Row = {
	legacyId: string
	masterFilename: string | null
	masterSha256: string | null
	status: string
	fallback?: string
}
type Status = 'draft' | 'published'

const photosDir = (site: ImageSite) => path.join(site.site, 'src/content/photos')
const photoPath = (site: ImageSite, id: string) => path.join(photosDir(site), `${id}.yaml`)

const emptySite = (name: string): ImageSite => makeEmptyImageSite(scratch, name)

const addPhoto = (site: ImageSite, id: string, status: Status = 'published') =>
	writeFileSync(photoPath(site, id), `status: ${status}\nlegacyId: wp:${id}\n`)

const writeRegistry = (site: ImageSite, rows: Record<string, Omit<Row, 'legacyId'>>) =>
	writeFileSync(
		path.join(site.site, MASTERS_REGISTRY_PATH),
		JSONL_HEADER +
			Object.entries(rows)
				.map(([id, row]) => `${JSON.stringify({ legacyId: `wp:${id}`, ...row })}\n`)
				.join(''),
	)

async function addFile(root: string, file: string, width: number): Promise<string> {
	const bytes = await masterBytes(width, 200)
	writeFileSync(path.join(root, file), bytes)
	return sha256(bytes)
}

const matched = (masterFilename: string, masterSha256: string) => ({
	masterFilename,
	masterSha256,
	status: 'matched',
})
const without = (status: string) => ({ masterFilename: null, masterSha256: null, status })

const build = (site: ImageSite, release: string, ...options: string[]) =>
	runAstrumScena(site.site, [
		'images',
		'build',
		...rootsOptions(site),
		'--release',
		release,
		...options,
	])

const rawManifest = (site: ImageSite, release: string): string =>
	readFileSync(releaseManifestPath(releaseDirPath(site.site, release)), 'utf8')
const manifestOf = (site: ImageSite, release: string): Manifest =>
	parseManifest(JSON.parse(rawManifest(site, release)))

async function expectIntact(site: ImageSite, release: string): Promise<void> {
	const argv = ['images', 'check-derivatives', '--release', release]
	const result = await runAstrumScena(site.site, argv)
	expect(result.status, result.stderr).toBe(0)
}

// the descriptor is only created by `init`, so a site without one gets the inactive form first
async function activate(site: ImageSite, release: string): Promise<void> {
	const file = path.join(site.site, 'src/generated/images-release.json')
	if (!existsSync(file)) {
		const manifest = { ...manifestOf(site, release), photos: {} }
		writeFileSync(
			file,
			JSON.stringify({
				schemaVersion: 1,
				active: false,
				configDigest: manifest.configDigest,
				manifest,
			}),
		)
	}
	const result = await runAstrumScena(site.site, ['images', 'activate', '--release', release])
	expect(result.status, result.stderr).toBe(0)
}

// two photos with masters in the active release `first`
async function activeSite(name: string) {
	const site = emptySite(name)
	addPhoto(site, 'cliff')
	addPhoto(site, 'meadow')
	const cliff = matched('cliff.jpg', await addFile(site.masters, 'cliff.jpg', 300))
	const meadow = matched('meadow.jpg', await addFile(site.masters, 'meadow.jpg', 310))
	writeRegistry(site, { cliff, meadow })
	const first = await build(site, 'first')
	expect(first.status, first.stderr).toBe(0)
	await activate(site, 'first')
	encoded.length = 0
	return { site, cliff, meadow }
}

describe('images build after an active release', () => {
	it('encodes nothing and gives the same manifest when nothing changed, all with --rebuild', async () => {
		const { site } = await activeSite('unchanged')
		const second = await build(site, 'second')
		expect(second.status, second.stderr).toBe(0)
		expect(encoded).toEqual([])
		expect(second.stdout).toContain('encoded:     0')
		expect(second.stdout).toContain('unchanged:   2')
		expect(rawManifest(site, 'second')).toBe(rawManifest(site, 'first'))
		await expectIntact(site, 'second')

		const rebuilt = await build(site, 'third', '--rebuild')
		expect(rebuilt.status, rebuilt.stderr).toBe(0)
		expect(encoded).toEqual(['cliff', 'meadow'])
	}, 120_000)

	it('encodes only the photo whose master changed in the registry or whose files are damaged', async () => {
		const { site, meadow } = await activeSite('one-changed')
		const sha = await addFile(site.masters, 'cliff.jpg', 320)
		writeRegistry(site, { cliff: matched('cliff.jpg', sha), meadow })
		const second = await build(site, 'second')
		expect(second.status, second.stderr).toBe(0)
		expect(encoded).toEqual(['cliff'])
		expect(manifestOf(site, 'second').photos.cliff!.masterSha256).toBe(sha)

		await activate(site, 'second')
		encoded.length = 0
		for (const release of ['first', 'second']) {
			const [file] = manifestOf(site, 'second').photos.meadow!.derivatives
			const target = path.join(releaseDirPath(site.site, release), file!.objectKey)
			// the same length, so only the sha256 tells
			const bytes = readFileSync(target)
			bytes[bytes.length - 1]! ^= 0xff
			writeFileSync(target, bytes)
		}
		const third = await build(site, 'third')
		expect(third.status, third.stderr).toBe(0)
		expect(encoded).toEqual(['meadow'])
		await expectIntact(site, 'third')
	}, 120_000)

	it('keeps the files of a photo whose master changed or is gone, and cuts the rest', async () => {
		const { site, cliff, meadow } = await activeSite('kept')
		const before = manifestOf(site, 'first').photos
		// the file has other bytes than the registry records, and a new photo waits to be cut
		await addFile(site.masters, 'cliff.jpg', 330)
		renameSync(
			path.join(site.masters, 'meadow.jpg'),
			path.join(path.dirname(site.masters), 'meadow.jpg'),
		)
		addPhoto(site, 'shore')
		const shore = matched('shore.jpg', await addFile(site.masters, 'shore.jpg', 340))
		writeRegistry(site, { cliff, meadow, shore })
		const result = await build(site, 'second')
		expect(result.status, result.stderr).toBe(0)
		expect(encoded).toEqual(['shore'])
		const { photos } = manifestOf(site, 'second')
		expect(photos.cliff).toEqual(before.cliff)
		expect(photos.meadow).toEqual(before.meadow)
		expect(photos.shore!.masterSha256).toBe(shore.masterSha256)
		await expectIntact(site, 'second')
		expect(result.stdout).toContain('cliff: [hash-drift]')
		expect(result.stdout).toContain('meadow: [missing-master]')
		expect(result.stdout).toContain('pnpm photos:identify')
	}, 120_000)

	it('keeps files from the media directory of a site that serves its images itself', async () => {
		// a demo photo without a master, whose files lie in public/ and in no cache release
		const site = makeImageSite(scratch, 'self-hosted')
		const { descriptor } = loadReleaseDescriptor(site.site)
		const result = await build(site, 'first', '--photos', 'ice-cloud')
		expect(result.status, result.stderr).toBe(0)
		expect(manifestOf(site, 'first').photos['ice-cloud']).toEqual(
			descriptor.manifest.photos['ice-cloud'],
		)
		await expectIntact(site, 'first')
		expect(result.stdout).toContain('ice-cloud: [not-resolvable]')
	}, 60_000)

	it('fails with every photo whose files cannot be kept, and cuts no release', async () => {
		const { site } = await activeSite('not-kept')
		for (const name of ['cliff.jpg', 'meadow.jpg']) rmSync(path.join(site.masters, name))
		const config = path.join(site.site, 'site.lock.yaml')
		const lock = readFileSync(config, 'utf8')
		writeFileSync(config, lock.replace('avif: 50', 'avif: 51'))
		const settings = await build(site, 'second')
		expect(settings.status).toBe(1)
		for (const id of ['cliff', 'meadow'])
			expect(settings.stderr).toMatch(
				new RegExp(`${id}: \\[missing-master\\].*the image settings changed`),
			)

		writeFileSync(config, lock)
		rmSync(releaseDirPath(site.site, 'first'), { recursive: true })
		const files = await build(site, 'second')
		expect(files.status).toBe(1)
		for (const id of ['cliff', 'meadow'])
			expect(files.stderr).toMatch(
				new RegExp(`${id}: \\[missing-master\\].*are not on this machine`),
			)
		expect(files.stderr).toContain('pnpm photos:identify')
		expect(encoded).toEqual([])
		expect(existsSync(releaseDirPath(site.site, 'second'))).toBe(false)
	}, 120_000)

	it('leaves out a draft whose files cannot be kept, and fails only for a published photo', async () => {
		const { site, cliff, meadow } = await activeSite('draft-not-kept')
		addPhoto(site, 'meadow', 'draft')
		// a valid id that every object inherits
		addPhoto(site, 'constructor', 'draft')
		writeRegistry(site, { cliff, meadow, constructor: matched('gone.jpg', 'a'.repeat(64)) })
		rmSync(path.join(site.masters, 'meadow.jpg'))
		rmSync(releaseDirPath(site.site, 'first'), { recursive: true })
		const result = await build(site, 'second')
		expect(result.status, result.stderr).toBe(0)
		expect(Object.keys(manifestOf(site, 'second').photos)).toEqual(['cliff'])
		expect(result.stdout).toMatch(/meadow: \[missing-master\].*are not on this machine/)
		expect(result.stdout).toContain('constructor: [missing-master]')

		rmSync(releaseDirPath(site.site, 'second'), { recursive: true })
		rmSync(path.join(site.masters, 'cliff.jpg'))
		const failed = await build(site, 'third')
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('cliff: [missing-master]')
		expect(failed.stderr).not.toContain('meadow')
		expect(existsSync(releaseDirPath(site.site, 'third'))).toBe(false)
	}, 120_000)

	it('leaves an undecided draft out even when the active release has it', async () => {
		const { site, cliff } = await activeSite('draft-again')
		addPhoto(site, 'meadow', 'draft')
		writeRegistry(site, { cliff, meadow: without('open') })
		const result = await build(site, 'second')
		expect(result.status, result.stderr).toBe(0)
		expect(Object.keys(manifestOf(site, 'second').photos)).toEqual(['cliff'])
		expect(result.stdout).toContain('meadow: [not-resolvable]')
	}, 120_000)
})

describe('images build with undecided photos', () => {
	it('leaves out and names the drafts without a master', async () => {
		const site = emptySite('drafts')
		const drafts = { fog: 'open', lake: 'excluded', reef: 'later' }
		addPhoto(site, 'cliff')
		for (const id of Object.keys(drafts)) addPhoto(site, id, 'draft')
		const cliff = matched('cliff.jpg', await addFile(site.masters, 'cliff.jpg', 300))
		writeRegistry(site, {
			cliff,
			...Object.fromEntries(
				Object.entries(drafts).map(([id, status]) => [id, without(status)]),
			),
		})
		const result = await build(site, 'first')
		expect(result.status, result.stderr).toBe(0)
		expect(encoded).toEqual(['cliff'])
		for (const [id, status] of Object.entries(drafts))
			expect(result.stdout).toContain(
				`${id}: [not-resolvable] the registry row has no master (status ${status})`,
			)

		const alone = await build(site, 'second', '--photos', 'fog,lake')
		expect(alone.status).toBe(1)
		expect(alone.stderr).toMatch(/no photo to cut[^]*fog: [^]*lake: /)
	}, 60_000)

	it('fails with every published photo that has no picture at all', async () => {
		const site = emptySite('no-picture')
		addPhoto(site, 'cliff')
		addPhoto(site, 'fog')
		addPhoto(site, 'lake')
		const cliff = matched('cliff.jpg', await addFile(site.masters, 'cliff.jpg', 300))
		writeRegistry(site, { cliff, fog: without('open'), lake: matched('l.jpg', 'a'.repeat(64)) })
		symlinkSync(path.join(site.masters, 'nowhere'), path.join(site.masters, 'dangling.jpg'))
		const result = await build(site, 'first')
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('cannot read "dangling.jpg" under the masters root')
		expect(result.stderr).toMatch(/without a picture:[^]*fog: [^]*lake: /)
		expect(result.stderr).not.toContain('cliff')
		expect(encoded).toEqual([])
		expect(existsSync(releaseDirPath(site.site, 'first'))).toBe(false)
	}, 60_000)

	it('cuts a `later` photo from its fallback copy, and it alone again once it is matched', async () => {
		const site = emptySite('later')
		addPhoto(site, 'cliff')
		addPhoto(site, 'reef')
		const cliff = matched('cliff.jpg', await addFile(site.masters, 'cliff.jpg', 300))
		const copy = await addFile(site.fallback, 'reef-web.jpg', 310)
		writeRegistry(site, {
			cliff,
			reef: {
				masterFilename: null,
				masterSha256: copy,
				status: 'later',
				fallback: 'reef-web.jpg',
			},
		})
		const first = await build(site, 'first')
		expect(first.status, first.stderr).toBe(0)
		expect(first.stdout).toMatch(/temporary, cut from a fallback copy:\n {4}reef\n/)
		expect(manifestOf(site, 'first').photos.reef!.masterSha256).toBe(copy)
		await activate(site, 'first')

		encoded.length = 0
		const master = await addFile(site.masters, 'reef.jpg', 320)
		writeRegistry(site, { cliff, reef: matched('reef.jpg', master) })
		const second = await build(site, 'second')
		expect(second.status, second.stderr).toBe(0)
		expect(encoded).toEqual(['reef'])
		expect(second.stdout).not.toContain('temporary')
		expect(manifestOf(site, 'second').photos.reef!.masterSha256).toBe(master)
	}, 120_000)

	it('leaves out only the draft whose fallback copy cannot be read', async () => {
		const site = emptySite('unreadable-copy')
		addPhoto(site, 'cliff')
		addPhoto(site, 'reef', 'draft')
		const cliff = matched('cliff.jpg', await addFile(site.masters, 'cliff.jpg', 300))
		symlinkSync('reef.jpg', path.join(site.fallback, 'reef.jpg'))
		writeRegistry(site, {
			cliff,
			reef: { ...without('later'), masterSha256: 'a'.repeat(64), fallback: 'reef.jpg' },
		})
		const result = await build(site, 'first')
		expect(result.status, result.stderr).toBe(0)
		expect(Object.keys(manifestOf(site, 'first').photos)).toEqual(['cliff'])
		expect(result.stdout).toContain('reef: [missing-master] file "reef.jpg" cannot be read')
	}, 60_000)

	it('stops on a photo record with a broken identity', async () => {
		const site = emptySite('broken-identity')
		addPhoto(site, 'cliff')
		addPhoto(site, 'fog', 'draft')
		appendFileSync(photoPath(site, 'fog'), `sha256: ${'a'.repeat(64)}\n`)
		const cliff = matched('cliff.jpg', await addFile(site.masters, 'cliff.jpg', 300))
		writeRegistry(site, { cliff })
		const result = await build(site, 'first')
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('[invalid-source]')
		expect(encoded).toEqual([])
		expect(existsSync(releaseDirPath(site.site, 'first'))).toBe(false)
	})
})
