import '../__fixtures__/dom.ts'

import { experimental_AstroContainer as AstroContainer } from 'astro/container'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { buildSiteConfig } from '../config/__fixtures__/site-config.ts'
import type { FooterBadge, FooterVersion, SiteConfig } from '../config/site-schema.ts'
import { footerPromoContext } from '../lib/portfolio/footer-promo-build.ts'
import Replacement from './__fixtures__/footer-copyright-replacement.astro'
import SiteFooter from './site-footer.astro'

const config = vi.hoisted(() => ({ site: undefined as unknown as SiteConfig }))
vi.mock('../config/site.ts', async () => ({
	...(await import('../config/site-schema.ts')),
	get site() {
		return config.site
	},
}))
// the store of `astro:content` is filled only where `astro dev` has run, so the recent works come from
// the demo's own entries
vi.mock('astro:content', async () => {
	const { siteRoot } = await import('../config/site-root.ts')
	const { loadContentSnapshot } = await import('../lib/content/files.ts')
	const { albums, photos } = await loadContentSnapshot(siteRoot)
	const collections: Record<string, readonly unknown[]> = { albums, photos }
	return { getCollection: async (name: string) => collections[name] ?? [] }
})
const overrides = vi.hoisted(() => ({}) as Record<string, unknown>)
vi.mock('virtual:astrum-scena/overrides', () => ({ overrides }))
vi.mock('virtual:astrum-scena/build-info', () => ({
	buildInfo: { commit: undefined, siteVersion: '2.4.0', coreVersion: '0.13.0' },
}))

const BADGE: FooterBadge = {
	variant: 'logo',
	color: 'theme',
	background: 'off',
	place: 'privacy',
}
const VERSION: FooterVersion = {
	place: 'copyrightInline',
	color: 'muted',
	size: 'small',
	radius: 'full',
}

type Footer = SiteConfig['footer']

let container: AstroContainer
beforeAll(async () => {
	container = await AstroContainer.create()
})
beforeEach(() => {
	config.site = buildSiteConfig()
	delete overrides['footer-copyright']
})

async function render(
	footer: Partial<Footer>,
	props: { lang?: string; hidePrivacyLinks?: boolean } = {},
): Promise<HTMLElement> {
	Object.assign(config.site.footer, footer)
	document.body.innerHTML = await container.renderToString(SiteFooter, {
		props: { lang: 'en', promo: footerPromoContext('test:footer-marks'), ...props },
	})
	return document.querySelector<HTMLElement>('.site-footer')!
}

// the marks by the class of their first element
const isBadge = (mark: Element | null | undefined) => mark?.querySelector('.footer-badge') != null
const isChip = (mark: Element | null | undefined) => mark?.querySelector('.footer-version') != null
const COLUMNS = '.footer-columns'
const FIRST = '.footer-columns__item:first-child'
const LINKS = '.footer-columns__item--links'

// the element each place stands right under
const ANCHORS = {
	copyright: '.site-footer__copyright',
	quote: '.footer-quote',
	social: '.social-icons',
	menu: `${LINKS} > nav:first-child`,
	privacy: '.footer-legal',
	recentWorks: '.footer-recent',
	columns: COLUMNS,
} as const

describe('the footer without marks', () => {
	it('has the markup it has with them, less the marks', async () => {
		const bare = (await render({})).innerHTML
		expect(bare).not.toContain('footer-mark')
		const marked = await render({ badge: BADGE, version: { ...VERSION, place: 'columns' } })
		const marks = marked.querySelectorAll('.footer-mark')
		expect(marks).toHaveLength(2)
		for (const mark of marks) mark.remove()
		const text = (html: string) => html.replace(/\s+/g, ' ').replaceAll('> <', '><')
		expect(text(marked.innerHTML)).toBe(text(bare))
	})
})

describe('the places', () => {
	it.each(Object.entries(ANCHORS))(
		'puts the badge right under its element at %s',
		async (place, anchor) => {
			const footer = await render({
				badge: { ...BADGE, place: place as keyof typeof ANCHORS },
			})
			expect(footer.querySelectorAll('.footer-badge')).toHaveLength(1)
			expect(isBadge(footer.querySelector(anchor)!.nextElementSibling)).toBe(true)
		},
	)

	it.each(['copyright', 'privacy', 'recentWorks', 'columns'] as const)(
		'puts the chip under the badge when both stand at %s',
		async (place) => {
			const footer = await render({
				badge: { ...BADGE, place },
				version: { ...VERSION, place },
			})
			const badge = footer.querySelector(ANCHORS[place])!.nextElementSibling!
			expect(isBadge(badge)).toBe(true)
			expect(isChip(badge.nextElementSibling)).toBe(true)
			expect(footer.querySelectorAll('.footer-mark')).toHaveLength(2)
		},
	)

	it('keeps the inline chip next to the copyright line, before the badge under it', async () => {
		const footer = await render({
			badge: { ...BADGE, place: 'copyright' },
			version: VERSION,
		})
		const chip = footer.querySelector('.site-footer__copyright')!.nextElementSibling!
		expect(isChip(chip)).toBe(true)
		expect(chip.classList.contains('footer-mark--inline')).toBe(true)
		expect(isBadge(chip.nextElementSibling)).toBe(true)
	})

	it("stands outside the paragraph a site's footer-copyright replaces", async () => {
		overrides['footer-copyright'] = Replacement
		const footer = await render({ version: VERSION })
		const line = footer.querySelector('p.site-footer__copyright')!
		expect(line.querySelector('[data-replacement="footer-copyright"]')).not.toBeNull()
		expect(line.querySelector('.footer-version')).toBeNull()
		expect(isChip(line.nextElementSibling)).toBe(true)
	})
})

describe('an element the page does not show', () => {
	const last = (footer: HTMLElement, column: string) =>
		footer.querySelector(column)!.lastElementChild
	const underColumns = (footer: HTMLElement) => footer.querySelector(COLUMNS)!.nextElementSibling

	it.each<[string, FooterBadge['place'], Partial<Footer>, string]>([
		['the quote is off', 'quote', { quote: 'off' }, FIRST],
		['the social icons are off', 'social', { social: 'off' }, FIRST],
	])('moves the badge to the end of the column when %s', async (_, place, off, column) => {
		const footer = await render({ ...off, badge: { ...BADGE, place } })
		expect(isBadge(last(footer, column))).toBe(true)
		expect(footer.querySelectorAll('.footer-badge')).toHaveLength(1)
	})

	it('moves the badge to the end of the links column without the privacy links', async () => {
		const footer = await render({ badge: BADGE }, { hidePrivacyLinks: true })
		expect(footer.querySelector('.footer-legal')).toBeNull()
		expect(isBadge(last(footer, LINKS))).toBe(true)
	})

	it('moves the badge to the end of the links column when the menu is empty', async () => {
		config.site.menu = { ...config.site.menu, items: [] }
		const footer = await render({ badge: { ...BADGE, place: 'menu' } })
		expect(isBadge(last(footer, LINKS))).toBe(true)
	})

	it.each<[FooterBadge['place'], Partial<Footer>]>([
		['quote', { quote: 'off', social: 'off' }],
		['social', { quote: 'off', social: 'off' }],
		['recentWorks', { recentWorks: 'off' }],
	])('moves the badge under the columns when the column of %s is gone', async (place, off) => {
		const footer = await render({ ...off, badge: { ...BADGE, place } })
		expect(isBadge(underColumns(footer))).toBe(true)
		expect(footer.querySelector(`${COLUMNS} .footer-badge`)).toBeNull()
	})

	it('puts the badge first when the fallback brings both marks together', async () => {
		const footer = await render({
			recentWorks: 'off',
			badge: { ...BADGE, place: 'recentWorks' },
			version: { ...VERSION, place: 'columns' },
		})
		const badge = underColumns(footer)
		expect(isBadge(badge)).toBe(true)
		expect(isChip(badge!.nextElementSibling)).toBe(true)
	})
})

describe('the badge', () => {
	const card: FooterBadge = { variant: 'card', color: 'theme', place: 'privacy' }
	const VARIANTS: FooterBadge[] = [
		{ ...BADGE, variant: 'line' },
		BADGE,
		{ ...BADGE, variant: 'plate' },
		card,
	]

	it.each(
		VARIANTS.flatMap((badge) => [
			{ badge, lang: 'en', label: 'Made with Astrum Scena', caption: 'Made with' },
			{ badge, lang: 'ru', label: 'Сделано на Astrum Scena', caption: 'Сделано на' },
		]),
	)(
		'$badge.variant in $lang links to npm and is named',
		async ({ badge, lang, label, caption }) => {
			const link = (await render({ badge }, { lang })).querySelector<HTMLAnchorElement>(
				'a.footer-badge',
			)!
			expect(link.href).toBe('https://www.npmjs.com/package/@picasso-ai/astrum-scena')
			expect(link.target).toBe('_blank')
			expect(link.rel).toBe('noopener noreferrer')
			expect(link.getAttribute('aria-label')).toBe(label)
			// the logo has no caption, so its tooltip carries the text
			expect(link.getAttribute('title')).toBe(badge.variant === 'logo' ? label : null)
			expect(link.textContent.trim()).toBe(badge.variant === 'logo' ? '' : caption)
			expect(link.querySelectorAll('svg path').length).toBeGreaterThan(0)
		},
	)

	it('has a backing where the config asks for one, and always on the card', async () => {
		const backed = async (badge: FooterBadge) =>
			(await render({ badge })).querySelector('.footer-badge--backed') !== null
		expect(await backed(BADGE)).toBe(false)
		expect(await backed({ ...BADGE, background: 'on' })).toBe(true)
		expect(await backed(card)).toBe(true)
	})

	it('carries the brand colors only with color: brand', async () => {
		const style = async (color: FooterBadge['color']) =>
			(await render({ badge: { ...BADGE, color } }))
				.querySelector('.footer-badge')!
				.getAttribute('style')
		expect(await style('theme')).toBeNull()
		expect(await style('mono')).toBeNull()
		expect(await style('brand')).toContain('--brand-star:')
	})
})

describe('the version chip', () => {
	it.each([
		['en', 'Site version: 2.4.0', 'Astrum Scena core version: 0.13.0'],
		['ru', 'Версия сайта: 2.4.0', 'Версия ядра Astrum Scena: 0.13.0'],
	])('names both halves in %s in the tooltip and for screen readers', async (lang, ...labels) => {
		const footer = await render({ version: VERSION }, { lang })
		const halves = [...footer.querySelectorAll('.footer-version__half')]
		expect(halves.map((half) => half.getAttribute('title'))).toEqual(labels)
		expect(halves.map((half) => half.querySelector('.sr-only')!.textContent)).toEqual(labels)
		expect(
			halves.map((half) => half.querySelector('[aria-hidden="true"]')!.textContent),
		).toEqual(['2.4.0', '0.13.0'])
	})

	it('takes its look from the config', async () => {
		const footer = await render({
			version: { place: 'columns', color: 'accent', size: 'medium', radius: 8 },
		})
		expect(footer.querySelector('.footer-version')!.className).toBe(
			'footer-version footer-version--accent footer-version--medium footer-version--radius-8',
		)
	})
})
