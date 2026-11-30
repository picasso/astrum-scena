import sharp, { type Sharp } from 'sharp'

import { KEBAB_CASE_PATTERN } from '../../../config/kebab-case.ts'
import type { PhotoManifestEntry } from '../manifest.ts'
import type { ImageConfig, ImageFormat } from './config.ts'
import { ladderObjectKey, sha256Bytes } from './hashing.ts'
import { planLadderWidths } from './ladder.ts'
import { loadOriented } from './transform.ts'
import {
	composeWatermark,
	computeWatermarkLayout,
	type NormalizedWatermark,
	type WatermarkComposeSpec,
} from './watermark.ts'
import type { WatermarkResolver } from './watermark-source.ts'

// the derivative engine: one master buffer in, the manifest entry and the encoded files out. It
// writes nothing; staging, file names on disk and upload belong to the caller

export type RightsEmbedding = {
	bytes: Buffer
	rightsEmbedded: boolean
	deniedFieldsPresent: readonly string[]
}

// embeds rights metadata into an encoded derivative and reports what the result carries
export type RightsWriter = (
	bytes: Buffer,
	options: {
		format: ImageFormat
		rights: ImageConfig['rights']
		deniedFields: readonly string[]
	},
) => Promise<RightsEmbedding>

export type BuiltFile = {
	objectKey: string
	bytes: Buffer
	sha256: string
	byteSize: number
}

export type BuiltPhotoLadder = {
	entry: PhotoManifestEntry
	files: BuiltFile[]
	warnings: string[]
}

function encodeTo(image: Sharp, format: ImageFormat, quality: number): Promise<Buffer> {
	return format === 'avif'
		? image.avif({ quality }).toBuffer()
		: image.webp({ quality }).toBuffer()
}

function hex2(value: number): string {
	return Math.max(0, Math.min(255, Math.round(value)))
		.toString(16)
		.padStart(2, '0')
}

const DOMINANT_SAMPLE_PX = 96
const DOMINANT_HUE_BINS = 24
const DOMINANT_MIN_LIGHTNESS = 0.12
const DOMINANT_MAX_LIGHTNESS = 0.92
const DOMINANT_MIN_SATURATION = 0.12
// a hue must hold this share of the sample's weight to win; below it the photo is near-neutral
const DOMINANT_MIN_HUE_SHARE = 0.04

function toHsl(r: number, g: number, b: number): [number, number, number] {
	const red = r / 255
	const green = g / 255
	const blue = b / 255
	const max = Math.max(red, green, blue)
	const min = Math.min(red, green, blue)
	const lightness = (max + min) / 2
	if (max === min) return [0, 0, lightness]
	const delta = max - min
	const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min)
	const sector =
		max === red
			? (green - blue) / delta + (green < blue ? 6 : 0)
			: max === green
				? (blue - red) / delta + 2
				: (red - green) / delta + 4
	return [sector * 60, saturation, lightness]
}

// the colour the eye reads as the photo's own, sampled before the watermark so the placeholder and the
// strip reflect the photo, not the mark. The most frequent histogram cell would be the shadows of a
// dark frame, so near-black and near-white pixels are dropped and the remaining ones vote by hue,
// weighted by saturation and by closeness to mid-lightness; the winning hue's weighted mean is the
// colour. A near-neutral photo (black and white) gets the mean of its mid-tones instead
export async function computeDominantColor(masterBytes: Buffer): Promise<string> {
	const { data } = await sharp(masterBytes, { failOn: 'none' })
		.rotate()
		.toColourspace('srgb')
		.resize(DOMINANT_SAMPLE_PX, DOMINANT_SAMPLE_PX, { fit: 'inside' })
		.removeAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true })
	const bins = Array.from({ length: DOMINANT_HUE_BINS }, () => ({ weight: 0, r: 0, g: 0, b: 0 }))
	const mid = { count: 0, r: 0, g: 0, b: 0 }
	const all = { count: 0, r: 0, g: 0, b: 0 }
	for (let index = 0; index < data.length; index += 3) {
		const r = data[index] ?? 0
		const g = data[index + 1] ?? 0
		const b = data[index + 2] ?? 0
		all.count += 1
		all.r += r
		all.g += g
		all.b += b
		const [hue, saturation, lightness] = toHsl(r, g, b)
		if (lightness < DOMINANT_MIN_LIGHTNESS || lightness > DOMINANT_MAX_LIGHTNESS) continue
		mid.count += 1
		mid.r += r
		mid.g += g
		mid.b += b
		if (saturation < DOMINANT_MIN_SATURATION) continue
		const weight = saturation * (1 - Math.abs(lightness - 0.5) * 1.2)
		const bin = bins[Math.floor(hue / (360 / DOMINANT_HUE_BINS)) % DOMINANT_HUE_BINS]
		if (!bin) continue
		bin.weight += weight
		bin.r += r * weight
		bin.g += g * weight
		bin.b += b * weight
	}
	const best = bins.reduce((winner, bin) => (bin.weight > winner.weight ? bin : winner))
	if (best.weight > DOMINANT_MIN_HUE_SHARE * all.count)
		return `#${hex2(best.r / best.weight)}${hex2(best.g / best.weight)}${hex2(best.b / best.weight)}`
	const neutral = mid.count > 0 ? mid : all
	return `#${hex2(neutral.r / neutral.count)}${hex2(neutral.g / neutral.count)}${hex2(neutral.b / neutral.count)}`
}

// every width resizes from the full master, not a smaller rung, so quality does not degrade step by
// step; sharp drops the master's metadata on output
export async function renderDerivative(options: {
	masterBytes: Buffer
	targetWidth: number
	format: ImageFormat
	quality: number
	watermark?: NormalizedWatermark
	watermarkSpec?: WatermarkComposeSpec
}): Promise<{ bytes: Buffer; width: number; height: number }> {
	const resized = await sharp(options.masterBytes, { failOn: 'none' })
		.rotate()
		.toColourspace('srgb')
		// a backstop: ladder widths already never exceed the source width
		.resize({ width: options.targetWidth, withoutEnlargement: true })
		.png()
		.toBuffer({ resolveWithObject: true })

	const width = resized.info.width
	const height = resized.info.height

	let pixels: Buffer = resized.data
	if (options.watermark && options.watermarkSpec) {
		const layout = computeWatermarkLayout(
			width,
			height,
			options.watermark.width,
			options.watermark.height,
			options.watermarkSpec,
		)
		pixels = await composeWatermark(
			pixels,
			options.watermark,
			layout,
			options.watermarkSpec.opacity,
		)
	}

	const bytes = await encodeTo(sharp(pixels, { failOn: 'none' }), options.format, options.quality)
	return { bytes, width, height }
}

// without a rights writer nothing is embedded, so the privacy check is that the file carries no
// metadata block at all
async function withoutRights(bytes: Buffer, label: string): Promise<RightsEmbedding> {
	const meta = await sharp(bytes).metadata()
	const blocks = (['exif', 'xmp', 'iptc'] as const).filter((block) => meta[block] !== undefined)
	if (blocks.length > 0) {
		throw new Error(
			`derivative ${label} carries ${blocks.join(', ')} metadata with no rights writer`,
		)
	}
	return { bytes, rightsEmbedded: false, deniedFieldsPresent: [] }
}

export async function buildPhotoLadder(input: {
	photoId: string
	masterBytes: Buffer
	config: ImageConfig
	resolveWatermark: WatermarkResolver
	writeRights?: RightsWriter
}): Promise<BuiltPhotoLadder> {
	const { photoId, masterBytes, config } = input
	if (!KEBAB_CASE_PATTERN.test(photoId))
		throw new Error(`photo id "${photoId}" is not kebab-case`)
	const masterSha256 = sha256Bytes(masterBytes)
	const source = await loadOriented(masterBytes)
	const plan = planLadderWidths(config, source.width, source.height)
	const dominantColor = await computeDominantColor(masterBytes)
	const profile = config.watermark.profile
	const watermark = await input.resolveWatermark(profile.assetId)
	const watermarkSpec: WatermarkComposeSpec = {
		scale: profile.scale,
		minPx: profile.minPx,
		maxPx: profile.maxPx,
		position: profile.position,
		inset: profile.inset,
		opacity: profile.opacity,
	}
	const derivatives: PhotoManifestEntry['derivatives'] = []
	const files: BuiltFile[] = []
	for (const width of plan.widths) {
		const band = config.ladder.quality.find(
			(candidate) => candidate.upTo === undefined || width <= candidate.upTo,
		)
		if (!band) throw new Error(`no quality band for ${width}px`)
		const marked = width > config.watermark.aboveWidth
		for (const format of [...config.formats].sort()) {
			const rendered = await renderDerivative({
				masterBytes,
				targetWidth: width,
				format,
				quality: band[format],
				...(marked ? { watermark, watermarkSpec } : {}),
			})
			const embedding = input.writeRights
				? await input.writeRights(rendered.bytes, {
						format,
						rights: config.rights,
						deniedFields: config.privacy.deniedFields,
					})
				: await withoutRights(rendered.bytes, `${width}/${format}`)
			if (embedding.deniedFieldsPresent.length > 0) {
				throw new Error(
					`derivative ${width}/${format} retains denied fields: ${embedding.deniedFieldsPresent.join(', ')}`,
				)
			}
			const finalBytes = embedding.bytes
			const meta = await sharp(finalBytes).metadata()
			const validFormat = format === 'avif' ? meta.format === 'heif' : meta.format === 'webp'
			if (!validFormat || meta.width !== rendered.width || meta.height !== rendered.height) {
				throw new Error(`derivative ${width}/${format} changed after rights metadata`)
			}
			const hash = sha256Bytes(finalBytes)
			if (hash === masterSha256) {
				throw new Error(`derivative ${width}/${format} equals the master`)
			}
			const objectKey = ladderObjectKey(photoId, rendered.width, format, hash)
			derivatives.push({
				width: rendered.width,
				height: rendered.height,
				format,
				objectKey,
				sha256: hash,
				byteSize: finalBytes.length,
				rightsEmbedded: embedding.rightsEmbedded,
				privacyChecked: true,
				watermarkProfile: marked ? profile.id : 'none',
			})
			files.push({ objectKey, bytes: finalBytes, sha256: hash, byteSize: finalBytes.length })
		}
	}
	return {
		entry: {
			masterSha256,
			sourceWidth: source.width,
			sourceHeight: source.height,
			orientation: source.orientation,
			dominantColor,
			rightsId: config.rights.imageId,
			derivatives,
		},
		files,
		warnings: plan.warnings,
	}
}
