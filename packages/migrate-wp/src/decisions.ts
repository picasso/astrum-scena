import { kebabIdSchema, type Locale } from '@picasso-ai/astrum-scena/migration'
import { z } from 'astro/zod'

import type { SourceAnchors } from './source-config.ts'

// versioned decision contract: the single machine-validated source of editorial decisions over the
// whole legacy inventory. It separates confirmed decisions (import/transform/exclude, canonical
// target, provenance) from automatic conversion and holds only a disposition per legacy ID, never
// normalized bodies or absolute master paths
//
// invariants (schema plus `reconcileDecisions`): exact coverage of the legacy inventory, no missing or
// repeated legacy ID, no unknown action, no canonical ID collision, no inherited legacy publish and no
// new master without provenance. The embedded media of the About page (`aboutMedia`) is the only place
// `restore` is allowed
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
const safeTextSchema = z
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

const albumDecisionSchema = entityDecisionBase.superRefine(refineEntityDecision)
const attachmentDecisionSchema = entityDecisionBase.superRefine(refineEntityDecision)
const pageDecisionSchema = entityDecisionBase.superRefine(refineEntityDecision)

// `not-needed` must be backed by provenance proving that every locale has a valid body of its own (the proof goes in
// provenance.note)
const translationActionSchema = z.enum(['translate', 'not-needed', 'exclude'])
const articleDecisionSchema = entityDecisionBase
	.extend({ translationAction: translationActionSchema })
	.strict()
	.superRefine((value, context) => {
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
	})

// embedded media of the About page: every legacy reference gets restore, defer or exclude.
// `restore` is allowed only here and must name a canonical photo ID, carry owner provenance and
// per-locale placement anchors, so it can be applied without guesswork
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
			placement: z
				.object(
					Object.fromEntries(
						locales.map((locale) => [locale, safeTextSchema.optional()]),
					),
				)
				.strict()
				.optional(),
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
// without galleries has none here
const aboutMediaSchemaFor = (locales: readonly Locale[]) =>
	z
		.object({
			legacyId: z.string().min(1),
			galleries: z.array(aboutMediaRefSchemaFor(locales)),
			inProse: z.array(aboutMediaRefSchemaFor(locales)),
		})
		.strict()

// the gallery shortcodes and inline `wp-image` images of every non-About document with media;
// restore is About-only, so these are deferred or excluded. Attachment IDs are kept so no legacy
// reference disappears silently
const documentMediaSchema = z
	.object({
		legacyId: z.string().min(1),
		galleryAttachmentIds: z.array(z.number().int()).min(1).optional(),
		inProseAttachmentIds: z.array(z.number().int()).min(1).optional(),
		disposition: z.enum(['defer', 'exclude']),
		reason: safeTextSchema,
	})
	.strict()
	.superRefine((value, context) => {
		if (!value.galleryAttachmentIds && !value.inProseAttachmentIds) {
			context.addIssue({
				code: 'custom',
				message: 'documentMedia requires galleryAttachmentIds and/or inProseAttachmentIds',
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

// the placement anchors of an About restore are keyed by the site's locales
export const contentDecisionsSchemaFor = (locales: readonly Locale[]) =>
	z
		.object({
			version: z.literal(1),
			albums: z.array(albumDecisionSchema),
			attachments: z.array(attachmentDecisionSchema),
			articles: z.array(articleDecisionSchema),
			pages: z.array(pageDecisionSchema),
			extraMasters: extraMastersSchema,
			aboutMedia: aboutMediaSchemaFor(locales),
			documentMedia: z.array(documentMediaSchema),
			ownerDecisions: ownerDecisionsSchema,
		})
		.strict()

export type CanonicalRef = z.infer<typeof canonicalRefSchema>
export type ContentDecisions = z.infer<ReturnType<typeof contentDecisionsSchemaFor>>
export type EntityDecision = z.infer<typeof entityDecisionBase>
export type ArticleDecision = z.infer<typeof articleDecisionSchema>
export type AboutMediaRef = ContentDecisions['aboutMedia']['galleries'][number]

export function parseContentDecisions(
	value: unknown,
	locales: readonly Locale[],
): ContentDecisions {
	return contentDecisionsSchemaFor(locales).parse(value)
}

// --- Reconciliation ---------------------------------------------------------
//
// a read-only join of the contract against the real legacy inventory. It collects every structural
// violation (`errors`) and, separately, the blocking review items, so one run reports them all

// a `current-active` target must carry every one of these roles in the active descriptor
export const REQUIRED_ACTIVE_ROLES = ['grid', 'hero', 'thumbnail', 'viewer'] as const

// a gallery of the About page that shows photos: its position among all galleries of the page, those
// that show none included, and the sorted unique ids of its photos
export type AboutGallery = { position: number; photoIds: number[] }

export type DecisionInventory = {
	albums: string[]
	attachments: string[]
	articles: string[]
	pages: string[]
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
): void {
	const expectedSet = new Set(expected)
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

export function reconcileDecisions(
	contract: ContentDecisions,
	inventory: DecisionInventory,
	{ watermark: watermarkLegacyId, dynamicAlbum: dynamicAlbumLegacyId }: DecisionAnchors = {},
): DecisionReport {
	const errors: string[] = []
	const blocking: string[] = []

	reconcileCoverage('albums', contract.albums, inventory.albums, errors)
	reconcileCoverage('attachments', contract.attachments, inventory.attachments, errors)
	reconcileCoverage('articles', contract.articles, inventory.articles, errors)
	reconcileCoverage('pages', contract.pages, inventory.pages, errors)

	const allEntities = [
		...contract.albums.map((d) => ({ group: 'albums', decision: d as EntityDecision })),
		...contract.attachments.map((d) => ({
			group: 'attachments',
			decision: d as EntityDecision,
		})),
		...contract.articles.map((d) => ({ group: 'articles', decision: d as EntityDecision })),
		...contract.pages.map((d) => ({ group: 'pages', decision: d as EntityDecision })),
	]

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
		const isPhotoImport =
			decision.action === 'import' && decision.canonical?.collection === 'photos'

		if (
			isPhotoImport &&
			!inventory.masterMatched.has(decision.legacyId) &&
			!decision.provenance
		) {
			errors.push(
				`photo import "${decision.legacyId}" is a new master without a matched master; requires owner provenance`,
			)
		}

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

	// an About restore must point at a photo that will exist: `current-active` in the active
	// descriptor, `awaiting-images` through a photo import in this contract; otherwise the restore
	// could not be applied
	const photoImportIds = new Set(
		contract.attachments
			.filter(
				(decision) =>
					decision.action === 'import' && decision.canonical?.collection === 'photos',
			)
			.map((decision) => decision.canonical?.id),
	)
	const aboutRefs = [...contract.aboutMedia.galleries, ...contract.aboutMedia.inProse]
	for (const ref of aboutRefs) {
		if (ref.disposition === 'restore' && ref.canonicalPhotoId) {
			const stage = ref.stage ?? 'current-active'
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
			} else if (!photoImportIds.has(ref.canonicalPhotoId)) {
				errors.push(
					`about restore "${ref.ref}" → ${ref.canonicalPhotoId} (awaiting-images) has no matching photo import decision`,
				)
			}
		}
		for (const item of ref.reviewItems) blocking.push(`about ${ref.ref}: ${item}`)
	}

	// exact set for About: every source gallery that shows photos needs a disposition and inProse must
	// cover exactly the page's in-prose attachment IDs, otherwise dropping a reference would be a silent
	// loss. Galleries are bound to the source in page order: each needs a ref starting with
	// `gallery[i]`, where i counts every gallery of the page, and an attachment that gallery shows
	if (contract.aboutMedia.galleries.length !== inventory.aboutGalleries.length) {
		errors.push(
			`aboutMedia expects ${inventory.aboutGalleries.length} galleries, contract has ${contract.aboutMedia.galleries.length}`,
		)
	}
	contract.aboutMedia.galleries.forEach((ref, index) => {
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
	for (const ref of contract.aboutMedia.inProse) {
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
	// with their real normalized attachment IDs, so no reference vanishes silently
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
		if (media.legacyId === contract.aboutMedia.legacyId) {
			errors.push(
				`documentMedia must not include About (${contract.aboutMedia.legacyId}); use aboutMedia`,
			)
		}
		if (!documentIds.has(media.legacyId)) {
			errors.push(`documentMedia "${media.legacyId}" is not a known article or page`)
		}
		if (!inventory.documentsWithMedia.includes(media.legacyId)) continue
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

	const importedPhotoMatched = contract.attachments.filter(
		(a) => a.action === 'import' && a.canonical?.collection === 'photos',
	).length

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

	if (importedPhotoMatched > inventory.masterMatched.size) {
		errors.push(
			`imported photo count ${importedPhotoMatched} exceeds matched masters ${inventory.masterMatched.size}`,
		)
	}

	return { errors, blocking, counts }
}
