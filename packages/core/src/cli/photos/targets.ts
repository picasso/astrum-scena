import type { SourceIdentity } from '../../lib/content/schemas.ts'
import { isLegacyRegistryRow, type LegacyRegistryRow } from '../../lib/images/masters-registry.ts'
import { type ContentPhoto, contentPhotoIds, readContentPhoto } from '../images/content-photos.ts'
import { photoIdentity } from '../images/source-resolver.ts'
import type { RegistryLine } from './registry-file.ts'

// what the matching tool decides on: the photos of the site, and the migrated masters whose photo is
// not imported yet. The key of each is computed here alone, for the request, the transfer and the
// pending list

export type PhotoTarget = {
	key: string
	// the photo's id; the `legacyId` itself before the import
	id: string
	legacyId?: string
	// empty before the import; several photos only under one `legacyId`
	photos: ContentPhoto[]
	// the identity of a photo without a `legacyId`
	identity?: SourceIdentity
	line?: RegistryLine
}

function onlyRow(lines: readonly RegistryLine[], names: string): RegistryLine | undefined {
	if (lines.length > 1)
		throw new Error(
			`the master registry has ${lines.length} rows for ${names} (lines ${lines
				.map(({ line }) => line)
				.join(', ')}); keep one`,
		)
	return lines[0]
}

// the row with the photo's bytes comes first: its id keeps the name the photo had before a rename
function newMasterRow(
	photo: ContentPhoto,
	identity: SourceIdentity,
	lines: readonly RegistryLine[],
): RegistryLine | undefined {
	const own = lines.filter(({ row }) => !isLegacyRegistryRow(row))
	return (
		(identity.sha256 === undefined
			? undefined
			: onlyRow(
					own.filter(({ row }) => row.masterSha256 === identity.sha256),
					`the sha256 of photo "${photo.id}"`,
				)) ??
		onlyRow(
			own.filter(({ row }) => row.id === photo.id),
			`photo "${photo.id}"`,
		)
	)
}

export function photoTargets(
	photos: readonly ContentPhoto[],
	lines: readonly RegistryLine[],
): PhotoTarget[] {
	const legacyRows = Map.groupBy(
		lines.filter(({ row }) => isLegacyRegistryRow(row)),
		({ row }) => (row as LegacyRegistryRow).legacyId,
	)
	const legacyTarget = (legacyId: string, id: string): PhotoTarget => {
		const line = onlyRow(legacyRows.get(legacyId) ?? [], `legacyId "${legacyId}"`)
		return { key: legacyId, id, legacyId, photos: [], ...(line ? { line } : {}) }
	}

	const targets = new Map<string, PhotoTarget>()
	const add = (target: PhotoTarget): void => {
		const other = targets.get(target.key)
		if (other)
			throw new Error(
				`photos "${other.id}" and "${target.id}" share the key "${target.key}": both point at one row of the master registry; give each a master of its own`,
			)
		targets.set(target.key, target)
	}
	for (const photo of photos) {
		const identity = photoIdentity(photo.id, photo.data)
		const { legacyId } = identity
		if (legacyId === undefined) {
			const line = newMasterRow(photo, identity, lines)
			const key = `photo:${String(line?.row.id ?? photo.id)}`
			add({ key, id: photo.id, photos: [photo], identity, ...(line ? { line } : {}) })
			continue
		}
		const shared = targets.get(legacyId)
		if (shared?.legacyId === legacyId) {
			shared.photos.push(photo)
			continue
		}
		const target = legacyTarget(legacyId, photo.id)
		target.photos.push(photo)
		add(target)
	}
	for (const legacyId of legacyRows.keys())
		if (targets.get(legacyId)?.legacyId !== legacyId) add(legacyTarget(legacyId, legacyId))
	return [...targets.values()]
}

export const readPhotos = (root: string): ContentPhoto[] =>
	contentPhotoIds(root).map((id) => readContentPhoto(root, id))
