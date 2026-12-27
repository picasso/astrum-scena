import { expect, test } from '@playwright/test'

import { demoConfig, href, referenceLocale, viewportWidth } from './helpers.ts'

// the marks of the footer have a fixed size, so the narrowest phone is where they could outgrow the
// column; every project runs this at its own width
for (const [name, selector, off] of [
	['badge', '.footer-badge', demoConfig.footer.badge === 'off'],
	['version chip', '.footer-version', demoConfig.footer.version === 'off'],
] as const)
	test(`the ${name} stays inside its footer column`, async ({ page }) => {
		test.skip(off, `footer: the ${name} is off in site.yaml`)
		await page.goto(href(referenceLocale, 'contacts'))
		const mark = page.locator(`.site-footer ${selector}`)
		await expect(mark).toBeVisible()
		const [box, column] = await mark.evaluate((element) =>
			[element, element.closest('.footer-columns__item, .site-footer')!].map((node) => {
				const { left, right } = node.getBoundingClientRect()
				return { left, right }
			}),
		)
		expect(box!.left).toBeGreaterThanOrEqual(column!.left)
		expect(box!.right).toBeLessThanOrEqual(column!.right)
	})

test('the inline version chip is beside the copyright line, and under it on a phone', async ({
	page,
}) => {
	const { version } = demoConfig.footer
	test.skip(
		version === 'off' || version.place !== 'copyrightInline',
		'footer: no inline version chip in site.yaml',
	)
	await page.goto(href(referenceLocale, 'contacts'))
	await page.evaluate(() => document.fonts.ready)
	const copyright = page.locator('.site-footer__copyright')
	const mark = page.locator('.site-footer .footer-mark--inline')
	const line = (await copyright.boundingBox())!
	const chip = (await mark.locator('.footer-version').boundingBox())!
	if (viewportWidth() < 640) {
		expect(chip.y).toBeGreaterThanOrEqual(line.y + line.height)
		expect(Math.abs(chip.x - line.x)).toBeLessThanOrEqual(1)
		// the chip under the line does not make it wrap earlier
		await mark.evaluate((element) => element.remove())
		expect(line.height).toBe((await copyright.boundingBox())!.height)
	} else {
		expect(chip.x).toBeGreaterThanOrEqual(line.x + line.width + 12)
		const middle = (box: typeof line) => box.y + box.height / 2
		expect(Math.abs(middle(chip) - middle(line))).toBeLessThanOrEqual(3)
	}
})
