import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmdirSync,
	rmSync,
	writeFileSync,
} from 'node:fs'
import path from 'node:path'

import sharp from 'sharp'

import { listMediaFiles, mediaDirectory } from '../../packages/core/src/cli/image-files.ts'
import type { ImageConfig } from '../../packages/core/src/config/images-schema.ts'
import {
	computeConfigDigest,
	loadImageConfig,
} from '../../packages/core/src/lib/images/build/config.ts'
import {
	buildPhotoLadder,
	type BuiltFile,
	type BuiltPhotoLadder,
} from '../../packages/core/src/lib/images/build/engine.ts'
import { sha256Bytes } from '../../packages/core/src/lib/images/build/hashing.ts'
import { planLadderWidths } from '../../packages/core/src/lib/images/build/ladder.ts'
import { loadOriented } from '../../packages/core/src/lib/images/build/transform.ts'
import {
	createWatermarkResolver,
	type WatermarkResolver,
} from '../../packages/core/src/lib/images/build/watermark-source.ts'
import {
	parseManifestV3,
	type PhotoManifestEntry,
} from '../../packages/core/src/lib/images/manifest.ts'
import {
	buildImagePublicConfig,
	IMAGES_PUBLIC_RELATIVE_PATH,
	serializeImagePublicConfig,
} from '../../packages/core/src/lib/images/public-config.ts'
import {
	buildReleaseDescriptor,
	RELEASE_DESCRIPTOR_RELATIVE_PATH,
	serializeReleaseDescriptor,
} from '../../packages/core/src/lib/images/release.ts'
import {
	DEMO_MASTERS_PARAMS,
	type DemoMaster,
	demoMasterFile,
	loadDemoMasters,
} from './demo-masters.ts'

// the committed masters of the demo photos, cut by the core's derivative engine. A frame is the
// master or its crop; rungs up to its width come from one `buildPhotoLadder` run on it, and each rung
// wider than the frame (up to the long-side cap) from a run on one Lanczos enlargement of the frame to
// exactly that width, so a master smaller than the ladder still gets the core's full ladder. The
// enlargements live only in memory; for one sharp version and platform the files are deterministic

export type MasterLadderInput = {
	id: string
	// the master file, or its crop as a lossless PNG
	frame: Buffer
	frameWidth: number
	frameHeight: number
	maxUpscale: number
	config: ImageConfig
	resolveWatermark: WatermarkResolver
}

const byWidthThenFormat = (
	left: PhotoManifestEntry['derivatives'][number],
	right: PhotoManifestEntry['derivatives'][number],
): number => left.width - right.width || left.format.localeCompare(right.format)

// the frame width the core's long-side cap allows: the top rung of the full ladder
export const cappedWidth = (
	config: Pick<ImageConfig, 'ladder'>,
	width: number,
	height: number,
): number => Math.floor((config.ladder.native.maxLongSide * width) / Math.max(width, height))

// the top rung of the frame's full ladder, failing when the frame would need more than `maxUpscale`
function topRung(
	id: string,
	config: Pick<ImageConfig, 'ladder'>,
	width: number,
	height: number,
	maxUpscale: number,
): number {
	const top = cappedWidth(config, width, height)
	const factor = top / width
	if (factor > maxUpscale)
		throw new Error(
			`${id}: the ${top}px rung needs an upscale of ×${factor.toFixed(3)} from ${width}px, above maxUpscale ×${maxUpscale}`,
		)
	return top
}

export async function buildMasterLadder(input: MasterLadderInput): Promise<BuiltPhotoLadder> {
	const { id, frame, frameWidth, frameHeight, config, resolveWatermark } = input
	const top = topRung(id, config, frameWidth, frameHeight, input.maxUpscale)
	const original = await buildPhotoLadder({
		photoId: id,
		masterBytes: frame,
		config,
		resolveWatermark,
	})
	if (top <= frameWidth) return original
	const upscale = (width: number) =>
		sharp(frame)
			.rotate()
			.resize({ width, kernel: 'lanczos3' })
			.png()
			.toBuffer({ resolveWithObject: true })
	const topHeight = (await upscale(top)).info.height
	const plan = planLadderWidths(config, top, topHeight)
	const derivatives = original.entry.derivatives.filter((derivative) =>
		plan.widths.includes(derivative.width),
	)
	const keys = new Set(derivatives.map((derivative) => derivative.objectKey))
	const files = original.files.filter((file) => keys.has(file.objectKey))
	for (const width of plan.widths.filter((rung) => rung > frameWidth)) {
		const enlarged = await upscale(width)
		// a ladder of this one rung: the engine renders it from the enlargement at its own width
		const rung = await buildPhotoLadder({
			photoId: id,
			masterBytes: enlarged.data,
			config: { ...config, ladder: { ...config.ladder, widths: [width] } },
			resolveWatermark,
		})
		const widths = [...new Set(rung.entry.derivatives.map((derivative) => derivative.width))]
		if (widths.length !== 1 || widths[0] !== width)
			throw new Error(`${id}: the enlargement to ${width}px cut rungs ${widths.join(', ')}`)
		derivatives.push(...rung.entry.derivatives)
		files.push(...rung.files)
	}
	return {
		entry: {
			...original.entry,
			sourceWidth: top,
			sourceHeight: topHeight,
			derivatives: derivatives.sort(byWidthThenFormat),
		},
		files,
		warnings: plan.warnings,
	}
}

// `masterSha256` is the hash of the committed master file, whether or not the frame is its crop
export type PreparedMaster = {
	master: DemoMaster
	masterSha256: string
	frame: Buffer
	width: number
	height: number
}

// every master is read and checked before any ladder is cut, so a bad parameter writes nothing
export async function prepareMaster(siteRoot: string, master: DemoMaster): Promise<PreparedMaster> {
	const bytes = readFileSync(demoMasterFile(siteRoot, master.id))
	const size = await loadOriented(bytes)
	if (size.width !== master.width || size.height !== master.height)
		throw new Error(
			`${master.id}: the master is ${size.width}×${size.height}, ${DEMO_MASTERS_PARAMS} says ${master.width}×${master.height}`,
		)
	const { crop } = master
	const masterSha256 = sha256Bytes(bytes)
	if (!crop) return { master, masterSha256, frame: bytes, width: size.width, height: size.height }
	if (crop.left + crop.width > size.width || crop.top + crop.height > size.height)
		throw new Error(
			`${master.id}: the crop ${crop.width}×${crop.height}+${crop.left}+${crop.top} leaves the ${size.width}×${size.height} master`,
		)
	const frame = await sharp(bytes).rotate().extract(crop).png().toBuffer()
	return { master, masterSha256, frame, width: crop.width, height: crop.height }
}

export type DemoImages = {
	publicPath: string
	files: BuiltFile[]
	releaseJson: string
	publicJson: string
	warnings: string[]
}

// reads only the site's masters, their parameters, the image config and the watermark; writes nothing
export async function buildDemoImages(siteRoot: string): Promise<DemoImages> {
	const config = loadImageConfig(siteRoot)
	if (config.publicPath === undefined)
		throw new Error(
			'site.yaml: images.publicOrigin is set; the demo serves its images from publicPath',
		)
	const resolveWatermark = createWatermarkResolver({ config, siteRoot })
	const { maxUpscale, masters } = loadDemoMasters(siteRoot)
	const prepared: PreparedMaster[] = []
	for (const master of masters) prepared.push(await prepareMaster(siteRoot, master))
	for (const { master, width, height } of prepared)
		topRung(master.id, config, width, height, maxUpscale)
	const photos: Record<string, PhotoManifestEntry> = {}
	const files: BuiltFile[] = []
	const warnings: string[] = []
	for (const { master, masterSha256, frame, width, height } of prepared) {
		const ladder = await buildMasterLadder({
			id: master.id,
			frame,
			frameWidth: width,
			frameHeight: height,
			maxUpscale,
			config,
			resolveWatermark,
		})
		photos[master.id] = { ...ladder.entry, masterSha256 }
		files.push(...ladder.files)
		warnings.push(...ladder.warnings.map((warning) => `${master.id}: ${warning}`))
	}
	const manifest = parseManifestV3({
		schemaVersion: 3,
		configDigest: computeConfigDigest(config),
		photos,
	})
	return {
		publicPath: config.publicPath,
		files,
		releaseJson: serializeReleaseDescriptor(buildReleaseDescriptor({ active: true, manifest })),
		publicJson: serializeImagePublicConfig(buildImagePublicConfig(config)),
		warnings,
	}
}

function readIfExists(file: string): Buffer | undefined {
	try {
		return readFileSync(file)
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
		throw error
	}
}

// a temp file and a rename, so a reader never sees a half-written file; equal bytes are left alone
function writeAtomic(file: string, bytes: Buffer | string): boolean {
	const existing = readIfExists(file)
	if (existing?.equals(Buffer.from(bytes))) return false
	mkdirSync(path.dirname(file), { recursive: true })
	const temp = `${file}.tmp`
	writeFileSync(temp, bytes)
	renameSync(temp, file)
	return true
}

function removeEmptyDirectories(directory: string, root: string): void {
	for (const entry of readdirSync(directory, { withFileTypes: true }))
		if (entry.isDirectory()) removeEmptyDirectories(path.join(directory, entry.name), root)
	if (directory !== root && readdirSync(directory).length === 0) rmdirSync(directory)
}

export type WrittenDemoImages = {
	directory: string
	written: number
	removed: string[]
}

// derivatives first, then the release that names them, then the files no release names any more
export function writeDemoImages(siteRoot: string, images: DemoImages): WrittenDemoImages {
	const directory = mediaDirectory(siteRoot, images.publicPath)
	let written = 0
	for (const file of images.files)
		if (writeAtomic(path.join(directory, file.objectKey), file.bytes)) written += 1
	if (writeAtomic(path.join(siteRoot, RELEASE_DESCRIPTOR_RELATIVE_PATH), images.releaseJson))
		written += 1
	if (writeAtomic(path.join(siteRoot, IMAGES_PUBLIC_RELATIVE_PATH), images.publicJson))
		written += 1
	const expected = new Set(images.files.map((file) => file.objectKey))
	const removed = listMediaFiles(directory).filter((file) => !expected.has(file))
	for (const file of removed) rmSync(path.join(directory, file))
	if (existsSync(directory)) removeEmptyDirectories(directory, directory)
	return { directory, written, removed }
}
