import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'
import { stringify } from 'yaml'

import { buildSiteConfig } from '../config/__fixtures__/site-config.ts'
import { writeSiteFiles } from '../config/__fixtures__/site-files.ts'
import { DEFAULT_LOCALE_CATALOG } from '../config/locale-schema.ts'
import { writeDraft } from '../modules/__fixtures__/index.ts'
import { loadDrafts } from '../modules/drafts.ts'
import en from './en.json' with { type: 'json' }
import { siteDictionaryPath } from './site-dictionary-path.ts'
import {
	isActive,
	isCurrentSection,
	isLocaleNeutralPath,
	languageName,
	localizedHref,
	normalizePath,
	resolveNavIcon,
	switchLocalePath,
} from './ui'

describe('localizedHref', () => {
	it('builds the root path for an empty segment', () => {
		expect(localizedHref('en', '')).toBe('/en/')
		expect(localizedHref('ru', '')).toBe('/ru/')
	})

	it('builds a section path with a trailing slash', () => {
		expect(localizedHref('en', 'portfolio')).toBe('/en/portfolio/')
		expect(localizedHref('ru', 'about')).toBe('/ru/about/')
	})
})

describe('normalizePath', () => {
	it('keeps the root as is', () => {
		expect(normalizePath('/')).toBe('/')
	})

	it('strips the trailing slash except on the root', () => {
		expect(normalizePath('/en/about/')).toBe('/en/about')
		expect(normalizePath('/en/about')).toBe('/en/about')
	})

	it('collapses repeated slashes', () => {
		expect(normalizePath('/en//about//')).toBe('/en/about')
	})
})

describe('isActive', () => {
	it('matches regardless of the trailing slash', () => {
		expect(isActive('/en/about/', 'en', 'about')).toBe(true)
		expect(isActive('/en/about', 'en', 'about')).toBe(true)
	})

	it('matches the root (home) route', () => {
		expect(isActive('/en/', 'en', '')).toBe(true)
		expect(isActive('/ru/', 'ru', '')).toBe(true)
	})

	it('does not match another section or language', () => {
		expect(isActive('/en/about/', 'en', 'portfolio')).toBe(false)
		expect(isActive('/ru/about/', 'en', 'about')).toBe(false)
	})
})

describe('isCurrentSection', () => {
	it('matches the home section only on the exact localized root', () => {
		expect(isCurrentSection('/en/', 'en', '')).toBe(true)
		expect(isCurrentSection('/en/portfolio/', 'en', '')).toBe(false)
		expect(isCurrentSection('/en/about/', 'en', '')).toBe(false)
	})

	it('matches the exact section URL, with or without the trailing slash', () => {
		expect(isCurrentSection('/en/portfolio/', 'en', 'portfolio')).toBe(true)
		expect(isCurrentSection('/en/portfolio', 'en', 'portfolio')).toBe(true)
		expect(isCurrentSection('/en/about/', 'en', 'about')).toBe(true)
	})

	it('extends to nested routes of the section', () => {
		expect(isCurrentSection('/en/portfolio/sunrises/', 'en', 'portfolio')).toBe(true)
		expect(isCurrentSection('/en/portfolio/sunrises/dawn/', 'en', 'portfolio')).toBe(true)
		expect(isCurrentSection('/en/articles/glass-and-light/', 'en', 'articles')).toBe(true)
	})

	it('does not match a string prefix without a segment boundary', () => {
		expect(isCurrentSection('/en/articleship/', 'en', 'articles')).toBe(false)
		expect(isCurrentSection('/en/portfolios/', 'en', 'portfolio')).toBe(false)
	})

	it('does not highlight a section in another language', () => {
		expect(isCurrentSection('/ru/portfolio/', 'en', 'portfolio')).toBe(false)
		expect(isCurrentSection('/en/portfolio/', 'ru', 'portfolio')).toBe(false)
	})

	it('highlights no other section on courses routes or a language-neutral route', () => {
		for (const segment of ['portfolio', 'articles', 'about', 'contacts', '']) {
			expect(isCurrentSection('/en/courses/', 'en', segment)).toBe(false)
			expect(isCurrentSection('/en/courses/paper-lanterns/', 'en', segment)).toBe(false)
			// `/rights/` has no locale prefix, so no lang matches it
			expect(isCurrentSection('/rights/', 'en', segment)).toBe(false)
		}
	})
})

describe('switchLocalePath', () => {
	it('switches the root', () => {
		expect(switchLocalePath('/en/', 'ru')).toBe('/ru/')
		expect(switchLocalePath('/ru/', 'en')).toBe('/en/')
	})

	it('keeps the section with a trailing slash', () => {
		expect(switchLocalePath('/en/portfolio/', 'ru')).toBe('/ru/portfolio/')
	})

	it('keeps the section without a trailing slash', () => {
		expect(switchLocalePath('/ru/about', 'en')).toBe('/en/about')
	})

	it('handles nested paths', () => {
		expect(switchLocalePath('/en/portfolio/nature/', 'ru')).toBe('/ru/portfolio/nature/')
	})

	it('leaves a language-neutral route as is', () => {
		expect(isLocaleNeutralPath('/rights/')).toBe(true)
		expect(isLocaleNeutralPath('/en/rights/')).toBe(false)
		expect(switchLocalePath('/rights/', 'ru')).toBe('/rights/')
		expect(switchLocalePath('/rights/', 'en')).toBe('/rights/')
	})
})

describe('section icons', () => {
	it('resolves single icons for both index and nested, arrays as [root, child]', () => {
		expect(resolveNavIcon('person', true)).toBe('person')
		expect(resolveNavIcon('person', false)).toBe('person')
		expect(resolveNavIcon(['image', 'grid'], true)).toBe('image') // exact index → root
		expect(resolveNavIcon(['image', 'grid'], false)).toBe('grid') // nested → child
		expect(resolveNavIcon(undefined, true)).toBeUndefined()
	})
})

describe('languageName', () => {
	// the English dictionary declares the key set, so it names every locale of the default catalog
	it('has an English name for every locale of the default catalog, in Latin script only', () => {
		for (const code of Object.keys(DEFAULT_LOCALE_CATALOG)) {
			const name = (en as Record<string, string>)[`language.${code}`]
			expect(name, `language.${code}`).toBeTruthy()
			expect(name).not.toMatch(/[\u0400-\u04ff]/)
			expect(languageName('en', code)).toBe(name)
		}
	})

	it("names a language in the page's own language", () => {
		expect(languageName('en', 'ru')).toBe('Russian')
		expect(languageName('ru', 'ru')).toBe('Русский')
		expect(languageName('ru', 'en')).toBe('English')
	})
})

// the runtime reads the dictionaries without the drafts, which it cannot import synchronously; a key
// of a draft the setup checked against the draft must not fail every page
describe('useTranslations on a site with a draft', () => {
	const roots: string[] = []
	afterEach(() => {
		vi.doUnmock('../config/site-root.ts')
		for (const root of roots.splice(0)) rmSync(root, { force: true, recursive: true })
	})

	it("loads a site dictionary with a key the site's draft declares", async () => {
		const root = writeDraft(mkdtempSync(path.join(tmpdir(), 'i18n-ui-drafts-')), 'site-gear')
		roots.push(root)
		writeSiteFiles(root, buildSiteConfig(), await loadDrafts(root))
		mkdirSync(path.join(root, 'src', 'i18n'), { recursive: true })
		writeFileSync(
			path.join(root, siteDictionaryPath('en')),
			stringify({ schemaVersion: 1, 'site-gear.title': 'Kit', 'footer.quote': 'Light.' }),
		)
		vi.doMock('../config/site-root.ts', () => ({ siteRoot: root }))
		vi.resetModules()
		const { useTranslations } = await import('./ui.ts')
		expect(useTranslations('en')('footer.quote')).toBe('Light.')
	})
})
