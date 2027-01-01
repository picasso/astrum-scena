import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { satteri } from '@astrojs/markdown-satteri'
import type { AstroIntegration, AstroUserConfig, InjectedRoute } from 'astro'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { parse, stringify } from 'yaml'

import { buildSiteConfig, contentConfig } from './config/__fixtures__/site-config.ts'
import { writeSiteFiles } from './config/__fixtures__/site-files.ts'
import type { Addresses } from './config/addresses.ts'
import { loadSiteConfig, loadSiteSection, SITE_LOCK_ENV } from './config/loader.ts'
import { SITE_CONFIG_PATH, SITE_LOCK_PATH } from './config/lock.ts'
import { site } from './config/site.ts'
import { siteRoot } from './config/site-root.ts'
import type { SiteConfig } from './config/site-schema.ts'
import { CORE_ROOT } from './core-root.ts'
import { LOCK_REPLAY_LOG } from './dev-lock.ts'
import { CORE_DICTIONARIES } from './i18n/dictionaries.ts'
import { siteDictionaryPath } from './i18n/site-dictionary-path.ts'
import astrumScena from './index.ts'
import {
	BUILD_INFO_MODULE,
	corePages,
	coreRoutes,
	INTEGRATION_NAME,
	modulePagesDir,
	OVERRIDES_MODULE,
	servedRoutes,
	SITE_CONFIG_MODULE,
	SITE_ROOT_MODULE,
	siteSourcesCss,
} from './integration-parts.ts'
import { calloutMdastPlugin } from './lib/blocks/callout/plugin.ts'
import { linksMdastPlugin } from './lib/blocks/links/plugin.ts'
import { noteMdastPlugin } from './lib/blocks/note/plugin.ts'
import { routesOf } from './lib/content/__fixtures__/routes.ts'
import { coreImportsMdastPlugin } from './lib/content/core-imports-mdx.ts'
import { loadContentSnapshot } from './lib/content/files.ts'
import { siteRoutes } from './lib/content/routes.ts'
import {
	IMAGES_PUBLIC_RELATIVE_PATH,
	loadImagePublicConfig,
	serializeImagePublicConfig,
} from './lib/images/public-config.ts'
import { buildRedirectRouteSets } from './lib/redirects/contract.ts'
import {
	CSP_HEADER,
	parseCsp,
	parseHeadersFile,
	SECURITY_HEADERS_PATH,
} from './lib/security-headers.ts'
import { type AssetsInlineLimit, keepScriptsExternal } from './lib/site-files.ts'
import { createSitemapFilter } from './lib/sitemap.ts'
import { writeDraft } from './modules/__fixtures__/index.ts'
import { coursesModule } from './modules/courses/manifest.ts'
import { draftFiles, draftPagesDir, loadDrafts } from './modules/drafts.ts'

type SetupHook = NonNullable<AstroIntegration['hooks']['astro:config:setup']>
type Plugin = {
	name: string
	resolveId?: (id: string) => unknown
	load?: (id: string) => unknown
	transform?: (code: string, id: string) => string | undefined
}

// runs the setup hook against a site root and the fields of the site's astro.config, `publicDir`
// resolved to a URL as Astro passes it; only the helpers the integration uses are provided
async function setUp(
	root: string,
	siteConfig: Omit<AstroUserConfig, 'publicDir'> & { publicDir?: URL } = {},
	command: 'build' | 'dev' = 'dev',
) {
	const routes: InjectedRoute[] = []
	const updates: AstroUserConfig[] = []
	const watched: string[] = []
	const warnings: string[] = []
	const integration = astrumScena()
	const hook = integration.hooks['astro:config:setup'] as SetupHook
	await hook({
		addWatchFile: (file: string) => watched.push(file),
		command,
		logger: { warn: (message: string) => warnings.push(message) },
		config: {
			publicDir: pathToFileURL(`${root}/public/`),
			...siteConfig,
			root: pathToFileURL(`${root}/`),
		},
		injectRoute: (route: InjectedRoute) => routes.push(route),
		updateConfig: (config: AstroUserConfig) => updates.push(config),
	} as unknown as Parameters<SetupHook>[0])
	const config = updates[0]!
	const plugins = (config.vite?.plugins ?? []).flat() as Plugin[]
	return { routes, config, plugins, watched, warnings, integration }
}

const scratch: string[] = []
afterAll(() => {
	vi.unstubAllEnvs()
	for (const dir of scratch) rmSync(dir, { force: true, recursive: true })
})

describe('astrumScena integration', () => {
	it('is named after the package', () => {
		expect(astrumScena().name).toBe(INTEGRATION_NAME)
	})

	it('exports the integration and defineDraft from the package root', async () => {
		expect(Object.keys(await import('./index.ts')).sort()).toEqual(['default', 'defineDraft'])
	})

	it("injects every core route from the package, and only a draft's from the site", async () => {
		const { routes } = await setUp(siteRoot)
		expect(routes.map((route) => route.pattern)).toEqual(
			expect.arrayContaining([
				'/[locale]',
				'/[locale]/portfolio',
				'/[locale]/portfolio/[album]/[photo]',
				'/[locale]/articles/[slug]',
				'/[locale]/contacts',
				'/rights',
				'/status',
			]),
		)
		const pageDirs = [
			path.join(CORE_ROOT, 'src', 'pages'),
			modulePagesDir(coursesModule),
			...(await loadDrafts(siteRoot)).map((draft) => draft.pagesDir),
		]
		for (const route of routes) {
			const entrypoint = String(route.entrypoint)
			expect(pageDirs.some((dir) => entrypoint.startsWith(dir + path.sep))).toBe(true)
			expect(existsSync(entrypoint)).toBe(true)
		}
	})

	it("injects an enabled module's routes from its own pages", async () => {
		const { routes } = await setUp(siteRoot)
		const courses = routes.filter((route) => route.pattern.startsWith('/[locale]/courses'))
		expect(courses.map((route) => route.pattern).sort()).toEqual([
			'/[locale]/courses',
			'/[locale]/courses/[slug]',
		])
		for (const route of courses)
			expect(String(route.entrypoint).startsWith(modulePagesDir(coursesModule))).toBe(true)
	})

	it('maps file-based routing: index names its directory', () => {
		const patterns = coreRoutes().map((route) => route.pattern)
		expect(patterns).toContain('/[locale]')
		expect(patterns).not.toContain('/[locale]/index')
		expect(patterns).toContain('/404')
		expect(patterns).toContain('/[locale]/404')
		expect(patterns).toHaveLength(new Set(patterns).size)
	})

	it('registers MDX, sitemap and site files, and no UI framework', async () => {
		const { config } = await setUp(siteRoot)
		const names = (config.integrations ?? [])
			.flat()
			.map((integration) => (integration ? integration.name : undefined))
		expect(names).toEqual(['@astrojs/mdx', '@astrojs/sitemap', 'site-files'])
	})

	it('needs no UI framework: no manifest declares React and no source imports it', () => {
		const REACT = /^(?:react|react-dom|@astrojs\/react)(?:\/|$)/
		for (const root of [CORE_ROOT, siteRoot]) {
			const manifest = JSON.parse(
				readFileSync(path.join(root, 'package.json'), 'utf8'),
			) as Record<string, Record<string, string> | undefined>
			const declared = [
				'dependencies',
				'devDependencies',
				'peerDependencies',
				'optionalDependencies',
			].flatMap((section) => Object.keys(manifest[section] ?? {}))
			expect(declared).toContain('astro')
			expect(declared.filter((name) => REACT.test(name))).toEqual([])
		}

		const src = path.join(CORE_ROOT, 'src')
		const imports = readdirSync(src, { recursive: true, encoding: 'utf8' })
			.filter((file) => /\.(?:astro|[jt]sx?|mjs)$/.test(file))
			.flatMap((file) =>
				[
					...readFileSync(path.join(src, file), 'utf8').matchAll(
						/\b(?:from|import|import\()\s*['"]([^'"]+)['"]/g,
					),
				].map(([, specifier]) => ({ file, specifier: specifier! })),
			)
		expect(imports).toContainEqual({ file: 'lib/hero/slider-client.ts', specifier: 'swiper' })
		expect(
			imports.filter(
				({ specifier }) => REACT.test(specifier) || specifier === 'swiper/react',
			),
		).toEqual([])
	})

	it('serves the site root from config.root, never from cwd', async () => {
		const elsewhere = mkdtempSync(path.join(tmpdir(), 'astrum-scena-cwd-'))
		scratch.push(elsewhere)
		const cwd = vi.spyOn(process, 'cwd').mockReturnValue(elsewhere)
		const { plugins } = await setUp(siteRoot)
		cwd.mockRestore()
		const module = plugins.find((plugin) => plugin.name === 'astrum-scena:site-root')!
		const resolved = module.resolveId!(SITE_ROOT_MODULE) as string
		expect(module.load!(resolved)).toBe(`export const siteRoot = ${JSON.stringify(siteRoot)}`)
	})

	it("serves the config its setup parsed, equal to the demo's lock after the JSON round", async () => {
		const { plugins } = await setUp(siteRoot)
		const module = plugins.find((plugin) => plugin.name === 'astrum-scena:site-config')!
		const source = module.load!(module.resolveId!(SITE_CONFIG_MODULE) as string) as string
		const prefix = 'export const site = JSON.parse('
		expect(source.startsWith(prefix) && source.endsWith(')')).toBe(true)
		const lock = loadSiteConfig(siteRoot)
		expect(JSON.parse(JSON.parse(source.slice(prefix.length, -1)) as string)).toEqual(lock)
		// what the core's pages import goes through the module, never the lock on disk
		expect(site).toEqual(lock)
	})

	it("gives the site's Vite graph defineDraft alone as the package root, not the integration", async () => {
		const { plugins } = await setUp(siteRoot)
		const module = plugins.find((plugin) => plugin.name === 'astrum-scena:draft-root')!
		const resolved = module.resolveId!(INTEGRATION_NAME) as string
		expect(resolved).toBe(path.join(CORE_ROOT, 'src', 'draft', 'root.ts'))
		expect(Object.keys(await import(resolved))).toEqual(['defineDraft'])
		expect(module.resolveId!(`${INTEGRATION_NAME}/draft`)).toBeUndefined()
	})

	it("restarts the setup on the lock, the image config and every locale's dictionary, not site.yaml", async () => {
		const { watched } = await setUp(siteRoot)
		expect(watched).toEqual([
			path.resolve(siteRoot, SITE_LOCK_PATH),
			path.resolve(siteRoot, IMAGES_PUBLIC_RELATIVE_PATH),
			...loadSiteSection(siteRoot, 'content').locales.map((locale) =>
				path.resolve(siteRoot, siteDictionaryPath(locale)),
			),
			...draftFiles(siteRoot),
		])
	})

	it('watches the lock that SITE_LOCK_PATH names', async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'astrum-scena-lock-'))
		scratch.push(dir)
		const lock = path.join(dir, 'other.lock.yaml')
		cpSync(path.join(siteRoot, SITE_LOCK_PATH), lock)
		vi.stubEnv(SITE_LOCK_ENV, lock)
		try {
			const { watched } = await setUp(siteRoot)
			expect(watched[0]).toBe(lock)
			expect(watched).not.toContain(path.resolve(siteRoot, SITE_LOCK_PATH))
		} finally {
			vi.unstubAllEnvs()
		}
	})

	it("injects the reference to the package's MDX component types", () => {
		const injected: { filename: string; content: string }[] = []
		const done = astrumScena().hooks['astro:config:done'] as unknown as (
			options: object,
		) => void
		done({ injectTypes: (type: { filename: string; content: string }) => injected.push(type) })
		expect(injected).toEqual([
			{
				filename: 'mdx.d.ts',
				content: '/// <reference types="@picasso-ai/astrum-scena/mdx" />',
			},
		])
	})

	// the dev server's setup hook against a stand-in of Vite's watcher
	function serverSetUp(integration: AstroIntegration) {
		const added: string[] = []
		const listeners = new Map<string, ((file: string) => void)[]>()
		const warn = vi.fn()
		const info = vi.fn()
		const emitted = vi.fn()
		const serverSetup = integration.hooks['astro:server:setup'] as unknown as (
			options: object,
		) => void
		serverSetup({
			server: {
				watcher: {
					add: (files: string | string[]) => added.push(...[files].flat()),
					on: (event: string, listener: (file: string) => void) =>
						listeners.set(event, [...(listeners.get(event) ?? []), listener]),
					emit: emitted,
				},
			},
			logger: { warn, info },
		})
		const emit = (event: string, file: string) => {
			for (const listener of listeners.get(event) ?? []) listener(file)
		}
		return { added, emit, warn, info, emitted }
	}

	it("adds every setup watch file and site.yaml to Vite's watcher, a lock outside the site too", async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'astrum-scena-outside-lock-'))
		scratch.push(dir)
		const lock = path.join(dir, 'other.lock.yaml')
		cpSync(path.join(siteRoot, SITE_LOCK_PATH), lock)
		vi.stubEnv(SITE_LOCK_ENV, lock)
		try {
			const { integration, watched } = await setUp(siteRoot)
			const { added } = serverSetUp(integration)
			expect(added.slice(0, watched.length + 1)).toEqual([
				...watched,
				path.resolve(siteRoot, SITE_CONFIG_PATH),
			])
			expect(added).toContain(lock)
		} finally {
			vi.unstubAllEnvs()
		}
	})

	it('tells the author to resolve the config when site.yaml changes or is replaced in dev', async () => {
		const { integration } = await setUp(siteRoot)
		const { emit, warn } = serverSetUp(integration)
		const siteConfig = path.resolve(siteRoot, SITE_CONFIG_PATH)
		emit('change', path.resolve(siteRoot, SITE_LOCK_PATH))
		emit('add', path.resolve(siteRoot, SITE_LOCK_PATH))
		expect(warn).not.toHaveBeenCalled()
		emit('change', siteConfig)
		emit('add', siteConfig)
		expect(warn.mock.calls).toEqual([
			['site.yaml changed; run astrum-scena config resolve'],
			['site.yaml changed; run astrum-scena config resolve'],
		])
	})

	it('restarts the setup when a replacement point, a draft, a content file or the favicon file comes or goes', async () => {
		const { integration } = await setUp(siteRoot)
		const { added, emit, emitted } = serverSetUp(integration)
		const lock = path.resolve(siteRoot, SITE_LOCK_PATH)
		const at = (file: string) => path.resolve(siteRoot, file)
		const restarts = [
			'src/overrides/logo.astro',
			'src/overrides/unknown-point.astro',
			'src/drafts/site-gear/draft.ts',
			'src/drafts/site-gear/pages/[locale]/site-gear/index.astro',
			'src/content/articles/new-story.en.md',
			'src/content/photos/new-photo.yaml',
			'src/content/legal/new-terms.en.md',
			`${coursesModule.collections.courses!.source.base}/new-course.en.md`,
			'src/content/config/new-dimension.yaml',
			'public/favicon.svg',
		]
		for (const file of restarts) {
			expect(
				added.some((watched) => at(file).startsWith(watched)),
				file,
			).toBe(true)
			for (const event of ['add', 'unlink']) {
				emitted.mockClear()
				emit(event, at(file))
				expect(emitted.mock.calls, `${event} ${file}`).toEqual([['change', lock]])
			}
		}
		emitted.mockClear()
		// an edit of an existing file, a file outside the restart paths and the theme stay with Vite
		emit('change', at('src/content/articles/new-story.en.md'))
		emit('change', at('src/overrides/logo.astro'))
		emit('change', at('public/favicon.svg'))
		emit('add', at('public/robots-extra.txt'))
		emit('add', at('src/content-notes/draft.md'))
		emit('unlink', at('src/theme/theme.css'))
		emit('change', at('src/drafts/site-gear/pages/[locale]/site-gear/index.astro'))
		emit('change', at('src/drafts/draft.ts'))
		expect(emitted).not.toHaveBeenCalled()
		// a fix of a draft whose first setup failed, so its draft.ts never became a watch file
		emit('change', at('src/drafts/site-gear/draft.ts'))
		expect(emitted.mock.calls).toEqual([['change', lock]])
	})

	it('emits again a change of the lock that no setup read, until one reads it', async () => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-dropped-lock-'))
		scratch.push(root)
		cpSync(siteRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		const lock = path.resolve(root, SITE_LOCK_PATH)
		const { integration } = await setUp(root)
		vi.useFakeTimers()
		try {
			const { emit, emitted, info } = serverSetUp(integration)
			vi.advanceTimersByTime(5_000)
			expect(emitted).not.toHaveBeenCalled()
			// saved while Astro restarted, so its own listener dropped the event
			writeFileSync(lock, `${readFileSync(lock, 'utf8')}# saved during a restart\n`)
			emit('change', lock)
			vi.advanceTimersByTime(1_000)
			expect(emitted.mock.calls[0]).toEqual(['change', lock])
			expect(info.mock.calls[0]).toEqual([`${LOCK_REPLAY_LOG} (${SITE_LOCK_PATH})`])
			// the restart that emission starts runs the setup, which reads the lock
			await setUp(root)
			emitted.mockClear()
			vi.advanceTimersByTime(5_000)
			expect(emitted).not.toHaveBeenCalled()
		} finally {
			vi.clearAllTimers()
			vi.useRealTimers()
		}
	})

	it('emits the change of a lock that changed before the server started, with no event', async () => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-unread-lock-'))
		scratch.push(root)
		cpSync(siteRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		const lock = path.resolve(root, SITE_LOCK_PATH)
		const { integration } = await setUp(root)
		writeFileSync(lock, `${readFileSync(lock, 'utf8')}# saved before the server started\n`)
		vi.useFakeTimers()
		try {
			const { emitted } = serverSetUp(integration)
			vi.advanceTimersByTime(1_000)
			expect(emitted.mock.calls[0]).toEqual(['change', lock])
		} finally {
			vi.clearAllTimers()
			vi.useRealTimers()
		}
	})

	it('counts the lock a setup that fails on astro.config saw as read, so no replay follows', async () => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-failed-setup-lock-'))
		scratch.push(root)
		cpSync(siteRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		const lock = path.resolve(root, SITE_LOCK_PATH)
		const { integration } = await setUp(root)
		writeFileSync(lock, `${readFileSync(lock, 'utf8')}# saved with a broken astro.config\n`)
		await expect(setUp(root, { site: 'https://example.com' })).rejects.toThrow(
			/astro\.config sets what the core takes from site\.yaml: `site` from `origin`/,
		)
		vi.useFakeTimers()
		try {
			const { emitted } = serverSetUp(integration)
			vi.advanceTimersByTime(5_000)
			expect(emitted).not.toHaveBeenCalled()
		} finally {
			vi.clearAllTimers()
			vi.useRealTimers()
		}
	})

	it('emits the change of a lock removed during a restart', async () => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-removed-lock-'))
		scratch.push(root)
		cpSync(siteRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		const lock = path.resolve(root, SITE_LOCK_PATH)
		const { integration } = await setUp(root)
		vi.useFakeTimers()
		try {
			const { emit, emitted } = serverSetUp(integration)
			rmSync(lock)
			emit('unlink', lock)
			vi.advanceTimersByTime(1_000)
			expect(emitted.mock.calls).toContainEqual(['change', lock])
		} finally {
			vi.clearAllTimers()
			vi.useRealTimers()
		}
	})

	it("restarts on the favicon file in the site's own publicDir", async () => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-static-'))
		scratch.push(root)
		cpSync(siteRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		cpSync(path.join(root, 'public'), path.join(root, 'static'), { recursive: true })
		const { integration } = await setUp(root, { publicDir: pathToFileURL(`${root}/static/`) })
		const { added, emit, emitted } = serverSetUp(integration)
		const favicon = path.join(root, 'static', 'favicon.svg')
		expect(added).toContain(favicon)
		for (const event of ['add', 'unlink']) {
			emitted.mockClear()
			emit(event, favicon)
			expect(emitted.mock.calls, event).toEqual([
				['change', path.resolve(root, SITE_LOCK_PATH)],
			])
		}
		emitted.mockClear()
		emit('add', path.join(root, 'public', 'favicon.svg'))
		expect(emitted).not.toHaveBeenCalled()
	})

	it("appends the site's Tailwind sources to the core stylesheet only", async () => {
		const { plugins } = await setUp(siteRoot)
		const transform = plugins.find(
			(plugin) => plugin.name === 'astrum-scena:site-sources',
		)!.transform!
		const globalCss = path.join(CORE_ROOT, 'src', 'styles', 'global.css')
		const expected = `@source '../';\n${siteSourcesCss(siteRoot)}\n`
		expect(transform("@source '../';", globalCss)).toBe(expected)
		expect(transform("@source '../';", `${globalCss}?direct`)).toBe(expected)
		const other = path.join(CORE_ROOT, 'src', 'styles', 'prose.css')
		expect(transform("@source '../';", other)).toBeUndefined()
	})

	it('fails the build of a site whose theme declares a token the core does not export', async () => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-theme-'))
		scratch.push(root)
		cpSync(siteRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		const theme = path.join(root, 'src', 'theme', 'theme.css')
		const { plugins } = await setUp(root)
		const plugin = plugins.find((candidate) => candidate.name === 'astrum-scena:theme-tokens')!
		const transform = plugin.transform as unknown as (
			this: { addWatchFile: (id: string) => void },
			code: string,
			id: string,
		) => void
		const compile = () =>
			transform.call(
				{ addWatchFile: () => {} },
				'',
				path.join(CORE_ROOT, 'src', 'styles', 'global.css'),
			)
		expect(compile).not.toThrow()
		writeFileSync(theme, `${readFileSync(theme, 'utf8')}\n:root {\n\t--color-acent: red;\n}\n`)
		expect(compile).toThrow('src/theme/theme.css: unknown tokens: --color-acent')
	})

	it("requires the color token of each of the site's dimensions and no other", async () => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-theme-'))
		scratch.push(root)
		cpSync(siteRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		const theme = path.join(root, 'src', 'theme', 'theme.css')
		const declared = readFileSync(theme, 'utf8')
		expect(declared).toContain('--color-dimension-events:')
		const compile = async (css: string) => {
			writeFileSync(theme, css)
			const { plugins } = await setUp(root)
			const plugin = plugins.find(
				(candidate) => candidate.name === 'astrum-scena:theme-tokens',
			)!
			const transform = plugin.transform as unknown as (
				this: { addWatchFile: (id: string) => void },
				code: string,
				id: string,
			) => void
			return () =>
				transform.call(
					{ addWatchFile: () => {} },
					'',
					path.join(CORE_ROOT, 'src', 'styles', 'global.css'),
				)
		}
		expect(await compile(declared)).not.toThrow()
		expect(await compile(declared.replaceAll(/--color-dimension-events:[^;]*;/g, ''))).toThrow(
			'src/theme/theme.css: missing required tokens: --color-dimension-events',
		)
		expect(
			await compile(`${declared}\n:root {\n\t--color-dimension-people: red;\n}\n`),
		).toThrow('src/theme/theme.css: unknown tokens: --color-dimension-people')
	})

	it('fails on a dimension icon the core has no Lucide icon for', async () => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-icon-'))
		scratch.push(root)
		cpSync(siteRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		const lock = path.join(root, SITE_LOCK_PATH)
		writeFileSync(
			lock,
			readFileSync(lock, 'utf8').replace('icon: calendar-days', 'icon: calendr'),
		)
		await expect(setUp(root)).rejects.toThrow(
			'site.yaml: content.taxonomy.dimensions.events.icon: "calendr" is not a Lucide icon',
		)
	})

	it("checks the site's favicon file in its public directory", async () => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-favicon-'))
		scratch.push(root)
		cpSync(siteRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		const lock = path.join(root, SITE_LOCK_PATH)
		const text = readFileSync(lock, 'utf8')
		// the demo's own icon, pointed at a file it does not have
		expect(text).toMatch(/\n {8}favicon:\n {12}file: favicon\.svg\n/)
		writeFileSync(
			lock,
			text.replace(/(\n {12})file: favicon\.svg\n/, '$1file: icons/site.svg\n'),
		)
		await expect(setUp(root)).rejects.toThrow(
			`site.yaml: theme.favicon.file: "icons/site.svg" is not in the site's public directory (${path.join('public', 'icons', 'site.svg')})`,
		)
		// a directory under the name is not the file
		mkdirSync(path.join(root, 'public', 'icons', 'site.svg'), { recursive: true })
		await expect(setUp(root)).rejects.toThrow('site.yaml: theme.favicon.file: "icons/site.svg"')
		rmSync(path.join(root, 'public', 'icons', 'site.svg'), { recursive: true })
		writeFileSync(
			path.join(root, 'public', 'icons', 'site.svg'),
			'<svg xmlns="http://www.w3.org/2000/svg"/>\n',
		)
		await expect(setUp(root)).resolves.toBeDefined()
		// the site's own publicDir, not public/ at its root
		await expect(setUp(root, { publicDir: pathToFileURL(`${root}/static/`) })).rejects.toThrow(
			`(${path.join('static', 'icons', 'site.svg')})`,
		)
	})

	it("renders the note and links default titles from the site's dictionary override", async () => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-block-titles-'))
		scratch.push(root)
		cpSync(siteRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		const dictionary = path.join(root, siteDictionaryPath('en'))
		writeFileSync(
			dictionary,
			`${readFileSync(dictionary, 'utf8')}note.title: Since then\nlinks.title: Further reading\n`,
		)
		const processor = (await setUp(root)).config.markdown?.processor as unknown as {
			createRenderer: (options: object) => Promise<{
				render: (source: string, options: object) => Promise<{ code: string }>
			}>
		}
		const renderer = await processor.createRenderer({})
		const render = async (source: string) =>
			(await renderer.render(source, { fileURL: new URL('file:///docs/x.en.md') })).code
		const note = await render(':::note{claim="prod-d602206b:64cf2f9d"}\nBody.\n:::')
		expect(note).toContain('>Since then<')
		expect(note).not.toContain(CORE_DICTIONARIES.en!['note.title'])
		const links = await render(':::links\n- [a](https://a.example)\n:::')
		expect(links).toContain('>Further reading<')
		expect(links).not.toContain(`>${CORE_DICTIONARIES.en!['links.title']}<`)
	})

	it("serves the site's replacement components from src/overrides", async () => {
		const { plugins } = await setUp(siteRoot)
		const module = plugins.find((plugin) => plugin.name === 'astrum-scena:overrides')!
		const resolved = module.resolveId!(OVERRIDES_MODULE) as string
		expect(module.load!(resolved)).toBe(
			[
				`import r0 from ${JSON.stringify(path.join(siteRoot, 'src', 'overrides', 'logo.astro'))}`,
				'export const overrides = { "logo": r0, }',
			].join('\n'),
		)
	})

	it('serves every replaced point, footer-copyright included, with its absolute file', async () => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-overrides-'))
		scratch.push(root)
		cpSync(siteRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		const copyright = path.join(root, 'src', 'overrides', 'footer-copyright.astro')
		writeFileSync(copyright, '<span>©</span>\n')
		const { plugins } = await setUp(root)
		const module = plugins.find((plugin) => plugin.name === 'astrum-scena:overrides')!
		expect(module.load!(module.resolveId!(OVERRIDES_MODULE) as string)).toBe(
			[
				`import r0 from ${JSON.stringify(copyright)}`,
				`import r1 from ${JSON.stringify(path.join(root, 'src', 'overrides', 'logo.astro'))}`,
				'export const overrides = { "footer-copyright": r0, "logo": r1, }',
			].join('\n'),
		)
	})

	it('fails the setup of a site that replaces an unknown point', async () => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-overrides-'))
		scratch.push(root)
		cpSync(siteRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		writeFileSync(path.join(root, 'src', 'overrides', 'footer.astro'), '<footer />\n')
		await expect(setUp(root)).rejects.toThrow(
			'src/overrides/footer.astro: unknown replacement point "footer"; known: footer-copyright, logo',
		)
	})

	it('serves the commit of the build and the versions of the site and of the core', async () => {
		const commit = 'c'.repeat(40)
		vi.stubEnv('GITHUB_SHA', commit)
		const { plugins } = await setUp(siteRoot)
		vi.unstubAllEnvs()
		const versionOf = (root: string) =>
			(
				JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {
					version: string
				}
			).version
		const module = plugins.find((plugin) => plugin.name === 'astrum-scena:build-info')!
		const source = module.load!(module.resolveId!(BUILD_INFO_MODULE) as string) as string
		const prefix = 'export const buildInfo = '
		expect(source.startsWith(prefix)).toBe(true)
		expect(JSON.parse(source.slice(prefix.length))).toEqual({
			commit,
			siteVersion: versionOf(siteRoot),
			coreVersion: versionOf(CORE_ROOT),
		})
	})

	it('fails the setup of a site that shows its version in the footer and has none', async () => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-version-'))
		scratch.push(root)
		cpSync(siteRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro|\.cache)$/.test(source),
		})
		writeFileSync(path.join(root, 'package.json'), '{}')
		const withVersion = (version: SiteConfig['footer']['version']) =>
			writeSiteFiles(root, { ...site, footer: { ...site.footer, version } })
		withVersion('off')
		const { plugins } = await setUp(root)
		expect(plugins.some((plugin) => plugin.resolveId?.(BUILD_INFO_MODULE))).toBe(true)
		withVersion({ place: 'copyrightInline', color: 'muted', size: 'small', radius: 'full' })
		await expect(setUp(root)).rejects.toThrow(/footer\.version of site\.yaml.*package\.json/)
	})

	it('gives the CSP no image host for a site that serves its images itself', async () => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-public-path-'))
		scratch.push(root)
		cpSync(siteRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		const publicConfig = path.join(root, IMAGES_PUBLIC_RELATIVE_PATH)
		const { schemaVersion, copyright, credit, ladder } = loadImagePublicConfig(root).config
		writeFileSync(
			publicConfig,
			serializeImagePublicConfig({
				schemaVersion,
				copyright,
				credit,
				ladder,
				publicPath: '/media',
			}),
		)
		const { config } = await setUp(root)
		const files = (config.integrations ?? [])
			.flat()
			.find((integration) => integration && integration.name === 'site-files') as
			AstroIntegration | undefined
		const dist = path.join(root, 'dist')
		mkdirSync(dist)
		const buildDone = files!.hooks['astro:build:done'] as unknown as (options: {
			dir: URL
		}) => Promise<void>
		await buildDone({ dir: pathToFileURL(`${dist}/`) })
		const headers = parseHeadersFile(readFileSync(path.join(dist, '_headers'), 'utf8'))
		const policy = headers.get(SECURITY_HEADERS_PATH)!.get(CSP_HEADER.toLowerCase())!
		expect(parseCsp(policy).get('img-src')).toEqual(["'self'", 'data:'])
	})

	it('opens the built CSP to Web Analytics for a site that turns it on', async () => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-analytics-'))
		scratch.push(root)
		cpSync(siteRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		writeSiteFiles(root, { ...site, analytics: { cloudflare: true } })
		const { config } = await setUp(root)
		const files = (config.integrations ?? [])
			.flat()
			.find((integration) => integration && integration.name === 'site-files') as
			AstroIntegration | undefined
		const dist = path.join(root, 'dist')
		mkdirSync(dist)
		const buildDone = files!.hooks['astro:build:done'] as unknown as (options: {
			dir: URL
		}) => Promise<void>
		await buildDone({ dir: pathToFileURL(`${dist}/`) })
		const headers = parseHeadersFile(readFileSync(path.join(dist, '_headers'), 'utf8'))
		const policy = parseCsp(headers.get(SECURITY_HEADERS_PATH)!.get(CSP_HEADER.toLowerCase())!)
		// the built directory has no page, so script-src carries no hash
		expect(policy.get('script-src')).toEqual([
			"'self'",
			'https://challenges.cloudflare.com',
			'https://static.cloudflareinsights.com',
		])
		expect(policy.get('connect-src')).toEqual(["'self'", 'https://cloudflareinsights.com'])
	})

	it("fails on the site's own site, naming the origin of site.yaml", async () => {
		await expect(setUp(siteRoot, { site: 'https://elsewhere.test' })).rejects.toThrow(
			'astro.config sets what the core takes from site.yaml: `site` from `origin`; remove it from astro.config',
		)
	})

	it("fails on the site's own i18n, naming content.locales of site.yaml", async () => {
		await expect(
			setUp(siteRoot, { i18n: { locales: ['en'], defaultLocale: 'en' } }),
		).rejects.toThrow(
			'astro.config sets what the core takes from site.yaml: `i18n` from `content.locales` (the first locale is the default one); remove it from astro.config',
		)
	})

	it('names both fields in one error', async () => {
		await expect(
			setUp(siteRoot, {
				site: 'https://elsewhere.test',
				i18n: { locales: ['en'], defaultLocale: 'en' },
			}),
		).rejects.toThrow(
			'`site` from `origin`, `i18n` from `content.locales` (the first locale is the default one); remove them from astro.config',
		)
	})

	it('keeps scripts files with the core limit when the site sets none', async () => {
		const { config } = await setUp(siteRoot)
		expect(config.vite?.build?.assetsInlineLimit).toBe(keepScriptsExternal)
	})

	it("applies the site's assetsInlineLimit to every asset but a script or a font", async () => {
		const limitOf = async (assetsInlineLimit: AssetsInlineLimit) => {
			const { config } = await setUp(siteRoot, { vite: { build: { assetsInlineLimit } } })
			const limit = config.vite?.build?.assetsInlineLimit
			if (typeof limit !== 'function') throw new Error('expected a limit function')
			return (file: string, size: number) => limit(file, Buffer.alloc(size))
		}
		const number = await limitOf(8192)
		expect(number('_astro/icon.svg', 8191)).toBe(true)
		expect(number('_astro/icon.svg', 8192)).toBe(false)
		expect(number('_astro/page.js', 1)).toBe(false)
		expect(number('_astro/inter.woff2', 1)).toBe(false)
		const ownFunction = await limitOf((file) => (file.endsWith('.svg') ? true : undefined))
		expect(ownFunction('_astro/icon.svg', 1e6)).toBe(true)
		expect(ownFunction('_astro/data.json', 1)).toBeUndefined()
		expect(ownFunction('_astro/page.mjs', 1)).toBe(false)
		const bySize = await limitOf((_file, content) => content.length < 4096)
		expect(bySize('_astro/icon.svg', 4095)).toBe(true)
		expect(bySize('_astro/icon.svg', 4096)).toBe(false)
	})

	it('names the missing lock and the command that writes it', async () => {
		const empty = mkdtempSync(path.join(tmpdir(), 'astrum-scena-site-'))
		scratch.push(empty)
		await expect(setUp(empty)).rejects.toThrow(
			`${SITE_LOCK_PATH}: missing; run astrum-scena config resolve`,
		)
	})
})

// astro's HTML compression drops the whitespace between text and an inline tag ("use the" glued
// to "<a>contact page</a>"); the source looks right and only the output breaks, so it stays off
// and templates need no `{' '}` workarounds
describe('astro config', () => {
	const base = buildSiteConfig()
	// the demo content has no `about` page for the fixture's menu item
	// the demo content follows the demo's own taxonomy
	const site = buildSiteConfig({
		origin: 'https://other.test',
		content: {
			...contentConfig(['ru', 'en'], 'en'),
			taxonomy: loadSiteSection(siteRoot, 'content').taxonomy,
		},
		menu: { ...base.menu, items: base.menu.items.filter((item) => item.segment !== 'about') },
		// the demo's draft, whose section the lock must hold
		drafts: loadSiteConfig(siteRoot).drafts,
	})

	async function configFor() {
		const dir = mkdtempSync(path.join(tmpdir(), 'astro-config-'))
		scratch.push(dir)
		writeSiteFiles(dir, site)
		vi.stubEnv(SITE_LOCK_ENV, path.join(dir, SITE_LOCK_PATH))
		try {
			return (await setUp(siteRoot)).config
		} finally {
			vi.unstubAllEnvs()
		}
	}

	it('keeps HTML compression off so line breaks stay real whitespace', async () => {
		expect((await configFor()).compressHTML).toBe(false)
	})

	it('takes the i18n locales and their default from the site config', async () => {
		const config = await configFor()
		expect(config.i18n?.locales).toEqual(['ru', 'en'])
		expect(config.i18n?.defaultLocale).toBe('ru')
	})

	it('takes the site origin from the site config', async () => {
		expect((await configFor()).site).toBe('https://other.test')
	})

	// a feature flag rather than a replaced pipeline, so the rest of the corpus renders through the
	// same Sätteri as before
	it('enables container directives on the default markdown processor', async () => {
		const config = await configFor()
		expect(config.markdown?.processor?.name).toBe('satteri')
		expect(config.markdown?.processor?.options).toMatchObject({
			features: { directive: true },
			mdastPlugins: [
				calloutMdastPlugin,
				{ name: noteMdastPlugin(() => undefined).name },
				{ name: linksMdastPlugin(() => undefined).name },
				{ name: coreImportsMdastPlugin().name },
			],
		})
	})

	it('renders a directive through the processor the integration registers', async () => {
		const processor = (await configFor()).markdown?.processor as unknown as {
			createRenderer: (options: object) => Promise<{
				render: (source: string, options: object) => Promise<{ code: string }>
			}>
		}
		const { code } = await (await processor.createRenderer({})).render(SOURCE, {})
		expect(code).toContain('class="callout callout--block callout--default"')
		expect(code).toContain('<strong>text</strong>')
	})

	it("gives the directive blocks their default title from the site's dictionaries", async () => {
		const processor = (await configFor()).markdown?.processor as unknown as {
			createRenderer: (options: object) => Promise<{
				render: (source: string, options: object) => Promise<{ code: string }>
			}>
		}
		const renderer = await processor.createRenderer({})
		const { code } = await renderer.render(':::links\n- [a](https://a.example)\n:::', {
			fileURL: new URL('file:///docs/x.en.md'),
		})
		expect(code).toContain(`>${CORE_DICTIONARIES.en!['links.title']}<`)
	})
})

// the MDX check runs inside @astrojs/mdx's compile; its hooks get only the helpers they call
async function compileMdx(source: string): Promise<unknown> {
	const config = (await setUp(siteRoot)).config
	const mdx = (config.integrations ?? [])
		.flat()
		.find(
			(integration) => integration && integration.name === '@astrojs/mdx',
		) as AstroIntegration
	const updates: AstroUserConfig[] = []
	await (mdx.hooks['astro:config:setup'] as SetupHook)({
		config: {},
		updateConfig: (update: AstroUserConfig) => updates.push(update),
		addRenderer: () => {},
		addPageExtension: () => {},
		addContentEntryType: () => {},
	} as unknown as Parameters<SetupHook>[0])
	const done = mdx.hooks['astro:config:done'] as unknown as (options: object) => void
	done({
		config: { markdown: config.markdown, srcDir: pathToFileURL(`${siteRoot}/src/`) },
		logger: { warn: () => {} },
	})
	const plugin = (updates[0]!.vite?.plugins ?? []).flat()[0] as unknown as {
		configResolved: (resolved: object) => void
		transform: { handler: (code: string, id: string) => Promise<unknown> }
	}
	plugin.configResolved({ build: { sourcemap: false }, plugins: [] })
	return plugin.transform.handler(source, path.join(siteRoot, 'src', 'content', 'probe.mdx'))
}

describe('MDX import check in the build', () => {
	const CORE = '@picasso-ai/astrum-scena'

	it('fails the MDX compile on an import of core internals', async () => {
		await expect(compileMdx(`import X from '${CORE}/src/x'\n\n# Title\n`)).rejects.toThrow(
			new RegExp(`probe\\.mdx imports '${CORE}/src/x'.*"exports"`),
		)
	})

	it('compiles MDX that imports a declared entry point', async () => {
		await expect(
			compileMdx(`import { a } from '${CORE}/collections'\n\n# Title\n`),
		).resolves.toBeDefined()
	})
})

const SOURCE = ':::callout\nBody **text**.\n:::\n'

async function renderMarkdown(directive: boolean): Promise<string> {
	const renderer = await satteri({ features: { directive } }).createRenderer({})
	const { code } = await renderer.render(SOURCE, {})
	return code
}

// directives live in plain `.md`; a parsed directive renders no HTML of its own, its block plugin
// adds that
describe('container directive syntax', () => {
	it('stays literal paragraph text while the feature is off', async () => {
		const html = await renderMarkdown(false)
		expect(html).toContain(':::callout')
		expect(html).toMatch(/^<p>/)
	})

	it('is parsed as a directive once the feature is on', async () => {
		const html = await renderMarkdown(true)
		expect(html).not.toContain(':::')
		expect(html).not.toContain('Body')
	})
})

// the demo copied, then turned into a site without the courses module: its section, menu item and
// moreDocs targets go, and `keep` decides what of the course content stays behind
describe('modules in the integration', () => {
	type Tree = Record<string, unknown> & { menu: { items: { segment: string }[] } }

	const copyDemo = (): string => {
		const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-modules-'))
		scratch.push(root)
		cpSync(siteRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		return root
	}
	// the lock's effective config, which is a valid site config written out in full
	const readSite = (root: string) =>
		(parse(readFileSync(path.join(root, SITE_LOCK_PATH), 'utf8')) as { site: Tree }).site
	// the demo documents whose moreDocs name a course
	const BLOCKS = [
		'pages/blocks.en.mdx',
		'pages/blocks.ru.mdx',
		'articles/reading-the-light.en.mdx',
		'articles/reading-the-light.ru.mdx',
	].map((file) => path.join('src', 'content', file))
	const COURSE_TARGET = /\n {8}- kind: course\n {10}slug: [a-z-]+/g

	const withoutCourses = (
		options: { content?: boolean; targets?: boolean; menu?: boolean } = {},
	): string => {
		const root = copyDemo()
		const site = readSite(root)
		delete site.modules
		if (!options.menu)
			site.menu.items = site.menu.items.filter((item) => item.segment !== 'courses')
		writeSiteFiles(root, site)
		// the demo dictionaries title the courses index, a key of the module
		for (const locale of ['en', 'ru']) {
			const file = path.join(root, 'src', 'i18n', `${locale}.yaml`)
			writeFileSync(file, readFileSync(file, 'utf8').replace(/^courses\.title: .*\n/m, ''))
		}
		if (!options.content)
			rmSync(path.join(root, 'src', 'content', 'courses'), { recursive: true })
		if (!options.targets)
			for (const file of BLOCKS) {
				const text = readFileSync(path.join(root, file), 'utf8')
				writeFileSync(path.join(root, file), text.replace(COURSE_TARGET, ''))
			}
		return root
	}

	it('builds a site without the module: no module routes and the core ones intact', async () => {
		const { routes } = await setUp(withoutCourses())
		const patterns = routes.map((route) => route.pattern)
		expect(patterns.filter((pattern) => pattern.includes('courses'))).toEqual([])
		// the demo's draft keeps its route
		expect(patterns.filter((pattern) => !pattern.includes('site-gear'))).toEqual(
			coreRoutes().map((route) => route.pattern),
		)
	})

	it('fails on content of a disabled module, naming its directory and section', async () => {
		await expect(setUp(withoutCourses({ content: true }))).rejects.toThrow(
			'src/content/courses: content of module "courses", which is not enabled in site.yaml (modules.courses)',
		)
	})

	it('fails on a moreDocs target of a disabled module, naming the file and the key', async () => {
		await expect(setUp(withoutCourses({ targets: true }))).rejects.toThrow(
			'src/content/pages/blocks.en.mdx: moreDocs.docs.0.kind: "course": module "courses" is not enabled in site.yaml (modules.courses)',
		)
	})

	it('fails on a menu segment no section or page serves, listing the known ones', async () => {
		const root = copyDemo()
		const site = readSite(root)
		site.menu.items = [...site.menu.items, { ...site.menu.items[0]!, segment: 'tours' }]
		writeSiteFiles(root, site)
		await expect(setUp(root)).rejects.toThrow(
			'site.yaml: menu.items.4.segment: "tours" is not a known segment; known: articles, blocks, contacts, courses, portfolio, privacy',
		)
	})

	it("fails on a menu item that links the core's not-found page", async () => {
		const root = copyDemo()
		const site = readSite(root)
		site.menu.items = [...site.menu.items, { ...site.menu.items[0]!, segment: '404' }]
		writeSiteFiles(root, site)
		await expect(setUp(root)).rejects.toThrow(
			'site.yaml: menu.items.4.segment: "404" is not a known segment',
		)
	})

	const editPhoto = (root: string, id: string, pattern: RegExp, text: string) => {
		const file = path.join(root, 'src', 'content', 'photos', `${id}.yaml`)
		writeFileSync(file, readFileSync(file, 'utf8').replace(pattern, text))
	}

	it('names the drafts of a published album in a build, and in a build alone', async () => {
		const root = copyDemo()
		editPhoto(root, 'misty-stone-shore', /^status: published$/m, 'status: draft')
		const notice =
			'published album "coastal-light" is built without its draft photos: misty-stone-shore'
		expect((await setUp(root, {}, 'build')).warnings).toEqual([notice])
		expect((await setUp(root, {}, 'dev')).warnings).toEqual([])
		expect((await setUp(siteRoot, {}, 'build')).warnings).toEqual([])
	})

	it('fails on a published photo without a date, naming its file', async () => {
		const root = copyDemo()
		editPhoto(root, 'misty-stone-shore', /^publishedAt: .*\n/m, '')
		await expect(setUp(root, {}, 'build')).rejects.toThrow(
			'src/content/photos/misty-stone-shore.yaml: publishedAt: a published photo needs a date; add publishedAt: YYYY-MM-DD',
		)
	})

	// a page in both demo locales with the given slug, published unless told otherwise
	const withPage = (
		root: string,
		slug: string,
		data = 'status: published',
		locales = ['en', 'ru'],
	): string => {
		for (const locale of locales)
			writeFileSync(
				path.join(root, 'src', 'content', 'pages', `clash.${locale}.md`),
				`---\ntranslationKey: clash\nlocale: ${locale}\nslug: ${slug}\ntitle: Clash\n${data}\n---\n\nText.\n`,
			)
		return root
	}

	it('fails on a page whose slug is the segment of an enabled module or of the core', async () => {
		await expect(setUp(withPage(copyDemo(), 'courses'))).rejects.toThrow(
			'page "clash": slug "courses" is the route segment of module "courses"',
		)
		await expect(
			setUp(withPage(copyDemo(), 'articles', 'status: published\nunlisted: true')),
		).rejects.toThrow('page "clash": slug "articles" is the route segment of the core')
	})

	describe('with the addresses of site.yaml', () => {
		const patternsOf = async (root: string) =>
			(await setUp(root)).routes.map((route) => route.pattern)
		const addressed = (
			addresses: Partial<Addresses>,
			change: (site: Tree) => void = () => {},
		): string => {
			const root = copyDemo()
			const site = readSite(root)
			site.addresses = { ...(site.addresses as Addresses), ...addresses }
			site.menu.items = site.menu.items.map((item) =>
				item.segment === 'portfolio' && addresses.albumsSegment
					? { ...item, segment: addresses.albumsSegment }
					: item,
			)
			change(site)
			writeSiteFiles(root, site)
			return root
		}
		// every text of the demo in its reference locale alone
		const inEnglish = (value: unknown): unknown => {
			if (Array.isArray(value)) return value.map(inEnglish)
			if (typeof value !== 'object' || value === null) return value
			const keys = Object.keys(value)
			const texts = keys.length > 0 && keys.every((key) => key === 'en' || key === 'ru')
			return Object.fromEntries(
				Object.entries(value)
					.filter(([key]) => !texts || key === 'en')
					.map(([key, item]) => [key, inEnglish(item)]),
			)
		}
		// the demo reduced to one locale: its config, its documents and its dictionaries
		const atRoot = (addresses: Partial<Addresses> = {}): string => {
			const root = copyDemo()
			rmSync(path.join(root, siteDictionaryPath('ru')))
			const contentDir = path.join(root, 'src', 'content')
			for (const file of readdirSync(contentDir, { recursive: true, encoding: 'utf8' })) {
				const target = path.join(contentDir, file)
				if (/\.ru\.mdx?$/.test(file)) rmSync(target)
				else if (/\.ya?ml$/.test(file))
					writeFileSync(target, stringify(inEnglish(parse(readFileSync(target, 'utf8')))))
			}
			const site = inEnglish(readSite(root)) as Tree & { content: { locales: string[] } }
			site.content.locales = ['en']
			site.addresses = { localePrefix: false, albumsSegment: 'portfolio', ...addresses }
			site.menu.items = site.menu.items.map((item) =>
				item.segment === 'portfolio' && addresses.albumsSegment
					? { ...item, segment: addresses.albumsSegment }
					: item,
			)
			writeSiteFiles(root, site)
			return root
		}

		it('serves the albums under the setting and frees `portfolio` for a page or a module', async () => {
			const root = withPage(addressed({ albumsSegment: 'albums' }), 'portfolio')
			const patterns = await patternsOf(root)
			expect(patterns).toEqual(
				expect.arrayContaining([
					'/[locale]/albums',
					'/[locale]/albums/[album]',
					'/[locale]/albums/[album]/[photo]',
				]),
			)
			expect(patterns.filter((pattern) => pattern.includes('portfolio'))).toEqual([])
			// the segment of another owner is served as its files name it
			expect(corePages('albums').map(({ pattern }) => pattern)).not.toContain(
				'/[locale]/portfolio',
			)
			expect(
				servedRoutes(
					[{ pattern: '/[locale]/portfolio', entrypoint: 'module' }],
					routesOf(['en'], { albumsSegment: 'albums' }),
				),
			).toEqual([{ pattern: '/[locale]/portfolio', entrypoint: 'module' }])
		})

		it('fails on a menu item that still names the old segment', async () => {
			const root = addressed({ albumsSegment: 'albums' }, (site) => {
				site.menu.items = site.menu.items.map((item) =>
					item.segment === 'albums' ? { ...item, segment: 'portfolio' } : item,
				)
			})
			await expect(setUp(root)).rejects.toThrow(
				/"portfolio" is not a known segment; known: albums, articles, /,
			)
		})

		it('fails on a page under the segment of the albums', async () => {
			await expect(
				setUp(withPage(addressed({ albumsSegment: 'albums' }), 'albums')),
			).rejects.toThrow('page "clash": slug "albums" is the route segment of the core')
		})

		it('serves every page at the root without the prefix, under the default segment too', async () => {
			const { routes, config } = await setUp(atRoot())
			const patterns = routes.map((route) => route.pattern)
			expect(patterns).toEqual(
				expect.arrayContaining([
					'/404',
					'/rights',
					'/status',
					'/[...locale]',
					'/[...locale]/[slug]',
					'/[...locale]/portfolio/[album]/[photo]',
					'/[...locale]/courses/[slug]',
					'/[...locale]/site-gear',
				]),
			)
			expect(patterns.filter((pattern) => pattern.includes('[locale]'))).toEqual([])
			expect(patterns.filter((pattern) => pattern.endsWith('404'))).toEqual(['/404'])
			expect(config.i18n).toMatchObject({
				locales: ['en'],
				defaultLocale: 'en',
				routing: { prefixDefaultLocale: false, redirectToDefaultLocale: false },
			})
		})

		it.each([
			['rights', "the core's /rights/ page"],
			['media', 'the images (images.publicPath /media)'],
			['downloads', 'the directory public/downloads/'],
			// `astro dev` answers a path with the default locale in it with 404
			['en', 'the locale "en" of the site'],
		])(
			'fails on the page %s at the root, naming the owner of the address',
			async (slug, owner) => {
				const root = atRoot()
				mkdirSync(path.join(root, 'public', 'downloads'), { recursive: true })
				await expect(
					setUp(withPage(root, slug, 'status: published', ['en'])),
				).rejects.toThrow(
					`name collisions:\n  page "clash": slug "${slug}" is taken by ${owner}`,
				)
			},
		)

		it('builds a page under a service name when the locale is before it', async () => {
			await expect(setUp(withPage(copyDemo(), 'rights'))).resolves.toBeDefined()
		})

		it('fails on an album segment that is a directory of public/', async () => {
			const root = atRoot({ albumsSegment: 'albums' })
			mkdirSync(path.join(root, 'public', 'albums'), { recursive: true })
			await expect(setUp(root)).rejects.toThrow(
				'site.yaml: addresses.albumsSegment: "albums" is taken by the directory public/albums/',
			)
		})
	})

	it('fails when an enabled module takes a name of the core', async () => {
		const module = coursesModule as { tokens: readonly string[] }
		const tokens = module.tokens
		module.tokens = ['--color-accent']
		try {
			await expect(setUp(copyDemo())).rejects.toThrow(
				'name collisions:\n  module "courses": token "--color-accent" is the core\'s',
			)
		} finally {
			module.tokens = tokens
		}
	})

	it('builds a page under the segment of a disabled module', async () => {
		await expect(setUp(withPage(withoutCourses(), 'courses'))).resolves.toBeDefined()
	})

	// the demo with the draft `site-gear` and its page, its segment in the menu and the lock resolved
	// with it
	const withDraft = async (options: { resolve?: boolean } = {}): Promise<string> => {
		const root = writeDraft(copyDemo(), 'site-gear', { page: true })
		const site = readSite(root)
		site.menu.items = [...site.menu.items, { ...site.menu.items[0]!, segment: 'site-gear' }]
		if (options.resolve === false) delete site.drafts
		writeSiteFiles(root, site, options.resolve === false ? [] : await loadDrafts(root))
		return root
	}

	it("injects a draft's routes from its pages and serves its menu segment", async () => {
		const root = await withDraft()
		const { routes, watched } = await setUp(root)
		const pagesDir = draftPagesDir(root, 'site-gear')
		const draftRoutes = routes.filter((route) => route.pattern.includes('site-gear'))
		expect(draftRoutes).toEqual([
			{
				pattern: '/[locale]/site-gear',
				entrypoint: path.join(pagesDir, '[locale]', 'site-gear', 'index.astro'),
			},
		])
		expect(watched).toContain(path.join(root, 'src', 'drafts', 'site-gear', 'draft.ts'))
	})

	// the sitemap filter is built from the route sets the setup computes with the drafts
	it("puts a draft's index among the published routes the sitemap keeps", async () => {
		const root = await withDraft()
		const config = loadSiteConfig(root, SITE_LOCK_PATH)
		const { content, origin } = config
		const { published, unlisted } = buildRedirectRouteSets(
			await loadContentSnapshot(root, [coursesModule], content.locales, content.taxonomy),
			config,
			await loadDrafts(root),
		)
		for (const locale of content.locales) expect(published).toContain(`/${locale}/site-gear/`)
		expect(createSitemapFilter(unlisted, siteRoutes(config))(`${origin}/en/site-gear/`)).toBe(
			true,
		)
	})

	it('fails a lock resolved before the draft came, naming the command', async () => {
		await expect(setUp(await withDraft({ resolve: false }))).rejects.toThrow(
			'site.lock.yaml: drafts.site-gear: missing; run astrum-scena config resolve',
		)
	})

	it('fails on a page whose slug is the segment of a draft', async () => {
		await expect(setUp(withPage(await withDraft(), 'site-gear'))).rejects.toThrow(
			'name collisions:\n  page "clash": slug "site-gear" is the route segment of draft "site-gear"',
		)
	})

	it("fails on a draft's segment outside `site-*`, naming its file", async () => {
		const root = await withDraft()
		writeDraft(root, 'site-gear', { fields: { segments: "['site-gear', 'courses']" } })
		await expect(setUp(root)).rejects.toThrow(
			'src/drafts/site-gear/draft.ts: segment "courses" does not start with "site-"',
		)
	})

	it("fails on a draft's collection source inside a core collection's directory", async () => {
		const root = await withDraft()
		writeDraft(root, 'site-gear', {
			fields: {
				collections: `{ 'site-gear': { source: { base: 'src/content/photos/site-gear', pattern: '*.yaml' }, schema: z.object({}) } }`,
			},
		})
		await expect(setUp(root)).rejects.toThrow(
			'name collisions:\n  draft "site-gear": collection "site-gear" source "src/content/photos/site-gear" is inside the core collection "photos"',
		)
	})

	it("fails on a draft page outside the draft's segments, naming the file", async () => {
		const root = await withDraft()
		const page = path.join(draftPagesDir(root, 'site-gear'), '[locale]', 'privacy.astro')
		writeFileSync(page, '---\n---\n')
		await expect(setUp(root)).rejects.toThrow(
			'src/drafts/site-gear/pages/[locale]/privacy.astro: route "/[locale]/privacy" is not under /[locale]/<segment> of a segment of draft "site-gear" (site-gear)',
		)
	})
})
