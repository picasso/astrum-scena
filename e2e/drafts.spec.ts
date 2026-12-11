import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, type Page, test } from '@playwright/test'

import { readYaml } from '../packages/core/src/config/yaml-file.ts'
import { loadDictionaries } from '../packages/core/src/i18n/dictionaries.ts'
import { loadDrafts } from '../packages/core/src/modules/drafts.ts'
import { enabledModules } from '../packages/core/src/modules/registry.ts'
import {
	DEMO_ROOT,
	demoConfig,
	escapeRegExp,
	href,
	isCompactViewport,
	locales,
	menuToggle,
	siteTitle,
	textFor,
} from './helpers.ts'

// the demo's draft `site-gear` (src/drafts/site-gear/), built on the core's public API alone: its page
// in the site's shell in every locale, its entries in the order of its section `drafts.site-gear` and
// its address in the sitemap. Every expectation comes from the draft's manifest, its content, the
// demo's settings and its dictionaries

const drafts = await loadDrafts(DEMO_ROOT)
const gear = drafts.find((draft) => draft.id === 'site-gear')
if (!gear) throw new Error('the demo has no draft site-gear')
const [segment] = gear.segments
if (!segment) throw new Error('draft site-gear has no segment')
const collection = gear.collections['site-gear']
if (!collection) throw new Error('draft site-gear has no collection site-gear')

// the texts the page renders: the draft's dictionaries with the demo's own keys of its namespace
const dictionaries = loadDictionaries(DEMO_ROOT, locales, [
	...enabledModules(demoConfig),
	...drafts,
])
const text = (lang: string, key: string): string => {
	const value = (dictionaries[lang] as Readonly<Record<string, string>> | undefined)?.[key]
	if (value === undefined) throw new Error(`no "${key}" text in ${lang}`)
	return value
}

// the shapes of the draft's entries and section; the draft is read as the core reads it, untyped
type Gear = { name: string; kind: string; year: number }
const settings = (section: unknown) => gear.config.parse(section) as { order: 'name' | 'year' }
const { order } = settings(demoConfig.drafts?.['site-gear'])
const byConfiguredOrder = (a: { data: Gear }, b: { data: Gear }) =>
	order === 'year' ? a.data.year - b.data.year : a.data.name.localeCompare(b.data.name)
const entries = readdirSync(path.join(DEMO_ROOT, collection.source.base))
	.filter((file) => file.endsWith('.yaml'))
	.map((file) => ({
		id: path.basename(file, '.yaml'),
		data: collection.schema.parse(
			readYaml(DEMO_ROOT, path.join(collection.source.base, file)),
		) as Gear,
	}))
	.toSorted(byConfiguredOrder)

const absolute = (pathname: string) => new URL(pathname, demoConfig.origin).href

// the width tier the demo's page passes to `DraftPage`, read from the page itself
const pageSource = readFileSync(
	path.join(DEMO_ROOT, 'src/drafts/site-gear/pages/[locale]', segment, 'index.astro'),
	'utf8',
)
const width = /\bwidth="([a-z]+)"/.exec(pageSource)?.[1]
if (!width) throw new Error("the demo's draft page passes no width to DraftPage")

// the demo sets an order other than the draft's default, by name, so the setting shows in the page
test("the demo orders the draft's entries other than by the default", () => {
	expect(order).not.toBe(settings({}).order)
	const names = (list: typeof entries) => list.map(({ data }) => data.name)
	expect(names(entries)).not.toEqual(
		names(entries.toSorted((a, b) => a.data.name.localeCompare(b.data.name))),
	)
})

test.describe('the page of a draft', () => {
	for (const lang of locales) {
		test(`${href(lang, segment)} renders in the site's shell`, async ({ page }) => {
			const title = text(lang, 'site-gear.title')
			const heading = text(lang, 'site-gear.heading')
			expect(heading).not.toBe(title)
			await page.goto(href(lang, segment))
			await expect(page.locator('html')).toHaveAttribute('lang', lang)
			await expect(page).toHaveTitle(`${title} — ${textFor(siteTitle, lang)}`)
			await expect(page.locator('h1')).toHaveCount(1)
			await expect(page.locator('h1')).toHaveText(heading)
			await expect(page.locator('meta[name="description"]')).toHaveAttribute(
				'content',
				text(lang, 'site-gear.description'),
			)
			await expect(page.locator('main')).toHaveClass(new RegExp(`\\bcontent--${width}\\b`))
			// below lg the menu is the overlay behind its toggle, at lg and up the header's bar
			await expect(
				isCompactViewport() ? menuToggle(page) : page.locator('header.site-header'),
			).toBeVisible()
			await expect(page.locator('footer.site-footer')).toBeVisible()
			await expect(page.locator('main')).toContainText(text(lang, 'site-gear.intro'))
			await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
				'href',
				absolute(href(lang, segment)),
			)
			const alternates = await page
				.locator('link[rel="alternate"][hreflang]')
				.evaluateAll((links) =>
					links.map((link) => [link.getAttribute('hreflang'), link.getAttribute('href')]),
				)
			expect(alternates).toEqual(
				locales.length > 1
					? [
							...locales.map((locale) => [locale, absolute(href(locale, segment))]),
							['x-default', absolute(href(locales[0], segment))],
						]
					: [],
			)
		})

		test(`${href(lang, segment)} lists the entries in the configured order`, async ({
			page,
		}) => {
			await page.goto(href(lang, segment))
			const ids = await page
				.locator('main [data-entry]')
				.evaluateAll((items) => items.map((item) => item.getAttribute('data-entry')))
			expect(ids).toEqual(entries.map(({ id }) => id))
			await expect(page.locator('main [data-entry]')).toHaveText(
				entries.map(
					({ data }) =>
						new RegExp(
							`${escapeRegExp(data.name)}.*${escapeRegExp(text(lang, `site-gear.kind.${data.kind}`))}.*${data.year}`,
						),
				),
			)
		})
	}
})

async function sitemapUrls(page: Page): Promise<string[]> {
	const locs = async (pathname: string) =>
		[...(await (await page.request.get(pathname)).text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(
			([, loc]) => loc!,
		)
	const urls: string[] = []
	for (const sitemap of await locs('/sitemap-index.xml'))
		urls.push(...(await locs(new URL(sitemap).pathname)))
	return urls
}

test("the sitemap lists the draft's page in every locale", async ({ page }) => {
	const urls = await sitemapUrls(page)
	for (const lang of locales) expect(urls).toContain(absolute(href(lang, segment)))
})
