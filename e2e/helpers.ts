import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { expect, type Page, test } from '@playwright/test'

import { switcherDisplay } from '../packages/core/src/config/language-switcher.ts'
import { loadSiteConfig } from '../packages/core/src/config/loader.ts'
import type { Locale } from '../packages/core/src/config/locale-schema.ts'
import { type LocalizedLabel, localizedLabel } from '../packages/core/src/config/localized-label.ts'
import type { SiteConfig } from '../packages/core/src/config/site-schema.ts'
import {
	languageKey,
	loadDictionaries,
	type UIKey,
} from '../packages/core/src/i18n/dictionaries.ts'
import { siteRoutes } from '../packages/core/src/lib/content/routes.ts'
import { loadDrafts } from '../packages/core/src/modules/drafts.ts'
import { enabledModules } from '../packages/core/src/modules/registry.ts'

// every expected value comes from the demo's config lock, its content and the core dictionaries, read
// through the core loaders, so editing the demo changes what the suite expects without a copy here.
// `pnpm test:e2e --root-addresses` names the built variant of the demo instead, a site of one locale
// with its pages at the root

export const DEMO_ROOT =
	process.env.E2E_SITE_ROOT ?? fileURLToPath(new URL('../demo/', import.meta.url))
const CORE_SRC = new URL('../packages/core/src/', import.meta.url)
export const demoConfig = loadSiteConfig(DEMO_ROOT)

export type Lang = Locale

// only the active locales have a text, so the type does not promise the others
export type PerLocale = Partial<Record<Lang, string>>

export type RouteDef = {
	segment: string
	labels: PerLocale
}

export function perLocale(locales: readonly Lang[], value: (lang: Lang) => string): PerLocale {
	return Object.fromEntries(locales.map((lang) => [lang, value(lang)]))
}

export function siteData(config: SiteConfig) {
	const { locales, referenceLocale } = config.content
	const labels = (text: LocalizedLabel) =>
		perLocale(locales, (lang) => localizedLabel(text, lang))
	return {
		locales,
		referenceLocale,
		// from `menu.items`, so adding, removing, reordering or relabelling an item changes what the
		// suite walks
		navRoutes: config.menu.items.map((item): RouteDef => ({
			segment: item.segment,
			labels: labels(item.label),
		})),
		siteTitle: labels(config.identity.title),
	}
}

export const { locales, referenceLocale, navRoutes, siteTitle } = siteData(demoConfig)

// the text of an active locale; asking for another one is a bug in the spec
export function textFor(texts: PerLocale, lang: Lang): string {
	const text = texts[lang]
	if (text === undefined) throw new Error(`no "${lang}" text: the locale is not active`)
	return text
}

// the first active locale other than `lang`; undefined on a one-locale site
export function otherLocale(lang: Lang): Lang | undefined {
	return locales.find((locale) => locale !== lang)
}

// the menu item of a section; fails the test when site.yaml drops it
export function navRoute(segment: string): RouteDef {
	const route = navRoutes.find((item) => item.segment === segment)
	if (!route) throw new Error(`site.yaml menu has no "${segment}" item`)
	return route
}

// the demo's dictionaries as its build merges them: the core's texts with the demo's overrides, which may
// hold the keys of its drafts
const dictionaries = loadDictionaries(DEMO_ROOT, locales, [
	...enabledModules(demoConfig),
	...(await loadDrafts(DEMO_ROOT)),
])

export function t(lang: Lang): (key: UIKey) => string {
	const dictionary = dictionaries[lang]
	if (!dictionary) throw new Error(`no "${lang}" dictionary: the locale is not active`)
	return (key) => dictionary[key]
}

// a language link is named in the language of the page it sits on
export function languageName(lang: Lang, code: Lang): string {
	const name = dictionaries[lang]?.[languageKey(code)]
	if (name === undefined)
		throw new Error(`no "${languageKey(code)}" text in the "${lang}" dictionary`)
	return name
}

// the site's addresses, from the builder its pages use
export const routes = siteRoutes(demoConfig)
export const ALBUMS_SEGMENT = demoConfig.addresses.albumsSegment

export function href(lang: Lang, segment: string): string {
	return routes.path(lang, ...segment.split('/').filter(Boolean))
}

export const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// the URL ends with the path, whatever the origin
export const endsWith = (path: string): RegExp => new RegExp(`${escapeRegExp(path)}$`)

export function viewportWidth(): number {
	return (test.info().project.metadata as { width: number }).width
}

// below lg (1024px) inner pages navigate through the hamburger overlay, at lg and up through the
// inline navbar; on home the overlay is the only navigation at any width
export function isCompactViewport(): boolean {
	return viewportWidth() < 1024
}

export function usesOverlay(isHome: boolean): boolean {
	return isHome || isCompactViewport()
}

// matched by aria-controls because its label flips between open and close
export const menuToggle = (page: Page) => page.locator('button[aria-controls="site-menu-overlay"]')

export const overlayPanel = (page: Page) => page.locator('#site-menu-overlay')

// the panel stays in the DOM and animates between scale(0) and scale(1), so openness is read from
// data-open and aria-expanded rather than toBeHidden()
export async function openMenu(page: Page): Promise<void> {
	await menuToggle(page).click()
	await expect(menuToggle(page)).toHaveAttribute('aria-expanded', 'true')
	await expect(overlayPanel(page)).toHaveAttribute('data-open', 'true')
}

// mid zoom the scaled panel fits any viewport, so positions count only once the open animation ends
export async function settleMenu(page: Page): Promise<void> {
	await overlayPanel(page).evaluate((panel) =>
		Promise.all(panel.getAnimations().map((animation) => animation.finished)),
	)
}

// where the open menu's items sit in the viewport: the children of the inner box, not the box itself,
// which could be stretched with its items at one edge
export function menuGeometry(page: Page) {
	return overlayPanel(page).evaluate((panel) => {
		const items = Array.from(panel.querySelector('.menu-overlay-inner')!.children)
		const boxes = items.map((item) => item.getBoundingClientRect())
		return {
			scrollTop: panel.scrollTop,
			scrollable: panel.scrollHeight > panel.clientHeight,
			height: boxes.at(-1)!.bottom - boxes[0]!.top,
			above: boxes[0]!.top,
			below: window.innerHeight - boxes.at(-1)!.bottom,
			// the largest difference between an item's left and right gap
			sideSkew: Math.max(
				...boxes.map((box) => Math.abs(box.left - (window.innerWidth - box.right))),
			),
		}
	})
}

// a menu that fits stays centered on both axes, with nothing to scroll
export async function expectCenteredMenu(page: Page): Promise<void> {
	await settleMenu(page)
	const geometry = await menuGeometry(page)
	expect(geometry.height).toBeGreaterThan(0)
	expect(geometry.scrollable).toBe(false)
	expect(geometry.scrollTop).toBe(0)
	expect(Math.abs(geometry.above - geometry.below)).toBeLessThanOrEqual(2)
	expect(geometry.sideSkew).toBeLessThanOrEqual(2)
}

export async function closeMenu(page: Page): Promise<void> {
	await menuToggle(page).click()
	await expect(menuToggle(page)).toHaveAttribute('aria-expanded', 'false')
	await expect(overlayPanel(page)).not.toHaveAttribute('data-open')
}

export type LanguageSwitchPlace = 'overlay' | 'header' | 'footer'

// where a content page offers its language switcher, as the core renders it: the overlay always
// below lg, at lg and up the header unless `menu.lang` is off, then the footer unless `footer.lang`
// is off too
export function languageSwitchPlace(
	config: Pick<SiteConfig, 'menu' | 'footer'>,
	compact: boolean,
): LanguageSwitchPlace | undefined {
	if (compact) return 'overlay'
	if (config.menu.lang !== 'off') return 'header'
	if (switcherDisplay(config.footer.lang, false)) return 'footer'
	return undefined
}

// skips the running test when the demo offers no language switcher at this viewport
export function languageSwitchPlaceOrSkip(): LanguageSwitchPlace {
	const place = languageSwitchPlace(demoConfig, isCompactViewport())
	test.skip(
		place === undefined,
		'menu.lang and footer.lang are both off: no language switcher at this viewport',
	)
	return place!
}

// through the real control the demo renders; header and footer are scoped by landmark, since a page
// may carry both
export async function switchLanguageVia(
	page: Page,
	from: Lang,
	target: Lang,
	place: LanguageSwitchPlace = languageSwitchPlaceOrSkip(),
): Promise<void> {
	const link = { name: languageName(from, target) }
	if (place === 'overlay') {
		await openMenu(page)
		await overlayPanel(page).getByRole('link', link).click()
		return
	}
	await page
		.getByRole(place === 'header' ? 'banner' : 'contentinfo')
		.getByRole('navigation', { name: t(from)('nav.language.label'), exact: true })
		.getByRole('link', link)
		.click()
}

export async function horizontalOverflow(page: Page): Promise<number> {
	return page.evaluate(() => {
		const doc = document.documentElement
		return Math.max(
			doc.scrollWidth - doc.clientWidth,
			document.body.scrollWidth - doc.clientWidth,
		)
	})
}

// a declaration of the core's own stylesheet (a `.css` file or the `<style>` of an `.astro` one), so a
// spec checks that the rendered page applies the core's contract value without copying it. The first
// rule whose selector list holds `selector` exactly wins, which is the base rule before any media query
export function coreCss(file: string, selector: string, property: string): string {
	const text = readFileSync(new URL(file, CORE_SRC), 'utf8')
	const css = (file.endsWith('.astro') ? text.slice(text.indexOf('<style')) : text).replace(
		/\/\*[\s\S]*?\*\//g,
		'',
	)
	for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		if (!rule[1]!.split(',').some((part) => part.trim() === selector)) continue
		const value = new RegExp(`(?:^|[;\\s])${escapeRegExp(property)}\\s*:\\s*([^;]+)`).exec(
			rule[2]!,
		)?.[1]
		if (value) return value.trim()
	}
	throw new Error(`${file} declares no ${property} for ${selector}`)
}

export function coreFile(file: string): string {
	return readFileSync(new URL(file, CORE_SRC), 'utf8')
}

// the horizontal scroll a reader can do: what overflows the root element. `body` clips
// (`overflow-x: clip`), so a paint that only overflows body is cut at the viewport and not scrollable
export async function documentOverflow(page: Page): Promise<number> {
	return page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	)
}

// one entry of an HTML `sizes` attribute: its media condition, absent on the last, and its length
export type SizesEntry = { media?: string; length: string }

export function parseSizes(sizes: string): SizesEntry[] {
	const entries: string[] = []
	let depth = 0
	let start = 0
	for (let index = 0; index < sizes.length; index += 1) {
		const char = sizes[index]
		if (char === '(') depth += 1
		else if (char === ')') depth -= 1
		else if (char === ',' && depth === 0) {
			entries.push(sizes.slice(start, index))
			start = index + 1
		}
	}
	entries.push(sizes.slice(start))
	return entries.map((raw) => {
		const entry = raw.trim()
		if (!entry.startsWith('(')) return { length: entry }
		let close = 0
		for (let index = 0, level = 0; index < entry.length; index += 1) {
			if (entry[index] === '(') level += 1
			else if (entry[index] === ')' && --level === 0) {
				close = index
				break
			}
		}
		return { media: entry.slice(0, close + 1), length: entry.slice(close + 1).trim() }
	})
}

// a visible image and the `sizes` the browser resolves for it at the current viewport: the length of
// the first entry whose media condition matches (`matchMedia`), measured as the width of a probe
// element, next to the width the image is drawn at. An `object-fit: cover` image draws its photo wider
// than its box when the photo is wider than the box, by `photo / box`, and that is its drawn width. An image without `sizes` (or
// with an empty one) is returned with `sizes: ''` and no promise, so the spec fails on it instead of
// skipping it
export type ImageSizesCheck = { src: string; sizes: string; promised: number; drawn: number }

export async function imageSizesChecks(page: Page, selector: string): Promise<ImageSizesCheck[]> {
	const images = await page.locator(selector).evaluateAll((elements) =>
		elements.flatMap((element) => {
			const image = element as HTMLImageElement
			const box = image.getBoundingClientRect()
			// the photo's aspect from its `width` and `height` attributes, which a lazy image not yet
			// loaded has too
			const photoWidth = Number(image.getAttribute('width')) || image.naturalWidth
			const photoHeight = Number(image.getAttribute('height')) || image.naturalHeight
			const cover =
				getComputedStyle(image).objectFit === 'cover' &&
				photoWidth > 0 &&
				photoHeight > 0 &&
				box.height > 0
			const drawn = cover
				? box.width * Math.max(1, photoWidth / photoHeight / (box.width / box.height))
				: box.width
			const sizes = image.getAttribute('sizes')?.trim() ?? ''
			return drawn > 0 ? [{ src: image.currentSrc || image.src, sizes, drawn }] : []
		}),
	)
	const promised = await page.evaluate(
		(lists) =>
			lists.map((entries) => {
				const chosen = entries.find(
					(entry) => entry.media === undefined || matchMedia(entry.media).matches,
				)
				if (!chosen) return Number.NaN
				const probe = document.createElement('div')
				probe.style.cssText = `position:absolute;visibility:hidden;height:0;width:${chosen.length}`
				document.body.append(probe)
				const width = probe.getBoundingClientRect().width
				probe.remove()
				return width
			}),
		images.map((image) => (image.sizes ? parseSizes(image.sizes) : [])),
	)
	return images.map((image, index) => ({ ...image, promised: promised[index]! }))
}
