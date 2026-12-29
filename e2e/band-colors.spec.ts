import { expect, type Locator, type Page, test } from '@playwright/test'
import sharp from 'sharp'

import { albums, firstDocument } from './content.ts'
import {
	demoConfig,
	escapeRegExp,
	href,
	isCompactViewport,
	menuToggle,
	navRoute,
	openMenu,
	overlayPanel,
	referenceLocale,
	settleMenu,
	textFor,
} from './helpers.ts'

// the header, the footer and the heading of a page without a photo lie on `--color-surface`, not on the
// page, so a theme may color what stands there, and the form's button, apart from the rest

const CONTACTS = href(referenceLocale, 'contacts')
// a legal page has no banner, so its heading is the text hero
const TEXT_HERO_PAGE = '/rights/'

const COLORS = {
	'--color-footer-link': 'rgb(1, 2, 3)',
	'--color-footer-link-hover': 'rgb(4, 5, 6)',
	'--color-hero-heading': 'rgb(7, 8, 9)',
	'--color-accent-on-surface': 'rgb(10, 11, 12)',
	'--cf-button-bg': 'rgb(13, 14, 15)',
	'--cf-button-text': 'rgb(16, 17, 18)',
	'--color-menu-button': 'rgb(19, 20, 21)',
	'--color-menu-button-bg': 'rgb(22, 23, 24)',
} as const
type Token = keyof typeof COLORS
// the menu button draws another color in each theme and state, so its tests name it themselves
type MenuButtonToken = '--color-menu-button' | '--color-menu-button-bg'

// what the element draws while the theme leaves the token out, as the demo's does
const FALLBACKS: Record<Exclude<Token, MenuButtonToken>, string> = {
	'--color-footer-link': '--color-link',
	'--color-footer-link-hover': '--color-link-hover',
	'--color-hero-heading': '--color-heading',
	'--color-accent-on-surface': '--color-accent',
	'--cf-button-bg': '--color-alt-fixed',
	'--cf-button-text': '--color-paper',
}

const setTokens = (page: Page) =>
	page.evaluate((colors) => {
		for (const [token, value] of Object.entries(colors))
			document.documentElement.style.setProperty(token, value)
	}, COLORS)

// a CSS color as the page computes it
const colorOf = (page: Page, css: string) =>
	page.evaluate((value) => {
		const probe = document.createElement('div')
		probe.style.color = value
		document.body.append(probe)
		const { color } = getComputedStyle(probe)
		probe.remove()
		return color
	}, css)

type ColorProperty = 'color' | 'fill' | 'background-color' | 'outline-color' | 'border-top-color'

// `shown` is what the core makes of the token's color, the color itself by default
async function expectTokenColor(
	page: Page,
	element: Locator,
	token: keyof typeof FALLBACKS,
	properties: ColorProperty | readonly ColorProperty[] = 'color',
	shown = (color: string) => color,
): Promise<void> {
	const list = [properties].flat()
	const before = await colorOf(page, shown(`var(${FALLBACKS[token]})`))
	for (const property of list) await expect(element).toHaveCSS(property, before)
	await setTokens(page)
	const after = await colorOf(page, shown(COLORS[token]))
	expect(after).not.toBe(before)
	for (const property of list) await expect(element).toHaveCSS(property, after)
}

// a key press first, or the browser takes the focus for a pointer's and draws no ring
async function focusByKeyboard(page: Page, element: Locator): Promise<void> {
	await page.mouse.move(0, 0)
	await page.keyboard.press('Tab')
	await element.focus()
}

for (const [name, selector] of [
	['menu', '.footer-menu a'],
	['legal', '.footer-legal a'],
] as const) {
	test(`the ${name} links of the footer take the footer link color`, async ({ page }) => {
		await page.goto(CONTACTS)
		await expectTokenColor(page, page.locator(selector).first(), '--color-footer-link')
	})

	test(`the ${name} links of the footer take their hover color`, async ({ page }) => {
		await page.goto(CONTACTS)
		const link = page.locator(selector).first()
		await link.hover()
		await expectTokenColor(page, link, '--color-footer-link-hover')
	})

	test(`the ${name} links of the footer take their hover color in focus`, async ({ page }) => {
		await page.goto(CONTACTS)
		const link = page.locator(selector).first()
		await focusByKeyboard(page, link)
		await expectTokenColor(page, link, '--color-footer-link-hover')
	})
}

test('the heading of a page without a photo takes the hero heading color', async ({ page }) => {
	await page.goto(TEXT_HERO_PAGE)
	await expectTokenColor(page, page.locator('.page-hero h1'), '--color-hero-heading')
})

// the variant comes from `topSection.accent.section`, which the demo leaves at `alt`
test('the accented end of that heading takes the accent of the band', async ({ page }) => {
	await page.goto(TEXT_HERO_PAGE)
	const accent = page.locator('.page-hero__accent')
	await accent.evaluate((node) => {
		node.setAttribute('class', 'page-hero__accent page-hero__accent--accent')
	})
	await expectTokenColor(page, accent, '--color-accent-on-surface')
})

test('the section icon of the header takes the accent of the band', async ({ page }) => {
	test.skip(isCompactViewport(), 'the header shows the section icon only at 1024px and up')
	await page.goto(firstDocument('article').href(referenceLocale))
	const icon = page.locator('header.site-header .site-header__icon')
	await expect(icon.locator('svg')).toHaveCount(1)
	await expectTokenColor(page, icon, '--color-accent-on-surface')
})

test('the icon of a card without an image takes the accent of the band', async ({ page }) => {
	await page.goto(href(referenceLocale, 'articles'))
	const placeholder = page.locator('.card__media--placeholder').first()
	await expectTokenColor(page, placeholder, '--color-accent-on-surface')
	await page.reload()
	await expectTokenColor(page, placeholder.locator('svg'), '--color-accent-on-surface', 'fill')
})

test('the photo link of the viewer takes the accent of the band', async ({ page }) => {
	test.skip(demoConfig.viewer.moreInfo !== 'on', 'viewer.moreInfo is off in site.yaml')
	await page.emulateMedia({ reducedMotion: 'reduce' })
	await page.goto(albums[0]!.href(referenceLocale))
	await page.locator('a.album-photo').first().click()
	await expect(page.locator('.pswp')).toHaveClass(/pswp--ui-visible/)
	const link = page.locator('.pswp a.pswp__image-link')
	await expectTokenColor(page, link, '--color-accent-on-surface')
})

test('the current menu item takes the accent of the band', async ({ page }) => {
	test.skip(isCompactViewport(), 'the inline navbar is hidden below the lg breakpoint')
	await page.goto(href(referenceLocale, 'articles'))
	const current = page.locator('.top-menu-link[data-current-section]').filter({ visible: true })
	await expect(current).toHaveText(textFor(navRoute('articles').labels, referenceLocale))
	await expectTokenColor(page, current, '--color-accent-on-surface')
})

test('a link of the full-screen menu under the pointer takes the accent of the band', async ({
	page,
}) => {
	test.skip(!isCompactViewport(), 'the overlay menu is shown only below the lg breakpoint')
	await page.goto(CONTACTS)
	await openMenu(page)
	const link = overlayPanel(page).getByRole('link').first()
	await link.hover()
	await expectTokenColor(page, link, '--color-accent-on-surface')
})

for (const state of ['hover', 'focus'] as const)
	test(`the theme button of the full-screen menu takes the accent of the band on ${state}`, async ({
		page,
	}) => {
		test.skip(!isCompactViewport(), 'the overlay menu is shown only below the lg breakpoint')
		await page.goto(CONTACTS)
		await openMenu(page)
		await settleMenu(page)
		const button = overlayPanel(page).locator('.menu-overlay-theme')
		if (state === 'hover') await button.hover()
		else await focusByKeyboard(page, button)
		await expectTokenColor(page, button, '--color-accent-on-surface', [
			'color',
			'border-top-color',
		])
	})

for (const [name, selector, off] of [
	['photos', '.footer-recent__link', false],
	['badge', '.site-footer .footer-badge', demoConfig.footer.badge === 'off'],
] as const)
	test(`the focus ring of the footer ${name} takes the accent of the band`, async ({ page }) => {
		test.skip(off, `footer: the ${name} is off in site.yaml`)
		await page.goto(CONTACTS)
		const link = page.locator(selector).first()
		await focusByKeyboard(page, link)
		await expect(link).toHaveCSS('outline-style', 'solid')
		await expectTokenColor(page, link, '--color-accent-on-surface', 'outline-color')
	})

const submitButton = async (page: Page) => {
	await page.goto(CONTACTS)
	return page.locator('.contact-form__submit')
}

test('the submit button of the contact form takes its own colors', async ({ page }) => {
	const button = await submitButton(page)
	await expectTokenColor(page, button, '--cf-button-bg', 'background-color')
	await page.reload()
	await expectTokenColor(page, button, '--cf-button-text')
})

test('the submit button darkens its own fill under the pointer', async ({ page }) => {
	const button = await submitButton(page)
	await button.hover()
	await expectTokenColor(
		page,
		button,
		'--cf-button-bg',
		'background-color',
		(fill) => `color-mix(in srgb, ${fill} 90%, var(--color-shade))`,
	)
})

test('the disabled submit button fades its own colors', async ({ page }) => {
	const half = (color: string) => `color-mix(in srgb, ${color} 50%, transparent)`
	const disable = (button: Locator) =>
		button.evaluate((node) => {
			;(node as HTMLButtonElement).disabled = true
		})
	const button = await submitButton(page)
	await disable(button)
	await expectTokenColor(page, button, '--cf-button-bg', 'background-color', half)
	await page.reload()
	await disable(button)
	await expectTokenColor(page, button, '--cf-button-text', 'color', half)
})

// the outline lies on the page around the button, where the button's own fill may not read
test('the focus outline of the submit button ignores its own fill', async ({ page }) => {
	const button = await submitButton(page)
	await focusByKeyboard(page, button)
	await setTokens(page)
	await expect(button).toHaveCSS('background-color', COLORS['--cf-button-bg'])
	await expect(button).toHaveCSS('outline-style', 'solid')
	await expect(button).toHaveCSS('outline-color', await colorOf(page, 'var(--color-alt-fixed)'))
})

// the closed button of an inner page, then the open one, in the theme the page is set to
const LINES = {
	dark: { closed: '--color-on-image', open: '--color-on-image' },
	light: { closed: '--color-logo', open: '--color-surface' },
} as const
const menuBar = (page: Page) => menuToggle(page).locator('.bar-top')
const backing = (page: Page) =>
	menuToggle(page).evaluate((node) => getComputedStyle(node, '::before').backgroundColor)
const NO_BACKING = 'rgba(0, 0, 0, 0)'
const setTheme = (page: Page, theme: string) =>
	page.evaluate((name) => {
		document.documentElement.dataset.theme = name
	}, theme)

for (const theme of ['dark', 'light'] as const)
	test(`the menu button of an inner page takes its own colors in the ${theme} theme`, async ({
		page,
	}) => {
		test.skip(!isCompactViewport(), 'the overlay menu is shown only below the lg breakpoint')
		await page.goto(CONTACTS)
		await setTheme(page, theme)
		const bar = menuBar(page)
		const { closed, open } = LINES[theme]
		const box = await menuToggle(page).boundingBox()
		await expect(bar).toHaveCSS('background-color', await colorOf(page, `var(${closed})`))
		expect(await backing(page)).toBe(NO_BACKING)
		await openMenu(page)
		await expect(bar).toHaveCSS('background-color', await colorOf(page, `var(${open})`))

		await setTokens(page)
		await expect(bar).toHaveCSS('background-color', COLORS['--color-menu-button'])
		expect(await backing(page)).toBe(NO_BACKING)
		await menuToggle(page).click()
		await expect(menuToggle(page)).toHaveAttribute('aria-expanded', 'false')
		await expect(bar).toHaveCSS('background-color', COLORS['--color-menu-button'])
		expect(await backing(page)).toBe(COLORS['--color-menu-button-bg'])
		// the halo of the bars melts into the backing
		await expect(bar).toHaveCSS(
			'box-shadow',
			new RegExp(`^${escapeRegExp(COLORS['--color-menu-button-bg'])} `),
		)
		expect(await menuToggle(page).boundingBox()).toEqual(box)
	})

test('the backing of the menu button is painted beyond it, faded over the page', async ({
	page,
}) => {
	test.skip(!isCompactViewport(), 'the overlay menu is shown only below the lg breakpoint')
	await page.goto(CONTACTS)
	await page.evaluate(() => window.scrollTo(0, window.innerHeight))
	await page.mouse.move(0, 0)
	await expect(menuToggle(page)).toHaveCSS('opacity', '0.7')
	const box = (await menuToggle(page).boundingBox())!
	const clip = {
		x: Math.floor(box.x) - 4,
		y: Math.floor(box.y + box.height / 2),
		width: 1,
		height: 1,
	}
	const pixel = async () => {
		const { data } = await sharp(await page.screenshot({ clip }))
			.removeAlpha()
			.raw()
			.toBuffer({ resolveWithObject: true })
		return [...data.subarray(0, 3)]
	}
	const under = await pixel()
	await page.evaluate(() =>
		document.documentElement.style.setProperty('--color-menu-button-bg', 'rgb(200, 0, 100)'),
	)
	const seen = [200, 0, 100].map((channel, i) => channel * 0.7 + under[i]! * 0.3)
	const off = async () =>
		Math.max(...(await pixel()).map((channel, i) => Math.abs(channel - seen[i]!)))
	await expect.poll(off).toBeLessThanOrEqual(2)
})

test('the backing of the menu button takes no clicks', async ({ page }) => {
	test.skip(!isCompactViewport(), 'the overlay menu is shown only below the lg breakpoint')
	await page.goto(CONTACTS)
	await setTokens(page)
	const box = (await menuToggle(page).boundingBox())!
	const hit = (x: number, y: number) =>
		page.evaluate(
			([left, top]) =>
				Boolean(document.elementFromPoint(left!, top!)?.closest('.menu-overlay-toggle')),
			[x, y],
		)
	expect(await hit(box.x + 2, box.y + 2)).toBe(true)
	expect(await hit(box.x - 4, box.y + 2)).toBe(false)
})

test('the menu button of the home page takes the line color without a backing', async ({
	page,
}) => {
	await page.goto(href(referenceLocale, ''))
	const bar = menuBar(page)
	await expect(bar).toHaveCSS('background-color', await colorOf(page, 'var(--color-on-image)'))
	await setTokens(page)
	await expect(bar).toHaveCSS('background-color', COLORS['--color-menu-button'])
	expect(await backing(page)).toBe(NO_BACKING)
})
