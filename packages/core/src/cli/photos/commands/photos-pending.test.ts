import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import {
	buildReleaseDescriptor,
	releaseDescriptorPath,
	serializeReleaseDescriptor,
} from '../../../lib/images/release.ts'
import { runAstrumScena } from '../../__fixtures__/index.ts'
import {
	type ImageSite,
	makeEmptyImageSite,
	rootsOptions,
	syntheticManifest,
} from '../../images/__fixtures__/index.ts'
import { endExifTool } from '../../images/exiftool.ts'
import {
	addFile,
	addPhoto,
	identityOf,
	writeMatches,
	writeRegistry,
} from '../__fixtures__/index.ts'
import { PHOTO_MATCHES_PATH } from '../contract.ts'

const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-photos-pending-'))
afterAll(async () => {
	await endExifTool()
	rmSync(scratch, { recursive: true, force: true })
})

const SHA = 'a'.repeat(64)
const EMPTY = { masterFilename: null, masterSha256: null }

const pending = (fixture: ImageSite, options = rootsOptions(fixture)) =>
	runAstrumScena(fixture.site, ['photos', 'pending', ...options])

async function waitingSite(name: string): Promise<ImageSite> {
	const fixture = makeEmptyImageSite(scratch, name)
	const ready = await addFile(fixture.masters, '2009.06/Ready.jpg', 300)
	const reef = await addFile(fixture.fallback, 'reef.jpg', 301)
	const lake = await addFile(fixture.fallback, 'lake.jpg', 302)
	for (const id of ['done', 'gone', 'fog', 'skipped', 'reef', 'lake', 'bare'])
		addPhoto(fixture, id, `legacyId: wp:${id}\n`)
	for (const id of ['shown', 'hidden']) addPhoto(fixture, id, `legacyId: wp:${id}\n`, 'published')
	const row = (id: string, fields: object) => ({ legacyId: `wp:${id}`, ...EMPTY, ...fields })
	const later = (id: string, masterSha256: string) =>
		row(id, { masterSha256, status: 'later', fallback: `${id}.jpg` })
	writeRegistry(fixture, [
		row('done', { masterFilename: 'Ready.jpg', masterSha256: ready, status: 'matched' }),
		row('gone', { masterFilename: 'gone.jpg', masterSha256: SHA, status: 'matched' }),
		row('fog', { status: 'open' }),
		row('skipped', { status: 'excluded' }),
		row('shown', { status: 'excluded' }),
		row('hidden', { status: 'excluded' }),
		later('reef', reef),
		later('lake', lake),
		row('bare', { status: 'later' }),
		row('not-imported', { status: 'open' }),
	])
	writeMatches(fixture, [
		{ key: 'wp:reef', status: 'later', hint: '2009, sea', waitsFor: '2009.06/Ready.psd' },
		{ key: 'wp:lake', status: 'later', waitsFor: '2010/Lake.psd' },
		{ key: 'wp:bare', status: 'later', hint: 'ask' },
	])
	const manifest = syntheticManifest({ shown: Buffer.from('x') })
	writeFileSync(
		releaseDescriptorPath(fixture.site),
		serializeReleaseDescriptor(buildReleaseDescriptor({ active: true, manifest })),
	)
	return fixture
}

describe('photos pending', () => {
	it('groups what waits, with the hints and the web versions that are ready', async () => {
		const result = await pending(await waitingSite('groups'))
		expect(result).toEqual({
			status: 0,
			stderr: '',
			stdout: `photos pending
  temporary, cut from a fallback copy:
    lake: waits for 2010/Lake.psd
    reef: 2009, sea; waits for 2009.06/Ready.psd; web version ready
  the master changed or is gone:
    gone: [missing-master] master file "gone.jpg" not found by its sha256
    shown: [not-resolvable] the registry row has no master (status excluded)
  without a picture:
    bare: [not-resolvable] the registry row has no master (status later); ask
    fog: [not-resolvable] the registry row has no master (status open)
    hidden: [not-resolvable] the registry row has no master (status excluded)
  run pnpm photos:identify to match their masters
`,
		})
	})

	it('finds the decision of a renamed photo under the id of its row', async () => {
		const fixture = makeEmptyImageSite(scratch, 'renamed')
		const copy = await addFile(fixture.fallback, 'reef.jpg', 300)
		addPhoto(fixture, 'new-name', identityOf(copy, 'reef.jpg'))
		writeRegistry(fixture, [
			{
				id: 'old-name',
				masterFilename: null,
				masterSha256: copy,
				status: 'later',
				fallback: 'reef.jpg',
			},
		])
		writeMatches(fixture, [
			{ key: 'photo:old-name', status: 'later', hint: '2009', waitsFor: 'Reef.psd' },
		])
		expect((await pending(fixture)).stdout).toContain(
			'    new-name: 2009; waits for Reef.psd\n',
		)
	})

	it('says so when nothing waits', async () => {
		const result = await pending(makeEmptyImageSite(scratch, 'nothing'))
		expect(result).toEqual({
			status: 0,
			stderr: '',
			stdout: 'photos pending: no photo waits\n',
		})
	})

	it('warns and exits 0 without a root or with a broken file, and lists what it can', async () => {
		const fixture = await waitingSite('warnings')
		const noRoots = await pending(fixture, [])
		expect(noRoots.status).toBe(0)
		expect(noRoots.stderr).toContain('IMAGES_MASTERS_ROOT')
		expect(noRoots.stdout).toMatch(/temporary.*\n {4}lake/)
		expect(noRoots.stdout).not.toContain('    gone:')

		const noFallback = await pending(fixture, ['--masters', fixture.masters])
		expect(noFallback.status).toBe(0)
		expect(noFallback.stderr).toContain('IMAGES_FALLBACK_ROOT')
		expect(noFallback.stdout).toMatch(/temporary.*\n {4}lake/)
		expect(noFallback.stdout).toContain('gone: [missing-master]')

		writeFileSync(path.join(fixture.site, PHOTO_MATCHES_PATH), '{')
		const broken = await pending(fixture)
		expect(broken.status).toBe(0)
		expect(broken.stderr).toContain(`${PHOTO_MATCHES_PATH}: invalid JSON`)
		expect(broken.stdout).toMatch(/\n {4}lake\n {4}reef\n/)

		writeFileSync(path.join(fixture.site, 'data/images/masters.jsonl'), '{')
		const registry = await pending(fixture)
		expect(registry.status).toBe(0)
		expect(registry.stderr).toContain('masters.jsonl')
		expect(registry.stdout).toBe('')
	})

	it('is printed by images build, which a broken file of decisions does not stop', async () => {
		const fixture = makeEmptyImageSite(scratch, 'build')
		const digest = await addFile(fixture.fallback, 'reef.jpg', 300)
		addPhoto(fixture, 'reef', 'legacyId: wp:reef\n')
		writeRegistry(fixture, [
			{
				legacyId: 'wp:reef',
				masterFilename: null,
				masterSha256: digest,
				status: 'later',
				fallback: 'reef.jpg',
			},
		])
		writeMatches(fixture, [{ key: 'wp:reef', status: 'later', hint: 'from the sea' }])
		const argv = ['images', 'build', ...rootsOptions(fixture), '--release']
		const first = await runAstrumScena(fixture.site, [...argv, 'first'])
		expect(first.status, first.stderr).toBe(0)
		expect(first.stdout).toContain('    reef: from the sea\n')
		writeMatches(fixture, [{ key: 'wp:reef', status: 'unknown' }])
		const second = await runAstrumScena(fixture.site, [...argv, 'second'])
		expect(second.status, second.stderr).toBe(0)
		expect(second.stderr).toContain(PHOTO_MATCHES_PATH)
		expect(second.stdout).toContain('    reef\n')
	}, 60_000)
})
