import { readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { satteri } from '@astrojs/markdown-satteri'
import mdx from '@astrojs/mdx'
import sitemap from '@astrojs/sitemap'
import tailwindcss from '@tailwindcss/vite'
import type { AstroIntegration } from 'astro'

import { serviceNames } from './config/addresses.ts'
import { loadSiteConfig, siteLockPath } from './config/loader.ts'
import type { Locale } from './config/locale-schema.ts'
import {
	lockedDraftErrors,
	RESOLVE_HINT,
	SITE_CONFIG_PATH,
	siteConfigError,
} from './config/lock.ts'
import { dimensionIconIssues, lucideIconsDir } from './config/lucide-icons.ts'
import { defaultLocale, type SiteConfig } from './config/site-schema.ts'
import { CORE_ROOT } from './core-root.ts'
import {
	LOCK_REPLAY_LOG,
	LOCK_RETRY_ATTEMPTS,
	LOCK_RETRY_INTERVAL_MS,
	lockEditListener,
	recordSetupLock,
	retryUnreadLock,
} from './dev-lock.ts'
import {
	draftEditListener,
	setupRestartListener,
	type SetupRestartPaths,
	setupRestartPaths,
} from './dev-restart.ts'
import { loadDictionaries } from './i18n/dictionaries.ts'
import { siteDictionaryPath } from './i18n/site-dictionary-path.ts'
import {
	BUILD_INFO_MODULE,
	corePages,
	coreRoutes,
	coreSegments,
	GLOBAL_CSS,
	INTEGRATION_NAME,
	LUCIDE_ICONS_MODULE,
	modulePagesDir,
	OVERRIDES_MODULE,
	overridesModuleSource,
	servedRoutes,
	SITE_CONFIG_MODULE,
	SITE_ROOT_MODULE,
	siteSourcesCss,
} from './integration-parts.ts'
import { calloutMdastPlugin } from './lib/blocks/callout/plugin.ts'
import { linksMdastPlugin } from './lib/blocks/links/plugin.ts'
import { noteMdastPlugin } from './lib/blocks/note/plugin.ts'
import { type BuildInfo, loadBuildInfo } from './lib/build-info.ts'
import { coreImportsMdastPlugin } from './lib/content/core-imports-mdx.ts'
import { collectPublishedDocuments } from './lib/content/documents.ts'
import { loadContentSnapshot, moduleTargetErrors } from './lib/content/files.ts'
import { contentNotices } from './lib/content/integrity.ts'
import type { ContentSnapshot } from './lib/content/model.ts'
import { NOT_FOUND_SEGMENT, siteRoutes } from './lib/content/routes.ts'
import { headerSources } from './lib/header-sources.ts'
import { IMAGES_PUBLIC_RELATIVE_PATH, loadImagePublicConfig } from './lib/images/public-config.ts'
import { buildRedirectRouteSets } from './lib/redirects/contract.ts'
import { siteFiles, withScriptsExternal } from './lib/site-files.ts'
import { canonicalSitemapUrl, createSitemapFilter } from './lib/sitemap.ts'
import { variantCssPlugin } from './lib/variant-css.ts'
import { coreNames, moduleCollisions, slugCollisions } from './modules/collisions.ts'
import { disabledModuleContentErrors } from './modules/content-files.ts'
import { draftFiles, draftRoutes, loadDrafts } from './modules/drafts.ts'
import type { ModuleManifest } from './modules/manifest.ts'
import { enabledModules, unknownMenuSegmentIssues } from './modules/registry.ts'
import { type ReplacementPoint, siteReplacements } from './overrides/points.ts'
import { themeTokensPlugin } from './theme/tokens-plugin.ts'

export { defineDraft, type DraftCollection, type DraftManifest } from './modules/manifest.ts'
export type {
	FooterCopyrightReplacementProps,
	LogoReplacementProps,
	ReplacementPointProps,
} from './overrides/points.ts'

const MDX_TYPES_FILE = 'mdx.d.ts'
const MDX_TYPES_REFERENCE = '/// <reference types="@picasso-ai/astrum-scena/mdx" />'
const RESOLVED_SITE_ROOT_MODULE = `\0${SITE_ROOT_MODULE}`
const RESOLVED_SITE_CONFIG_MODULE = `\0${SITE_CONFIG_MODULE}`
const RESOLVED_OVERRIDES_MODULE = `\0${OVERRIDES_MODULE}`
const RESOLVED_LUCIDE_ICONS_MODULE = `\0${LUCIDE_ICONS_MODULE}`
const RESOLVED_BUILD_INFO_MODULE = `\0${BUILD_INFO_MODULE}`

// runtime modules import the site root from here (src/config/site-root.ts)
function siteRootModule(siteRoot: string) {
	return {
		name: 'astrum-scena:site-root',
		resolveId: (id: string) =>
			id === SITE_ROOT_MODULE ? RESOLVED_SITE_ROOT_MODULE : undefined,
		load: (id: string) =>
			id === RESOLVED_SITE_ROOT_MODULE
				? `export const siteRoot = ${JSON.stringify(siteRoot)}`
				: undefined,
	}
}

// the config this setup parsed, which runtime modules import from here (src/config/site.ts) instead of
// reading the lock: a lock saved in `astro dev` reaches the pages only through a setup that accepted it.
// It is parsed JSON, not an object literal, where a `__proto__` key would set the prototype
function siteConfigModule(site: SiteConfig) {
	return {
		name: 'astrum-scena:site-config',
		resolveId: (id: string) =>
			id === SITE_CONFIG_MODULE ? RESOLVED_SITE_CONFIG_MODULE : undefined,
		load: (id: string) =>
			id === RESOLVED_SITE_CONFIG_MODULE
				? `export const site = JSON.parse(${JSON.stringify(JSON.stringify(site))})`
				: undefined,
	}
}

// the dimensions' icons, read by the photo page (src/config/lucide-icons.ts)
function lucideIconsModule(dir: string) {
	return {
		name: 'astrum-scena:lucide-icons',
		resolveId: (id: string) =>
			id === LUCIDE_ICONS_MODULE ? RESOLVED_LUCIDE_ICONS_MODULE : undefined,
		load: (id: string) =>
			id === RESOLVED_LUCIDE_ICONS_MODULE
				? `export const lucideIconsDir = ${JSON.stringify(dir)}`
				: undefined,
	}
}

// the commit of the build and the versions of the site and the core: neither package.json is a file the
// bundled pages can find
function buildInfoModule(info: BuildInfo) {
	return {
		name: 'astrum-scena:build-info',
		resolveId: (id: string) =>
			id === BUILD_INFO_MODULE ? RESOLVED_BUILD_INFO_MODULE : undefined,
		load: (id: string) =>
			id === RESOLVED_BUILD_INFO_MODULE
				? `export const buildInfo = ${JSON.stringify(info)}`
				: undefined,
	}
}

// the site's replacement components (src/overrides/<point>.astro), checked in astro:config:setup
function overridesModule(replacements: ReadonlyMap<ReplacementPoint, string>) {
	return {
		name: 'astrum-scena:overrides',
		resolveId: (id: string) =>
			id === OVERRIDES_MODULE ? RESOLVED_OVERRIDES_MODULE : undefined,
		load: (id: string) =>
			id === RESOLVED_OVERRIDES_MODULE ? overridesModuleSource(replacements) : undefined,
	}
}

// the package root in the site's Vite graph: `defineDraft` alone (src/draft/root.ts)
function draftRootModule() {
	const root = path.join(CORE_ROOT, 'src', 'draft', 'root.ts')
	return {
		name: 'astrum-scena:draft-root',
		enforce: 'pre' as const,
		resolveId: (id: string) => (id === INTEGRATION_NAME ? root : undefined),
	}
}

function siteSources(siteRoot: string) {
	return {
		name: 'astrum-scena:site-sources',
		enforce: 'pre' as const,
		transform: (code: string, id: string) =>
			id.split('?')[0] === GLOBAL_CSS ? `${code}\n${siteSourcesCss(siteRoot)}\n` : undefined,
	}
}

// the site files astro:config:setup reads; an edit of one in `astro dev` restarts the setup, which
// serves the new config to the pages and reloads the i18n modules that read the dictionaries from
// disk where Vite cannot see it. A dictionary is watched for every locale of `content.locales`, so
// adding one restarts as well; site.yaml is not among them: it reaches the site only through
// `astrum-scena config resolve`. The files astro:config:setup lists from directories (src/overrides,
// src/drafts, the content of the core, of the enabled modules and of the drafts) and the favicon file
// restart it when one is added or removed (dev-restart.ts); an edit of a draft's `draft.ts` restarts
// it as well
function setupWatchFiles(siteRoot: string, locales: readonly Locale[]): string[] {
	return [
		siteLockPath(),
		IMAGES_PUBLIC_RELATIVE_PATH,
		...locales.map((locale) => siteDictionaryPath(locale)),
		...draftFiles(siteRoot),
	].map((file) => path.resolve(siteRoot, file))
}

// the lock holds the resolved section of every draft the site has and of no other
function assertLockedDrafts(site: SiteConfig, drafts: readonly ModuleManifest[]) {
	const errors = lockedDraftErrors(site, drafts, siteLockPath())
	if (errors.length > 0) throw new Error(errors.join('\n'))
}

// content of a module the site has not enabled, and a moreDocs target of such a module, would be
// silently left out of the build
async function assertModuleContent(siteRoot: string, modules: readonly ModuleManifest[]) {
	const enabled = modules.map((module) => module.id)
	const errors = [
		...disabledModuleContentErrors(siteRoot, enabled),
		...(await moduleTargetErrors(siteRoot, modules)),
	]
	if (errors.length > 0) throw new Error(errors.join('\n'))
}

// without the locale prefix a page sits at the root, beside the service names and the directories of the
// site's public/, whose files the host serves first; with it nothing there can meet a page. The locale's
// own name is taken too: Astro reads it as a prefix the site has not, and `astro dev` answers 404
function rootNames(site: SiteConfig, siteRoot: string, publicDir: URL): Map<string, string> {
	if (site.addresses.localePrefix) return new Map()
	const root = fileURLToPath(publicDir)
	const directories = statSync(root, { throwIfNoEntry: false })?.isDirectory()
		? readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory())
		: []
	return new Map([
		...directories.map(
			({ name }) =>
				[name, `the directory ${path.relative(siteRoot, path.join(root, name))}/`] as const,
		),
		...serviceNames(site.images),
		[defaultLocale(site), `the locale "${defaultLocale(site)}" of the site`],
	])
}

// a name of an enabled module or a draft that the core, a module or another draft owns, and a page the
// `[slug]` route would build under a segment a static route serves, published or unlisted, fail
// together
function assertNoCollisions(
	site: SiteConfig,
	modules: readonly ModuleManifest[],
	drafts: readonly ModuleManifest[],
	snapshot: ContentSnapshot,
	atRoot: ReadonlyMap<string, string>,
) {
	const { albumsSegment } = site.addresses
	const albumsOwner = atRoot.get(albumsSegment)
	if (albumsOwner !== undefined)
		throw siteConfigError([
			{
				path: ['addresses', 'albumsSegment'],
				message: `"${albumsSegment}" is taken by ${albumsOwner}`,
			},
		])
	const pages = collectPublishedDocuments(
		snapshot.pages,
		site.content,
		(data) => data.slug !== 'home',
	).map((page) => ({ id: page.translationKey, slug: page.slug }))
	const errors = [
		...moduleCollisions(modules, coreNames(albumsSegment), drafts),
		...slugCollisions(pages, modules, drafts, coreSegments(albumsSegment), atRoot),
	]
	if (errors.length > 0) throw new Error(`name collisions:\n  ${errors.join('\n  ')}`)
}

// a menu item links to the address of its segment, which exists for a section of the core, an enabled
// module's or a draft's section or a published page; the segment of a disabled module already fails
// its schema
function assertMenuSegments(
	site: SiteConfig,
	modules: readonly ModuleManifest[],
	snapshot: ContentSnapshot,
) {
	const pages = collectPublishedDocuments(snapshot.pages, site.content)
		.map((page) => page.slug)
		.filter((slug) => slug !== 'home')
	// the not-found page answers unknown paths; a menu item never links to it
	const known = [
		...coreSegments(site.addresses.albumsSegment).filter(
			(segment) => segment !== NOT_FOUND_SEGMENT,
		),
		...modules.flatMap((module) => module.menu),
		...pages,
	]
	const issues = unknownMenuSegmentIssues(site.menu.items, known)
	if (issues.length > 0) throw siteConfigError(issues)
}

// the origin and the locales come from site.yaml only; a value in astro.config would be
// overwritten without a word, so it fails the setup instead
function assertNoCoreOwnedConfig(config: { site?: string; i18n?: unknown }) {
	const fields = [
		...(config.site === undefined ? [] : ['`site` from `origin`']),
		...(config.i18n === undefined
			? []
			: ['`i18n` from `content.locales` (the first locale is the default one)']),
	]
	if (fields.length > 0)
		throw new Error(
			`astro.config sets what the core takes from site.yaml: ${fields.join(', ')}; remove ${fields.length > 1 ? 'them' : 'it'} from astro.config`,
		)
}

// the shell links the file without reading it, so a missing one would only show as a 404 in the
// browser; the site's public/ is config.publicDir, which the site may move
function faviconPath(site: SiteConfig, publicDir: URL): string | undefined {
	const { file } = site.theme.favicon
	return file === undefined ? undefined : path.join(fileURLToPath(publicDir), file)
}

function assertFaviconFile(site: SiteConfig, siteRoot: string, publicDir: URL) {
	const { file } = site.theme.favicon
	const absolute = faviconPath(site, publicDir)
	if (file === undefined || absolute === undefined) return
	if (!statSync(absolute, { throwIfNoEntry: false })?.isFile())
		throw siteConfigError([
			{
				path: ['theme', 'favicon', 'file'],
				message: `"${file}" is not in the site's public directory (${path.relative(siteRoot, absolute)})`,
			},
		])
}

// the integration a site adds to `astro.config`; it registers no UI framework, so a site with islands of
// its own adds their renderer itself
export default function astrumScena(): AstroIntegration {
	let siteConfigFile: string | undefined
	let watchFiles: string[] = []
	let restartPaths: SetupRestartPaths = { dirs: [], files: [], drafts: '' }
	return {
		name: INTEGRATION_NAME,
		hooks: {
			'astro:config:setup': async ({
				addWatchFile,
				command,
				config,
				injectRoute,
				logger,
				updateConfig,
			}) => {
				const siteRoot = fileURLToPath(config.root)
				// first, so an attempt that fails on any check still counts the lock it saw as read
				recordSetupLock(path.resolve(siteRoot, siteLockPath()))
				assertNoCoreOwnedConfig(config)
				siteConfigFile = path.resolve(siteRoot, SITE_CONFIG_PATH)
				// the only gate of point names: an unknown point or a file that is not a component fails
				// the build and `astro dev` before anything compiles
				const replacements = siteReplacements(siteRoot)
				const site = loadSiteConfig(siteRoot)
				const { content, origin } = site
				const routes = siteRoutes(site)
				watchFiles = setupWatchFiles(siteRoot, content.locales)
				for (const file of watchFiles) addWatchFile(file)
				const cspSources = headerSources(site, loadImagePublicConfig(siteRoot).config)
				// the lock may name an icon the installed core no longer has
				const iconIssues = dimensionIconIssues(content.taxonomy.dimensions)
				if (iconIssues.length > 0) throw siteConfigError(iconIssues)
				assertFaviconFile(site, siteRoot, config.publicDir)
				const buildInfo = loadBuildInfo({
					siteRoot,
					coreRoot: CORE_ROOT,
					showsVersion: site.footer.version !== 'off',
				})

				// the modules the lock enables and the site's drafts, read once; their content, names,
				// routes and menu segments are checked here, before anything compiles. A draft takes
				// every path of a module but the content snapshot, which reads the core's documents
				const modules = enabledModules(site)
				const drafts = await loadDrafts(siteRoot)
				assertLockedDrafts(site, drafts)
				const sections = [...modules, ...drafts]
				const routesOfDrafts = draftRoutes(siteRoot, drafts)
				restartPaths = setupRestartPaths(
					siteRoot,
					sections,
					faviconPath(site, config.publicDir),
				)
				await assertModuleContent(siteRoot, modules)
				const snapshot = await loadContentSnapshot(
					siteRoot,
					modules,
					content.locales,
					content.taxonomy,
				)
				assertNoCollisions(
					site,
					modules,
					drafts,
					snapshot,
					rootNames(site, siteRoot, config.publicDir),
				)
				assertMenuSegments(site, sections, snapshot)
				if (command === 'build')
					for (const { message } of contentNotices(snapshot)) logger.warn(message)
				// unlisted documents, albums and photos are built but kept out of the sitemap (ADR-0010)
				const { unlisted } = buildRedirectRouteSets(snapshot, site, sections)
				// the default titles of the directive blocks come from the site's dictionaries
				const dictionaries = loadDictionaries(siteRoot, content.locales, sections)

				// with the locale prefix (/{locale}/…) nothing serves `/` itself: the production root
				// redirect to the default locale is appended to `_redirects` at build time (siteFiles)
				updateConfig({
					site: origin,
					// the default `compressHTML: true` removes the whitespace between text and an inline
					// tag instead of collapsing it to one space as a browser would, so "use the" +
					// newline + "<a>contact page</a>" rendered as "thecontact page". The bug is invisible
					// in the source and only `{' '}` at each line end avoids it; the indentation costs a
					// few kilobytes before compression and almost nothing after brotli.
					compressHTML: false,
					i18n: {
						locales: content.locales,
						defaultLocale: defaultLocale({ content }),
						// the other two are Astro's defaults; updateConfig takes the resolved shape
						routing: {
							prefixDefaultLocale: routes.localePrefix,
							redirectToDefaultLocale: false,
							fallbackType: 'redirect',
						},
					},
					// container directives `:::name … :::` work in plain `.md` without turning a document
					// into MDX. Sätteri is Astro's default processor, so its own feature is enabled
					// instead of moving the whole corpus to unified for one parser
					// (`markdown.remarkPlugins` is deprecated as well). Each directive's mdast plugin
					// validates its node strictly and replaces it with static markup. MDX runs these
					// plugins too (@astrojs/mdx takes them from this processor), so the directives work
					// in `.mdx` (their icons become elements there, since MDX escapes raw HTML) and the
					// core-imports check rejects ESM imports of core internals in MDX.
					markdown: {
						processor: satteri({
							features: { directive: true },
							mdastPlugins: [
								calloutMdastPlugin,
								noteMdastPlugin((locale) => dictionaries[locale]?.['note.title']),
								linksMdastPlugin((locale) => dictionaries[locale]?.['links.title']),
								coreImportsMdastPlugin(),
							],
						}),
					},
					integrations: [
						mdx(),
						sitemap({
							filter: createSitemapFilter(unlisted, routes),
							serialize: (item) => ({ ...item, url: canonicalSitemapUrl(item.url) }),
						}),
						siteFiles({
							origin,
							routes,
							...cspSources,
						}),
					],
					vite: {
						plugins: [
							siteRootModule(siteRoot),
							siteConfigModule(site),
							lucideIconsModule(lucideIconsDir()),
							buildInfoModule(buildInfo),
							overridesModule(replacements),
							draftRootModule(),
							siteSources(siteRoot),
							themeTokensPlugin(siteRoot, Object.keys(content.taxonomy.dimensions)),
							tailwindcss(),
							variantCssPlugin({
								coreRoot: CORE_ROOT,
								siteRoot,
								loadSite: () => site,
							}),
						],
						// astro builds with target `esnext`, so lightningcss minifies without targets and
						// folds `animation-timeline` into the `animation` shorthand, where it is reset-only
						// and Chrome drops the whole declaration. esbuild keeps the longhands separate.
						// scripts stay files whatever limit the site sets: see withScriptsExternal
						build: {
							cssMinify: 'esbuild',
							assetsInlineLimit: withScriptsExternal(
								config.vite?.build?.assetsInlineLimit,
							),
						},
					},
				})
				const pages = [
					...corePages(site.addresses.albumsSegment),
					...modules.flatMap((module) => coreRoutes(modulePagesDir(module))),
					...routesOfDrafts,
				]
				for (const route of servedRoutes(pages, routes)) injectRoute(route)
			},
			// the global MDX component types reach the site's tsconfig through .astro/types.d.ts
			'astro:config:done': ({ injectTypes }) => {
				injectTypes({ filename: MDX_TYPES_FILE, content: MDX_TYPES_REFERENCE })
			},
			// astro restarts on a watch file only when Vite's watcher reports it, and Vite watches the site
			// root alone, so a lock outside it (SITE_LOCK_PATH) is added explicitly. site.yaml only gets a
			// hint: the setup reads the lock, which only the author's command writes; a save that replaces
			// site.yaml arrives as `add` rather than `change`. A new or removed file under a restart path
			// restarts the setup as a change of the lock would: Astro's own listener takes that event. A
			// change of the lock Astro dropped during a restart is emitted again until a setup reads it
			// (dev-lock.ts); the check at start covers a lock saved during the restart that made this server
			'astro:server:setup': ({ server, logger }) => {
				const siteConfig = siteConfigFile
				if (siteConfig === undefined) return
				server.watcher.add([
					...watchFiles,
					siteConfig,
					...restartPaths.dirs,
					...restartPaths.files,
				])
				const lock = watchFiles[0]!
				const restart = setupRestartListener(restartPaths, () =>
					server.watcher.emit('change', lock),
				)
				server.watcher.on('add', restart)
				server.watcher.on('unlink', restart)
				server.watcher.on(
					'change',
					draftEditListener(restartPaths, () => server.watcher.emit('change', lock)),
				)
				const hint = (file: string) => {
					if (path.resolve(file) === siteConfig)
						logger.warn(`${SITE_CONFIG_PATH} changed; ${RESOLVE_HINT}`)
				}
				server.watcher.on('change', hint)
				server.watcher.on('add', hint)
				const retry = () =>
					retryUnreadLock(
						lock,
						() => {
							logger.info(`${LOCK_REPLAY_LOG} (${siteLockPath()})`)
							server.watcher.emit('change', lock)
						},
						{
							intervalMs: LOCK_RETRY_INTERVAL_MS,
							attempts: LOCK_RETRY_ATTEMPTS,
							giveUp: () =>
								logger.warn(
									`${siteLockPath()} changed while astro dev restarted and no restart read it; restart astro dev`,
								),
						},
					)
				server.watcher.on('change', lockEditListener(lock, retry))
				server.watcher.on('add', lockEditListener(lock, retry))
				server.watcher.on('unlink', lockEditListener(lock, retry))
				retry()
			},
		},
	}
}
