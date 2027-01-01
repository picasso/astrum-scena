import { chmodSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { type ImageSite, makeEmptyImageSite } from '../images/__fixtures__/index.ts'
import { readRegistry, writeRegistry } from './__fixtures__/index.ts'
import { addOpenRows, type OpenRowPhoto } from './open-rows.ts'

const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-open-rows-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

function siteWithCopy(name: string): ImageSite {
	const fixture = makeEmptyImageSite(scratch, name)
	writeFileSync(path.join(fixture.fallback, 'reef.jpg'), 'reef')
	writeRegistry(fixture, [
		{ legacyId: 'wp:reef', masterFilename: null, masterSha256: null, status: 'excluded', x: 1 },
	])
	return fixture
}

const add = (fixture: ImageSite, photos: OpenRowPhoto[], fallback?: string) =>
	addOpenRows(
		{
			cwd: scratch,
			root: fixture.site,
			options: fallback === undefined ? {} : { '--fallback': fallback },
			env: {},
		},
		photos,
	)

describe('addOpenRows', () => {
	it('adds the missing rows after the bytes of the ones there', async () => {
		const fixture = siteWithCopy('adds')
		const before = readRegistry(fixture)
		const photos = [
			{ legacyId: 'wp:reef', file: 'lake.jpg' },
			{ legacyId: 'wp:cliff', file: 'reef.jpg' },
			{ legacyId: 'wp:lake', file: 'lake.jpg' },
		]
		expect(await add(fixture, photos, fixture.fallback)).toEqual({
			added: 2,
			kept: 1,
			withoutFallback: [
				{
					legacyId: 'wp:lake',
					reason: '"lake.jpg" is not in the directory of the fallback copies',
				},
			],
		})
		const open = { masterFilename: null, masterSha256: null, status: 'open' }
		expect(readRegistry(fixture)).toBe(
			`${before}${JSON.stringify({ legacyId: 'wp:cliff', ...open, fallback: 'reef.jpg' })}\n${JSON.stringify({ legacyId: 'wp:lake', ...open })}\n`,
		)
	})

	it('writes nothing without the directory, or with a copy that cannot be read', async () => {
		const fixture = siteWithCopy('refuses')
		const before = readRegistry(fixture)
		const photos = [
			{ legacyId: 'wp:cliff', file: 'reef.jpg' },
			{ legacyId: 'wp:loop', file: 'loop.jpg' },
		]
		await expect(add(fixture, photos)).rejects.toThrow('IMAGES_FALLBACK_ROOT=')
		await expect(add(fixture, photos, 'missing')).rejects.toThrow('IMAGES_FALLBACK_ROOT=')
		symlinkSync('loop.jpg', path.join(fixture.fallback, 'loop.jpg'))
		await expect(add(fixture, photos, fixture.fallback)).rejects.toThrow()
		expect(readRegistry(fixture)).toBe(before)
	})

	// root reads a file of any mode
	it.skipIf(process.getuid?.() === 0)(
		'writes nothing when the mode of a copy forbids reading it',
		async () => {
			const fixture = siteWithCopy('forbidden')
			const before = readRegistry(fixture)
			chmodSync(path.join(fixture.fallback, 'reef.jpg'), 0o000)
			await expect(
				add(fixture, [{ legacyId: 'wp:cliff', file: 'reef.jpg' }], fixture.fallback),
			).rejects.toThrow('fallback copy "reef.jpg" cannot be read')
			expect(readRegistry(fixture)).toBe(before)
		},
	)
})
