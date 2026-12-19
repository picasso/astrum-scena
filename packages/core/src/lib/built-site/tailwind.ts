import path from 'node:path'

import { distFiles, readDist } from './files.ts'

// a utility class only the core's markup uses, in a component no replacement point takes: the
// installed core must feed its own sources to Tailwind, or the site's CSS lacks the core's classes
// while the site's own still build
export const CORE_ONLY_CLASS = 'text-menulink'

// comments and strings are not rules, so a class named in one does not count
const CSS_NOT_RULES = /\/\*[\s\S]*?\*\/|'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"/g

export function tailwindViolations(dist: string, className = CORE_ONLY_CLASS): string[] {
	const css = distFiles(dist)
		.filter((file) => path.posix.dirname(file) === '_astro' && file.endsWith('.css'))
		.map((file) => readDist(dist, file).replace(CSS_NOT_RULES, ''))
	// a selector of a rule: the class, then the rest of its selector list up to `{`
	const rule = new RegExp(`\\.${className}(?![\\w-])[^{};]*\\{`)
	return css.some((text) => rule.test(text))
		? []
		: [
				`the CSS of dist/_astro lacks .${className}, a class only the core's markup uses: the core's sources did not reach Tailwind`,
			]
}
