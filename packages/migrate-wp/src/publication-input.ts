import {
	type ContentEntry,
	type ContentSnapshot,
	isoDateSchema,
	kebabIdSchema,
	type Locale,
	localizedText,
} from '@picasso-ai/astrum-scena/migration'
import { z } from 'astro/zod'

import { isUntranslated, type SiteLanguages, translatedLocales } from './language.ts'
import {
	type AlbumData,
	albumSchema,
	type ImportSite,
	type PhotoData,
	photoSchema,
} from './site.ts'

// versioned publication input for one album: owner-approved editorial (title, description,
// colorMode, publishedAt, optional caption) from `publication-input.yaml` of the migration data.
// Membership (photoIds, order, placeId, capturedAt, tags) belongs to the mapped snapshot; the overlay
// never changes it, never changes a status (that comes from the decisions' publication intent) and
// only checks category and coverId for drift

const publicationPhotoSchemaFor = (locales: readonly Locale[]) =>
	z
		.object({
			id: kebabIdSchema,
			title: localizedText(locales),
			description: localizedText(locales),
			caption: localizedText(locales).optional(),
			colorMode: z.enum(['color', 'black-and-white']),
			publishedAt: isoDateSchema,
		})
		.strict()

const publicationAlbumSchemaFor = (locales: readonly Locale[]) =>
	z
		.object({
			id: kebabIdSchema,
			// one of the site's categories; it must equal the mapped album's
			category: z.string().min(1),
			coverId: kebabIdSchema,
			title: localizedText(locales),
			description: localizedText(locales),
		})
		.strict()

export const publicationInputSchemaFor = (locales: readonly Locale[]) =>
	z
		.object({
			version: z.literal(1),
			// image batch activation date (ADR-0010): the computed `publishedAt` for auto-published
			// photos without an authored or legacy date
			activationDate: isoDateSchema.optional(),
			album: publicationAlbumSchemaFor(locales),
			photos: z.array(publicationPhotoSchemaFor(locales)).min(1),
		})
		.strict()
		.superRefine((value, context) => {
			const ids = value.photos.map((photo) => photo.id)
			if (new Set(ids).size !== ids.length) {
				context.addIssue({
					code: 'custom',
					message: 'Publication photo IDs must be unique',
					path: ['photos'],
				})
			}
			if (!ids.includes(value.album.coverId)) {
				context.addIssue({
					code: 'custom',
					message: 'Publication coverId must be present in photos',
					path: ['album', 'coverId'],
				})
			}
		})

type AuthoredInput = z.infer<ReturnType<typeof publicationInputSchemaFor>>
// the editorial of the album and its photos comes whole or not at all
export type PublicationInput = Omit<AuthoredInput, 'album' | 'photos'> &
	Partial<Pick<AuthoredInput, 'album' | 'photos'>>

// a file without the editorial of an album sets the activation date alone
const activationOnlySchema = z
	.object({ version: z.literal(1), activationDate: isoDateSchema.optional() })
	.strict()
const hasEditorial = (value: unknown): boolean =>
	typeof value !== 'object' || value === null || 'album' in value || 'photos' in value

export function parsePublicationInput(
	value: unknown,
	locales: readonly Locale[],
): PublicationInput {
	const schema = hasEditorial(value) ? publicationInputSchemaFor(locales) : activationOnlySchema
	return schema.parse(value)
}

export function applyPublicationInput(
	snapshot: ContentSnapshot,
	input: PublicationInput,
	site: ImportSite,
): ContentSnapshot {
	const { album: authored, photos: authoredPhotos = [] } = input
	if (!authored) return snapshot
	const album = snapshot.albums.find((entry) => entry.id === authored.id)
	if (!album) {
		throw new Error(`publication input references unknown album "${authored.id}"`)
	}
	if (album.data.category !== authored.category) {
		throw new Error(
			`publication input category "${authored.category}" disagrees with mapped album category "${album.data.category}" for "${authored.id}"`,
		)
	}
	if (album.data.coverId !== authored.coverId) {
		throw new Error(
			`publication input coverId "${authored.coverId}" disagrees with mapped coverId "${album.data.coverId}" for "${authored.id}"`,
		)
	}

	// the input must cover album.photoIds exactly: otherwise a published album would reference an
	// unedited draft photo, or editorial would land on a photo outside the album
	const members = new Set(album.data.photoIds)
	const inputIds = new Set(authoredPhotos.map((photo) => photo.id))
	const missing = album.data.photoIds.filter((id) => !inputIds.has(id))
	if (missing.length > 0) {
		throw new Error(
			`publication input is missing editorial for album "${authored.id}" members: ${missing.join(', ')}`,
		)
	}
	const extra = authoredPhotos.map((photo) => photo.id).filter((id) => !members.has(id))
	if (extra.length > 0) {
		throw new Error(
			`publication input includes photos outside album "${authored.id}": ${extra.join(', ')}`,
		)
	}

	const overlayById = new Map(authoredPhotos.map((photo) => [photo.id, photo]))
	const photoById = new Map(snapshot.photos.map((photo) => [photo.id, photo]))
	for (const id of album.data.photoIds) {
		if (!photoById.has(id)) {
			throw new Error(
				`publication input references photo "${id}" absent from content snapshot`,
			)
		}
	}

	const photos: ContentEntry<PhotoData>[] = snapshot.photos.map((photo) => {
		const overlay = overlayById.get(photo.id)
		if (!overlay) return photo
		return {
			id: photo.id,
			data: photoSchema(site).parse({
				...photo.data,
				title: overlay.title,
				description: overlay.description,
				...(overlay.caption ? { caption: overlay.caption } : {}),
				publishedAt: overlay.publishedAt,
				colorMode: overlay.colorMode,
			}),
		}
	})

	const albums: ContentEntry<AlbumData>[] = snapshot.albums.map((entry) => {
		if (entry.id !== album.id) return entry
		return {
			id: entry.id,
			data: albumSchema(site).parse({
				...entry.data,
				title: authored.title,
				description: authored.description,
			}),
		}
	})

	return { ...snapshot, albums, photos }
}

// keeps TODO(owner), a forgotten legacy placeholder or lorem ipsum out of published content; the
// markers of the site's own unfinished copy come from its migration source config
const PLACEHOLDER_MARKERS: RegExp[] = [/\btodo\b/i, /\bTBD\b/i, /lorem ipsum/i, /\bplaceholder\b/i]

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// what the publish gate checks texts against: the site's locales and the placeholder markers of its
// source
export type PublishGate = {
	site: SiteLanguages
	markers: RegExp[]
}

export const publishGate = (
	site: SiteLanguages,
	placeholderMarkers: readonly string[],
): PublishGate => ({
	site,
	markers: [
		...PLACEHOLDER_MARKERS,
		...placeholderMarkers.map((marker) => new RegExp(escapeRegExp(marker), 'i')),
	],
})

export class PublicationGateError extends Error {
	readonly issues: string[]

	constructor(issues: string[]) {
		super(`Publication gate failed:\n${issues.map((issue) => `- ${issue}`).join('\n')}`)
		this.name = 'PublicationGateError'
		this.issues = issues
	}
}

type LocalizedValue = Partial<Record<Locale, string>>

function checkPlaceholders(
	issues: string[],
	label: string,
	locale: Locale,
	value: string,
	gate: PublishGate,
): void {
	const marker = gate.markers.find((pattern) => pattern.test(value))
	if (marker) issues.push(`${label}.${locale} contains a placeholder marker (${marker.source})`)
}

function checkTranslated(
	issues: string[],
	label: string,
	text: LocalizedValue,
	gate: PublishGate,
): void {
	const { referenceLocale } = gate.site
	for (const locale of translatedLocales(gate.site)) {
		const value = text[locale] ?? ''
		if (
			value.trim() &&
			isUntranslated(value, text[referenceLocale] ?? '', referenceLocale, locale)
		)
			issues.push(
				`${label}.${locale} still holds ${referenceLocale} text; a translation is required`,
			)
	}
}

function checkLocalized(
	issues: string[],
	label: string,
	text: LocalizedValue,
	gate: PublishGate,
): void {
	for (const locale of [...gate.site.locales].sort()) {
		const value = text[locale] ?? ''
		if (!value.trim()) {
			issues.push(`${label}.${locale} is empty`)
			continue
		}
		checkPlaceholders(issues, label, locale, value, gate)
	}
	checkTranslated(issues, label, text, gate)
}

function checkLocalizedIfPresent(
	issues: string[],
	label: string,
	text: LocalizedValue | undefined,
	gate: PublishGate,
): void {
	if (!text) return
	for (const locale of [...gate.site.locales].sort()) {
		const value = text[locale]
		if (!value || !value.trim()) continue
		checkPlaceholders(issues, label, locale, value, gate)
	}
	checkTranslated(issues, label, text, gate)
}

// working-mode gate (ADR-0010, ADR-0012): publishing needs no prose, only a localized album title,
// since a series page without a name is meaningless; present text is still checked for placeholders
// and untranslated reference text. A published album is built without its draft photos, so their texts
// are not checked; those of a draft album are. alt and caption stay out of it (ADR-0009), `publishedAt` is enforced by the
// schema, `colorMode` is auto-detected, and image coverage is `assertPublishedMediaCovered`
export function runPublishGate(
	album: ContentEntry<AlbumData>,
	memberPhotos: ContentEntry<PhotoData>[],
	gate: PublishGate,
): void {
	const issues: string[] = []
	checkLocalized(issues, `album "${album.id}" title`, album.data.title, gate)
	checkLocalizedIfPresent(issues, `album "${album.id}" description`, album.data.description, gate)
	const isBuilt = (photo: ContentEntry<PhotoData>) =>
		album.data.status !== 'published' || photo.data.status === 'published'
	for (const photo of memberPhotos.filter(isBuilt)) collectPhotoPublishIssues(issues, photo, gate)
	if (issues.length > 0) throw new PublicationGateError(issues)
}

// shared with the check of standalone published photos that belong to no published album
export function collectPhotoPublishIssues(
	issues: string[],
	photo: ContentEntry<PhotoData>,
	gate: PublishGate,
): void {
	checkLocalizedIfPresent(issues, `photo "${photo.id}" title`, photo.data.title, gate)
	checkLocalizedIfPresent(issues, `photo "${photo.id}" description`, photo.data.description, gate)
}
