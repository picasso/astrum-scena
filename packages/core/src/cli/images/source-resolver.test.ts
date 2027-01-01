import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { siteRoot } from '../../config/site-root.ts'
import { type ImageConfig, loadImageConfig } from '../../lib/images/build/config.ts'
import type { RegistryRow } from '../../lib/images/masters-registry.ts'
import { masterBytes, sha256 } from './__fixtures__/index.ts'
import {
	describeError,
	fileUnder,
	isNoMasterError,
	type MasterRequest,
	masterRequestFromSource,
	type MasterStore,
	openMasterStore,
	resolveMaster,
} from './source-resolver.ts'

// synthetic masters and fallback copies in a temporary directory; the config is the demo's

// file modes do not stop root
const isSuperuser = process.getuid?.() === 0

let base: string
let mastersRoot: string
let fallbackRoot: string
let config: ImageConfig
let masters: MasterStore
const rows: RegistryRow[] = []
const digests = new Map<string, string>()

async function write(root: string, file: string, bytes: Buffer): Promise<string> {
	const target = path.join(root, file)
	await mkdir(path.dirname(target), { recursive: true })
	await writeFile(target, bytes)
	return sha256(bytes)
}

beforeAll(async () => {
	base = await mkdtemp(path.join(tmpdir(), 'astrum-scena-resolver-'))
	mastersRoot = path.join(base, 'masters')
	fallbackRoot = path.join(base, 'fallback')
	config = loadImageConfig(siteRoot)

	const rotated = await sharp(await masterBytes(600, 400))
		.withMetadata({ orientation: 6 })
		.jpeg()
		.toBuffer()
	const files: Record<string, Buffer> = {
		'landscape.jpg': await masterBytes(2400, 1600),
		'2021/portrait.jpg': await masterBytes(1600, 2400),
		'rotated.jpg': rotated,
		'a/same-name.jpg': await masterBytes(320, 200),
		'b/same-name.jpg': await masterBytes(330, 200),
		'copies/second.jpg': await masterBytes(340, 200),
		'copies/first.jpg': await masterBytes(340, 200),
		'changed.jpg': await masterBytes(350, 200),
		'broken.jpg': Buffer.from('not an image'),
	}
	for (const [file, bytes] of Object.entries(files))
		digests.set(file, await write(mastersRoot, file, bytes))
	digests.set('stale', sha256(await masterBytes(360, 200)))
	digests.set('outside', await write(base, 'outside.jpg', await masterBytes(200, 200)))
	await symlink(path.join(base, 'outside.jpg'), path.join(mastersRoot, 'escape.jpg'))
	await symlink(path.join(base, 'nowhere.jpg'), path.join(mastersRoot, 'dangling.jpg'))
	digests.set('copy', await write(fallbackRoot, '2020/05/copy.jpg', await masterBytes(420, 280)))
	await write(fallbackRoot, 'edited.jpg', await masterBytes(430, 280))
	await symlink(path.join(base, 'outside.jpg'), path.join(fallbackRoot, 'escape.jpg'))

	const digest = (name: string) => digests.get(name)!
	const migrated = (
		legacyId: string,
		status: string,
		masterFilename: string | null,
		masterSha256: string | null,
		fallback?: string,
	): RegistryRow => ({
		legacyId,
		masterFilename,
		masterSha256,
		status,
		...(fallback === undefined ? {} : { fallback }),
	})
	for (const file of Object.keys(files))
		if (file !== 'landscape.jpg' && file !== 'copies/second.jpg')
			rows.push({
				id: path.basename(file, '.jpg'),
				masterFilename: path.basename(file),
				masterSha256: digest(file),
			})
	rows.push(
		// a status from before 0.15.0
		migrated('wp:1', 'auto', 'landscape.jpg', digest('landscape.jpg')),
		migrated('wp:2', 'excluded', null, null),
		migrated('wp:3', 'auto', 'a.jpg', 'c'.repeat(64)),
		migrated('wp:3', 'auto', 'b.jpg', 'd'.repeat(64)),
		migrated('wp:4', 'matched', 'changed.jpg', digest('stale')),
		migrated('wp:5', 'matched', 'gone.jpg', 'e'.repeat(64)),
		migrated('wp:6', 'open', 'landscape.jpg', digest('landscape.jpg')),
		migrated('wp:7', 'later', null, digest('copy'), '2020/05/copy.jpg'),
		migrated('wp:8', 'fallback', 'copy.jpg', digest('copy'), '2020/05/copy.jpg'),
		migrated('wp:9', 'later', null, null),
		migrated('wp:10', 'fallback', null, digest('copy'), 'edited.jpg'),
		migrated('wp:11', 'fallback', null, digest('copy'), 'gone.jpg'),
		migrated('wp:12', 'fallback', null, digest('outside'), 'escape.jpg'),
		migrated('wp:13', 'matched', 'copy.jpg', digest('copy'), '2020/05/copy.jpg'),
		migrated('wp:15', 'matched', 'old-name.jpg', digest('landscape.jpg')),
		migrated('wp:14', 'matched', 'escape.jpg', digest('outside')),
	)
	masters = await openMasterStore({ mastersRoot, fallbackRoot })
})

afterAll(() => rm(base, { recursive: true, force: true }))

const options = () => ({ masters, registry: rows, config })
const byFile = (file: string): MasterRequest => ({ photoId: 'photo', sha256: digests.get(file)! })
const byLegacyId = (legacyId: string): MasterRequest => ({ photoId: 'photo', legacyId })

const failure = async (request: MasterRequest, store = masters): Promise<string> =>
	resolveMaster(request, { ...options(), masters: store }).then(
		() => 'resolved',
		(error: unknown) => describeError(error),
	)

describe('resolveMaster', () => {
	it('resolves a migrated master by its legacyId, an unknown status meaning the archive', async () => {
		const resolved = await resolveMaster(byLegacyId('wp:1'), options())
		expect(resolved.legacyId).toBe('wp:1')
		expect(resolved.masterFilename).toBe('landscape.jpg')
		expect(resolved.temporary).toBe(false)
		expect(resolved.sourceWidth).toBe(2400)
		expect(resolved.ladderWidths).toEqual([200, 400, 800, 1200, 1600, 2000])
		expect(resolved.warnings).toEqual([])
	})

	it('resolves a new master by its sha256 in a folder of the root', async () => {
		const resolved = await resolveMaster(byFile('2021/portrait.jpg'), options())
		expect(resolved.ladderWidths).toEqual([200, 400, 800, 1200, 1333])
		expect(resolved.warnings).toContain(
			'long-side-cap: ladder capped to 1333px (source 1600px)',
		)
	})

	it('takes the file with the bytes of the registry among files of one name', async () => {
		for (const file of ['a/same-name.jpg', 'b/same-name.jpg'])
			expect((await resolveMaster(byFile(file), options())).masterPath).toBe(
				path.join(mastersRoot, file),
			)
	})

	it('finds a master whose file was renamed', async () => {
		expect((await resolveMaster(byLegacyId('wp:15'), options())).masterPath).toBe(
			path.join(mastersRoot, 'landscape.jpg'),
		)
	})

	it('takes the first by path of byte-identical copies', async () => {
		expect((await resolveMaster(byFile('copies/second.jpg'), options())).masterPath).toBe(
			path.join(mastersRoot, 'copies/first.jpg'),
		)
	})

	it('swaps the sides of an EXIF-rotated master', async () => {
		const resolved = await resolveMaster(byFile('rotated.jpg'), options())
		expect([resolved.sourceWidth, resolved.sourceHeight, resolved.orientation]).toEqual([
			400, 600, 6,
		])
	})

	it('takes the fallback copy only for `fallback` and `later`, the latter temporary', async () => {
		const copy = path.join(fallbackRoot, '2020/05/copy.jpg')
		const later = await resolveMaster(byLegacyId('wp:7'), options())
		expect([later.masterPath, later.masterFilename, later.temporary]).toEqual([
			copy,
			'copy.jpg',
			true,
		])
		const fallback = await resolveMaster(byLegacyId('wp:8'), options())
		expect([fallback.masterPath, fallback.temporary]).toEqual([copy, false])
		expect(await failure(byLegacyId('wp:13'))).toContain('[missing-master]')
	})

	it('names each failure by its code, never by an absolute path', async () => {
		const expected: [MasterRequest, string][] = [
			[byLegacyId('wp:99'), '[registry-miss] no registry row for legacyId "wp:99"'],
			[{ photoId: 'p', sha256: 'f'.repeat(64) }, '[registry-miss]'],
			[
				byLegacyId('wp:2'),
				'[not-resolvable] the registry row has no master (status excluded)',
			],
			[byLegacyId('wp:6'), '[not-resolvable] the registry row has no master (status open)'],
			[byLegacyId('wp:9'), '[not-resolvable] the registry row has no master (status later)'],
			[byLegacyId('wp:3'), '[ambiguous-master]'],
			[byLegacyId('wp:4'), '[hash-drift] master file "changed.jpg" changed'],
			[byLegacyId('wp:5'), '[missing-master] master file "gone.jpg" not found'],
			[byLegacyId('wp:10'), '[hash-drift] sha256 of the fallback copy "edited.jpg"'],
			[byLegacyId('wp:11'), '[missing-master] fallback copy "gone.jpg" not found'],
			[byLegacyId('wp:12'), '[path-escape] resolved path for "escape.jpg"'],
			[byLegacyId('wp:14'), '[path-escape] resolved path for "escape.jpg"'],
			[byFile('broken.jpg'), '[undecodable]'],
		]
		for (const [request, message] of expected) {
			const actual = await failure(request)
			expect(actual).toContain(message)
			expect(actual).not.toContain(base)
		}
	})

	it.skipIf(isSuperuser)('reports a fallback copy it cannot read as missing', async () => {
		const copy = path.join(fallbackRoot, '2020/05/copy.jpg')
		await chmod(copy, 0o000)
		try {
			expect(await failure(byLegacyId('wp:8'))).toBe(
				'[missing-master] fallback copy "2020/05/copy.jpg" cannot be read',
			)
		} finally {
			await chmod(copy, 0o644)
		}
	})

	it('tells a file that cannot be read from one that is not there', async () => {
		// a link to itself fails to open for every user, root included
		await symlink('loop.jpg', path.join(fallbackRoot, 'loop.jpg'))
		const error = await fileUnder(fallbackRoot, 'loop.jpg').catch((caught: unknown) => caught)
		expect(isNoMasterError(error)).toBe(true)
		expect(describeError(error)).toBe('[missing-master] file "loop.jpg" cannot be read')
		// no such file, and a file where a folder is named
		for (const absent of ['gone.jpg', '2020/05/copy.jpg/x.jpg'])
			expect(await fileUnder(fallbackRoot, absent)).toBeUndefined()
	})

	it('asks for the fallback root only when a row needs it', async () => {
		const store = await openMasterStore({ mastersRoot })
		expect(await failure(byLegacyId('wp:1'), store)).toBe('resolved')
		expect(await failure(byLegacyId('wp:7'), store)).toContain(
			'needs --fallback or IMAGES_FALLBACK_ROOT',
		)
	})
})

describe('openMasterStore', () => {
	it('fails on a root that is not a directory, without its path', async () => {
		const nowhere = path.join(base, 'nowhere')
		for (const roots of [{ mastersRoot: nowhere }, { mastersRoot, fallbackRoot: nowhere }]) {
			const message = await openMasterStore(roots).then(
				() => 'opened',
				(error: unknown) => describeError(error),
			)
			expect(message).toMatch(/IMAGES_(MASTERS|FALLBACK)_ROOT does not exist$/)
			expect(message).not.toContain(base)
		}
	})

	it.skipIf(isSuperuser)('fails on a masters root it cannot list, without its path', async () => {
		const locked = path.join(base, 'locked')
		await mkdir(locked)
		await chmod(locked, 0o000)
		try {
			await expect(openMasterStore({ mastersRoot: locked })).rejects.toThrow(
				/^the directory of --masters or IMAGES_MASTERS_ROOT cannot be read$/,
			)
		} finally {
			await chmod(locked, 0o755)
		}
	})

	it('names what it could not read', () => {
		expect(masters.index.unreadable).toEqual(['dangling.jpg'])
	})
})

describe('masterRequestFromSource', () => {
	it('reads either identity and rejects a mixed or missing one', () => {
		expect(masterRequestFromSource('p', { legacyId: 'wp:1', title: {} })).toEqual({
			photoId: 'p',
			legacyId: 'wp:1',
		})
		const sha = 'a'.repeat(64)
		expect(masterRequestFromSource('p', { sha256: sha, master: 'p.jpg' })).toEqual({
			photoId: 'p',
			sha256: sha,
		})
		for (const [source, code] of [
			[{ legacyId: 'wp:1', sha256: sha, master: 'p.jpg' }, 'invalid-source'],
			[{ sha256: sha }, 'invalid-source'],
			[{}, 'not-resolvable'],
		] as const)
			expect(() => masterRequestFromSource('p', source)).toThrow(
				expect.objectContaining({ code }) as Error,
			)
	})
})
