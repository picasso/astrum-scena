import { loadImageConfig } from '../../../lib/images/build/config.ts'
import type { CliContext } from '../../context.ts'
import { imagesCacheDir } from '../../images/cache-path.ts'
import { openMasters, runImageCommand } from '../../images/commands/image-command.ts'
import { resolveExternalRoots } from '../../images/external-roots.ts'
import { withLock } from '../../images/locking.ts'
import {
	loadPhotoMatches,
	PHOTO_MATCH_STATUSES,
	PHOTO_MATCHES_PATH,
	type PhotoMatches,
} from '../contract.ts'
import { pendingPhotos } from '../pending.ts'
import { readRegistryFile } from '../registry-file.ts'
import { replaceFiles } from '../replace-files.ts'
import { assertFallbackRootGiven, buildRequest, packageName } from '../request.ts'
import { photoTargets, readPhotos } from '../targets.ts'
import { identifyRoot, runIdentifyTool } from '../tool.ts'
import { planTransfer, type Transfer } from '../transfer.ts'

// hands the photos to the matching tool and carries its decisions into the master registry. The
// decisions stay in their file whatever fails after it, so a second run carries them over

const NAME = 'photos identify'

async function decisionsOf(root: string, project: string): Promise<PhotoMatches> {
	const matches = await loadPhotoMatches(root)
	if (matches === undefined)
		throw new Error(`${PHOTO_MATCHES_PATH}: missing; the matching tool wrote no decisions`)
	if (matches.project !== project)
		throw new Error(
			`${PHOTO_MATCHES_PATH}: the decisions are of project "${matches.project}", not "${project}"`,
		)
	return matches
}

async function currentTargets(root: string) {
	const registry = await readRegistryFile(root)
	return { registry, targets: photoTargets(readPhotos(root), registry.lines) }
}

function report(context: CliContext, { counts, undecided, files, publishedSkipped }: Transfer) {
	const decided = PHOTO_MATCH_STATUSES.filter((status) => counts.has(status))
		.map((status) => `${counts.get(status)} ${status}`)
		.join(', ')
	context.out(`${NAME} OK`)
	context.out(`  decisions:     ${decided || 'none'}`)
	context.out(`  undecided:     ${undecided}`)
	context.out(`  files changed: ${files.length}`)
	if (publishedSkipped.length === 0) return
	context.out('  published, but decided to have no master:')
	for (const line of publishedSkipped) context.out(`    ${line}`)
}

export function photosIdentify(context: CliContext): Promise<number> {
	return runImageCommand(context, NAME, async () => {
		const { root } = context
		const roots = resolveExternalRoots(context)
		const toolRoot = await identifyRoot(context)
		const project = (await loadPhotoMatches(root))?.project ?? (await packageName(root))
		const { targets } = await currentTargets(root)
		const masters = await openMasters(context, roots)
		assertFallbackRootGiven(targets, masters)
		const { request, withoutPicture } = await buildRequest({
			root,
			project,
			config: loadImageConfig(root),
			targets,
			masters,
		})
		if (withoutPicture.length > 0) {
			context.out(`${NAME}: no picture to compare, left out:`)
			for (const id of withoutPicture) context.out(`    ${id}`)
		}
		if (request.photos.length === 0) throw new Error('no photo with a picture to compare')

		context.out(`${NAME}: ${request.photos.length} photos handed to the matching tool`)
		const code = await runIdentifyTool(context, toolRoot, request)
		if (code !== 0)
			throw new Error(`the matching tool exited with code ${code}; nothing is changed`)

		const matches = await decisionsOf(root, project)
		// the registry and the photos may have changed while the page of the tool was open
		const transfer = await withLock(imagesCacheDir(root), async () => {
			const planned = await planTransfer({
				context,
				matches,
				...(await currentTargets(root)),
				fallbackRoot: roots.fallbackRoot,
			})
			await replaceFiles(planned.files)
			return planned
		})
		report(context, transfer)
		for (const line of (await pendingPhotos(context)).lines) context.out(line)
		return 0
	})
}
