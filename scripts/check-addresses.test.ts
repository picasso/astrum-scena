import { execFileSync, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { findAddresses, isScanned } from './check-addresses.ts'

const CLI = fileURLToPath(new URL('./check-addresses.ts', import.meta.url))

let repo: string

beforeEach(async () => {
	repo = await mkdtemp(path.join(tmpdir(), 'check-addresses-'))
	execFileSync('git', ['init', '--quiet'], { cwd: repo })
})

afterEach(async () => {
	await rm(repo, { recursive: true, force: true })
})

// untracked files are scanned too, so the temporary repository needs no commit
const runGate = () =>
	spawnSync(process.execPath, ['--experimental-strip-types', CLI], {
		cwd: repo,
		encoding: 'utf8',
	})

async function writeRepoFile(file: string, content: string): Promise<void> {
	await mkdir(path.dirname(path.join(repo, file)), { recursive: true })
	await writeFile(path.join(repo, file), content)
}

describe('findAddresses', () => {
	it.each([
		'const home = `/${locale}/`',
		'const home = `/${lang}`',
		'const home = `/${defaultLocale(site)}/contacts/`',
		'const home = `/${site.content.locales[0]}/`',
		'const url = `${origin}/${locale}`',
		'const url = `${live.origin}/${live.defaultLocale}/articles/`',
		'<a href={`/${locale}/${segment}/`}>',
		"const home = '/' + locale + '/'",
		"const url = [origin, locale, slug].join('/')",
		"const index = '/articles/'",
		'const index = `${home}portfolio/`',
		"const segment = 'portfolio'",
		"href(lang, 'portfolio')",
		"const segment = given || 'portfolio'",
		'<a href="/contacts/">',
		"const contacts = '/contacts'",
		"const courses = '/courses'",
		'const url = `${origin}/contacts/`',
		'const url = `${origin}/contacts`',
		"const about = '/en/about/'",
	])('names %s', (source) => {
		expect(findAddresses('a.astro', `const a = 1\n${source}`)).toEqual([
			{ file: 'a.astro', line: 2, text: expect.any(String) },
		])
	})

	it.each([
		'routes.path(locale, segment)',
		"href(lang, 'articles')",
		"href(lang, 'articles/no-such-article')",
		"await getCollection('articles')",
		"const sources = { articles: { base: './src/content/articles' } }",
		"description: 'Courses, served at `/{locale}/courses/` with their index.'",
		"description: 'Starts with its locale, `/en/articles/`, or drops it, `/articles/`.'",
		'// a photo page lives at `/${locale}/portfolio/`',
		' * `/${locale}/`',
		'const key = `${id}/${locale}`',
		'const file = `${slug}.${locale}.mdx`',
		"import { albums } from '../lib/portfolio/publication.ts'",
		"type Keys = 'album' | 'portfolio' | 'moreDocs'",
		"t('nav.portfolio')",
		'const { card } = site.portfolio',
		"const template = '/{lang}/contacts/'",
	])('passes %s', (source) => {
		expect(findAddresses('a.ts', source)).toEqual([])
	})
})

describe('isScanned', () => {
	it.each([
		'packages/core/src/lib/featured.ts',
		'packages/core/src/components/album-list.astro',
		'e2e/navigation.spec.ts',
	])('scans %s', (file) => {
		expect(isScanned(file)).toBe(true)
	})

	it.each([
		'packages/core/src/lib/content/routes.ts',
		'packages/core/src/config/addresses.ts',
		'packages/core/src/lib/sitemap.test.ts',
		'packages/core/src/lib/built-site/__fixtures__/dist.ts',
		'packages/core/src/styles/base.css',
	])('skips %s', (file) => {
		expect(isScanned(file)).toBe(false)
	})
})

describe('check:addresses CLI', () => {
	it('passes when only the builder puts addresses together, and counts what it read', async () => {
		await writeRepoFile('packages/core/src/lib/content/routes.ts', 'const a = `/${locale}/`\n')
		await writeRepoFile('packages/core/src/lib/a.ts', 'routes.path(locale)\n')
		const result = runGate()
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain('check:addresses OK (1 files)')
	}, 30_000)

	it.each([
		['packages/core/src/lib/a.ts', 'const a = `/${locale}/`'],
		['packages/core/src/components/a.astro', '<a href={`/${locale}/`}>'],
		['packages/core/src/components/b.astro', "const segment = 'portfolio'"],
		['e2e/a.spec.ts', "await page.goto(href(lang, 'portfolio'))"],
	])(
		'fails on %s and names file and line',
		async (file, source) => {
			await writeRepoFile(file, `\n${source}\n`)
			const result = runGate()
			expect(result.status).toBe(1)
			expect(result.stderr).toContain(`  - ${file}:2: `)
		},
		30_000,
	)

	it('fails when it finds no file to read', async () => {
		await writeRepoFile('packages/other/a.ts', '')
		const result = runGate()
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('no source file found')
	}, 30_000)
})
