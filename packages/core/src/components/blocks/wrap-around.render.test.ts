import { getContainerRenderer } from '@astrojs/mdx/container-renderer'
import { experimental_AstroContainer as AstroContainer } from 'astro/container'
import { loadRenderers } from 'astro:container'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { siteRoot } from '../../config/site-root.ts'
import { loadImageCatalog } from '../../lib/images/catalog.ts'
import { wrapAroundSizes } from '../../lib/portfolio/sizes.ts'

// renders against the demo's active image release with the demo's config, but with a prose width
// other than the core default, so the `sizes` shows whether the component passes the site's
// `layout.prose` on; `astro:content` is empty in the vitest container, so getCollection is mocked
const PROSE = 960
const [PHOTO_ID] = Object.keys(loadImageCatalog(siteRoot).manifest.photos).sort()

const { photos } = vi.hoisted(() => ({ photos: [] as string[] }))
photos.push(PHOTO_ID!)

vi.mock('astro:content', () => ({
	getCollection: vi.fn(async (name: string) =>
		name === 'photos'
			? photos.map((id) => ({
					id,
					data: {
						title: { en: `Title ${id}`, ru: `Заголовок ${id}` },
						status: 'published',
						favorite: false,
						tags: [],
					},
				}))
			: [],
	),
}))

vi.mock('../../config/site.ts', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../config/site.ts')>()
	return {
		...actual,
		site: { ...actual.site, layout: { ...actual.site.layout, prose: 960 } },
	}
})

let container: AstroContainer

beforeAll(async () => {
	container = await AstroContainer.create({
		renderers: await loadRenderers([getContainerRenderer()]),
	})
})

describe('WrapAround.astro render', () => {
	it("sizes the media from the site's prose width", async () => {
		const { default: WrapAround } = await import('./wrap-around.astro')
		const html = await container.renderToString(WrapAround, {
			props: { imageId: PHOTO_ID, width: 45 },
		})
		expect(html).toContain(`sizes="${wrapAroundSizes(45, 0, PROSE)}"`)
		expect(wrapAroundSizes(45, 0, PROSE)).not.toBe(wrapAroundSizes(45))
	})
})
