import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { z } from 'astro/zod'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'

import { buildSiteConfig, keepLocales } from './config/fixtures/site-config.ts'
import { writeSiteFiles } from './config/fixtures/site-files.ts'
import { SITE_LOCK_ENV } from './config/loader.ts'
import { SITE_LOCK_PATH } from './config/lock.ts'
import { writeDraft } from './modules/test-fixtures.ts'

// the builder reads the enabled modules from the lock, here a fixture lock that SITE_LOCK_PATH points
// the loader at
const scratch: string[] = []
afterAll(() => {
	for (const dir of scratch) rmSync(dir, { force: true, recursive: true })
})
afterEach(() => {
	vi.unstubAllEnvs()
	vi.doUnmock('astro:content')
	vi.doUnmock('./config/site-root.ts')
})

const config = buildSiteConfig()
const lockOf = (site: object): string => {
	const root = mkdtempSync(path.join(tmpdir(), 'core-collections-'))
	scratch.push(root)
	writeSiteFiles(root, site)
	return path.join(root, SITE_LOCK_PATH)
}

async function defineFor(site: object) {
	vi.stubEnv(SITE_LOCK_ENV, lockOf(site))
	vi.resetModules()
	vi.doMock('astro:content', () => ({ defineCollection: (collection: unknown) => collection }))
	const { defineCoreCollections } = await import('./collections.ts')
	return defineCoreCollections()
}

async function collectionsFor(site: object): Promise<string[]> {
	return Object.keys(await defineFor(site)).sort()
}

const CORE = ['albums', 'articles', 'legal', 'pages', 'photos']

describe('defineCoreCollections', () => {
	it("adds an enabled module's collection to the core's", async () => {
		expect(await collectionsFor(config)).toEqual([...CORE, 'courses'].sort())
	})

	it("adds the collections of the site's drafts with their loader and schema", async () => {
		const root = mkdtempSync(path.join(tmpdir(), 'core-collections-drafts-'))
		scratch.push(root)
		writeDraft(root, 'site-gear')
		vi.doMock('./config/site-root.ts', () => ({ siteRoot: root }))
		const collections = await defineFor(config)
		expect(Object.keys(collections).sort()).toEqual([...CORE, 'courses', 'site-gear'].sort())
		const gear = (collections as Record<string, unknown>)['site-gear'] as { schema: z.ZodType }
		expect(gear.schema.safeParse({ name: 'Lens' }).success).toBe(true)
		expect(gear.schema.safeParse({}).success).toBe(false)
	})

	it('defines only the core collections while the lock enables no module', async () => {
		const withoutCourses = {
			...config,
			modules: {},
			menu: {
				...config.menu,
				items: config.menu.items.filter((item) => item.segment !== 'courses'),
			},
		}
		expect(await collectionsFor(withoutCourses)).toEqual(CORE)
	})

	it("builds the albums and photos from the lock's content.locales", async () => {
		const oneLocale = {
			...keepLocales(config, ['en']),
			content: { locales: ['en'], referenceLocale: 'en' },
		}
		type Parser = { safeParse(value: unknown): { success: boolean } }
		const { albums, photos } = await defineFor(oneLocale)
		const photo = photos.schema as Parser
		expect(photo.safeParse({ title: { en: 'Title' }, status: 'draft' }).success).toBe(true)
		expect(
			photo.safeParse({ title: { en: 'Title', ru: 'Название' }, status: 'draft' }).success,
		).toBe(false)
		const album = albums.schema as Parser
		const entry = {
			category: 'series',
			description: { en: '' },
			status: 'draft',
			coverId: 'one',
			photoIds: ['one'],
		}
		expect(album.safeParse({ ...entry, title: { en: 'Album' } }).success).toBe(true)
		expect(album.safeParse({ ...entry, title: { en: 'Album', ru: 'Альбом' } }).success).toBe(
			false,
		)
	})

	it("builds the album category from the lock's content.taxonomy", async () => {
		const custom = {
			...config,
			content: {
				...config.content,
				taxonomy: { ...config.content.taxonomy, categories: ['journeys', 'studies'] },
			},
		}
		type Parser = { safeParse(value: unknown): { success: boolean } }
		const album = (await defineFor(custom)).albums.schema as Parser
		const entry = {
			title: { en: 'Album', ru: 'Альбом' },
			description: { en: '', ru: '' },
			status: 'draft',
			coverId: 'one',
			photoIds: ['one'],
		}
		expect(album.safeParse({ ...entry, category: 'studies' }).success).toBe(true)
		expect(album.safeParse({ ...entry, category: 'series' }).success).toBe(false)
	})
})
