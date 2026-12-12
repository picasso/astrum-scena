import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'
import { parse, stringify } from 'yaml'

import { buildSiteConfig } from '../config/__fixtures__/site-config.ts'
import { writeSiteConfig } from '../config/__fixtures__/site-files.ts'
import type { Locale } from '../config/locale-schema.ts'
import { lockedDraftErrors, resolveSiteLock } from '../config/lock.ts'
import { CORE_DICTIONARIES, loadDictionaries } from '../i18n/dictionaries.ts'
import { siteDictionaryPath } from '../i18n/site-dictionary-path.ts'
import { writeDraft } from './__fixtures__/index.ts'
import { draftFiles, draftPagesDir, DRAFTS_DIR, loadDrafts } from './drafts.ts'

const roots: string[] = []
const makeRoot = (): string => {
	const root = mkdtempSync(path.join(tmpdir(), 'site-drafts-'))
	roots.push(root)
	return root
}

afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { force: true, recursive: true })
})

const FILE = 'src/drafts/site-gear/draft.ts'

describe('loadDrafts', () => {
	it('reads nothing from a site without src/drafts', async () => {
		expect(await loadDrafts(makeRoot())).toEqual([])
	})

	it("reads a draft's TypeScript manifest as a module of the site's own", async () => {
		const root = writeDraft(makeRoot(), 'site-gear')
		const [draft, ...rest] = await loadDrafts(root)
		expect(rest).toEqual([])
		expect(draft).toMatchObject({
			id: 'site-gear',
			segments: ['site-gear'],
			menu: ['site-gear'],
			pagesDir: draftPagesDir(root, 'site-gear'),
			mdx: [],
			directives: [],
			tokens: [],
			dependsOn: [],
			moreDocsKinds: [],
			i18n: { namespace: 'site-gear' },
		})
		expect(draft!.collections['site-gear']!.source).toEqual({
			base: 'src/content/site-gear',
			pattern: '*.yaml',
		})
		expect(draft!.config.parse({})).toEqual({ order: 'name' })
		expect(draftFiles(root)).toEqual([path.join(root, FILE)])
	})

	it('reads the drafts by the names of their directories', async () => {
		const root = writeDraft(writeDraft(makeRoot(), 'site-kit'), 'site-gear')
		mkdirSync(path.join(root, DRAFTS_DIR, '.cache'))
		expect((await loadDrafts(root)).map((draft) => draft.id)).toEqual(['site-gear', 'site-kit'])
	})

	it('names a directory without draft.ts and a file that is not a draft', async () => {
		const root = makeRoot()
		mkdirSync(path.join(root, DRAFTS_DIR, 'site-gear'), { recursive: true })
		await expect(loadDrafts(root)).rejects.toThrow(
			'src/drafts/site-gear/: no draft.ts; a draft declares itself there',
		)
		writeFileSync(path.join(root, DRAFTS_DIR, 'notes.md'), '')
		await expect(loadDrafts(root)).rejects.toThrow(
			'src/drafts/notes.md: not a draft; a draft is a directory src/drafts/<id>/draft.ts',
		)
	})

	it('names a draft.ts without a default export', async () => {
		const root = writeDraft(makeRoot(), 'site-gear', { source: 'export const draft = {}\n' })
		await expect(loadDrafts(root)).rejects.toThrow(
			`${FILE}: no default export; export default defineDraft({ … })`,
		)
	})

	it('names a field a module has and a draft may not declare, and a wrong shape', async () => {
		const root = writeDraft(makeRoot(), 'site-gear', {
			fields: { mdx: "['Gear']", segments: "'site-gear'" },
		})
		await expect(loadDrafts(root)).rejects.toThrow(
			new RegExp(`^${FILE}: segments: .+\n${FILE}: mdx: unrecognized key$`),
		)
	})

	it('names every name outside `site-*` and every key outside the namespace', async () => {
		const root = writeDraft(makeRoot(), 'site-gear', {
			fields: {
				collections: `{ gear: { source: { base: 'src/content/gear', pattern: '*.yaml' }, schema: z.object({}) } }`,
				segments: "['gear']",
				menu: "['kit']",
				i18n: "{ namespace: 'gear', dictionaries: { en: { 'gear.title': 'Gear', 'nav.gear': 'Gear' } } }",
			},
		})
		await expect(loadDrafts(root)).rejects.toThrow(
			[
				`${FILE}: collection "gear" does not start with "site-"`,
				`${FILE}: segment "gear" does not start with "site-"`,
				`${FILE}: menu segment "kit" does not start with "site-"`,
				`${FILE}: namespace "gear" does not start with "site-"`,
				`${FILE}: key "nav.gear" is outside namespace "gear"`,
			].join('\n'),
		)
	})

	it('names an id outside `site-*` and an id other than its directory', async () => {
		const root = writeDraft(makeRoot(), 'gear', { fields: { id: "'gear'" } })
		await expect(loadDrafts(root)).rejects.toThrow(
			'src/drafts/gear/draft.ts: id "gear" does not start with "site-"',
		)
		const other = writeDraft(makeRoot(), 'site-gear', { fields: { id: "'site-kit'" } })
		await expect(loadDrafts(other)).rejects.toThrow(
			`${FILE}: id "site-kit" is not the name of its directory "site-gear"`,
		)
	})

	it('fails on all the drafts together', async () => {
		const root = writeDraft(makeRoot(), 'site-gear', { fields: { segments: "['gear']" } })
		writeDraft(root, 'site-kit', { fields: { menu: "['kit']" } })
		await expect(loadDrafts(root)).rejects.toThrow(
			`${FILE}: segment "gear" does not start with "site-"\nsrc/drafts/site-kit/draft.ts: menu segment "kit" does not start with "site-"`,
		)
	})

	it('names the draft whose module fails to load', async () => {
		const root = writeDraft(makeRoot(), 'site-gear', {
			source: "throw new Error('broken')\n",
		})
		await expect(loadDrafts(root)).rejects.toThrow(`${FILE}: broken`)
	})

	it('names the draft that throws a value other than an Error', async () => {
		for (const [thrown, shown] of [
			["'broken'", 'broken'],
			['null', 'null'],
		]) {
			const root = writeDraft(makeRoot(), 'site-gear', { source: `throw ${thrown}\n` })
			await expect(loadDrafts(root)).rejects.toThrow(`${FILE}: ${shown}`)
		}
	})
})

// the section `drafts.<id>` of site.yaml, resolved into the lock with the draft's own schema
describe('the drafts section of the config', () => {
	type Lock = { site: { drafts?: Record<string, unknown> } }
	const siteWith = async (drafts: Record<string, unknown> | undefined, ids = ['site-gear']) => {
		const root = makeRoot()
		for (const id of ids) writeDraft(root, id)
		writeSiteConfig(root, { ...buildSiteConfig(), ...(drafts ? { drafts } : {}) })
		return { root, drafts: await loadDrafts(root) }
	}
	const resolve = async (drafts?: Record<string, unknown>, ids?: string[]) => {
		const site = await siteWith(drafts, ids)
		return () => parse(resolveSiteLock(site.root, site.drafts)) as Lock
	}

	it('locks the defaults of a draft without a section', async () => {
		expect((await resolve())().site.drafts).toEqual({ 'site-gear': { order: 'name' } })
	})

	it("locks a draft's section as its schema parses it", async () => {
		expect((await resolve({ 'site-gear': { order: 'year' } }))().site.drafts).toEqual({
			'site-gear': { order: 'year' },
		})
	})

	it('writes no drafts key for a site without drafts', async () => {
		expect((await resolve(undefined, []))().site).not.toHaveProperty('drafts')
	})

	it('names a value the draft rejects by its site.yaml key', async () => {
		expect(await resolve({ 'site-gear': { order: 5 } })).toThrow(
			/^site\.yaml: drafts\.site-gear\.order: /,
		)
		expect(await resolve({ 'site-gear': { sort: 'name' } })).toThrow(
			'site.yaml: drafts.site-gear.sort: unrecognized key',
		)
	})

	it('names a section written as null by its site.yaml key instead of taking the defaults', async () => {
		expect(await resolve({ 'site-gear': null })).toThrow(/^site\.yaml: drafts\.site-gear: /)
	})

	it('fails resolve, not the build, on a draft schema whose output it does not parse back', async () => {
		const root = writeDraft(makeRoot(), 'site-gear', {
			fields: {
				config: "z.object({ order: z.string().default('a') }).transform((value) => ({ order: `${value.order}!` }))",
			},
		})
		writeSiteConfig(root, buildSiteConfig())
		const drafts = await loadDrafts(root)
		expect(() => resolveSiteLock(root, drafts)).toThrow(
			"the draft's schema resolves site.yaml to no fixed point: drafts.site-gear: not in its resolved form",
		)
	})

	it('names a section of no draft with the known ones', async () => {
		expect(await resolve({ 'site-kit': {} })).toThrow(
			'site.yaml: drafts.site-kit: unknown draft; known: site-gear',
		)
		expect(await resolve({ 'site-kit': {} }, [])).toThrow(
			'site.yaml: drafts.site-kit: unknown draft; known: none',
		)
	})

	it('names a section whose key is not a draft id', async () => {
		expect(await resolve({ gear: {} })).toThrow(
			'site.yaml: drafts.gear: not a draft; a draft\'s id starts with "site-"',
		)
	})

	it('fails a lock the drafts have moved away from until resolve runs again', async () => {
		const { root, drafts } = await siteWith(undefined)
		const hint = 'run astrum-scena config resolve'
		const lock = 'site.lock.yaml'
		expect(lockedDraftErrors({}, drafts, lock)).toEqual([
			`${lock}: drafts.site-gear: missing; ${hint}`,
		])
		expect(lockedDraftErrors({ drafts: { 'site-gear': {} } }, drafts, lock)).toEqual([
			`${lock}: drafts.site-gear: not in its resolved form; ${hint}`,
		])
		expect(lockedDraftErrors({ drafts: { 'site-gear': { order: 5 } } }, drafts, lock)).toEqual([
			`${lock}: drafts.site-gear: not in its resolved form; ${hint}`,
		])
		expect(
			lockedDraftErrors(
				{ drafts: { 'site-gear': { order: 'name' }, 'site-kit': {} } },
				drafts,
				lock,
			),
		).toEqual([`${lock}: drafts.site-kit: no draft site-kit in src/drafts; ${hint}`])
		const locked = parse(resolveSiteLock(root, drafts)) as Lock
		expect(lockedDraftErrors(locked.site, drafts, lock)).toEqual([])
	})
})

describe("a draft's dictionaries", () => {
	const siteWithTexts = async (texts: Record<string, string>) => {
		const root = writeDraft(makeRoot(), 'site-gear')
		mkdirSync(path.join(root, 'src', 'i18n'), { recursive: true })
		writeFileSync(
			path.join(root, siteDictionaryPath('en')),
			stringify({ schemaVersion: 1, ...texts }),
		)
		return { root, drafts: await loadDrafts(root) }
	}

	it("lays the site's text of a key the draft declares over the draft's", async () => {
		const { root, drafts } = await siteWithTexts({ 'site-gear.title': 'Kit' })
		const dictionaries = loadDictionaries(root, ['en', 'ru'], drafts)
		expect(dictionaries.en?.['site-gear.title' as never]).toBe('Kit')
		expect(dictionaries.ru?.['site-gear.title' as never]).toBe('Снаряжение')
	})

	it("gives a locale the core has no dictionary for the draft's texts of it", async () => {
		const root = writeDraft(makeRoot(), 'site-gear', {
			fields: {
				i18n: "{ namespace: 'site-gear', dictionaries: { en: { 'site-gear.title': 'Gear' }, fr: { 'site-gear.title': 'Matériel' } } }",
			},
		})
		mkdirSync(path.join(root, 'src', 'i18n'), { recursive: true })
		const fr = 'fr' as Locale
		writeFileSync(
			path.join(root, siteDictionaryPath(fr)),
			stringify({ schemaVersion: 1, ...CORE_DICTIONARIES.en, 'language.fr': 'Français' }),
		)
		const dictionaries = loadDictionaries(root, [fr], await loadDrafts(root))
		expect(dictionaries[fr]?.['site-gear.title' as never]).toBe('Matériel')
	})

	it('rejects a key of the namespace the draft does not declare, as for a module', async () => {
		const { root, drafts } = await siteWithTexts({ 'site-gear.subtitle': 'Kit' })
		expect(() => loadDictionaries(root, ['en'], drafts)).toThrow(
			'src/i18n/en.yaml: site-gear.subtitle: unrecognized key',
		)
	})
})
