import {
	contentNotices,
	DERIVED_ALBUM_IDS,
	kebabIdSchema,
	type Locale,
	type NoticeContent,
} from '@picasso-ai/astrum-scena/migration'
import { z } from 'astro/zod'

import type { SourceAnchors } from './source-config.ts'

// versioned decision contract: the single machine-validated source of editorial decisions over the
// whole legacy inventory. It separates confirmed decisions (import/transform/exclude, canonical
// target, provenance) from automatic conversion and holds only a disposition per legacy ID, never
// normalized bodies or absolute master paths
//
// invariants (schema plus `reconcileDecisions`): exact coverage of the legacy inventory, no missing or
// repeated legacy ID, no unknown action, no canonical ID collision and no inherited legacy publish.
// Everything of the contract the import would stop on is an error here, all at once
//
// publication model (ADR-0010, auto-publish-then-enhance): published needs owner-authorized
// provenance, and on the batch-publish path that source is `image-activation` (the owner activated an
// image batch). Texts are a separate layer (authored → legacy → computed), not a precondition of
// publication

// the service watermark and the dynamic album must stay an explicit exclude/transform instead of
// vanishing from the report, so these anchor legacy IDs, named by the migration source config, are
// checked separately; an anchor the config leaves out is not checked
export type DecisionAnchors = Pick<SourceAnchors, 'dynamicAlbum' | 'watermark'>

// published intent is accepted only with one of these owner-authorized provenance sources, which
// closes the loophole of inheriting legacy publish through an arbitrary string like `legacy-publish`.
// With `image-activation` (ADR-0010) the owner's deliberate act on the batch-publish path is activating
// an image batch (image sync + activate) rather than writing prose: nothing is published without such
// an act, only the act differs
export const OWNER_PROVENANCE_SOURCES = new Set([
	'owner-review',
	'publication-input',
	'import-confirmation',
	'image-activation',
])

// free text (reason, provenance) must not leak an absolute path into the owner review or break its
// Markdown tables. Any rooted path is caught: unix `/seg/seg` (two or more segments; a segment may hold
// spaces, to catch `/a b/secret`) or windows `X:/` and `X:\`. The `(^|[^\w/])` prefix lets through
// relative paths like `src/Volumes/notes` (a word character precedes `/`) and single URL segments like
// `/portfolio route` (no second `/`)
const ABSOLUTE_PATH_PATTERN = /(^|[^\w/])(\/[^/\r\n|]+\/[^/\s\r\n|]|[A-Za-z]:[\\/])/
// `file://` URIs and UNC paths (`//server/share`, `\\server\share`) slip past the main pattern's
// boundary prefix through their leading slashes; `http(s)://` is spared because `:` precedes `//`
const FILE_URI_OR_UNC_PATTERN = /\bfile:\/\/|(^|[\s="'`(])(\/\/|\\\\)[^\s/\\]/i
export const safeTextSchema = z
	.string()
	.min(1)
	.refine(
		(value) => !ABSOLUTE_PATH_PATTERN.test(value) && !FILE_URI_OR_UNC_PATTERN.test(value),
		'must not contain an absolute filesystem path, file:// URI, or UNC path',
	)
	.refine((value) => !/[\n\r|]/.test(value), 'must not contain a newline or pipe character')

// an article transformed into a course targets `courses`
const collectionSchema = z.enum(['albums', 'photos', 'articles', 'pages', 'courses'])
const actionSchema = z.enum(['import', 'transform', 'exclude'])
const publicationIntentSchema = z.enum(['draft', 'published'])
// `current-active`: the ID and its required surface roles are already in the active image descriptor;
// `awaiting-images`: the image was not active when the decision was made, so it cannot be published;
// `draft`: not image-backed
const publicationStageSchema = z.enum(['current-active', 'awaiting-images', 'draft'])

const provenanceSchema = z
	.object({
		source: safeTextSchema,
		note: safeTextSchema.optional(),
	})
	.strict()

const canonicalRefSchema = z
	.object({
		collection: collectionSchema,
		id: kebabIdSchema,
	})
	.strict()

// a flat object without refine, so the article schema can `.extend()` it
const entityDecisionBase = z
	.object({
		legacyId: z.string().min(1),
		action: actionSchema,
		canonical: canonicalRefSchema.optional(),
		reason: safeTextSchema,
		publicationIntent: publicationIntentSchema.default('draft'),
		publicationStage: publicationStageSchema.optional(),
		provenance: provenanceSchema.optional(),
		// marks deferred work (in scope, revisited later), unlike a junk exclude
		revisit: safeTextSchema.optional(),
		// items the owner must resolve; the checker fails while any remain
		reviewItems: z.array(safeTextSchema).default([]),
	})
	.strict()

// cross-field disposition rules live in the schema so a self-contradictory contract fails before
// reconcile
function refineEntityDecision(
	value: z.infer<typeof entityDecisionBase> & { translationAction?: unknown },
	context: z.RefinementCtx,
): void {
	if (value.action === 'import' && !value.canonical) {
		context.addIssue({
			code: 'custom',
			message: 'import requires a canonical target',
			path: ['canonical'],
		})
	}
	if (value.action === 'exclude' && value.canonical) {
		context.addIssue({
			code: 'custom',
			message: 'exclude must not set a canonical target',
			path: ['canonical'],
		})
	}
	// legacy publish is never inherited
	if (value.publicationIntent === 'published' && !value.provenance) {
		context.addIssue({
			code: 'custom',
			message: 'published intent requires explicit owner provenance',
			path: ['provenance'],
		})
	}
	if (value.publicationStage === 'awaiting-images' && value.publicationIntent === 'published') {
		context.addIssue({
			code: 'custom',
			message:
				'publicationStage awaiting-images cannot be published before its images are active',
			path: ['publicationIntent'],
		})
	}
	if (value.action === 'exclude' && value.publicationIntent === 'published') {
		context.addIssue({
			code: 'custom',
			message: 'excluded entities cannot be published',
			path: ['publicationIntent'],
		})
	}
}

const attachmentIdsSchema = z.array(z.number().int().positive()).min(1)

const albumDecisionSchema = entityDecisionBase
	.extend({
		// the attachments its galleries name and the corpus lacks: the album is imported without them
		missingAttachments: attachmentIdsSchema.optional(),
	})
	.strict()
	.superRefine(refineEntityDecision)

const attachmentDecisionSchema = entityDecisionBase
	.extend({
		// the legacy ID of the imported attachment this one repeats: albums and texts show that photo
		// in its place
		duplicateOf: z
			.string()
			.regex(/^wp:attachment:\d+$/, 'must be the legacy ID of an attachment')
			.optional(),
	})
	.strict()
	.superRefine(refineEntityDecision)
const pageDecisionSchema = entityDecisionBase.superRefine(refineEntityDecision)

// `not-needed` must be backed by provenance proving that every locale has a valid body of its own (the proof goes in
// provenance.note)
const translationActionSchema = z.enum(['translate', 'not-needed', 'exclude'])
const articleDecisionBase = entityDecisionBase
	.extend({ translationAction: translationActionSchema })
	.strict()
const refineArticleDecision: (
	value: z.infer<typeof articleDecisionBase>,
	context: z.RefinementCtx,
) => void = (value, context) => {
	refineEntityDecision(value, context)
	if (value.action === 'exclude' && value.translationAction !== 'exclude') {
		context.addIssue({
			code: 'custom',
			message: 'excluded article must have translationAction exclude',
			path: ['translationAction'],
		})
	}
	if (value.action !== 'exclude' && value.translationAction === 'exclude') {
		context.addIssue({
			code: 'custom',
			message: 'imported/transformed article cannot exclude its translation',
			path: ['translationAction'],
		})
	}
	if (value.translationAction === 'not-needed' && !value.provenance) {
		context.addIssue({
			code: 'custom',
			message:
				'translationAction not-needed requires provenance proving a valid body in every locale',
			path: ['provenance'],
		})
	}
}
const articleDecisionSchema = articleDecisionBase.superRefine(refineArticleDecision)
// a site of one locale has nothing to prove: there `not-needed` is held to the rules of `translate`,
// the same but for the provenance
const oneLocaleArticleDecisionSchema = articleDecisionBase.superRefine((value, context) =>
	refineArticleDecision(
		value.translationAction === 'not-needed'
			? { ...value, translationAction: 'translate' }
			: value,
		context,
	),
)

// where a restored photo goes: per locale, the text of the block it stands before
const placementSchemaFor = (locales: readonly Locale[]) =>
	z
		.object(Object.fromEntries(locales.map((locale) => [locale, safeTextSchema.optional()])))
		.strict()
const hasAnchor = (placement: Partial<Record<Locale, string>> | undefined): boolean =>
	Object.values(placement ?? {}).some(Boolean)

// the side of the text a restored photo stands on; the left one when left out
const positionSchema = z.enum(['left', 'right']).optional()

// embedded media of the About page: every legacy reference gets restore, defer or exclude.
// `restore` must name a canonical photo ID, carry owner provenance and per-locale placement anchors,
// so it can be applied without guesswork
const aboutMediaDispositionSchema = z.enum(['restore', 'defer', 'exclude'])
// restore only: `current-active` means the target is already in the active image set,
// `awaiting-images` means a matching photo import must exist in the contract
const aboutRestoreStageSchema = z.enum(['current-active', 'awaiting-images'])
const aboutMediaRefSchemaFor = (locales: readonly Locale[]) =>
	z
		.object({
			ref: safeTextSchema,
			legacyAttachmentId: z.number().int().optional(),
			disposition: aboutMediaDispositionSchema,
			canonicalPhotoId: kebabIdSchema.optional(),
			stage: aboutRestoreStageSchema.optional(),
			placement: placementSchemaFor(locales).optional(),
			position: positionSchema,
			reason: safeTextSchema,
			provenance: provenanceSchema.optional(),
			reviewItems: z.array(safeTextSchema).default([]),
		})
		.strict()
		.superRefine((value, context) => {
			if (value.disposition === 'restore') {
				if (!value.canonicalPhotoId) {
					context.addIssue({
						code: 'custom',
						message: 'restore requires canonicalPhotoId',
						path: ['canonicalPhotoId'],
					})
				}
				if (!value.provenance) {
					context.addIssue({
						code: 'custom',
						message: 'restore requires owner provenance',
						path: ['provenance'],
					})
				}
				if (!value.placement || !Object.values(value.placement).some(Boolean)) {
					context.addIssue({
						code: 'custom',
						message: 'restore requires at least one per-locale placement anchor',
						path: ['placement'],
					})
				}
			} else {
				if (value.canonicalPhotoId) {
					context.addIssue({
						code: 'custom',
						message: 'only restore may set canonicalPhotoId',
						path: ['canonicalPhotoId'],
					})
				}
				if (value.stage) {
					context.addIssue({
						code: 'custom',
						message: 'only restore may set a stage',
						path: ['stage'],
					})
				}
			}
		})

// `legacyId` names the About page; reconcile checks its galleries against the corpus, so a page
// without galleries has none here. A contract without `aboutMedia` treats that page as any document
const aboutMediaSchemaFor = (locales: readonly Locale[]) =>
	z
		.object({
			legacyId: z.string().min(1),
			galleries: z.array(aboutMediaRefSchemaFor(locales)),
			inProse: z.array(aboutMediaRefSchemaFor(locales)),
		})
		.strict()

// a photo of a document put back into its text. The photo is that of the attachment's decision, so it
// is not named again; without an anchor the open item says what the owner has to choose
const documentRestoreSchemaFor = (locales: readonly Locale[]) =>
	z
		.object({
			legacyAttachmentId: z.number().int().positive(),
			placement: placementSchemaFor(locales).optional(),
			position: positionSchema,
			reviewItems: z.array(safeTextSchema).default([]),
		})
		.strict()
		.superRefine((value, context) => {
			if (!hasAnchor(value.placement) && value.reviewItems.length === 0) {
				context.addIssue({
					code: 'custom',
					message: 'restore requires at least one per-locale placement anchor',
					path: ['placement'],
				})
			}
		})

// a random gallery of a document put back into its text: `position` counts the galleries of the legacy
// text from 0, and the photos are those its media folders hold
const randomGalleryDecisionSchemaFor = (locales: readonly Locale[]) =>
	z
		.object({
			position: z.number().int().nonnegative(),
			randomCount: z.number().int().positive(),
			placement: placementSchemaFor(locales).optional(),
			reviewItems: z.array(safeTextSchema).default([]),
		})
		.strict()
		.superRefine((value, context) => {
			if (!hasAnchor(value.placement) && value.reviewItems.length === 0) {
				context.addIssue({
					code: 'custom',
					message: 'a random gallery requires at least one per-locale placement anchor',
					path: ['placement'],
				})
			}
		})

// the gallery shortcodes and inline `wp-image` images of every non-About document with media: those
// of `restores` and `randomGalleries` return to the text, the disposition is that of the rest.
// Attachment IDs are kept so no legacy reference disappears silently
const documentMediaSchemaFor = (locales: readonly Locale[]) =>
	z
		.object({
			legacyId: z.string().min(1),
			galleryAttachmentIds: z.array(z.number().int()).min(1).optional(),
			inProseAttachmentIds: z.array(z.number().int()).min(1).optional(),
			disposition: z.enum(['defer', 'exclude']),
			reason: safeTextSchema,
			restores: z.array(documentRestoreSchemaFor(locales)).default([]),
			randomGalleries: z.array(randomGalleryDecisionSchemaFor(locales)).default([]),
			reviewItems: z.array(safeTextSchema).default([]),
		})
		.strict()
		.superRefine((value, context) => {
			// a random gallery of every folder names no attachment
			if (
				!value.galleryAttachmentIds &&
				!value.inProseAttachmentIds &&
				value.randomGalleries.length === 0
			) {
				context.addIssue({
					code: 'custom',
					message:
						'documentMedia requires galleryAttachmentIds, inProseAttachmentIds or randomGalleries',
					path: ['galleryAttachmentIds'],
				})
			}
		})

// global owner decisions carry explicit provenance because legacy data is not a source for them
const heroSlidesSchema = z
	.object({
		status: z.enum(['deferred', 'selected']),
		reason: safeTextSchema,
		slides: z.array(kebabIdSchema).default([]),
	})
	.strict()
	.superRefine((value, context) => {
		if (value.status === 'deferred' && value.slides.length > 0) {
			context.addIssue({
				code: 'custom',
				message: 'deferred hero must not list slides',
				path: ['slides'],
			})
		}
		if (value.status === 'selected' && value.slides.length === 0) {
			context.addIssue({
				code: 'custom',
				message: 'selected hero requires at least one slide',
				path: ['slides'],
			})
		}
	})

const ownerDecisionsSchema = z
	.object({
		publishedSubset: z.array(kebabIdSchema),
		favorites: z.array(kebabIdSchema),
		heroSlides: heroSlidesSchema,
		provenance: provenanceSchema,
	})
	.strict()

// unmatched masters are deferred as one pool: the contract has no way to turn an extra master into
// a new content ID
const extraMastersSchema = z
	.object({
		count: z.number().int().nonnegative(),
		action: z.literal('defer'),
		reason: safeTextSchema,
		provenance: provenanceSchema,
	})
	.strict()

// the placement anchors of a restore are keyed by the site's locales
export const contentDecisionsSchemaFor = (
	locales: readonly Locale[],
	article: typeof articleDecisionSchema = articleDecisionSchema,
) =>
	z
		.object({
			version: z.literal(1),
			albums: z.array(albumDecisionSchema),
			attachments: z.array(attachmentDecisionSchema),
			articles: z.array(article),
			pages: z.array(pageDecisionSchema),
			extraMasters: extraMastersSchema,
			aboutMedia: aboutMediaSchemaFor(locales).optional(),
			documentMedia: z.array(documentMediaSchemaFor(locales)),
			ownerDecisions: ownerDecisionsSchema,
		})
		.strict()

export type CanonicalRef = z.infer<typeof canonicalRefSchema>
export type ContentDecisions = z.infer<ReturnType<typeof contentDecisionsSchemaFor>>
// the contract as the owner writes it, before the defaults
export type ContentDecisionsInput = z.input<ReturnType<typeof contentDecisionsSchemaFor>>
export type EntityDecision = z.infer<typeof entityDecisionBase>
export type ArticleDecision = z.infer<typeof articleDecisionBase>
export type AboutMediaRef = NonNullable<ContentDecisions['aboutMedia']>['galleries'][number]
export type DocumentMedia = ContentDecisions['documentMedia'][number]
export type DocumentRestore = DocumentMedia['restores'][number]

export function parseContentDecisions(
	value: unknown,
	locales: readonly Locale[],
): ContentDecisions {
	const article = locales.length > 1 ? articleDecisionSchema : oneLocaleArticleDecisionSchema
	return contentDecisionsSchemaFor(locales, article).parse(value)
}

export const attachmentLegacyId = (attachmentId: number): string => `wp:attachment:${attachmentId}`

// the photo each attachment of the contract is shown as, by its legacy ID: its own when it is
// imported, that of the imported attachment it repeats when it is a duplicate, none otherwise
export function shownPhotoIds(
	contract: Pick<ContentDecisions, 'attachments'>,
): Map<string, string> {
	const imported = new Map(
		contract.attachments.flatMap((decision) =>
			decision.action === 'import' && decision.canonical?.collection === 'photos'
				? [[decision.legacyId, decision.canonical.id] as const]
				: [],
		),
	)
	const repeated = contract.attachments.flatMap((decision) => {
		const target =
			decision.duplicateOf === undefined ? undefined : imported.get(decision.duplicateOf)
		return target === undefined ? [] : [[decision.legacyId, target] as const]
	})
	return new Map([...imported, ...repeated])
}

// the main photo of each repeated upload, both by legacy ID
export const mainPhotos = (
	contract: Pick<ContentDecisions, 'attachments'>,
): ReadonlyMap<string, string> =>
	new Map(
		contract.attachments.flatMap(({ duplicateOf, legacyId }) =>
			duplicateOf === undefined ? [] : [[legacyId, duplicateOf] as const],
		),
	)

// --- Reconciliation ---------------------------------------------------------
//
// a read-only join of the contract against the real legacy inventory. It collects every structural
// violation (`errors`) and, separately, the blocking review items, so one run reports them all

// a `current-active` target must carry every one of these roles in the active descriptor
export const REQUIRED_ACTIVE_ROLES = ['grid', 'hero', 'thumbnail', 'viewer'] as const

// a gallery of the About page that shows photos: its position among all galleries of the page, those
// that show none included, and the sorted unique ids of its photos
export type AboutGallery = { position: number; photoIds: number[] }

// a random gallery of a document: its position among the galleries of the text, its photos and those of
// them wide enough for the cells of the core's gallery, which draws from no other
export type RandomGallerySource = { position: number; photoIds: number[]; wideIds: number[] }

export type DecisionInventory = {
	// the locales of the site
	locales: readonly Locale[]
	albums: string[]
	attachments: string[]
	articles: string[]
	pages: string[]
	// the articles `postFormats` skips, whatever their decision, and those whose format it does not name
	skippedArticles: ReadonlySet<string>
	unknownFormats: string[]
	// the attachments the galleries of each album show, in order, by the album's legacy ID; one the
	// corpus lacks is among them
	albumAttachmentIds: Map<string, number[]>
	// legacy ids of the photo attachments matched to masters
	masterMatched: Set<string>
	// roles of each photo in the current active image descriptor
	activePhotoRoles: Map<string, Set<string>>
	// legacy ids of articles and pages (except About) with at least one gallery shortcode or inline
	// image — the exact set for documentMedia
	documentsWithMedia: string[]
	// sorted unique gallery photo ids per document, to reconcile documentMedia
	documentGalleryIds: Map<string, number[]>
	// sorted unique inline `wp-image` attachment ids per document, to reconcile documentMedia
	documentInProseIds: Map<string, number[]>
	// the random galleries of each document that have photos to draw from
	randomGalleries: Map<string, RandomGallerySource[]>
	// the side the old site showed the inline photos of each document on, where its text tells it, the
	// About page included
	photoSides: Map<string, Map<number, 'left' | 'right'>>
	// the About galleries in page order: position ↔ gallery ref, attachment ↔ source
	aboutGalleries: AboutGallery[]
	// unique in-prose attachment ids of About in every locale — the exact set for aboutMedia.inProse
	aboutInProseIds: number[]
}

export type DecisionCounts = {
	albums: number
	attachments: number
	articles: number
	pages: number
	masterMatched: number
	extraMasters: number
	imported: number
	published: number
	excluded: number
	deferred: number
	translationBatch: number
}

export type DecisionReport = {
	errors: string[]
	blocking: string[]
	// what the site is built without, which stops nothing
	notices: string[]
	counts: DecisionCounts
}

function canonicalKey(ref: CanonicalRef): string {
	return `${ref.collection}/${ref.id}`
}

function reconcileCoverage(
	label: string,
	decisions: { legacyId: string }[],
	expected: string[],
	errors: string[],
	// what a missing legacy ID holds, so the error names it
	holding: (legacyId: string) => string = () => '',
	// the legacy IDs that may have a disposition and need none
	optional: readonly string[] = [],
): void {
	const expectedSet = new Set([...expected, ...optional])
	const seen = new Set<string>()
	for (const decision of decisions) {
		if (seen.has(decision.legacyId)) {
			errors.push(`${label}: duplicate legacy ID "${decision.legacyId}"`)
			continue
		}
		seen.add(decision.legacyId)
		if (!expectedSet.has(decision.legacyId)) {
			errors.push(
				`${label}: unknown legacy ID "${decision.legacyId}" (not in the legacy corpus)`,
			)
		}
	}
	for (const id of expected) {
		if (!seen.has(id))
			errors.push(`${label}: missing disposition for legacy ID "${id}"${holding(id)}`)
	}
}

// the articles of a post format the source config does not name, as the check and the import list them
export const unknownFormatsMessage = (articles: readonly string[]): string =>
	`Post formats missing from postFormats of the migration source config, which names each as article or skip: ${articles.join(', ')}`

type EntityGroup = 'albums' | 'attachments' | 'articles' | 'pages'

// what each action turns an entity of a group into; the dynamic album, which becomes no entity, is
// checked by its anchor
const TARGETS: Record<EntityGroup, Partial<Record<EntityDecision['action'], string>>> = {
	albums: { import: 'albums' },
	attachments: { import: 'photos' },
	articles: { import: 'articles', transform: 'courses' },
	pages: { import: 'pages' },
}

function reconcileTarget(
	group: EntityGroup,
	decision: EntityDecision,
	isDynamicAlbum: boolean,
	errors: string[],
): void {
	if (decision.action === 'exclude') return
	if (group === 'albums' && decision.action === 'transform') {
		if (!isDynamicAlbum)
			errors.push(
				`albums "${decision.legacyId}": transform is only for the dynamic album (anchors.dynamicAlbum of the migration source config)`,
			)
		else if (decision.canonical)
			errors.push(
				`albums "${decision.legacyId}": the dynamic album must not carry a canonical target`,
			)
		return
	}
	const target = decision.canonical?.collection ?? 'no canonical target'
	if (TARGETS[group][decision.action] === target) return
	const allowed = Object.entries(TARGETS[group]).map(([action, to]) => `${action} → ${to}`)
	errors.push(
		`${group} "${decision.legacyId}": ${decision.action} → ${target} is not supported; use ${allowed.join(' or ')}`,
	)
}

// the keys that make sense for one action only
function reconcileActionKeys(contract: ContentDecisions, errors: string[]): void {
	for (const { legacyId, action, missingAttachments } of contract.albums)
		if (missingAttachments && action !== 'import')
			errors.push(`albums "${legacyId}": only an imported album may set missingAttachments`)
	for (const { legacyId, action, duplicateOf } of contract.attachments)
		if (duplicateOf !== undefined && action !== 'exclude')
			errors.push(
				`attachments "${legacyId}": only an excluded attachment may set duplicateOf`,
			)
}

function reconcileDuplicates(contract: ContentDecisions, errors: string[]): void {
	const byLegacyId = new Map(contract.attachments.map((entry) => [entry.legacyId, entry]))
	for (const { legacyId, duplicateOf } of contract.attachments) {
		if (duplicateOf === undefined) continue
		const target = byLegacyId.get(duplicateOf)
		const problem =
			duplicateOf === legacyId
				? 'is the attachment itself'
				: target?.duplicateOf !== undefined
					? 'is a duplicate itself; name the imported attachment'
					: target?.action !== 'import'
						? 'is not imported'
						: undefined
		if (problem)
			errors.push(`attachments "${legacyId}": duplicateOf "${duplicateOf}" ${problem}`)
	}
}

const publishedPhotoIds = (contract: ContentDecisions): ReadonlySet<string | undefined> =>
	new Set(
		contract.attachments
			.filter((entry) => entry.publicationIntent === 'published')
			.map((entry) => entry.canonical?.id),
	)

// the members of each imported album: every attachment its galleries show is imported, repeats an
// imported one or is listed as missing from the corpus. A published album is built without its draft
// photos, which the notices name, but never without its cover
function reconcileAlbumMembers(
	contract: ContentDecisions,
	inventory: DecisionInventory,
	shown: ReadonlyMap<string, string>,
	errors: string[],
	notices: string[],
): void {
	const known = new Set(inventory.attachments)
	const decisions = new Map(contract.attachments.map((entry) => [entry.legacyId, entry]))
	const publishedPhotos = publishedPhotoIds(contract)
	const publishedAlbums: NoticeContent['albums'][number][] = []
	for (const album of contract.albums) {
		if (album.action !== 'import') continue
		const members = inventory.albumAttachmentIds.get(album.legacyId)
		// an album the corpus lacks is an error of the coverage already
		if (!members) continue
		const missing = members.filter((id) => !known.has(attachmentLegacyId(id)))
		const listed = [...new Set(album.missingAttachments ?? [])]
		const unlisted = missing.filter((id) => !listed.includes(id))
		if (unlisted.length > 0)
			errors.push(
				`albums "${album.legacyId}" shows attachments the corpus lacks: ${unlisted.join(', ')}; list them in missingAttachments to import the album without them`,
			)
		const surplus = listed.filter((id) => !missing.includes(id))
		if (surplus.length > 0)
			errors.push(
				`albums "${album.legacyId}" missingAttachments names attachments that are not missing from its galleries: ${surplus.join(', ')}`,
			)
		const present = members.filter((id) => known.has(attachmentLegacyId(id)))
		if (present.length === 0) {
			errors.push(`albums "${album.legacyId}" has no photo to show; exclude it`)
			continue
		}
		// one without a decision is an error of the coverage already
		const left = present.filter(
			(id) => decisions.has(attachmentLegacyId(id)) && !shown.has(attachmentLegacyId(id)),
		)
		if (left.length > 0)
			errors.push(
				`albums "${album.legacyId}" shows attachments the contract does not import: ${left.join(', ')}; import them or name the photo each repeats in duplicateOf`,
			)
		if (album.publicationIntent !== 'published') continue
		// the members in the order of the import, whose first one is the cover
		const photoIds = [
			...new Set(present.flatMap((id) => shown.get(attachmentLegacyId(id)) ?? [])),
		]
		const [coverId] = photoIds
		if (coverId === undefined || !album.canonical) continue
		if (!publishedPhotos.has(coverId))
			errors.push(
				`albums "${album.legacyId}" is published with the draft photo ${coverId} as its cover; publish the photo or leave the album a draft`,
			)
		publishedAlbums.push({
			id: album.canonical.id,
			data: { status: 'published', coverId, photoIds },
		})
	}
	const photos = [...new Set(shown.values())].map((id) => ({
		id,
		data: { status: publishedPhotos.has(id) ? ('published' as const) : ('draft' as const) },
	}))
	notices.push(
		...contentNotices({ albums: publishedAlbums, photos }).map(({ message }) => message),
	)
}

// the photos `documentMedia` puts back: each one the document shows, imported, once, into a document
// that is imported; a published document needs them published with their images, since its page is
// built
function reconcileRestores(
	contract: ContentDecisions,
	inventory: DecisionInventory,
	shown: ReadonlyMap<string, string>,
	errors: string[],
): void {
	const publishedPhotos = publishedPhotoIds(contract)
	const documents = new Map<string, EntityDecision>([
		...contract.articles
			.filter((entry) => !inventory.skippedArticles.has(entry.legacyId))
			.map((entry) => [entry.legacyId, entry] as const),
		...contract.pages.map((entry) => [entry.legacyId, entry] as const),
	])
	for (const media of contract.documentMedia) {
		if (media.restores.length === 0 && media.randomGalleries.length === 0) continue
		const document = documents.get(media.legacyId)
		if (!document || document.action === 'exclude')
			errors.push(
				`documentMedia "${media.legacyId}" restores photos into a document that is not imported`,
			)
		const own = new Set([
			...(inventory.documentGalleryIds.get(media.legacyId) ?? []),
			...(inventory.documentInProseIds.get(media.legacyId) ?? []),
		])
		const seen = new Set<number>()
		const anchors = new Map<string, string>()
		for (const { legacyAttachmentId: id, placement } of media.restores) {
			const at = `documentMedia "${media.legacyId}" restores attachment ${id}`
			if (seen.has(id)) {
				errors.push(`${at} more than once`)
				continue
			}
			seen.add(id)
			if (!own.has(id)) {
				errors.push(`${at}, which the document does not show`)
				continue
			}
			const photoId = shown.get(attachmentLegacyId(id))
			if (photoId === undefined) {
				errors.push(`${at}, which the contract does not import`)
				continue
			}
			for (const [locale, anchor] of Object.entries(placement ?? {})) {
				if (anchor === undefined) continue
				const key = `${locale} ${photoId}`
				const other = anchors.get(key) ?? anchor
				anchors.set(key, other)
				if (other !== anchor)
					errors.push(
						`${at} → ${photoId} before "${anchor}" of the ${locale} text, where the same photo stands before "${other}"; keep one anchor`,
					)
			}
			if (document?.publicationIntent !== 'published') continue
			if (!publishedPhotos.has(photoId))
				errors.push(
					`${at} → ${photoId} into a published document, but the photo is a draft; publish it or leave the document a draft`,
				)
			const roles = inventory.activePhotoRoles.get(photoId)
			const lacking = REQUIRED_ACTIVE_ROLES.filter((role) => !roles?.has(role))
			if (lacking.length > 0)
				errors.push(
					`${at} → ${photoId} into a published document without its active images: ${lacking.join(', ')}`,
				)
		}
	}
}

// the random galleries `documentMedia` puts back: each one of the document, once, with enough imported
// photos to draw from; that of a published document draws from the published ones alone
function reconcileRandomGalleries(
	contract: ContentDecisions,
	inventory: DecisionInventory,
	shown: ReadonlyMap<string, string>,
	errors: string[],
	notices: string[],
): void {
	const published = new Set(
		[...contract.articles, ...contract.pages]
			.filter((entry) => entry.publicationIntent === 'published')
			.map((entry) => entry.legacyId),
	)
	const publishedPhotos = publishedPhotoIds(contract)
	const photosOf = (ids: readonly number[]): string[] => [
		...new Set(ids.flatMap((id) => shown.get(attachmentLegacyId(id)) ?? [])),
	]
	for (const { legacyId, randomGalleries } of contract.documentMedia) {
		const seen = new Set<number>()
		for (const { position, randomCount } of randomGalleries) {
			const at = `documentMedia "${legacyId}" random gallery ${position}`
			if (seen.has(position)) errors.push(`${at} is there more than once`)
			seen.add(position)
			const source = inventory.randomGalleries
				.get(legacyId)
				?.find((gallery) => gallery.position === position)
			if (!source) {
				errors.push(`${at}: the text has no random gallery with photos at this position`)
				continue
			}
			const wide = photosOf(source.wideIds)
			if (wide.length < randomCount) {
				errors.push(
					`${at} shows ${randomCount} photos, but only ${wide.length} of its photos are imported and at least 4:3 wide`,
				)
				continue
			}
			if (!published.has(legacyId)) continue
			const drafts = photosOf(source.photoIds).filter((id) => !publishedPhotos.has(id))
			const ready = wide.filter((id) => publishedPhotos.has(id)).length
			if (ready < randomCount)
				errors.push(
					`${at} of a published document shows ${randomCount} photos, but only ${ready} of its photos are published and at least 4:3 wide; its drafts: ${drafts.join(', ')}`,
				)
			else if (drafts.length > 0)
				notices.push(
					`${at} of a published document is shown without its draft photos: ${drafts.join(', ')}`,
				)
		}
	}
}

// the restored photos the old site showed on the right while the contract names no side, so the import
// puts them on the left
export function unsidedRestores(
	contract: ContentDecisions,
	inventory: DecisionInventory,
): { legacyId: string; attachmentIds: number[] }[] {
	const about = contract.aboutMedia
	const aboutRefs = [...(about?.galleries ?? []), ...(about?.inProse ?? [])].filter(
		(ref) => ref.disposition === 'restore',
	)
	return [
		...(about ? [{ legacyId: about.legacyId, restores: aboutRefs }] : []),
		...contract.documentMedia,
	].flatMap(({ legacyId, restores }) => {
		const sides = inventory.photoSides.get(legacyId)
		const attachmentIds = restores.flatMap(({ legacyAttachmentId: id, position }) =>
			id !== undefined && position === undefined && sides?.get(id) === 'right' ? [id] : [],
		)
		return attachmentIds.length > 0 ? [{ legacyId, attachmentIds }] : []
	})
}

// the imported photos the new site shows nowhere, by legacy ID: no imported album holds them and no
// imported document gets them back
export function unshownPhotos(contract: ContentDecisions, inventory: DecisionInventory): string[] {
	const albums = contract.albums
		.filter((entry) => entry.action === 'import')
		.flatMap((entry) => inventory.albumAttachmentIds.get(entry.legacyId) ?? [])
	const imported = new Set(
		[...contract.articles, ...contract.pages]
			.filter(
				({ action, legacyId }) =>
					action !== 'exclude' && !inventory.skippedArticles.has(legacyId),
			)
			.map((entry) => entry.legacyId),
	)
	const documents = contract.documentMedia
		.filter(({ legacyId }) => imported.has(legacyId))
		.flatMap(({ legacyId, randomGalleries, restores }) => [
			...restores.map((restore) => restore.legacyAttachmentId),
			...(inventory.randomGalleries.get(legacyId) ?? [])
				.filter(({ position }) =>
					randomGalleries.some((gallery) => gallery.position === position),
				)
				// the gallery never draws a narrower one
				.flatMap((gallery) => gallery.wideIds),
		])
	const about = contract.aboutMedia
	const aboutIds =
		about && imported.has(about.legacyId)
			? [...about.galleries, ...about.inProse].map((ref) => ref.canonicalPhotoId)
			: []
	const photoIds = shownPhotoIds(contract)
	const shown = new Set([
		...[...albums, ...documents].map((id) => photoIds.get(attachmentLegacyId(id))),
		...aboutIds,
	])
	return contract.attachments
		.filter((entry) => entry.action === 'import' && !shown.has(entry.canonical?.id))
		.map((entry) => entry.legacyId)
}

export function reconcileDecisions(
	contract: ContentDecisions,
	inventory: DecisionInventory,
	{ watermark: watermarkLegacyId, dynamicAlbum: dynamicAlbumLegacyId }: DecisionAnchors = {},
): DecisionReport {
	const errors: string[] = []
	const blocking: string[] = []
	const notices: string[] = []

	reconcileCoverage('albums', contract.albums, inventory.albums, errors)
	reconcileCoverage('attachments', contract.attachments, inventory.attachments, errors)
	reconcileCoverage('articles', contract.articles, inventory.articles, errors)
	reconcileCoverage('pages', contract.pages, inventory.pages, errors)
	if (inventory.unknownFormats.length > 0)
		errors.push(unknownFormatsMessage(inventory.unknownFormats))

	const groups = ['albums', 'attachments', 'articles', 'pages'] as const
	const allEntities = groups.flatMap((group) =>
		contract[group].map((decision: EntityDecision) => ({ group, decision })),
	)
	for (const { group, decision } of allEntities) {
		if (group === 'articles' && inventory.skippedArticles.has(decision.legacyId)) continue
		reconcileTarget(group, decision, decision.legacyId === dynamicAlbumLegacyId, errors)
	}
	for (const { canonical, legacyId } of contract.albums)
		if (canonical && DERIVED_ALBUM_IDS.includes(canonical.id))
			errors.push(
				`albums "${legacyId}": "${canonical.id}" is the ID of an album the core derives; choose another`,
			)
	if (inventory.locales.length === 1)
		for (const article of contract.articles)
			if (article.translationAction === 'translate')
				errors.push(
					`articles "${article.legacyId}": a site of one locale has no translations; use translationAction not-needed`,
				)
	const shown = shownPhotoIds(contract)
	reconcileActionKeys(contract, errors)
	reconcileDuplicates(contract, errors)
	reconcileAlbumMembers(contract, inventory, shown, errors, notices)
	reconcileRestores(contract, inventory, shown, errors)
	reconcileRandomGalleries(contract, inventory, shown, errors, notices)

	const watermark =
		watermarkLegacyId === undefined
			? undefined
			: contract.attachments.find((d) => d.legacyId === watermarkLegacyId)
	if (watermarkLegacyId !== undefined && !watermark) {
		errors.push(
			`watermark ${watermarkLegacyId} (anchors.watermark) has no attachment decision in the contract`,
		)
	}
	if (watermark && watermark.action !== 'exclude') {
		errors.push(
			`watermark ${watermarkLegacyId} must be action=exclude, got "${watermark.action}"`,
		)
	}
	const dynamicAlbum =
		dynamicAlbumLegacyId === undefined
			? undefined
			: contract.albums.find((d) => d.legacyId === dynamicAlbumLegacyId)
	if (dynamicAlbumLegacyId !== undefined && !dynamicAlbum) {
		errors.push(
			`dynamic album ${dynamicAlbumLegacyId} (anchors.dynamicAlbum) has no album decision in the contract`,
		)
	}
	if (dynamicAlbum && dynamicAlbum.action !== 'transform') {
		errors.push(
			`dynamic album ${dynamicAlbumLegacyId} must be action=transform, got "${dynamicAlbum.action}"`,
		)
	}

	const canonicalOwners = new Map<string, string>()
	for (const { decision } of allEntities) {
		if (!decision.canonical) continue
		const key = canonicalKey(decision.canonical)
		const previous = canonicalOwners.get(key)
		if (previous) {
			errors.push(
				`canonical collision "${key}": claimed by both ${previous} and ${decision.legacyId}`,
			)
		} else {
			canonicalOwners.set(key, decision.legacyId)
		}
	}

	for (const { decision } of allEntities) {
		if (decision.publicationStage === 'current-active') {
			if (!decision.canonical) {
				errors.push(`current-active "${decision.legacyId}" requires a canonical target`)
			} else if (decision.canonical.collection !== 'photos') {
				errors.push(
					`current-active "${decision.legacyId}" must target a photo, got collection "${decision.canonical.collection}"`,
				)
			} else {
				const roles = inventory.activePhotoRoles.get(decision.canonical.id)
				if (!roles) {
					errors.push(
						`current-active "${decision.legacyId}" → ${decision.canonical.id} is not present in the active image descriptor`,
					)
				} else {
					const missing = REQUIRED_ACTIVE_ROLES.filter((role) => !roles.has(role))
					if (missing.length > 0) {
						errors.push(
							`current-active "${decision.canonical.id}" is missing required surface roles: ${missing.join(', ')}`,
						)
					}
				}
			}
		}

		// the import writes every target of the contract itself, but not the images: a published photo
		// needs them in the active release already. A `current-active` one is checked above
		if (decision.publicationIntent === 'published') {
			if (!decision.provenance || !OWNER_PROVENANCE_SOURCES.has(decision.provenance.source)) {
				errors.push(
					`published "${decision.legacyId}" requires owner provenance (source ∈ ${[...OWNER_PROVENANCE_SOURCES].join(', ')}), got "${decision.provenance?.source ?? 'none'}"`,
				)
			}
			if (
				decision.canonical?.collection === 'photos' &&
				decision.publicationStage !== 'current-active'
			) {
				const roles = inventory.activePhotoRoles.get(decision.canonical.id)
				const missing = REQUIRED_ACTIVE_ROLES.filter((role) => !roles?.has(role))
				if (!roles) {
					errors.push(
						`published "${decision.legacyId}" → ${decision.canonical.id} is not present in the active image descriptor`,
					)
				} else if (missing.length > 0) {
					errors.push(
						`published "${decision.legacyId}" → ${decision.canonical.id} is missing required surface roles: ${missing.join(', ')}`,
					)
				}
			}
		}

		for (const item of decision.reviewItems) {
			blocking.push(`${decision.legacyId}: ${item}`)
		}
	}

	// an About restore must point at a photo that will exist: one the contract imports, and a
	// `current-active` one in the active descriptor too; otherwise the restore could not be applied
	const photoImportIds = new Set(shown.values())
	const publishedPhotos = publishedPhotoIds(contract)
	const about = contract.aboutMedia ?? { legacyId: undefined, galleries: [], inProse: [] }
	const aboutRefs = [...about.galleries, ...about.inProse]
	const aboutPage = contract.pages.find((page) => page.legacyId === about.legacyId)
	if (aboutPage?.action === 'exclude' && aboutRefs.some((ref) => ref.disposition === 'restore'))
		errors.push(
			`About page "${about.legacyId}" is excluded, so its restored photos have no page`,
		)
	for (const ref of aboutRefs) {
		if (ref.disposition !== 'restore' && ref.position)
			errors.push(`about reference "${ref.ref}": only restore may set a position`)
		if (ref.disposition === 'restore' && ref.canonicalPhotoId) {
			const stage = ref.stage ?? 'current-active'
			if (!photoImportIds.has(ref.canonicalPhotoId)) {
				errors.push(
					`about restore "${ref.ref}" → ${ref.canonicalPhotoId} (${stage}) has no matching photo import decision`,
				)
			}
			if (
				aboutPage?.publicationIntent === 'published' &&
				photoImportIds.has(ref.canonicalPhotoId) &&
				!publishedPhotos.has(ref.canonicalPhotoId)
			)
				errors.push(
					`about restore "${ref.ref}" → ${ref.canonicalPhotoId} into the published page "${about.legacyId}", but the photo is a draft; publish it or leave the page a draft`,
				)
			if (stage === 'awaiting-images' && aboutPage?.publicationIntent === 'published') {
				const roles = inventory.activePhotoRoles.get(ref.canonicalPhotoId)
				const lacking = REQUIRED_ACTIVE_ROLES.filter((role) => !roles?.has(role))
				if (lacking.length > 0)
					errors.push(
						`about restore "${ref.ref}" → ${ref.canonicalPhotoId} into the published page without its active images: ${lacking.join(', ')}`,
					)
			}
			if (stage === 'current-active') {
				const roles = inventory.activePhotoRoles.get(ref.canonicalPhotoId)
				if (!roles) {
					errors.push(
						`about restore "${ref.ref}" → ${ref.canonicalPhotoId} is not in the active image set, so the restore cannot be applied`,
					)
				} else {
					const missing = REQUIRED_ACTIVE_ROLES.filter((role) => !roles.has(role))
					if (missing.length > 0) {
						errors.push(
							`about restore "${ref.canonicalPhotoId}" is missing required surface roles: ${missing.join(', ')}`,
						)
					}
				}
			}
		}
		for (const item of ref.reviewItems) blocking.push(`about ${ref.ref}: ${item}`)
	}

	// exact set for About: every source gallery that shows photos needs a disposition and inProse must
	// cover exactly the page's in-prose attachment IDs, otherwise dropping a reference would be a silent
	// loss. Galleries are bound to the source in page order: each needs a ref starting with
	// `gallery[i]`, where i counts every gallery of the page, and an attachment that gallery shows
	if (about.galleries.length !== inventory.aboutGalleries.length) {
		errors.push(
			`aboutMedia expects ${inventory.aboutGalleries.length} galleries, contract has ${about.galleries.length}`,
		)
	}
	about.galleries.forEach((ref, index) => {
		const source = inventory.aboutGalleries[index]
		if (!source) {
			errors.push(`aboutMedia gallery "${ref.ref}" has no source gallery with photos`)
			return
		}
		const { position, photoIds } = source
		if (!ref.ref.startsWith(`gallery[${position}]`)) {
			errors.push(
				`aboutMedia gallery at position ${position} must have a ref starting with "gallery[${position}]", got "${ref.ref}"`,
			)
		}
		if (ref.legacyAttachmentId === undefined) {
			errors.push(`aboutMedia gallery "${ref.ref}" must set legacyAttachmentId`)
		} else if (!photoIds.includes(ref.legacyAttachmentId)) {
			errors.push(
				`aboutMedia gallery "${ref.ref}" references attachment ${ref.legacyAttachmentId} not in source gallery ${position} [${photoIds.join(', ')}]`,
			)
		}
	})
	const inProseSeen = new Set<number>()
	for (const ref of about.inProse) {
		if (ref.legacyAttachmentId === undefined) {
			errors.push(
				`aboutMedia inProse "${ref.ref}" must set legacyAttachmentId for exact-set coverage`,
			)
			continue
		}
		if (inProseSeen.has(ref.legacyAttachmentId)) {
			errors.push(`aboutMedia inProse duplicate attachment ID ${ref.legacyAttachmentId}`)
		}
		inProseSeen.add(ref.legacyAttachmentId)
	}
	for (const id of inventory.aboutInProseIds) {
		if (!inProseSeen.has(id))
			errors.push(`aboutMedia inProse is missing About in-prose attachment ${id}`)
	}
	for (const id of inProseSeen) {
		if (!inventory.aboutInProseIds.includes(id)) {
			errors.push(
				`aboutMedia inProse references attachment ${id} absent from the About page body`,
			)
		}
	}

	// documentMedia covers exactly the non-About documents with gallery shortcodes or inline images,
	// with their real normalized attachment IDs, so no reference vanishes silently. A document whose
	// only media is a random gallery of every folder names no attachment: it may be there, and a
	// contract written before such a gallery had photos stays valid without it
	const randomOnly = [...inventory.randomGalleries]
		.filter(
			([id, galleries]) =>
				galleries.length > 0 &&
				id !== about.legacyId &&
				!inventory.documentsWithMedia.includes(id),
		)
		.map(([id]) => id)
	const mediaOf = (legacyId: string): string => {
		const parts = [
			['gallery attachments', inventory.documentGalleryIds.get(legacyId)],
			['inline images', inventory.documentInProseIds.get(legacyId)],
		] as const
		return parts
			.flatMap(([kind, ids]) => (ids === undefined ? [] : [` (${kind} ${ids.join(', ')})`]))
			.join('')
	}
	reconcileCoverage(
		'documentMedia',
		contract.documentMedia,
		inventory.documentsWithMedia,
		errors,
		mediaOf,
		randomOnly,
	)
	const documentIds = new Set([...inventory.articles, ...inventory.pages])
	const compareIds = (
		media: ContentDecisions['documentMedia'][number],
		field: 'galleryAttachmentIds' | 'inProseAttachmentIds',
		expected: readonly number[],
		source: string,
	) => {
		const got = [...(media[field] ?? [])].sort((a, b) => a - b)
		if (got.length !== expected.length || got.some((id, index) => id !== expected[index])) {
			errors.push(
				`documentMedia "${media.legacyId}" ${field} [${got.join(', ')}] disagree with the ${source} [${expected.join(', ')}]`,
			)
		}
	}
	for (const media of contract.documentMedia) {
		for (const item of media.reviewItems) blocking.push(`${media.legacyId}: ${item}`)
		for (const restore of media.restores)
			for (const item of restore.reviewItems)
				blocking.push(`${media.legacyId} photo ${restore.legacyAttachmentId}: ${item}`)
		for (const gallery of media.randomGalleries)
			for (const item of gallery.reviewItems)
				blocking.push(`${media.legacyId} random gallery ${gallery.position}: ${item}`)
		if (media.legacyId === about.legacyId) {
			errors.push(`documentMedia must not include About (${about.legacyId}); use aboutMedia`)
		}
		if (!documentIds.has(media.legacyId)) {
			errors.push(`documentMedia "${media.legacyId}" is not a known article or page`)
		}
		if (![...inventory.documentsWithMedia, ...randomOnly].includes(media.legacyId)) continue
		compareIds(
			media,
			'galleryAttachmentIds',
			inventory.documentGalleryIds.get(media.legacyId) ?? [],
			'normalized galleries',
		)
		compareIds(
			media,
			'inProseAttachmentIds',
			inventory.documentInProseIds.get(media.legacyId) ?? [],
			'inline images of its body',
		)
	}

	const translationBatch = contract.articles.filter(
		(article) => article.action !== 'exclude' && article.translationAction === 'translate',
	)

	const counts: DecisionCounts = {
		albums: contract.albums.length,
		attachments: contract.attachments.length,
		articles: contract.articles.length,
		pages: contract.pages.length,
		masterMatched: inventory.masterMatched.size,
		extraMasters: contract.extraMasters.count,
		imported: allEntities.filter((e) => e.decision.action === 'import').length,
		published: allEntities.filter((e) => e.decision.publicationIntent === 'published').length,
		excluded: allEntities.filter((e) => e.decision.action === 'exclude').length,
		deferred: allEntities.filter((e) => e.decision.revisit !== undefined).length,
		translationBatch: translationBatch.length,
	}

	return { errors, blocking, notices, counts }
}
