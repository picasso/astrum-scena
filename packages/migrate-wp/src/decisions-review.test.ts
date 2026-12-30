import { describe, expect, it } from 'vitest'

import { readDataFixture } from './__fixtures__/migration/site.ts'
import { type DecisionInventory, parseContentDecisions } from './decisions.ts'
import { serializeDecisionsReview } from './decisions-review.ts'

const ALL_ROLES = new Set(['grid', 'hero', 'thumbnail', 'viewer'])

const inventory: DecisionInventory = {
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
	aboutGalleries: [],
	randomGalleries: new Map(),
	photoSides: new Map(),
	aboutInProseIds: [],
}

describe('serializeDecisionsReview', () => {
	it('renders the contract for the owner under the command that regenerates it', async () => {
		const contract = parseContentDecisions(await readDataFixture('decisions'), ['en', 'ru'])
		const markdown = serializeDecisionsReview(contract, inventory)
		expect(markdown).toContain(
			'<!-- GENERATED FILE — do not edit. Регенерация: astrum-scena-migrate-wp decisions:review. -->',
		)
		expect(markdown).toContain('# Review-пакет редакционных решений')
		expect(markdown).toContain('## About embedded media (`wp:page:1003`)')
		expect(markdown).toContain('content-decisions.yaml')
		expect(markdown).toContain('salt-flats')
		// a deterministic projection
		expect(serializeDecisionsReview(contract, inventory)).toBe(markdown)
	})
})
