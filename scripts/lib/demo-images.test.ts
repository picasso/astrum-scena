import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'

import { detectColorMode } from '../../packages/core/src/cli/images/colormode.ts'
import { endExifTool, readNamespacedTags } from '../../packages/core/src/cli/images/exiftool.ts'
import { proposePlaceId } from '../../packages/core/src/cli/images/gps-place.ts'
import { readMasterGps } from '../../packages/core/src/cli/images/metadata.ts'
import { loadPlaceGpsBounds } from '../../packages/core/src/cli/images/place-gps-bounds.ts'
import type { ImageConfig } from '../../packages/core/src/config/images-schema.ts'
import { loadContentSnapshot } from '../../packages/core/src/lib/content/files.ts'
import { loadImageConfig } from '../../packages/core/src/lib/images/build/config.ts'
import { buildPhotoLadder } from '../../packages/core/src/lib/images/build/engine.ts'
import { sha256Bytes } from '../../packages/core/src/lib/images/build/hashing.ts'
import { createWatermarkResolver } from '../../packages/core/src/lib/images/build/watermark-source.ts'
import { loadReleaseDescriptor } from '../../packages/core/src/lib/images/release.ts'
import { buildMasterLadder, cappedWidth, prepareMaster } from './demo-images.ts'
import {
	DEMO_MASTERS_DIR,
	demoMasterFile,
	exifDateTime,
	frameSize,
	loadDemoMasters,
} from './demo-masters.ts'

const DEMO = 'demo'

afterAll(() => endExifTool())

const config = loadImageConfig(DEMO)
const { maxUpscale, masters } = loadDemoMasters(DEMO)

type Prompt = { id: string; album: string; aspect: string; colorMode: string }
const prompts = (
	parseYaml(readFileSync(path.join(DEMO, DEMO_MASTERS_DIR, 'prompts.yaml'), 'utf8')) as {
		photos: Prompt[]
	}
).photos
const promptById = new Map(prompts.map((prompt) => [prompt.id, prompt]))

describe('the demo masters', () => {
	const snapshot = loadContentSnapshot(DEMO)

	it('are the approved frames of the prompts and the photos of the demo, one to one', async () => {
		const ids = masters.map((master) => master.id).sort()
		expect(prompts.map((prompt) => prompt.id).sort()).toEqual(ids)
		expect((await snapshot).photos.map((photo) => photo.id).sort()).toEqual(ids)
		const files = readdirSync(path.join(DEMO, DEMO_MASTERS_DIR))
			.filter((file) => file.endsWith('.jpg'))
			.map((file) => path.basename(file, '.jpg'))
			.sort()
		expect(files).toEqual(ids)
	})

	it('fill every album with the photos of its prompts', async () => {
		for (const album of (await snapshot).albums) {
			const own = prompts
				.filter((prompt) => prompt.album === album.id)
				.map((prompt) => prompt.id)
			// an album without prompts of its own reuses photos of the others: `panoramas` gathers
			// the 3:1 frames, and an unlisted album any frames, so one photo shows in several albums
			if (own.length === 0 && album.data.unlisted) {
				for (const id of album.data.photoIds)
					expect(promptById.has(id), `${album.id}: ${id}`).toBe(true)
			} else if (own.length === 0) {
				expect(album.id).toBe('panoramas')
				for (const id of album.data.photoIds)
					expect(promptById.get(id)?.aspect, `${album.id}: ${id}`).toBe('3:1')
			} else expect(album.data.photoIds.slice().sort(), album.id).toEqual(own.sort())
		}
	})

	it('cut frames of the exact aspect of their format', async () => {
		for (const master of masters) {
			const { width, height } = await sharp(demoMasterFile(DEMO, master.id)).metadata()
			expect([width, height], master.id).toEqual([master.width, master.height])
			const frame = frameSize(master)
			const [across, down] = promptById.get(master.id)!.aspect.split(':').map(Number)
			expect(frame.width * down!, master.id).toBe(frame.height * across!)
		}
		const aspects = new Set(prompts.map((prompt) => prompt.aspect))
		expect([...aspects].sort()).toEqual(['16:9', '1:1', '2:3', '3:1', '3:2'])
	})

	it('detect as the colorMode of their photo and prompt', async () => {
		const photos = new Map((await snapshot).photos.map((photo) => [photo.id, photo.data]))
		for (const master of masters) {
			const detected = await detectColorMode(readFileSync(demoMasterFile(DEMO, master.id)))
			expect(detected, master.id).toBe(photos.get(master.id)!.colorMode)
			expect(detected, master.id).toBe(promptById.get(master.id)!.colorMode)
		}
		expect(new Set(prompts.map((prompt) => prompt.colorMode))).toEqual(
			new Set(['color', 'black-and-white']),
		)
	})

	it("carry a capture time that agrees with the photo's capturedAt", async () => {
		const photos = new Map((await snapshot).photos.map((photo) => [photo.id, photo.data]))
		for (const master of masters) {
			const tags = await readNamespacedTags(demoMasterFile(DEMO, master.id))
			const taken = tags['ExifIFD:DateTimeOriginal']
			expect(taken, master.id).toBe(exifDateTime(master.takenAt))
			const capturedAt = photos.get(master.id)!.capturedAt
			if (capturedAt !== undefined)
				expect(master.takenAt.startsWith(capturedAt), master.id).toBe(true)
		}
	})

	it("carry a GPS point that proposes the photo's place", async () => {
		const { photos, places } = await snapshot
		const bounds = (await loadPlaceGpsBounds(DEMO))!
		expect(bounds).toBeDefined()
		const placeIdOf = new Map(photos.map((photo) => [photo.id, photo.data.placeId]))
		for (const master of masters) {
			const point = await readMasterGps(demoMasterFile(DEMO, master.id))
			expect(point!.latitude, master.id).toBeCloseTo(master.gps.latitude, 4)
			expect(point!.longitude, master.id).toBeCloseTo(master.gps.longitude, 4)
			const placeId = placeIdOf.get(master.id)
			const proposed = proposePlaceId(point!, bounds, places, {
				...(placeId === undefined ? {} : { approvedPlaceId: placeId }),
			})
			expect(proposed.review, master.id).toBeUndefined()
			if (placeId !== undefined) expect(proposed.proposal, master.id).toBe(placeId)
		}
	})
})

describe('the tracked demo release', () => {
	const { descriptor } = loadReleaseDescriptor(DEMO)

	it('is active and holds every master at the size of its full ladder', () => {
		expect(descriptor.active).toBe(true)
		const photos = descriptor.manifest.photos
		expect(Object.keys(photos).sort()).toEqual(masters.map((master) => master.id).sort())
		for (const master of masters) {
			const frame = frameSize(master)
			const photo = photos[master.id]!
			expect(photo.sourceWidth, master.id).toBe(
				Math.max(frame.width, cappedWidth(config, frame.width, frame.height)),
			)
			expect(Math.max(...photo.derivatives.map((derivative) => derivative.width))).toBe(
				cappedWidth(config, frame.width, frame.height),
			)
		}
	})

	it('names each committed master by the SHA-256 of its file', () => {
		for (const master of masters)
			expect(descriptor.manifest.photos[master.id]!.masterSha256, master.id).toBe(
				sha256Bytes(readFileSync(demoMasterFile(DEMO, master.id))),
			)
	})

	it('gives a 3:2 master the whole ladder, its upper rungs enlarged', () => {
		const landscape = masters.find((master) => promptById.get(master.id)!.aspect === '3:2')!
		const photo = descriptor.manifest.photos[landscape.id]!
		expect(landscape.width).toBeLessThan(2000)
		expect([...new Set(photo.derivatives.map((derivative) => derivative.width))]).toEqual([
			200, 400, 800, 1200, 1600, 2000,
		])
		expect(photo.sourceWidth).toBe(2000)
	})

	it('marks only the derivatives above the watermark threshold and embeds no rights', () => {
		const derivatives = Object.values(descriptor.manifest.photos).flatMap(
			(photo) => photo.derivatives,
		)
		for (const derivative of derivatives) {
			expect(derivative.watermarkProfile, derivative.objectKey).toBe(
				derivative.width > config.watermark.aboveWidth
					? config.watermark.profile.id
					: 'none',
			)
			expect(derivative.rightsEmbedded).toBe(false)
		}
		expect(derivatives.some((derivative) => derivative.watermarkProfile === 'none')).toBe(true)
		expect(derivatives.some((derivative) => derivative.watermarkProfile !== 'none')).toBe(true)
	})
})

describe('buildMasterLadder', () => {
	// a small ladder, so a synthetic 3:2 frame of 180×120 is cut quickly: 100 from the frame, 200 and
	// the 300 cap from enlargements
	const small: ImageConfig = {
		...config,
		ladder: {
			...config.ladder,
			widths: [100, 200],
			native: { enabled: true, maxLongSide: 300 },
		},
		watermark: { ...config.watermark, aboveWidth: 150 },
	}
	const resolveWatermark = createWatermarkResolver({ config: small, siteRoot: DEMO })
	const frame = () =>
		sharp({ create: { width: 180, height: 120, channels: 3, background: '#2a6f97' } })
			.composite([
				{
					input: {
						create: { width: 60, height: 120, channels: 3, background: '#e9c46a' },
					},
					left: 0,
					top: 0,
				},
			])
			.png()
			.toBuffer()
	const input = async (overrides: { maxUpscale?: number } = {}) => ({
		id: 'synthetic-frame',
		frame: await frame(),
		frameWidth: 180,
		frameHeight: 120,
		maxUpscale: overrides.maxUpscale ?? 2,
		config: small,
		resolveWatermark,
	})

	it('cuts rungs up to the frame from it and enlarges the frame for the rest', async () => {
		const options = await input()
		const ladder = await buildMasterLadder(options)
		expect(ladder.entry.sourceWidth).toBe(300)
		expect(ladder.entry.sourceHeight).toBe(200)
		expect([
			...new Set(ladder.entry.derivatives.map((derivative) => derivative.width)),
		]).toEqual([100, 200, 300])
		const original = await buildPhotoLadder({
			photoId: options.id,
			masterBytes: options.frame,
			config: small,
			resolveWatermark,
		})
		// the frame's own 180 rung is not a rung of the full ladder
		const fromFrame = original.entry.derivatives.filter((derivative) => derivative.width < 180)
		expect(ladder.entry.derivatives.filter((derivative) => derivative.width < 180)).toEqual(
			fromFrame,
		)
		for (const derivative of fromFrame)
			expect(
				ladder.files.find((file) => file.objectKey === derivative.objectKey)!.bytes,
			).toEqual(original.files.find((file) => file.objectKey === derivative.objectKey)!.bytes)
		expect(ladder.files.map((file) => file.objectKey).sort()).toEqual(
			ladder.entry.derivatives.map((derivative) => derivative.objectKey).sort(),
		)
	})

	it('cuts an upper rung from one Lanczos3 enlargement of the frame to its width', async () => {
		const options = await input()
		const ladder = await buildMasterLadder(options)
		const enlarged = await sharp(options.frame)
			.resize({ width: 200, kernel: 'lanczos3' })
			.png()
			.toBuffer()
		const direct = await buildPhotoLadder({
			photoId: options.id,
			masterBytes: enlarged,
			config: { ...small, ladder: { ...small.ladder, widths: [200] } },
			resolveWatermark,
		})
		const rung = (derivatives: typeof ladder.entry.derivatives) =>
			derivatives.filter((derivative) => derivative.width === 200)
		expect(rung(ladder.entry.derivatives)).toEqual(rung(direct.entry.derivatives))
		expect(rung(ladder.entry.derivatives)).toHaveLength(small.formats.length)
		for (const derivative of rung(direct.entry.derivatives))
			expect(
				ladder.files.find((file) => file.objectKey === derivative.objectKey)!.bytes,
			).toEqual(direct.files.find((file) => file.objectKey === derivative.objectKey)!.bytes)
	})

	it('cuts the same bytes on every run', async () => {
		const first = await buildMasterLadder(await input())
		const second = await buildMasterLadder(await input())
		expect(second.entry).toEqual(first.entry)
		expect(second.files.map((file) => file.sha256)).toEqual(
			first.files.map((file) => file.sha256),
		)
	})

	it('fails with the id and the factor when a rung needs more than maxUpscale', async () => {
		await expect(buildMasterLadder(await input({ maxUpscale: 1.5 }))).rejects.toThrow(
			'synthetic-frame: the 300px rung needs an upscale of ×1.667 from 180px, above maxUpscale ×1.5',
		)
	})

	it('leaves a frame that reaches the cap to the core alone', async () => {
		const capped = { ...small.ladder, native: { enabled: true, maxLongSide: 150 } }
		const options = { ...(await input()), maxUpscale: 1, config: { ...small, ladder: capped } }
		const ladder = await buildMasterLadder(options)
		const original = await buildPhotoLadder({
			photoId: options.id,
			masterBytes: options.frame,
			config: options.config,
			resolveWatermark,
		})
		expect(ladder).toEqual(original)
		expect(ladder.entry.sourceWidth).toBe(180)
	})
})

describe('prepareMaster', () => {
	const [master] = masters

	it('fails with the id on a crop outside the master', async () => {
		const crop = { left: 1, top: 0, width: master!.width, height: master!.height }
		await expect(prepareMaster(DEMO, { ...master!, crop })).rejects.toThrow(
			`${master!.id}: the crop ${master!.width}×${master!.height}+1+0 leaves the ${master!.width}×${master!.height} master`,
		)
	})

	it('fails with the id on a master of another size than its parameters', async () => {
		await expect(prepareMaster(DEMO, { ...master!, width: master!.width + 1 })).rejects.toThrow(
			`${master!.id}: the master is ${master!.width}×${master!.height}`,
		)
	})

	it('crops the region of the parameters, losslessly', async () => {
		const crop = { left: 37, top: 11, width: 30, height: 20 }
		const prepared = await prepareMaster(DEMO, { ...master!, crop })
		expect([prepared.width, prepared.height]).toEqual([30, 20])
		expect((await sharp(prepared.frame).metadata()).format).toBe('png')
		// the expected region is cut from the decoded master row by row, without sharp's extract
		const full = await sharp(demoMasterFile(DEMO, master!.id))
			.raw()
			.toBuffer({ resolveWithObject: true })
		const { channels } = full.info
		const rows = Array.from({ length: crop.height }, (_, row) => {
			const start = ((crop.top + row) * full.info.width + crop.left) * channels
			return full.data.subarray(start, start + crop.width * channels)
		})
		const cropped = await sharp(prepared.frame).raw().toBuffer()
		expect(cropped.equals(Buffer.concat(rows))).toBe(true)
	})
})

describe('the demo master parameters', () => {
	it('keep every frame within maxUpscale of its full ladder', () => {
		for (const master of masters) {
			const frame = frameSize(master)
			expect(
				cappedWidth(config, frame.width, frame.height) / frame.width,
				master.id,
			).toBeLessThanOrEqual(maxUpscale)
		}
	})
})
