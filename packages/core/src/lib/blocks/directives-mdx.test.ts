import { createRequire } from 'node:module'

import { describe, expect, it } from 'vitest'

import { CORE_DICTIONARIES } from '../../i18n/dictionaries.ts'
import { CALLOUT_ICON_SVGS } from './callout/icons.ts'
import { calloutMdastPlugin } from './callout/plugin.ts'
import { linksMdastPlugin } from './links/plugin.ts'
import { noteMdastPlugin } from './note/plugin.ts'

// the directive blocks in an `.mdx` document, compiled by satteri's MDX pipeline as @astrojs/mdx does
// with the processor's mdast plugins: MDX escapes raw `html` nodes into text, so every icon must
// reach the output as JSX elements, never as a string of markup

type MdxToJs = (source: string, options: Record<string, unknown>) => Promise<{ code: string }>

// satteri is a dependency of the core's Markdown processor, not of the core itself
const satteri = createRequire(import.meta.resolve('@astrojs/markdown-satteri')).resolve('satteri')
const { mdxToJs } = (await import(satteri)) as { mdxToJs: MdxToJs }

async function compile(source: string): Promise<string> {
	const { code } = await mdxToJs(source, {
		mdastPlugins: [
			calloutMdastPlugin,
			noteMdastPlugin((locale) => CORE_DICTIONARIES[locale]?.['note.title']),
			linksMdastPlugin((locale) => CORE_DICTIONARIES[locale]?.['links.title']),
		],
		features: { directive: true },
		fileURL: new URL('file:///docs/x.en.mdx'),
		jsxImportSource: 'astro',
		elementAttributeNameCase: 'html',
	})
	return code
}

const DIRECTIVES = {
	callout: ':::callout{icon="home"}\nA callout.\n:::\n',
	note: ':::note{claim="demo-claim:0a1b2c3d"}\nA note.\n:::\n',
	links: ':::links{icon="heading"}\n- [Example](https://example.com)\n:::\n',
	'links (each)': ':::links{icon="each"}\n- [Example](https://example.com)\n:::\n',
}

describe('directive icons in MDX', () => {
	for (const [name, source] of Object.entries(DIRECTIVES)) {
		it(`renders the ${name} icon as elements, with no escaped markup`, async () => {
			const code = await compile(source)
			expect(code).not.toMatch(/&lt;|\\u003c|["'`]<(?:span|svg|path|g)\b/)
			expect(code).toMatch(/_jsxs?\(_components\.svg, \{/)
			expect(code).toMatch(/aria-hidden": "true"/)
		})
	}

	it('keeps every attribute of the SVG', async () => {
		const code = await compile(DIRECTIVES.callout)
		expect(code).toContain('viewBox: "0 0 24 24"')
		expect(code).toContain(`d: "${/ d="([^"]+)"/.exec(CALLOUT_ICON_SVGS.home)![1]}"`)
	})
})
