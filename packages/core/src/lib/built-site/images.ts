import { distFiles, readDist } from './files.ts'

// every absolute image URL of every page, in `src`, each `srcset` candidate or inline JSON, comes from
// the image host of the public images config (`publicOrigin`) or the site itself: a derivative from
// any other host means the pages were built against a foreign catalog

// an absolute or protocol-relative URL of an image
const IMAGE_URL =
	/(?:https?:|(?<![\w:/]))\/\/[^\s"'<>()\\]+?\.(?:avif|webp|jpe?g|png|gif)(?![\w.-])/gi

export function foreignImageUrls(page: string, allowed: readonly string[]): string[] {
	const urls = [...page.replaceAll('\\/', '/').matchAll(IMAGE_URL)].map(([url]) => url)
	return [...new Set(urls)].filter((url) => !allowed.includes(new URL(url, allowed[0]).origin))
}

// `imagesOrigin` is absent when the site serves its derivatives itself (`publicPath`)
export function imageViolations(
	dist: string,
	{ origin, imagesOrigin }: { origin: string; imagesOrigin?: string },
): string[] {
	const allowed = [...new Set([imagesOrigin ?? new URL(origin).origin, new URL(origin).origin])]
	return distFiles(dist)
		.filter((file) => file.endsWith('.html'))
		.flatMap((page) =>
			foreignImageUrls(readDist(dist, page), allowed).map(
				(url) => `${page} loads an image from a foreign host: ${url}`,
			),
		)
}
