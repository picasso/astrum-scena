import {
	extractLegacyLinks,
	kebabIdSchema,
	partialCapturedAtSchema,
	sourceLegacyId,
	validateContentSnapshot,
} from '@picasso-ai/astrum-scena/migration'
import { z } from 'astro/zod'

import {
	attachmentLegacyId,
	type ContentDecisions,
	mainPhotos,
	shownPhotoIds,
	unknownFormatsMessage,
} from './decisions.ts'
import {
	albumMembers,
	albumPhotoIds,
	buildImportCandidate,
	type ContentImportMapping,
	type ImportCandidate,
	type ImportReportItem,
	type ImportRules,
	type RandomGallery,
	type Restore,
	serializeLegacyMarkdown,
	sortReport,
} from './importer.ts'
import { isUntranslated, type SiteLanguages, translatedLocales } from './language.ts'
import type { NormalizedCorpus } from './legacy-corpus.ts'
import { everyFolderPhotoIds, privateFolderMatcher } from './media.ts'
import type { ImportSite, SiteTaxonomy } from './site.ts'
import type { SourceConfig } from './source-config.ts'
import type { TaxonomyAliases } from './taxonomy-aliases.ts'
import { type Translations, verifyTranslation } from './translations.ts'
import { type LegacyContent, randomPoolIds } from './wordpress/normalize.ts'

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
			.array(z.object({ id: kebabIdSchema, category: z.string().min(1) }).strict()),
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
		photos: z.array(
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
		),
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

// the articles whose post format `postFormats` skips, with their format, and those of a format the
// config does not name
export function articleFormats(
	corpus: Pick<NormalizedCorpus, 'articles'>,
	rules: Pick<SourceConfig, 'postFormats'>,
): { skipped: Map<string, string>; unknown: string[] } {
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
	return { skipped, unknown }
}

// an article of an unnamed format fails before anything is imported, so no post is turned into an
// article unasked
function skippedArticleFormats(
	corpus: Pick<NormalizedCorpus, 'articles'>,
	rules: Pick<SourceConfig, 'postFormats'>,
): Map<string, string> {
	const { skipped, unknown } = articleFormats(corpus, rules)
	if (unknown.length > 0) throw new Error(unknownFormatsMessage(unknown))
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

// the locales whose legacy body a document of the import leaves out. A draft keeps every body; a
// published article the owner sends to translation omits every translated body, whatever its script,
// until `withApprovedTranslations` puts the approved one in; another published document keeps a
// translated body unless it is still reference text
export function omittedLocales(
	decision: Pick<ContentDecisions['pages'][number], 'publicationIntent'> & {
		translationAction?: string
	},
	source: LegacyContent,
	site: SiteLanguages,
): string[] {
	if (decision.publicationIntent !== 'published') return []
	return decision.translationAction === 'translate'
		? translatedLocales(site)
		: untranslatedBodies(source, site)
}

const omittedBodies = (...args: Parameters<typeof omittedLocales>) => {
	const locales = omittedLocales(...args)
	return locales.length > 0 ? { omittedBodies: locales } : {}
}

type Placement = NonNullable<
	ContentDecisions['documentMedia'][number]['restores'][number]['placement']
>

const anchorsOf = (placement: Placement | undefined): Record<string, string> =>
	Object.fromEntries(
		Object.entries(placement ?? {}).filter(
			(entry): entry is [string, string] => entry[1] !== undefined,
		),
	)

const sideOf = (position: 'left' | 'right' | undefined): Pick<Restore, 'position'> =>
	position === 'right' ? { position } : {}

// the photos the owner puts back into the text of each document, by its legacy ID, each with its
// anchor in every locale that places it. A photo restored through its duplicates too stands once in a
// locale; `decisions:check` rejects two anchors of one
export function restoresByDocument(decisions: ContentDecisions): Map<string, Restore[]> {
	const about = decisions.aboutMedia
	const aboutRestores = [...(about?.galleries ?? []), ...(about?.inProse ?? [])].flatMap(
		(ref): Restore[] =>
			ref.disposition !== 'restore' || ref.canonicalPhotoId === undefined
				? []
				: [
						{
							photoId: ref.canonicalPhotoId,
							...(ref.legacyAttachmentId === undefined
								? {}
								: { attachmentIds: [ref.legacyAttachmentId] }),
							placement: anchorsOf(ref.placement),
							...sideOf(ref.position),
						},
					],
	)
	const shown = shownPhotoIds(decisions)
	const result = new Map<string, Restore[]>()
	if (about && aboutRestores.length > 0) result.set(about.legacyId, aboutRestores)
	for (const media of decisions.documentMedia) {
		const restores = new Map<string, Restore>()
		for (const { legacyAttachmentId, placement, position } of media.restores) {
			const photoId = shown.get(attachmentLegacyId(legacyAttachmentId))
			if (photoId === undefined) continue
			const same = restores.get(photoId)
			restores.set(photoId, {
				photoId,
				attachmentIds: [...(same?.attachmentIds ?? []), legacyAttachmentId],
				placement: { ...anchorsOf(placement), ...same?.placement },
				...(same ? sideOf(same.position) : sideOf(position)),
			})
		}
		if (restores.size > 0) result.set(media.legacyId, [...restores.values()])
	}
	return result
}

// the random galleries the owner puts back into each document, by its legacy ID, each with the
// imported photos of its pool
export function randomGalleriesByDocument(
	decisions: ContentDecisions,
	corpus: NormalizedCorpus,
	rules: Pick<SourceConfig, 'media'>,
): Map<string, RandomGallery[]> {
	const shown = shownPhotoIds(decisions)
	const everyFolder = everyFolderPhotoIds(rules, corpus, mainPhotos(decisions))
	const sources = new Map(
		[...corpus.articles, ...corpus.pages].map((source) => [source.legacyId, source]),
	)
	return new Map(
		decisions.documentMedia.flatMap(({ legacyId, randomGalleries }) => {
			const galleries = randomGalleries.flatMap((decision): RandomGallery[] => {
				const source = sources.get(legacyId)?.galleries[decision.position]
				const photoIds = new Set(
					(source ? randomPoolIds(source, everyFolder) : []).flatMap(
						(id) => shown.get(attachmentLegacyId(id)) ?? [],
					),
				)
				if (photoIds.size === 0) return []
				return [
					{
						position: decision.position,
						photoIds: [...photoIds],
						randomCount: decision.randomCount,
						placement: anchorsOf(decision.placement),
					},
				]
			})
			return galleries.length > 0 ? [[legacyId, galleries] as const] : []
		}),
	)
}

// fail-closed: every document decision is classified explicitly, so an unhandled shape throws
// instead of silently dropping a document
function buildDocuments(
	decisions: ContentDecisions,
	corpus: NormalizedCorpus,
	site: SiteLanguages,
	skipped: ReadonlyMap<string, string>,
	rules: Pick<SourceConfig, 'media'>,
): ContentImportMapping['documents'] {
	const articleByLegacyId = new Map(corpus.articles.map((entry) => [entry.legacyId, entry]))
	const pageByLegacyId = new Map(corpus.pages.map((entry) => [entry.legacyId, entry]))
	const articles: ArticleMapping[] = []
	const pages: PageMapping[] = []
	const restores = restoresByDocument(decisions)
	const galleries = randomGalleriesByDocument(decisions, corpus, rules)
	const restoresOf = (legacyId: string) => {
		const own = restores.get(legacyId)
		const random = galleries.get(legacyId)
		return {
			...(own ? { restores: own } : {}),
			...(random ? { randomGalleries: random } : {}),
		}
	}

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
		const omitted = omittedBodies(decision, source, site)
		if (decision.action === 'import' && canonical.collection === 'articles') {
			articles.push({
				legacyId: decision.legacyId,
				translationKey: canonical.id,
				slug: canonical.id,
				...(published
					? { status: 'published' as const, publishedAt: source.date.slice(0, 10) }
					: {}),
				...omitted,
				...restoresOf(decision.legacyId),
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
				...restoresOf(decision.legacyId),
			})
			continue
		}
		throw new Error(
			`Unhandled article decision "${decision.legacyId}": ${decision.action} → ${canonical.collection}`,
		)
	}

	for (const decision of decisions.pages) {
		if (decision.action === 'exclude') continue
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
			...omittedBodies(decision, source, site),
			...restoresOf(decision.legacyId),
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
	// approved entries replace the legacy translated text of their document; drafts are ignored
	translations?: Translations
}

// fail-closed: every album and attachment decision is classified explicitly and an unhandled shape
// throws, so a valid decision cannot silently fall out of the portfolio. Strict mapping validation
// happens later in `buildImportCandidate`
export function buildFullMapping(
	inputs: FullMappingInputs,
	site: SiteLanguages,
	rules: MappingRules,
): ContentImportMapping {
	const { decisions, corpus, albumEditorial, photoEditorial, taxonomy, translations } = inputs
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
	const duplicates = decisions.attachments.flatMap((decision) =>
		decision.duplicateOf === undefined
			? []
			: [
					{
						attachmentId: legacyNumber(decision.legacyId),
						duplicateOf: legacyNumber(decision.duplicateOf),
					},
				],
	)
	const albumByLegacyId = new Map(corpus.albums.map((album) => [album.legacyId, album]))

	const importedAlbumDecisions: { legacyId: string; id: string; missing: number[] }[] = []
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
			importedAlbumDecisions.push({
				legacyId: decision.legacyId,
				id: decision.canonical.id,
				missing: decision.missingAttachments ?? [],
			})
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
			const missingPhotoIds = albumPhotoIds(source.galleries).filter((id) =>
				decision.missing.includes(id),
			)
			const photoIds = albumMembers(source.galleries, missingPhotoIds, duplicates)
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
				...(missingPhotoIds.length > 0 ? { missingPhotoIds } : {}),
			}
		})
		.sort((left, right) => left.id.localeCompare(right.id))

	return {
		version: 1,
		albums,
		albumDrops,
		photos,
		...(duplicates.length > 0 ? { photoDuplicates: duplicates } : {}),
		documents: withApprovedTranslations(
			buildDocuments(decisions, corpus, site, skippedArticles, rules),
			translations,
			corpus,
			site,
		),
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
	return withDeadLinks(
		withDocumentRestores(candidate, inputs.decisions),
		mapping,
		inputs.corpus,
		source,
	)
}

const urlOf = (value: string, base?: string): URL | undefined =>
	URL.canParse(value, base) ? new URL(value, base) : undefined

// the address of an entity as links write it, whatever their slash and encoding
const pathKey = (url: URL): string => {
	const pathname = url.pathname.replace(/\/+$/, '')
	try {
		return decodeURIComponent(pathname).toLowerCase()
	} catch {
		return pathname.toLowerCase()
	}
}

// the WordPress ID a plain permalink names, such as `/?p=12`
const plainPermalinkId = (url: URL): number | undefined => {
	const id = ['p', 'page_id', 'attachment_id'].flatMap(
		(key) => url.searchParams.get(key) ?? [],
	)[0]
	return id !== undefined && /^\d+$/.test(id) ? Number(id) : undefined
}

// a row for each link of an imported text to a page of the old site the import leaves out, or to one
// the corpus does not hold at all: the new site has nothing there. The home page and the roots, whose
// sections the core builds, are pages of the new site
function withDeadLinks(
	candidate: ImportCandidate,
	mapping: ContentImportMapping,
	corpus: NormalizedCorpus,
	rules: Pick<MappingRules, 'roots'>,
): ImportCandidate {
	const roots = new Set([...rules.roots.albums, ...rules.roots.articles].map((r) => r.page))
	const kept = new Set(
		[
			...mapping.albums,
			...mapping.albumDrops,
			...mapping.photos,
			...mapping.documents.articles,
			...mapping.documents.pages,
			...corpus.pages.filter((page) => roots.has(page.slug)),
		].map((entity) => entity.legacyId),
	)
	const byPath = new Map<string, string>()
	const byWordpressId = new Map<number, string>()
	const hosts = new Set<string>()
	for (const { legacyId, url, wordpressId } of [
		...corpus.albums,
		...corpus.articles,
		...corpus.pages,
		...corpus.photos,
	]) {
		byWordpressId.set(wordpressId, legacyId)
		const parsed = urlOf(url)
		if (!parsed) continue
		hosts.add(parsed.host)
		// an address two entities share leads to the imported one
		if (!kept.has(byPath.get(pathKey(parsed)) ?? '')) byPath.set(pathKey(parsed), legacyId)
	}
	const legacyIds = new Map(
		candidate.documents.flatMap(({ collection, entry }) => {
			const legacyId = sourceLegacyId(entry.data)
			return legacyId
				? [[`${collection}/${entry.data.translationKey}`, legacyId] as const]
				: []
		}),
	)
	const LOCAL = 'http://legacy.invalid'
	const rows = candidate.documents.flatMap(({ body, collection, entry }) => {
		const hrefs = extractLegacyLinks(body).occurrences.map((link) => link.rawHref)
		return [...new Set(hrefs)].flatMap((href): ImportReportItem[] => {
			const url = urlOf(href, LOCAL)
			const isLocal = href.startsWith('/') && url?.origin === LOCAL
			if (!url || !(isLocal || hosts.has(url.host))) return []
			const id = plainPermalinkId(url)
			if (id === undefined && pathKey(url) === '') return []
			const target = id === undefined ? byPath.get(pathKey(url)) : byWordpressId.get(id)
			if (target !== undefined && kept.has(target)) return []
			return [
				{
					entity: legacyIds.get(`${collection}/${entry.data.translationKey}`) ?? entry.id,
					field: `content.${entry.data.locale}.links`,
					action: 'review',
					detail: `the link to ${href} leads to ${target === undefined ? 'no page of the corpus' : `${target}, which is not imported`}`,
				},
			]
		})
	})
	if (rows.length === 0) return candidate
	return { ...candidate, report: sortReport([...candidate.report, ...rows]) }
}

// a row for each photo `documentMedia` put back into a body, so the report names it where a photo left out is
// named
function withDocumentRestores(
	candidate: ImportCandidate,
	decisions: ContentDecisions,
): ImportCandidate {
	const documents = new Set(decisions.documentMedia.map((media) => media.legacyId))
	const rows = candidate.restored
		.filter(({ legacyId }) => documents.has(legacyId))
		.map(({ legacyId, photoId, attachmentIds, locales }) => ({
			entity: legacyId,
			field: 'content.restores',
			action: 'map' as const,
			detail: `attachment ${attachmentIds.join(', ')} → photo ${photoId} before its anchor (${locales.join(', ')})`,
		}))
	if (rows.length === 0) return candidate
	return { ...candidate, report: sortReport([...candidate.report, ...rows]) }
}

// puts the owner-approved translation into the mapping of its document, so the importer builds the
// document, the publish gate and the snapshot from it in place of the unreliable legacy text (or an
// omitted body). Draft entries are ignored, so with nothing approved the documents are unchanged
function withApprovedTranslations(
	documents: ContentImportMapping['documents'],
	translations: Translations | undefined,
	corpus: NormalizedCorpus,
	site: SiteLanguages,
): ContentImportMapping['documents'] {
	const approved = new Map(
		(translations?.translations ?? [])
			.filter((entry) => entry.review.status === 'approved')
			.map((entry) => [entry.key, entry]),
	)
	if (approved.size === 0) return documents

	const articleByLegacyId = new Map(corpus.articles.map((entry) => [entry.legacyId, entry]))
	for (const entry of approved.values()) {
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
	}

	const applied = new Set<string>()
	const withText = <T extends ArticleMapping | PageMapping>(
		mapping: T,
		collection: 'articles' | 'courses' | 'pages',
	): T => {
		const entry = approved.get(mapping.translationKey)
		if (!entry || entry.targetCollection !== collection) return mapping
		applied.add(entry.key)
		return { ...mapping, approvedTranslations: { [entry.targetLocale]: entry.text } }
	}
	const result = {
		articles: documents.articles.map((mapping) => withText(mapping, 'articles')),
		pages: documents.pages.map((mapping) =>
			withText(mapping, mapping.kind === 'course' ? 'courses' : 'pages'),
		),
	}
	// an approved entry without a target document would be a silently lost translation
	const unapplied = [...approved.keys()].filter((key) => !applied.has(key)).sort()
	if (unapplied.length > 0) {
		throw new Error(
			`Approved translations have no target document of their locale: ${unapplied.join(', ')}`,
		)
	}
	return result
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
