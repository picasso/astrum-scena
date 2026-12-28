import { expect, type Page, test } from '@playwright/test'

import {
	ALBUMS_SEGMENT,
	endsWith,
	expectCenteredMenu,
	href,
	isCompactViewport,
	menuToggle,
	navRoute,
	openMenu,
	overlayPanel,
	referenceLocale,
	settleMenu,
	t,
	textFor,
} from './helpers.ts'

const PORTFOLIO = href(referenceLocale, ALBUMS_SEGMENT)
const ARTICLES = href(referenceLocale, 'articles')
const articlesLabel = textFor(navRoute('articles').labels, referenceLocale)
const labels = t(referenceLocale)

// an inner page on purpose: the fullscreen home is overflow-hidden and has no <main>, so it would
// not show the background scroll lock or inert
test.beforeEach(async ({ page }) => {
	test.skip(
		!isCompactViewport(),
		'overlay hamburger is shown only below the lg breakpoint on inner pages',
	)
	await page.goto(PORTFOLIO)
})

test('opens and closes via the toggle button', async ({ page }) => {
	const toggle = menuToggle(page)
	await expect(toggle).toHaveAttribute('aria-expanded', 'false')
	await expect(overlayPanel(page)).not.toHaveAttribute('data-open')

	await openMenu(page)

	await toggle.click()
	await expect(toggle).toHaveAttribute('aria-expanded', 'false')
	await expect(overlayPanel(page)).not.toHaveAttribute('data-open')
})

test('closes on Escape and returns focus to the toggle', async ({ page }) => {
	await openMenu(page)
	await page.keyboard.press('Escape')

	await expect(overlayPanel(page)).not.toHaveAttribute('data-open')
	await expect(menuToggle(page)).toBeFocused()
})

test('moves focus into the panel on open', async ({ page }) => {
	await openMenu(page)
	const firstLink = overlayPanel(page).getByRole('link').first()
	await expect(firstLink).toBeFocused()
})

test('traps focus within the panel', async ({ page }) => {
	await openMenu(page)

	const focusables = overlayPanel(page).locator(
		'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
	)
	const count = await focusables.count()
	const first = focusables.first()
	const last = focusables.nth(count - 1)

	await expect(first).toBeFocused()
	await page.keyboard.press('Shift+Tab')
	await expect(last).toBeFocused()

	await page.keyboard.press('Tab')
	await expect(first).toBeFocused()
})

test('locks background scroll and restores position on close', async ({ page }) => {
	await page.evaluate(() => {
		document.body.style.minHeight = '3000px'
	})
	await page.evaluate(() => window.scrollTo(0, 300))
	expect(await page.evaluate(() => window.scrollY)).toBe(300)

	// a programmatic click skips the scroll into view that locator.click does, so the lock captures
	// position 300; toPass retries until the menu script binds, and the aria-expanded guard prevents
	// a double toggle
	await expect(async () => {
		await page.evaluate(() => {
			const btn = document.querySelector<HTMLButtonElement>(
				'button[aria-controls="site-menu-overlay"]',
			)
			if (btn?.getAttribute('aria-expanded') !== 'true') btn?.click()
		})
		await expect(overlayPanel(page)).toHaveAttribute('data-open', 'true', { timeout: 500 })
	}).toPass({ timeout: 5000 })

	expect(await page.evaluate(() => document.body.style.position)).toBe('fixed')
	expect(await page.evaluate(() => document.body.style.width)).toBe('100%')
	expect(await page.evaluate(() => document.body.style.top)).toBe('-300px')

	await page.keyboard.press('Escape')
	await expect(overlayPanel(page)).not.toHaveAttribute('data-open')
	// focus returns to the toggle with preventScroll, so it does not undo the restored position
	expect(await page.evaluate(() => document.body.style.position)).toBe('')
	expect(await page.evaluate(() => document.body.style.top)).toBe('')
	expect(await page.evaluate(() => window.scrollY)).toBe(300)
})

test('marks background regions inert while open', async ({ page }) => {
	const main = page.locator('main[data-menu-inert]')
	await expect(main).toHaveJSProperty('inert', false)

	await openMenu(page)
	await expect(main).toHaveJSProperty('inert', true)

	await page.keyboard.press('Escape')
	await expect(main).toHaveJSProperty('inert', false)
})

test('navigating a link closes the overlay', async ({ page }) => {
	await openMenu(page)
	await overlayPanel(page).getByRole('link', { name: articlesLabel, exact: true }).click()

	await expect(page).toHaveURL(endsWith(ARTICLES))
	await expect(overlayPanel(page)).not.toHaveAttribute('data-open')
})

// ClientRouter swaps the page under an open menu on browser Back; the old page's keydown trap must
// go with it, or Tab keeps refocusing the detached panel
test('releases the open overlay when Back leaves the page', async ({ page }) => {
	await openMenu(page)
	await overlayPanel(page).getByRole('link', { name: articlesLabel, exact: true }).click()
	await expect(page).toHaveURL(endsWith(ARTICLES))

	await openMenu(page)
	await page.goBack()
	await expect(page).toHaveURL(endsWith(PORTFOLIO))

	await expect(overlayPanel(page)).not.toHaveAttribute('data-open')
	await expect(menuToggle(page)).toHaveAttribute('aria-expanded', 'false')
	await expect(page.locator('html')).toHaveAttribute('data-menu-open', 'false')
	await expect(page.locator('main[data-menu-inert]')).toHaveJSProperty('inert', false)
	expect(await page.evaluate(() => document.body.style.position)).toBe('')

	await page.keyboard.press('Tab')
	expect(
		await page.evaluate(
			() => document.activeElement !== document.body && document.activeElement?.isConnected,
		),
	).toBe(true)

	// the menu of the page Back returned to is bound, not just rendered closed
	await openMenu(page)
	await expect(overlayPanel(page).getByRole('link').first()).toBeFocused()
	await page.keyboard.press('Escape')
	await expect(overlayPanel(page)).not.toHaveAttribute('data-open')
})

test('closes and releases the open overlay when the viewport crosses to desktop', async ({
	page,
}) => {
	await openMenu(page)
	const { height } = page.viewportSize()!
	await page.setViewportSize({ width: 1280, height })

	await expect(overlayPanel(page)).not.toHaveAttribute('data-open')
	await expect(menuToggle(page)).toHaveAttribute('aria-expanded', 'false')
	expect(
		await page.evaluate(() =>
			Array.from(document.querySelectorAll<HTMLElement>('[data-menu-inert]')).some(
				(el) => el.inert,
			),
		),
	).toBe(false)
	expect(await page.evaluate(() => document.body.style.position)).toBe('')
})

test('syncs the theme button to a stored light theme and to its own toggle', async ({ page }) => {
	await page.evaluate(() => localStorage.setItem('theme', 'light'))
	await page.reload()
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

	await openMenu(page)
	const themeButton = overlayPanel(page).locator('.menu-overlay-theme')
	await expect(themeButton).toHaveText(labels('theme.toggle.toDark'))
	await expect(themeButton).toHaveAttribute('aria-pressed', 'false')

	await themeButton.click()
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
	await expect(themeButton).toHaveText(labels('theme.toggle.toLight'))
	await expect(themeButton).toHaveAttribute('aria-pressed', 'true')
})

// a phone in landscape or a 200% zoom: the menu is taller than the viewport and scrolls in the panel
test.describe('on a viewport shorter than the menu', () => {
	const SHORT = { width: 375, height: 300 }
	const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'

	test.beforeEach(async ({ page }) => {
		await page.setViewportSize(SHORT)
		await openMenu(page)
		await expect(overlayPanel(page).getByRole('link')).not.toHaveCount(0)
		await settleMenu(page)
	})

	const expectFirstItemShown = async (page: Page) => {
		const first = overlayPanel(page).getByRole('link').first()
		await expect(first).toBeFocused()
		await expect(first).toBeInViewport({ ratio: 1 })
		const toggle = (await menuToggle(page).boundingBox())!
		expect((await first.boundingBox())!.y).toBeGreaterThanOrEqual(toggle.y + toggle.height)
	}

	test('shows the first item below the toggle on open', async ({ page }) => {
		await expectFirstItemShown(page)
	})

	test('reopens at the top after the panel was scrolled', async ({ page }) => {
		const panel = overlayPanel(page)
		await page.mouse.move(SHORT.width / 2, SHORT.height / 2)
		await page.mouse.wheel(0, 40)
		await expect.poll(() => panel.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
		await page.keyboard.press('Escape')
		await expect(panel).not.toHaveAttribute('data-open')

		await openMenu(page)
		await settleMenu(page)
		await expectFirstItemShown(page)
	})

	test('keeps a scroll of the panel from reaching the page', async ({ page }) => {
		await expect(overlayPanel(page)).toHaveCSS('overscroll-behavior-y', 'contain')
	})

	test('brings the last item into view by Tab', async ({ page }) => {
		const focusables = overlayPanel(page).locator(FOCUSABLE)
		const count = await focusables.count()
		const last = focusables.nth(count - 1)
		await expect(last).not.toBeInViewport({ ratio: 1 })
		for (let i = 1; i < count; i++) await page.keyboard.press('Tab')
		await expect(last).toBeFocused()
		await expect(last).toBeInViewport({ ratio: 1 })
	})

	test('scrolls to the last item by the wheel and follows its link', async ({ page }) => {
		const panel = overlayPanel(page)
		const last = panel.locator(FOCUSABLE).last()
		await expect(last).not.toBeInViewport({ ratio: 1 })
		await page.mouse.move(SHORT.width / 2, SHORT.height / 2)
		await page.mouse.wheel(0, 2000)
		await expect(last).toBeInViewport({ ratio: 1 })

		// in view before the click, which would otherwise scroll it there itself
		const lastLink = panel.getByRole('navigation').first().getByRole('link').last()
		await expect(lastLink).toBeInViewport({ ratio: 1 })
		const target = (await lastLink.getAttribute('href'))!
		await lastLink.click()
		await expect(page).toHaveURL(endsWith(target))
		await expect(panel).not.toHaveAttribute('data-open')
	})
})

test('keeps a menu that fits centered and unscrolled on a tall viewport', async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 812 })
	await openMenu(page)
	await expectCenteredMenu(page)
})

// WCAG relative luminance of an opaque sRGB color
function luminance([r, g, b]: readonly number[]): number {
	const linear = (c: number) => {
		const s = c / 255
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
	}
	return 0.2126 * linear(r!) + 0.7152 * linear(g!) + 0.0722 * linear(b!)
}

// a computed `rgb()`/`rgba()` value as [r, g, b, alpha]
function parseRgb(value: string): number[] {
	const match = /^rgba?\(([^)]+)\)$/.exec(value)
	if (!match) throw new Error(`not an rgb() color: ${value}`)
	const [r, g, b, a = 1] = match[1]!
		.split(/[\s,/]+/)
		.filter(Boolean)
		.map(Number)
	return [r!, g!, b!, a]
}

test('the closed toggle contrasts with the light page behind it', async ({ page }) => {
	await page.evaluate(() => localStorage.setItem('theme', 'light'))
	await page.reload()
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
	await page.evaluate(() => window.scrollTo(0, window.innerHeight))

	const bar = menuToggle(page).locator('.bar').first()
	await expect(bar).toBeVisible()
	// the toggle is translucent while closed, so the bars are composited over the page first
	await expect(menuToggle(page)).toHaveCSS('opacity', '0.7')
	const colors = await page.evaluate(() => ({
		bar: getComputedStyle(document.querySelector('.menu-overlay-toggle .bar')!).backgroundColor,
		opacity: Number(getComputedStyle(document.querySelector('.menu-overlay-toggle')!).opacity),
		page: getComputedStyle(document.body).backgroundColor,
	}))
	const [br, bg, bb, barAlpha] = parseRgb(colors.bar)
	const background = parseRgb(colors.page)
	expect(background[3]).toBe(1)
	const alpha = barAlpha! * colors.opacity
	expect(alpha).toBeGreaterThan(0)
	const seen = [br!, bg!, bb!].map((c, i) => c * alpha + background[i]! * (1 - alpha))
	const [light, dark] = [luminance(seen), luminance(background)].sort((x, y) => y - x)
	expect((light! + 0.05) / (dark! + 0.05)).toBeGreaterThanOrEqual(3)

	// a light halo, not the dark shadow of the dark theme; a color-mix() serializes as color(srgb …)
	const shadow = await bar.evaluate((element) => getComputedStyle(element).boxShadow)
	const srgb = /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(shadow)
	const rgb = /rgba?\([^)]+\)/.exec(shadow)
	expect(srgb ?? rgb, shadow).not.toBeNull()
	const haloColor = srgb ? srgb.slice(1, 4).map((c) => Number(c) * 255) : parseRgb(rgb![0])
	expect(luminance(haloColor)).toBeGreaterThan(0.5)

	// the open X keeps the light theme's bar color on the dark panel; the logo color is for the page
	const token = (name: string) =>
		page.evaluate((property) => {
			const probe = document.createElement('span')
			probe.style.backgroundColor = `var(${property})`
			document.body.append(probe)
			const color = getComputedStyle(probe).backgroundColor
			probe.remove()
			return color
		}, name)
	const [surface, logo] = [await token('--color-surface'), await token('--color-logo')]
	expect(surface).not.toBe(logo)
	await openMenu(page)
	await expect(bar).toHaveCSS('background-color', surface)
})

// the overlay CSS ships in the page head, so the closed overlay is styled with no script at all
test.describe('without JavaScript', () => {
	test.use({ javaScriptEnabled: false })

	for (const [name, path] of [
		['home', href(referenceLocale, '')],
		['inner page', PORTFOLIO],
	] as const) {
		test(`styles the closed overlay without JavaScript on the ${name}`, async ({ page }) => {
			await page.goto(path)
			await expect(overlayPanel(page)).toBeHidden()
			await expect(menuToggle(page)).toHaveCSS('position', 'fixed')
		})
	}
})
