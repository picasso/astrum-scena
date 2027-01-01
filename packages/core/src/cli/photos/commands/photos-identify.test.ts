import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it, vi } from 'vitest'

import { JSONL_HEADER } from '../../../lib/images/jsonl.ts'
import { serializeManifest } from '../../../lib/images/manifest.ts'
import { MASTERS_REGISTRY_PATH } from '../../../lib/images/masters-registry.ts'
import {
	buildReleaseDescriptor,
	releaseDescriptorPath,
	releaseDirPath,
	releaseManifestPath,
	serializeReleaseDescriptor,
} from '../../../lib/images/release.ts'
import { runAstrumScena } from '../../__fixtures__/index.ts'
import type { ProcessStarter } from '../../context.ts'
import {
	type ImageSite,
	makeEmptyImageSite,
	rootsOptions,
	sha256,
	syntheticManifest,
} from '../../images/__fixtures__/index.ts'
import { imagesCacheDir } from '../../images/cache-path.ts'
import { endExifTool } from '../../images/exiftool.ts'
import { acquireLock, releaseLock } from '../../images/locking.ts'
import {
	addFile,
	addPhoto,
	identityOf,
	matchesText,
	photoPath,
	PROJECT,
	readPhoto,
	readRegistry,
	registryRows,
	writeMatches,
	writeRegistry,
} from '../__fixtures__/index.ts'
import { PHOTO_MATCHES_PATH, type PhotoRequest } from '../contract.ts'

const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-photos-identify-'))
afterAll(async () => {
	await endExifTool()
	rmSync(scratch, { recursive: true, force: true })
})

const SHA = 'a'.repeat(64)
const matchesPath = ({ site }: ImageSite): string => path.join(site, PHOTO_MATCHES_PATH)
const EMPTY = { masterFilename: null, masterSha256: null }

function makeSite(name: string): ImageSite {
	const fixture = makeEmptyImageSite(scratch, name)
	const manifest = path.join(fixture.site, 'package.json')
	const value = JSON.parse(readFileSync(manifest, 'utf8')) as object
	writeFileSync(manifest, JSON.stringify({ ...value, name: PROJECT }))
	return fixture
}

type Run = { request: PhotoRequest; requestFile: string; cwd: string; command: string[] }
type Tool = { code?: number; write?: string; during?: () => void }

// stands for the matching tool: writes the decisions, if any, and exits
const fakeTool =
	({ code = 0, write, during }: Tool, runs: Run[]): ProcessStarter =>
	(command, args, { cwd }) => {
		const requestFile = args[args.indexOf('--request') + 1]!
		const result = args[args.indexOf('--result') + 1]!
		const request = JSON.parse(readFileSync(requestFile, 'utf8')) as PhotoRequest
		runs.push({ request, requestFile, cwd, command: [command, ...args] })
		if (write !== undefined) writeFileSync(result, write)
		during?.()
		return { exited: Promise.resolve(code), stop: () => {} }
	}

async function identify(fixture: ImageSite, tool: Tool, options = rootsOptions(fixture)) {
	const runs: Run[] = []
	const result = await runAstrumScena(fixture.site, ['photos', 'identify', ...options], {
		env: { IMAGES_IDENTIFY_ROOT: scratch },
		start: fakeTool(tool, runs),
	})
	return { ...result, runs }
}

const decide = (fixture: ImageSite, photos: readonly object[]) =>
	identify(fixture, { write: matchesText(photos) })

// every tracked file the command may change
const snapshot = (fixture: ImageSite): Record<string, string> => {
	const photos = path.join(fixture.site, 'src/content/photos')
	const registry = path.join(fixture.site, MASTERS_REGISTRY_PATH)
	return {
		...Object.fromEntries(
			readdirSync(photos).map((file) => [
				file,
				readFileSync(path.join(photos, file), 'utf8'),
			]),
		),
		registry: existsSync(registry) ? readFileSync(registry, 'utf8') : '(none)',
	}
}

describe('the request of photos identify', () => {
	it('lists every photo once, by its key and with the best picture at hand', async () => {
		const fixture = makeSite('request')
		await addFile(fixture.fallback, '2017/10/Red-Hill-2.jpg', 300)
		await addFile(fixture.fallback, 'soon.jpg', 301)
		const shore = await addFile(fixture.masters, '2009/Shore.jpg', 302)
		addPhoto(fixture, 'red-hill', 'legacyId: "photo:270"\n')
		addPhoto(fixture, 'red-hill-again', 'legacyId: "photo:270"\n')
		// renamed since its row was written
		addPhoto(fixture, 'shore', identityOf(shore, 'Shore.jpg'))
		addPhoto(fixture, 'cut')
		addPhoto(fixture, 'bare')
		writeRegistry(fixture, [
			{
				legacyId: 'photo:270',
				...EMPTY,
				status: 'open',
				fallback: '2017/10/Red-Hill-2.jpg',
			},
			{ legacyId: 'photo:271', ...EMPTY, status: 'open', fallback: 'soon.jpg' },
			{ legacyId: 'photo:272', ...EMPTY, status: 'excluded' },
			{ legacyId: 'photo:273', ...EMPTY, status: 'open' },
			{ id: 'old-shore', masterFilename: 'Shore.jpg', masterSha256: shore },
			{ id: 'deleted', masterFilename: 'x.jpg', masterSha256: SHA },
		])
		const cut = Buffer.from('a local cut')
		const manifest = syntheticManifest({ cut })
		writeFileSync(
			releaseDescriptorPath(fixture.site),
			serializeReleaseDescriptor(buildReleaseDescriptor({ active: true, manifest })),
		)
		const cutFile = path.join(
			releaseDirPath(fixture.site, 'first'),
			manifest.photos.cut!.derivatives[0]!.objectKey,
		)
		mkdirSync(path.dirname(cutFile), { recursive: true })
		writeFileSync(cutFile, cut)
		writeFileSync(
			releaseManifestPath(releaseDirPath(fixture.site, 'first')),
			serializeManifest(manifest),
		)

		const result = await decide(fixture, [])
		expect(result.status, result.stderr).toBe(0)
		const [run] = result.runs
		expect(run!.request).toEqual({
			version: 1,
			project: PROJECT,
			fallbackRoot: fixture.fallback,
			photos: [
				{ key: 'photo:cut', id: 'cut', title: 'The cut', image: cutFile },
				{
					key: 'photo:270',
					id: 'red-hill',
					title: 'The red-hill',
					fileName: 'Red-Hill-2.jpg',
					image: path.join(fixture.fallback, '2017/10/Red-Hill-2.jpg'),
					fallback: '2017/10/Red-Hill-2.jpg',
				},
				{
					key: 'photo:old-shore',
					id: 'shore',
					title: 'The shore',
					fileName: 'Shore.jpg',
					image: path.join(fixture.masters, '2009/Shore.jpg'),
				},
				{
					key: 'photo:271',
					id: 'photo:271',
					fileName: 'soon.jpg',
					image: path.join(fixture.fallback, 'soon.jpg'),
					fallback: 'soon.jpg',
				},
			],
		})
		expect(run!.command).toEqual([
			'pnpm',
			'identify',
			'--request',
			run!.requestFile,
			'--result',
			matchesPath(fixture),
		])
		expect(run!.cwd).toBe(scratch)
		expect(path.relative(fixture.site, run!.requestFile).startsWith('..')).toBe(true)
		expect(existsSync(path.dirname(run!.requestFile))).toBe(false)
		expect(result.stdout).toMatch(/left out:\n {4}bare\n {4}photo:273\n/)
		expect(result.stdout).not.toContain('photo:272')
	})

	it('compares with the widest cut, unmarked before marked and another format before AVIF', async () => {
		const fixture = makeSite('best-cut')
		addPhoto(fixture, 'cut')
		const manifest = syntheticManifest({ cut: Buffer.from('x') })
		const base = manifest.photos.cut!.derivatives[0]!
		const bytesOf = (name: string) => Buffer.from(name)
		const derivatives = [
			{ width: 400, format: 'avif' as const, watermarkProfile: 'none' },
			{ width: 400, format: 'webp' as const, watermarkProfile: 'none' },
			{ width: 600, format: 'avif' as const, watermarkProfile: 'none' },
			{ width: 600, format: 'webp' as const, watermarkProfile: 'none' },
			{ width: 800, format: 'avif' as const, watermarkProfile: 'watermark' },
			{ width: 800, format: 'webp' as const, watermarkProfile: 'watermark' },
		].map((spec) => {
			const bytes = bytesOf(`${spec.width}.${spec.format}`)
			const digest = sha256(bytes)
			return {
				...base,
				...spec,
				height: Math.round((spec.width * 1067) / 1600),
				sha256: digest,
				byteSize: bytes.length,
				objectKey: `cut/${spec.width}w-${digest}.${spec.format}`,
			}
		})
		manifest.photos.cut!.derivatives = derivatives
		writeFileSync(
			releaseDescriptorPath(fixture.site),
			serializeReleaseDescriptor(buildReleaseDescriptor({ active: true, manifest })),
		)
		const fileOf = (index: number) =>
			path.join(releaseDirPath(fixture.site, 'first'), derivatives[index]!.objectKey)
		mkdirSync(path.dirname(fileOf(0)), { recursive: true })
		for (const [index, { width, format }] of derivatives.entries())
			writeFileSync(fileOf(index), bytesOf(`${width}.${format}`))
		const imageNow = async () => (await decide(fixture, [])).runs[0]!.request.photos[0]!.image

		expect(await imageNow()).toBe(fileOf(3))
		// of the same length, so only the sha256 tells
		writeFileSync(fileOf(3), '601.webp')
		expect(await imageNow()).toBe(fileOf(1))
	})

	it('compares with the copy, then the local cut, then the master', async () => {
		const fixture = makeSite('picture-order')
		const digest = await addFile(fixture.masters, 'a.jpg', 300)
		await addFile(fixture.fallback, 'copy.jpg', 301)
		addPhoto(fixture, 'a', 'legacyId: wp:1\n')
		writeRegistry(fixture, [
			{
				legacyId: 'wp:1',
				masterFilename: 'a.jpg',
				masterSha256: digest,
				status: 'matched',
				fallback: 'copy.jpg',
			},
		])
		const cut = Buffer.from('a local cut')
		const manifest = syntheticManifest({ a: cut })
		writeFileSync(
			releaseDescriptorPath(fixture.site),
			serializeReleaseDescriptor(buildReleaseDescriptor({ active: true, manifest })),
		)
		const copyFile = path.join(fixture.fallback, 'copy.jpg')
		const cutFile = path.join(
			releaseDirPath(fixture.site, 'first'),
			manifest.photos.a!.derivatives[0]!.objectKey,
		)
		mkdirSync(path.dirname(cutFile), { recursive: true })
		writeFileSync(cutFile, cut)
		for (const image of [copyFile, cutFile, path.join(fixture.masters, 'a.jpg')]) {
			const { runs } = await decide(fixture, [])
			expect(runs[0]!.request.photos[0]!.image).toBe(image)
			rmSync(image)
		}
	})

	it("takes the master of the photo's own sha256 before that of its row", async () => {
		const fixture = makeSite('own-sha256')
		const old = await addFile(fixture.masters, 'old.jpg', 300)
		const own = await addFile(fixture.masters, 'own.jpg', 301)
		addPhoto(fixture, 'a', identityOf(own, 'own.jpg'))
		writeRegistry(fixture, [{ id: 'a', masterFilename: 'old.jpg', masterSha256: old }])
		const { runs } = await decide(fixture, [])
		expect(runs[0]!.request.photos[0]!.image).toBe(path.join(fixture.masters, 'own.jpg'))
	})

	it('takes the project from the decisions when the site has them', async () => {
		const fixture = makeSite('project')
		await addFile(fixture.masters, 'a.jpg', 300)
		const digest = await addFile(fixture.masters, 'a.jpg', 300)
		addPhoto(fixture, 'a', identityOf(digest, 'a.jpg'))
		mkdirSync(path.dirname(matchesPath(fixture)), { recursive: true })
		writeFileSync(matchesPath(fixture), matchesText([], 'older-name'))
		const result = await identify(fixture, {})
		expect(result.status, result.stderr).toBe(0)
		expect(result.runs[0]!.request.project).toBe('older-name')
	})
})

describe('photos identify stops before the tool', () => {
	const refused = async (fixture: ImageSite, message: string | RegExp, options?: string[]) => {
		const before = snapshot(fixture)
		const result = await identify(fixture, { write: matchesText([]) }, options)
		expect(result.status).toBe(1)
		expect(result.stderr).toMatch(message)
		expect(result.runs).toEqual([])
		expect(snapshot(fixture)).toEqual(before)
	}

	it('without the directory of the tool, showing the line of .env', async () => {
		const fixture = makeSite('no-tool')
		addPhoto(fixture, 'a')
		for (const env of [{}, { IMAGES_IDENTIFY_ROOT: 'nowhere' }]) {
			const result = await runAstrumScena(
				fixture.site,
				['photos', 'identify', ...rootsOptions(fixture)],
				{ env },
			)
			expect(result.status).toBe(1)
			expect(result.stderr).toContain('.env')
			expect(result.stderr).toContain('\n  IMAGES_IDENTIFY_ROOT=<')
		}
	})

	it('when two photos have one key', async () => {
		const fixture = makeSite('one-key')
		addPhoto(fixture, 'a', identityOf(SHA, 'a.jpg'))
		addPhoto(fixture, 'b', identityOf(SHA, 'a.jpg'))
		writeRegistry(fixture, [{ id: 'a', masterFilename: 'a.jpg', masterSha256: SHA }])
		await refused(fixture, /"a" and "b" share the key "photo:a"/)
	})

	it('when a legacyId is the key of another photo, in either order', async () => {
		for (const [plain, legacy] of [
			['a', 'z'],
			['z', 'a'],
		] as const) {
			const fixture = makeSite(`equal-key-${plain}`)
			const digest = await addFile(fixture.masters, 'x.jpg', 300)
			addPhoto(fixture, plain, identityOf(digest, 'x.jpg'))
			addPhoto(fixture, legacy, `legacyId: photo:${plain}\n`)
			await refused(fixture, new RegExp(`"a" and "z" share the key "photo:${plain}"`))
		}
	})

	it('when the registry has two rows for one photo', async () => {
		const fixture = makeSite('two-rows')
		addPhoto(fixture, 'a', 'legacyId: wp:1\n')
		const row = { legacyId: 'wp:1', ...EMPTY, status: 'open' }
		writeRegistry(fixture, [row, row])
		await refused(fixture, /2 rows for legacyId "wp:1" \(lines 2, 3\)/)
	})

	it('when a copy is needed and the fallback root is not given', async () => {
		const fixture = makeSite('no-fallback-root')
		addPhoto(fixture, 'a', 'legacyId: wp:1\n')
		const row = { legacyId: 'wp:1', ...EMPTY, status: 'later', fallback: 'a.jpg' }
		writeRegistry(fixture, [row])
		const masters = ['--masters', fixture.masters]
		await refused(fixture, /IMAGES_FALLBACK_ROOT/, masters)

		const digest = await addFile(fixture.masters, 'a.jpg', 300)
		writeRegistry(fixture, [
			{ ...row, masterFilename: 'a.jpg', masterSha256: digest, status: 'matched' },
		])
		const matched = await identify(fixture, { write: matchesText([]) }, masters)
		expect(matched.status, matched.stderr).toBe(0)
		expect(matched.runs[0]!.request.photos[0]).not.toHaveProperty('fallback')
	})

	it('when the decisions of an earlier run are broken', async () => {
		const fixture = makeSite('broken-before')
		addPhoto(fixture, 'a')
		writeMatches(fixture, [{ key: 'photo:a', status: 'matched' }])
		await refused(fixture, /photo-matches\.json: photos\.0\.file/)
	})
})

describe('photos identify changes nothing', () => {
	async function decidedSite(name: string) {
		const fixture = makeSite(name)
		const digest = await addFile(fixture.masters, 'a.jpg', 300)
		addPhoto(fixture, 'a', identityOf(digest, 'a.jpg'))
		addPhoto(fixture, 'b')
		return fixture
	}
	const good = { key: 'photo:a', status: 'matched', file: 'x/new.jpg', sha256: SHA }

	it.each<[string, Tool, RegExp]>([
		['the tool fails', { code: 3, write: matchesText([good]) }, /exited with code 3/],
		['there are no decisions', {}, /missing; the matching tool wrote no decisions/],
		['they are not JSON', { write: '{' }, /invalid JSON/],
		['they are of another version', { write: '{"version":2}' }, /version/],
		[
			'one has no sha256',
			{ write: matchesText([good, { ...good, key: 'photo:b', sha256: undefined }]) },
			/photos\.1\.sha256/,
		],
		[
			'a path is absolute',
			{ write: matchesText([{ ...good, file: '/x/new.jpg' }]) },
			/photos\.0\.file/,
		],
		['a key repeats', { write: matchesText([good, good]) }, /repeats "photo:a"/],
		['they are of another site', { write: matchesText([good], 'other') }, /project "other"/],
	])('when %s', async (name, tool, message) => {
		const fixture = await decidedSite(`unchanged-${name.replaceAll(' ', '-')}`)
		const before = snapshot(fixture)
		const result = await identify(fixture, tool)
		expect(result.runs).toHaveLength(1)
		expect(result.status).toBe(1)
		expect(result.stderr).toMatch(message)
		expect(snapshot(fixture)).toEqual(before)
		expect(existsSync(result.runs[0]!.requestFile)).toBe(false)
	})

	it('when one file is the master of two photos, naming both; one of them alone is carried', async () => {
		const fixture = await decidedSite('one-file')
		addPhoto(fixture, 'c', 'legacyId: wp:3\n')
		const before = snapshot(fixture)
		for (const key of ['photo:b', 'wp:3']) {
			const result = await decide(fixture, [good, { ...good, key }])
			expect(result.status).toBe(1)
			expect(result.stderr).toMatch(
				key === 'wp:3' ? /photo "a", photo "c"/ : /photo "a", photo "b"/,
			)
			expect(snapshot(fixture)).toEqual(before)
		}
		const alone = await decide(fixture, [good])
		expect(alone.status, alone.stderr).toBe(0)
		expect(registryRows(fixture)).toMatchObject([{ id: 'a', masterSha256: SHA }])
	})

	it('when a photo without a row holds the sha256 another photo is matched to', async () => {
		const fixture = await decidedSite('no-row')
		addPhoto(fixture, 'c', identityOf(SHA, 'c.jpg'))
		const before = snapshot(fixture)
		const result = await decide(fixture, [{ ...good, key: 'photo:b' }])
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(`photo "b", sha256 ${SHA}: photo "b", photo "c"`)
		expect(snapshot(fixture)).toEqual(before)
	})

	it('when the row of a renamed photo would take the key of another photo', async () => {
		const fixture = await decidedSite('taken-key')
		const digest = await addFile(fixture.masters, 'a.jpg', 300)
		addPhoto(fixture, 'c', 'legacyId: photo:a\n')
		writeRegistry(fixture, [{ id: 'old', masterFilename: 'a.jpg', masterSha256: digest }])
		const before = snapshot(fixture)
		const result = await decide(fixture, [{ key: 'photo:old', status: 'skip' }])
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('"a" and "c" would share the key "photo:a"')
		expect(snapshot(fixture)).toEqual(before)
	})

	it('when a command holds the images lock; the decisions are carried once it is released', async () => {
		const fixture = await decidedSite('locked')
		const before = snapshot(fixture)
		const lock = await acquireLock(imagesCacheDir(fixture.site))
		const held = await decide(fixture, [good])
		expect(held.runs).toHaveLength(1)
		expect(held.status).toBe(1)
		expect(held.stderr).toContain('images lock held')
		expect(snapshot(fixture)).toEqual(before)
		await releaseLock(lock)
		const released = await identify(fixture, {})
		expect(released.status, released.stderr).toBe(0)
		expect(registryRows(fixture)).toMatchObject([{ id: 'a', masterSha256: SHA }])
	})

	it('when the fallback copy of a `later` photo cannot be looked at', async () => {
		const fixture = await decidedSite('later-unreadable')
		addPhoto(fixture, 'c', 'legacyId: wp:1\n')
		const row = (status: string) => ({
			legacyId: 'wp:1',
			masterFilename: 'c.jpg',
			masterSha256: SHA,
			status,
			fallback: 'c.jpg',
		})
		const later = { write: matchesText([{ key: 'wp:1', status: 'later' }]) }
		writeRegistry(fixture, [row('auto')])
		symlinkSync('c.jpg', path.join(fixture.fallback, 'c.jpg'))
		const before = snapshot(fixture)
		const unreadable = await identify(fixture, later)
		expect(unreadable.runs).toHaveLength(1)
		expect(unreadable.status).toBe(1)
		expect(unreadable.stderr).toContain('file "c.jpg" cannot be read')
		expect(snapshot(fixture)).toEqual(before)

		// the disk of the copies goes away while the page of the tool is open
		rmSync(path.join(fixture.fallback, 'c.jpg'))
		await addFile(fixture.fallback, 'c.jpg', 300)
		const unmounted = await identify(fixture, {
			...later,
			during: () => rmSync(fixture.fallback, { recursive: true }),
		})
		expect(unmounted.runs).toHaveLength(1)
		expect(unmounted.status).toBe(1)
		expect(unmounted.stderr).toContain('IMAGES_FALLBACK_ROOT does not exist')
		expect(snapshot(fixture)).toEqual(before)
	})

	it('when a row of a deleted photo holds the same file or the same id', async () => {
		const fixture = await decidedSite('deleted-photo')
		const digest = await addFile(fixture.masters, 'a.jpg', 300)
		const row = (id: string, masterSha256: string) => ({
			id,
			masterFilename: 'x.jpg',
			masterSha256,
		})
		writeRegistry(fixture, [row('deleted', SHA)])
		const file = await decide(fixture, [good])
		expect(file.status).toBe(1)
		expect(file.stderr).toContain('registry row "deleted" of no photo, photo "a"')

		// photo "a" was "old" once, and another photo "a" left its row behind
		writeRegistry(fixture, [row('old', digest), row('a', SHA)])
		const before = snapshot(fixture)
		const id = await decide(fixture, [{ key: 'photo:old', status: 'skip' }])
		expect(id.status).toBe(1)
		expect(id.stderr).toContain('another row with the id "a"')
		expect(snapshot(fixture)).toEqual(before)
	})
})

describe('the transfer of photos identify', () => {
	it('carries the five statuses of migrated photos, and images build cuts all with a master', async () => {
		const fixture = makeSite('five')
		const master = await addFile(fixture.masters, '2009/Hills/Red Hill.jpg', 300)
		const copies = {
			fallback: await addFile(fixture.fallback, 'web/two.jpg', 301),
			later: await addFile(fixture.fallback, 'web/three.jpg', 302),
		}
		for (const id of ['one', 'two', 'three', 'four', 'five', 'six'])
			addPhoto(fixture, id, `legacyId: wp:${id}\n`)
		const row = (id: string, fields: object) => ({
			legacyId: `wp:${id}`,
			note: { kept: [1] },
			masterFilename: `${id}.jpg`,
			masterSha256: SHA,
			status: 'auto',
			...fields,
		})
		writeRegistry(fixture, [
			row('one', { fallback: 'web/one.jpg' }),
			row('two', { ...EMPTY, status: 'open' }),
			row('three', { fallback: 'web/three.jpg' }),
			row('four', {}),
			row('five', {}),
		])
		const text = matchesText([
			{
				key: 'wp:one',
				status: 'matched',
				file: '2009/Hills/Red Hill.jpg',
				sha256: master,
				rejected: ['x'],
			},
			{ key: 'wp:two', status: 'fallback', file: 'web/two.jpg', sha256: copies.fallback },
			{ key: 'wp:three', status: 'later', hint: '2004' },
			{ key: 'wp:four', status: 'skip' },
			{ key: 'wp:five', status: 'open' },
			{ key: 'wp:six', status: 'open' },
			{ key: 'wp:gone', status: 'matched', file: 'g.jpg', sha256: 'b'.repeat(64) },
		])
		const photos = snapshot(fixture)
		const result = await identify(fixture, { write: text })
		expect(result.status, result.stderr).toBe(0)
		const noted = { note: { kept: [1] } }
		expect(registryRows(fixture)).toEqual([
			{
				legacyId: 'wp:one',
				...noted,
				masterFilename: 'Red Hill.jpg',
				masterSha256: master,
				status: 'matched',
				fallback: 'web/one.jpg',
			},
			{
				legacyId: 'wp:two',
				...noted,
				masterFilename: 'two.jpg',
				masterSha256: copies.fallback,
				status: 'fallback',
				fallback: 'web/two.jpg',
			},
			{
				legacyId: 'wp:three',
				...noted,
				masterFilename: null,
				masterSha256: copies.later,
				status: 'later',
				fallback: 'web/three.jpg',
			},
			{ legacyId: 'wp:four', ...noted, ...EMPTY, status: 'excluded' },
			{ legacyId: 'wp:five', ...noted, ...EMPTY, status: 'open' },
			{ legacyId: 'wp:six', ...EMPTY, status: 'open' },
		])
		// a migrated photo keeps its file, and the decisions are the tool's alone
		expect({ ...snapshot(fixture), registry: '' }).toEqual({ ...photos, registry: '' })
		expect(readFileSync(matchesPath(fixture), 'utf8')).toBe(text)
		expect(result.stdout).toContain(
			'decisions:     1 matched, 1 fallback, 1 later, 1 skip, 2 open',
		)
		expect(result.stdout).toMatch(/temporary, cut from a fallback copy:\n {4}three: 2004\n/)

		const again = await identify(fixture, {})
		expect(again.stdout).toContain('files changed: 0')

		const build = await runAstrumScena(fixture.site, [
			'images',
			'build',
			...rootsOptions(fixture),
			'--release',
			'first',
		])
		expect(build.status, build.stderr).toBe(0)
		const release = JSON.parse(
			readFileSync(releaseManifestPath(releaseDirPath(fixture.site, 'first')), 'utf8'),
		) as { photos: Record<string, { masterSha256: string }> }
		expect(
			Object.fromEntries(
				Object.entries(release.photos).map(([id, photo]) => [id, photo.masterSha256]),
			),
		).toEqual({ one: master, three: copies.later, two: copies.fallback })
	}, 120_000)

	it('leaves the bytes of the rows it does not change', async () => {
		const fixture = makeSite('row-bytes')
		const row = `{ "legacyId":"wp:1",  "masterSha256":null,"masterFilename":null, "status":"auto" }`
		writeFileSync(
			path.join(fixture.site, MASTERS_REGISTRY_PATH),
			`${JSONL_HEADER}${row}\n\n${row.replace('wp:1', 'wp:2')}`,
		)
		addPhoto(fixture, 'a', 'legacyId: wp:1\n')
		addPhoto(fixture, 'b', 'legacyId: wp:2\n')
		addPhoto(fixture, 'c')
		const digest = await addFile(fixture.masters, 'c.jpg', 300)
		// gives the request a picture
		appendIdentity(fixture, 'c', digest)
		const result = await decide(fixture, [{ key: 'wp:2', status: 'skip' }])
		expect(result.status, result.stderr).toBe(0)
		expect(readRegistry(fixture)).toBe(
			`${JSONL_HEADER}${row}\n\n{"legacyId":"wp:2","masterSha256":null,"masterFilename":null,"status":"excluded"}`,
		)
	})

	it('creates a missing registry, and adds no empty row for a photo without a legacyId', async () => {
		const fixture = makeSite('new-registry')
		rmSync(path.join(fixture.site, MASTERS_REGISTRY_PATH))
		const digest = await addFile(fixture.masters, 'a.jpg', 300)
		for (const id of ['a', 'b', 'c', 'd']) addPhoto(fixture, id)
		appendIdentity(fixture, 'a', digest)
		const empty = ['skip', 'open', 'later'].map((status, index) => ({
			key: `photo:${'bcd'[index]}`,
			status,
		}))
		const first = await decide(fixture, empty)
		expect(first.status, first.stderr).toBe(0)
		expect(existsSync(path.join(fixture.site, MASTERS_REGISTRY_PATH))).toBe(false)

		const before = readPhoto(fixture, 'b')
		const second = await decide(fixture, [
			{ key: 'photo:b', status: 'matched', file: '2009/b: 1.jpg', sha256: SHA },
		])
		expect(second.status, second.stderr).toBe(0)
		expect(readRegistry(fixture)).toBe(
			`${JSONL_HEADER}{"id":"b","masterFilename":"b: 1.jpg","masterSha256":"${SHA}","status":"matched"}\n`,
		)
		expect(readPhoto(fixture, 'b')).toBe(`${before}sha256: ${SHA}\nmaster: "b: 1.jpg"\n`)
	})

	it('finds the row of a renamed photo, and keeps the link when its master is taken out', async () => {
		const fixture = makeSite('renamed')
		const digest = await addFile(fixture.masters, 'a.jpg', 300)
		const copy = await addFile(fixture.fallback, 'web/a.jpg', 301)
		const bare = () => readPhoto(fixture, 'new-name').replace(/sha256[^]*/, '')
		addPhoto(fixture, 'new-name', identityOf(digest, 'a.jpg'), 'published')
		writeRegistry(fixture, [
			{
				id: 'old-name',
				masterFilename: 'a.jpg',
				masterSha256: digest,
				fallback: 'web/a.jpg',
			},
		])
		const key = 'photo:old-name'
		const text = bare()
		await decide(fixture, [{ key, status: 'matched', file: 'b.jpg', sha256: SHA }])
		expect(registryRows(fixture)).toMatchObject([{ id: 'old-name', masterSha256: SHA }])
		expect(readPhoto(fixture, 'new-name')).toBe(text + identityOf(SHA, 'b.jpg'))

		await decide(fixture, [{ key, status: 'later' }])
		expect(registryRows(fixture)).toEqual([
			{
				id: 'old-name',
				masterFilename: null,
				masterSha256: copy,
				fallback: 'web/a.jpg',
				status: 'later',
			},
		])
		expect(readPhoto(fixture, 'new-name')).toBe(text + identityOf(copy, 'a.jpg'))

		const skipped = await decide(fixture, [{ key, status: 'skip' }])
		expect(registryRows(fixture)).toEqual([
			{ id: 'new-name', ...EMPTY, fallback: 'web/a.jpg', status: 'excluded' },
		])
		expect(readPhoto(fixture, 'new-name')).toBe(text)
		expect(skipped.stdout).toContain('new-name: src/content/photos/new-name.yaml')

		const back = { key: 'photo:new-name', status: 'matched', file: 'b.jpg', sha256: SHA }
		const found = await decide(fixture, [back])
		expect(found.runs[0]!.request.photos[0]!.key).toBe('photo:new-name')
		expect(registryRows(fixture)).toMatchObject([{ id: 'new-name', masterSha256: SHA }])
	})

	it('records no copy for `later` when the copy is gone', async () => {
		const fixture = makeSite('later-gone')
		const digest = await addFile(fixture.masters, 'a.jpg', 300)
		addPhoto(fixture, 'a', 'legacyId: wp:1\n')
		writeRegistry(fixture, [
			{
				legacyId: 'wp:1',
				masterFilename: 'a.jpg',
				masterSha256: digest,
				status: 'auto',
				fallback: 'gone.jpg',
			},
		])
		const result = await decide(fixture, [{ key: 'wp:1', status: 'later' }])
		expect(result.status, result.stderr).toBe(0)
		expect(registryRows(fixture)).toEqual([
			{ legacyId: 'wp:1', ...EMPTY, status: 'later', fallback: 'gone.jpg' },
		])
	})

	it('carries a decision on a master whose photo is not imported yet', async () => {
		const fixture = makeSite('not-imported')
		await addFile(fixture.fallback, 'soon.jpg', 300)
		const row = { legacyId: 'wp:1', ...EMPTY, status: 'open', fallback: 'soon.jpg' }
		writeRegistry(fixture, [row])
		const result = await decide(fixture, [
			{ key: 'wp:1', status: 'matched', file: 'x/soon.jpg', sha256: SHA },
		])
		expect(result.status, result.stderr).toBe(0)
		expect(registryRows(fixture)).toEqual([
			{ ...row, masterFilename: 'soon.jpg', masterSha256: SHA, status: 'matched' },
		])
		expect(Object.keys(snapshot(fixture))).toEqual(['registry'])
	})

	it('reads the photos and the registry again after the tool', async () => {
		const fixture = makeSite('changed-meanwhile')
		const digest = await addFile(fixture.masters, 'a.jpg', 300)
		addPhoto(fixture, 'a', 'legacyId: wp:1\n')
		const first = {
			legacyId: 'wp:1',
			masterFilename: 'a.jpg',
			masterSha256: digest,
			status: 'auto',
		}
		const second = { ...first, legacyId: 'wp:2' }
		writeRegistry(fixture, [first])
		addPhoto(fixture, 'c')
		const edited = `${readPhoto(fixture, 'c')}favorite: true\n`
		const result = await identify(fixture, {
			write: matchesText([
				{ key: 'wp:1', status: 'skip' },
				{ key: 'photo:c', status: 'matched', file: 'c.jpg', sha256: SHA },
			]),
			during: () => {
				writeRegistry(fixture, [second, first])
				writeFileSync(photoPath(fixture, 'c'), edited)
				renameSync(photoPath(fixture, 'a'), photoPath(fixture, 'b'))
			},
		})
		expect(result.status, result.stderr).toBe(0)
		expect(registryRows(fixture)).toEqual([
			second,
			{ legacyId: 'wp:1', ...EMPTY, status: 'excluded' },
			{ id: 'c', masterFilename: 'c.jpg', masterSha256: SHA, status: 'matched' },
		])
		expect(readPhoto(fixture, 'c')).toBe(edited + identityOf(SHA, 'c.jpg'))
	})
})

describe('the tool process', () => {
	it('runs as a pnpm script in its directory, with the two full paths', async () => {
		const fixture = makeSite('real-tool')
		const digest = await addFile(fixture.masters, 'a.jpg', 300)
		addPhoto(fixture, 'a', identityOf(digest, 'a.jpg'))
		const tool = path.join(fixture.site, '..', 'tool')
		mkdirSync(tool)
		writeFileSync(
			path.join(tool, 'package.json'),
			JSON.stringify({ name: 'tool', scripts: { identify: 'node tool.mjs' } }),
		)
		writeFileSync(
			path.join(tool, 'tool.mjs'),
			`import { readFileSync, writeFileSync } from 'node:fs'
const [, , request, from, result, to] = process.argv
if (request !== '--request' || result !== '--result') process.exit(2)
const { version, project, photos } = JSON.parse(readFileSync(from, 'utf8'))
writeFileSync(to, JSON.stringify({ version, project, photos: [{ key: photos[0].key, status: 'matched', file: 'z.jpg', sha256: '${SHA}' }] }))
`,
		)
		// a relative variable of .env counts from the site root, not from the current directory
		writeFileSync(path.join(fixture.site, '.env'), 'IMAGES_IDENTIFY_ROOT=../tool\n')
		const site = path.relative(scratch, fixture.site)
		const result = await runAstrumScena(
			scratch,
			['photos', 'identify', '--root', site, ...rootsOptions(fixture)],
			{ env: { ...process.env, IMAGES_IDENTIFY_ROOT: undefined } },
		)
		expect(result.status, result.stderr).toBe(0)
		expect(registryRows(fixture)).toMatchObject([{ id: 'a', masterFilename: 'z.jpg' }])
	}, 60_000)

	it('leaves Ctrl+C to the tool and passes SIGTERM on', async () => {
		const fixture = makeSite('signals')
		const digest = await addFile(fixture.masters, 'a.jpg', 300)
		addPhoto(fixture, 'a', identityOf(digest, 'a.jpg'))
		const signals = ['SIGINT', 'SIGTERM'] as const
		const listeners = signals.map((signal) => process.listenerCount(signal))
		const run = (signal: (typeof signals)[number], stop: () => void, code: number) =>
			runAstrumScena(fixture.site, ['photos', 'identify', ...rootsOptions(fixture)], {
				env: { IMAGES_IDENTIFY_ROOT: scratch },
				start: (_, args) => {
					writeFileSync(args.at(-1)!, matchesText([]))
					const exited = new Promise<number>((resolve) =>
						setImmediate(() => {
							process.emit(signal, signal)
							setImmediate(() => resolve(code))
						}),
					)
					return { exited, stop }
				},
			})
		const stop = vi.fn()
		const interrupted = await run('SIGINT', stop, 0)
		expect(interrupted.status, interrupted.stderr).toBe(0)
		expect(stop).not.toHaveBeenCalled()
		expect((await run('SIGTERM', stop, 1)).status).toBe(1)
		expect(stop).toHaveBeenCalledTimes(1)
		expect(signals.map((signal) => process.listenerCount(signal))).toEqual(listeners)
	})
})

function appendIdentity(fixture: ImageSite, id: string, digest: string): void {
	writeFileSync(photoPath(fixture, id), readPhoto(fixture, id) + identityOf(digest, `${id}.jpg`))
}
