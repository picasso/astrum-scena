import { expect, type Page, test } from '@playwright/test'

import { blocksPage, firstDocument } from './content.ts'
import { demoConfig, href, imageSizesChecks, referenceLocale, viewportWidth } from './helpers.ts'

// the `sizes` of the card images never promises the browser less than the card draws, so a 1x screen
// gets a file at least as wide as the image. Each surface is checked at its own viewports, which this
// spec sets, so one project runs it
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
