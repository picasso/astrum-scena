import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'
import { parse, stringify } from 'yaml'

import { buildSiteConfig, contentConfig } from '../../config/__fixtures__/site-config.ts'
import { writeSiteFiles } from '../../config/__fixtures__/site-files.ts'
import { loadSiteConfig } from '../../config/loader.ts'
import { SITE_LOCK_PATH } from '../../config/lock.ts'
import { CORE_ROOT } from '../../core-root.ts'
import { handleContact } from '../../lib/contact/handle.ts'
import { contentSecurityPolicy } from '../../lib/security-headers.ts'
import { runAstrumScena } from '../__fixtures__/index.ts'
import type { HttpFetch, HttpInit } from '../http.ts'

// a deployed site as a table of answers by URL, checked with the config of a two-locale site

const ORIGIN = 'https://demo.example.com'
const PREVIEW = 'https://abc123.demo.pages.dev'
const MEDIA = 'https://media.example.com'
const WWW = 'https://www.demo.example.com/en/portfolio/?live-check=1'
const BEACON = '<script src="https://stats.example.com/beacon.min.js"></script>'

const PAGES_COMMENT = '<!-- Cloudflare Pages Analytics -->'
const PAGES_BEACON = `${PAGES_COMMENT}${BEACON}${PAGES_COMMENT}`

const SCRIPT_SOURCE = 'https://static.cloudflareinsights.com'
const REPORT_SOURCE = 'https://cloudflareinsights.com'
const policy = (cloudflareAnalytics: boolean): string =>
	contentSecurityPolicy({
		turnstileOrigin: 'https://challenge.example.com',
		cloudflareAnalytics,
		scriptHashes: [],
	})
const CSP = policy(true)
const home = (csp?: string, body = BEACON): Answer => ({
	body,
	headers: csp === undefined ? {} : { 'content-security-policy': csp },
})

// the server markup of the form: of this core, and of one up to 0.11, whose form was a React island
const FORM = '<form class="contact-form" method="post" novalidate data-locale="en">'
const REACT_FORM =
	'<astro-island component-export="ContactForm" ssr client="load"><form class="contact-form" noValidate="">'

const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-live-check-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

let sites = 0
function site({
	redirects,
	media = true,
	content = contentConfig(['en', 'ru'], 'en'),
}: {
	redirects?: string
	media?: boolean
	content?: ReturnType<typeof contentConfig>
} = {}): string {
	const root = path.join(scratch, `site-${sites++}`)
	mkdirSync(path.join(root, 'public'), { recursive: true })
	const config = buildSiteConfig({ origin: ORIGIN, content })
	const { publicPath, ...images } = config.images
	writeSiteFiles(root, {
		...config,
		images: { ...images, ...(media ? { publicOrigin: MEDIA } : { publicPath }) },
	})
	if (redirects !== undefined) writeFileSync(path.join(root, 'public', '_redirects'), redirects)
	return root
}

type Answer = { status?: number; body?: string; headers?: Record<string, string> } | Error
type Answers = Record<string, Answer | ((init: HttpInit) => Answer)>

const sitemap = (...urls: string[]): string => urls.map((url) => `<loc>${url}</loc>`).join('')
const redirect = (location: string, status = 301): Answer => ({ status, headers: { location } })

// the answers of a sound deployment at `origin`; its sitemap always names the configured origin
const sound = (origin = ORIGIN): Answers => ({
	[`GET ${origin}/sitemap-index.xml`]: { body: sitemap(`${ORIGIN}/sitemap-0.xml`) },
	[`GET ${origin}/sitemap-0.xml`]: { body: sitemap(`${ORIGIN}/en/`, `${ORIGIN}/ru/`) },
	[`GET ${origin}/en/`]: home(CSP),
	[`GET ${origin}/ru/`]: home(CSP),
	[`GET ${origin}/`]: redirect('/en/'),
	[`GET ${origin}/en/portfolio/`]: {
		body: `<link rel="preconnect" href="${MEDIA}/"><img srcset="${MEDIA}/a/400w-1.avif 400w">`,
	},
	[`HEAD ${MEDIA}/a/400w-1.avif`]: { headers: { 'content-type': 'image/avif' } },
	[`POST ${origin}/api/contact`]: { status: origin === ORIGIN ? 400 : 403 },
	[`GET ${origin}/en/contacts/`]: { body: FORM },
	[`GET ${origin}/ru/contacts/`]: { body: FORM },
	[`GET ${WWW}`]: redirect(`${ORIGIN}/en/portfolio/?live-check=1`),
})

async function check(root: string, answers: Answers, ...args: string[]) {
	const requests: { request: string; init: HttpInit }[] = []
	let bodiesRead = 0
	const fetch: HttpFetch = async (url, init) => {
		const request = `${init.method} ${url}`
		requests.push({ request, init })
		const found = answers[request] ?? { status: 404 }
		const answer = typeof found === 'function' ? found(init) : found
		if (answer instanceof Error) throw answer
		const { status = 200, body = '', headers = {} } = answer
		return {
			ok: status >= 200 && status < 300,
			status,
			headers: { get: (name) => headers[name.toLowerCase()] ?? null },
			text: async () => {
				bodiesRead++
				return body
			},
		}
	}
	const result = await runAstrumScena(root, ['live', 'check', ...args], { fetch })
	const lines = `${result.stdout}${result.stderr}`.split('\n')
	return {
		...result,
		requests: requests.map(({ request }) => request),
		sent: requests,
		bodiesRead,
		failed: lines.filter((line) => line.startsWith('FAIL')).map((line) => line.slice(6)),
		warned: lines.filter((line) => line.startsWith('warn')).map((line) => line.slice(6)),
	}
}

describe('live check', () => {
	it('passes a sound site with a line per check, reading only', async () => {
		const result = await check(site(), sound())
		expect(result.stderr).toBe('')
		expect(result.status).toBe(0)
		expect(result.stdout.trimEnd().split('\n')).toEqual([
			`live check: ${ORIGIN}`,
			'ok    sitemap: 2 URLs return 200',
			'ok    redirects: 301 to the target of each rule (1)',
			`ok    media: 200 ${MEDIA}/a/400w-1.avif`,
			'ok    form: /api/contact answers 400 to an empty POST',
			'ok    form: the contacts page of each locale has it (2)',
			'live check OK',
		])
		expect(result.requests.filter((request) => !/^(?:GET|HEAD) /.test(request))).toEqual([
			`POST ${ORIGIN}/api/contact`,
		])
		expect(result.sent.every(({ init }) => init.redirect === 'manual')).toBe(true)
	})

	it('reads the body of every answer, which frees its connection', async () => {
		const result = await check(
			site(),
			{ ...sound(), [`GET ${ORIGIN}/ru/`]: { status: 500 } },
			'--www',
		)
		expect(result.bodiesRead).toBe(result.requests.length)
	})

	it('takes the default locale from the config, not the first of the fixtures', async () => {
		const www = `https://www.demo.example.com/ru/portfolio/?live-check=1`
		const answers = {
			...sound(),
			[`GET ${ORIGIN}/`]: redirect('/ru/'),
			[`GET ${ORIGIN}/ru/portfolio/`]: { body: `<img src="${MEDIA}/a/400w-1.avif">` },
			[`GET ${www}`]: redirect(`${ORIGIN}/ru/portfolio/?live-check=1`),
		}
		const root = site({ content: contentConfig(['ru', 'en'], 'ru') })
		const result = await check(root, answers, '--www')
		expect(result.status, result.stderr).toBe(0)
		expect(result.requests).toContain(`GET ${ORIGIN}/ru/portfolio/`)
		expect(result.requests).toContain(`GET ${www}`)
		expect(result.requests.filter((request) => request.includes('/en/portfolio/'))).toEqual([])

		const wrong = await check(root, { ...answers, [`GET ${ORIGIN}/`]: redirect('/en/') })
		expect(wrong.failed).toEqual([
			`redirect: ${ORIGIN}/: expected 301 -> ${ORIGIN}/ru/, got 301 -> ${ORIGIN}/en/`,
		])
	})

	it('checks another deployment on its own origin, where the form answers exactly 403', async () => {
		const answers = sound(PREVIEW)
		const result = await check(site(), answers, '--origin', `${PREVIEW}/`)
		expect(result.status, result.stderr).toBe(0)
		expect(result.requests).toContain(`GET ${PREVIEW}/ru/`)
		expect(result.requests.filter((request) => request.includes(ORIGIN))).toEqual([])

		answers[`POST ${PREVIEW}/api/contact`] = { status: 400 }
		const open = await check(site(), answers, '--origin', PREVIEW)
		expect(open.status).toBe(1)
		expect(open.failed).toEqual([
			'form: /api/contact answers 400 to an empty POST to *.pages.dev, expected 403',
		])
	})

	it.each([
		['the index lists no sitemap', 'sitemap-index.xml'],
		['a sitemap lists no page', 'sitemap-0.xml'],
	])('fails when %s', async (_, file) => {
		const answers = { ...sound(), [`GET ${ORIGIN}/${file}`]: { body: '<urlset></urlset>' } }
		const result = await check(site(), answers)
		expect(result.requests).toContain(`GET ${ORIGIN}/sitemap-index.xml`)
		expect(result.status).toBe(1)
		expect(result.failed).toEqual([`sitemap: no URLs in ${ORIGIN}/${file}`])
	})

	it('asks another deployment for the path of a URL that spells the origin differently', async () => {
		const result = await check(
			site(),
			{
				...sound(PREVIEW),
				[`GET ${PREVIEW}/sitemap-0.xml`]: {
					body: sitemap(`${ORIGIN}:443/en/`, 'https://DEMO.example.com/ru/?a=1'),
				},
				[`GET ${PREVIEW}/ru/?a=1`]: {},
			},
			'--origin',
			PREVIEW,
		)
		expect(result.status, result.stderr).toBe(0)
		expect(result.requests).toContain(`GET ${PREVIEW}/en/`)
		expect(result.requests).toContain(`GET ${PREVIEW}/ru/?a=1`)
	})

	it('reads every sitemap of the index', async () => {
		const result = await check(site(), {
			...sound(),
			[`GET ${ORIGIN}/sitemap-index.xml`]: {
				body: sitemap(`${ORIGIN}/sitemap-0.xml`, `${ORIGIN}/sitemap-1.xml`),
			},
			[`GET ${ORIGIN}/sitemap-1.xml`]: { body: sitemap(`${ORIGIN}/en/gone/`) },
		})
		expect(result.status).toBe(1)
		expect(result.failed).toEqual([`sitemap: 404 ${ORIGIN}/en/gone/`])
	})

	it('fails a sitemap URL of another origin instead of asking for it', async () => {
		const result = await check(site(), {
			...sound(),
			[`GET ${ORIGIN}/sitemap-0.xml`]: { body: sitemap(`${ORIGIN}.evil.example/en/`) },
		})
		expect(result.failed).toEqual([
			`sitemap: ${ORIGIN}/sitemap-0.xml lists ${ORIGIN}.evil.example/en/, which is not on ${ORIGIN}`,
		])
		expect(result.requests.filter((request) => request.includes('evil'))).toEqual([])
	})

	it.each([404, 301, 500])('names a page that answers %d and goes on', async (status) => {
		const result = await check(site(), { ...sound(), [`GET ${ORIGIN}/ru/`]: { status } })
		expect(result.status).toBe(1)
		expect(result.failed).toEqual([`sitemap: ${status} ${ORIGIN}/ru/`])
		expect(result.stdout).toContain('ok    form: /api/contact answers 400')
	})

	it('checks each exact rule of public/_redirects beside the root one', async () => {
		const root = site({
			redirects:
				'# legacy\n/old/ /en/ 301\n/splat/* /en/:splat 301\n/by/:id/ /en/:id/ 301\n/away/ /ru/ 301\n',
		})
		const answers = {
			...sound(),
			[`GET ${ORIGIN}/old/`]: redirect('/en/'),
			[`GET ${ORIGIN}/away/`]: redirect(`${ORIGIN}/ru/`),
		}
		const passed = await check(root, answers)
		expect(passed.status, passed.stderr).toBe(0)
		expect(passed.requests).toContain(`GET ${ORIGIN}/old/`)
		expect(passed.stdout).toContain('redirects: 301 to the target of each rule (3)')
		expect(passed.requests.filter((request) => /splat|:id/.test(request))).toEqual([])

		const wrong = await check(root, {
			...answers,
			[`GET ${ORIGIN}/old/`]: redirect('/ru/'),
			[`GET ${ORIGIN}/away/`]: redirect('/ru/', 302),
		})
		expect(wrong.requests).toContain(`GET ${ORIGIN}/old/`)
		expect(wrong.status).toBe(1)
		expect(wrong.failed.sort()).toEqual([
			`redirect: ${ORIGIN}/away/: expected 301 -> ${ORIGIN}/ru/, got 302 -> ${ORIGIN}/ru/`,
			`redirect: ${ORIGIN}/old/: expected 301 -> ${ORIGIN}/en/, got 301 -> ${ORIGIN}/ru/`,
		])
	})

	it('checks only the root redirect of a site without public/_redirects', async () => {
		const result = await check(site(), { ...sound(), [`GET ${ORIGIN}/`]: { status: 200 } })
		expect(result.failed).toEqual([
			`redirect: ${ORIGIN}/: expected 301 -> ${ORIGIN}/en/, got 200 -> (no location)`,
		])
	})

	it('sends the form an empty message its own handler rejects in validation', async () => {
		const result = await check(site(), sound())
		const { init } = result.sent.find(({ request }) => request.startsWith('POST'))!
		const url = `${ORIGIN}/api/contact`
		const answer = (body: string) =>
			handleContact(new Request(url, { method: 'POST', headers: init.headers!, body }), {})
		expect(init.body).toBe('{}')
		expect((await answer(init.body!)).status).toBe(400)
		// the same headers let a complete message past the origin check, up to the missing secrets
		const complete = {
			name: 'A',
			email: 'a@example.com',
			message: 'B',
			token: 't',
			locale: 'en',
		}
		expect((await answer(JSON.stringify(complete))).status).toBe(500)
	})

	it.each([200, 403, 404, 405, 429, 500])('fails when the form answers %d', async (status) => {
		const result = await check(site(), {
			...sound(),
			[`POST ${ORIGIN}/api/contact`]: { status },
		})
		expect(result.requests).toContain(`POST ${ORIGIN}/api/contact`)
		expect(result.status).toBe(1)
		expect(result.failed).toEqual([
			`form: /api/contact answers ${status} to an empty POST, expected 400`,
		])
	})

	it('fails a contacts page without the form', async () => {
		const result = await check(site(), { ...sound(), [`GET ${ORIGIN}/ru/contacts/`]: {} })
		expect(result.failed).toEqual(['form: /ru/contacts/ has no contact form'])

		const mention = { body: '<div class="contact-form__masthead"></div><form class="search">' }
		const other = await check(site(), { ...sound(), [`GET ${ORIGIN}/ru/contacts/`]: mention })
		expect(other.failed).toEqual(['form: /ru/contacts/ has no contact form'])
	})

	it('finds the form of a release whose form was a React island', async () => {
		const result = await check(site(), {
			...sound(),
			[`GET ${ORIGIN}/en/contacts/`]: { body: REACT_FORM },
			[`GET ${ORIGIN}/ru/contacts/`]: { body: REACT_FORM },
		})
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain('ok    form: the contacts page of each locale has it (2)')
	})

	type Lock = {
		collections: Record<string, unknown>
		site: {
			addresses?: unknown
			origin?: unknown
			content: { locales?: unknown }
			images: { publicOrigin?: unknown }
			album: { justified: Record<string, unknown> }
		}
	}
	function editLock(root: string, edit: (lock: Lock) => void): string {
		const file = path.join(root, SITE_LOCK_PATH)
		const lock = parse(readFileSync(file, 'utf8')) as Lock
		edit(lock)
		writeFileSync(file, stringify(lock))
		return root
	}

	// a rollback leaves the lock an earlier core resolved, with a key and versions this one lacks
	it('runs every check on the lock of an earlier core', async () => {
		const root = editLock(site(), (lock) => {
			lock.site.album.justified.tolerance = 0.25
			lock.collections.albums = 1
		})
		expect(() => loadSiteConfig(root)).toThrow()
		const result = await check(root, sound(), '--www', '--analytics')
		expect(result.requests).toContain(`GET ${ORIGIN}/sitemap-index.xml`)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout.match(/^ok {4}/gm)).toHaveLength(7)
	})

	// a core before 0.14 wrote no `addresses`, and the pages it deployed have the default ones
	it('takes the default addresses for a lock without the section', async () => {
		const root = editLock(site(), (lock) => delete lock.site.addresses)
		expect(readFileSync(path.join(root, SITE_LOCK_PATH), 'utf8')).not.toContain('addresses')
		const result = await check(root, sound(), '--www', '--analytics')
		expect(result.status, result.stderr).toBe(0)
		expect(result.requests).toContain(`GET ${ORIGIN}/en/portfolio/`)
	})

	it('asks a site without the locale prefix for its pages at the root', async () => {
		const root = editLock(site(), (lock) => {
			lock.site.content.locales = ['ru']
			lock.site.addresses = { localePrefix: false, albumsSegment: 'albums' }
		})
		const answers = sound()
		const result = await check(
			root,
			{
				[`GET ${ORIGIN}/sitemap-index.xml`]: answers[`GET ${ORIGIN}/sitemap-index.xml`]!,
				[`GET ${ORIGIN}/sitemap-0.xml`]: {
					body: sitemap(`${ORIGIN}/`, `${ORIGIN}/albums/`),
				},
				[`GET ${ORIGIN}/`]: home(CSP),
				[`GET ${ORIGIN}/albums/`]: answers[`GET ${ORIGIN}/en/portfolio/`]!,
				[`HEAD ${MEDIA}/a/400w-1.avif`]: answers[`HEAD ${MEDIA}/a/400w-1.avif`]!,
				[`POST ${ORIGIN}/api/contact`]: { status: 400 },
				[`GET ${ORIGIN}/contacts/`]: { body: FORM },
				[`GET ${WWW.replace('/en/portfolio/', '/albums/')}`]: redirect(
					`${ORIGIN}/albums/?live-check=1`,
				),
			},
			'--www',
			'--analytics',
		)
		expect(result.status, result.stderr).toBe(0)
		expect(result.requests).toEqual(
			expect.arrayContaining(
				['/', '/albums/', '/contacts/'].map((route) => `GET ${ORIGIN}${route}`),
			),
		)
		expect(result.requests.filter((request) => /\/(ru|portfolio)\//.test(request))).toEqual([])
		expect(result.stdout).toContain('redirects: / is the home page')
	})

	it('checks the legacy rules of a site without the locale prefix', async () => {
		const root = editLock(site({ redirects: '/old/ /albums/ 301\n' }), (lock) => {
			lock.site.content.locales = ['ru']
			lock.site.addresses = { localePrefix: false, albumsSegment: 'albums' }
		})
		const answers = {
			...sound(),
			[`GET ${ORIGIN}/sitemap-0.xml`]: { body: sitemap(`${ORIGIN}/`) },
			[`GET ${ORIGIN}/`]: home(CSP),
			[`GET ${ORIGIN}/albums/`]: sound()[`GET ${ORIGIN}/en/portfolio/`]!,
			[`GET ${ORIGIN}/contacts/`]: { body: FORM },
			[`GET ${ORIGIN}/old/`]: redirect('/albums/'),
		}
		const passed = await check(root, answers)
		expect(passed.status, passed.stderr).toBe(0)
		expect(passed.requests).toContain(`GET ${ORIGIN}/old/`)
		expect(passed.stdout).toContain('redirects: 301 to the target of each rule (1)')

		for (const [answer, got] of [
			[redirect('/'), `301 -> ${ORIGIN}/`],
			[redirect('/albums/', 302), `302 -> ${ORIGIN}/albums/`],
		] as const) {
			const wrong = await check(root, { ...answers, [`GET ${ORIGIN}/old/`]: answer })
			expect(wrong.status).toBe(1)
			expect(wrong.failed).toEqual([
				`redirect: ${ORIGIN}/old/: expected 301 -> ${ORIGIN}/albums/, got ${got}`,
			])
		}
	})

	it.each<[string, (lock: Lock) => void]>([
		['site.origin', (lock) => delete lock.site.origin],
		['site.content.locales', (lock) => delete lock.site.content.locales],
		[
			'site.images.publicOrigin',
			(lock) => (lock.site.images.publicOrigin = 'http://media.example.com'),
		],
	])('refuses a lock with a missing or invalid %s before any request', async (key, edit) => {
		const result = await check(editLock(site(), edit), sound())
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(`${SITE_LOCK_PATH}: ${key}: `)
		expect(result.requests).toEqual([])
	})

	it('skips the media of a site that serves its images itself, with a message', async () => {
		const result = await check(site({ media: false }), sound())
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain('skip  media: the site serves its images itself')
		expect(result.requests.filter((request) => request.startsWith('HEAD'))).toEqual([])
	})

	it('fails without an image of images.publicOrigin and on one that is not served', async () => {
		const none = await check(site(), {
			...sound(),
			[`GET ${ORIGIN}/en/portfolio/`]: { body: `<link href="${MEDIA}/">` },
		})
		expect(none.status).toBe(1)
		expect(none.failed).toEqual([`media: no image of ${MEDIA} on ${ORIGIN}/en/portfolio/`])

		const image = `HEAD ${MEDIA}/a/400w-1.avif`
		const missing = await check(site(), { ...sound(), [image]: { status: 404 } })
		expect(missing.failed).toHaveLength(1)
		expect(missing.failed[0]).toContain('got 404')
		const html = { headers: { 'content-type': 'text/html' } }
		expect((await check(site(), { ...sound(), [image]: html })).failed).toHaveLength(1)
	})

	it('checks the www host only with --www', async () => {
		expect((await check(site(), sound())).requests).not.toContain(`GET ${WWW}`)
		const passed = await check(site(), sound(), '--www')
		expect(passed.status, passed.stderr).toBe(0)
		expect(passed.stdout).toContain('ok    www: ')

		const dropped = redirect(`${ORIGIN}/en/portfolio/`)
		const failed = await check(site(), { ...sound(), [`GET ${WWW}`]: dropped }, '--www')
		expect(failed.status).toBe(1)
		expect(failed.failed).toEqual([
			`redirect: ${WWW}: expected 301 -> ${ORIGIN}/en/portfolio/?live-check=1, got 301 -> ${ORIGIN}/en/portfolio/`,
		])
	})

	it.each([
		[['--www', '--origin', PREVIEW], '--www checks the www host of'],
		[['--origin', `${ORIGIN}/en/`], 'expected an origin'],
		[['--origin', 'demo.example.com'], 'expected an origin'],
	])('refuses %j before any request', async (args, message) => {
		const result = await check(site(), sound(), ...args)
		expect(result.status).toBe(2)
		expect(result.stderr).toContain(message)
		expect(result.requests).toEqual([])
	})

	it('counts the analytics beacon of each home page only with --analytics', async () => {
		const answers = {
			...sound(),
			[`GET ${ORIGIN}/en/`]: home(CSP, ''),
			[`GET ${ORIGIN}/ru/`]: home(CSP, BEACON + BEACON),
		}
		expect((await check(site(), answers)).status).toBe(0)
		const failed = await check(site(), answers, '--analytics')
		expect(failed.status).toBe(1)
		expect(failed.failed.sort()).toEqual([
			'analytics: /en/ has 0 beacon.min.js, expected 1',
			'analytics: /ru/ has 2 beacon.min.js, expected 1',
		])
		const passed = await check(site(), sound(), '--analytics')
		expect(passed.status, passed.stderr).toBe(0)
		expect(passed.stdout).toContain('ok    analytics: one beacon.min.js')
	})

	// the script of the domain gets into the page on the way out, only for a request that accepts HTML
	it('finds the beacon of the domain, which only a request for HTML gets', async () => {
		const accepts: (string | undefined)[] = []
		const domain = (init: HttpInit): Answer => {
			accepts.push(init.headers?.accept)
			return home(CSP, init.headers?.accept === 'text/html' ? BEACON : '')
		}
		const answers = {
			...sound(),
			[`GET ${ORIGIN}/en/`]: domain,
			[`GET ${ORIGIN}/ru/`]: domain,
		}
		const result = await check(site(), answers, '--analytics')
		expect(result.requests).toContain(`GET ${ORIGIN}/en/`)
		expect(result.failed).toEqual([])
		expect(result.status).toBe(0)
		expect(result.stdout).toContain('ok    analytics: one beacon.min.js')
		expect(result.warned).toEqual([])
		// the sitemap check and the analytics check, for each of the two pages
		expect(accepts).toEqual(Array.from({ length: 4 }, () => 'text/html'))
		const sitemapRequest = result.sent.find(({ request }) => request.endsWith('-index.xml'))
		expect(sitemapRequest?.init.headers).toBeUndefined()
	})

	it('warns once about the script of the Pages project on the own domain of the site', async () => {
		const answers = (origin: string) => ({
			...sound(origin),
			[`GET ${origin}/en/`]: home(CSP, PAGES_BEACON),
			[`GET ${origin}/ru/`]: home(CSP, PAGES_BEACON),
		})
		const own = await check(site(), answers(ORIGIN), '--analytics')
		expect(own.status, own.stderr).toBe(0)
		expect(own.stdout).toContain('ok    analytics: one beacon.min.js')
		expect(own.stdout).toContain('live check OK')
		expect(own.warned).toHaveLength(1)
		expect(own.warned[0]).toContain('*.pages.dev')

		// the guide it names ships in the package, with a section of that anchor
		const [, file, anchor] = /astrum-scena\/(docs\/\S+\.md)#(\S+)$/.exec(own.warned[0]!)!
		const anchors = readFileSync(path.join(CORE_ROOT, file!), 'utf8')
			.split('\n')
			.filter((line) => line.startsWith('## '))
			.map((line) =>
				line
					.slice(3)
					.toLowerCase()
					.replace(/[^\w\- ]/g, '')
					.replaceAll(' ', '-'),
			)
		expect(anchors).toContain(anchor)

		const preview = await check(site(), answers(PREVIEW), '--origin', PREVIEW, '--analytics')
		expect(preview.status, preview.stderr).toBe(0)
		expect(preview.stdout).toContain('ok    analytics: one beacon.min.js')
		expect(preview.warned).toEqual([])
		expect((await check(site(), answers(ORIGIN))).warned).toEqual([])
	})

	const lacks = (directive: string, source: string) =>
		`analytics: /ru/: the CSP ${directive} lacks ${source}; set analytics.cloudflare: true in site.yaml`
	it.each([
		[
			'neither source',
			policy(false),
			[lacks('script-src', SCRIPT_SOURCE), lacks('connect-src', REPORT_SOURCE)],
		],
		[
			'no script source',
			CSP.replace(` ${SCRIPT_SOURCE}`, ''),
			[lacks('script-src', SCRIPT_SOURCE)],
		],
		[
			'no report source',
			CSP.replace(` ${REPORT_SOURCE}`, ''),
			[lacks('connect-src', REPORT_SOURCE)],
		],
		[
			'a second policy without the sources',
			`${CSP}, ${policy(false)}`,
			[lacks('script-src', SCRIPT_SOURCE), lacks('connect-src', REPORT_SOURCE)],
		],
		[
			'a first policy without the sources',
			`${policy(false)}, ${CSP}`,
			[lacks('script-src', SCRIPT_SOURCE), lacks('connect-src', REPORT_SOURCE)],
		],
		['no policy', undefined, ['analytics: /ru/: no Content-Security-Policy header to check']],
	])('fails a home page whose CSP has %s and runs the other checks', async (_, csp, failed) => {
		const answers = { ...sound(), [`GET ${ORIGIN}/ru/`]: home(csp) }
		expect((await check(site(), answers)).status).toBe(0)
		const result = await check(site(), answers, '--analytics')
		expect(result.status).toBe(1)
		expect(result.failed).toEqual(failed)
		expect(result.stdout).not.toContain('ok    analytics')
		expect(result.stdout).toContain('ok    form: the contacts page of each locale has it')
	})

	it('passes several policies that each allow the beacon', async () => {
		const answers = { ...sound(), [`GET ${ORIGIN}/ru/`]: home(`${CSP}, ${CSP}`) }
		const result = await check(site(), answers, '--analytics')
		expect(result.status, result.stderr).toBe(0)
	})

	it('fails each check the network breaks and runs the others', async () => {
		const down = new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND') })
		const result = await check(site(), {
			...sound(),
			[`GET ${ORIGIN}/sitemap-index.xml`]: down,
			[`GET ${ORIGIN}/`]: down,
			[`HEAD ${MEDIA}/a/400w-1.avif`]: down,
			[`POST ${ORIGIN}/api/contact`]: down,
		})
		expect(result.status).toBe(1)
		expect(result.failed).toHaveLength(4)
		for (const line of result.failed)
			expect(line).toContain('fetch failed: getaddrinfo ENOTFOUND')
		expect(result.stdout).toContain('ok    form: the contacts page of each locale has it')
		expect(result.stderr).toContain('live check FAILED: 4')

		const page = await check(site(), { ...sound(), [`GET ${ORIGIN}/ru/`]: down })
		expect(page.failed).toEqual([`sitemap: ${ORIGIN}/ru/: fetch failed: getaddrinfo ENOTFOUND`])
	})

	it('reaches a server through the global fetch, with the Origin header the form needs', async () => {
		const posts: { origin?: string; type?: string }[] = []
		const server: Server = createServer((request, response) => {
			if (request.method === 'POST')
				posts.push({
					origin: request.headers.origin,
					type: request.headers['content-type'],
				})
			response.statusCode = request.method === 'POST' ? 400 : 404
			response.end()
		})
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
		const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
		try {
			const result = await runAstrumScena(site(), ['live', 'check', '--origin', origin])
			expect(result.status).toBe(1)
			expect(result.stdout).toContain('ok    form: /api/contact answers 400')
			expect(posts).toEqual([{ origin, type: 'application/json' }])
		} finally {
			await new Promise((resolve) => server.close(resolve))
		}
	})
})
