import { readdirSync } from 'node:fs'
import path from 'node:path'

import { DEFAULT_ALBUMS_SEGMENT } from './config/addresses.ts'
import { CORE_ROOT } from './core-root.ts'
import type { SiteRoutes } from './lib/content/routes.ts'

// the integration's pieces its tests reach directly; they are not part of the package's `exports`

export const INTEGRATION_NAME = '@picasso-ai/astrum-scena'

// two roots: core resources (routes, components, styles) are addressed from the installed package,
// and the site's config, content, theme and derived files from Astro's `config.root`. Neither comes
// from cwd, since `astro build --root <site>` may run from any ancestor of the site.
export const CORE_SRC = path.join(CORE_ROOT, 'src')
const PAGES_DIR = path.join(CORE_SRC, 'pages')
export const GLOBAL_CSS = path.join(CORE_SRC, 'styles', 'global.css')

export const SITE_ROOT_MODULE = 'virtual:astrum-scena/site-root'
export const SITE_CONFIG_MODULE = 'virtual:astrum-scena/site-config'
export const OVERRIDES_MODULE = 'virtual:astrum-scena/overrides'
export const LUCIDE_ICONS_MODULE = 'virtual:astrum-scena/lucide-icons'
export const BUILD_INFO_MODULE = 'virtual:astrum-scena/build-info'

// the components a site replaces points with, keyed by point; the core's components read it and fall
// back to their own part for a point that is not there
export const overridesModuleSource = (replacements: ReadonlyMap<string, string>): string => {
	const points = [...replacements]
	return [
		...points.map(([, file], index) => `import r${index} from ${JSON.stringify(file)}`),
		`export const overrides = {${points.map(([point], index) => ` ${JSON.stringify(point)}: r${index},`).join('')} }`,
	].join('\n')
}

export type PageRoute = { pattern: string; entrypoint: string }

// file-based routing of the core's `src/pages`, replayed through injectRoute: `index` names its
// directory and `[param]` segments stay as they are
export function coreRoutes(pagesDir = PAGES_DIR): PageRoute[] {
	return readdirSync(pagesDir, { recursive: true, encoding: 'utf8' })
		.filter((file) => file.endsWith('.astro'))
		.sort()
		.map((file) => {
			const segments = file.slice(0, -'.astro'.length).split(path.sep)
			if (segments.at(-1) === 'index') segments.pop()
			return { pattern: `/${segments.join('/')}`, entrypoint: path.join(pagesDir, file) }
		})
}

const ALBUM_PAGES = `/[locale]/${DEFAULT_ALBUMS_SEGMENT}`

// the core's own pages with the album section under the name the site gives it. Only these: a module
// may own the default name once the site has left it
export const corePages = (albumsSegment: string): PageRoute[] =>
	coreRoutes().map(({ pattern, entrypoint }) => ({
		pattern:
			pattern === ALBUM_PAGES || pattern.startsWith(`${ALBUM_PAGES}/`)
				? `/[locale]/${albumsSegment}${pattern.slice(ALBUM_PAGES.length)}`
				: pattern,
		entrypoint,
	}))

// the routes as the site serves them (`addresses` of site.yaml); a page the site has not is left out
export const servedRoutes = (
	routes: readonly PageRoute[],
	{ pattern: served }: Pick<SiteRoutes, 'pattern'>,
): PageRoute[] =>
	routes.flatMap(({ pattern, entrypoint }) => {
		const address = served(pattern)
		return address === undefined ? [] : [{ pattern: address, entrypoint }]
	})

// the absolute pages directory of a module; a draft's is absolute already
export const modulePagesDir = (module: { pagesDir: string }): string =>
	path.resolve(CORE_SRC, module.pagesDir)

// the first segments after the locale that the core's own pages serve (`articles`, …), the album
// section under the name the site gives it; a dynamic segment such as `[slug]` is not one
export const coreSegments = (albumsSegment: string = DEFAULT_ALBUMS_SEGMENT): string[] => [
	...new Set(
		corePages(albumsSegment)
			.map(({ pattern }) => pattern.split('/')[2])
			.filter((segment): segment is string => !!segment && !segment.startsWith('[')),
	),
]

// the Tailwind compiler resolves `@source` against the stylesheet, which lives in the package, so the
// site's own sources are appended to the core stylesheet as absolute paths before it compiles
export const siteSourcesCss = (siteRoot: string): string => {
	const src = path.join(siteRoot, 'src')
	return [
		`@source ${JSON.stringify(src)};`,
		`@source not ${JSON.stringify(path.join(src, 'content'))};`,
	].join('\n')
}
