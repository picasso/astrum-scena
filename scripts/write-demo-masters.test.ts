import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'
import { stringify as stringifyYaml } from 'yaml'

import { endExifTool, readNamespacedTags } from '../packages/core/src/cli/images/exiftool.ts'
import { readMasterGps } from '../packages/core/src/cli/images/metadata.ts'
import { DEMO_MASTERS_DIR, DEMO_MASTERS_PARAMS, demoMasterFile } from './lib/demo-masters.ts'

// the writer on one synthetic frame: a temporary site and frames directory under `.cache/`, since
// `--site` takes a directory inside the repository

const cache = path.resolve('.cache')
mkdirSync(cache, { recursive: true })
const scratch = mkdtempSync(path.join(cache, 'write-demo-masters-'))
afterAll(async () => {
	await endExifTool()
	rmSync(scratch, { recursive: true, force: true })
})

const MASTER = {
	id: 'synthetic-west',
	width: 120,
	height: 80,
	takenAt: '2025-03-04T05:06:07',
	gps: { latitude: -33.5, longitude: -70.25 },
}

describe('write-demo-masters', () => {
	it('writes a JPEG master with the capture time and a signed GPS point of its parameters', async () => {
		const site = path.join(scratch, 'site')
		const frames = path.join(scratch, 'frames')
		mkdirSync(path.join(site, DEMO_MASTERS_DIR), { recursive: true })
		mkdirSync(frames)
		writeFileSync(
			path.join(site, DEMO_MASTERS_PARAMS),
			stringifyYaml({ maxUpscale: 1, masters: [MASTER] }),
		)
		await sharp({
			create: {
				width: MASTER.width,
				height: MASTER.height,
				channels: 3,
				background: '#2a6f97',
			},
		})
			.png()
			.toFile(path.join(frames, `${MASTER.id}.png`))

		const result = spawnSync(
			process.execPath,
			[
				'--experimental-strip-types',
				'scripts/write-demo-masters.ts',
				'--site',
				path.relative(process.cwd(), site),
				'--frames',
				frames,
			],
			{ encoding: 'utf8' },
		)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain('write-demo-masters OK: 1 masters')

		const file = demoMasterFile(site, MASTER.id)
		const meta = await sharp(file).metadata()
		expect([meta.format, meta.width, meta.height]).toEqual([
			'jpeg',
			MASTER.width,
			MASTER.height,
		])
		const tags = await readNamespacedTags(file)
		expect(tags['ExifIFD:DateTimeOriginal']).toBe('2025:03:04 05:06:07')
		const point = await readMasterGps(file)
		expect(point!.latitude).toBeCloseTo(MASTER.gps.latitude, 6)
		expect(point!.longitude).toBeCloseTo(MASTER.gps.longitude, 6)
	})
})
