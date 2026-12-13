import { expect, type Page, test } from '@playwright/test'

import { albums, blocksPage, firstDocument } from './content.ts'
import { demoConfig, href, imageSizesChecks, referenceLocale, viewportWidth } from './helpers.ts'

// the `sizes` of the card, gallery and album images never promises the browser less than the image
// draws, so a 1x screen gets a file at least as wide as the image. Each surface is checked at its own
// viewports, which this spec sets, so one project runs it
const VIEWPORTS = [375, 500, 800, 1100, 1440]
const PROJECT_VIEWPORT = 1440
// the drawn width rounds to the device pixel, the probe to the layout pixel
const TOLERANCE_PX = 1

const lang = referenceLocale
const SURFACES = [
	{
		name: 'MoreDocuments of an article',
		path: firstDocument('article', (document) => !document.unlisted).href(lang),
		images: 'nav.more-documents img',
	},
	{
		// the page's own `moreDocs` targets in the `moreDocs.page` grid
		name: 'MoreDocuments grid of the blocks page',
		path: blocksPage.href(lang),
		images: 'nav.more-documents img',
	},
	{
		name: 'Portfolio index cards',
		path: href(lang, 'portfolio'),
		images: '.gallery-aside__main img',
	},
]

const article = (slug: string) =>
	firstDocument('article', (document) => document.slug === slug).href(lang)

// the justified galleries of the demo: a static one on an article and on the blocks page, and a random
// one, whose `<noscript>` copies are what a reader without JS sees
const JUSTIFIED_GALLERY = '[data-gallery-layout="justified"]'
const GALLERY_PAGES = [
	{ name: 'static justified Gallery', path: article('reading-the-light') },
	{ name: 'random justified Gallery', path: article('three-legs-and-a-head') },
	{ name: 'justified Gallery of the blocks page', path: blocksPage.href(lang) },
]
const RANDOM_GALLERY = GALLERY_PAGES[1]!

// the justified albums of the demo, whose grid lays its rows out with CSS alone
const JUSTIFIED_ALBUMS = ['coastal-light', 'panoramas'].map((id) => {
	const album = albums.find((entry) => entry.id === id)
	if (!album) throw new Error(`the demo has no published album "${id}"`)
	return { name: `justified album ${id}`, path: album.href(lang) }
})

// the coordinator has filled and packed every justified gallery; it does both in the task that marks
// the gallery ready
async function waitForJustifiedRows(page: Page) {
	await page.waitForFunction(
		(selector) =>
			[...document.querySelectorAll<HTMLElement>(selector)].every(
				(gallery) => gallery.dataset.galleryReady !== undefined,
			),
		JUSTIFIED_GALLERY,
	)
}

async function expectSizesCoverDrawn(page: Page, name: string, selector: string, width: number) {
	const checks = await imageSizesChecks(page, selector)
	expect(checks.length, `${name} at ${width}px: images checked`).toBeGreaterThan(0)
	for (const check of checks) {
		expect(check.sizes, `${name} at ${width}px: ${check.src} has a sizes`).not.toBe('')
		expect(
			check.promised,
			`${name} at ${width}px: ${check.src} drawn at ${check.drawn}px, sizes "${check.sizes}"`,
		).toBeGreaterThanOrEqual(check.drawn - TOLERANCE_PX)
	}
}

test.beforeEach(() => {
	test.skip(
		viewportWidth() !== PROJECT_VIEWPORT,
		'sets its own viewports, so one project runs it',
	)
})

test('the blocks page lays out its MoreDocuments as a grid, so a grid is checked', () => {
	expect(demoConfig.moreDocs.page.layout).toBe('grid')
})

for (const surface of SURFACES) {
	test(`the ${surface.name} promise at least the width they draw`, async ({ page }) => {
		for (const width of VIEWPORTS) {
			await page.setViewportSize({ width, height: 900 })
			const response = await page.goto(surface.path)
			expect(response?.ok(), `${surface.path} at ${width}px`).toBe(true)
			await expectSizesCoverDrawn(page, surface.name, surface.images, width)
		}
	})
}

for (const album of JUSTIFIED_ALBUMS) {
	test(`the ${album.name} promises at least the width its photos draw`, async ({ page }) => {
		for (const width of VIEWPORTS) {
			await page.setViewportSize({ width, height: 900 })
			const response = await page.goto(album.path)
			expect(response?.ok(), `${album.path} at ${width}px`).toBe(true)
			await expect(page.locator('.album-grid.album-justified')).toHaveCount(1)
			await expectSizesCoverDrawn(page, album.name, '.album-grid img', width)
		}
	})
}

for (const gallery of GALLERY_PAGES) {
	test(`the ${gallery.name} promises at least the width its rows draw`, async ({ page }) => {
		for (const width of VIEWPORTS) {
			await page.setViewportSize({ width, height: 900 })
			const response = await page.goto(gallery.path)
			expect(response?.ok(), `${gallery.path} at ${width}px`).toBe(true)
			await waitForJustifiedRows(page)
			await expectSizesCoverDrawn(page, gallery.name, `${JUSTIFIED_GALLERY} img`, width)
		}
	})
}

test.describe('without JavaScript', () => {
	test.use({ javaScriptEnabled: false })

	for (const gallery of GALLERY_PAGES) {
		test(`the ${gallery.name} promises at least the width its flex rows draw`, async ({
			page,
		}) => {
			for (const width of VIEWPORTS) {
				await page.setViewportSize({ width, height: 900 })
				const response = await page.goto(gallery.path)
				expect(response?.ok(), `${gallery.path} at ${width}px`).toBe(true)
				await expectSizesCoverDrawn(page, gallery.name, `${JUSTIFIED_GALLERY} img`, width)
			}
		})
	}

	test('the random justified Gallery shows its <noscript> cells', async ({ page }) => {
		const response = await page.goto(RANDOM_GALLERY.path)
		expect(response?.ok()).toBe(true)
		const cells = page.locator(
			`${JUSTIFIED_GALLERY}[data-gallery-dynamic] noscript .gallery__item img`,
		)
		expect(await cells.count()).toBeGreaterThan(0)
	})
})
