import { describe, expect, it } from 'vitest'

import { readDataFixture } from './__fixtures__/migration/site.ts'
import { parseTaxonomyAliases } from './taxonomy-aliases.ts'

describe('parseTaxonomyAliases', () => {
	it('parses the synthetic aliases', async () => {
		const aliases = parseTaxonomyAliases(await readDataFixture('taxonomyAliases'))
		expect(aliases.locationAliases).toEqual({ 'northern-coast': 'amber-bay' })
	})

	it('rejects an alias target that is not a kebab id and an unknown key', async () => {
		const raw = (await readDataFixture('taxonomyAliases')) as Record<string, unknown>
		expect(() => parseTaxonomyAliases({ ...raw, tagAliases: { dusk: 'Dusk Light' } })).toThrow()
		expect(() => parseTaxonomyAliases({ ...raw, extra: [] })).toThrow()
	})
})
