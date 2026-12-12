import { mkdir, mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import {
	computeConfigDigest,
	computeLegacyV1Digest,
	loadImageConfig,
} from '../../lib/images/build/config.ts'
import {
	buildEmptyManifest,
	type Manifest,
	parseManifest,
	serializeManifest,
} from '../../lib/images/manifest.ts'
import {
	buildReleaseDescriptor,
	descriptorManifestBytes,
	loadReleaseDescriptor,
	parseReleaseDescriptor,
	RELEASE_DESCRIPTOR_RELATIVE_PATH,
	releaseDirPath,
	releaseManifestPath,
	serializeReleaseDescriptor,
} from '../../lib/images/release.ts'
import { runAstrumScena } from '../__fixtures__/index.ts'
import { makeImageSite } from './__fixtures__/index.ts'
import {
	activateRelease,
	listActivationJournals,
	recoverActivation,
	redigestRelease,
} from './activate.ts'
import { imagesCacheDir } from './cache-path.ts'
import type { CheckResult } from './check-derivatives.ts'
import { acquireLock, releaseLock } from './locking.ts'

// the release here has no derivative files, so the integrity check is stubbed; the command tests run
// the real one

const RELEASE_ID = 'candidate'
const PHOTO = 'boulder-beach-dusk'
const okCheck = async (): Promise<CheckResult> => ({ ok: true, errors: [], derivativeCount: 0 })

const scratch = await mkdtemp(path.join(tmpdir(), 'astrum-scena-activate-'))
afterAll(() => rm(scratch, { recursive: true, force: true }))

let root: string
let count = 0

beforeEach(async () => {
	root = makeImageSite(scratch, `site-${(count += 1)}`).site
	const digest = computeConfigDigest(loadImageConfig(root))
	await writeFile(
		path.join(root, RELEASE_DESCRIPTOR_RELATIVE_PATH),
		serializeReleaseDescriptor(
			buildReleaseDescriptor({ active: false, manifest: buildEmptyManifest(digest) }),
		),
	)
	const sha = 'a'.repeat(64)
	const manifest: Manifest = {
		schemaVersion: 3,
		configDigest: digest,
		photos: {
			[PHOTO]: {
				masterSha256: sha,
				sourceWidth: 100,
				sourceHeight: 80,
				orientation: 1,
				dominantColor: '#647888',
				rightsId: 'astrum-scena-demo',
				derivatives: [
					{
						width: 100,
						height: 80,
						format: 'avif',
						objectKey: `${PHOTO}/100w-${sha}.avif`,
						sha256: sha,
						byteSize: 1,
						rightsEmbedded: true,
						privacyChecked: true,
						watermarkProfile: 'none',
					},
				],
			},
		},
	}
	const releaseDir = releaseDirPath(root, RELEASE_ID)
	await mkdir(releaseDir, { recursive: true })
	await writeFile(releaseManifestPath(releaseDir), serializeManifest(manifest))
})

const trackedRaw = () => readFile(path.join(root, RELEASE_DESCRIPTOR_RELATIVE_PATH), 'utf8')
const tracked = async () => parseReleaseDescriptor(JSON.parse(await trackedRaw()))
const releaseBytes = () => readFile(releaseManifestPath(releaseDirPath(root, RELEASE_ID)), 'utf8')
const journals = () => listActivationJournals(root)

describe('activateRelease', () => {
	it('switches the descriptor to the release and cleans the journal', async () => {
		await activateRelease(root, RELEASE_ID, { checkRelease: okCheck })
		const descriptor = await tracked()
		expect(descriptor.active).toBe(true)
		expect(descriptorManifestBytes(descriptor)).toBe(await releaseBytes())
		expect(await journals()).toEqual([])
	})

	it('refuses to start over a journal and changes nothing on a failed check', async () => {
		const before = await trackedRaw()
		await expect(
			activateRelease(root, RELEASE_ID, {
				checkRelease: async () => ({ ok: false, errors: ['x'], derivativeCount: 0 }),
			}),
		).rejects.toThrow(/integrity check/)
		expect(await trackedRaw()).toBe(before)
		await mkdir(path.join(root, '.cache/images/.activate-stale'), { recursive: true })
		await expect(activateRelease(root, RELEASE_ID, { checkRelease: okCheck })).rejects.toThrow(
			/unrecovered activation journal/,
		)
	})

	it('rolls forward after a crash past the commit', async () => {
		await expect(
			activateRelease(root, RELEASE_ID, {
				checkRelease: okCheck,
				hooks: {
					afterCommit: async () => {
						throw new Error('injected crash after commit')
					},
				},
			}),
		).rejects.toThrow(/injected crash/)
		expect(await journals()).toHaveLength(1)
		expect((await recoverActivation(root)).action).toBe('roll-forward')
		expect((await tracked()).active).toBe(true)
		expect(await journals()).toEqual([])
	})

	it('never overwrites an intact descriptor with a partial backup, and restores a corrupt one', async () => {
		const intact = await trackedRaw()
		const partial = path.join(root, '.cache/images/.activate-partial')
		await mkdir(partial, { recursive: true })
		await writeFile(path.join(partial, 'descriptor.bak'), '{ "cut', 'utf8')
		expect((await recoverActivation(root)).action).toBe('roll-back')
		expect(await trackedRaw()).toBe(intact)

		await mkdir(partial, { recursive: true })
		await writeFile(path.join(partial, 'descriptor.bak'), intact, 'utf8')
		await writeFile(path.join(root, RELEASE_DESCRIPTOR_RELATIVE_PATH), 'CORRUPT', 'utf8')
		expect((await recoverActivation(root)).action).toBe('roll-back')
		expect(await trackedRaw()).toBe(intact)
		expect((await recoverActivation(root)).action).toBe('none')
	})
})

// a descriptor as a release cut under IMAGE_DIGEST_VERSION 1 left it: active, with photos
const writeDescriptorWithDigest = async (configDigest: string) => {
	const manifest = parseManifest(JSON.parse(await releaseBytes()))
	const bytes = serializeReleaseDescriptor(
		buildReleaseDescriptor({ active: true, manifest: { ...manifest, configDigest } }),
	)
	await writeFile(path.join(root, RELEASE_DESCRIPTOR_RELATIVE_PATH), bytes)
	return bytes
}

// pins the descriptor's mtime in the past, so a rewrite of identical bytes still shows; the returned
// check compares the mtime and the inode after the call
const pinDescriptor = async () => {
	const file = path.join(root, RELEASE_DESCRIPTOR_RELATIVE_PATH)
	const past = new Date('2020-01-01T00:00:00Z')
	await utimes(file, past, past)
	const before = await stat(file)
	return async () => {
		const after = await stat(file)
		expect(after.mtimeMs).toBe(past.getTime())
		expect(after.ino).toBe(before.ino)
	}
}

describe('redigestRelease', () => {
	it('moves a descriptor of the version 1 digest to the current one, both fields and nothing else', async () => {
		const config = loadImageConfig(root)
		const legacy = computeLegacyV1Digest(config)
		const current = computeConfigDigest(config)
		const before = await writeDescriptorWithDigest(legacy)
		const releaseManifest = parseManifest(JSON.parse(await releaseBytes()))
		await writeFile(
			releaseManifestPath(releaseDirPath(root, RELEASE_ID)),
			serializeManifest({ ...releaseManifest, configDigest: legacy }),
		)
		const cacheRelease = await releaseBytes()

		expect(await redigestRelease(root)).toEqual({
			action: 'redigested',
			from: legacy,
			to: current,
		})
		const after = await trackedRaw()
		expect(after).toBe(before.replaceAll(legacy, current))
		const { descriptor } = loadReleaseDescriptor(root)
		expect(descriptor.configDigest).toBe(current)
		expect(descriptor.manifest.configDigest).toBe(current)
		expect(descriptor.active).toBe(true)
		expect(await releaseBytes()).toBe(cacheRelease)
	})

	it('rewrites an inactive descriptor the same way', async () => {
		const config = loadImageConfig(root)
		const legacy = computeLegacyV1Digest(config)
		await writeFile(
			path.join(root, RELEASE_DESCRIPTOR_RELATIVE_PATH),
			serializeReleaseDescriptor(
				buildReleaseDescriptor({ active: false, manifest: buildEmptyManifest(legacy) }),
			),
		)
		expect((await redigestRelease(root)).action).toBe('redigested')
		expect((await tracked()).active).toBe(false)
		expect((await tracked()).configDigest).toBe(computeConfigDigest(config))
	})

	it('writes nothing to a current descriptor', async () => {
		const before = await trackedRaw()
		const untouched = await pinDescriptor()
		expect((await redigestRelease(root)).action).toBe('none')
		expect(await trackedRaw()).toBe(before)
		await untouched()
	})

	it('waits on the cache lock and writes nothing while another command holds it', async () => {
		const before = await writeDescriptorWithDigest(computeLegacyV1Digest(loadImageConfig(root)))
		const handle = await acquireLock(imagesCacheDir(root))
		try {
			await expect(redigestRelease(root)).rejects.toThrow(/images lock held/)
			const result = await runAstrumScena(root, ['images', 'activate', '--redigest'])
			expect(result.status).toBe(1)
			expect(await trackedRaw()).toBe(before)
		} finally {
			await releaseLock(handle)
		}
	})

	it('refuses a descriptor cut from another config and names both digests', async () => {
		const config = loadImageConfig(root)
		const stale = 'b'.repeat(64)
		const before = await writeDescriptorWithDigest(stale)

		const error = await redigestRelease(root).catch((error: Error) => error)
		expect(error).toBeInstanceOf(Error)
		expect((error as Error).message).toContain(stale)
		expect((error as Error).message).toContain(computeConfigDigest(config))
		expect((error as Error).message).toContain(computeLegacyV1Digest(config))
		expect((error as Error).message).toMatch(/rebuild/)
		expect(await trackedRaw()).toBe(before)
	})

	it('names the descriptor when it is missing', async () => {
		await rm(path.join(root, RELEASE_DESCRIPTOR_RELATIVE_PATH))
		await expect(redigestRelease(root)).rejects.toThrow(RELEASE_DESCRIPTOR_RELATIVE_PATH)
	})

	it('refuses over an unfinished activation journal', async () => {
		const before = await writeDescriptorWithDigest(computeLegacyV1Digest(loadImageConfig(root)))
		await mkdir(path.join(root, '.cache/images/.activate-stale'), { recursive: true })
		await expect(redigestRelease(root)).rejects.toThrow(/unrecovered activation journal/)
		expect(await trackedRaw()).toBe(before)
	})
})

describe('images activate', () => {
	it('recovers an interrupted activation with --recover, and the gate names the journal until then', async () => {
		const before = await trackedRaw()
		await expect(
			activateRelease(root, RELEASE_ID, {
				checkRelease: okCheck,
				hooks: {
					afterStaged: async () => {
						throw new Error('injected crash at staged')
					},
				},
			}),
		).rejects.toThrow(/injected crash/)

		const gate = await runAstrumScena(root, ['check', 'images-policy'])
		expect(gate.status).toBe(1)
		expect(gate.stderr).toContain('unfinished activation journal')
		expect(gate.stderr).toContain('astrum-scena images activate --recover')
		const blocked = await runAstrumScena(root, ['images', 'activate', '--release', RELEASE_ID])
		expect(blocked.status).toBe(1)
		expect(blocked.stderr).toContain('run: astrum-scena images activate --recover')

		const recovered = await runAstrumScena(root, ['images', 'activate', '--recover'])
		expect(recovered.status, recovered.stderr).toBe(0)
		expect(recovered.stdout).toContain('images activate --recover OK (roll-back)')
		expect(await trackedRaw()).toBe(before)
		expect(await journals()).toEqual([])
	})

	it('moves the descriptor with --redigest, and a second run reports it current', async () => {
		const config = loadImageConfig(root)
		await writeDescriptorWithDigest(computeLegacyV1Digest(config))

		const first = await runAstrumScena(root, ['images', 'activate', '--redigest'])
		expect(first.status, first.stderr).toBe(0)
		expect(first.stdout).toContain('images activate --redigest OK')
		expect(first.stdout).toContain(computeConfigDigest(config))
		const moved = await trackedRaw()

		const untouched = await pinDescriptor()
		const second = await runAstrumScena(root, ['images', 'activate', '--redigest'])
		expect(second.status, second.stderr).toBe(0)
		expect(second.stdout).toContain('already current')
		expect(await trackedRaw()).toBe(moved)
		await untouched()

		await mkdir(path.join(root, '.cache/images/.activate-stale'), { recursive: true })
		const blocked = await runAstrumScena(root, ['images', 'activate', '--redigest'])
		expect(blocked.status).toBe(1)
		expect(blocked.stderr).toContain('astrum-scena images activate --recover')
	})

	it('fails --redigest on a descriptor of another config', async () => {
		const before = await writeDescriptorWithDigest('b'.repeat(64))
		const result = await runAstrumScena(root, ['images', 'activate', '--redigest'])
		expect(result.status).toBe(1)
		expect(result.stderr).toMatch(/rebuild/)
		expect(await trackedRaw()).toBe(before)
	})

	it.each([
		[['--recover', '--release', RELEASE_ID]],
		[['--recover', '--redigest']],
		[['--redigest', '--release', RELEASE_ID]],
	])('takes one of --release, --recover and --redigest: %j', async (flags) => {
		const before = await trackedRaw()
		const result = await runAstrumScena(root, ['images', 'activate', ...flags])
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('mutually exclusive')
		expect(await trackedRaw()).toBe(before)
	})

	it('needs --release or --recover', async () => {
		const result = await runAstrumScena(root, ['images', 'activate'])
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('--release <id> names the release to activate')
	})
})
