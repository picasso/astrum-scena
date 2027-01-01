import type { MediaConfig, SourceConfig } from './source-config-schema.ts'
import type { LegacyPhoto, LegacyTaxonomy, LegacyTermRef } from './wordpress/normalize.ts'

// the media library adapters: the folder taxonomy of each plugin, its rule of a private folder and the
// gallery attributes that name its folders. The plugin taxonomies are named here alone

const FOLDER_TAXONOMY: Record<MediaConfig['adapter'], string> = {
	'zu-media': 'zumedia-folders',
	'wp-media-folder': 'wpmf-category',
}

// a termmeta value WordPress plugins store for a false flag
const FALSE_FLAGS = new Set(['', '0', 'false', 'no', 'off'])

// the taxonomy of the media folders: the config's, else the plugin's; none without `media`
export function folderTaxonomy(config: Pick<SourceConfig, 'media'>): string | undefined {
	const { media } = config
	return media === undefined ? undefined : (media.taxonomy ?? FOLDER_TAXONOMY[media.adapter])
}

export type GalleryFolders = {
	attachmentIds: number[]
	folderIds: number[]
	// a gallery of random photos from every folder, which no folder list describes
	dynamic: boolean
}

const positiveIds = (values: string[]): number[] =>
	values.map(Number).filter((id) => Number.isInteger(id) && id > 0)

const listOf = (value: string | undefined): string[] =>
	(value ?? '')
		.split(',')
		.map((item) => item.trim())
		.filter(Boolean)

// the attachments and folders a gallery shortcode names, in every syntax of both plugins whatever the
// adapter: `ids` of attachments and `ids="folder:N"`, `albums` and `randset` of the zu theme, and
// `wpmf_folder_id` of WP Media Folder; `randset="true"` takes every folder
export function galleryFolders(attributes: Readonly<Record<string, string>>): GalleryFolders {
	const ids = listOf(attributes.ids)
	const randset = listOf(attributes.randset)
	const dynamic = randset.some((value) => value.toLowerCase() === 'true')
	const folderIds = [
		...positiveIds(
			ids
				.filter((item) => /^folder:/i.test(item))
				.map((item) => item.slice('folder:'.length)),
		),
		...positiveIds(listOf(attributes.albums)),
		...positiveIds(randset.filter((value) => value.toLowerCase() !== 'true')),
		...positiveIds(listOf(attributes.wpmf_folder_id)),
	]
	return {
		attachmentIds: positiveIds(ids.filter((item) => !/^folder:/i.test(item))),
		folderIds: [...new Set(folderIds)],
		dynamic,
	}
}

// the rule of a private media folder: its name matches `privatePattern`, a zu-media folder may also be
// locked by its termmeta `lock`, and with `inheritPrivacy` a folder under a private one is private too.
// None without `media`, or when nothing of the adapter can make a folder private
export function privateFolderMatcher(
	config: Pick<SourceConfig, 'media'>,
	taxonomies: readonly LegacyTaxonomy[],
): ((term: LegacyTermRef) => boolean) | undefined {
	const { media } = config
	const taxonomy = folderTaxonomy(config)
	if (media === undefined || taxonomy === undefined) return undefined
	const hasLock = media.adapter === 'zu-media'
	if (!hasLock && media.privatePattern === undefined) return undefined
	const pattern =
		media.privatePattern === undefined ? undefined : new RegExp(media.privatePattern, 'i')
	const folders = new Map(
		taxonomies.filter((term) => term.taxonomy === taxonomy).map((term) => [term.id, term]),
	)
	const isLocked = (id: number): boolean =>
		hasLock &&
		(folders.get(id)?.meta.lock ?? []).some(
			(value) => !FALSE_FLAGS.has(value.trim().toLowerCase()),
		)
	const isOwnPrivate = (id: number, names: readonly string[]): boolean =>
		isLocked(id) || (pattern !== undefined && names.some((name) => pattern.test(name)))
	const hasPrivateAncestor = (id: number): boolean => {
		const seen = new Set([id])
		let parentId = folders.get(id)?.parentId ?? 0
		while (parentId > 0 && !seen.has(parentId)) {
			const parent = folders.get(parentId)
			if (!parent) return false
			if (isOwnPrivate(parentId, Object.values(parent.name.value))) return true
			seen.add(parentId)
			parentId = parent.parentId
		}
		return false
	}
	return (term) =>
		term.taxonomy === taxonomy &&
		(isOwnPrivate(term.id, [term.name]) ||
			(media.inheritPrivacy === true && hasPrivateAncestor(term.id)))
}

// the photos a gallery of every folder draws from, by ID: those of the media library folders, without
// any photo a private folder holds, and without a repeated upload (`duplicateOf`, by legacy ID) whose
// main photo one holds, since the main photo is what the site shows; none without `media`
export function everyFolderPhotoIds(
	config: Pick<SourceConfig, 'media'>,
	corpus: { photos: readonly LegacyPhoto[]; taxonomies: readonly LegacyTaxonomy[] },
	duplicateOf: ReadonlyMap<string, string>,
): number[] {
	const taxonomy = folderTaxonomy(config)
	if (taxonomy === undefined) return []
	const isPrivate = privateFolderMatcher(config, corpus.taxonomies)
	const held = new Set(
		corpus.photos
			.filter(({ terms }) => terms.some((term) => isPrivate?.(term)))
			.map((photo) => photo.legacyId),
	)
	return corpus.photos
		.filter(
			({ legacyId, terms }) =>
				terms.some((term) => term.taxonomy === taxonomy) &&
				!held.has(legacyId) &&
				!held.has(duplicateOf.get(legacyId) ?? legacyId),
		)
		.map((photo) => photo.wordpressId)
		.sort((left, right) => left - right)
}
