import { createHash } from 'node:crypto'
import {
	access,
	appendFile,
	mkdir,
	readdir,
	readFile,
	rm,
	symlink,
	writeFile,
} from 'node:fs/promises'
import path from 'node:path'

import { MASTERS_REGISTRY_PATH } from '@picasso-ai/astrum-scena/migration'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
	DEFAULT_MIGRATION,
	makeTempDir,
	removeDir,
	writeSite,
	WXR_PATH,
	zipDump,
} from '../../__fixtures__/wordpress/dump.ts'
import { FOUND_DIR, GENERATED_MAP_FILE } from '../../masters/map.ts'
import {
	CANDIDATES_FILE,
	LEGACY_PHOTOS_FILE,
	MATCHING_DIR,
	PROPOSED_MAP_FILE,
	UNASSIGNED_FILE,
} from '../../masters/match.ts'
import { runCli } from '../run.ts'
import { REGISTRY_REFUSED } from './masters.ts'

// the reconciliation directory comes from `normalize --reconciliation` on the synthetic dump, its
// uploads and masters are JPEGs the test draws, each photo from a seed of its own

const WIDTH = 96
const HEIGHT = 64
const BLOCK = 8

type LegacyPhotoLine = { file: string | null; mimeType: string; wordpressId: number }

// the site sits in a directory of the workspace, so the current directory is never the site root
const SITE_DIR = 'site'

let workspace: string
let root: string
let reconciliation: string
let masters: string
let photos: LegacyPhotoLine[]

// coarse blocks of seeded noise, so the signatures of two seeds barely correlate
async function drawJpeg(file: string, seed: number): Promise<void> {
	let state = seed * 7919 + 1
	const next = (): number => {
		state = (state * 1103515245 + 12345) % 2147483648
		return state / 2147483648
	}
	const blocks = Array.from({ length: (WIDTH / BLOCK) * (HEIGHT / BLOCK) }, () =>
		Math.round(next() * 255),
	)
	const pixels = Buffer.alloc(WIDTH * HEIGHT * 3)
	for (let y = 0; y < HEIGHT; y++)
		for (let x = 0; x < WIDTH; x++) {
			const value = blocks[Math.floor(y / BLOCK) * (WIDTH / BLOCK) + Math.floor(x / BLOCK)]!
			pixels.fill(value, (y * WIDTH + x) * 3, (y * WIDTH + x) * 3 + 3)
		}
	await mkdir(path.dirname(file), { recursive: true })
	await sharp(pixels, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } })
		.jpeg({ quality: 95 })
		.toFile(file)
}

async function run(...args: string[]) {
	const out: string[] = []
	const err: string[] = []
	const code = await runCli(args, {
		cwd: workspace,
		out: (line) => out.push(line),
		err: (line) => err.push(line),
	})
	return { code, out: out.join('\n'), err: err.join('\n') }
}

const csvRows = (raw: string): string[][] =>
	raw
		.trim()
		.split('\n')
		.slice(1)
		.map((line) => line.slice(1, -1).split('","'))

const seedOf = (wordpressId: number): number => wordpressId - 1100

beforeEach(async () => {
	workspace = await makeTempDir()
	root = path.join(workspace, SITE_DIR)
	reconciliation = path.join(workspace, 'reconciliation')
	masters = path.join(workspace, 'masters')
	await writeSite(root, DEFAULT_MIGRATION)
	const uploads = path.join(workspace, 'uploads')
	const zip = await zipDump(workspace)
	// the uploads hold every JPEG path the dump names, each drawn from its WordPress ID
	const sql = await readFile(path.join(path.dirname(WXR_PATH), 'mysql.sql'), 'utf8')
	for (const match of sql.matchAll(/\((\d+),(\d+),'_wp_attached_file','([^']+)'\)/g))
		await drawJpeg(path.join(uploads, match[3]!), seedOf(Number(match[2])))
	const normalized = await run(
		'normalize',
		'--root',
		root,
		'--sql-zip',
		zip,
		'--wxr',
		WXR_PATH,
		'--uploads',
		uploads,
		'--reconciliation',
		reconciliation,
	)
	expect(normalized.err).toBe('')
	photos = (await readFile(path.join(reconciliation, LEGACY_PHOTOS_FILE), 'utf8'))
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line) as LegacyPhotoLine)
	// one master under the legacy file name, one renamed copy of another photo, one stray
	await drawJpeg(path.join(masters, 'harbor-01.jpg'), seedOf(1101))
	await drawJpeg(path.join(masters, 'DSC_7731.jpg'), seedOf(1102))
	await drawJpeg(path.join(masters, 'stray.jpg'), 40)
})

afterEach(() => removeDir(workspace))

describe('masters:match', () => {
	it('proposes a master by name and by image, excludes non-JPEG attachments and keeps the stray', async () => {
		// the dump has no image attachment other than JPEG, so the PNG scan is added to the catalog
		const scan = {
			file: '2020/08/scan.png',
			legacyId: 'wp:attachment:1180',
			mimeType: 'image/png',
			title: { value: { en: 'Scan', ru: '' } },
			wordpressId: 1180,
		}
		await appendFile(path.join(reconciliation, LEGACY_PHOTOS_FILE), `${JSON.stringify(scan)}\n`)
		photos.push(scan)
		const tracked = path.join(workspace, 'tracked', 'masters.proposed.jsonl')
		// the site root and every option path resolve from the current directory, the workspace
		expect(path.relative(workspace, root)).toBe(SITE_DIR)
		const result = await run(
			'masters:match',
			'--root',
			SITE_DIR,
			'--reconciliation',
			'reconciliation',
			'--masters',
			'masters',
			'--tracked-output',
			path.relative(workspace, tracked),
		)
		expect(result.err).toBe('')
		expect(result.code).toBe(0)

		const output = path.join(reconciliation, MATCHING_DIR)
		const proposed = csvRows(await readFile(path.join(output, PROPOSED_MAP_FILE), 'utf8'))
		expect(proposed.length).toBe(photos.length)
		const byId = new Map(proposed.map((row) => [Number(row[1]), row]))
		expect(byId.get(1101)?.[2]).toBe(path.join(masters, 'harbor-01.jpg'))
		expect(byId.get(1101)?.[6]).toBe('auto-matched')
		expect(byId.get(1102)?.[2]).toBe(path.join(masters, 'DSC_7731.jpg'))
		expect(byId.get(1102)?.[6]).toBe('auto-matched')
		expect(byId.get(1180)?.[6]).toBe('excluded')

		const candidates = csvRows(await readFile(path.join(output, CANDIDATES_FILE), 'utf8'))
		const for1102 = candidates.filter((row) => row[1] === '1102')
		expect(for1102[0]).toEqual([
			'wp:attachment:1102',
			'1102',
			'harbor-02.jpg',
			'1',
			path.join(masters, 'DSC_7731.jpg'),
			expect.stringMatching(/^[0-9a-f]{64}$/),
			expect.stringMatching(/^\d+$/),
			`${WIDTH}x${HEIGHT}`,
			expect.any(String),
			expect.any(String),
			expect.any(String),
			expect.any(String),
			'auto-matched',
		])
		expect(for1102.map((row) => row[3])).toEqual(['1', '2', '3'])
		expect(for1102.slice(1).map((row) => row[12])).toEqual(['candidate', 'candidate'])
		expect(await readFile(path.join(output, UNASSIGNED_FILE), 'utf8')).toBe(
			`${path.join(masters, 'stray.jpg')}\n`,
		)
		expect(await readdir(path.join(output, 'pair-sheets'))).toContain('page-001.jpg')
		expect(await readFile(path.join(output, 'index.html'), 'utf8')).toContain('WP ID 1101')

		const trackedRows = (await readFile(tracked, 'utf8'))
			.trim()
			.split('\n')
			.map(
				(line) =>
					JSON.parse(line) as { masterFilename: string | null; wordpressId: number },
			)
		expect(trackedRows.find((row) => row.wordpressId === 1102)?.masterFilename).toBe(
			'DSC_7731.jpg',
		)
		expect(JSON.parse(result.out.slice(0, result.out.lastIndexOf('}') + 1))).toMatchObject({
			autoMatched: 2,
			excluded: 1,
			masters: 3,
			unassignedAfterAccepted: 1,
			wordpressImageAttachments: photos.length,
		})
	})

	describe('refuses a tracked output that is the master registry', () => {
		const registryLine = `${JSON.stringify({ schemaVersion: 1 })}\n`
		const registry = () => path.join(root, MASTERS_REGISTRY_PATH)
		const [firstDir, ...rest] = MASTERS_REGISTRY_PATH.split('/')
		const viaParent = path.join(SITE_DIR, firstDir!, '..', firstDir!, ...rest)

		beforeEach(async () => {
			await mkdir(path.dirname(registry()), { recursive: true })
			await writeFile(registry(), registryLine)
			await symlink(registry(), path.join(workspace, 'registry-link.jsonl'))
		})

		it.each([
			['by its path', path.join(SITE_DIR, MASTERS_REGISTRY_PATH)],
			['through `..`', viaParent],
			['through a symlink', 'registry-link.jsonl'],
		])('%s, before anything is written', async (_, trackedOutput) => {
			const result = await run(
				'masters:match',
				'--root',
				SITE_DIR,
				'--reconciliation',
				'reconciliation',
				'--masters',
				'masters',
				'--tracked-output',
				trackedOutput,
			)
			expect(result.code).toBe(1)
			expect(result.err).toBe(`masters:match FAIL: ${REGISTRY_REFUSED}`)
			expect(REGISTRY_REFUSED).toContain(MASTERS_REGISTRY_PATH)
			expect(REGISTRY_REFUSED).toContain('--tracked-output')
			expect(await readFile(registry(), 'utf8')).toBe(registryLine)
			await expect(access(path.join(reconciliation, MATCHING_DIR))).rejects.toThrow()
		})
	})

	it('refuses a registry not yet written, reached through a symlinked site directory', async () => {
		await symlink(root, path.join(workspace, 'site-link'))
		const result = await run(
			'masters:match',
			'--root',
			SITE_DIR,
			'--reconciliation',
			'reconciliation',
			'--masters',
			'masters',
			'--tracked-output',
			path.join('site-link', MASTERS_REGISTRY_PATH),
		)
		expect(result.code).toBe(1)
		expect(result.err).toBe(`masters:match FAIL: ${REGISTRY_REFUSED}`)
		await expect(access(path.join(root, MASTERS_REGISTRY_PATH))).rejects.toThrow()
		await expect(access(path.join(reconciliation, MATCHING_DIR))).rejects.toThrow()
	})

	it('fails naming the WordPress ID of a JPEG photo without a preview', async () => {
		await rm(path.join(reconciliation, 'previews', 'wp-001103.jpg'))
		const result = await run(
			'masters:match',
			'--reconciliation',
			reconciliation,
			'--masters',
			masters,
		)
		expect(result.code).toBe(1)
		expect(result.err).toContain('missing preview for WordPress ID 1103')
	})

	it('needs a reconciliation and a masters directory', async () => {
		const result = await run('masters:match', '--reconciliation', reconciliation)
		expect(result.code).toBe(2)
		expect(result.err).toContain('masters:match needs --masters')
	})
})

describe('masters:map', () => {
	it('maps one dropped master as found, two as ambiguous and an empty folder as missing', async () => {
		const found = path.join(reconciliation, FOUND_DIR)
		await drawJpeg(path.join(found, 'wp-001101', 'IMG_0001.jpg'), seedOf(1101))
		await drawJpeg(path.join(found, 'wp-001102', 'a.jpg'), seedOf(1102))
		await drawJpeg(path.join(found, 'wp-001102', 'b.jpg'), 41)
		const dropped = createHash('sha256')
			.update(await readFile(path.join(found, 'wp-001101', 'IMG_0001.jpg')))
			.digest('hex')

		const result = await run(
			'masters:map',
			'--root',
			SITE_DIR,
			'--reconciliation',
			'reconciliation',
		)
		expect(result.err).toBe('')
		expect(result.code).toBe(0)

		const rows = csvRows(await readFile(path.join(reconciliation, GENERATED_MAP_FILE), 'utf8'))
		const folders = (await readdir(found)).length
		expect(rows.length).toBe(folders + 1)
		const forId = (id: number) => rows.filter((row) => row[1] === String(id))
		expect(forId(1101)).toEqual([
			[
				'wp:attachment:1101',
				'1101',
				'masters-found/wp-001101/IMG_0001.jpg',
				dropped,
				expect.stringMatching(/^\d+$/),
				`${WIDTH}x${HEIGHT}`,
				'found',
			],
		])
		expect(forId(1102).map((row) => [row[2], row[6]])).toEqual([
			['masters-found/wp-001102/a.jpg', 'ambiguous'],
			['masters-found/wp-001102/b.jpg', 'ambiguous'],
		])
		expect(forId(1103).map((row) => row[6])).toEqual(['missing'])
		expect(JSON.parse(result.out.slice(0, result.out.lastIndexOf('}') + 1))).toEqual({
			ambiguous: 2,
			found: 1,
			missing: folders - 2,
		})
	})
})
