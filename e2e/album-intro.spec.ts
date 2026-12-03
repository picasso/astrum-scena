import { expect, type Page, test } from '@playwright/test'

import {
	descriptionParagraphs,
	TEXT_MIN_WIDTH_PX,
} from '../packages/core/src/lib/portfolio/album-intro.ts'
import { albums } from './content.ts'
import { referenceLocale, viewportWidth } from './helpers.ts'

// the album description header beside its mosaic: at viewports whose header container falls between
// 640 and 830px the text must keep TEXT_MIN_WIDTH_PX, or the mosaic hides. The viewports are set
// here, so one project runs it
const NARROW_VIEWPORTS = [768, 1024, 1180]
const WIDE_VIEWPORT = 1440

type IntroState = { mosaic: 'none' | 'hidden' | 'shown'; textWidth: number }

async function introState(page: Page): Promise<IntroState | undefined> {
	return page.evaluate(() => {
		const intro = document.querySelector('.album-intro')
		if (!intro) return undefined
		const mosaic = intro.querySelector('.album-intro__mosaic')
		const text = intro.querySelector('.album-intro__text')
		return {
			mosaic: !mosaic
				? 'none'
				: getComputedStyle(mosaic).display === 'none'
					? 'hidden'
					: 'shown',
			textWidth: text ? text.getBoundingClientRect().width : 0,
		} as const
	})
}

test.beforeEach(() => {
	test.skip(viewportWidth() !== WIDE_VIEWPORT, 'sets its own viewports, so one project runs it')
})

test('the album description keeps 320px of text beside the mosaic, or hides the mosaic', async ({
	page,
}) => {
	let checks = 0
	let shownWide = 0
	for (const album of albums) {
		const hasIntro = descriptionParagraphs(album.description(referenceLocale)).length > 0
		for (const width of [...NARROW_VIEWPORTS, WIDE_VIEWPORT]) {
			await page.setViewportSize({ width, height: 1024 })
			const response = await page.goto(album.href(referenceLocale))
			expect(response?.ok(), `${album.id} at ${width}px: page response`).toBe(true)
			const state = await introState(page)
			expect(
				state !== undefined,
				`${album.id}: an intro exactly when it has a description`,
			).toBe(hasIntro)
			if (!state || state.mosaic === 'none') continue
			if (width === WIDE_VIEWPORT) {
				if (state.mosaic === 'shown') shownWide += 1
				continue
			}
			checks += 1
			if (state.mosaic === 'shown')
				expect(
					state.textWidth,
					`${album.id} at ${width}px: text beside the mosaic`,
				).toBeGreaterThanOrEqual(TEXT_MIN_WIDTH_PX)
		}
	}
	expect(checks, 'albums with a mosaic at the narrow viewports').toBeGreaterThan(0)
	expect(shownWide, 'albums showing their mosaic at 1440px').toBeGreaterThan(0)
})
