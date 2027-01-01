import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { KEBAB_CASE_PATTERN } from '../../../config/kebab-case.ts'
import { loadPlacesConfig } from '../../../lib/content/files.ts'
import { computeConfigDigest, loadImageConfig } from '../../../lib/images/build/config.ts'
import { buildPhotoLadder } from '../../../lib/images/build/engine.ts'
import { createWatermarkResolver } from '../../../lib/images/build/watermark-source.ts'
import { type Manifest, parseManifestV3, serializeManifest } from '../../../lib/images/manifest.ts'
import { loadMastersRegistry } from '../../../lib/images/masters-registry.ts'
import {
	IMAGE_RELEASES_RELATIVE_PATH,
	releaseDirPath,
	releaseManifestPath,
} from '../../../lib/images/release.ts'
import { type CliContext, flagOption, stringOption } from '../../context.ts'
import { pendingPhotos } from '../../photos/pending.ts'
import { assertCacheWithinRoot, imagesCacheDir } from '../cache-path.ts'
import { contentPhotoIds, photoPlaceId, readContentPhoto } from '../content-photos.ts'
import { resolveExternalRoots } from '../external-roots.ts'
import { gpsPlaceWarning, proposePlaceId } from '../gps-place.ts'
import { withLock } from '../locking.ts'
import { createRightsWriter, readMasterGps } from '../metadata.ts'
import { loadPlaceGpsBounds } from '../place-gps-bounds.ts'
import { swapRelease } from '../release-fs.ts'
import { IDENTIFY_COMMAND, type PhotoPlan, planRelease } from '../release-plan.ts'
import type { MasterStore } from '../source-resolver.ts'
import { validateCandidateRelease } from '../validate-candidate.ts'
import { openMasters, releaseOption, runImageCommand } from './image-command.ts'

// cuts a candidate release (the manifest and the derivatives with their XMP rights) into the ignored
// `.cache/images/releases/<id>/` and never touches the release descriptor; `images activate` does.
// Without `--photos` every photo of the content is built, without `--release` the id is the UTC time.
// Only what changed since the active release is encoded, unless `--rebuild` is given

const NAME = 'images build'

// `20261115-142600`: sortable and kebab-case
export const timestampReleaseId = (now: Date): string =>
	now
		.toISOString()
		.replace(/\.\d+Z$/, '')
		.replace(/[-:]/g, '')
		.replace('T', '-')

function photoIdsOption(context: CliContext): string[] | undefined {
	const value = stringOption(context, '--photos')
	if (value === undefined) return undefined
	const ids = value
		.split(',')
		.map((id) => id.trim())
		.filter(Boolean)
	if (ids.length === 0) throw new Error('--photos names no photo')
	return ids
}

function assertPhotoIds(ids: readonly string[]): void {
	if (ids.length === 0) throw new Error('the site has no photos to build')
	const seen = new Set<string>()
	for (const id of ids) {
		if (!KEBAB_CASE_PATTERN.test(id))
			throw new Error(`invalid photo id "${id}" (expected a kebab-case id)`)
		if (seen.has(id)) throw new Error(`duplicate photo id "${id}"`)
		seen.add(id)
	}
}

// the photos without a master now, by what the release did with them
function withoutMasterLines(plans: readonly PhotoPlan[]): string[] {
	const kept: string[] = []
	const skipped: string[] = []
	for (const plan of plans) {
		if (plan.action === 'keep') kept.push(`    ${plan.photo.id}: ${plan.reason}`)
		else if (plan.action === 'skip') skipped.push(`    ${plan.photo.id}: ${plan.reason}`)
	}
	const group = (title: string, lines: string[]) => (lines.length > 0 ? [title, ...lines] : [])
	return [
		...group('  kept from the active release, the master changed or is gone:', kept),
		...group('  drafts left out, no master:', skipped),
	]
}

export function imagesBuild(context: CliContext): Promise<number> {
	return runImageCommand(context, NAME, async () => {
		const { root } = context
		const roots = resolveExternalRoots(context)
		const releaseId = releaseOption(context) ?? timestampReleaseId(new Date())
		const photoIds = photoIdsOption(context) ?? contentPhotoIds(root)
		assertPhotoIds(photoIds)

		const config = loadImageConfig(root)
		const bounds = await loadPlaceGpsBounds(root)
		const places = bounds === undefined ? [] : await loadPlacesConfig(root)
		const resolveWatermark = createWatermarkResolver({ config, siteRoot: root })

		const releaseDir = releaseDirPath(root, releaseId)
		const stagingDir = releaseDirPath(root, `.staging-${releaseId}`)
		const backupDir = releaseDirPath(root, `.backup-${releaseId}`)
		const photos: Manifest['photos'] = {}
		const warnings: string[] = []
		let plans: PhotoPlan[] = []
		let masters: MasterStore | undefined

		// a concurrent build or sync fails fast, and an abandoned lease is recoverable
		await withLock(imagesCacheDir(root), async () => {
			for (const dir of [releaseDir, stagingDir, backupDir])
				await assertCacheWithinRoot(dir, root)
			const registry = await loadMastersRegistry(root)
			masters = await openMasters(context, roots)
			plans = await planRelease({
				root,
				config,
				photos: photoIds.map((id) => readContentPhoto(root, id)),
				registry,
				masters,
				rebuild: flagOption(context, '--rebuild'),
			})
			await rm(stagingDir, { recursive: true, force: true })
			await mkdir(stagingDir, { recursive: true })
			const writeRights = createRightsWriter(stagingDir)
			const stagedPath = async (objectKey: string) => {
				const target = path.join(stagingDir, objectKey)
				await mkdir(path.dirname(target), { recursive: true })
				return target
			}

			for (const plan of plans) {
				if (plan.action === 'skip') continue
				const { photo } = plan
				if (plan.action !== 'keep') {
					const gps = bounds && (await readMasterGps(plan.master.masterPath))
					const placeId = photoPlaceId(photo)
					const warning =
						gps &&
						gpsPlaceWarning(
							proposePlaceId(gps, bounds, places, { approvedPlaceId: placeId }),
							placeId,
						)
					for (const text of [...(warning ? [warning] : []), ...plan.master.warnings])
						warnings.push(`${photo.id}: ${text}`)
				}
				if (plan.action !== 'encode') {
					for (const { objectKey, source } of plan.files)
						await copyFile(source, await stagedPath(objectKey))
					photos[photo.id] = plan.entry
					continue
				}
				const built = await buildPhotoLadder({
					photoId: photo.id,
					masterBytes: await readFile(plan.master.masterPath),
					config,
					resolveWatermark,
					writeRights,
				})
				if (built.entry.masterSha256 !== plan.master.masterSha256)
					throw new Error(`${photo.id}: the master changed while the release was cut`)
				for (const file of built.files)
					await writeFile(await stagedPath(file.objectKey), file.bytes)
				photos[photo.id] = built.entry
			}

			const manifest = parseManifestV3({
				schemaVersion: 3,
				configDigest: computeConfigDigest(config),
				photos,
			})
			// on the final manifest too, to catch drift between the input checks and the emitter
			validateCandidateRelease(manifest)
			await writeFile(releaseManifestPath(stagingDir), serializeManifest(manifest), 'utf8')
			// the previous release is restored from its backup if the swap fails
			await swapRelease(stagingDir, releaseDir, backupDir)
		})

		const encoded = plans.filter(({ action }) => action === 'encode').length
		const entries = Object.values(photos)
		const derivativeCount = entries.reduce((sum, entry) => sum + entry.derivatives.length, 0)
		context.out(`${NAME} OK`)
		context.out(`  release:     ${releaseId}`)
		context.out(`  photos:      ${entries.length}`)
		context.out(`  encoded:     ${encoded}`)
		context.out(`  unchanged:   ${entries.length - encoded}`)
		context.out(`  derivatives: ${derivativeCount}`)
		context.out(`  output:      ${IMAGE_RELEASES_RELATIVE_PATH}/${releaseId}/`)
		const waiting = [
			...withoutMasterLines(plans),
			...(await pendingPhotos(context, masters)).lines,
		]
		for (const line of waiting) context.out(line)
		if (waiting.length > 0) context.out(`  run ${IDENTIFY_COMMAND} to match their masters`)
		for (const warning of warnings) context.out(`  warning:     ${warning}`)
		return 0
	})
}
