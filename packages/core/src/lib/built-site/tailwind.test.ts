import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { siteRoot as demoRoot } from '../../config/site-root.ts'
import { CORE_ROOT } from '../../core-root.ts'
import { withDist } from './__fixtures__/dist.ts'
import { CORE_ONLY_CLASS, tailwindViolations } from './tailwind.ts'

const MISSING = `the CSS of dist/_astro lacks .${CORE_ONLY_CLASS}, a class only the core's markup uses: the core's sources did not reach Tailwind`

// the sources a site and the core feed to Tailwind, without the tests and fixtures the package
// leaves out
const sources = (directory: string): string[] =>
	readdirSync(directory, { recursive: true, encoding: 'utf8' })
		.filter(
			(file) =>
				/\.(?:astro|tsx?|css|mdx?|ya?ml)$/.test(file) &&
				!/\.test\.tsx?$|__fixtures__/.test(file),
		)
		.map((file) => readFileSync(path.join(directory, file), 'utf8'))

describe('tailwindViolations', () => {
	it('names a class the core uses and the demo does not', () => {
		const pattern = new RegExp(`(?<![\\w-])${CORE_ONLY_CLASS}(?![\\w-])`)
		expect(sources(path.join(CORE_ROOT, 'src')).some((text) => pattern.test(text))).toBe(true)
		expect(sources(path.join(demoRoot, 'src')).some((text) => pattern.test(text))).toBe(false)
	})

	it('passes when a CSS file of _astro has the rule and fails without it', () => {
		const rule = `.${CORE_ONLY_CLASS}{color:var(--color-menulink)}`
		withDist({ '_astro/shell.css': `.a{}${rule}` }, (dist) =>
			expect(tailwindViolations(dist)).toEqual([]),
		)
		// a longer class, the name in the markup or a stylesheet outside _astro is not the rule
		withDist(
			{
				'_astro/shell.css': `.${CORE_ONLY_CLASS}-hover{color:red}`,
				'index.html': rule,
				'fonts/x.css': rule,
			},
			(dist) => expect(tailwindViolations(dist)).toEqual([MISSING]),
		)
	})

	it('takes the class only as a selector of a rule, never in a comment or a string', () => {
		withDist({ '_astro/shell.css': `.a,.${CORE_ONLY_CLASS}:hover{color:red}` }, (dist) =>
			expect(tailwindViolations(dist)).toEqual([]),
		)
		for (const css of [
			`/* .${CORE_ONLY_CLASS}{color:red} */.a{}`,
			`.a{content:".${CORE_ONLY_CLASS}{"}`,
			`.a{color:red}.${CORE_ONLY_CLASS}`,
		])
			withDist({ '_astro/shell.css': css }, (dist) =>
				expect(tailwindViolations(dist), css).toEqual([MISSING]),
			)
	})
})
