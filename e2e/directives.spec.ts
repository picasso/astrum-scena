import { expect, test } from '@playwright/test'

import { articleDirectives, documents } from './content.ts'
import { locales } from './helpers.ts'

// the directive plugins reach MDX through the installed integration: in the packed build each
// directive of a demo article renders its block with an SVG icon, never the icon's markup as text
const withDirectives = documents.filter(
	(document) =>
		document.kind === 'article' &&
		locales.some((lang) => articleDirectives(document.slug, lang).length > 0),
)

test('a demo article uses the directives', () => {
	expect(withDirectives.length).toBeGreaterThan(0)
})

for (const article of withDirectives)
	for (const lang of locales)
		test(`renders the directives of ${article.slug} (${lang}) with their icons`, async ({
			page,
		}) => {
			const expected = articleDirectives(article.slug, lang)
			await page.goto(article.href(lang))
			const blocks = page.locator('article').locator('.links, .note, .callout')
			await expect(blocks).toHaveCount(expected.length)
			for (const [index, name] of expected.entries()) {
				const block = blocks.nth(index)
				await expect(block).toHaveClass(new RegExp(`\\b${name}\\b`))
				await expect(block.locator('svg').first()).toBeAttached()
			}
			await expect(page.locator('article')).not.toContainText('<svg')
		})
