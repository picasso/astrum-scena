import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'
import { stringify } from 'yaml'

import { buildSiteConfig, contentConfig } from '../../config/__fixtures__/site-config.ts'
import { writeSiteFiles } from '../../config/__fixtures__/site-files.ts'
import { site } from '../../config/site.ts'
import { siteRoot as demoRoot } from '../../config/site-root.ts'
import { CORE_ROOT } from '../../core-root.ts'
import { cleanSite, ORIGIN, page, urlset } from '../../lib/built-site/__fixtures__/dist.ts'
import { PAGE_BUDGET_PATH } from '../../lib/built-site/page-budget.ts'
import { CORE_ONLY_CLASS } from '../../lib/built-site/tailwind.ts'
import {
	everyVariantCss,
	expectedVariantCss,
	variantSignatures,
} from '../../lib/built-site/variants.ts'
import { siteRoutes } from '../../lib/content/routes.ts'
import { headerSources } from '../../lib/header-sources.ts'
import {
	buildImagePublicConfig,
	IMAGES_PUBLIC_RELATIVE_PATH,
	serializeImagePublicConfig,
} from '../../lib/images/public-config.ts'
import { headersFile } from '../../lib/security-headers.ts'
import { withRootRedirect } from '../../lib/site-files.ts'
import { readAlbumLayouts, selectVariantCss } from '../../lib/variant-css.ts'
import { runAstrumScena } from '../__fixtures__/index.ts'
import { coreSelectors } from './dist-check.ts'

const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-dist-check-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

function writeFiles(root: string, files: Readonly<Record<string, string>>): void {
	for (const [file, text] of Object.entries(files)) {
		mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
		writeFileSync(path.join(root, file), text)
	}
}

// a site without content, so without the CSS of an album layout, and a build of it that passes every
// check, its `_redirects` made of the rules in `public/` as the build makes it
let builtSites = 0
async function builtSite(redirects?: string, planned?: string[]): Promise<string> {
	const root = path.join(scratch, `built-site-${builtSites++}`)
	const base = buildSiteConfig()
	const config = buildSiteConfig({
		origin: ORIGIN,
		...(planned ? { addresses: { ...base.addresses, planned } } : {}),
		content: contentConfig(['en', 'ru'], 'en'),
		images: {
			...base.images,
			rights: { ...base.images.rights, webStatement: `${ORIGIN}/rights/` },
		},
	})
	writeSiteFiles(root, config)
	const images = buildImagePublicConfig(config.images)
	const indexed = [
		...['en', 'ru'].flatMap((locale) =>
			['', 'portfolio/', 'contacts/', 'articles/', 'courses/'].map(
				(segment) => `/${locale}/${segment}`,
			),
		),
		'/rights/',
	]
	const every = everyVariantCss(CORE_ROOT)
	const variants = expectedVariantCss(
		CORE_ROOT,
		{ ...selectVariantCss(config, readAlbumLayouts(root)), 'album-layout': [] },
		every,
	)
	const site = cleanSite()
	writeFiles(root, {
		...(redirects === undefined ? {} : { 'public/_redirects': redirects }),
		...Object.fromEntries(
			['categories', 'places', 'tags'].map((name) => [
				`src/content/config/${name}.yaml`,
				stringify({
					schemaVersion: 2,
					[name]:
						name === 'categories'
							? config.content.taxonomy.categories.map((id) => ({
									id,
									label: { en: id, ru: id },
								}))
							: [],
				}),
			]),
		),
		[IMAGES_PUBLIC_RELATIVE_PATH]: serializeImagePublicConfig(images),
		[PAGE_BUDGET_PATH]: 'schemaVersion: 1\npages:\n  - name: home\n    route: /en/\n',
	})
	writeFiles(path.join(root, 'dist'), {
		...Object.fromEntries(
			['sitemap-index.xml', 'robots.txt', '404.html', 'en/404.html', 'ru/404.html'].map(
				(file) => [file, site[file]!],
			),
		),
		...Object.fromEntries(
			[...indexed, '/status/'].map((route) => [`${route.slice(1)}index.html`, page(route)]),
		),
		'sitemap-0.xml': urlset(indexed),
		_redirects: withRootRedirect(redirects ?? '', siteRoutes(config)),
		_headers: headersFile({ ...headerSources(config, images), scriptHashes: [] }),
		'_astro/site.css': [
			`.${CORE_ONLY_CLASS} { color: red }`,
			...Object.values(variants)
				.flat()
				.map((file) => readFileSync(path.join(CORE_ROOT, file), 'utf8')),
		].join('\n'),
	})
	const budget = await runAstrumScena(root, ['dist', 'budget', '--write'])
	expect(budget.status, budget.stderr).toBe(0)
	return root
}

// an album of one photo in the site, without its page in the build
function addAlbum(root: string, fields: { status: string; unlisted?: boolean }): void {
	const text = (en: string) => ({ en, ru: en })
	writeFiles(root, {
		'src/content/albums/album.yaml': stringify({
			category: buildSiteConfig().content.taxonomy.categories[0],
			title: text('Album'),
			description: text(''),
			coverId: 'photo',
			photoIds: ['photo'],
			...fields,
		}),
		'src/content/photos/photo.yaml': stringify({
			title: text('Photo'),
			status: fields.status,
			publishedAt: '2026-01-02',
		}),
	})
}

const variantProblems = async (root: string): Promise<string[]> => {
	const { stderr } = await runAstrumScena(root, ['dist', 'check'])
	return stderr.split('\n').filter((line) => line.startsWith('  - variants: '))
}

describe('dist check', () => {
	it('fails on a missing build and names the directory', async () => {
		const result = await runAstrumScena(demoRoot, ['dist', 'check', '--dist', 'no-such-dist'])
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('dist check FAIL: no-such-dist/ missing; run astro build')
	})

	it('reports the problems of every check at once', async () => {
		mkdirSync(path.join(scratch, 'en'), { recursive: true })
		writeFileSync(
			path.join(scratch, 'en', 'index.html'),
			'<img src="https://foreign.example/a.avif">',
		)
		const result = await runAstrumScena(demoRoot, ['dist', 'check', '--dist', scratch])
		expect(result.status).toBe(1)
		for (const problem of [
			'seo: dist lacks sitemap-index.xml',
			'variants: menu-effect: the selected variant',
			'headers: dist lacks _headers',
			'tailwind: the CSS of dist/_astro lacks',
			'images: en/index.html loads an image from a foreign host: https://foreign.example/a.avif',
		])
			expect(result.stderr).toContain(problem)
	})

	it('holds _headers to the Web Analytics setting of the site', async () => {
		const root = path.join(scratch, 'analytics-site')
		cpSync(demoRoot, root, {
			recursive: true,
			filter: (source) => !/(^|\/)(node_modules|dist|\.astro)$/.test(source),
		})
		writeSiteFiles(root, { ...site, analytics: { cloudflare: true } })
		const dist = path.join(root, 'dist')
		mkdirSync(dist)
		const headerProblems = async (cloudflareAnalytics: boolean) => {
			const text = headersFile({
				turnstileOrigin: 'https://challenges.cloudflare.com',
				cloudflareAnalytics,
				scriptHashes: [],
			})
			writeFileSync(path.join(dist, '_headers'), text)
			const { stderr } = await runAstrumScena(root, ['dist', 'check'])
			// the empty build fails the other checks, which shows that the command ran them
			expect(stderr).toContain('seo: dist lacks sitemap-index.xml')
			return stderr.split('\n').filter((line) => line.startsWith('  - headers: '))
		}
		expect(await headerProblems(true)).toEqual([])
		expect(await headerProblems(false)).toEqual([
			'  - headers: the CSP script-src lacks https://static.cloudflareinsights.com',
			'  - headers: the CSP connect-src lacks https://cloudflareinsights.com',
			expect.stringContaining('_headers differs from the file the build generates'),
		])
	})

	it('says nothing of redirects that keep the contract or of a site without them', async () => {
		const none = await runAstrumScena(await builtSite(), ['dist', 'check'])
		expect(none.stderr).toBe('')
		expect(none.status).toBe(0)
		expect(none.stdout).toMatch(/^dist check OK /)
		const kept = await builtSite('# legacy\n/old/ /en/articles/ 301\n/older/ /ru/ 301\n')
		expect(await runAstrumScena(kept, ['dist', 'check'])).toEqual(none)
	})

	it('warns about each redirect outside the contract and passes', async () => {
		const root = await builtSite(
			[
				'# legacy',
				'/found/ /en/ 302',
				'/twice/ /en/ 301',
				'/twice/ /ru/ 301',
				'/first/ /status/ 301',
				'/status/ /en/ 301',
			].join('\n'),
		)
		const result = await runAstrumScena(root, ['dist', 'check'])
		expect(result.stderr.trimEnd().split('\n')).toEqual(
			[
				'line 2: only status 301 is allowed',
				'line 4: duplicate source "/twice/"',
				'line 6: source collides with a protected route',
				'line 6: source collides with an existing content route',
				'line 5: redirect chain or loop from "/first/" through "/status/"',
			].map((violation) => `warn  redirects: public/_redirects ${violation}`),
		)
		expect(result.status).toBe(0)
		expect(result.stdout).toMatch(/^dist check OK /)
	})

	it('shows the redirect warnings beside a problem that fails the build', async () => {
		const root = await builtSite('/old/ /en/gone/ 302\n')
		const result = await runAstrumScena(root, ['dist', 'check'])
		expect(result.status).toBe(1)
		expect(result.stderr.trimEnd().split('\n')).toEqual([
			'warn  redirects: public/_redirects line 1: only status 301 is allowed',
			'warn  redirects: public/_redirects line 1: target "/en/gone/" is not a published route',
			'dist check FAIL (dist, 1):',
			'  - seo: _redirects sends /old/ to /en/gone/, which is not built',
		])
	})

	it('lets the links to a planned section pass, and warns where no page links to it', async () => {
		const check = async (planned?: string[]) => {
			const root = await builtSite(undefined, planned)
			const file = path.join(root, 'dist/en/contacts/index.html')
			const link = '<a href="/en/tours/north/">Tours</a></body>'
			writeFileSync(file, readFileSync(file, 'utf8').replace('</body>', link))
			return runAstrumScena(root, ['dist', 'check'])
		}
		const planned = await check(['/{lang}/tours/'])
		expect(planned.status, planned.stderr).toBe(0)
		expect(planned.stderr.trimEnd()).toBe(
			'warn  seo: no page links to /ru/tours/ of addresses.planned',
		)
		const broken = await check()
		expect(broken.status).toBe(1)
		expect(broken.stderr).toContain('links to /en/tours/north/, which is not built')
	})

	it('warns about a form without a Turnstile key, and fails when the key is required', async () => {
		const root = await builtSite()
		const file = path.join(root, 'dist/en/contacts/index.html')
		const html = readFileSync(file, 'utf8')
		const form = (key: string) =>
			html.replace(
				'</body>',
				`<form class="contact-form" data-locale="en" ${key}></form></body>`,
			)
		const check = async (key: string, ...options: string[]) => {
			writeFileSync(file, form(key))
			return runAstrumScena(root, ['dist', 'check', ...options])
		}
		const problem =
			'form: en/contacts/index.html built without PUBLIC_TURNSTILE_SITE_KEY, so the form rejects every message'
		for (const keyless of ['data-site-key=""', 'data-site-key']) {
			const warned = await check(keyless)
			expect(warned.status, warned.stderr).toBe(0)
			expect(warned.stderr).toContain(`warn  ${problem}`)
			const failed = await check(keyless, '--require-form-key')
			expect(failed.status).toBe(1)
			expect(failed.stderr).toContain(`  - ${problem}`)
		}
		const keyed = await check('data-site-key="0x4"', '--require-form-key')
		expect(keyed.status, keyed.stderr).toBe(0)
		expect(keyed.stderr).toBe('')
	})

	const LAYOUT = buildSiteConfig().album.layout

	it('asks for the CSS of the album layout once an album has a page', async () => {
		const root = await builtSite()
		expect((await runAstrumScena(root, ['dist', 'check'])).status).toBe(0)
		addAlbum(root, { status: 'draft' })
		expect((await runAstrumScena(root, ['dist', 'check'])).status).toBe(0)
		const missing = [
			expect.stringContaining(`album-layout: the selected variant ${LAYOUT} is missing`),
		]
		addAlbum(root, { status: 'published' })
		expect(await variantProblems(root)).toEqual(missing)
		addAlbum(root, { status: 'published', unlisted: true })
		expect(await variantProblems(root)).toEqual(missing)
	})

	it('fails on the CSS of an album layout in a build without album pages', async () => {
		const root = await builtSite()
		const file = everyVariantCss(CORE_ROOT)['album-layout'].find((name) =>
			name.endsWith(`/${LAYOUT}.css`),
		)!
		writeFiles(path.join(root, 'dist'), {
			'_astro/album.css': readFileSync(path.join(CORE_ROOT, file), 'utf8'),
		})
		expect(await variantProblems(root)).toEqual([
			expect.stringContaining(`album-layout: the unselected variant ${LAYOUT} is in dist`),
		])
	})

	it("finds a signature for every variant stylesheet of the core's sources", () => {
		const every = everyVariantCss(CORE_ROOT)
		const signatures = variantSignatures(coreSelectors(CORE_ROOT), every)
		expect([...signatures.keys()].sort()).toEqual(Object.values(every).flat().sort())
	})
})
