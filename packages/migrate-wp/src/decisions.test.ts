import type { Locale } from '@picasso-ai/astrum-scena/migration'
import { describe, expect, it } from 'vitest'

import { readDataFixture } from './__fixtures__/migration/site.ts'
import {
	type ContentDecisions,
	type DecisionInventory,
	parseContentDecisions,
	reconcileDecisions,
} from './decisions.ts'

const LOCALES: readonly Locale[] = ['en', 'ru']

const ALL_ROLES = new Set(['grid', 'hero', 'thumbnail', 'viewer'])

// the inventory of the synthetic site after its import
function inventory(overrides: Partial<DecisionInventory> = {}): DecisionInventory {
	return {
		albums: ['wp:album:1010', 'wp:album:1011', 'wp:album:1012'],
		attachments: [1101, 1102, 1103, 1104, 1105, 1106, 1107].map((id) => `wp:attachment:${id}`),
		articles: ['wp:article:1020', 'wp:article:1030'],
		pages: ['wp:page:1001', 'wp:page:1002', 'wp:page:1003'],
		masterMatched: new Set([1101, 1102, 1106, 1107].map((id) => `wp:attachment:${id}`)),
		extraMastersCount: 34,
		importedCanonical: new Set([
			'albums/salt-flats',
			'articles/field-notes',
			'pages/about',
			'photos/harbor-pier',
		]),
		activePhotoRoles: new Map([
			['salt-dawn', ALL_ROLES],
			['salt-crust', ALL_ROLES],
		]),
		documentsWithGalleries: [],
		documentGalleryIds: new Map(),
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
})
