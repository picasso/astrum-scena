import { access, readdir, readFile, rename, rmdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { AstroIntegration } from 'astro'

import { NOT_FOUND_SEGMENT, type SiteRoutes } from './content/routes.ts'
import {
	headersFile,
	type HeaderSources,
	inlineModuleScriptCount,
	inlineScriptHashes,
} from './security-headers.ts'

// build-time site files that depend on the site config: robots.txt, the root redirect of the
// Cloudflare Pages `_redirects`, `_headers` and the place of each locale's not-found page.
// `public/_redirects` holds only the config-independent legacy rules; `_headers` has no public/
// source at all.

export function robotsTxt(origin: string): string {
	return `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap-index.xml\n`
}

// the rule for `/`, to the default locale; none without the locale prefix, where `/` is the home page
export function rootRedirectRule({
	localeRoots,
}: Pick<SiteRoutes, 'localeRoots'>): string | undefined {
	return localeRoots[0] === undefined ? undefined : `/ ${localeRoots[0]} 301`
}

const isRootRule = (line: string): boolean => line.trim().split(/\s+/)[0] === '/'

// the rule goes after the file's leading comment lines, which document it
export function withRootRedirect(
	redirects: string,
	routes: Pick<SiteRoutes, 'localeRoots'>,
): string {
	const rule = rootRedirectRule(routes)
	const lines = redirects.split('\n')
	if (lines.some(isRootRule))
		throw new Error(
			rule === undefined
				? '_redirects has a rule for "/", which is a page of the site: its home page'
				: '_redirects already has a rule for "/"',
		)
	if (rule === undefined) return redirects
	const header = lines.findIndex((line) => !line.startsWith('#'))
	const at = header === -1 ? lines.length : header
	return [...lines.slice(0, at), rule, ...lines.slice(at)].join('\n')
}

// a script or a font inlined by Vite becomes inline module code or a `data:` font, which the CSP's
// `script-src` and `font-src 'self'` refuse; as files they are allowed by 'self'
const mustStayFile = (file: string): boolean => /\.(?:m?js|woff2?|ttf|otf|eot)$/.test(file)

// the integration's Vite `build.assetsInlineLimit`: Astro inlines a small processed script into
// the page, which leaves an inline module script there (see inlineModuleScriptCount). Scripts and
// fonts stay files; other assets keep Vite's default limit
export const keepScriptsExternal = (file: string): false | undefined =>
	mustStayFile(file) ? false : undefined

// the type of Vite's `build.assetsInlineLimit`
export type AssetsInlineLimit = number | ((file: string, content: Buffer) => boolean | undefined)

// the site's own limit decides every asset but a script or a font, which stay files for the CSP; a
// number is compared the way Vite compares it
export function withScriptsExternal(site: AssetsInlineLimit | undefined): AssetsInlineLimit {
	if (site === undefined) return keepScriptsExternal
	return (file, content) => {
		if (mustStayFile(file)) return false
		return typeof site === 'number' ? content.length < site : site(file, content)
	}
}

type PageScan = { inlineModulePages: string[]; scriptHashes: string[] }

// pages are read one at a time and only what the checks need is kept. The script hashes come from
// every built page, so a script on a single page is allowed too
async function scanBuiltPages(dir: URL): Promise<PageScan> {
	const root = fileURLToPath(dir)
	const entries = await readdir(root, { recursive: true })
	const inlineModulePages: string[] = []
	const hashes = new Set<string>()
	for (const page of entries.filter((entry) => entry.endsWith('.html'))) {
		const html = await readFile(path.join(root, page), 'utf8')
		if (inlineModuleScriptCount(html) > 0) inlineModulePages.push(page)
		for (const hash of inlineScriptHashes(html)) hashes.add(hash)
	}
	return { inlineModulePages: inlineModulePages.sort(), scriptHashes: [...hashes] }
}

// a site's `<script type="module" is:inline>`, in a replacement point or in MDX, passes the build and
// breaks only after a ClientRouter navigation: Astro then appends a `data:` module script, which the
// CSP refuses
function assertNoInlineModuleScripts(pages: readonly string[]): void {
	if (pages.length > 0)
		throw new Error(
			`inline <script type="module"> on built pages: after a ClientRouter navigation Astro appends a data: module script, which the CSP's script-src refuses; drop is:inline or load the script by src:\n  ${pages.join('\n  ')}`,
		)
}

async function writeHeaders(
	dir: URL,
	sources: HeaderSources,
	scriptHashes: string[],
): Promise<void> {
	const headers = new URL('_headers', dir)
	const exists = await access(headers).then(
		() => true,
		() => false,
	)
	if (exists) throw new Error('_headers is generated at build; remove it from public/')
	await writeFile(headers, headersFile({ ...sources, scriptHashes }))
}

// an unknown path gets the nearest `404.html` up the tree from Cloudflare Pages, so each locale's
// not-found page must be `{locale}/404.html`. Astro writes only the root `/404` that way and puts
// `/{locale}/404` in a directory like any other page; a site built with `build.format: 'file'` already
// has the file in place
export async function placeLocaleNotFoundPages(
	dir: URL,
	{ localeRoots }: Pick<SiteRoutes, 'localeRoots'>,
): Promise<void> {
	for (const root of localeRoots) {
		const page = `${root.slice(1)}${NOT_FOUND_SEGMENT}`
		const folder = new URL(`${page}/`, dir)
		const moved = await rename(
			new URL('index.html', folder),
			new URL(`${page}.html`, dir),
		).then(
			() => true,
			(error: unknown) => {
				if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
				throw error
			},
		)
		if (moved) await rmdir(folder)
	}
}

export type SiteFilesConfig = HeaderSources & {
	origin: string
	routes: SiteRoutes
}

export function siteFiles({ origin, routes, ...headerSources }: SiteFilesConfig): AstroIntegration {
	return {
		name: 'site-files',
		hooks: {
			'astro:build:done': async ({ dir }) => {
				// first, so a failure below names each page by its final path
				await placeLocaleNotFoundPages(dir, routes)
				const { inlineModulePages, scriptHashes } = await scanBuiltPages(dir)
				assertNoInlineModuleScripts(inlineModulePages)
				await writeFile(new URL('robots.txt', dir), robotsTxt(origin))
				const redirects = new URL('_redirects', dir)
				const source = await readFile(redirects, 'utf8').catch((error: unknown) => {
					if ((error as NodeJS.ErrnoException).code === 'ENOENT') return ''
					throw error
				})
				const rules = withRootRedirect(source, routes)
				if (rules !== source) await writeFile(redirects, rules)
				await writeHeaders(dir, headerSources, scriptHashes)
			},
		},
	}
}
