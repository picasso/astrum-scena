import { describe, expect, it } from 'vitest'

import { ORIGIN, withDist } from './__fixtures__/dist.ts'
import { foreignImageUrls, imageViolations } from './images.ts'

const MEDIA = 'https://media.site.example'

describe('foreignImageUrls', () => {
	it('finds absolute and protocol-relative image URLs in src, srcset and escaped JSON', () => {
		const page = [
			`<img src="${MEDIA}/a.avif" srcset="https://cdn.test/b.webp 1x, //cdn.test/c.jpg 2x">`,
			'<script type="application/json">{"u":"https:\\/\\/cdn.test\\/d.png"}</script>',
			'<a href="https://cdn.test/page.html">not an image</a>',
		].join('')
		expect(foreignImageUrls(page, [MEDIA])).toEqual([
			'https://cdn.test/b.webp',
			'//cdn.test/c.jpg',
			'https://cdn.test/d.png',
		])
	})
})

describe('imageViolations', () => {
	const pages = (url: string) => ({
		'en/index.html': `<img src="${url}">`,
		'en/og.html': `<meta property="og:image" content="${ORIGIN}/og.jpg">`,
	})

	it('passes images from publicOrigin and the site itself', () => {
		withDist(pages(`${MEDIA}/a.avif`), (dist) =>
			expect(imageViolations(dist, { origin: ORIGIN, imagesOrigin: MEDIA })).toEqual([]),
		)
	})

	it('names each page that loads a derivative from another host', () => {
		withDist(pages('https://old-media.example/a.avif'), (dist) =>
			expect(imageViolations(dist, { origin: ORIGIN, imagesOrigin: MEDIA })).toEqual([
				'en/index.html loads an image from a foreign host: https://old-media.example/a.avif',
			]),
		)
	})

	it('takes only the site itself when it serves its derivatives (publicPath)', () => {
		withDist(pages(`${MEDIA}/a.avif`), (dist) =>
			expect(imageViolations(dist, { origin: ORIGIN })).toEqual([
				`en/index.html loads an image from a foreign host: ${MEDIA}/a.avif`,
			]),
		)
	})
})
