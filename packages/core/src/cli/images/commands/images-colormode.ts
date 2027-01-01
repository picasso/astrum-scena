import { readFile, rename, writeFile } from 'node:fs/promises'

import { loadImageConfig } from '../../../lib/images/build/config.ts'
import { loadMastersRegistry } from '../../../lib/images/masters-registry.ts'
import { type CliContext, label } from '../../context.ts'
import { type ColorMode, detectColorMode } from '../colormode.ts'
import { type ContentPhoto, contentPhotoIds, readContentPhoto } from '../content-photos.ts'
import { resolveExternalRoots } from '../external-roots.ts'
import { setPhotoColorMode } from '../photo-yaml.ts'
import {
	describeError,
	isNoMasterError,
	masterRequestFromSource,
	resolveMaster,
} from '../source-resolver.ts'
import { openMasters, runImageCommand } from './image-command.ts'

// detects the colorMode of each photo from its master (ADR-0010) and writes it into the photo's YAML
// when the photo has none. A photo without a master is left out and named; every other one is detected
// before any file is written, so a broken record writes nothing

const NAME = 'images colormode'

async function writeAtomic(filePath: string, content: string): Promise<void> {
	const temporaryPath = `${filePath}.tmp`
	await writeFile(temporaryPath, content, 'utf8')
	await rename(temporaryPath, filePath)
}

export function imagesColormode(context: CliContext): Promise<number> {
	return runImageCommand(context, NAME, async () => {
		const { root } = context
		const roots = resolveExternalRoots(context)
		const config = loadImageConfig(root)
		const registry = await loadMastersRegistry(root)

		const masters = await openMasters(context, roots)
		const photos: ContentPhoto[] = []
		const detected: ColorMode[] = []
		const skipped: string[] = []
		for (const id of contentPhotoIds(root)) {
			const photo = readContentPhoto(root, id)
			try {
				const request = masterRequestFromSource(id, photo.data)
				const master = await resolveMaster(request, { masters, registry, config })
				detected.push(await detectColorMode(await readFile(master.masterPath)))
				photos.push(photo)
			} catch (error) {
				if (!isNoMasterError(error)) throw error
				skipped.push(`${id}: ${describeError(error)}`)
			}
		}

		// every file is checked before the first one is written
		const updates = photos.map((photo, index) => ({
			photo,
			mode: detected[index]!,
			...setPhotoColorMode(photo.raw, detected[index]!, label(context, photo.filePath)),
		}))
		const added: string[] = []
		const diverging: string[] = []
		for (const { photo, mode, output, previous } of updates) {
			if (previous === undefined) {
				await writeAtomic(photo.filePath, output)
				added.push(`${photo.id} (${mode})`)
			} else if (previous !== mode) {
				diverging.push(`${photo.id}: kept ${previous}, detected ${mode}`)
			}
		}

		context.out(`${NAME} OK`)
		context.out(`  photos:    ${photos.length}`)
		context.out(`  added:     ${added.length > 0 ? added.join(', ') : 'none'}`)
		context.out(`  unchanged: ${photos.length - added.length}`)
		if (skipped.length > 0) {
			context.out('  no master, left out:')
			for (const line of skipped) context.out(`    ${line}`)
		}
		if (diverging.length > 0) {
			context.out('  warning: colorMode differs from detection (authored override kept):')
			for (const line of diverging) context.out(`    ${line}`)
			context.out('  To re-detect after a master change, delete the field and rerun.')
		}
		return 0
	})
}
