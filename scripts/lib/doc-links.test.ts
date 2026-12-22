import { describe, expect, it } from 'vitest'

import { checkDocLinks, hasCheckedLinks, linkTargets, relativeLinks } from './doc-links.ts'

const targetsOf = (markdown: string) => relativeLinks(markdown).map(({ target }) => target)

describe('hasCheckedLinks', () => {
	it.each(['docs/adr/0009-a.md', 'packages/core/docs/content.md', 'README.md', 'a/page.mdx'])(
		'reads %s',
		(file) => expect(hasCheckedLinks(file)).toBe(true),
	)

	it.each([
		'_bmad/core/a.md',
		'_bmad-output/specs/a.md',
		'.claude/agents/a.md',
		'packages/core/skills/translate/SKILL.md',
		'packages/migrate-wp/skills/import-wp/SKILL.md',
		'docs/image.png',
	])('skips %s', (file) => expect(hasCheckedLinks(file)).toBe(false))
})

describe('relativeLinks', () => {
	it('finds inline links, images and definitions with their lines', () => {
		expect(
			relativeLinks(
				'[a](a.md)\n\ntext ![b](<b c.png> "title") [c](../c.md#part)\n\n[d]: ./d.md',
			),
		).toEqual([
			{ line: 1, target: 'a.md' },
			{ line: 3, target: 'b c.png' },
			{ line: 3, target: '../c.md#part' },
			{ line: 5, target: './d.md' },
		])
	})

	it('reads a link whose text is a code span with brackets or wraps to the next line', () => {
		expect(targetsOf('[`[locale]/[slug].astro`](x/[locale]/[slug].astro)')).toEqual([
			'x/[locale]/[slug].astro',
		])
		expect(targetsOf('see [the long\ntext](a.md)')).toEqual(['a.md'])
	})

	it('leaves out URLs, fragments and routes of the site', () => {
		expect(
			targetsOf('[a](https://example.com/a) [b](mailto:a@example.com) [c](#c) [d](/en/d/)'),
		).toEqual([])
	})

	it('leaves out code spans and fenced blocks, and reads on after them', () => {
		expect(
			targetsOf(
				[
					'`[a](a.md)` ``[b](`b.md`)``',
					'````md',
					'[c](c.md)',
					'```',
					'[d](d.md)',
					'````',
					'- ~~~',
					'  [e](e.md)',
					'  ~~~',
					'[f](f.md)',
				].join('\n'),
			),
		).toEqual(['f.md'])
	})

	it.each([
		['after a blockquote whose fence is not closed', '> ```\n> code\n\n[a](a.md)'],
		['of a definition whose URL is on the next line', '[a]:\n  a.md'],
		['with a parenthesized title', '[a](a.md (title))'],
	])('finds a link %s', (_, markdown) => expect(targetsOf(markdown)).toEqual(['a.md']))

	it('finds a link with nested parentheses', () => {
		expect(targetsOf('[a](a(b(c)).md)')).toEqual(['a(b(c)).md'])
	})

	it.each([
		['indented code', 'text\n\n    [a](a.md)'],
		['an escaped bracket', '\\[a](a.md)'],
		['a bracket nothing opens', 'text ](a.md)'],
	])('finds no link in %s', (_, markdown) => expect(targetsOf(markdown)).toEqual([]))

	it('reads the links of MDX inside JSX and directives, and none in an expression', () => {
		const markdown = [
			"import A from './a.astro'",
			'',
			'<A>',
			'',
			'    [b](b.md)',
			'',
			'</A>',
			'',
			':::note{claim="x:1"}',
			'[c](c.md)',
			':::',
			'',
			"{'[d](d.md)'}",
		].join('\n')
		expect(relativeLinks(markdown, { mdx: true })).toEqual([
			{ line: 5, target: 'b.md' },
			{ line: 10, target: 'c.md' },
		])
	})

	it('does not let an unpaired backtick hide the links of the next paragraph', () => {
		expect(targetsOf('a ` b\n\n[c](c.md) d ` e')).toEqual(['c.md'])
	})
})

describe('checkDocLinks', () => {
	const targets = linkTargets(['docs/adr/0001-a.md', 'docs/файл.md', 'packages/core/src/a.ts'])

	it('accepts a file, a directory, an anchor, an encoded name and the repository root', () => {
		const markdown =
			'[a](../adr/0001-a.md#x) [b](../../packages/core/) [c](../%D1%84%D0%B0%D0%B9%D0%BB.md) [d](../..)'
		expect(checkDocLinks('docs/adr/b.md', markdown, targets)).toEqual({
			checked: 4,
			broken: [],
		})
	})

	it('names the file, the line and the path of a broken link', () => {
		expect(
			checkDocLinks('docs/adr/b.md', '\n[a](../../src/a.ts) [b](0001-A.md)', targets),
		).toEqual({
			checked: 2,
			broken: [
				'docs/adr/b.md:2: ../../src/a.ts (no src/a.ts)',
				'docs/adr/b.md:2: 0001-A.md (no docs/adr/0001-A.md)',
			],
		})
	})

	it('reads a file as MDX by its extension', () => {
		const markdown = '<A>\n\n    [a](gone.md)\n\n</A>'
		expect(checkDocLinks('docs/b.mdx', markdown, targets).broken).toHaveLength(1)
	})

	it('fails a link that leaves the repository', () => {
		expect(checkDocLinks('docs/b.md', '[a](../../docs/adr)', targets).broken).toHaveLength(1)
	})
})
