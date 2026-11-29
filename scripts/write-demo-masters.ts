import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import sharp from 'sharp'

import { endExifTool, writeTags } from '../packages/core/src/cli/images/exiftool.ts'
import { demoMasterFile, exifDateTime, loadDemoMasters } from './lib/demo-masters.ts'
import { siteRootArg } from './lib/site-root.ts'

// rewrites every committed JPEG master of the demo from the full set of frames the owner approved
// (`--frames <dir>`, `.cache/approved-frames` by default, one `<id>.png` for each master of
// `masters/masters.yaml`, never committed) and stamps each with its synthetic capture time and GPS
// point. A missing frame fails the run before any master is written. Run by hand after a frame is
// approved; `pnpm demo:images` reads only the masters it writes

const JPEG_QUALITY = 95

function framesArg(argv: readonly string[] = process.argv.slice(2)): string {
	const index = argv.indexOf('--frames')
	if (index === -1) return '.cache/approved-frames'
	const value = argv[index + 1]
	if (!value || value.startsWith('--')) throw new Error('--frames needs a directory')
	return value
}

async function main(): Promise<void> {
	const siteRoot = path.resolve(siteRootArg())
	const frames = path.resolve(framesArg())
	const { masters } = loadDemoMasters(siteRoot)
	const encoded: { file: string; bytes: Buffer }[] = []
	for (const master of masters) {
		const source = readFileSync(path.join(frames, `${master.id}.png`))
		const { width, height } = await sharp(source).metadata()
		if (width !== master.width || height !== master.height)
			throw new Error(
				`${master.id}: the frame is ${width}×${height}, masters.yaml says ${master.width}×${master.height}`,
			)
		// sharp keeps no metadata of the frame: the writer below adds the only tags the master carries
		const bytes = await sharp(source)
			.toColourspace('srgb')
			.jpeg({ quality: JPEG_QUALITY, chromaSubsampling: '4:4:4', mozjpeg: true })
			.toBuffer()
		encoded.push({ file: demoMasterFile(siteRoot, master.id), bytes })
	}
	try {
		for (const [index, master] of masters.entries()) {
			const { file, bytes } = encoded[index]!
			mkdirSync(path.dirname(file), { recursive: true })
			writeFileSync(file, bytes)
			const { latitude, longitude } = master.gps
			await writeTags(file, {
				DateTimeOriginal: exifDateTime(master.takenAt),
				// exiftool-vendored derives each Ref from the sign of its signed coordinate
				GPSLatitude: latitude,
				GPSLatitudeRef: latitude < 0 ? 'S' : 'N',
				GPSLongitude: longitude,
				GPSLongitudeRef: longitude < 0 ? 'W' : 'E',
			})
		}
	} finally {
		await endExifTool()
	}
	console.log(`write-demo-masters OK: ${masters.length} masters`)
}

await main()
