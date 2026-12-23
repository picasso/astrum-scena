import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { writeSiteFiles } from '../../config/__fixtures__/site-files.ts'
import { site } from '../../config/site.ts'
import { siteRoot as demoRoot } from '../../config/site-root.ts'
import { CORE_ROOT } from '../../core-root.ts'
import { everyVariantCss, variantSignatures } from '../../lib/built-site/variants.ts'
import { headersFile } from '../../lib/security-headers.ts'
import { runAstrumScena } from '../__fixtures__/index.ts'
import { coreSelectors } from './dist-check.ts'

const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-dist-check-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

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

	it("finds a signature for every variant stylesheet of the core's sources", () => {
		const every = everyVariantCss(CORE_ROOT)
		const signatures = variantSignatures(coreSelectors(CORE_ROOT), every)
		expect([...signatures.keys()].sort()).toEqual(Object.values(every).flat().sort())
	})
})
