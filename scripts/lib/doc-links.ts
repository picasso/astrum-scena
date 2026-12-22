import path from 'node:path'

import { directiveFromMarkdown } from 'mdast-util-directive'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { mdxFromMarkdown } from 'mdast-util-mdx'
import { directive } from 'micromark-extension-directive'
import { mdxjs } from 'micromark-extension-mdxjs'

// the relative links of the repository's Markdown: which files are read, which links count and
// whether a link reaches a file of the tree. A link inside a code block or a code span is an example.
// A URL, a fragment of the same file and a root-relative path (a route of the site) are not links to
// a file of the repository

// planning artifacts keep their history as written; a skill links to the site it is installed into
const isExcluded = (file: string): boolean =>
	/^(?:_bmad|\.claude\/|\.agents\/|\.cursor\/)/.test(file) || file.split('/').includes('skills')

export const hasCheckedLinks = (file: string): boolean => /\.mdx?$/.test(file) && !isExcluded(file)

export type DocLink = { line: number; target: string }

type MarkdownNode = {
	type: string
	url?: string
	position?: { start: { line: number } }
	children?: MarkdownNode[]
}

// `.mdx` takes the grammar the build reads it with: JSX, expressions and directives
const parse = (markdown: string, mdx: boolean): MarkdownNode =>
	fromMarkdown(
		markdown,
		mdx
			? {
					extensions: [mdxjs(), directive()],
					mdastExtensions: [mdxFromMarkdown(), directiveFromMarkdown()],
				}
			: {},
	)

const LINK_NODES = new Set(['link', 'image', 'definition'])

const isRelative = (target: string): boolean =>
	target !== '' && !/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(target)

export function relativeLinks(markdown: string, { mdx = false } = {}): DocLink[] {
	const links: DocLink[] = []
	const visit = ({ type, url, position, children }: MarkdownNode): void => {
		if (LINK_NODES.has(type) && url !== undefined && isRelative(url))
			links.push({ line: position!.start.line, target: url })
		children?.forEach(visit)
	}
	visit(parse(markdown, mdx))
	return links
}

// every file and every directory that holds one, as repository paths; names compare exactly, so a
// link that differs only in case fails on macOS too
export function linkTargets(files: readonly string[]): Set<string> {
	const targets = new Set<string>(['.'])
	for (const file of files) {
		let entry = file
		while (entry !== '.' && !targets.has(entry)) {
			targets.add(entry)
			entry = path.posix.dirname(entry)
		}
	}
	return targets
}

function decoded(target: string): string {
	try {
		return decodeURIComponent(target)
	} catch {
		return target
	}
}

export const resolveLink = (file: string, target: string): string =>
	path.posix
		.join(path.posix.dirname(file), decoded(target.replace(/[?#].*$/, '')))
		.replace(/(?<=.)\/$/, '')

// the links of one file and those that reach nothing, as `file:line: target (resolved path)`
export function checkDocLinks(
	file: string,
	markdown: string,
	targets: ReadonlySet<string>,
): { checked: number; broken: string[] } {
	const links = relativeLinks(markdown, { mdx: file.endsWith('.mdx') })
	return {
		checked: links.length,
		broken: links
			.map((link) => ({ ...link, resolved: resolveLink(file, link.target) }))
			.filter(({ resolved }) => !targets.has(resolved))
			.map(({ line, target, resolved }) => `${file}:${line}: ${target} (no ${resolved})`),
	}
}
