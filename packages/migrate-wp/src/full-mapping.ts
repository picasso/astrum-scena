import {
	kebabIdSchema,
	partialCapturedAtSchema,
	validateContentSnapshot,
} from '@picasso-ai/astrum-scena/migration'
import { z } from 'astro/zod'

import type { ContentDecisions } from './decisions.ts'
import {
	albumPhotoIds,
	buildImportCandidate,
	type ContentImportMapping,
	type ImportCandidate,
	type ImportedDocument,
	type ImportRules,
	parseDocumentData,
	serializeLegacyMarkdown,
} from './importer.ts'
import { isUntranslated, type SiteLanguages, translatedLocales } from './language.ts'
import type { NormalizedCorpus } from './legacy-corpus.ts'
import { privateFolderMatcher } from './media.ts'
import type { ImportSite, SiteTaxonomy } from './site.ts'
import type { SourceConfig } from './source-config.ts'
import type { TaxonomyAliases } from './taxonomy-aliases.ts'
import { type Translations, verifyTranslation } from './translations.ts'
import type { LegacyContent } from './wordpress/normalize.ts'

type ArticleMapping = ContentImportMapping['documents']['articles'][number]
type PageMapping = ContentImportMapping['documents']['pages'][number]

// the import mapping is derived from the decision contract, the normalized corpus and the shared
// taxonomy tables. Portfolio entities come out draft (`checkFullCandidate` in import-modes.ts publishes
// them later); documents take their status from the contract. Only album `category` and the photo
// editorial fields cannot be derived from legacy data, so they come from `album-editorial.yaml` and
// `photo-editorial.yaml` of the migration data; an album without an editorial category takes the
// default category of its root in the migration source config

export const albumEditorialSchema = z
	.object({
		version: z.literal(1),
		albums: z
			// a category of the site, which the album schema checks
			.array(z.object({ id: kebabIdSchema, category: z.string().min(1) }).strict())
			.min(1),
	})
	.strict()
	.superRefine((value, context) => {
		const ids = value.albums.map((album) => album.id)
		if (new Set(ids).size !== ids.length) {
			context.addIssue({
				code: 'custom',
				message: 'Album editorial IDs must be unique',
				path: ['albums'],
			})
		}
	})

export type AlbumEditorial = z.infer<typeof albumEditorialSchema>

export function parseAlbumEditorial(value: unknown): AlbumEditorial {
	return albumEditorialSchema.parse(value)
}

// photo fields no legacy source provides: an owner-approved partial `capturedAt` and a `placeId`
// override for a photo without a legacy location term. Covers a subset of the corpus

export const photoEditorialSchema = z
	.object({
		version: z.literal(1),
		photos: z
			.array(
				z
					.object({
						id: kebabIdSchema,
						capturedAt: partialCapturedAtSchema.optional(),
						placeId: kebabIdSchema.optional(),
					})
					.strict()
					.superRefine((value, context) => {
						if (!value.capturedAt && !value.placeId) {
							context.addIssue({
								code: 'custom',
								message: 'photo editorial entry must set capturedAt and/or placeId',
								path: ['id'],
							})
						}
					}),
			)
			.min(1),
	})
	.strict()
	.superRefine((value, context) => {
		const ids = value.photos.map((photo) => photo.id)
		if (new Set(ids).size !== ids.length) {
			context.addIssue({
				code: 'custom',
				message: 'Photo editorial IDs must be unique',
				path: ['photos'],
			})
		}
	})

export type PhotoEditorial = z.infer<typeof photoEditorialSchema>

export function parsePhotoEditorial(value: unknown): PhotoEditorial {
	return photoEditorialSchema.parse(value)
}

function legacyNumber(legacyId: string): number {
	const value = Number(legacyId.split(':').at(-1))
	if (!Number.isInteger(value)) throw new Error(`Cannot parse legacy number from "${legacyId}"`)
	return value
}

// what the mapping takes from the migration source config
export type MappingRules = Pick<SourceConfig, 'anchors' | 'media' | 'postFormats' | 'roots'>

const STANDARD_FORMAT = 'standard'

// the articles whose post format `postFormats` skips, with their format; an article of a format the
// config does not name fails before anything is imported, so no post is turned into an article unasked
export function skippedArticleFormats(
	corpus: Pick<NormalizedCorpus, 'articles'>,
	rules: Pick<SourceConfig, 'postFormats'>,
): Map<string, string> {
	const skipped = new Map<string, string>()
	const unknown: string[] = []
	for (const article of corpus.articles) {
		const format = article.format ?? STANDARD_FORMAT
		if (format === STANDARD_FORMAT) continue
		const rule = Object.hasOwn(rules.postFormats, format)
			? rules.postFormats[format]
			: undefined
		if (rule === undefined) unknown.push(`${article.legacyId} (${format})`)
		else if (rule === 'skip') skipped.set(article.legacyId, format)
	}
	if (unknown.length > 0)
		throw new Error(
			`Post formats missing from postFormats of the migration source config, which names each as article or skip: ${unknown.join(', ')}`,
		)
	return skipped
}

// a published document whose legacy translated body is still reference text must omit it, otherwise
// the publish gate in `importDocuments` throws; drafts keep the untranslated body
function untranslatedBodies(source: LegacyContent, site: SiteLanguages): string[] {
	const body = (locale: string): string =>
		serializeLegacyMarkdown(source.content.value[locale] ?? '', {
			title: source.title.value[locale] ?? '',
		})
	const reference = body(site.referenceLocale)
	return translatedLocales(site).filter((locale) =>
		isUntranslated(body(locale), reference, site.referenceLocale, locale),
	)
}

const omittedBodies = (source: LegacyContent, site: SiteLanguages) => {
	const locales = untranslatedBodies(source, site)
	return locales.length > 0 ? { omittedBodies: locales } : {}
}

// a published article the owner sends to translation omits every translated body, whatever its
// script, until `applyApprovedTranslations` puts the approved one in; another keeps a translated body
// unless it is still reference text
function omittedArticleBodies(
	decision: ContentDecisions['articles'][number],
	source: LegacyContent,
	site: SiteLanguages,
) {
	if (decision.translationAction !== 'translate') return omittedBodies(source, site)
	const locales = translatedLocales(site)
	return locales.length > 0 ? { omittedBodies: locales } : {}
}

// the About photos restored by the owner, each with its anchor in every locale that places it
function aboutRestores(decisions: ContentDecisions): NonNullable<PageMapping['restores']> {
	return [...decisions.aboutMedia.galleries, ...decisions.aboutMedia.inProse].flatMap((ref) => {
		if (ref.disposition !== 'restore' || ref.canonicalPhotoId === undefined) return []
		const placement = Object.fromEntries(
			Object.entries(ref.placement ?? {}).filter(
				(entry): entry is [string, string] => entry[1] !== undefined,
			),
		)
		return [
			{
				photoId: ref.canonicalPhotoId,
				...(ref.legacyAttachmentId === undefined
					? {}
					: { attachmentId: ref.legacyAttachmentId }),
				placement,
			},
		]
	})
}

// fail-closed: every document decision is classified explicitly, so an unhandled shape throws
// instead of silently dropping a document
function buildDocuments(
	decisions: ContentDecisions,
	corpus: NormalizedCorpus,
	site: SiteLanguages,
	skipped: ReadonlyMap<string, string>,
): ContentImportMapping['documents'] {
	const articleByLegacyId = new Map(corpus.articles.map((entry) => [entry.legacyId, entry]))
	const pageByLegacyId = new Map(corpus.pages.map((entry) => [entry.legacyId, entry]))
	const articles: ArticleMapping[] = []
	const pages: PageMapping[] = []

	for (const decision of decisions.articles) {
		if (decision.action === 'exclude' || skipped.has(decision.legacyId)) continue
		const source = articleByLegacyId.get(decision.legacyId)
		if (!source) throw new Error(`Decision article "${decision.legacyId}" absent from corpus`)
		const canonical = decision.canonical
		if (!canonical) {
			throw new Error(
				`Article decision "${decision.legacyId}" (${decision.action}) requires a canonical target`,
			)
		}
		const published = decision.publicationIntent === 'published'
		const omitted = published ? omittedArticleBodies(decision, source, site) : {}
		if (decision.action === 'import' && canonical.collection === 'articles') {
			articles.push({
				legacyId: decision.legacyId,
				translationKey: canonical.id,
				slug: canonical.id,
				...(published
					? { status: 'published' as const, publishedAt: source.date.slice(0, 10) }
					: {}),
				...omitted,
			})
			continue
		}
		if (decision.action === 'transform' && canonical.collection === 'courses') {
			pages.push({
				legacyId: decision.legacyId,
				sourceType: 'article' as const,
				kind: 'course' as const,
				translationKey: canonical.id,
				slug: canonical.id,
				...(published ? { status: 'published' as const } : {}),
				...omitted,
			})
			continue
		}
		throw new Error(
			`Unhandled article decision "${decision.legacyId}": ${decision.action} → ${canonical.collection}`,
		)
	}

	const restores = aboutRestores(decisions)
	const aboutLegacyId = decisions.aboutMedia.legacyId
	for (const decision of decisions.pages) {
		if (decision.action === 'exclude') {
			if (decision.legacyId === aboutLegacyId && restores.length > 0)
				throw new Error(
					`About page "${aboutLegacyId}" is excluded, so its restored photos have no page`,
				)
			continue
		}
		const canonical = decision.canonical
		if (decision.action !== 'import' || canonical?.collection !== 'pages') {
			throw new Error(
				`Unhandled page decision "${decision.legacyId}": ${decision.action} → ${canonical?.collection ?? 'none'}`,
			)
		}
		const source = pageByLegacyId.get(decision.legacyId)
		if (!source) throw new Error(`Decision page "${decision.legacyId}" absent from corpus`)
		const published = decision.publicationIntent === 'published'
		pages.push({
			legacyId: decision.legacyId,
			translationKey: canonical.id,
			slug: canonical.id,
			...(published ? { status: 'published' as const } : {}),
			...(published ? omittedBodies(source, site) : {}),
			...(decision.legacyId === aboutLegacyId && restores.length > 0 ? { restores } : {}),
		})
	}

	articles.sort((left, right) => left.translationKey.localeCompare(right.translationKey))
	pages.sort((left, right) => left.translationKey.localeCompare(right.translationKey))
	return { articles, pages }
}

export type FullMappingInputs = {
	decisions: ContentDecisions
	corpus: NormalizedCorpus
	albumEditorial: AlbumEditorial
	photoEditorial: PhotoEditorial
	taxonomy: TaxonomyAliases
}

// fail-closed: every album and attachment decision is classified explicitly and an unhandled shape
// throws, so a valid decision cannot silently fall out of the portfolio. Strict mapping validation
// happens later in `buildImportCandidate`
export function buildFullMapping(
	inputs: FullMappingInputs,
	site: SiteLanguages,
	rules: MappingRules,
): ContentImportMapping {
	const { decisions, corpus, albumEditorial, photoEditorial, taxonomy } = inputs
	const dynamicAlbumLegacyId = rules.anchors.dynamicAlbum
	const isLegacyPrivate = privateFolderMatcher(rules, corpus.taxonomies)
	const skippedArticles = skippedArticleFormats(corpus, rules)
	const categoryById = new Map(albumEditorial.albums.map((album) => [album.id, album.category]))
	// the default category of an album root, by the slug of its page
	const rootCategory = new Map(
		rules.roots.albums.flatMap((root) =>
			root.category === undefined ? [] : [[root.page, root.category] as const],
		),
	)
	const capturedAtById = new Map(
		photoEditorial.photos
			.filter((photo) => photo.capturedAt)
			.map((photo) => [photo.id, photo.capturedAt!]),
	)
	const placeIdById = new Map(
		photoEditorial.photos
			.filter((photo) => photo.placeId)
			.map((photo) => [photo.id, photo.placeId!]),
	)
	const photoByLegacyId = new Map(corpus.photos.map((photo) => [photo.legacyId, photo]))
	const albumByLegacyId = new Map(corpus.albums.map((album) => [album.legacyId, album]))

	const importedAlbumDecisions: { legacyId: string; id: string }[] = []
	const albumDrops: { legacyId: string; reason: 'dynamic-recent' }[] = []
	for (const decision of decisions.albums) {
		// an excluded album is not imported; its photos record the membership as omitted
		if (decision.action === 'exclude') continue
		if (decision.action === 'import') {
			if (decision.canonical?.collection !== 'albums') {
				throw new Error(
					`Album decision "${decision.legacyId}" imports to a non-album collection`,
				)
			}
			importedAlbumDecisions.push({ legacyId: decision.legacyId, id: decision.canonical.id })
			continue
		}
		if (decision.action === 'transform') {
			if (decision.legacyId !== dynamicAlbumLegacyId) {
				throw new Error(
					`Unhandled transform album decision "${decision.legacyId}"; only the dynamic album (anchors.dynamicAlbum of the migration source config) is supported`,
				)
			}
			// the dynamic Recent Works album is replaced by a computed list, not a tracked entity:
			// a canonical target would mean different semantics that the drop would silently lose
			if (decision.canonical) {
				throw new Error(
					`Dynamic album "${decision.legacyId}" transform must not carry a canonical target`,
				)
			}
			albumDrops.push({ legacyId: decision.legacyId, reason: 'dynamic-recent' })
			continue
		}
		throw new Error(
			`Unhandled album decision action "${decision.action}" for "${decision.legacyId}"`,
		)
	}
	const importedAlbumNumbers = new Set(
		importedAlbumDecisions.map((decision) => legacyNumber(decision.legacyId)),
	)

	// album editorial covers exactly the imported albums: a missing category fails at lookup below,
	// a surplus entry fails here so a stale or mistyped id cannot pass silently
	const importedAlbumIds = new Set(importedAlbumDecisions.map((decision) => decision.id))
	const surplusEditorial = albumEditorial.albums
		.map((album) => album.id)
		.filter((id) => !importedAlbumIds.has(id))
		.sort()
	if (surplusEditorial.length > 0) {
		throw new Error(
			`Album editorial has entries for non-imported albums: ${surplusEditorial.join(', ')}`,
		)
	}

	// omittedAlbumIds records membership in legacy albums that are not imported (the dynamic Recent
	// Works album or an excluded one), which satisfies the importer's reverse-album guard
	const photos: {
		legacyId: string
		id: string
		omittedAlbumIds?: number[]
		capturedAt?: string
		placeId?: string
		unlisted?: boolean
	}[] = []
	const importedPhotoIds = new Set<string>()
	for (const decision of decisions.attachments) {
		if (decision.action === 'exclude') continue
		if (decision.action !== 'import') {
			throw new Error(
				`Unhandled attachment decision action "${decision.action}" for "${decision.legacyId}"`,
			)
		}
		if (decision.canonical?.collection !== 'photos') {
			throw new Error(
				`Attachment decision "${decision.legacyId}" imports to a non-photo collection`,
			)
		}
		const source = photoByLegacyId.get(decision.legacyId)
		if (!source) throw new Error(`Decision photo "${decision.legacyId}" absent from corpus`)
		const omittedAlbumIds = source.albumIds.filter((id) => !importedAlbumNumbers.has(id))
		const capturedAt = capturedAtById.get(decision.canonical.id)
		const placeId = placeIdById.get(decision.canonical.id)
		importedPhotoIds.add(decision.canonical.id)
		photos.push({
			legacyId: decision.legacyId,
			id: decision.canonical.id,
			...(omittedAlbumIds.length > 0 ? { omittedAlbumIds } : {}),
			...(capturedAt ? { capturedAt } : {}),
			...(placeId ? { placeId } : {}),
			...(isLegacyPrivate && source.terms.some(isLegacyPrivate) ? { unlisted: true } : {}),
		})
	}
	photos.sort((left, right) => left.id.localeCompare(right.id))

	// photo editorial may cover a subset, but an entry for a non-imported photo is a stale or
	// mistyped id that would otherwise be lost silently
	const surplusPhotoEditorial = photoEditorial.photos
		.map((photo) => photo.id)
		.filter((id) => !importedPhotoIds.has(id))
		.sort()
	if (surplusPhotoEditorial.length > 0) {
		throw new Error(
			`Photo editorial has entries for non-imported photos: ${surplusPhotoEditorial.join(', ')}`,
		)
	}

	const albums = importedAlbumDecisions
		.map((decision) => {
			const source = albumByLegacyId.get(decision.legacyId)
			if (!source) throw new Error(`Decision album "${decision.legacyId}" absent from corpus`)
			const category =
				categoryById.get(decision.id) ??
				(source.root === undefined ? undefined : rootCategory.get(source.root))
			if (!category)
				throw new Error(
					`Album editorial is missing category for "${decision.id}", and its root sets no default category`,
				)
			const photoIds = albumPhotoIds(source.galleries)
			if (photoIds.length === 0) {
				throw new Error(`Album "${decision.legacyId}" has no gallery to derive membership`)
			}
			return {
				legacyId: decision.legacyId,
				id: decision.id,
				category,
				// the first photo of the first gallery that has any
				legacyCoverPhotoId: photoIds[0]!,
				coverProvenance: 'legacy-gallery-first' as const,
				photoIds,
			}
		})
		.sort((left, right) => left.id.localeCompare(right.id))

	return {
		version: 1,
		albums,
		albumDrops,
		photos,
		documents: buildDocuments(decisions, corpus, site, skippedArticles),
		documentDrops: [...skippedArticles]
			.map(([legacyId, format]) => ({ legacyId, reason: 'post-format' as const, format }))
			.sort((left, right) => left.legacyId.localeCompare(right.legacyId)),
		tagAliases: taxonomy.tagAliases,
		tagDrops: taxonomy.tagDrops,
		geographicTagDrops: taxonomy.geographicTagDrops,
		locationAliases: taxonomy.locationAliases,
		locationDrops: taxonomy.locationDrops,
	}
}

// albums and photos stay draft (documents already carry their decision status): `checkFullCandidate`
// applies portfolio publication on top of it
export function buildFullDraftCandidate(
	inputs: FullMappingInputs,
	siteTaxonomy: SiteTaxonomy,
	site: ImportSite,
	source: MappingRules & ImportRules,
): ImportCandidate {
	const mapping = buildFullMapping(inputs, site, source)
	const candidate = buildImportCandidate(inputs.corpus, mapping, siteTaxonomy, site, source)
	const validation = validateContentSnapshot(
		candidate.snapshot,
		site.referenceLocale,
		site.locales,
	)
	if (!validation.success) {
		throw new Error(
			`Full draft candidate integrity failed:\n${validation.errors
				.map((error) => `${error.path}: ${error.message}`)
				.join('\n')}`,
		)
	}
	return candidate
}

// replaces the unreliable legacy translation (or an omitted body) with the owner-approved one.
// Draft entries are ignored, so with nothing approved the candidate is returned unchanged and the
// materialized output stays byte-identical
export function applyApprovedTranslations(
	candidate: ImportCandidate,
	translations: Translations,
	corpus: NormalizedCorpus,
	site: SiteLanguages,
): ImportCandidate {
	const approved = new Map(
		translations.translations
			.filter((entry) => entry.review.status === 'approved')
			.map((entry) => [entry.key, entry]),
	)
	if (approved.size === 0) return candidate

	const articleByLegacyId = new Map(corpus.articles.map((entry) => [entry.legacyId, entry]))
	const applied = new Set<string>()
	// the omitted bodies the approved text fills, whose drop rows no longer describe the file
	const filled = new Set<string>()

	const documents = candidate.documents.map((document): ImportedDocument => {
		const entry = approved.get(document.entry.data.translationKey)
		if (
			!entry ||
			entry.targetLocale !== document.entry.data.locale ||
			entry.targetCollection !== document.collection
		)
			return document
		const source = articleByLegacyId.get(entry.sourceLegacyId)
		if (!source) {
			throw new Error(
				`Approved translation "${entry.key}" source "${entry.sourceLegacyId}" is absent from the corpus`,
			)
		}
		const sanitizedReference = serializeLegacyMarkdown(
			source.content.value[site.referenceLocale] ?? '',
			{ title: source.title.value[site.referenceLocale] ?? '' },
		)
		const blocking = verifyTranslation(entry, sanitizedReference).filter(
			(issue) => issue.severity === 'blocking',
		)
		if (blocking.length > 0) {
			throw new Error(
				`Approved translation "${entry.key}" failed verification: ${blocking
					.map((issue) => `${issue.field}/${issue.code}`)
					.join(', ')}`,
			)
		}
		applied.add(entry.key)
		filled.add(`${source.legacyId}\0content.${entry.targetLocale}`)
		// the approved text replaces the legacy fields wholesale, so an empty authored excerpt removes
		// the legacy one instead of keeping it
		const { text } = entry
		const data = parseDocumentData(document.collection, {
			...document.entry.data,
			title: text.title,
			excerpt: text.excerpt?.trim() ? text.excerpt : undefined,
		})
		return { ...document, entry: { ...document.entry, data }, body: text.body }
	})

	// an approved entry without a target document would be a silently lost translation
	const unapplied = [...approved.keys()].filter((key) => !applied.has(key)).sort()
	if (unapplied.length > 0) {
		throw new Error(
			`Approved translations have no target document of their locale: ${unapplied.join(', ')}`,
		)
	}

	const report = candidate.report.filter(
		(item) =>
			!(
				item.action === 'drop' &&
				item.detail.includes('body omitted') &&
				filled.has(`${item.entity}\0${item.field}`)
			),
	)
	return { ...candidate, documents, report }
}

export type FullReconciliation = {
	imported: { albums: number; photos: number; articles: number; pages: number; courses: number }
	transformed: number
	excluded: number
	// articles of a post format `postFormats` skips, whatever their decision
	skipped: number
	review: number
}

function assertExactSet(collection: string, expected: Set<string>, actual: Set<string>): void {
	const missing = [...expected].filter((id) => !actual.has(id)).sort()
	const extra = [...actual].filter((id) => !expected.has(id)).sort()
	if (missing.length > 0 || extra.length > 0) {
		throw new Error(
			`Full reconciliation mismatch for ${collection}: missing [${missing.join(', ')}], extra [${extra.join(', ')}]`,
		)
	}
}

const translationKeysOf = (candidate: ImportCandidate, collection: string): Set<string> =>
	new Set(
		candidate.documents
			.filter((document) => document.collection === collection)
			.map((document) => document.entry.data.translationKey),
	)

// the canonical ids of each collection must match the import/transform decisions exactly, with
// nothing missing and nothing extra; the counts feed the import report
export function reconcileFullCandidate(
	candidate: ImportCandidate,
	decisions: ContentDecisions,
): FullReconciliation {
	const expectedAlbums = new Set<string>()
	const expectedPhotos = new Set<string>()
	const expectedArticles = new Set<string>()
	const expectedPages = new Set<string>()
	const expectedCourses = new Set<string>()
	let transformed = 0
	let excluded = 0
	const skipped = new Set(
		candidate.report
			.filter((item) => item.field === 'format' && item.action === 'drop')
			.map((item) => item.entity),
	)

	for (const decision of decisions.albums) {
		if (decision.action === 'exclude') excluded += 1
		else if (decision.action === 'import' && decision.canonical?.collection === 'albums') {
			expectedAlbums.add(decision.canonical.id)
		}
	}
	for (const decision of decisions.attachments) {
		if (decision.action === 'exclude') excluded += 1
		else if (decision.action === 'import' && decision.canonical?.collection === 'photos') {
			expectedPhotos.add(decision.canonical.id)
		}
	}
	for (const decision of decisions.articles) {
		if (decision.action === 'exclude') {
			excluded += 1
		} else if (skipped.has(decision.legacyId)) {
			continue
		} else if (decision.action === 'import' && decision.canonical?.collection === 'articles') {
			expectedArticles.add(decision.canonical.id)
		} else if (
			decision.action === 'transform' &&
			decision.canonical?.collection === 'courses'
		) {
			expectedCourses.add(decision.canonical.id)
			transformed += 1
		}
	}
	for (const decision of decisions.pages) {
		if (decision.action === 'exclude') excluded += 1
		else if (decision.action === 'import' && decision.canonical?.collection === 'pages') {
			expectedPages.add(decision.canonical.id)
		}
	}

	assertExactSet('albums', expectedAlbums, new Set(candidate.snapshot.albums.map((a) => a.id)))
	assertExactSet('photos', expectedPhotos, new Set(candidate.snapshot.photos.map((p) => p.id)))
	assertExactSet('articles', expectedArticles, translationKeysOf(candidate, 'articles'))
	assertExactSet('pages', expectedPages, translationKeysOf(candidate, 'pages'))
	assertExactSet('courses', expectedCourses, translationKeysOf(candidate, 'courses'))

	return {
		imported: {
			albums: expectedAlbums.size,
			photos: expectedPhotos.size,
			articles: expectedArticles.size,
			pages: expectedPages.size,
			courses: expectedCourses.size,
		},
		transformed,
		excluded,
		skipped: skipped.size,
		review: candidate.report.filter((item) => item.action === 'review').length,
	}
}
