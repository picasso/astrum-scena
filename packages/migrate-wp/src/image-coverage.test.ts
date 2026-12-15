import type { ContentEntry } from '@picasso-ai/astrum-scena/migration'
import { describe, expect, it } from 'vitest'

import { assertPublishedMediaCovered } from './image-coverage.ts'
import type { PhotoData } from './site.ts'

const photo = (id: string, status: 'draft' | 'published') =>
	({ id, data: { status } }) as unknown as ContentEntry<PhotoData>

const ALL_ROLES = new Set(['grid', 'hero', 'thumbnail', 'viewer'])

describe('assertPublishedMediaCovered', () => {
	it('passes published photos with every required role and ignores drafts', () => {
		expect(() =>
			assertPublishedMediaCovered(
				[photo('salt-dawn', 'published'), photo('harbor-pier', 'draft')],
				new Map([['salt-dawn', ALL_ROLES]]),
			),
		).not.toThrow()
	})

	it('reports every published photo without full coverage at once', () => {
		const run = () =>
			assertPublishedMediaCovered(
				[photo('salt-dawn', 'published'), photo('salt-crust', 'published')],
				new Map([['salt-dawn', new Set(['grid', 'thumbnail'])]]),
			)
		expect(run).toThrow(
			'published photo "salt-crust" is absent from the active image descriptor',
		)
		expect(run).toThrow(/salt-dawn.*(hero|viewer)/)
	})
})
