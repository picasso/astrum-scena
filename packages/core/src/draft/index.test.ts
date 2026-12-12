import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type * as Contract from '@picasso-ai/astrum-scena/draft'
import { z } from 'astro/zod'
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { stringify } from 'yaml'

import { buildSiteConfig, contentConfig } from '../config/__fixtures__/site-config.ts'
import { writeSiteFiles } from '../config/__fixtures__/site-files.ts'
import { loadSiteConfig } from '../config/loader.ts'
import { siteDictionaryPath } from '../i18n/site-dictionary-path.ts'
import { defineDraft } from '../modules/manifest.ts'

const draft = defineDraft({
	id: 'site-gear',
	collections: {
		'site-gear': {
			source: { base: 'src/content/site-gear', pattern: '*.yaml' },
			schema: z.object({ name: z.string(), year: z.number().int() }),
		},
	},
	segments: ['site-gear'],
	menu: [],
	config: z.object({ order: z.enum(['name', 'year']).default('name') }).strict(),
	i18n: {
		namespace: 'site-gear',
		dictionaries: {
			en: { 'site-gear.title': 'Gear', 'site-gear.intro': 'What I shoot with.' },
			fr: { 'site-gear.title': 'Matériel', 'site-gear.intro': 'Avec quoi je photographie.' },
		},
	},
})

// a site of `en` and `fr`, whose `fr` the core has neither a dictionary nor a catalog entry for; its
// texts are the fixture's `ru`
const site = {
	...(JSON.parse(JSON.stringify(buildSiteConfig()).replaceAll('"ru":', '"fr":')) as ReturnType<
		typeof buildSiteConfig
	>),
	content: {
		...contentConfig(['en'], 'en'),
		locales: ['en', 'fr'],
		catalog: {
			...contentConfig(['en'], 'en').catalog,
			fr: { script: 'latin', ogLocale: 'fr_FR', intl: 'fr-FR', charWidthPx: 7.1 },
		},
	},
} satisfies ReturnType<typeof buildSiteConfig>

const roots: string[] = []
afterEach(() => {
	vi.doUnmock('../config/site-root.ts')
	vi.doUnmock('../config/site.ts')
	for (const root of roots.splice(0)) rmSync(root, { force: true, recursive: true })
})

// the API on a site at a fresh root with these site.yaml settings and dictionaries, its config parsed
// as astro:config:setup would
async function apiFor(
	config: object,
	dictionaries: Readonly<Record<string, object>> = {},
): Promise<typeof import('./index.ts')> {
	const root = mkdtempSync(path.join(tmpdir(), 'core-draft-api-'))
	roots.push(root)
	writeSiteFiles(root, config, [draft])
	mkdirSync(path.join(root, 'src', 'i18n'), { recursive: true })
	for (const [locale, texts] of Object.entries(dictionaries))
		writeFileSync(
			path.join(root, siteDictionaryPath(locale)),
			stringify({ schemaVersion: 1, ...texts }),
		)
	vi.doMock('../config/site-root.ts', () => ({ siteRoot: root }))
	const parsed = loadSiteConfig(root)
	vi.doMock('../config/site.ts', async () => ({
		...(await import('../config/site-schema.ts')),
		site: parsed,
	}))
	vi.resetModules()
	return import('./index.ts')
}

describe('draftTranslations', () => {
	it('gives the texts of a locale the core has no dictionary for', async () => {
		const { draftTranslations } = await apiFor(site)
		expect(draftTranslations(draft, 'fr')('site-gear.title')).toBe('Matériel')
	})

	it("lays the site's keys of the draft's namespace over the draft's texts", async () => {
		const { draftTranslations } = await apiFor(site, {
			en: { 'site-gear.title': 'Kit', 'footer.quote': 'Light.' },
		})
		const t = draftTranslations(draft, 'en')
		expect(t('site-gear.title')).toBe('Kit')
		expect(t('site-gear.intro')).toBe('What I shoot with.')
	})

	it("leaves another draft's keys of the site's dictionary to that draft", async () => {
		const { draftTranslations } = await apiFor(site, {
			en: { 'site-gear-x.title': 'Other', 'site-gear.title': 'Kit' },
		})
		expect(draftTranslations(draft, 'en')('site-gear.title')).toBe('Kit')
	})

	it("fails on a key of the draft's namespace that the draft does not declare", async () => {
		const { draftTranslations } = await apiFor(site, { en: { 'site-gear.subtitle': 'Kit' } })
		expect(() => draftTranslations(draft, 'en')).toThrow(
			'src/i18n/en.yaml: site-gear.subtitle: unrecognized key',
		)
	})

	it('fails on a key neither the draft nor the site gives in a locale', async () => {
		const english = defineDraft({
			...draft,
			i18n: { namespace: 'site-gear', dictionaries: { en: draft.i18n.dictionaries.en } },
		})
		const { draftTranslations } = await apiFor(site, { fr: { 'site-gear.title': 'Matériel' } })
		expect(() => draftTranslations(english, 'fr')).toThrow(
			'i18n (fr): missing keys: site-gear.intro',
		)
	})

	it('fails on a locale outside content.locales', async () => {
		const { draftTranslations } = await apiFor(site)
		expect(() => draftTranslations(draft, 'ru')).toThrow(
			'draft "site-gear": "ru" is not a locale of content.locales',
		)
	})

	it("types the key as one of the draft's", () => {
		expectTypeOf<Contract.DraftKey<typeof draft>>().toEqualTypeOf<
			'site-gear.title' | 'site-gear.intro'
		>()
		expectTypeOf<'courses.title'>().not.toExtend<Contract.DraftKey<typeof draft>>()
	})
})

describe('draftConfig', () => {
	it("gives the draft's section of the lock, parsed by its schema", async () => {
		const { draftConfig } = await apiFor({
			...site,
			drafts: { 'site-gear': { order: 'year' } },
		})
		expect(draftConfig(draft)).toEqual({ order: 'year' })
		expectTypeOf(draftConfig(draft)).toEqualTypeOf<{ order: 'name' | 'year' }>()
	})

	it('gives the defaults of a draft without a section', async () => {
		const { draftConfig } = await apiFor(site)
		expect(draftConfig(draft)).toEqual({ order: 'name' })
	})
})

describe('the entry point', () => {
	it('implements its contract', async () => {
		const api = await apiFor(site)
		expectTypeOf(api).toExtend<typeof Contract>()
		expect(Object.keys(api).sort()).toEqual([
			'DraftPage',
			'draftConfig',
			'draftEntries',
			'draftPaths',
			'draftTranslations',
		])
	})

	it('reads only collections of the draft', async () => {
		const { draftEntries } = await apiFor(site)
		await expect(draftEntries(draft, 'site-kit' as never)).rejects.toThrow(
			'draft "site-gear": no collection "site-kit"; its collections: site-gear',
		)
	})

	it('routes a page once per locale of content.locales', async () => {
		const { draftPaths } = await apiFor(site)
		expect(draftPaths()).toEqual([
			{ params: { locale: 'en' }, props: { locale: 'en' } },
			{ params: { locale: 'fr' }, props: { locale: 'fr' } },
		])
	})
})
