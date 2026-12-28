import { expect, test } from '@playwright/test'

import { photoIdOfImage } from './content.ts'
import { ALBUMS_SEGMENT, demoConfig, href, referenceLocale } from './helpers.ts'

// the photos a site assigns to its index pages and its contacts page: the banner of each index that
// has one, and the image beside the contact form. Every id comes from the demo's site.yaml
const lang = referenceLocale
const { surfaces } = demoConfig.banners

const BANNERS = [
	[ALBUMS_SEGMENT, surfaces.portfolioIndex],
	['articles', surfaces.articlesIndex],
	['contacts', surfaces.contacts],
	['courses', demoConfig.modules.courses?.banner],
] as const

const currentPhoto = (src: string | null) => {
	if (!src) throw new Error('the image has no src')
	return photoIdOfImage(new URL(src, 'http://localhost/').href)
}

test('the demo assigns a banner to every index and an image to the contacts page', () => {
	for (const [segment, photoId] of BANNERS) expect(photoId, segment).toMatch(/^[a-z0-9-]+$/)
	expect(BANNERS.every(([, photoId]) => photoId !== 'off')).toBe(true)
	expect(demoConfig.contacts.aside.image).not.toBe('off')
})

for (const [segment, photoId] of BANNERS) {
	test(`the ${segment} index shows its banner`, async ({ page }) => {
		await page.goto(href(lang, segment))
		const image = page.locator('.top-section__img')
		await expect(image).toHaveCount(1)
		expect(currentPhoto(await image.getAttribute('src'))).toBe(photoId)
		await expect(page.locator('.top-section h1')).toBeVisible()
	})
}

test('the contacts page shows its image beside the form', async ({ page }) => {
	const { image: photoId } = demoConfig.contacts.aside
	await page.goto(href(lang, 'contacts'))
	const image = page.locator('.contacts__aside-img')
	await expect(image).toHaveCount(1)
	expect(currentPhoto(await image.getAttribute('src'))).toBe(photoId)
})
