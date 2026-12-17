import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'

import {
	APPROVE_BUILDS_ARGS,
	BUILD_COMMIT_FILE,
	CI_WORKFLOW,
	SITE_PEERS,
	TEMPLATE_DIR,
	WORKSPACE_FILE,
} from '../packages/core/src/cli/commands/init.ts'
import { GATES, IMAGE_COMMANDS } from '../packages/core/src/cli/registry.ts'
import { loadSiteConfig, loadSiteSection } from '../packages/core/src/config/loader.ts'
import { SERVICE_COPY_LOCALE } from '../packages/core/src/config/locale-schema.ts'
import { RESOLVE_HINT, SITE_EDIT_HINT, SITE_LOCK_PATH } from '../packages/core/src/config/lock.ts'
import { LOCK_REPLAY_LOG } from '../packages/core/src/dev-lock.ts'
import { type CoreManifest, declaredSpecifiers } from '../packages/core/src/eslint.ts'
import { CORE_DICTIONARIES, loadDictionaries } from '../packages/core/src/i18n/dictionaries.ts'
import { slugCollisions } from '../packages/core/src/modules/collisions.ts'
import { coursesModule } from '../packages/core/src/modules/courses/manifest.ts'
import { loadDrafts } from '../packages/core/src/modules/drafts.ts'
import { enabledModules } from '../packages/core/src/modules/registry.ts'
import { REPLACEMENT_POINTS } from '../packages/core/src/overrides/points.ts'
import {
	AGENTS_BLOCK_MARKERS,
	allowBuildsSection,
	asReferenceDocument,
	assertBuildIgnoredByFormatter,
	assertBuildRejectsAstroConfigFields,
	assertBuildRejectsBadTheme,
	assertBuildRejectsDisabledModuleContent,
	assertBuildRejectsInlineModuleScript,
	assertBuildRejectsSlugCollision,
	assertBuildRejectsUnknownPoint,
	assertContactExport,
	assertContentCommands,
	assertCoreFilesSurviveFormatter,
	assertCoreOnlyClass,
	assertCoreVersionGate,
	assertDemoImages,
	assertDemoPages,
	assertDevReloadsLock,
	assertDraftPages,
	assertDraftSchemaRebuild,
	assertFactcheckCommands,
	assertImageCommands,
	assertInitSite,
	assertInitSiteEdits,
	assertInstall,
	assertInstallWritesContactWrappers,
	assertMdxComponentTypes,
	assertNoCourses,
	assertOneLocaleBuild,
	assertSiteEslint,
	assertSiteFiles,
	assertSiteFormatters,
	assertSiteGates,
	ASTRO_CONFIG_ERROR,
	ASTRO_CONFIG_FIELDS,
	ASTRO_RESTART_LOG,
	ASTRO_SETUP_FAILED_LOG,
	BAD_THEME_ERROR,
	BAD_THEME_TOKEN,
	type BinRunner,
	type BuildResult,
	BUILT_PROBE,
	closedMigrationConfig,
	CONTACT_BUNDLE_ARGS,
	CONTACT_PROBE,
	CONTACT_PROBE_TSCONFIG,
	CONTACT_WRAPPERS,
	CORE_ONLY_CLASS,
	CORE_VERSION_PROBE,
	coreWrittenFiles,
	defaultNotePage,
	type DemoAlbum,
	DEV_RELOAD_INVALID_KEY,
	DEV_RELOAD_INVALID_TITLE,
	DEV_RELOAD_NOTE,
	DEV_RELOAD_TITLE,
	type DevServerStarter,
	DISABLED_MODULE_CONTENT_ERROR,
	docsFiles,
	DRAFT_SCHEMA_PROBE,
	errataLog,
	ESLINT_PROBE,
	EXEC_BEFORE_APPROVAL_ARGS,
	expectedCorePages,
	expectedDemoPages,
	exportTargets,
	IGNORED_BUILDS,
	INIT_EDITS,
	INIT_SITE,
	initPnpmVersion,
	initSiteAddArgs,
	type InitSiteRunners,
	INLINE_CONFIG_RULE,
	INLINE_MODULE_ERROR,
	INLINE_MODULE_FILE,
	INLINE_MODULE_SCRIPT,
	INSTALLED_CONFIGS,
	INTERNAL_SPECIFIER,
	LEGAL_FILES,
	listedPages,
	loadDemoAlbums,
	loadFeaturedSlideCount,
	LOGO_MARK,
	MARKDOWN_PROBE,
	MDX_PROBE,
	MDX_PROBE_WRONG,
	MDX_TYPES_REFERENCE,
	MIGRATE_WP,
	migrateWpHelpProblems,
	migrationManifest,
	migrationPhaseProblems,
	type MigrationPhaseRuns,
	missingDocs,
	missingLegalFiles,
	ONE_LOCALE,
	ONE_LOCALE_NAME,
	openMigrationConfig,
	outArg,
	ownerEnv,
	packageExportProblems,
	packedFixtures,
	portableManifest,
	presetProblems,
	presetVerdicts,
	PRETTIER_PROBE,
	PRETTIER_PROBE_FORMATTED,
	RACE_ATTEMPTS,
	resolveFromSite,
	SITE_GATES_SCRIPT,
	SITE_LINT_PACKAGES,
	siteCoreBin,
	siteDevEnv,
	siteLintDevDependencies,
	type SiteManifest,
	type SiteRoutes,
	SLUG_COLLISION_ERROR,
	SLUG_COLLISION_PAGE,
	SUPPORTED_PNPM,
	supportedPnpmText,
	TRANSLATIONS_METRIC,
	UNKNOWN_POINT_ERROR,
	UNKNOWN_POINT_FILE,
	VERIFY_DEPS_SKIP,
	withNoteTitle,
	withOneLocale,
	withoutCoursesModule,
	WRONG_PROP_ERROR,
} from './build-demo-from-pack.ts'

const ALBUMS: DemoAlbum[] = [{ id: 'dunes', photoIds: ['dawn', 'dusk'] }]

const withDist = (files: Record<string, string>, check: (dist: string) => void) => {
	const dist = mkdtempSync(join(tmpdir(), 'demo-dist-'))
	try {
		for (const [file, content] of Object.entries(files)) {
			mkdirSync(dirname(join(dist, file)), { recursive: true })
			writeFileSync(join(dist, file), content)
		}
		check(dist)
	} finally {
		rmSync(dist, { recursive: true, force: true })
	}
}

const emptyPages = (pages: string[]): Record<string, string> =>
	Object.fromEntries(pages.map((page) => [page, '']))

describe('assertDemoPages', () => {
	it('passes when every expected page is built', () => {
		withDist(emptyPages(expectedDemoPages(['en', 'ru'], ALBUMS)), (dist) =>
			expect(() => assertDemoPages(dist, ['en', 'ru'], ALBUMS)).not.toThrow(),
		)
	})

	it('names the missing document pages', () => {
		const pages = expectedDemoPages(['en', 'ru'], ALBUMS).filter(
			(page) =>
				!page.startsWith('ru/privacy/') && page !== 'en/portfolio/dunes/dusk/index.html',
		)
		withDist(emptyPages(pages), (dist) =>
			expect(() => assertDemoPages(dist, ['en', 'ru'], ALBUMS)).toThrow(
				'dist lacks demo pages: ru/privacy/index.html, en/portfolio/dunes/dusk/index.html',
			),
		)
	})
})

describe('assertDraftPages', () => {
	const DRAFTS = [{ id: 'site-gear', segments: ['site-gear'] }]

	it("passes when each draft's segment is built in every locale", () => {
		withDist(emptyPages(['en/site-gear/index.html', 'ru/site-gear/index.html']), (dist) =>
			expect(() => assertDraftPages(dist, ['en', 'ru'], DRAFTS)).not.toThrow(),
		)
	})

	it('names the missing draft pages', () => {
		withDist(emptyPages(['en/site-gear/index.html']), (dist) =>
			expect(() => assertDraftPages(dist, ['en', 'ru'], DRAFTS)).toThrow(
				'dist lacks draft pages: ru/site-gear/index.html',
			),
		)
	})

	it('fails a site without drafts, whose draft pages it cannot check', () => {
		withDist({}, (dist) =>
			expect(() => assertDraftPages(dist, ['en'], [])).toThrow(
				'the demo has no draft page, so its pages go unchecked',
			),
		)
	})

	it('fails when the drafts expect no page', () => {
		withDist({}, (dist) => {
			expect(() =>
				assertDraftPages(dist, ['en'], [{ id: 'site-gear', segments: [] }]),
			).toThrow('the demo has no draft page, so its pages go unchecked')
			expect(() => assertDraftPages(dist, [], DRAFTS)).toThrow(
				'the demo has no draft page, so its pages go unchecked',
			)
		})
	})

	it('counts a directory named index.html as missing', () => {
		withDist(
			emptyPages(['en/site-gear/index.html', 'ru/site-gear/index.html/placeholder']),
			(dist) =>
				expect(() => assertDraftPages(dist, ['en', 'ru'], DRAFTS)).toThrow(
					'dist lacks draft pages: ru/site-gear/index.html',
				),
		)
	})
})

describe('assertDraftSchemaRebuild', () => {
	// a site whose draft has the probed schema line and one entry; the build renders the entry's name
	// as the draft's schema at the time of the build would, or keeps the first build's when `stale`
	const withDraftSite = (
		check: (site: string, build: () => BuildResult) => void,
		stale = false,
	) => {
		const site = mkdtempSync(join(tmpdir(), 'demo-draft-schema-'))
		const draftFile = join(site, DRAFT_SCHEMA_PROBE.draft)
		mkdirSync(dirname(draftFile), { recursive: true })
		writeFileSync(draftFile, `schema({\n${DRAFT_SCHEMA_PROBE.field}})\n`)
		mkdirSync(join(site, DRAFT_SCHEMA_PROBE.content), { recursive: true })
		writeFileSync(join(site, DRAFT_SCHEMA_PROBE.content, 'lens.yaml'), 'name: Wide 24 mm\n')
		let rendered: string | undefined
		const build = (): BuildResult => {
			const transformed = readFileSync(draftFile, 'utf8').includes(
				DRAFT_SCHEMA_PROBE.transformed,
			)
			rendered =
				stale && rendered !== undefined
					? rendered
					: transformed
						? 'WIDE 24 MM'
						: 'Wide 24 mm'
			const page = join(site, 'out', 'en', DRAFT_SCHEMA_PROBE.page)
			mkdirSync(dirname(page), { recursive: true })
			writeFileSync(page, `<li>${rendered}</li>`)
			return { status: 0, output: '' }
		}
		try {
			check(site, build)
			expect(readFileSync(draftFile, 'utf8')).toBe(
				`schema({\n${DRAFT_SCHEMA_PROBE.field}})\n`,
			)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	}

	it('passes when the rebuild renders the entries the edited schema parses', () => {
		withDraftSite((site, build) =>
			expect(() =>
				assertDraftSchemaRebuild(site, 'en', build, join(site, 'out')),
			).not.toThrow(),
		)
	})

	it('names the entries the rebuild keeps from the old schema, and restores the draft', () => {
		withDraftSite(
			(site, build) =>
				expect(() =>
					assertDraftSchemaRebuild(site, 'en', build, join(site, 'out')),
				).toThrow(
					'keeps entries parsed by the old schema of the draft after an edit of the schema alone: Wide 24 mm',
				),
			true,
		)
	})
})

describe('assertSiteFiles', () => {
	const ORIGIN = 'https://demo.example'
	const SITE = { origin: ORIGIN, content: { locales: ['en', 'ru'] } }
	const UNLISTED = [
		'/en/articles/secret/',
		'/ru/articles/secret/',
		'/en/portfolio/hidden/',
		'/ru/portfolio/hidden/',
		'/en/portfolio/hidden/dawn/',
		'/ru/portfolio/hidden/dawn/',
	]
	const ROUTES: SiteRoutes = {
		published: new Set(['/en/', '/ru/', '/status/', '/en/articles/tide/']),
		unlisted: new Set(UNLISTED),
		unlistedByKind: {
			article: UNLISTED.slice(0, 2),
			album: UNLISTED.slice(2, 4),
			photo: UNLISTED.slice(4),
		},
	}
	const urlset = (paths: string[]) =>
		`<urlset>${paths.map((path) => `<url><loc>${ORIGIN}${path}</loc></url>`).join('')}</urlset>`
	const files = (overrides: Record<string, string | undefined> = {}): Record<string, string> =>
		Object.fromEntries(
			Object.entries({
				'sitemap-index.xml': `<sitemapindex><sitemap><loc>${ORIGIN}/sitemap-0.xml</loc></sitemap></sitemapindex>`,
				'sitemap-0.xml': urlset(['/en/', '/ru/', '/en/articles/tide/']),
				'robots.txt': `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap-index.xml\n`,
				_redirects: '# legacy rules\n/ /en/ 301\n/old /en/ 301\n',
				'404.html': '',
				'en/404.html': '',
				'ru/404.html': '',
				...Object.fromEntries(UNLISTED.map((path) => [`${path.slice(1)}index.html`, ''])),
				...overrides,
			}).filter((entry): entry is [string, string] => entry[1] !== undefined),
		)
	const failure = (dist: string, routes = ROUTES): string => {
		try {
			assertSiteFiles(dist, SITE, routes)
		} catch (error) {
			return (error as Error).message
		}
		return ''
	}

	it('passes on a sitemap, robots.txt and _redirects that match the config and the routes', () => {
		withDist(files(), (dist) => expect(failure(dist)).toBe(''))
	})

	it('names an unlisted path in the sitemap and a published one it lost', () => {
		withDist(
			files({ 'sitemap-0.xml': urlset(['/en/', '/ru/', '/en/articles/secret/']) }),
			(dist) => {
				const message = failure(dist)
				expect(message).toContain('the sitemap lacks the published /en/articles/tide/')
				expect(message).toContain('the sitemap lists the unlisted /en/articles/secret/')
				expect(message).not.toContain('/status/')
			},
		)
	})

	it('requires an unlisted article, album and photo in every locale', () => {
		withDist(files(), (dist) => {
			const message = failure(dist, {
				...ROUTES,
				unlistedByKind: {
					article: [],
					album: ['/en/portfolio/hidden/'],
					photo: UNLISTED.slice(4),
				},
			})
			expect(message).toContain('the content has no unlisted article in en')
			expect(message).toContain('the content has no unlisted article in ru')
			expect(message).toContain('the content has no unlisted album in ru')
			expect(message).not.toContain('unlisted album in en')
			expect(message).not.toContain('unlisted photo')
		})
	})

	it('names an unlisted page that was not built', () => {
		withDist(files({ 'ru/portfolio/hidden/dawn/index.html': undefined }), (dist) =>
			expect(failure(dist)).toBe(
				'the site files of dist:\n  dist lacks the unlisted page /ru/portfolio/hidden/dawn/',
			),
		)
	})

	it('names /status/ and an unlisted path in the sitemap however its trailing slash is spelled', () => {
		withDist(
			files({
				'sitemap-0.xml': urlset([
					'/en/',
					'/ru/',
					'/en/articles/tide/',
					'/status',
					'/ru/portfolio/hidden',
					'/en/portfolio/hidden//',
				]),
			}),
			(dist) => {
				const message = failure(dist)
				expect(message).toContain('the sitemap lists /status/')
				expect(message).toContain('the sitemap lists the unlisted /ru/portfolio/hidden/')
				expect(message).toContain('the sitemap lists the unlisted /en/portfolio/hidden/')
			},
		)
	})

	it('names a not-found page in the sitemap and one missing from where Pages looks for it', () => {
		withDist(
			files({
				'sitemap-0.xml': urlset(['/en/', '/ru/', '/en/articles/tide/', '/404', '/ru/404/']),
				'en/404.html': undefined,
				'ru/404/index.html': '',
				'ru/404.html': undefined,
			}),
			(dist) => {
				const message = failure(dist)
				expect(message).toContain('the sitemap lists the not-found page /404/')
				expect(message).toContain('the sitemap lists the not-found page /ru/404/')
				expect(message).toContain('dist lacks the not-found page /en/404.html')
				expect(message).toContain('dist lacks the not-found page /ru/404.html')
				expect(message).not.toContain('dist lacks the not-found page /404.html')
			},
		)
	})

	it('names a sitemap of the index on another origin instead of reading the local file', () => {
		withDist(
			files({
				'sitemap-index.xml': `<sitemapindex><sitemap><loc>https://other.example/sitemap-0.xml</loc></sitemap></sitemapindex>`,
			}),
			(dist) =>
				expect(failure(dist)).toContain(
					`sitemap-index.xml names https://other.example/sitemap-0.xml, not on ${ORIGIN}`,
				),
		)
	})

	it('names both robots.txt causes: another origin and no sitemap index in dist', () => {
		withDist(
			files({
				'robots.txt': 'Sitemap: https://other.example/sitemap-index.xml\n',
				'sitemap-index.xml': undefined,
			}),
			(dist) => {
				const message = failure(dist)
				expect(message).toContain(
					`robots.txt has no "Sitemap: ${ORIGIN}/sitemap-index.xml"`,
				)
				expect(message).toContain('dist lacks sitemap-index.xml')
			},
		)
	})

	it('names a missing root rule in _redirects', () => {
		withDist(files({ _redirects: '/old /en/ 301\n' }), (dist) =>
			expect(failure(dist)).toContain(
				'_redirects needs one rule "/ /en/ 301" for /, has: none',
			),
		)
	})

	it('names every root rule when there are two or one points elsewhere', () => {
		withDist(files({ _redirects: '/ /en/ 301\n/ /ru/ 302\n' }), (dist) =>
			expect(failure(dist)).toContain('has: "/ /en/ 301", "/ /ru/ 302"'),
		)
		withDist(files({ _redirects: '/ /ru/ 301\n' }), (dist) =>
			expect(failure(dist)).toContain('has: "/ /ru/ 301"'),
		)
	})

	it('reports every mismatch in one error', () => {
		withDist(
			files({
				'sitemap-0.xml': urlset([
					'/en/',
					'/ru/',
					'/en/articles/tide/',
					'/en/articles/secret/',
				]),
				'robots.txt': undefined,
				_redirects: undefined,
			}),
			(dist) =>
				expect(failure(dist)).toBe(
					[
						'the site files of dist:',
						'the sitemap lists the unlisted /en/articles/secret/',
						'dist lacks robots.txt',
						'_redirects needs one rule "/ /en/ 301" for /, has: none',
					].join('\n  '),
				),
		)
	})
})

describe('expectedCorePages', () => {
	it('expects the home, portfolio, articles, courses and contacts of every locale, then rights, status and the not-found pages', () => {
		expect(expectedCorePages(['en', 'ru'])).toEqual([
			'en/index.html',
			'en/portfolio/index.html',
			'en/articles/index.html',
			'en/courses/index.html',
			'en/contacts/index.html',
			'ru/index.html',
			'ru/portfolio/index.html',
			'ru/articles/index.html',
			'ru/courses/index.html',
			'ru/contacts/index.html',
			'rights/index.html',
			'status/index.html',
			'404.html',
			'en/404.html',
			'ru/404.html',
		])
	})
})

describe('expectedDemoPages', () => {
	it('adds the documents, the albums and their photos of every locale to the core pages', () => {
		expect(expectedDemoPages(['en', 'ru'], ALBUMS)).toEqual([
			...expectedCorePages(['en', 'ru']),
			'en/privacy/index.html',
			'en/articles/reading-the-light/index.html',
			'en/courses/night-sky-workshop/index.html',
			'ru/privacy/index.html',
			'ru/articles/reading-the-light/index.html',
			'ru/courses/night-sky-workshop/index.html',
			'en/portfolio/dunes/index.html',
			'en/portfolio/dunes/dawn/index.html',
			'en/portfolio/dunes/dusk/index.html',
			'ru/portfolio/dunes/index.html',
			'ru/portfolio/dunes/dawn/index.html',
			'ru/portfolio/dunes/dusk/index.html',
		])
	})
})

describe('loadDemoAlbums', () => {
	it('reads the albums of the demo and their photos', () => {
		const albums = loadDemoAlbums('demo')
		expect(albums.length).toBeGreaterThan(0)
		for (const album of albums) expect(album.photoIds.length).toBeGreaterThan(0)
	})

	it('reads .yml albums too, with the id lacking either extension', () => {
		withDist(
			{
				'src/content/albums/dunes.yaml': 'photoIds: [dawn]\n',
				'src/content/albums/tides.yml': 'photoIds: [ebb]\n',
			},
			(site) =>
				expect(loadDemoAlbums(site)).toEqual([
					{ id: 'dunes', photoIds: ['dawn'] },
					{ id: 'tides', photoIds: ['ebb'] },
				]),
		)
	})
})

describe('assertDemoImages', () => {
	const picture = (url: string) =>
		`<picture><source type="image/avif" srcset="${url}.avif 200w"><source type="image/webp" srcset="${url}.webp 200w"><img src="${url}.webp"></picture>`
	const URL = '/media/dawn/200w-a'
	const SLIDE = '<div class="swiper-slide"></div>'
	const slider = (...slides: string[]) =>
		`<div class="swiper hero-swiper"><div class="swiper-wrapper">${SLIDE}${slides.join('')}</div></div>`
	const site = (overrides: Record<string, string> = {}): Record<string, string> => {
		const pages = ['en', 'ru'].flatMap((locale) =>
			['dunes/', 'dunes/dawn/', 'dunes/dusk/'].map(
				(page) => `${locale}/portfolio/${page}index.html`,
			),
		)
		return {
			...Object.fromEntries(pages.map((page) => [page, picture(URL)])),
			'en/index.html': slider(`<div class="swiper-slide">${picture(URL)}</div>`),
			'ru/index.html': slider(SLIDE),
			[`${URL.slice(1)}.avif`]: '',
			[`${URL.slice(1)}.webp`]: '',
			...overrides,
		}
	}

	it('passes when every page has its picture and every image is built', () => {
		withDist(site(), (dist) =>
			expect(() => assertDemoImages(dist, ['en', 'ru'], ALBUMS, 2)).not.toThrow(),
		)
	})

	it('names a page without a picture, a fallback home page and a missing image', () => {
		const files = site({
			'ru/portfolio/dunes/dusk/index.html': '<img src="/media/dusk/200w-b.webp">',
			'ru/index.html': '<nav class="home-fallback"></nav>',
		})
		withDist(files, (dist) => {
			let message = ''
			try {
				assertDemoImages(dist, ['en', 'ru'], ALBUMS, 2)
			} catch (error) {
				message = (error as Error).message
			}
			expect(message).toContain('ru/portfolio/dunes/dusk/index.html has no <picture>')
			expect(message).toContain(
				'ru/portfolio/dunes/dusk/index.html lacks <source type="image/avif" srcset="/media/',
			)
			expect(message).toContain('ru/index.html shows the fallback home page')
			expect(message).toContain('dist lacks images: /media/dusk/200w-b.webp')
		})
	})

	it('names a home page whose slider lacks the featured slides', () => {
		withDist(site({ 'ru/index.html': slider() }), (dist) =>
			expect(() => assertDemoImages(dist, ['en', 'ru'], ALBUMS, 2)).toThrow(
				'ru/index.html renders 1 slides, featured/home.yaml has 2',
			),
		)
		const empty = '<div class="swiper hero-swiper"><div class="swiper-wrapper"></div></div>'
		withDist(site({ 'en/index.html': empty }), (dist) =>
			expect(() => assertDemoImages(dist, ['en', 'ru'], ALBUMS, 2)).toThrow(
				'en/index.html renders 0 slides, featured/home.yaml has 2',
			),
		)
	})
})

describe('assertCoreOnlyClass', () => {
	// the sources a site and the core feed to Tailwind, without the tests and fixtures the package
	// leaves out
	const sources = (directory: string): string[] =>
		readdirSync(directory, { recursive: true, encoding: 'utf8' })
			.filter(
				(file) =>
					/\.(?:astro|tsx?|css|mdx?|ya?ml)$/.test(file) &&
					!/\.test\.tsx?$|__fixtures__/.test(file),
			)
			.map((file) => readFileSync(join(directory, file), 'utf8'))

	it('names a class the core uses and the demo does not', () => {
		const pattern = new RegExp(`(?<![\\w-])${CORE_ONLY_CLASS}(?![\\w-])`)
		expect(sources('packages/core/src').some((text) => pattern.test(text))).toBe(true)
		expect(sources('demo/src').some((text) => pattern.test(text))).toBe(false)
	})

	it('passes when the CSS has the rule and fails without it', () => {
		const rule = `.${CORE_ONLY_CLASS}{color:var(--color-menulink)}`
		withDist({ '_astro/shell.css': `.a{}${rule}` }, (dist) =>
			expect(() => assertCoreOnlyClass(dist)).not.toThrow(),
		)
		// a longer class or the name in the markup is not the rule
		const longer = `.${CORE_ONLY_CLASS}-hover{color:var(--color-menulink-hover)}`
		withDist({ '_astro/shell.css': longer, 'index.html': rule }, (dist) =>
			expect(() => assertCoreOnlyClass(dist)).toThrow(
				`the CSS of dist/_astro lacks .${CORE_ONLY_CLASS}`,
			),
		)
	})

	it('takes the class only as a selector of a rule, never in a comment or a string', () => {
		withDist({ '_astro/shell.css': `.a,.${CORE_ONLY_CLASS}:hover{color:red}` }, (dist) =>
			expect(() => assertCoreOnlyClass(dist)).not.toThrow(),
		)
		for (const css of [
			`/* .${CORE_ONLY_CLASS}{color:red} */.a{}`,
			`.a{content:".${CORE_ONLY_CLASS}{"}`,
			`.a{color:red}.${CORE_ONLY_CLASS}`,
		])
			withDist({ '_astro/shell.css': css }, (dist) =>
				expect(() => assertCoreOnlyClass(dist), css).toThrow(
					`the CSS of dist/_astro lacks .${CORE_ONLY_CLASS}`,
				),
			)
	})
})

describe('assertBuildRejectsBadTheme', () => {
	const THEME = ':root {\n\t--color-accent: #fff;\n}\n'
	const withSite = (check: (site: string, theme: string) => void) =>
		withDist({ 'src/theme/theme.css': THEME }, (site) =>
			check(site, join(site, 'src', 'theme', 'theme.css')),
		)

	it('passes when the build fails naming the token, and restores the theme', () => {
		withSite((site, theme) => {
			let built = ''
			assertBuildRejectsBadTheme(site, () => {
				built = readFileSync(theme, 'utf8')
				return { status: 1, output: `[ERROR]\n  ${BAD_THEME_ERROR}\n` }
			})
			expect(built).toContain(`${BAD_THEME_TOKEN}: red;`)
			expect(readFileSync(theme, 'utf8')).toBe(THEME)
		})
	})

	it('fails when the build passes or fails for another reason', () => {
		withSite((site, theme) => {
			expect(() =>
				assertBuildRejectsBadTheme(site, () => ({ status: 0, output: '' })),
			).toThrow(`the packed demo built with ${BAD_THEME_TOKEN} in its theme`)
			expect(() =>
				assertBuildRejectsBadTheme(site, () => ({ status: 1, output: 'out of memory' })),
			).toThrow(`failed without "${BAD_THEME_ERROR}"`)
			expect(readFileSync(theme, 'utf8')).toBe(THEME)
		})
	})

	it('restores the theme when the build throws', () => {
		withSite((site, theme) => {
			expect(() =>
				assertBuildRejectsBadTheme(site, () => {
					throw new Error('spawn failed')
				}),
			).toThrow('spawn failed')
			expect(readFileSync(theme, 'utf8')).toBe(THEME)
		})
	})
})

describe('assertBuildRejectsUnknownPoint', () => {
	const LOGO = '<b>mark</b>\n'
	const withSite = (check: (site: string) => void) =>
		withDist({ 'src/overrides/logo.astro': LOGO }, check)

	it('expects the message the core gives for its own points', () => {
		expect(UNKNOWN_POINT_ERROR).toContain(`known: ${REPLACEMENT_POINTS.join(', ')}`)
	})

	it('passes when the build fails naming the file, and removes the file', () => {
		withSite((site) => {
			let present = false
			assertBuildRejectsUnknownPoint(site, () => {
				present = existsSync(join(site, UNKNOWN_POINT_FILE))
				return { status: 1, output: `[ERROR]\n  ${UNKNOWN_POINT_ERROR}\n` }
			})
			expect(present).toBe(true)
			expect(existsSync(join(site, UNKNOWN_POINT_FILE))).toBe(false)
			expect(readFileSync(join(site, 'src/overrides/logo.astro'), 'utf8')).toBe(LOGO)
		})
	})

	it('fails when the build passes or fails for another reason, or the file exists', () => {
		withSite((site) => {
			expect(() =>
				assertBuildRejectsUnknownPoint(site, () => ({ status: 0, output: '' })),
			).toThrow(`the packed demo built with ${UNKNOWN_POINT_FILE}, an unknown point`)
			expect(() =>
				assertBuildRejectsUnknownPoint(site, () => ({
					status: 1,
					output: 'out of memory',
				})),
			).toThrow(`failed without "${UNKNOWN_POINT_ERROR}"`)
			expect(existsSync(join(site, UNKNOWN_POINT_FILE))).toBe(false)
			writeFileSync(join(site, UNKNOWN_POINT_FILE), '')
			expect(() =>
				assertBuildRejectsUnknownPoint(site, () => ({ status: 1, output: '' })),
			).toThrow('already exists')
		})
	})

	it('removes the file when the build throws', () => {
		withSite((site) => {
			expect(() =>
				assertBuildRejectsUnknownPoint(site, () => {
					throw new Error('spawn failed')
				}),
			).toThrow('spawn failed')
			expect(existsSync(join(site, UNKNOWN_POINT_FILE))).toBe(false)
		})
	})
})

describe('assertBuildRejectsAstroConfigFields', () => {
	const CONFIG = readFileSync('demo/astro.config.mjs', 'utf8')
	const withSite = (check: (site: string, config: string) => void) =>
		withDist({ 'astro.config.mjs': CONFIG }, (site) =>
			check(site, join(site, 'astro.config.mjs')),
		)

	it("builds the demo's config with site and i18n, then restores it", () => {
		withSite((site, config) => {
			let built = ''
			assertBuildRejectsAstroConfigFields(site, () => {
				built = readFileSync(config, 'utf8')
				return { status: 1, output: `[AstroIntegrationError]\n${ASTRO_CONFIG_ERROR}\n` }
			})
			expect(built).toContain(ASTRO_CONFIG_FIELDS)
			expect(built).toContain('integrations: [astrumScena()]')
			expect(readFileSync(config, 'utf8')).toBe(CONFIG)
		})
	})

	it('fails when the build passes or fails for another reason, and restores the config', () => {
		withSite((site, config) => {
			expect(() =>
				assertBuildRejectsAstroConfigFields(site, () => ({ status: 0, output: '' })),
			).toThrow('built with site and i18n in its astro.config')
			expect(() =>
				assertBuildRejectsAstroConfigFields(site, () => ({ status: 1, output: 'oom' })),
			).toThrow(`failed without "${ASTRO_CONFIG_ERROR}"`)
			expect(() =>
				assertBuildRejectsAstroConfigFields(site, () => {
					throw new Error('spawn failed')
				}),
			).toThrow('spawn failed')
			expect(readFileSync(config, 'utf8')).toBe(CONFIG)
			writeFileSync(config, 'export default {}\n')
			expect(() =>
				assertBuildRejectsAstroConfigFields(site, () => ({ status: 1, output: '' })),
			).toThrow('has no integrations: [astrumScena()],')
		})
	})
})

describe('assertBuildRejectsInlineModuleScript', () => {
	const LOGO = '<b>mark</b>\n'
	const LOGO_PAGES = ['en/about/index.html', 'rights/index.html']
	const withSite = (check: (site: string, logo: string, dist: string) => void) =>
		withDist(
			{
				[INLINE_MODULE_FILE]: LOGO,
				'dist/en/index.html': '<main>home</main>',
				...Object.fromEntries(
					LOGO_PAGES.map((page) => [`dist/${page}`, `<span ${LOGO_MARK}">`]),
				),
			},
			(site) => check(site, join(site, INLINE_MODULE_FILE), join(site, 'dist')),
		)
	const named = (pages: readonly string[]) =>
		`${INLINE_MODULE_ERROR}: … by src:\n  ${pages.join('\n  ')}\n`

	it('builds with the script in the logo, then restores it', () => {
		withSite((site, logo, dist) => {
			let built = ''
			assertBuildRejectsInlineModuleScript(site, dist, () => {
				built = readFileSync(logo, 'utf8')
				return { status: 1, output: named(LOGO_PAGES) }
			})
			expect(built).toBe(`${LOGO}${INLINE_MODULE_SCRIPT}`)
			expect(readFileSync(logo, 'utf8')).toBe(LOGO)
		})
	})

	it('fails when the build passes, fails for another reason or leaves a logo page unnamed', () => {
		withSite((site, logo, dist) => {
			expect(() =>
				assertBuildRejectsInlineModuleScript(site, dist, () => ({ status: 0, output: '' })),
			).toThrow(`built with an inline module script in ${INLINE_MODULE_FILE}`)
			expect(() =>
				assertBuildRejectsInlineModuleScript(site, dist, () => ({
					status: 1,
					output: 'oom',
				})),
			).toThrow(`failed without "${INLINE_MODULE_ERROR}"`)
			expect(() =>
				assertBuildRejectsInlineModuleScript(site, dist, () => ({
					status: 1,
					output: named(LOGO_PAGES.slice(1)),
				})),
			).toThrow(`did not name:\n  ${LOGO_PAGES[0]}`)
			expect(readFileSync(logo, 'utf8')).toBe(LOGO)
		})
	})

	it('compares whole listed paths, not a prefix of a line', () => {
		withSite((site, _logo, dist) => {
			const output = `${named(LOGO_PAGES.map((page) => `${page}.bak`))}`
			expect(() =>
				assertBuildRejectsInlineModuleScript(site, dist, () => ({ status: 1, output })),
			).toThrow(`did not name:\n  ${LOGO_PAGES.join('\n  ')}`)
		})
	})

	it('reads the listed pages up to the first line that is not one', () => {
		expect([
			...listedPages(`x\n${named(LOGO_PAGES)}  at stack (file.js:1)\n  other/index.html`),
		]).toEqual(LOGO_PAGES)
	})

	it('refuses a clean build where no page renders the logo', () => {
		withSite((site, _logo, dist) => {
			for (const page of LOGO_PAGES) rmSync(join(dist, page))
			expect(() =>
				assertBuildRejectsInlineModuleScript(site, dist, () => ({ status: 1, output: '' })),
			).toThrow(`renders ${LOGO_MARK}`)
		})
	})
})

describe('loadFeaturedSlideCount', () => {
	it('counts the slides of the demo home page', () => {
		expect(loadFeaturedSlideCount('demo')).toBe(4)
	})
})

describe('allowBuildsSection', () => {
	it('copies only the allowBuilds block of the workspace file', () => {
		const yaml =
			'packages:\n    - demo\nallowBuilds:\n    esbuild: true\n    sharp: true\nother: 1\n'
		expect(allowBuildsSection(yaml)).toBe('allowBuilds:\n    esbuild: true\n    sharp: true\n')
	})

	it("gives the skeleton of init the repository's allowBuilds", () => {
		expect(
			allowBuildsSection(
				readFileSync(join('packages/core', TEMPLATE_DIR, WORKSPACE_FILE), 'utf8'),
			),
		).toBe(allowBuildsSection(readFileSync('pnpm-workspace.yaml', 'utf8')))
	})

	it('reads the real pnpm-workspace.yaml and fails without the block', () => {
		expect(allowBuildsSection(readFileSync('pnpm-workspace.yaml', 'utf8'))).toMatch(
			/^allowBuilds:\n/,
		)
		expect(() => allowBuildsSection('packages:\n    - demo\n')).toThrow('allowBuilds')
	})
})

describe('outArg', () => {
	it('keeps the temp-dir build without --out', () => {
		expect(outArg(['node', 'build-demo-from-pack.ts', '--keep'])).toBeUndefined()
	})

	it('resolves the lasting directory against cwd', () => {
		expect(outArg(['node', 'build-demo-from-pack.ts', '--out', '.cache/demo'])).toBe(
			resolve('.cache/demo'),
		)
	})

	it('fails on --out without a directory', () => {
		for (const argv of [['--out'], ['--out', '--keep']])
			expect(() => outArg(argv)).toThrow('--out needs a directory')
	})
})

describe('initPnpmVersion', () => {
	const ROOT_PNPM = 'pnpm@12.29.0'

	it("takes the repository's pnpm without --init-pnpm", () =>
		expect(initPnpmVersion(['node', 'build-demo-from-pack.ts'], ROOT_PNPM)).toBe('12.29.0'))

	it('takes the version --init-pnpm names', () =>
		expect(initPnpmVersion(['--init-pnpm', '11.29.1', '--keep'], ROOT_PNPM)).toBe('11.29.1'))

	it('supports pnpm 11 from 11.28.0, and 12', () => {
		expect(SUPPORTED_PNPM).toEqual({ majors: [11, 12], floor: '11.28.0' })
		expect(supportedPnpmText()).toBe('pnpm 11.28 or later, or 12')
		for (const version of ['11.28.0', '11.28.13', '12.0.0'])
			expect(initPnpmVersion(['--init-pnpm', version], ROOT_PNPM)).toBe(version)
	})

	it('fails on a version the core does not support, naming it', () => {
		for (const version of ['11.27.1', '11.14.0', '10.33.0', '13.0.0'])
			expect(() => initPnpmVersion(['--init-pnpm', version], ROOT_PNPM)).toThrow(
				`pnpm ${version} is not supported`,
			)
		expect(() => initPnpmVersion([], 'pnpm@11.9.0')).toThrow('pnpm 11.9.0 is not supported')
	})

	it('fails on --init-pnpm without a version x.y.z', () => {
		expect(() => initPnpmVersion(['--init-pnpm'], ROOT_PNPM)).toThrow(
			'--init-pnpm needs a pnpm version',
		)
		expect(() => initPnpmVersion(['--init-pnpm', '12'], ROOT_PNPM)).toThrow(
			'needs a version x.y.z of pnpm, not 12',
		)
	})
})

describe('packed package exports', () => {
	const NAME = '@picasso-ai/astrum-scena'
	const EXPORTS = {
		'.': { types: './dist/index.d.ts', default: './dist/index.js' },
		'./collections': { types: './dist/collections.d.ts', default: './dist/collections.js' },
	}
	const SHIPPED = [
		'dist/index.d.ts',
		'dist/index.js',
		'dist/collections.d.ts',
		'dist/collections.js',
		'src/index.ts',
	]
	// a site with the package installed under node_modules, as the tarball install leaves it
	const withPackage = <T>(
		exports: Record<string, unknown>,
		files: Record<string, string>,
		check: (site: string, packageDir: string, manifest: CoreManifest) => T,
	): T => {
		const site = realpathSync(mkdtempSync(join(tmpdir(), 'packed-exports-')))
		try {
			const packageDir = join(site, 'node_modules', ...NAME.split('/'))
			const manifest: CoreManifest = { name: NAME, exports }
			for (const [file, content] of Object.entries(files)) {
				mkdirSync(dirname(join(packageDir, file)), { recursive: true })
				writeFileSync(join(packageDir, file), content)
			}
			writeFileSync(
				join(packageDir, 'package.json'),
				JSON.stringify({ ...manifest, type: 'module' }),
			)
			return check(site, packageDir, manifest)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	}
	const SPECIFIERS = (manifest: CoreManifest) => [
		...declaredSpecifiers(manifest),
		INTERNAL_SPECIFIER,
	]
	const problemsOf = (
		exports: Record<string, unknown>,
		files = Object.fromEntries(SHIPPED.map((file) => [file, ''])),
	): string[] =>
		withPackage(exports, files, (site, packageDir, manifest) =>
			packageExportProblems(
				packageDir,
				manifest,
				resolveFromSite(site, SPECIFIERS(manifest)),
			),
		)

	it('lists every target under every condition', () => {
		expect(exportTargets(EXPORTS)).toEqual([
			'./dist/index.d.ts',
			'./dist/index.js',
			'./dist/collections.d.ts',
			'./dist/collections.js',
		])
	})

	it('passes when every entry point resolves to a shipped file and internals are refused', () => {
		expect(problemsOf(EXPORTS)).toEqual([])
	})

	it('fails on an entry point added to exports without its dist file', () => {
		const problems = problemsOf({
			...EXPORTS,
			'./x': { types: './dist/x.d.ts', default: './dist/x.js' },
		})
		expect(problems).toContain('exports target ./dist/x.js is not a file in the package')
		expect(problems).toContain('exports target ./dist/x.d.ts is not a file in the package')
		expect(
			problems.some((problem) => problem.startsWith(`${NAME}/x resolves to a missing file`)),
		).toBe(true)
	})

	it('passes a types-only entry point whose declaration file ships, and fails one without it', () => {
		const exports = { ...EXPORTS, './mdx': { types: './src/mdx.d.ts' } }
		const shipped = Object.fromEntries([...SHIPPED, 'src/mdx.d.ts'].map((file) => [file, '']))
		expect(problemsOf(exports, shipped)).toEqual([])
		expect(problemsOf(exports)).toEqual([
			'exports target ./src/mdx.d.ts is not a file in the package',
		])
	})

	it('fails when exports let the internal source resolve', () => {
		const problems = problemsOf({ ...EXPORTS, './src/index.ts': './src/index.ts' })
		expect(problems).toHaveLength(1)
		expect(problems[0]).toMatch(
			`${INTERNAL_SPECIFIER} must fail with ERR_PACKAGE_PATH_NOT_EXPORTED`,
		)
	})

	it('fails on an exports target that is a directory', () => {
		const problems = problemsOf(
			{ ...EXPORTS, './dir': './dist/dir' },
			Object.fromEntries([...SHIPPED, 'dist/dir/inner.js'].map((file) => [file, ''])),
		)
		expect(problems).toContain('exports target ./dist/dir is not a file in the package')
		expect(
			problems.some((problem) =>
				problem.startsWith(`${NAME}/dir resolves to a missing file`),
			),
		).toBe(true)
	})

	// a stand-in for the packed `./eslint` entry point, built on the given import regex
	const presetCheck = (regex: string) => {
		const exports = { ...EXPORTS, './eslint': './dist/eslint.js' }
		const preset = `export const deepImportRules = () => ({ patterns: [{ regex: ${JSON.stringify(regex)}, caseSensitive: true }] })\n`
		return withPackage(
			exports,
			{
				...Object.fromEntries(SHIPPED.map((file) => [file, ''])),
				'dist/eslint.js': preset,
			},
			(site, _packageDir, manifest) =>
				presetProblems(manifest, presetVerdicts(site, SPECIFIERS(manifest))),
		)
	}

	it('passes when the installed preset allows every entry point and restricts internals', () => {
		expect(presetCheck(`^${NAME}/(?!(collections|eslint)$)`)).toEqual([])
	})

	it('fails when the installed preset restricts a declared entry point', () => {
		expect(presetCheck(`^${NAME}(/|$)`)).toEqual([
			`the installed ${NAME}/eslint preset does not allow ${NAME}`,
			`the installed ${NAME}/eslint preset does not allow ${NAME}/collections`,
			`the installed ${NAME}/eslint preset does not allow ${NAME}/eslint`,
		])
	})

	it('fails when the installed preset lets an internal path through', () => {
		expect(presetCheck('^never$')).toEqual([
			`the installed ${NAME}/eslint preset does not restrict ${INTERNAL_SPECIFIER}`,
		])
	})
})

const withDemoCopy = (check: (site: string) => void) => {
	const work = mkdtempSync(join(tmpdir(), 'demo-copy-'))
	const site = join(work, 'site')
	try {
		cpSync('demo', site, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		check(site)
	} finally {
		rmSync(work, { recursive: true, force: true })
	}
}

const snapshot = (site: string) =>
	readdirSync(site, { recursive: true, encoding: 'utf8' })
		.sort()
		.map((file) => {
			const path = join(site, file)
			return existsSync(path) && !statSync(path).isDirectory()
				? `${file}\n${readFileSync(path, 'utf8')}`
				: file
		})
		.join('\n')

describe('the demo without the courses module', () => {
	const COURSES = join('src', 'content', 'courses')

	it('runs the build on a site without the module, its targets and, unless kept, its content', () => {
		withDemoCopy((site) => {
			const before = snapshot(site)
			for (const keepContent of [true, false]) {
				withoutCoursesModule(site, { keepContent }, () => {
					const config = loadSiteConfig(site)
					expect(config.modules).toEqual({})
					expect(config.menu.items.map((item) => item.segment)).not.toContain('courses')
					expect(existsSync(join(site, COURSES))).toBe(keepContent)
					expect(
						readFileSync(
							join(site, 'src', 'content', 'pages', 'blocks.en.mdx'),
							'utf8',
						),
					).not.toContain('kind: course')
					expect(
						readFileSync(
							join(site, 'src', 'content', 'articles', 'reading-the-light.en.mdx'),
							'utf8',
						),
					).not.toContain('kind: course')
					for (const locale of ['en', 'ru'])
						expect(
							readFileSync(join(site, 'src', 'i18n', `${locale}.yaml`), 'utf8'),
						).not.toMatch(/^courses\./m)
				})
				expect(snapshot(site)).toBe(before)
			}
		})
	})

	it("keeps the site's taxonomy in the one-locale config, a dimension's label in its locale", () => {
		withDemoCopy((site) => {
			const { taxonomy } = loadSiteConfig(site).content
			expect(Object.keys(taxonomy.dimensions)).not.toEqual([])
			withOneLocale(site, [], () => {
				expect(loadSiteConfig(site).content.taxonomy).toEqual({
					...taxonomy,
					dimensions: Object.fromEntries(
						Object.entries(taxonomy.dimensions).map(([id, dimension]) => [
							id,
							{ ...dimension, label: { [ONE_LOCALE]: dimension.label.ru } },
						]),
					),
				})
			})
		})
	})

	it('restores the site when the build throws', () => {
		withDemoCopy((site) => {
			const before = snapshot(site)
			expect(() =>
				withoutCoursesModule(site, { keepContent: false }, () => {
					throw new Error('spawn failed')
				}),
			).toThrow('spawn failed')
			expect(snapshot(site)).toBe(before)
		})
	})

	it('expects the build with the content of the disabled module to fail naming it', () => {
		withDemoCopy((site) => {
			expect(() =>
				assertBuildRejectsDisabledModuleContent(site, () => ({
					status: 1,
					output: `[ERROR] ${DISABLED_MODULE_CONTENT_ERROR}\n`,
				})),
			).not.toThrow()
			expect(() =>
				assertBuildRejectsDisabledModuleContent(site, () => ({ status: 0, output: '' })),
			).toThrow('the packed demo built with course content while the module was disabled')
			expect(() =>
				assertBuildRejectsDisabledModuleContent(site, () => ({
					status: 1,
					output: 'out of memory',
				})),
			).toThrow(`failed without "${DISABLED_MODULE_CONTENT_ERROR}"`)
		})
	})

	it('finds a course page or a course URL of the sitemap in the build', () => {
		withDist({ 'en/index.html': '', 'sitemap-0.xml': '<loc>/en/</loc>' }, (dist) =>
			expect(() => assertNoCourses(dist, ['en', 'ru'])).not.toThrow(),
		)
		withDist(
			{
				'ru/courses/index.html': '',
				'sitemap-0.xml': '<loc>https://demo.example.com/en/courses/</loc>',
			},
			(dist) =>
				expect(() => assertNoCourses(dist, ['en', 'ru'])).toThrow(
					'dist has ru/courses/\n  sitemap-0.xml lists a /courses/ URL',
				),
		)
	})
})

describe('the demo with one locale', () => {
	const files = (site: string) => readdirSync(site, { recursive: true, encoding: 'utf8' })
	const SOURCE = 'ru'

	it('has a locale the core ships no dictionary for', () => {
		expect(Object.keys(CORE_DICTIONARIES)).not.toContain(ONE_LOCALE)
	})

	it('keeps the Russian under its locale in the config, the YAML content and the documents', async () => {
		const drafts = await loadDrafts('demo')
		withDemoCopy((site) => {
			const { locales } = loadSiteSection(site, 'content')
			const before = snapshot(site)
			const russian = readFileSync(join(site, 'src/content/legal/rights.ru.md'), 'utf8')
			withOneLocale(site, drafts, () => {
				const config = loadSiteConfig(site)
				expect(config.content.locales).toEqual([ONE_LOCALE])
				expect(config.content.referenceLocale).toBe(ONE_LOCALE)
				// the catalog also keeps the language of the service pages
				expect(Object.keys(config.content.catalog)).toEqual([
					ONE_LOCALE,
					SERVICE_COPY_LOCALE,
				])
				expect(config.content.catalog[ONE_LOCALE]).toEqual(
					loadSiteSection('demo', 'content').catalog[SOURCE],
				)
				expect(config.identity.title).toEqual({
					[ONE_LOCALE]: loadSiteConfig('demo').identity.title[SOURCE],
				})
				const tags = readFileSync(join(site, 'src/content/config/tags.yaml'), 'utf8')
				expect(tags).toMatch(new RegExp(`^\\s*${ONE_LOCALE}:`, 'm'))
				for (const locale of locales) {
					expect(JSON.stringify({ ...config, content: undefined })).not.toContain(
						`"${locale}":`,
					)
					expect(tags).not.toMatch(new RegExp(`^\\s*${locale}:`, 'm'))
					expect(files(site).filter((file) => file.includes(`.${locale}.md`))).toEqual([])
					expect(existsSync(join(site, 'src/i18n', `${locale}.yaml`))).toBe(false)
				}
				expect(
					readFileSync(join(site, `src/content/legal/rights.${ONE_LOCALE}.md`), 'utf8'),
				).toBe(russian)
				// the reference fields come from the English, the marker of a translation goes
				const article = readFileSync(
					join(site, `src/content/articles/after-the-shoot.${ONE_LOCALE}.mdx`),
					'utf8',
				)
				expect(article).toContain(`locale: ${ONE_LOCALE}\n`)
				expect(article).toContain('publishedAt:')
				expect(article).not.toContain('translatedFromDigest')
				// every key a page reads is in the German dictionary: the core's, the modules', the
				// drafts' and the name of the language
				const dictionaries = loadDictionaries(
					site,
					[ONE_LOCALE],
					[...enabledModules(config), ...drafts],
				)
				expect(dictionaries[ONE_LOCALE]?.[`language.${ONE_LOCALE}`]).toBe(ONE_LOCALE_NAME)
				expect(dictionaries[ONE_LOCALE]?.['footer.quote']).toBe(
					(
						parseYaml(readFileSync('demo/src/i18n/ru.yaml', 'utf8')) as Record<
							string,
							string
						>
					)['footer.quote'],
				)
			})
			expect(snapshot(site)).toBe(before)
		})
	})

	it('restores the site when the build throws', () => {
		withDemoCopy((site) => {
			const before = snapshot(site)
			expect(() =>
				withOneLocale(site, [], () => {
					throw new Error('spawn failed')
				}),
			).toThrow('spawn failed')
			expect(snapshot(site)).toBe(before)
		})
	})

	const GEAR = [{ id: 'site-gear', segments: ['site-gear'] }]
	const gearPage = `${ONE_LOCALE}/site-gear/index.html`

	it('requires the page of every draft in its locale', () => {
		withDemoCopy((site) => {
			const pages = expectedDemoPages([ONE_LOCALE], loadDemoAlbums(site))
			const built = {
				...emptyPages(pages),
				'rights/index.html': `<h2>${ONE_LOCALE_NAME}</h2>`,
			}
			withDist({ ...built, [gearPage]: '' }, (dist) =>
				expect(() => assertOneLocaleBuild(dist, site, GEAR)).not.toThrow(),
			)
			withDist(built, (dist) =>
				expect(() => assertOneLocaleBuild(dist, site, GEAR)).toThrow(
					`dist lacks draft pages: ${gearPage}`,
				),
			)
		})
	})

	it('finds an hreflang, a locale of the demo, the translation metric, a missing page or a missing language name in the build', () => {
		withDemoCopy((site) => {
			const { locales } = loadSiteSection(site, 'content')
			const pages = expectedDemoPages([ONE_LOCALE], loadDemoAlbums(site))
			const status = 'status/index.html'
			const rights = 'rights/index.html'
			withDist(
				{
					...emptyPages([...pages, gearPage]),
					[status]: '<span class="site-status__metric-value">',
					[rights]: `<h2>${ONE_LOCALE_NAME}</h2>`,
				},
				(dist) => expect(() => assertOneLocaleBuild(dist, site, GEAR)).not.toThrow(),
			)
			withDist(
				{
					...emptyPages(
						pages.filter((page) => page !== `${ONE_LOCALE}/privacy/index.html`),
					),
					[`${ONE_LOCALE}/index.html`]: `<link rel="alternate" hreflang="${ONE_LOCALE}" href="/${ONE_LOCALE}/">`,
					[`${locales[0]}/index.html`]: '',
					[status]: `<span class="${TRANSLATIONS_METRIC}">`,
					[rights]: '<h2>language.de</h2>',
					[gearPage]: '',
				},
				(dist) =>
					expect(() => assertOneLocaleBuild(dist, site, GEAR)).toThrow(
						[
							'the packed demo with one locale:',
							`dist lacks ${ONE_LOCALE}/privacy/index.html`,
							`dist has ${locales[0]}/`,
							`${ONE_LOCALE}/index.html has an hreflang attribute`,
							`status/index.html shows ${TRANSLATIONS_METRIC}`,
							`rights/index.html does not name the language "${ONE_LOCALE_NAME}"`,
						].join('\n  '),
					),
			)
		})
	})
})

describe('asReferenceDocument', () => {
	it("lays the translation's fields over the reference's, with its locale and without the marker", () => {
		expect(
			asReferenceDocument(
				'---\nlocale: ru\ntitle: Т\ntranslatedFromDigest: abc\n---\n\nТекст\n',
				'---\nlocale: en\ntitle: T\npublishedAt: 2026-11-20\n---\n\nText\n',
				'de',
			),
		).toBe('---\nlocale: de\ntitle: Т\npublishedAt: 2026-11-20\n---\n\nТекст\n')
	})

	it('keeps a document without a locale field or a reference as it is', () => {
		expect(asReferenceDocument('---\ntitle: Т\n---\nТекст\n', undefined, 'de')).toBe(
			'---\ntitle: Т\n---\nТекст\n',
		)
	})
})

describe('assertBuildRejectsSlugCollision', () => {
	const withSite = (check: (site: string, pages: string) => void) =>
		withDist(
			{
				'site.lock.yaml': readFileSync('demo/site.lock.yaml', 'utf8'),
				'src/content/pages/privacy.en.mdx': 'privacy\n',
			},
			(site) => check(site, join(site, 'src', 'content', 'pages')),
		)
	const pageFiles = (pages: string) =>
		readdirSync(pages).filter((file) => file.startsWith(SLUG_COLLISION_PAGE))

	it('expects the message of the collision gate for the courses segment', () => {
		expect(
			slugCollisions([{ id: SLUG_COLLISION_PAGE, slug: 'courses' }], [coursesModule]),
		).toEqual([SLUG_COLLISION_ERROR])
	})

	it('builds with the page in every demo locale, then removes it', () => {
		withSite((site, pages) => {
			let written: string[] = []
			let text = ''
			assertBuildRejectsSlugCollision(site, () => {
				written = pageFiles(pages).sort()
				text = readFileSync(join(pages, written[0]!), 'utf8')
				return { status: 1, output: `[ERROR] ${SLUG_COLLISION_ERROR}\n` }
			})
			expect(written).toEqual(
				loadSiteSection('demo', 'content')
					.locales.map((locale) => `${SLUG_COLLISION_PAGE}.${locale}.md`)
					.sort(),
			)
			expect(text).toContain('slug: courses')
			expect(pageFiles(pages)).toEqual([])
			expect(readFileSync(join(pages, 'privacy.en.mdx'), 'utf8')).toBe('privacy\n')
		})
	})

	it('fails when the build passes, fails for another reason or throws, and removes the page', () => {
		withSite((site, pages) => {
			expect(() =>
				assertBuildRejectsSlugCollision(site, () => ({ status: 0, output: '' })),
			).toThrow('the packed demo built with a page whose slug is the courses segment')
			expect(() =>
				assertBuildRejectsSlugCollision(site, () => ({
					status: 1,
					output: 'out of memory',
				})),
			).toThrow(`failed without "${SLUG_COLLISION_ERROR}"`)
			expect(() =>
				assertBuildRejectsSlugCollision(site, () => {
					throw new Error('spawn failed')
				}),
			).toThrow('spawn failed')
			expect(pageFiles(pages)).toEqual([])
		})
	})

	it('refuses to overwrite a page of the same name', () => {
		withSite((site, pages) => {
			writeFileSync(join(pages, `${SLUG_COLLISION_PAGE}.en.md`), 'mine\n')
			expect(() =>
				assertBuildRejectsSlugCollision(site, () => ({ status: 1, output: '' })),
			).toThrow('already exists')
			expect(readFileSync(join(pages, `${SLUG_COLLISION_PAGE}.en.md`), 'utf8')).toBe('mine\n')
		})
	})
})

describe('assertImageCommands', () => {
	const HELP = IMAGE_COMMANDS.map(({ name, summary }) => `  ${name.padEnd(28)} ${summary}`).join(
		'\n',
	)
	const NO_SDK =
		'images prune FAIL: the bucket commands need @aws-sdk/client-s3, an optional peer'

	const withSite = (check: (site: string) => void) => {
		const site = mkdtempSync(join(tmpdir(), 'image-commands-'))
		try {
			check(site)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	}

	const runner =
		({ help = HELP, prune = { status: 1, output: NO_SDK } } = {}): BinRunner =>
		(_, args) =>
			args.includes('--help') ? { status: 0, output: help } : prune

	it('passes when the help lists every image command and prune asks for the S3 SDK', () => {
		withSite((site) => {
			const calls: string[] = []
			assertImageCommands(site, (cwd, args, env) => {
				calls.push(`${cwd === site} ${args.join(' ')} ${Object.keys(env).length}`)
				return runner()(cwd, args, env)
			})
			expect(calls).toEqual(['true images --help 0', 'true images prune 4'])
		})
	})

	it('fails on a missing command, a bucket command that runs, or an installed SDK', () => {
		withSite((site) => {
			expect(() =>
				assertImageCommands(
					site,
					runner({ help: HELP.replace('images sync', 'images sink') }),
				),
			).toThrow('images --help lists no images sync')
			expect(() =>
				assertImageCommands(
					site,
					runner({ prune: { status: 0, output: 'images prune REPORT' } }),
				),
			).toThrow('did not ask to install it')
			mkdirSync(join(site, 'node_modules', '@aws-sdk', 'client-s3'), { recursive: true })
			expect(() => assertImageCommands(site, runner())).toThrow(
				'an optional peer it must not get',
			)
		})
	})
})

describe('assertContentCommands', () => {
	const REPORT =
		'  current      articles/a (ru)\ncontent translation-marker check — 1 pairs, 0 need review'

	it('runs the translation-marker report in the site and passes on its summary', () => {
		const calls: string[] = []
		assertContentCommands('/site', (cwd, args, env) => {
			calls.push(`${cwd} ${args.join(' ')} ${Object.keys(env).length}`)
			return { status: 0, output: REPORT }
		})
		expect(calls).toEqual(['/site content translation-marker check 0'])
	})

	it('fails on a non-zero exit or a missing summary', () => {
		expect(() =>
			assertContentCommands('/site', () => ({ status: 1, output: 'check FAIL: broken' })),
		).toThrow('exited with 1 in the packed demo:\ncheck FAIL: broken')
		expect(() =>
			assertContentCommands('/site', () => ({ status: 0, output: 'unknown command' })),
		).toThrow('reported no pairs')
		expect(() =>
			assertContentCommands('/site', () => ({
				status: 0,
				output: 'content translation-marker check — 0 pairs, 0 need review',
			})),
		).toThrow('reported no pairs')
	})
})

describe('assertFactcheckCommands', () => {
	const OUTPUT: Record<string, string> = {
		'content factcheck extract': 'content factcheck extract OK',
		'content factcheck review': 'content factcheck review OK',
		'check factcheck': 'check factcheck OK\n  documents: 1, findings: 0',
	}

	it('writes a ledger and its packet in the site, then passes the gate on them', () => {
		const calls: string[] = []
		assertFactcheckCommands('/site', (cwd, args) => {
			calls.push(`${cwd} ${args.join(' ')}`)
			return { status: 0, output: OUTPUT[args.join(' ')]! }
		})
		expect(calls).toEqual([
			'/site content factcheck extract',
			'/site content factcheck review',
			'/site check factcheck',
		])
	})

	it('fails on a non-zero exit and on a gate that found no ledger', () => {
		expect(() =>
			assertFactcheckCommands('/site', () => ({ status: 1, output: 'needs prettier' })),
		).toThrow('content factcheck extract exited with 1 in the packed demo:\nneeds prettier')
		expect(() =>
			assertFactcheckCommands('/site', (_cwd, args) => ({
				status: 0,
				output:
					args[0] === 'check'
						? 'check factcheck OK (no data/factcheck/ledger.yaml; nothing to check)'
						: 'OK',
			})),
		).toThrow('did not check a ledger')
	})
})

describe('assertSiteGates', () => {
	const DEMO_MANIFEST = resolve(import.meta.dirname, '..', 'demo', 'package.json')
	const PASSED = [
		...GATES.map((gate) => `check ${gate} OK`),
		'check color-literals OK (node_modules/.pnpm/core/src, src)',
	].join('\n')

	// a site with the demo's package scripts and, unless `linked` is false, the core's bin
	const withSite = (check: (site: string) => void, { linked = true } = {}) => {
		const site = mkdtempSync(join(tmpdir(), 'site-gates-'))
		try {
			writeFileSync(join(site, 'package.json'), readFileSync(DEMO_MANIFEST, 'utf8'))
			if (linked) {
				mkdirSync(dirname(siteCoreBin(site)), { recursive: true })
				writeFileSync(siteCoreBin(site), '')
			}
			check(site)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	}

	it("runs the demo's gate script in the site and passes when every gate is OK", () => {
		withSite((site) => {
			const runs: string[][] = []
			assertSiteGates(site, (cwd, script) => {
				runs.push([cwd, script])
				return { status: 0, output: PASSED }
			})
			expect(runs).toEqual([[site, SITE_GATES_SCRIPT]])
		})
	})

	it('fails without the linked bin, on a failed gate or on core sources outside node_modules', () => {
		withSite(
			(site) =>
				expect(() => assertSiteGates(site, () => ({ status: 0, output: PASSED }))).toThrow(
					'links no astrum-scena bin',
				),
			{ linked: false },
		)
		withSite((site) => {
			expect(() =>
				assertSiteGates(site, () => ({ status: 1, output: 'check pages FAILED' })),
			).toThrow('check pages FAILED')
			expect(() =>
				assertSiteGates(site, () => ({
					status: 0,
					output: PASSED.replace('check pages OK', ''),
				})),
			).toThrow('check pages reported no OK')
			expect(() =>
				assertSiteGates(site, () => ({
					status: 0,
					output: PASSED.replaceAll('(node_modules/', '(../packages/core/'),
				})),
			).toThrow('did not scan the core sources under node_modules')
		})
	})
})

describe('assertCoreVersionGate', () => {
	const REPOSITORY = 'owner/core'
	// a site with the core's package.json under node_modules
	const withSite = (check: (site: string) => void) => {
		const site = mkdtempSync(join(tmpdir(), 'core-version-'))
		try {
			const core = join(site, 'node_modules', '@picasso-ai/astrum-scena')
			mkdirSync(core, { recursive: true })
			writeFileSync(
				join(core, 'package.json'),
				JSON.stringify({
					version: '0.3.1',
					repository: { url: `git+https://github.com/${REPOSITORY}.git` },
				}),
			)
			check(site)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	}
	type Call = { workflow?: string; env: Readonly<Record<string, string>> }
	// the gate as the bin runs it: OK without a workflow or with one at the installed version
	const gate =
		(calls: Call[], { rejectStale = true } = {}): BinRunner =>
		(site, args, env) => {
			expect(args).toEqual(['check', 'core-version'])
			const probe = join(site, CORE_VERSION_PROBE)
			const workflow = existsSync(probe) ? readFileSync(probe, 'utf8') : undefined
			calls.push({ ...(workflow === undefined ? {} : { workflow }), env })
			if (workflow === undefined)
				return { status: 0, output: 'check core-version OK (no workflow)' }
			if (workflow.includes('# v0.3.1'))
				return {
					status: 0,
					output: 'check core-version OK (the workflows run site.yml of core 0.3.1)',
				}
			return rejectStale
				? {
						status: 1,
						output: 'ci.yml:4: the comment names v0.4.0, the installed core is 0.3.1',
					}
				: {
						status: 0,
						output: 'check core-version OK (the workflows run site.yml of core 0.3.1)',
					}
		}

	it('passes in CI without a workflow and at the installed version, and rejects another', () => {
		withSite((site) => {
			const calls: Call[] = []
			assertCoreVersionGate(site, gate(calls))
			expect(calls.map(({ env }) => env)).toEqual([
				{ CI: 'true' },
				{ CI: 'true' },
				{ CI: 'true' },
			])
			expect(calls[1]!.workflow).toContain(
				`uses: ${REPOSITORY}/.github/workflows/site.yml@${'0'.repeat(40)} # v0.3.1`,
			)
			expect(calls[2]!.workflow).toContain('# v0.4.0')
			expect(existsSync(join(site, '.github'))).toBe(false)
		})
	})

	it('fails when the gate accepts a workflow of another version', () => {
		withSite((site) => {
			expect(() => assertCoreVersionGate(site, gate([], { rejectStale: false }))).toThrow(
				'did not reject site.yml # v0.4.0',
			)
			expect(existsSync(join(site, '.github'))).toBe(false)
		})
	})

	it('refuses a site that has its own .github', () => {
		withSite((site) => {
			mkdirSync(join(site, '.github'))
			expect(() => assertCoreVersionGate(site, gate([]))).toThrow('.github already exists')
		})
	})
})

describe('assertInstall', () => {
	const OUTPUT: Record<string, string> = {
		install: 'install OK (core 1.0.0: 6 skills, 2 agents; 0 written, 21 unchanged)',
		'check skills': 'check skills OK (6 skills, 2 agents of core 1.0.0)',
	}
	const installedSite = () => {
		const site = mkdtempSync(join(tmpdir(), 'astrum-scena-install-'))
		writeFileSync(join(site, 'AGENTS.md'), `${AGENTS_BLOCK_MARKERS.join('\nrules\n')}\n`)
		for (const file of INSTALLED_CONFIGS) writeFileSync(join(site, file), '\n')
		return site
	}

	it('installs twice, writing nothing the second time, then passes check skills', () => {
		const site = installedSite()
		try {
			const calls: string[] = []
			assertInstall(site, (_cwd, args) => {
				calls.push(args.join(' '))
				return { status: 0, output: OUTPUT[args.join(' ')]! }
			})
			expect(calls).toEqual(['install', 'install', 'check skills'])
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	})

	it('fails on a failed install, a second run that writes, a failed gate or a missing file', () => {
		const site = installedSite()
		try {
			expect(() =>
				assertInstall(site, () => ({ status: 1, output: 'install FAIL' })),
			).toThrow('install failed in the packed demo')
			expect(() =>
				assertInstall(site, (_cwd, args) => ({
					status: 0,
					output:
						args[0] === 'install'
							? 'install OK (core: 1 written, 0 unchanged)'
							: OUTPUT['check skills']!,
				})),
			).toThrow('a second astrum-scena install wrote files')
			expect(() =>
				assertInstall(site, (_cwd, args) => ({
					status: args[0] === 'check' ? 1 : 0,
					output: OUTPUT[args.join(' ')]!,
				})),
			).toThrow('check skills did not pass')
			rmSync(join(site, INSTALLED_CONFIGS[0]!))
			expect(() =>
				assertInstall(site, (_cwd, args) => ({
					status: 0,
					output: OUTPUT[args.join(' ')]!,
				})),
			).toThrow(`wrote no ${INSTALLED_CONFIGS[0]}`)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	})
})

describe('assertInstallWritesContactWrappers', () => {
	const DEMO = Object.fromEntries(
		CONTACT_WRAPPERS.map((file) => [file, readFileSync(join('demo', file), 'utf8')]),
	)
	const withSite = (check: (site: string) => void) => withDist(DEMO, check)
	const contents = (site: string) =>
		CONTACT_WRAPPERS.map((file) =>
			existsSync(join(site, file)) ? readFileSync(join(site, file), 'utf8') : undefined,
		)
	// an install that writes the demo's wrappers where they are missing
	const installing =
		(seen: (string | undefined)[][] = [], text = (file: string) => DEMO[file]!): BinRunner =>
		(site) => {
			seen.push(contents(site))
			const missing = CONTACT_WRAPPERS.filter((file) => !existsSync(join(site, file)))
			for (const file of missing) writeFileSync(join(site, file), text(file))
			return {
				status: 0,
				output: `install OK (core 1.0.0: 6 skills, 2 agents; ${missing.length} written, 0 unchanged)`,
			}
		}

	it('installs into a site without the wrappers, then again writing nothing', () => {
		withSite((site) => {
			const seen: (string | undefined)[][] = []
			assertInstallWritesContactWrappers(site, installing(seen))
			expect(seen).toEqual([
				CONTACT_WRAPPERS.map(() => undefined),
				CONTACT_WRAPPERS.map((file) => DEMO[file]),
			])
			expect(contents(site)).toEqual(CONTACT_WRAPPERS.map((file) => DEMO[file]))
		})
	})

	it("fails on a missing or different wrapper and restores the demo's", () => {
		withSite((site) => {
			expect(() =>
				assertInstallWritesContactWrappers(site, () => ({
					status: 0,
					output: 'install OK (core 1.0.0: 6 skills, 2 agents; 0 written, 0 unchanged)',
				})),
			).toThrow(`the first astrum-scena install left no ${CONTACT_WRAPPERS[0]}`)
			expect(contents(site)).toEqual(CONTACT_WRAPPERS.map((file) => DEMO[file]))
			expect(() =>
				assertInstallWritesContactWrappers(
					site,
					installing([], (file) => `${DEMO[file]}// changed\n`),
				),
			).toThrow(
				`the first astrum-scena install left ${CONTACT_WRAPPERS[0]} unlike the demo's`,
			)
			expect(contents(site)).toEqual(CONTACT_WRAPPERS.map((file) => DEMO[file]))
			expect(() =>
				assertInstallWritesContactWrappers(site, () => ({ status: 1, output: 'FAIL' })),
			).toThrow('install without the contact wrappers failed')
			expect(contents(site)).toEqual(CONTACT_WRAPPERS.map((file) => DEMO[file]))
		})
	})

	it('fails when the second run changes a wrapper while reporting 0 written', () => {
		withSite((site) => {
			let runs = 0
			const first = installing()
			expect(() =>
				assertInstallWritesContactWrappers(site, (cwd, args, env) => {
					if (++runs === 1) return first(cwd, args, env)
					writeFileSync(join(cwd, CONTACT_WRAPPERS[1]), '// rewritten\n')
					return {
						status: 0,
						output: 'install OK (core 1.0.0: 6 skills, 2 agents; 0 written, 0 unchanged)',
					}
				}),
			).toThrow(
				`the second astrum-scena install left ${CONTACT_WRAPPERS[1]} unlike the demo's`,
			)
			expect(contents(site)).toEqual(CONTACT_WRAPPERS.map((file) => DEMO[file]))
		})
	})
})

describe('assertSiteEslint', () => {
	const REJECTED = `1:1 error Inline ESLint config is ignored here ${INLINE_CONFIG_RULE}\n2:5 error prefer-const`

	it('lints the site clean, then rejects the probe and removes it', () => {
		const site = mkdtempSync(join(tmpdir(), 'astrum-scena-eslint-'))
		mkdirSync(join(site, 'src'))
		try {
			const calls: string[] = []
			assertSiteEslint(site, (_cwd, args) => {
				calls.push(args.join(' '))
				if (args[0] === '.') return { status: 0, output: '' }
				expect(readFileSync(join(site, ESLINT_PROBE), 'utf8')).toContain('eslint-disable')
				return { status: 1, output: REJECTED }
			})
			expect(calls).toEqual(['. --max-warnings 0', ESLINT_PROBE])
			expect(existsSync(join(site, ESLINT_PROBE))).toBe(false)
			expect(() =>
				assertSiteEslint(site, (_cwd, args) =>
					args[0] === '.' ? { status: 0, output: '' } : { status: 0, output: '' },
				),
			).toThrow(`did not reject an eslint-disable comment with ${INLINE_CONFIG_RULE}`)
			expect(existsSync(join(site, ESLINT_PROBE))).toBe(false)
			expect(() => assertSiteEslint(site, () => ({ status: 1, output: 'x' }))).toThrow(
				"the site's ESLint failed on the packed demo",
			)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	})
})

describe('assertSiteFormatters', () => {
	type Result = { status: number; output: string }
	const passing = (site: string, tool: string): Result => {
		if (tool === 'prettier') {
			expect(existsSync(join(site, PRETTIER_PROBE))).toBe(true)
			return { status: 0, output: PRETTIER_PROBE_FORMATTED }
		}
		const text = readFileSync(join(site, MARKDOWN_PROBE), 'utf8')
		return / \n/.test(text)
			? { status: 1, output: `${MARKDOWN_PROBE}:3:17 MD009/no-trailing-spaces` }
			: { status: 0, output: 'Summary: 0 issues' }
	}

	it('formats a probe with Prettier and lints two with markdownlint, removing them', () => {
		const site = mkdtempSync(join(tmpdir(), 'astrum-scena-formatters-'))
		try {
			const calls: string[] = []
			assertSiteFormatters(site, (cwd, tool, args) => {
				calls.push(`${tool} ${args.join(' ')}`)
				return passing(cwd, tool)
			})
			expect(calls).toEqual([
				`prettier ${PRETTIER_PROBE}`,
				`markdownlint-cli2 ${MARKDOWN_PROBE}`,
				`markdownlint-cli2 ${MARKDOWN_PROBE}`,
			])
			expect(existsSync(join(site, PRETTIER_PROBE))).toBe(false)
			expect(existsSync(join(site, MARKDOWN_PROBE))).toBe(false)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	})

	it("fails when a tool does not apply the core's preset", () => {
		const site = mkdtempSync(join(tmpdir(), 'astrum-scena-formatters-'))
		try {
			expect(() =>
				assertSiteFormatters(site, (cwd, tool) =>
					tool === 'prettier'
						? { status: 0, output: 'export const probe = { name: "probe" };\n' }
						: passing(cwd, tool),
				),
			).toThrow("Prettier did not format with the core's preset")
			expect(() =>
				assertSiteFormatters(site, (cwd, tool) =>
					tool === 'prettier' ? passing(cwd, tool) : { status: 1, output: 'MD013' },
				),
			).toThrow("markdownlint did not apply the core's preset to a long line")
			expect(() =>
				assertSiteFormatters(site, (cwd, tool) =>
					tool === 'prettier' ? passing(cwd, tool) : { status: 0, output: '' },
				),
			).toThrow('markdownlint did not report trailing spaces')
			expect(existsSync(join(site, MARKDOWN_PROBE))).toBe(false)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	})
})

describe('assertContactExport', () => {
	type Result = { status: number; output: string }
	const OK: Result = { status: 0, output: '' }

	it('runs tsc over the wrappers and a probe of a wrong call, then bundles the wrappers', () => {
		const site = mkdtempSync(join(tmpdir(), 'astrum-scena-contact-'))
		try {
			const calls: string[] = []
			let outdir = ''
			assertContactExport(site, (cwd, tool, args) => {
				calls.push(`${tool} ${args.join(' ')}`)
				if (tool === 'esbuild') {
					outdir = args.find((arg) => arg.startsWith('--outdir='))!.slice(9)
					expect(existsSync(outdir)).toBe(true)
					return OK
				}
				const config = JSON.parse(
					readFileSync(join(cwd, CONTACT_PROBE_TSCONFIG), 'utf8'),
				) as { compilerOptions: { types: string[]; lib: string[] }; files: string[] }
				expect(config.compilerOptions.types).toEqual([])
				expect(config.compilerOptions.lib).toEqual(['ES2022', 'WebWorker'])
				expect(config.files).toEqual([...CONTACT_WRAPPERS, CONTACT_PROBE])
				const probe = readFileSync(join(cwd, CONTACT_PROBE), 'utf8')
				expect(probe).toContain("from '@picasso-ai/astrum-scena/contact'")
				expect(probe).toContain('@ts-expect-error')
				return OK
			})
			expect(calls).toEqual([
				`tsc --noEmit -p ${CONTACT_PROBE_TSCONFIG}`,
				`esbuild ${[...CONTACT_WRAPPERS, ...CONTACT_BUNDLE_ARGS, `--outdir=${outdir}`].join(' ')}`,
			])
			expect(CONTACT_BUNDLE_ARGS).toEqual([
				'--bundle',
				'--platform=neutral',
				'--format=esm',
				'--conditions=workerd,worker,browser',
				'--main-fields=module,main',
			])
			expect(existsSync(outdir)).toBe(false)
			expect(existsSync(join(site, CONTACT_PROBE))).toBe(false)
			expect(existsSync(join(site, CONTACT_PROBE_TSCONFIG))).toBe(false)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	})

	it('fails when tsc rejects the wrappers or the probe', () => {
		const site = mkdtempSync(join(tmpdir(), 'astrum-scena-contact-'))
		try {
			const tools: string[] = []
			expect(() =>
				assertContactExport(site, (_cwd, tool) => {
					tools.push(tool)
					return {
						status: 2,
						output: "contact-probe.ts(3,1): error TS2578: Unused '@ts-expect-error' directive.",
					}
				}),
			).toThrow(
				'the contact wrappers do not type-check against @picasso-ai/astrum-scena/contact',
			)
			expect(tools).toEqual(['tsc'])
			expect(existsSync(join(site, CONTACT_PROBE))).toBe(false)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	})

	it('fails when esbuild cannot bundle the wrappers, removing its output', () => {
		const site = mkdtempSync(join(tmpdir(), 'astrum-scena-contact-'))
		try {
			let outdir = ''
			expect(() =>
				assertContactExport(site, (_cwd, tool, args) => {
					if (tool !== 'esbuild') return OK
					outdir = args.find((arg) => arg.startsWith('--outdir='))!.slice(9)
					return { status: 1, output: 'ERROR: Could not resolve "node:fs"' }
				}),
			).toThrow('the contact wrappers do not bundle for the Workers runtime')
			expect(existsSync(outdir)).toBe(false)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	})

	it('checks the wrappers the demo ships', () => {
		for (const file of CONTACT_WRAPPERS)
			expect(existsSync(join(import.meta.dirname, '..', 'demo', file)), file).toBe(true)
	})
})

describe('assertCoreFilesSurviveFormatter', () => {
	type Result = { status: number; output: string }
	const OK: Result = { status: 0, output: 'OK' }
	const IMAGES_PUBLIC = 'src/generated/images-public.json'
	const FIXED = [
		'site.lock.yaml',
		IMAGES_PUBLIC,
		'data/factcheck/ledger.yaml',
		'data/factcheck/review.md',
		'AGENTS.md',
	]

	const put = (site: string, file: string, text = 'core\n') => {
		mkdirSync(dirname(join(site, file)), { recursive: true })
		writeFileSync(join(site, file), text)
	}

	function withSite(action: (site: string) => void): void {
		const site = mkdtempSync(join(tmpdir(), 'astrum-scena-core-files-'))
		try {
			for (const file of [...FIXED, 'pnpm-lock.yaml', '.claude/skills/factcheck/SKILL.md'])
				put(site, file)
			action(site)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	}

	// the writers as the core runs them: images public-init writes the public image config again
	const writers =
		(calls: string[] = [], failOn?: string): BinRunner =>
		(cwd, args) => {
			const command = args.join(' ')
			calls.push(`bin ${command}`)
			if (command === failOn) return { status: 1, output: 'boom' }
			if (command === 'images public-init') put(cwd, IMAGES_PUBLIC)
			return OK
		}

	it('lists the fixed files, the lockfile and the files under the skill and agent roots', () => {
		withSite((site) => {
			expect(coreWrittenFiles(site)).toEqual([
				...FIXED,
				'pnpm-lock.yaml',
				join('.claude/skills', 'factcheck/SKILL.md'),
			])
		})
	})

	it('runs the writers, checks, writes and runs the gates in order', () => {
		withSite((site) => {
			const calls: string[] = []
			assertCoreFilesSurviveFormatter(site, writers(calls), (_cwd, tool, args) => {
				calls.push(`${tool} ${args.join(' ')}`)
				return OK
			})
			expect(calls).toEqual([
				'bin config resolve',
				'bin images public-init',
				'bin content factcheck review',
				'prettier --check .',
				'prettier --write .',
				'bin check',
			])
		})
	})

	it('removes the copied public image config, so a writer that skips it fails', () => {
		withSite((site) => {
			expect(() =>
				assertCoreFilesSurviveFormatter(
					site,
					() => OK,
					() => OK,
				),
			).toThrow(`the core wrote no ${IMAGES_PUBLIC} in the packed demo`)
		})
	})

	it('fails on a missing core file', () => {
		withSite((site) => {
			rmSync(join(site, 'AGENTS.md'))
			expect(() => assertCoreFilesSurviveFormatter(site, writers(), () => OK)).toThrow(
				'the core wrote no AGENTS.md in the packed demo',
			)
		})
	})

	it('fails on a writer, a check, a changed core file and a gate', () => {
		withSite((site) => {
			expect(() =>
				assertCoreFilesSurviveFormatter(site, writers([], 'config resolve'), () => OK),
			).toThrow('config resolve exited with 1')
			expect(() =>
				assertCoreFilesSurviveFormatter(site, writers(), (_cwd, _tool, args) =>
					args[0] === '--check' ? { status: 1, output: 'boom' } : OK,
				),
			).toThrow('Prettier --check failed on the packed demo:\nboom')
			expect(() =>
				assertCoreFilesSurviveFormatter(site, writers(), (cwd, _tool, args) => {
					if (args[0] === '--write')
						writeFileSync(join(cwd, 'pnpm-lock.yaml'), "'core'\n")
					return OK
				}),
			).toThrow('changed files the core wrote:\n  pnpm-lock.yaml')
			expect(() =>
				assertCoreFilesSurviveFormatter(site, writers([], 'check'), () => OK),
			).toThrow("check failed after the site's Prettier --write")
		})
	})
})

describe('assertBuildIgnoredByFormatter', () => {
	it("asks the site's Prettier about a built file and passes when it is ignored", () => {
		const calls: string[] = []
		assertBuildIgnoredByFormatter('/site', (cwd, tool, args) => {
			calls.push(`${cwd} ${tool} ${args.join(' ')}`)
			return { status: 0, output: '{ "ignored": true, "inferredParser": null }\n' }
		})
		expect(calls).toEqual([`/site prettier --file-info ${BUILT_PROBE}`])
	})

	it('fails when the built file is not ignored or the answer is not JSON', () => {
		for (const result of [
			{ status: 0, output: '{ "ignored": false, "inferredParser": "html" }' },
			{ status: 2, output: 'no such option' },
		])
			expect(() => assertBuildIgnoredByFormatter('/site', () => result)).toThrow(
				`the site's Prettier does not ignore ${BUILT_PROBE}`,
			)
	})
})

describe('siteLintDevDependencies', () => {
	it('takes the versions of the root, and names a missing one', () => {
		const devDependencies = Object.fromEntries(
			SITE_LINT_PACKAGES.map((name) => [name, '^1.0.0']),
		)
		expect(siteLintDevDependencies({ devDependencies })).toEqual(devDependencies)
		expect(() => siteLintDevDependencies({})).toThrow('no devDependency eslint')
	})
})

describe('portableManifest', () => {
	const devDependencies = Object.fromEntries(SITE_LINT_PACKAGES.map((name) => [name, '^1.0.0']))
	const root = { packageManager: 'pnpm@11.0.0', devDependencies }
	const demo = {
		dependencies: { '@picasso-ai/astrum-scena': 'workspace:*', astro: '^7.0.0' },
		devDependencies: { typescript: '^6.0.0' },
	}

	it('links the core to the tarball beside the manifest and takes pnpm and the lint packages', () => {
		expect(portableManifest(demo, root, 'core-0.1.0.tgz')).toEqual({
			packageManager: 'pnpm@11.0.0',
			dependencies: { '@picasso-ai/astrum-scena': 'file:./core-0.1.0.tgz', astro: '^7.0.0' },
			devDependencies: { typescript: '^6.0.0', ...devDependencies },
		})
	})

	it('fails without the packageManager of the root', () => {
		expect(() => portableManifest(demo, { devDependencies }, 'core-0.1.0.tgz')).toThrow(
			'no packageManager',
		)
	})
})

describe('missingLegalFiles', () => {
	const withFiles = (files: readonly string[]) => {
		const dir = mkdtempSync(join(tmpdir(), 'legal-files-'))
		try {
			for (const file of files) writeFileSync(join(dir, file), '')
			return missingLegalFiles(dir)
		} finally {
			rmSync(dir, { recursive: true, force: true })
		}
	}

	it('passes a package that carries the licence and the notices', () => {
		expect(withFiles(LEGAL_FILES)).toEqual([])
	})

	it('names each missing file', () => {
		expect(withFiles(['LICENSE'])).toEqual(['THIRD_PARTY_NOTICES.md is not in the package'])
		expect(withFiles([])).toEqual([
			'LICENSE is not in the package',
			'THIRD_PARTY_NOTICES.md is not in the package',
		])
	})
})

describe('missingDocs', () => {
	it('lists the contents page, every guide and every reference page', () => {
		expect(docsFiles()).toEqual(
			expect.arrayContaining([
				'docs/README.md',
				'docs/skills.md',
				'docs/reference/site-yaml.md',
			]),
		)
	})

	it('names each documentation file the package lacks', () => {
		const dir = mkdtempSync(join(tmpdir(), 'docs-files-'))
		try {
			mkdirSync(join(dir, 'docs', 'reference'), { recursive: true })
			writeFileSync(join(dir, 'docs', 'README.md'), '')
			expect(missingDocs(dir, ['docs/README.md', 'docs/reference/cli.md'])).toEqual([
				'docs/reference/cli.md is not in the package',
			])
		} finally {
			rmSync(dir, { recursive: true, force: true })
		}
	})
})

describe('packedFixtures', () => {
	it('names each test and each file under __fixtures__ the package holds', () => {
		const dir = mkdtempSync(join(tmpdir(), 'packed-fixtures-'))
		try {
			for (const file of [
				'src/index.ts',
				'src/a/b.test.ts',
				'src/a/__fixtures__/c.ts',
				'src/a/__fixtures__/d/e.json',
				'src/fixtures-note.ts',
			]) {
				mkdirSync(join(dir, file, '..'), { recursive: true })
				writeFileSync(join(dir, file), '')
			}
			expect(packedFixtures(dir)).toEqual([
				'src/a/__fixtures__ is a test or fixture, which the package must not ship',
				'src/a/b.test.ts is a test or fixture, which the package must not ship',
			])
		} finally {
			rmSync(dir, { recursive: true, force: true })
		}
	})
})

describe('assertMdxComponentTypes', () => {
	type Result = { status: number; output: string }
	const WRONG_OUTPUT = `\u001b[96m${MDX_PROBE}\u001b[0m:4:65 - error ${WRONG_PROP_ERROR}: Type '"wrong"' is not assignable`

	// a site whose `astro check` generated the reference to the core's MDX types, or not
	const checkedSite = (reference: boolean): string => {
		const site = mkdtempSync(join(tmpdir(), 'astrum-scena-mdx-'))
		mkdirSync(join(site, 'src'))
		mkdirSync(join(site, '.astro', 'integrations', 'core'), { recursive: true })
		writeFileSync(
			join(site, '.astro', 'types.d.ts'),
			'/// <reference types="astro/client" />\n/// <reference path="integrations/core/mdx.d.ts" />\n',
		)
		writeFileSync(
			join(site, '.astro', 'integrations', 'core', 'mdx.d.ts'),
			reference ? MDX_TYPES_REFERENCE : '',
		)
		return site
	}
	const checker =
		(wrong: Result, calls: string[] = []) =>
		(site: string, tool: string, args: readonly string[]): Result => {
			calls.push(`${tool} ${args.join(' ')}`)
			return readFileSync(join(site, MDX_PROBE), 'utf8') === MDX_PROBE_WRONG
				? wrong
				: { status: 0, output: 'Result (7 files): 0 errors' }
		}

	it('passes a valid probe, rejects a wrong prop and removes the probe', () => {
		const site = checkedSite(true)
		try {
			const calls: string[] = []
			assertMdxComponentTypes(site, checker({ status: 1, output: WRONG_OUTPUT }, calls))
			expect(calls).toEqual(['astro check', 'astro check'])
			expect(existsSync(join(site, MDX_PROBE))).toBe(false)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	})

	it('fails when the valid probe does not pass, as without the global type', () => {
		const site = checkedSite(true)
		try {
			expect(() =>
				assertMdxComponentTypes(site, () => ({
					status: 1,
					output: "error ts(2304): Cannot find name 'MDXProvidedComponents'.",
				})),
			).toThrow('astro check failed on a valid MDX component probe')
			expect(existsSync(join(site, MDX_PROBE))).toBe(false)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	})

	it('fails when .astro/types.d.ts does not reference the MDX types', () => {
		const site = checkedSite(false)
		try {
			expect(() =>
				assertMdxComponentTypes(site, checker({ status: 1, output: WRONG_OUTPUT })),
			).toThrow('.astro/types.d.ts does not reference @picasso-ai/astrum-scena/mdx')
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	})

	it('fails when the wrong prop passes or fails for another reason', () => {
		const site = checkedSite(true)
		try {
			for (const wrong of [
				{ status: 0, output: '0 errors' },
				{ status: 1, output: `${MDX_PROBE}:4:1 - error ts(2304): Cannot find name` },
				{ status: 1, output: `src/other.ts:1:1 - error ${WRONG_PROP_ERROR}: Type` },
				{
					status: 1,
					output: `${MDX_PROBE}:1:28 - error ts(2304): Cannot find name\nsrc/other.ts:1:1 - error ${WRONG_PROP_ERROR}: Type`,
				},
			])
				expect(() => assertMdxComponentTypes(site, checker(wrong))).toThrow(
					`astro check did not reject a wrong WrapAround prop with ${WRONG_PROP_ERROR}`,
				)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	})
})

describe('assertDevReloadsLock', () => {
	const DEMO = resolve(import.meta.dirname, '..', 'demo')
	const TIMEOUTS = { startMs: 200, reloadMs: 200, intervalMs: 10, raceMs: 1, settleMs: 1 }
	const RESTART = `\u001b[2m19:00:00\u001b[22m Configuration file updated. ${ASTRO_RESTART_LOG}\n`
	const ORIGIN = 'http://127.0.0.1:4321'
	const NOTE_ARTICLE = `---\nslug: note-probe\nstatus: published\n---\n\n:::note{claim="probe"}\nText.\n:::\n`

	type Site = { site: string; lock: string; dictionary: string; draft: string; locale: string }
	// a site with the demo's lock and dictionary of the default locale, one article with a note and
	// one draft
	const withSite = async (check: (site: Site) => Promise<void>) => {
		const site = mkdtempSync(join(tmpdir(), 'astrum-scena-dev-'))
		try {
			const lock = join(site, 'site.lock.yaml')
			cpSync(join(DEMO, 'site.lock.yaml'), lock)
			const locale = loadSiteSection(site, 'content').locales[0]!
			const dictionary = join(site, 'src', 'i18n', `${locale}.yaml`)
			mkdirSync(dirname(dictionary), { recursive: true })
			cpSync(join(DEMO, 'src', 'i18n', `${locale}.yaml`), dictionary)
			const articles = join(site, 'src', 'content', 'articles')
			mkdirSync(articles, { recursive: true })
			writeFileSync(join(articles, `note-probe.${locale}.mdx`), NOTE_ARTICLE)
			const draft = join(site, 'src', 'drafts', 'probe', 'draft.ts')
			mkdirSync(dirname(draft), { recursive: true })
			writeFileSync(draft, 'export default {}\n')
			await check({ site, lock, dictionary, draft, locale })
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	}
	// a server that restarts on a read of its log after the lock or the draft changed, logging Astro's
	// restart line unless `restarts` is false (`draftRestarts` false: for the draft only): a lock the loader rejects appends the loader's error, colored as
	// Astro's logger does, on every restart with `reports: 'always'` and on the first one with 'first';
	// with 'content', the later ones log only the content layer's error, as after a restart whose setup
	// read the previous lock
	const server = (
		stopped: string[],
		{
			reports = 'always',
			restarts = true,
			draftRestarts = true,
			replayFrom = 1,
		}: {
			reports?: 'always' | 'first' | 'content' | 'never'
			restarts?: boolean
			draftRestarts?: boolean
			// the race, counted from 1, from which the core logs that it replayed the lock's change
			replayFrom?: number
		} = {},
	): DevServerStarter => {
		return async (site) => {
			let log = 'dev server log\n'
			let lockText = readFileSync(join(site, 'site.lock.yaml'), 'utf8')
			const draftFile = join(site, 'src', 'drafts', 'probe', 'draft.ts')
			const draftTime = () => statSync(draftFile, { bigint: true }).mtimeNs
			let draftEdited = draftTime()
			let reported = 0
			let racing = false
			let races = 0
			return {
				origin: ORIGIN,
				output: () => {
					if (draftTime() !== draftEdited) {
						draftEdited = draftTime()
						if (restarts && draftRestarts) log += RESTART
						racing = true
					}
					const current = readFileSync(join(site, 'site.lock.yaml'), 'utf8')
					if (current === lockText) return log
					lockText = current
					if (racing) {
						racing = false
						races += 1
						if (races >= replayFrom) log += `${LOCK_REPLAY_LOG} (site.lock.yaml)\n`
					}
					if (restarts) log += RESTART
					try {
						loadSiteConfig(site)
					} catch (error) {
						reported += 1
						const { message } = error as Error
						if (reports === 'always' || (reports !== 'never' && reported === 1))
							log += `\u001b[31m[config]\u001b[39m ${message}\n${ASTRO_SETUP_FAILED_LOG}\n`
						else if (reports === 'content')
							log += `Error loading content config. Skipping sync.\n${message}\n`
					}
					return log
				},
				stop: async () => {
					stopped.push('stopped')
				},
			}
		}
	}
	// pages that follow the files: the home page shows the last valid lock, a note the dictionary's
	// title or the core's. `invalid` answers while the lock fails the schema; 'race' renders the
	// rejected lock from its second time on, as pages that read the lock themselves would after a lock
	// saved during a restart; 'stale' keeps the previous lock once the draft was edited, as a server
	// that never applied a valid lock saved during a restart
	const pages = (
		{ lock, dictionary, draft, locale }: Site,
		invalid: 'keep' | 'error' | 'race' | 'stale' = 'keep',
	) => {
		let episodes = 0
		let wasInvalid = false
		let lastValid = readFileSync(lock, 'utf8')
		const draftTime = () => statSync(draft, { bigint: true, throwIfNoEntry: false })?.mtimeNs
		const untouched = draftTime()
		return async (url: string): Promise<string | undefined> => {
			const lockText = readFileSync(lock, 'utf8')
			const isInvalid = lockText.includes(DEV_RELOAD_INVALID_KEY)
			if (isInvalid && !wasInvalid) episodes += 1
			wasInvalid = isInvalid
			if (isInvalid && invalid === 'error') return undefined
			if (isInvalid && invalid === 'race' && episodes > 1) return lockText
			const stale = invalid === 'stale' && draftTime() !== untouched
			if (!isInvalid && !stale) lastValid = lockText
			if (url === `${ORIGIN}/${locale}/`) return lastValid
			const own = /^note\.title: (.*)$/m.exec(readFileSync(dictionary, 'utf8'))?.[1]
			return `<p>${own ?? CORE_DICTIONARIES[locale]!['note.title']}</p>`
		}
	}

	it('finds the article whose note takes its title from the dictionary', async () => {
		await withSite(async ({ site, locale }) => {
			expect(defaultNotePage(site, locale)).toBe(`/${locale}/articles/note-probe/`)
			writeFileSync(
				join(site, 'src', 'content', 'articles', `note-probe.${locale}.mdx`),
				NOTE_ARTICLE.replace('claim="probe"', 'claim="probe" notitle'),
			)
			expect(() => defaultNotePage(site, locale)).toThrow('has a :::note without a title')
		})
	})

	it('sets note.title in a dictionary with or without the key', () => {
		expect(withNoteTitle('schemaVersion: 1\n', 'New')).toBe(
			'schemaVersion: 1\nnote.title: New\n',
		)
		expect(withNoteTitle('schemaVersion: 1\nnote.title: Old\nx: y\n', 'New')).toBe(
			'schemaVersion: 1\nnote.title: New\nx: y\n',
		)
	})

	it('passes when the pages follow the lock and the dictionary, then restores the files and stops the server', async () => {
		await withSite(async (files) => {
			const lockText = readFileSync(files.lock, 'utf8')
			const dictionaryText = readFileSync(files.dictionary, 'utf8')
			const draftText = readFileSync(files.draft, 'utf8')
			const stopped: string[] = []
			const urls = new Set<string>()
			const fetchPage = pages(files)
			await assertDevReloadsLock(
				files.site,
				server(stopped),
				async (url) => {
					urls.add(url)
					return fetchPage(url)
				},
				TIMEOUTS,
			)
			expect([...urls]).toEqual([
				`${ORIGIN}/${files.locale}/`,
				`${ORIGIN}/${files.locale}/articles/note-probe/`,
			])
			expect(readFileSync(files.lock, 'utf8')).toBe(lockText)
			expect(readFileSync(files.dictionary, 'utf8')).toBe(dictionaryText)
			expect(readFileSync(files.draft, 'utf8')).toBe(draftText)
			expect(stopped).toEqual(['stopped'])
		})
	})

	it('fails when the page keeps the old value after the lock changed, as without a restart', async () => {
		await withSite(async (files) => {
			const original = readFileSync(files.lock, 'utf8')
			const stopped: string[] = []
			await expect(
				assertDevReloadsLock(
					files.site,
					server(stopped),
					async (url) =>
						url.endsWith(`/${files.locale}/`) ? original : pages(files)(url),
					TIMEOUTS,
				),
			).rejects.toThrow(`without "${DEV_RELOAD_TITLE}"`)
			expect(readFileSync(files.lock, 'utf8')).toBe(original)
			expect(stopped).toEqual(['stopped'])
		})
	})

	it('fails when the note keeps its title after the dictionary changed', async () => {
		await withSite(async (files) => {
			const dictionaryText = readFileSync(files.dictionary, 'utf8')
			const stopped: string[] = []
			const fetchPage = pages(files)
			await expect(
				assertDevReloadsLock(
					files.site,
					server(stopped),
					async (url) =>
						url.includes('/articles/')
							? `<p>${CORE_DICTIONARIES[files.locale]!['note.title']}</p>`
							: fetchPage(url),
					TIMEOUTS,
				),
			).rejects.toThrow(`without the note title "${DEV_RELOAD_NOTE}"`)
			expect(readFileSync(files.dictionary, 'utf8')).toBe(dictionaryText)
			expect(stopped).toEqual(['stopped'])
		})
	})

	it('fails when the server does not report a lock the schema rejects', async () => {
		await withSite(async (files) => {
			const original = readFileSync(files.lock, 'utf8')
			const stopped: string[] = []
			await expect(
				assertDevReloadsLock(
					files.site,
					server(stopped, { reports: 'never' }),
					pages(files),
					TIMEOUTS,
				),
			).rejects.toThrow('astro dev did not report')
			expect(readFileSync(files.lock, 'utf8')).toBe(original)
			expect(stopped).toEqual(['stopped'])
		})
	})

	it('fails when the server stops answering while the lock is invalid', async () => {
		await withSite(async (files) => {
			const stopped: string[] = []
			await expect(
				assertDevReloadsLock(files.site, server(stopped), pages(files, 'error'), TIMEOUTS),
			).rejects.toThrow('did not keep serving')
			expect(stopped).toEqual(['stopped'])
		})
	})

	it('does not take a schema error logged before the edit for its report', async () => {
		await withSite(async (files) => {
			const dir = mkdtempSync(join(tmpdir(), 'astrum-scena-invalid-lock-'))
			let earlier = ''
			try {
				writeFileSync(
					join(dir, 'site.lock.yaml'),
					`${readFileSync(files.lock, 'utf8')}${DEV_RELOAD_INVALID_KEY}: true\n`,
				)
				expect(() => loadSiteConfig(dir)).toThrow(DEV_RELOAD_INVALID_KEY)
				try {
					loadSiteConfig(dir)
				} catch (error) {
					earlier = (error as Error).message
				}
			} finally {
				rmSync(dir, { recursive: true, force: true })
			}
			const stopped: string[] = []
			const starter: DevServerStarter = async () => ({
				origin: ORIGIN,
				output: () => `${earlier}\n`,
				stop: async () => {
					stopped.push('stopped')
				},
			})
			await expect(
				assertDevReloadsLock(files.site, starter, pages(files), TIMEOUTS),
			).rejects.toThrow('astro dev did not report')
			expect(stopped).toEqual(['stopped'])
		})
	})

	it('fails when astro dev restarted before the first edit of the check', async () => {
		await withSite(async (files) => {
			const stopped: string[] = []
			const starter: DevServerStarter = async (site) => {
				const started = await server(stopped)(site)
				return { ...started, output: () => `${RESTART}${started.output()}` }
			}
			await expect(
				assertDevReloadsLock(files.site, starter, pages(files), TIMEOUTS),
			).rejects.toThrow(`astro dev restarted before the check edited anything`)
			expect(stopped).toEqual(['stopped'])
		})
	})

	it("fails when astro dev logs no restart after the check's own edit of the lock", async () => {
		await withSite(async (files) => {
			const stopped: string[] = []
			await expect(
				assertDevReloadsLock(
					files.site,
					server(stopped, { restarts: false }),
					pages(files),
					TIMEOUTS,
				),
			).rejects.toThrow(`astro dev logged no "${ASTRO_RESTART_LOG}"`)
			expect(stopped).toEqual(['stopped'])
		})
	})

	it('fails when a lock saved during a restart is not reported', async () => {
		await withSite(async (files) => {
			const original = readFileSync(files.lock, 'utf8')
			const stopped: string[] = []
			await expect(
				assertDevReloadsLock(
					files.site,
					server(stopped, { reports: 'first' }),
					pages(files),
					TIMEOUTS,
				),
			).rejects.toThrow('while src/drafts/probe/draft.ts restarted it')
			expect(readFileSync(files.lock, 'utf8')).toBe(original)
			expect(stopped).toEqual(['stopped'])
		})
	})

	it('fails when the edit of the draft does not restart astro dev', async () => {
		await withSite(async (files) => {
			const stopped: string[] = []
			await expect(
				assertDevReloadsLock(
					files.site,
					server(stopped, { draftRestarts: false }),
					pages(files),
					TIMEOUTS,
				),
			).rejects.toThrow(
				'astro dev did not restart 200 ms after src/drafts/probe/draft.ts changed',
			)
			expect(stopped).toEqual(['stopped'])
		})
	})

	it('runs the race again when the replay line does not come, and passes on a later attempt', async () => {
		await withSite(async (files) => {
			const stopped: string[] = []
			await assertDevReloadsLock(
				files.site,
				server(stopped, { replayFrom: RACE_ATTEMPTS }),
				pages(files),
				TIMEOUTS,
			)
			expect(stopped).toEqual(['stopped'])
		})
	})

	it('fails when no race attempt logs the replay of the lock change', async () => {
		await withSite(async (files) => {
			const original = readFileSync(files.lock, 'utf8')
			const stopped: string[] = []
			await expect(
				assertDevReloadsLock(
					files.site,
					server(stopped, { replayFrom: Infinity }),
					pages(files),
					TIMEOUTS,
				),
			).rejects.toThrow(`never logged "${LOCK_REPLAY_LOG}" for an invalid lock`)
			expect(readFileSync(files.lock, 'utf8')).toBe(original)
			expect(stopped).toEqual(['stopped'])
		})
	})

	it('fails when a valid lock saved during a restart never reaches the home page', async () => {
		await withSite(async (files) => {
			const original = readFileSync(files.lock, 'utf8')
			const stopped: string[] = []
			await expect(
				assertDevReloadsLock(files.site, server(stopped), pages(files, 'stale'), TIMEOUTS),
			).rejects.toThrow(
				'after a valid lock was saved while src/drafts/probe/draft.ts restarted it',
			)
			expect(readFileSync(files.lock, 'utf8')).toBe(original)
			expect(stopped).toEqual(['stopped'])
		})
	})

	it('fails when the page renders the rejected lock while it is invalid', async () => {
		await withSite(async (files) => {
			const stopped: string[] = []
			const fetchPage = pages(files)
			await expect(
				assertDevReloadsLock(
					files.site,
					server(stopped),
					async (url) => {
						const html = await fetchPage(url)
						return url.endsWith(`/${files.locale}/`)
							? `${html}${readFileSync(files.lock, 'utf8')}`
							: html
					},
					TIMEOUTS,
				),
			).rejects.toThrow(`(and not "${DEV_RELOAD_INVALID_TITLE}")`)
			expect(stopped).toEqual(['stopped'])
		})
	})

	it("does not take the content layer's error for the setup's report of a lock saved during a restart", async () => {
		await withSite(async (files) => {
			const stopped: string[] = []
			await expect(
				assertDevReloadsLock(
					files.site,
					server(stopped, { reports: 'content' }),
					pages(files),
					TIMEOUTS,
				),
			).rejects.toThrow('so no setup read it')
			expect(stopped).toEqual(['stopped'])
		})
	})

	it('fails when the pages answer a lock saved during a restart instead of the last valid setup', async () => {
		await withSite(async (files) => {
			const stopped: string[] = []
			await expect(
				assertDevReloadsLock(files.site, server(stopped), pages(files, 'race'), TIMEOUTS),
			).rejects.toThrow('of the last valid setup (request 1 of 3)')
			expect(stopped).toEqual(['stopped'])
		})
	})

	it('fails when the site has no draft to restart astro dev with', async () => {
		await withSite(async (files) => {
			rmSync(join(files.site, 'src', 'drafts'), { recursive: true })
			const stopped: string[] = []
			await expect(
				assertDevReloadsLock(files.site, server(stopped), pages(files), TIMEOUTS),
			).rejects.toThrow('no draft whose edit restarts astro dev')
			expect(stopped).toEqual([])
		})
	})

	it('fails when the server never serves the title from the lock', async () => {
		await withSite(async (files) => {
			const stopped: string[] = []
			await expect(
				assertDevReloadsLock(files.site, server(stopped), async () => undefined, TIMEOUTS),
			).rejects.toThrow('astro dev did not serve')
			expect(stopped).toEqual(['stopped'])
		})
	})
})

describe('assertInitSite', () => {
	const COMMIT = 'c'.repeat(40)
	const VERSION = '0.7.1'
	const REPOSITORY = 'owner/core'
	const TARBALL = 'core.tgz'
	const FONTS = ['ubuntu-v9-latin-regular.woff2', 'ubuntu-v9-latin-700.woff2']
	// the skeleton's site.yaml has the one locale en
	const NOT_FOUND = ['404.html', 'en/404.html']
	const DEMO: SiteManifest = {
		dependencies: Object.fromEntries(SITE_PEERS.map((name) => [name, '^1.0.0'])),
	}
	// as pnpm 12.29.0 prints it
	const ignoredBuilds = (packages: string) =>
		`Error: ${IGNORED_BUILDS}\n\n  × adding a new package\n  ╰─▶ Ignored build scripts: ${packages}\n`
	const ok = (output = '') => ({ status: 0, output })
	const workflow = (uses: string) => `jobs:\n  site:\n    uses: ${uses}\n    permissions: {}\n`
	const expectedUses = (commit: string) =>
		`${REPOSITORY}/.github/workflows/site.yml@${commit} # v${VERSION}`

	type Fake = {
		recorded?: string
		addFails?: string
		addPasses?: boolean
		initOutput?: string
		uses?: string
		packageManager?: string | null
		wrappers?: readonly string[]
		failGate?: string
		fonts?: readonly string[]
		notFound?: readonly string[]
		lost?: InitEdit
	}
	const write = (file: string, text = '') => {
		mkdirSync(dirname(file), { recursive: true })
		writeFileSync(file, text)
	}
	// the owner's steps on a temp site: pnpm add installs the core, init writes the manifest, the
	// workflow and the wrappers, the build writes dist
	const runFake = (
		fake: Fake,
		check: (site: string, runners: InitSiteRunners, calls: string[]) => void,
	) => {
		const site = mkdtempSync(join(tmpdir(), `${INIT_SITE}-`))
		write(join(site, 'package.json'), '{}')
		const calls: string[] = []
		const runners: InitSiteRunners = {
			pnpm: (_cwd, args, env) => {
				calls.push(`pnpm ${args.join(' ')}${env ? ` ${JSON.stringify(env)}` : ''}`)
				if (args[0] === 'add') {
					const core = join(site, 'node_modules', '@picasso-ai/astrum-scena')
					write(
						join(core, 'package.json'),
						JSON.stringify({
							version: VERSION,
							repository: { url: `git+https://github.com/${REPOSITORY}.git` },
						}),
					)
					for (const font of FONTS)
						write(join(core, 'templates/site/public/fonts/ubuntu', font))
					if (fake.recorded !== undefined)
						write(join(core, BUILD_COMMIT_FILE), `${fake.recorded}\n`)
					return fake.addPasses
						? ok('Ignored build scripts: esbuild')
						: { status: 1, output: fake.addFails ?? ignoredBuilds('esbuild@0.28.2') }
				}
				if (args[0] === 'exec' && args[2] === 'init') {
					writeSkeleton(site)
					const packageManager =
						fake.packageManager === undefined ? 'pnpm@11.14.0' : fake.packageManager
					write(
						join(site, 'package.json'),
						JSON.stringify(packageManager === null ? {} : { packageManager }),
					)
					write(join(site, CI_WORKFLOW), workflow(fake.uses ?? expectedUses(COMMIT)))
					for (const file of fake.wrappers ?? CONTACT_WRAPPERS) write(join(site, file))
					return ok(fake.initOutput ?? 'init OK')
				}
				if (args[0] === 'run')
					return ok(
						GATES.filter((gate) => gate !== fake.failGate)
							.map((gate) => `check ${gate} OK`)
							.join('\n'),
					)
				return ok()
			},
			build: () => {
				calls.push('build')
				for (const page of ['rights', 'status'])
					write(join(site, 'dist', page, 'index.html'))
				for (const page of fake.notFound ?? NOT_FOUND) write(join(site, 'dist', page))
				for (const font of fake.fonts ?? FONTS) write(join(site, 'dist/fonts/ubuntu', font))
				buildSkeleton(site, fake.lost)
				return ok()
			},
		}
		try {
			check(site, runners, calls)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	}
	const rejects = (fake: Fake, message: string) =>
		runFake({ recorded: COMMIT, ...fake }, (site, runners) =>
			expect(() => assertInitSite(site, TARBALL, DEMO, COMMIT, runners)).toThrow(message),
		)

	it('pins the core from the tarball and the peers at the demo ranges', () => {
		expect(initSiteAddArgs(TARBALL, DEMO)).toEqual([
			'add',
			'--save-exact',
			`./${TARBALL}`,
			...SITE_PEERS.map((name) => `${name}@^1.0.0`),
		])
		expect(() => initSiteAddArgs(TARBALL, { dependencies: {} })).toThrow(
			'does not depend on astro',
		)
	})

	it('runs add, approve-builds, init, install, check:site in CI and the build, then the edits', () =>
		runFake({ recorded: COMMIT }, (site, runners, calls) => {
			assertInitSite(site, TARBALL, DEMO, COMMIT, runners)
			expect(calls).toEqual([
				`pnpm ${initSiteAddArgs(TARBALL, DEMO).join(' ')}`,
				`pnpm ${EXEC_BEFORE_APPROVAL_ARGS.join(' ')}`,
				`pnpm ${APPROVE_BUILDS_ARGS.join(' ')}`,
				'pnpm exec astrum-scena init',
				'pnpm install',
				`pnpm run ${SITE_GATES_SCRIPT} {"CI":"true"}`,
				'build',
				'pnpm exec astrum-scena config resolve',
				`pnpm run ${SITE_GATES_SCRIPT} {"CI":"true"}`,
				'build',
			])
		}))

	it('fails when the owner cannot approve the build of esbuild', () =>
		runFake({ recorded: COMMIT }, (site, runners) => {
			const pnpm: InitSiteRunners['pnpm'] = (cwd, args, env) =>
				args[0] === APPROVE_BUILDS_ARGS[0]
					? { status: 1, output: 'ERR_PNPM_NO_PKG' }
					: runners.pnpm(cwd, args, env)
			expect(() => assertInitSite(site, TARBALL, DEMO, COMMIT, { ...runners, pnpm })).toThrow(
				`pnpm ${APPROVE_BUILDS_ARGS.join(' ')}`,
			)
		}))

	it('fails when pnpm exec of the core fails before the approval of esbuild', () =>
		runFake({ recorded: COMMIT }, (site, runners) => {
			const pnpm: InitSiteRunners['pnpm'] = (cwd, args, env) =>
				args.join(' ') === EXEC_BEFORE_APPROVAL_ARGS.join(' ')
					? { status: 1, output: 'unknown command' }
					: runners.pnpm(cwd, args, env)
			expect(() => assertInitSite(site, TARBALL, DEMO, COMMIT, { ...runners, pnpm })).toThrow(
				`pnpm exec astrum-scena --help before pnpm ${APPROVE_BUILDS_ARGS.join(' ')}`,
			)
		}))

	it('fails when pnpm add exits with 0 before the approval of esbuild', () =>
		rejects({ addPasses: true }, `pnpm add exited with 0`))

	it('fails naming an edit the build loses', () => {
		rejects({ lost: 'title' }, '"site.yaml"')
		rejects({ lost: 'canonical' }, '"site.yaml"')
		rejects({ lost: 'accent' }, '"theme accent"')
		rejects({ lost: 'point' }, `"${INIT_EDITS.point}"`)
	})

	it('fails on another failure of pnpm add', () =>
		rejects({ addFails: 'ERR_PNPM_FETCH_404' }, 'pnpm add'))

	it('fails when the ignored build scripts of pnpm add do not name esbuild', () =>
		rejects({ addFails: ignoredBuilds('sharp@0.34.5') }, 'pnpm add'))

	it('fails when the packed core records no build commit or another one', () => {
		runFake({}, (site, runners) =>
			expect(() => assertInitSite(site, TARBALL, DEMO, COMMIT, runners)).toThrow(
				BUILD_COMMIT_FILE,
			),
		)
		rejects({ recorded: 'd'.repeat(40) }, BUILD_COMMIT_FILE)
	})

	it('fails when init warns or writes no pnpm packageManager', () => {
		rejects({ initOutput: 'init WARN: no commit' }, 'init warned')
		rejects({ packageManager: null }, 'packageManager')
		rejects({ packageManager: 'npm@11.0.0' }, 'packageManager')
	})

	it('fails unless the workflow runs site.yml of the commit at the version, in full', () => {
		rejects({ uses: expectedUses('e'.repeat(40)) }, CI_WORKFLOW)
		rejects({ uses: `${expectedUses(COMMIT)}.1` }, CI_WORKFLOW)
		rejects({ uses: `other/${expectedUses(COMMIT)}` }, CI_WORKFLOW)
	})

	it('fails without the contact wrappers', () =>
		rejects({ wrappers: CONTACT_WRAPPERS.slice(1) }, CONTACT_WRAPPERS[0]))

	it('fails when a gate reports no OK', () => rejects({ failGate: 'content' }, 'content'))

	it('fails when the build serves no font of the skeleton', () =>
		rejects({ fonts: FONTS.slice(1) }, FONTS[0]!))

	it("fails naming a not-found page the build did not write, the root one or a locale's", () => {
		rejects({ notFound: ['en/404.html'] }, 'wrote no dist/404.html')
		rejects({ notFound: ['404.html'] }, 'wrote no dist/en/404.html')
	})
})

// the edit a fake build loses, or renders wrong: an accent with an alpha, a class that only starts
// like the footer's
type InitEdit = 'title' | 'canonical' | 'accent' | 'alpha' | 'point' | 'class'
const SKELETON_ACCENT = '#fcbf00'

// the parts of the init skeleton the edits touch
function writeSkeleton(site: string): void {
	writeFileSync(
		join(site, 'site.yaml'),
		'origin: https://example.com\nidentity:\n    title:\n        en: Example\ncontent:\n    locales:\n        - en\n',
	)
	mkdirSync(join(site, 'src', 'theme'), { recursive: true })
	writeFileSync(
		join(site, 'src', 'theme', 'theme.css'),
		`@theme {\n\t--color-accent-fixed: ${SKELETON_ACCENT};\n}\n`,
	)
}

// a build of the skeleton that renders what site.yaml, the theme and the footer replacement say,
// except the edit it loses
function buildSkeleton(site: string, lost?: InitEdit): void {
	const yaml = readFileSync(join(site, 'site.yaml'), 'utf8')
	const origin = lost === 'canonical' ? 'https://example.com' : /^origin: (\S+)$/m.exec(yaml)![1]
	const title = lost === 'title' ? 'Example' : /title:\n\s+en: (.+)$/m.exec(yaml)![1]
	const theme = readFileSync(join(site, 'src', 'theme', 'theme.css'), 'utf8')
	const edited = /--color-accent-fixed: (#\w+);/.exec(theme)![1]
	const accent = lost === 'accent' ? SKELETON_ACCENT : lost === 'alpha' ? `${edited}00` : edited
	const point =
		existsSync(join(site, 'src', 'overrides', 'footer-copyright.astro')) && lost !== 'point'
	const copyright = point
		? '<span data-init-edit="footer-copyright">Example, 2026</span>'
		: 'Copyright'
	mkdirSync(join(site, 'dist', 'en', 'contacts'), { recursive: true })
	writeFileSync(
		join(site, 'dist', 'en', 'contacts', 'index.html'),
		`<title>Contacts — ${title}</title>\n<link rel="canonical" href="${origin}/en/contacts/">\n<p class="${lost === 'class' ? 'site-footer__copyright-x' : 'site-footer site-footer__copyright'}">\n\t${copyright}\n</p>\n`,
	)
	mkdirSync(join(site, 'dist', '_astro'), { recursive: true })
	writeFileSync(
		join(site, 'dist', '_astro', 'shell.css'),
		`:root{--color-accent-fixed:${accent}}`,
	)
}

describe('assertInitSiteEdits', () => {
	const runners = (calls: string[], lost?: InitEdit): InitSiteRunners => ({
		pnpm: (_cwd, args) => {
			calls.push(`pnpm ${args.join(' ')}`)
			return { status: 0, output: '' }
		},
		build: (site) => {
			calls.push('build')
			buildSkeleton(site, lost)
			return { status: 0, output: '' }
		},
	})
	const withSkeleton = (check: (site: string) => void) => {
		const site = mkdtempSync(join(tmpdir(), `${INIT_SITE}-edits-`))
		try {
			writeSkeleton(site)
			check(site)
		} finally {
			rmSync(site, { recursive: true, force: true })
		}
	}

	it('writes the config, the accent and the replacement, then resolves, checks and builds', () =>
		withSkeleton((site) => {
			const calls: string[] = []
			assertInitSiteEdits(site, runners(calls))
			expect(calls).toEqual([
				'pnpm exec astrum-scena config resolve',
				`pnpm run ${SITE_GATES_SCRIPT}`,
				'build',
			])
			const yaml = readFileSync(join(site, 'site.yaml'), 'utf8')
			expect(yaml).toContain(`origin: ${INIT_EDITS.origin}`)
			expect(yaml).toContain(`en: ${INIT_EDITS.title}`)
			expect(readFileSync(join(site, 'src', 'theme', 'theme.css'), 'utf8')).toContain(
				`--color-accent-fixed: ${INIT_EDITS.accent};`,
			)
		}))

	it('names each edit the build loses', () => {
		for (const [lost, name] of [
			['title', '"site.yaml"'],
			['canonical', '"site.yaml"'],
			['accent', '"theme accent"'],
			['alpha', '"theme accent"'],
			['point', `"${INIT_EDITS.point}"`],
			['class', `"${INIT_EDITS.point}"`],
		] as const)
			withSkeleton((site) =>
				expect(() => assertInitSiteEdits(site, runners([], lost))).toThrow(name),
			)
	})

	it('fails when the theme does not declare the accent once', () =>
		withSkeleton((site) => {
			writeFileSync(join(site, 'src', 'theme', 'theme.css'), '@theme {}\n')
			expect(() => assertInitSiteEdits(site, runners([]))).toThrow('"theme accent"')
		}))

	it('fails on a step that fails after the edits', () =>
		withSkeleton((site) => {
			const failing: InitSiteRunners = {
				...runners([]),
				pnpm: (_cwd, args) =>
					args[0] === 'run'
						? { status: 1, output: 'check content FAIL' }
						: { status: 0, output: '' },
			}
			expect(() => assertInitSiteEdits(site, failing)).toThrow(
				`pnpm ${SITE_GATES_SCRIPT} after the edits`,
			)
		}))
})

describe('siteDevEnv', () => {
	// without it, the first dev of a fresh site on a synced volume restarts mid content sync
	it("turns off Astro's update check and keeps the rest of the environment", () =>
		expect(siteDevEnv({ PATH: '/bin' })).toEqual({
			PATH: '/bin',
			ASTRO_DISABLE_UPDATE_CHECK: 'true',
		}))
})

describe('ownerEnv', () => {
	it("drops the setting pnpm gives its scripts, as an owner's shell lacks it", () =>
		expect(ownerEnv({ PATH: '/bin', [VERIFY_DEPS_SKIP]: 'false' }, { CI: 'true' })).toEqual({
			PATH: '/bin',
			CI: 'true',
		}))
})

describe('the packed migrate-wp', () => {
	it('joins the packed demo manifest from its tarball beside it', () => {
		const site = {
			packageManager: 'pnpm@11.0.0',
			dependencies: { '@picasso-ai/astrum-scena': 'file:./core-0.1.0.tgz' },
		}
		expect(migrationManifest(site, 'migrate-wp-0.1.0.tgz')).toEqual({
			packageManager: 'pnpm@11.0.0',
			dependencies: {
				'@picasso-ai/astrum-scena': 'file:./core-0.1.0.tgz',
				[MIGRATE_WP]: 'file:./migrate-wp-0.1.0.tgz',
			},
		})
	})

	it('passes a --help that lists every subcommand and names a missing one', () => {
		const output = [
			'usage: astrum-scena-migrate-wp <command> [options]',
			'',
			'commands:',
			'  normalize     parse the export',
			'  errata:check  check the errata',
		].join('\n')
		expect(migrateWpHelpProblems({ status: 0, output }, ['normalize', 'errata:check'])).toEqual(
			[],
		)
		expect(migrateWpHelpProblems({ status: 0, output }, ['normalize', 'masters:map'])).toEqual([
			'astrum-scena-migrate-wp --help does not list masters:map',
		])
	})

	it('opens the migration phase in site.yaml at the default paths, keeping a section it has open', () => {
		expect(openMigrationConfig('# the site\nschemaVersion: 4\n')).toBe(
			'# the site\nschemaVersion: 4\nmigration: {}\n',
		)
		const text = 'schemaVersion: 4\nmigration:\n  dataDir: data/wp\n'
		expect(openMigrationConfig(text)).toBe(text)
		expect(openMigrationConfig(`${text}  closed: true\n`)).toBe(text)
	})

	it('writes an errata log whose corrections all carry the reference locale', () => {
		const { referenceLocale } = loadSiteSection(
			resolve(import.meta.dirname, '..', 'demo'),
			'content',
		)
		const log = parseYaml(errataLog(referenceLocale)) as {
			version: number
			corrections: { locale: string }[]
		}
		expect(log.version).toBe(1)
		expect(log.corrections).toHaveLength(1)
		expect(log.corrections.map(({ locale }) => locale)).toEqual([referenceLocale])
	})

	it('closes the migration phase in site.yaml, keeping the rest of the text', () => {
		const text = '# the site\nschemaVersion: 4\nmigration:\n  dataDir: data/wp\n'
		expect(closedMigrationConfig(text)).toBe(
			'# the site\nschemaVersion: 4\nmigration:\n  dataDir: data/wp\n  closed: true\n',
		)
		expect(closedMigrationConfig('schemaVersion: 4\n')).toBe(
			'schemaVersion: 4\nmigration:\n  closed: true\n',
		)
	})

	const VERSION = '0.8.3'
	const CLOSED = `the site closed its migration phase (migration.closed in ${SITE_LOCK_PATH}; ${SITE_EDIT_HINT})`
	const ok = (output: string) => ({ status: 0, output })
	const failed = (output: string) => ({ status: 1, output })
	const left = (root: string) =>
		`${root}/import-wp: installed at ${VERSION}, and no installed package ships it any more`
	const phase: MigrationPhaseRuns = {
		openInstall: ok(
			`install OK (core ${VERSION}: 9 skills, 4 agents; ${MIGRATE_WP} ${VERSION}: 1 skills; 2 written, 30 unchanged)`,
		),
		openCheck: ok(
			`check skills OK (9 skills, 4 agents of core ${VERSION}; ${MIGRATE_WP} ${VERSION}: 1 skills)\ncheck core-version OK (x)`,
		),
		openCommand: ok('errata:check OK\n  corrections: 1'),
		closedCheck: failed(
			`check core-version FAIL:\n  ${MIGRATE_WP} ${VERSION} is installed, but ${CLOSED}`,
		),
		closedInstall: failed(`install FAIL: ${CLOSED}`),
		closedCommand: failed(`errata:check FAIL: ${CLOSED}`),
		skillLeftCheck: failed(
			`check skills FAIL:\n  ${left('.agents/skills')}\n  ${left('.claude/skills')}`,
		),
		removedCheck: ok('check skills OK (…)\ncheck core-version OK (…)'),
	}

	it('passes a phase that installs, refuses when closed and clears once both are removed', () =>
		expect(migrationPhaseProblems(phase, [VERSION, VERSION], VERSION)).toEqual([]))

	it('names a run with the wrong exit or output, and a skill without the stamp', () => {
		const problems = migrationPhaseProblems(
			{
				...phase,
				openCommand: failed('errata:check FAIL: cannot read errata.yaml'),
				closedCommand: ok('errata:check OK'),
				closedInstall: failed(
					'install FAIL: the site closed its migration phase (site.yaml)',
				),
				skillLeftCheck: ok('check skills OK (…)'),
			},
			[VERSION, undefined],
			VERSION,
		)
		expect(problems).toHaveLength(5)
		expect(problems[0]).toContain(
			`import-wp is not installed into .agents/skills and .claude/skills with the stamp ${VERSION}`,
		)
		expect(problems[1]).toContain(
			'astrum-scena-migrate-wp errata:check in the open phase: expected exit 0',
		)
		expect(problems[1]).toContain(JSON.stringify('corrections: 1'))
		expect(problems[2]).toContain('astrum-scena install in the closed phase: expected exit 1')
		expect(problems[2]).toContain(JSON.stringify(RESOLVE_HINT))
		expect(problems[3]).toContain(
			'astrum-scena-migrate-wp in the closed phase: expected exit 1',
		)
		expect(problems[4]).toContain('astrum-scena check with import-wp left: expected exit 1')
		expect(problems[4]).toContain(JSON.stringify(left('.claude/skills')))
	})

	it('fails a bin that does not run, with its output', () => {
		const [problem] = migrateWpHelpProblems({ status: 1, output: 'Cannot find module' })
		expect(problem).toContain('astrum-scena-migrate-wp --help exited with 1')
		expect(problem).toContain('Cannot find module')
	})
})
