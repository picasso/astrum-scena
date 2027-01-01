import type { Locale } from '@picasso-ai/astrum-scena/migration'
import { describe, expect, it } from 'vitest'

import { readDataFixture } from './__fixtures__/migration/site.ts'
import {
	type ContentDecisions,
	type DecisionInventory,
	parseContentDecisions,
	reconcileDecisions,
	unshownPhotos,
	unsidedRestores,
} from './decisions.ts'

const LOCALES: readonly Locale[] = ['en', 'ru']

const ALL_ROLES = new Set(['grid', 'hero', 'thumbnail', 'viewer'])

// the inventory of the synthetic site
function inventory(overrides: Partial<DecisionInventory> = {}): DecisionInventory {
	return {
		albums: ['wp:album:1010', 'wp:album:1011', 'wp:album:1012'],
		attachments: [1101, 1102, 1103, 1104, 1105, 1106, 1107].map((id) => `wp:attachment:${id}`),
		articles: ['wp:article:1020', 'wp:article:1030'],
		pages: ['wp:page:1001', 'wp:page:1002', 'wp:page:1003'],
		locales: ['ru', 'en'],
		skippedArticles: new Set(),
		unknownFormats: [],
		albumAttachmentIds: new Map([['wp:album:1012', [1106, 1107]]]),
		masterMatched: new Set([1101, 1102, 1106, 1107].map((id) => `wp:attachment:${id}`)),
		activePhotoRoles: new Map([
			['salt-dawn', ALL_ROLES],
			['salt-crust', ALL_ROLES],
		]),
		documentsWithMedia: [],
		documentInProseIds: new Map(),
		documentGalleryIds: new Map(),
		randomGalleries: new Map(),
		photoSides: new Map(),
		aboutGalleries: [],
		aboutInProseIds: [],
		...overrides,
	}
}

const contract = async (): Promise<ContentDecisions> =>
	parseContentDecisions(await readDataFixture('decisions'), LOCALES)

// the raw fixture with one attachment decision replaced, for the schema rules
async function rawWithAttachment(legacyId: string, decision: Record<string, unknown>) {
	const raw = (await readDataFixture('decisions')) as {
		attachments: Record<string, unknown>[]
	}
	raw.attachments = raw.attachments.map((entry) =>
		entry.legacyId === legacyId ? { legacyId, ...decision } : entry,
	)
	return raw
}

describe('parseContentDecisions', () => {
	it('never inherits a legacy publish: published needs provenance', async () => {
		const raw = await rawWithAttachment('wp:attachment:1101', {
			action: 'import',
			canonical: { collection: 'photos', id: 'harbor-pier' },
			reason: 'published without an owner act',
			publicationIntent: 'published',
		})
		expect(() => parseContentDecisions(raw, LOCALES)).toThrow(
			'published intent requires explicit owner provenance',
		)
	})

	it('cannot publish an entity awaiting its images', async () => {
		const raw = await rawWithAttachment('wp:attachment:1101', {
			action: 'import',
			canonical: { collection: 'photos', id: 'harbor-pier' },
			reason: 'a photo whose images come later',
			publicationIntent: 'published',
			publicationStage: 'awaiting-images',
			provenance: { source: 'image-activation' },
		})
		expect(() => parseContentDecisions(raw, LOCALES)).toThrow(
			'cannot be published before its images are active',
		)
	})

	it('keeps absolute paths out of free text', async () => {
		const raw = await rawWithAttachment('wp:attachment:1103', {
			action: 'exclude',
			// joined, so the repository's local-path gate does not take the probe for a real path
			reason: `see ${['', 'masters', 'list'].join('/')}`,
		})
		expect(() => parseContentDecisions(raw, LOCALES)).toThrow(
			'must not contain an absolute filesystem path',
		)
	})
})

describe('reconcileDecisions', () => {
	it('accepts the synthetic contract over its inventory', async () => {
		const report = reconcileDecisions(await contract(), inventory(), {
			watermark: 'wp:attachment:1105',
		})
		expect(report.errors).toEqual([])
		expect(report.blocking).toEqual([])
		expect(report.counts).toMatchObject({ albums: 3, attachments: 7, articles: 2, pages: 3 })
	})

	it('names a legacy ID without a disposition and one the corpus lacks', async () => {
		const report = reconcileDecisions(
			await contract(),
			inventory({ albums: ['wp:album:1010', 'wp:album:1012', 'wp:album:1013'] }),
		)
		expect(report.errors).toContain(
			'albums: unknown legacy ID "wp:album:1011" (not in the legacy corpus)',
		)
		expect(report.errors).toContain('albums: missing disposition for legacy ID "wp:album:1013"')
	})

	it('rejects a provenance source that is not an owner act', async () => {
		const decisions = await contract()
		const renamed: ContentDecisions = {
			...decisions,
			pages: decisions.pages.map((page) =>
				page.legacyId === 'wp:page:1003'
					? { ...page, provenance: { source: 'legacy-publish' } }
					: page,
			),
		}
		const report = reconcileDecisions(renamed, inventory())
		expect(report.errors.join('\n')).toContain('legacy-publish')
	})

	it('checks the watermark and dynamic album anchors of the source config only when set', async () => {
		const decisions = await contract()
		expect(reconcileDecisions(decisions, inventory()).errors).toEqual([])
		const anchored = reconcileDecisions(decisions, inventory(), {
			watermark: 'wp:attachment:1106',
			dynamicAlbum: 'wp:album:1012',
		})
		expect(anchored.errors).toContain(
			'watermark wp:attachment:1106 must be action=exclude, got "import"',
		)
		expect(anchored.errors).toContain(
			'dynamic album wp:album:1012 must be action=transform, got "import"',
		)
	})

	it('fails on a configured anchor that no decision of the contract has', async () => {
		const report = reconcileDecisions(await contract(), inventory(), {
			watermark: 'wp:attachment:1199',
			dynamicAlbum: 'wp:album:1099',
		})
		expect(report.errors).toContain(
			'watermark wp:attachment:1199 (anchors.watermark) has no attachment decision in the contract',
		)
		expect(report.errors).toContain(
			'dynamic album wp:album:1099 (anchors.dynamicAlbum) has no album decision in the contract',
		)
	})

	it('fails a published photo absent from the active images', async () => {
		const report = reconcileDecisions(
			await contract(),
			inventory({ activePhotoRoles: new Map([['salt-dawn', ALL_ROLES]]) }),
		)
		expect(report.errors.join('\n')).toContain('salt-crust')
	})

	// a published photo whose decision names no publication stage
	const publishedPier = async (): Promise<ContentDecisions> => {
		const decisions = await contract()
		return {
			...decisions,
			attachments: decisions.attachments.map((attachment) =>
				attachment.legacyId === 'wp:attachment:1101'
					? {
							...attachment,
							publicationIntent: 'published',
							provenance: { source: 'owner-review' },
						}
					: attachment,
			),
		}
	}

	it('needs every required role of a published photo in the active images', async () => {
		const decisions = await publishedPier()
		expect(reconcileDecisions(decisions, inventory()).errors).toEqual([
			'published "wp:attachment:1101" → harbor-pier is not present in the active image descriptor',
		])
		const active = (roles: Set<string>) =>
			inventory({
				activePhotoRoles: new Map([
					...inventory().activePhotoRoles,
					['harbor-pier', roles],
				]),
			})
		expect(reconcileDecisions(decisions, active(new Set(['grid', 'viewer']))).errors).toEqual([
			'published "wp:attachment:1101" → harbor-pier is missing required surface roles: hero, thumbnail',
		])
		expect(reconcileDecisions(decisions, active(ALL_ROLES)).errors).toEqual([])
	})

	it('reports a published current-active photo without images once', async () => {
		const report = reconcileDecisions(
			await contract(),
			inventory({ activePhotoRoles: new Map([['salt-dawn', ALL_ROLES]]) }),
		)
		expect(report.errors).toEqual([
			'current-active "wp:attachment:1107" → salt-crust is not present in the active image descriptor',
		])
	})

	it('binds an About gallery to its position among all galleries of the page', async () => {
		const decisions = await contract()
		const withGalleries = (...refs: string[]): ContentDecisions => ({
			...decisions,
			aboutMedia: {
				...decisions.aboutMedia!,
				galleries: refs.map((ref) => ({
					ref,
					legacyAttachmentId: 1101,
					disposition: 'exclude',
					reason: 'a gallery the page no longer needs',
					reviewItems: [],
				})),
			},
		})
		// the first gallery of the page shows no photo, so it needs no entry
		const second = inventory({ aboutGalleries: [{ position: 1, photoIds: [1101, 1103] }] })
		expect(reconcileDecisions(withGalleries('gallery[1] harbor'), second).errors).toEqual([])
		expect(reconcileDecisions(withGalleries('gallery[0] harbor'), second).errors).toEqual([
			'aboutMedia gallery at position 1 must have a ref starting with "gallery[1]", got "gallery[0] harbor"',
		])
		const both = inventory({
			aboutGalleries: [
				{ position: 1, photoIds: [1103] },
				{ position: 2, photoIds: [1101] },
			],
		})
		expect(
			reconcileDecisions(withGalleries('gallery[1] harbor', 'gallery[2] salt'), both).errors,
		).toEqual([
			'aboutMedia gallery "gallery[1] harbor" references attachment 1101 not in source gallery 1 [1103]',
		])
		expect(reconcileDecisions(withGalleries(), second).errors).toEqual([
			'aboutMedia expects 1 galleries, contract has 0',
		])
	})

	it('takes the count of the masters no photo took from the contract alone', async () => {
		const decisions = await contract()
		const counted: ContentDecisions = {
			...decisions,
			extraMasters: { ...decisions.extraMasters, count: 412 },
		}
		const report = reconcileDecisions(counted, inventory())
		expect(report.errors).toEqual([])
		expect(report.counts.extraMasters).toBe(412)
	})

	it('accepts an About restore of an active photo placed in one locale', async () => {
		const decisions = await contract()
		const restored: ContentDecisions = {
			...decisions,
			aboutMedia: {
				...decisions.aboutMedia!,
				inProse: [
					{
						ref: 'the portrait of the author',
						legacyAttachmentId: 1106,
						disposition: 'restore',
						canonicalPhotoId: 'salt-dawn',
						stage: 'current-active',
						placement: { ru: 'Синтетическая' },
						reason: 'the portrait returns to the page',
						provenance: { source: 'owner-review' },
						reviewItems: [],
					},
				],
			},
		}
		expect(reconcileDecisions(restored, inventory({ aboutInProseIds: [1106] })).errors).toEqual(
			[],
		)
	})

	it('covers the inline images of a document with documentMedia as an exact set', async () => {
		const decisions = await contract()
		const withImage = inventory({
			documentsWithMedia: ['wp:article:1020'],
			documentInProseIds: new Map([['wp:article:1020', [7]]]),
		})
		expect(reconcileDecisions(decisions, withImage).errors).toEqual([
			'documentMedia: missing disposition for legacy ID "wp:article:1020" (inline images 7)',
		])
		const covered = (ids: number[]): ContentDecisions => ({
			...decisions,
			documentMedia: [
				{
					legacyId: 'wp:article:1020',
					inProseAttachmentIds: ids,
					disposition: 'exclude',
					reason: 'an inline image the article no longer needs',
					restores: [],
					randomGalleries: [],
					reviewItems: [],
				},
			],
		})
		expect(reconcileDecisions(covered([7]), withImage).errors).toEqual([])
		expect(reconcileDecisions(covered([7, 8]), withImage).errors).toEqual([
			'documentMedia "wp:article:1020" inProseAttachmentIds [7, 8] disagree with the inline images of its body [7]',
		])
	})
})

// the parsed contract with one album, attachment or document decision changed
async function edited(
	group: 'albums' | 'articles' | 'attachments' | 'pages',
	legacyId: string,
	change: Record<string, unknown>,
	rest: Record<string, unknown> = {},
	locales: readonly Locale[] = LOCALES,
): Promise<ContentDecisions> {
	const raw = (await readDataFixture('decisions')) as Record<string, Record<string, unknown>[]>
	const rows = raw[group]!.map((entry) =>
		entry.legacyId === legacyId ? { ...entry, ...change } : entry,
	)
	return parseContentDecisions({ ...raw, [group]: rows, ...rest }, locales)
}

describe('what the import would stop on', () => {
	it('imports a photo without a master as a draft', async () => {
		const report = reconcileDecisions(await contract(), inventory({ masterMatched: new Set() }))
		expect(report.errors).toEqual([])
		expect(report.counts.masterMatched).toBe(0)
	})

	it('names every action and collection the import has no way for, at once', async () => {
		const wrong = await edited(
			'articles',
			'wp:article:1020',
			{ canonical: { collection: 'pages', id: 'field-notes' } },
			{
				pages: [
					...['wp:page:1001', 'wp:page:1002'].map((legacyId) => ({
						legacyId,
						action: 'exclude',
						reason: 'a root',
					})),
					{
						legacyId: 'wp:page:1003',
						action: 'transform',
						canonical: { collection: 'courses', id: 'about' },
						reason: 'a page',
					},
				],
			},
		)
		wrong.albums[1] = { ...wrong.albums[1]!, action: 'transform' }
		wrong.attachments[0]!.canonical!.collection = 'albums'
		expect(reconcileDecisions(wrong, inventory()).errors).toEqual([
			'albums "wp:album:1011": transform is only for the dynamic album (anchors.dynamicAlbum of the migration source config)',
			'attachments "wp:attachment:1101": import → albums is not supported; use import → photos',
			'articles "wp:article:1020": import → pages is not supported; use import → articles or transform → courses',
			'pages "wp:page:1003": transform → courses is not supported; use import → pages',
		])
		// an article whose post format is skipped is not imported, whatever its decision
		expect(
			reconcileDecisions(
				await edited('articles', 'wp:article:1020', {
					canonical: { collection: 'pages', id: 'field-notes' },
				}),
				inventory({ skippedArticles: new Set(['wp:article:1020']) }),
			).errors,
		).toEqual([])
	})

	it('needs the exact list of the attachments an album lacks', async () => {
		const withMissing = inventory({
			albumAttachmentIds: new Map([['wp:album:1012', [1106, 1107, 1198, 1199]]]),
		})
		const errors = async (missingAttachments?: number[]) =>
			reconcileDecisions(
				await edited(
					'albums',
					'wp:album:1012',
					missingAttachments ? { missingAttachments } : {},
				),
				withMissing,
			).errors
		expect(await errors()).toEqual([
			'albums "wp:album:1012" shows attachments the corpus lacks: 1198, 1199; list them in missingAttachments to import the album without them',
		])
		expect(await errors([1198, 1199])).toEqual([])
		expect(await errors([1199, 1107])).toEqual([
			'albums "wp:album:1012" shows attachments the corpus lacks: 1198; list them in missingAttachments to import the album without them',
			'albums "wp:album:1012" missingAttachments names attachments that are not missing from its galleries: 1107',
		])
		const excluded = (await contract()).albums.find((entry) => entry.action !== 'import')!
		expect(
			reconcileDecisions(
				await edited('albums', excluded.legacyId, { missingAttachments: [1199] }),
				inventory(),
			).errors,
		).toEqual([
			`albums "${excluded.legacyId}": only an imported album may set missingAttachments`,
		])
	})

	it('names an album without a photo, with one left out and with a draft cover', async () => {
		const albumOf = (ids: number[]) =>
			inventory({ albumAttachmentIds: new Map([['wp:album:1012', ids]]) })
		const decisions = await contract()
		expect(reconcileDecisions(decisions, albumOf([])).errors).toEqual([
			'albums "wp:album:1012" has no photo to show; exclude it',
		])
		expect(reconcileDecisions(decisions, albumOf([1106, 1103])).errors).toEqual([
			'albums "wp:album:1012" shows attachments the contract does not import: 1103; import them or name the photo each repeats in duplicateOf',
		])
		const draftCover = reconcileDecisions(decisions, albumOf([1101, 1106]))
		expect(draftCover.errors).toEqual([
			'albums "wp:album:1012" is published with the draft photo harbor-pier as its cover; publish the photo or leave the album a draft',
		])
		expect(draftCover.notices).toEqual([])
	})

	it('builds a published album without its draft photos and names them', async () => {
		const withDraft = inventory({
			albumAttachmentIds: new Map([['wp:album:1012', [1106, 1102, 1107, 1101]]]),
		})
		const report = reconcileDecisions(await contract(), withDraft)
		expect(report.errors).toEqual([])
		expect(report.blocking).toEqual([])
		expect(report.notices).toEqual([
			'published album "salt-flats" is built without its draft photos: harbor-lighthouse, harbor-pier',
		])
		const draftAlbum = await edited('albums', 'wp:album:1012', { publicationIntent: 'draft' })
		expect(reconcileDecisions(draftAlbum, withDraft).notices).toEqual([])
	})

	it('takes a duplicate as the imported photo it repeats, and only as that', async () => {
		const album = inventory({
			albumAttachmentIds: new Map([['wp:album:1012', [1106, 1103, 1107]]]),
		})
		const errors = async (duplicateOf: string) =>
			reconcileDecisions(
				await edited('attachments', 'wp:attachment:1103', { duplicateOf }),
				album,
			).errors.filter((error) => error.startsWith('attachments'))
		expect(await errors('wp:attachment:1106')).toEqual([])
		expect(await errors('wp:attachment:1104')).toEqual([
			'attachments "wp:attachment:1103": duplicateOf "wp:attachment:1104" is not imported',
		])
		expect(await errors('wp:attachment:1103')).toEqual([
			'attachments "wp:attachment:1103": duplicateOf "wp:attachment:1103" is the attachment itself',
		])
		const chain = await edited('attachments', 'wp:attachment:1103', {
			duplicateOf: 'wp:attachment:1104',
		})
		chain.attachments[3]!.duplicateOf = 'wp:attachment:1106'
		expect(reconcileDecisions(chain, inventory()).errors).toEqual([
			'attachments "wp:attachment:1103": duplicateOf "wp:attachment:1104" is a duplicate itself; name the imported attachment',
		])
		expect(
			reconcileDecisions(
				await edited('attachments', 'wp:attachment:1101', {
					duplicateOf: 'wp:attachment:1106',
				}),
				inventory(),
			).errors,
		).toEqual([
			'attachments "wp:attachment:1101": only an excluded attachment may set duplicateOf',
		])
	})

	it('restores only an imported photo of the document, once', async () => {
		const withImages = inventory({
			documentsWithMedia: ['wp:article:1030', 'wp:page:1001'],
			documentInProseIds: new Map([
				['wp:article:1030', [1101, 1103]],
				['wp:page:1001', [1101]],
			]),
		})
		const restore = (legacyAttachmentId: number) => ({
			legacyAttachmentId,
			placement: { ru: 'Запись' },
		})
		const media = (legacyId: string, ids: number[], restores: unknown[]) => ({
			legacyId,
			inProseAttachmentIds: ids,
			disposition: 'defer',
			reason: 'back into the text',
			restores,
		})
		const decisions = await edited(
			'articles',
			'',
			{},
			{
				documentMedia: [
					media('wp:article:1030', [1101, 1103], [1101, 1101, 1103, 1107].map(restore)),
					media('wp:page:1001', [1101], [restore(1101)]),
				],
			},
		)
		expect(reconcileDecisions(decisions, withImages).errors).toEqual([
			'documentMedia "wp:article:1030" restores attachment 1101 more than once',
			'documentMedia "wp:article:1030" restores attachment 1103, which the contract does not import',
			'documentMedia "wp:article:1030" restores attachment 1107, which the document does not show',
			'documentMedia "wp:page:1001" restores photos into a document that is not imported',
		])
	})

	it('names two places of one photo in one locale, and takes one place in each', async () => {
		const errors = async (first: object, second: object) =>
			reconcileDecisions(
				await edited(
					'attachments',
					'wp:attachment:1103',
					{ duplicateOf: 'wp:attachment:1101' },
					{
						documentMedia: [
							{
								legacyId: 'wp:article:1030',
								inProseAttachmentIds: [1101, 1103],
								disposition: 'defer',
								reason: 'back into the text',
								restores: [
									{ legacyAttachmentId: 1101, placement: first },
									{ legacyAttachmentId: 1103, placement: second },
								],
							},
						],
					},
				),
				inventory({
					documentsWithMedia: ['wp:article:1030'],
					documentInProseIds: new Map([['wp:article:1030', [1101, 1103]]]),
				}),
			).errors
		expect(await errors({ ru: 'Запись' }, { en: 'A blog' })).toEqual([])
		expect(await errors({ ru: 'Запись' }, { ru: 'Запись' })).toEqual([])
		expect(await errors({ ru: 'Запись' }, { ru: 'блога' })).toEqual([
			'documentMedia "wp:article:1030" restores attachment 1103 → harbor-pier before "блога" of the ru text, where the same photo stands before "Запись"; keep one anchor',
		])
	})

	it('needs an import decision for an About photo whose images are all active', async () => {
		const raw = (await readDataFixture('decisions')) as { aboutMedia: object }
		const decisions = parseContentDecisions(
			{
				...raw,
				aboutMedia: {
					...raw.aboutMedia,
					inProse: [
						{
							ref: 'the portrait',
							legacyAttachmentId: 1106,
							disposition: 'restore',
							canonicalPhotoId: 'portrait',
							stage: 'current-active',
							placement: { ru: 'Синтетическая' },
							reason: 'the portrait of the author',
							provenance: { source: 'owner-review' },
						},
					],
				},
			},
			LOCALES,
		)
		const active = new Map([...inventory().activePhotoRoles, ['portrait', ALL_ROLES]] as const)
		expect(
			reconcileDecisions(
				decisions,
				inventory({ aboutInProseIds: [1106], activePhotoRoles: active }),
			).errors,
		).toEqual([
			'about restore "the portrait" → portrait (current-active) has no matching photo import decision',
		])
	})

	it('restores a random gallery with enough wide photos of the import', async () => {
		const base = await contract()
		const media = (randomGalleries: unknown[]) =>
			parseContentDecisions(
				{
					...base,
					documentMedia: [
						{
							legacyId: 'wp:article:1030',
							galleryAttachmentIds: [1101],
							disposition: 'defer',
							reason: 'back into the text',
							randomGalleries,
						},
					],
				},
				LOCALES,
			)
		const gallery = (position: number, randomCount: number) => ({
			position,
			randomCount,
			placement: { ru: 'Запись' },
		})
		const errors = (...galleries: unknown[]) =>
			reconcileDecisions(
				media(galleries),
				inventory({
					documentsWithMedia: ['wp:article:1030'],
					documentGalleryIds: new Map([['wp:article:1030', [1101]]]),
					randomGalleries: new Map([
						[
							'wp:article:1030',
							[
								{
									position: 1,
									photoIds: [1101, 1106, 1107, 1105],
									wideIds: [1101, 1106, 1105],
								},
							],
						],
					]),
				}),
			).errors.filter((error) => error.includes('random gallery'))
		expect(errors(gallery(1, 2))).toEqual([])
		expect(errors(gallery(1, 3), gallery(1, 2), gallery(0, 1))).toEqual([
			'documentMedia "wp:article:1030" random gallery 1 shows 3 photos, but only 2 of its photos are imported and at least 4:3 wide',
			'documentMedia "wp:article:1030" random gallery 1 is there more than once',
			'documentMedia "wp:article:1030" random gallery 0: the text has no random gallery with photos at this position',
		])
		const published = (drafts: number[], intent: 'draft' | 'published' = 'published') => {
			const parsed = media([gallery(1, 2)])
			const report = reconcileDecisions(
				{
					...parsed,
					articles: parsed.articles.map((entry) => ({
						...entry,
						publicationIntent: intent,
					})),
					attachments: parsed.attachments.map((entry) => ({
						...entry,
						publicationIntent: drafts.includes(Number(entry.legacyId.split(':')[2]))
							? ('draft' as const)
							: ('published' as const),
					})),
				},
				inventory({
					randomGalleries: new Map([
						[
							'wp:article:1030',
							[
								{
									position: 1,
									photoIds: [1101, 1102, 1106, 1107],
									wideIds: [1101, 1106, 1107],
								},
							],
						],
					]),
				}),
			)
			const ofGallery = (lines: string[]) =>
				lines.filter((line) => line.includes('random gallery'))
			return { errors: ofGallery(report.errors), notices: ofGallery(report.notices) }
		}
		expect(published([])).toEqual({ errors: [], notices: [] })
		expect(published([1101, 1102])).toEqual({
			errors: [],
			notices: [
				'documentMedia "wp:article:1030" random gallery 1 of a published document is shown without its draft photos: harbor-pier, harbor-lighthouse',
			],
		})
		expect(published([1101, 1106])).toEqual({
			errors: [
				'documentMedia "wp:article:1030" random gallery 1 of a published document shows 2 photos, but only 1 of its photos are published and at least 4:3 wide; its drafts: harbor-pier, salt-dawn',
			],
			notices: [],
		})
		expect(published([1101, 1106], 'draft')).toEqual({ errors: [], notices: [] })
		expect(() => media([{ position: 1, randomCount: 2 }])).toThrow(
			'a random gallery requires at least one per-locale placement anchor',
		)
	})

	it('names a restore the old site showed on the right while no side is given', async () => {
		const base = await contract()
		const sided = (position?: string) =>
			unsidedRestores(
				parseContentDecisions(
					{
						...base,
						documentMedia: [
							{
								legacyId: 'wp:article:1030',
								inProseAttachmentIds: [1101, 1106],
								disposition: 'defer',
								reason: 'back into the text',
								restores: [1101, 1106].map((legacyAttachmentId) => ({
									legacyAttachmentId,
									placement: { ru: 'Запись' },
									...(position ? { position } : {}),
								})),
							},
						],
					},
					LOCALES,
				),
				inventory({
					photoSides: new Map([
						[
							'wp:article:1030',
							new Map([
								[1101, 'right'],
								[1106, 'left'],
							] as const),
						],
					]),
				}),
			)
		expect(sided()).toEqual([{ legacyId: 'wp:article:1030', attachmentIds: [1101] }])
		expect(sided('left')).toEqual([])
	})

	it('counts as shown only what an album or a restore shows', async () => {
		const base = await contract()
		const unshown = (extra: object) =>
			unshownPhotos(
				parseContentDecisions(
					{
						...base,
						albums: base.albums.map((album) => ({
							legacyId: album.legacyId,
							action: 'exclude',
							reason: 'no album',
						})),
						documentMedia: [
							{
								legacyId: 'wp:article:1030',
								galleryAttachmentIds: [1101],
								disposition: 'defer',
								reason: 'left for later',
								...extra,
							},
						],
					},
					LOCALES,
				),
				inventory({
					documentGalleryIds: new Map([['wp:article:1030', [1101]]]),
					randomGalleries: new Map([
						[
							'wp:article:1030',
							[{ position: 0, photoIds: [1101, 1106], wideIds: [1101] }],
						],
					]),
				}),
			)
		const placement = { ru: 'Запись' }
		expect(unshown({})).toContain('wp:attachment:1101')
		expect(unshown({ restores: [{ legacyAttachmentId: 1101, placement }] })).not.toContain(
			'wp:attachment:1101',
		)
		expect(
			unshown({ randomGalleries: [{ position: 0, randomCount: 1, placement }] }),
		).not.toContain('wp:attachment:1101')
		// a photo too narrow for the gallery is never drawn
		expect(
			unshown({ randomGalleries: [{ position: 0, randomCount: 1, placement }] }),
		).toContain('wp:attachment:1106')
	})

	it('takes a side only from a restored About photo', async () => {
		const base = await contract()
		const errors = (position?: 'right') =>
			reconcileDecisions(
				{
					...base,
					aboutMedia: {
						legacyId: 'wp:page:1003',
						galleries: [],
						inProse: [
							{
								ref: 'the pier',
								legacyAttachmentId: 1101,
								disposition: 'defer',
								...(position ? { position } : {}),
								reason: 'later',
								reviewItems: [],
							},
						],
					},
				},
				inventory({ aboutInProseIds: [1101] }),
			).errors.filter((error) => error.includes('only restore'))
		expect(errors()).toEqual([])
		expect(errors('right')).toEqual([
			'about reference "the pier": only restore may set a position',
		])
	})

	it('restores into a published About page only a published photo with active images', async () => {
		const base = await contract()
		const errors = (publicationIntent: 'draft' | 'published') =>
			reconcileDecisions(
				{
					...base,
					pages: base.pages.map((page) =>
						page.legacyId === 'wp:page:1003'
							? {
									...page,
									publicationIntent,
									provenance: { source: 'owner-review' },
								}
							: page,
					),
					aboutMedia: {
						legacyId: 'wp:page:1003',
						galleries: [],
						inProse: [
							{
								ref: 'the pier',
								legacyAttachmentId: 1101,
								disposition: 'restore',
								canonicalPhotoId: 'harbor-pier',
								stage: 'awaiting-images',
								placement: { ru: 'Синтетическая' },
								reason: 'back into the text',
								provenance: { source: 'owner-review' },
								reviewItems: [],
							},
						],
					},
				},
				inventory({ aboutInProseIds: [1101] }),
			).errors.filter((error) => error.startsWith('about restore'))
		expect(errors('draft')).toEqual([])
		expect(errors('published')).toEqual([
			'about restore "the pier" → harbor-pier into the published page "wp:page:1003", but the photo is a draft; publish it or leave the page a draft',
			'about restore "the pier" → harbor-pier into the published page without its active images: grid, hero, thumbnail, viewer',
		])
		base.attachments[0] = { ...base.attachments[0]!, publicationIntent: 'published' }
		expect(errors('published')).toEqual([
			'about restore "the pier" → harbor-pier into the published page without its active images: grid, hero, thumbnail, viewer',
		])
	})

	it('restores into a published document only a published photo with active images', async () => {
		const decisions = await edited(
			'articles',
			'',
			{},
			{
				documentMedia: [
					{
						legacyId: 'wp:article:1020',
						inProseAttachmentIds: [1101, 1106],
						disposition: 'defer',
						reason: 'back into the text',
						restores: [1101, 1106].map((legacyAttachmentId) => ({
							legacyAttachmentId,
							placement: { ru: 'Первый' },
						})),
					},
				],
			},
		)
		const withImages = inventory({
			documentsWithMedia: ['wp:article:1020'],
			documentInProseIds: new Map([['wp:article:1020', [1101, 1106]]]),
		})
		const noImages =
			'documentMedia "wp:article:1020" restores attachment 1101 → harbor-pier into a published document without its active images: grid, hero, thumbnail, viewer'
		expect(reconcileDecisions(decisions, withImages).errors).toEqual([
			'documentMedia "wp:article:1020" restores attachment 1101 → harbor-pier into a published document, but the photo is a draft; publish it or leave the document a draft',
			noImages,
		])
		decisions.attachments[0] = {
			...decisions.attachments[0]!,
			publicationIntent: 'published',
		}
		const published = reconcileDecisions(decisions, withImages).errors
		expect(published.filter((error) => error.startsWith('documentMedia'))).toEqual([noImages])
	})

	it('keeps the open items of a restore and of the media of a document blocking', async () => {
		const decisions = await edited(
			'articles',
			'',
			{},
			{
				documentMedia: [
					{
						legacyId: 'wp:article:1030',
						inProseAttachmentIds: [1101],
						disposition: 'defer',
						reason: 'back into the text',
						restores: [{ legacyAttachmentId: 1101, reviewItems: ['find a place'] }],
						reviewItems: ['look at the text'],
					},
				],
			},
		)
		const report = reconcileDecisions(
			decisions,
			inventory({
				documentsWithMedia: ['wp:article:1030'],
				documentInProseIds: new Map([['wp:article:1030', [1101]]]),
			}),
		)
		expect(report.errors).toEqual([])
		expect(report.blocking).toEqual([
			'wp:article:1030: look at the text',
			'wp:article:1030 photo 1101: find a place',
		])
	})

	it('needs no proof of a text of its own on a site of one locale, which translates nothing', async () => {
		const change = { translationAction: 'not-needed', provenance: undefined }
		await expect(edited('articles', 'wp:article:1030', change)).rejects.toThrow('provenance')
		const single = await edited('articles', 'wp:article:1030', change, {}, ['ru'])
		expect(reconcileDecisions(single, inventory({ locales: ['ru'] })).errors).toEqual([
			'articles "wp:article:1020": a site of one locale has no translations; use translationAction not-needed',
		])
	})

	it('names an unknown post format and an album ID the core derives', async () => {
		const decisions = await edited('albums', 'wp:album:1012', {
			canonical: { collection: 'albums', id: 'favorites' },
		})
		expect(
			reconcileDecisions(
				decisions,
				inventory({ unknownFormats: ['wp:article:1030 (video)'] }),
			).errors,
		).toEqual([
			'Post formats missing from postFormats of the migration source config, which names each as article or skip: wp:article:1030 (video)',
			'albums "wp:album:1012": "favorites" is the ID of an album the core derives; choose another',
		])
	})

	it('treats the About page as any document in a contract without aboutMedia', async () => {
		const raw = (await readDataFixture('decisions')) as Record<string, unknown>
		delete raw.aboutMedia
		const decisions = parseContentDecisions(raw, LOCALES)
		const report = reconcileDecisions(
			decisions,
			inventory({
				documentsWithMedia: ['wp:page:1003'],
				documentInProseIds: new Map([['wp:page:1003', [1106]]]),
			}),
		)
		expect(report.errors).toEqual([
			'documentMedia: missing disposition for legacy ID "wp:page:1003" (inline images 1106)',
		])
	})
})

describe('documentMedia', () => {
	it('names the gallery or the inline attachments of its document', async () => {
		const raw = (await readDataFixture('decisions')) as Record<string, unknown>
		raw.documentMedia = [{ legacyId: 'wp:article:1020', disposition: 'defer', reason: 'later' }]
		expect(() => parseContentDecisions(raw, LOCALES)).toThrow(
			'documentMedia requires galleryAttachmentIds, inProseAttachmentIds or randomGalleries',
		)
	})

	it('may leave out a document whose only media is a gallery of every folder', async () => {
		const raw = (await readDataFixture('decisions')) as Record<string, unknown>
		const everyFolder = inventory({
			randomGalleries: new Map([
				[
					'wp:article:1020',
					[{ position: 0, photoIds: [1106, 1107], wideIds: [1106, 1107] }],
				],
			]),
		})
		const errors = (rows: unknown[]) =>
			reconcileDecisions(
				parseContentDecisions({ ...raw, documentMedia: rows }, LOCALES),
				everyFolder,
			).errors
		const row = {
			legacyId: 'wp:article:1020',
			disposition: 'defer',
			reason: 'back into the text',
			randomGalleries: [{ position: 0, randomCount: 2, placement: { ru: 'Первый' } }],
		}
		expect(errors([])).toEqual([])
		expect(errors([row])).toEqual([])
		expect(errors([{ ...row, galleryAttachmentIds: [1106] }])).toEqual([
			'documentMedia "wp:article:1020" galleryAttachmentIds [1106] disagree with the normalized galleries []',
		])
		expect(errors([{ ...row, legacyId: 'wp:article:1030' }])).toContainEqual(
			expect.stringContaining('unknown legacy ID "wp:article:1030"'),
		)
	})
})
