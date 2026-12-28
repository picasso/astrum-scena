import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { describe, expect, it } from 'vitest'

import { ROOT_ROUTES, routesOf } from './content/__fixtures__/routes.ts'
import { headersFile, scriptHash } from './security-headers.ts'
import {
	type AssetsInlineLimit,
	keepScriptsExternal,
	robotsTxt,
	siteFiles,
	withRootRedirect,
	withScriptsExternal,
} from './site-files.ts'

const origin = 'https://site.test'
const sources = { imagesOrigin: 'https://media.test', turnstileOrigin: 'https://challenge.test' }

describe('robotsTxt', () => {
	it('allows everything and points at the sitemap index of the origin', () => {
		expect(robotsTxt(origin)).toBe(
			'User-agent: *\nAllow: /\n\nSitemap: https://site.test/sitemap-index.xml\n',
		)
	})
})

describe('withRootRedirect', () => {
	it('puts the root rule after the leading comment', () => {
		expect(
			withRootRedirect('# root\n\n# legacy\n/old/ /ru/new/ 301\n', routesOf(['ru', 'en'])),
		).toBe('# root\n/ /ru/ 301\n\n# legacy\n/old/ /ru/new/ 301\n')
	})

	it('starts a file without a leading comment with the root rule', () => {
		expect(withRootRedirect('/old/ /en/new/ 301\n', routesOf())).toBe(
			'/ /en/ 301\n/old/ /en/new/ 301\n',
		)
		expect(withRootRedirect('', routesOf())).toBe('/ /en/ 301\n')
	})

	it('refuses a file that already redirects the root', () => {
		expect(() => withRootRedirect('# root\n/ /en/ 301\n', routesOf(['ru', 'en']))).toThrow(
			'rule for "/"',
		)
	})
})

describe('withRootRedirect without the locale prefix', () => {
	it('adds no rule, since the root is the home page', () => {
		const redirects = '# legacy\n/old/ /new/ 301\n'
		expect(withRootRedirect(redirects, ROOT_ROUTES)).toBe(redirects)
		expect(withRootRedirect('', ROOT_ROUTES)).toBe('')
	})

	it("refuses the site's own rule for the root, naming what is there", () => {
		expect(() => withRootRedirect('/ /albums/ 301\n', ROOT_ROUTES)).toThrow(
			'_redirects has a rule for "/", which is a page of the site: its home page',
		)
	})
})

describe('keepScriptsExternal', () => {
	it('keeps scripts and fonts out of the page and leaves other assets to the default limit', () => {
		expect(
			keepScriptsExternal('_astro/site-header.astro_astro_type_script_index_0_lang.js'),
		).toBe(false)
		expect(keepScriptsExternal('_astro/worker.mjs')).toBe(false)
		for (const font of ['woff2', 'woff', 'ttf', 'otf', 'eot'])
			expect(keepScriptsExternal(`_astro/inter.${font}`), font).toBe(false)
		expect(keepScriptsExternal('_astro/icon.svg')).toBeUndefined()
		expect(keepScriptsExternal('_astro/data.json')).toBeUndefined()
	})
})

describe('withScriptsExternal', () => {
	const decide = (limit: AssetsInlineLimit, file: string, size: number) =>
		typeof limit === 'function' ? limit(file, Buffer.alloc(size)) : limit

	it('keeps the core limit when the site sets none', () => {
		expect(withScriptsExternal(undefined)).toBe(keepScriptsExternal)
	})

	it("applies the site's number to every asset but a script or a font", () => {
		const limit = withScriptsExternal(8192)
		expect(decide(limit, '_astro/icon.svg', 8191)).toBe(true)
		expect(decide(limit, '_astro/icon.svg', 8192)).toBe(false)
		expect(decide(limit, '_astro/photo.png', 100)).toBe(true)
		for (const font of ['woff2', 'woff', 'ttf', 'otf', 'eot'])
			expect(decide(limit, `_astro/inter.${font}`, 100), font).toBe(false)
		expect(decide(limit, '_astro/page.js', 10)).toBe(false)
		expect(decide(limit, '_astro/worker.mjs', 10)).toBe(false)
	})

	it("asks the site's function for every asset but a script or a font", () => {
		const asked: string[] = []
		const limit = withScriptsExternal((file) => {
			asked.push(file)
			if (file.endsWith('.svg')) return true
			return file.endsWith('.png') ? false : undefined
		})
		expect(decide(limit, '_astro/icon.svg', 1e6)).toBe(true)
		expect(decide(limit, '_astro/photo.png', 1)).toBe(false)
		expect(decide(limit, '_astro/data.json', 1)).toBeUndefined()
		expect(decide(limit, '_astro/page.js', 1)).toBe(false)
		expect(decide(limit, '_astro/worker.mjs', 1)).toBe(false)
		expect(decide(limit, '_astro/inter.woff2', 1)).toBe(false)
		expect(asked).toEqual(['_astro/icon.svg', '_astro/photo.png', '_astro/data.json'])
	})

	it("passes the asset's content to the site's function", () => {
		const limit = withScriptsExternal((_file, content) => content.length < 4096)
		expect(decide(limit, '_astro/icon.svg', 4095)).toBe(true)
		expect(decide(limit, '_astro/icon.svg', 4096)).toBe(false)
	})
})

describe('siteFiles integration', () => {
	const run = async (dir: string, routes = routesOf(['ru', 'en'])) => {
		const hook = siteFiles({ origin, routes, ...sources }).hooks['astro:build:done']
		await (hook as (options: { dir: URL }) => Promise<void>)({
			dir: pathToFileURL(`${dir}${path.sep}`),
		})
	}

	it('writes no _redirects and leaves the root 404.html as Astro wrote it without the locale prefix', async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'site-files-'))
		try {
			mkdirSync(path.join(dir, '404'))
			writeFileSync(path.join(dir, '404.html'), 'not found')
			// a file of the site's public/404/
			writeFileSync(path.join(dir, '404', 'index.html'), 'of the site')
			writeFileSync(path.join(dir, 'index.html'), 'home')
			await run(dir, ROOT_ROUTES)
			expect(existsSync(path.join(dir, '_redirects'))).toBe(false)
			expect(readFileSync(path.join(dir, 'index.html'), 'utf8')).toBe('home')
			expect(readFileSync(path.join(dir, '404.html'), 'utf8')).toBe('not found')
			expect(existsSync(path.join(dir, 'ru'))).toBe(false)
		} finally {
			rmSync(dir, { recursive: true, force: true })
		}
	})

	it('writes robots.txt and appends the root rule to the copied _redirects', async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'site-files-'))
		try {
			writeFileSync(path.join(dir, '_redirects'), '# root\n\n/old/ /ru/new/ 301\n')
			await run(dir)
			expect(readFileSync(path.join(dir, 'robots.txt'), 'utf8')).toBe(robotsTxt(origin))
			expect(readFileSync(path.join(dir, '_redirects'), 'utf8')).toBe(
				'# root\n/ /ru/ 301\n\n/old/ /ru/new/ 301\n',
			)
		} finally {
			rmSync(dir, { recursive: true, force: true })
		}
	})

	it('creates _redirects when public/ has none', async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'site-files-'))
		try {
			await run(dir)
			expect(readFileSync(path.join(dir, '_redirects'), 'utf8')).toBe('/ /ru/ 301\n')
		} finally {
			rmSync(dir, { recursive: true, force: true })
		}
	})

	it('writes _headers allowing the inline scripts of every built page', async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'site-files-'))
		try {
			mkdirSync(path.join(dir, 'en', 'about'), { recursive: true })
			writeFileSync(path.join(dir, 'en', 'index.html'), '<script>shared()</script>')
			writeFileSync(
				path.join(dir, 'en', 'about', 'index.html'),
				'<script>shared()</script><script>only()</script>',
			)
			await run(dir)
			expect(readFileSync(path.join(dir, '_headers'), 'utf8')).toBe(
				headersFile({
					...sources,
					scriptHashes: [scriptHash('shared()'), scriptHash('only()')],
				}),
			)
		} finally {
			rmSync(dir, { recursive: true, force: true })
		}
	})

	it("moves each locale's not-found page to `{locale}/404.html` and keeps the root one", async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'site-files-'))
		try {
			mkdirSync(path.join(dir, 'ru', '404'), { recursive: true })
			mkdirSync(path.join(dir, 'en'), { recursive: true })
			writeFileSync(path.join(dir, '404.html'), 'root')
			writeFileSync(path.join(dir, 'ru', '404', 'index.html'), 'ru')
			// a page of `build.format: 'file'` is already in place
			writeFileSync(path.join(dir, 'en', '404.html'), 'en')
			await run(dir)
			expect(readFileSync(path.join(dir, '404.html'), 'utf8')).toBe('root')
			expect(readFileSync(path.join(dir, 'ru', '404.html'), 'utf8')).toBe('ru')
			expect(readFileSync(path.join(dir, 'en', '404.html'), 'utf8')).toBe('en')
			expect(existsSync(path.join(dir, 'ru', '404'))).toBe(false)
		} finally {
			rmSync(dir, { recursive: true, force: true })
		}
	})

	it('refuses a _headers copied from public/', async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'site-files-'))
		try {
			writeFileSync(path.join(dir, '_headers'), '/*\n  X-Test: 1\n')
			await expect(run(dir)).rejects.toThrow('_headers is generated at build')
		} finally {
			rmSync(dir, { recursive: true, force: true })
		}
	})

	it('fails on an inline module script, naming every such page and writing nothing', async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'site-files-'))
		try {
			mkdirSync(path.join(dir, 'en', 'about'), { recursive: true })
			mkdirSync(path.join(dir, 'ru'), { recursive: true })
			writeFileSync(
				path.join(dir, 'index.html'),
				'<script>classic()</script><script type="module" src="/_astro/a.js"></script>',
			)
			writeFileSync(path.join(dir, 'ru', 'index.html'), '<script type="module">ru()</script>')
			writeFileSync(
				path.join(dir, 'en', 'about', 'index.html'),
				'<p>text</p><script type="module">about()</script>',
			)
			// a page of `build.format: 'file'`
			writeFileSync(
				path.join(dir, 'en', 'about.html'),
				'<script type="module">aboutFile()</script>',
			)
			const error = await run(dir).then(
				() => undefined,
				(failure: unknown) => failure as Error,
			)
			const [reason, list] = error?.message.split(' by src:\n') ?? []
			expect(reason).toContain('ClientRouter navigation Astro appends a data: module script')
			// the page without an inline module script is not listed
			expect(list).toBe(
				`  ${path.join('en', 'about.html')}\n  ${path.join('en', 'about', 'index.html')}\n  ${path.join('ru', 'index.html')}`,
			)
			expect(existsSync(path.join(dir, '_headers'))).toBe(false)
			expect(existsSync(path.join(dir, 'robots.txt'))).toBe(false)
		} finally {
			rmSync(dir, { recursive: true, force: true })
		}
	})
})
