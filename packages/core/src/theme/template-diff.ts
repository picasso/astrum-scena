import postcss, { type Declaration, type Node } from 'postcss'

// where a token is declared: the at-rules and selectors around it, outermost first
const scopeOf = (node: Node): string => {
	const parts: string[] = []
	for (let parent = node.parent; parent && parent.type !== 'root'; parent = parent.parent) {
		const at = parent as { name?: string; params?: string; selector?: string }
		parts.unshift(at.selector ?? `@${at.name} ${at.params}`.trim())
	}
	return parts.join(' ').replace(/\s+/g, ' ')
}

// every custom property of the stylesheet with its values, by scope
const tokensByScope = (css: string, file: string): Map<string, string> => {
	const tokens = new Map<string, string[]>()
	postcss.parse(css, { from: file }).walkDecls(/^--/, (decl: Declaration) => {
		const key = `${decl.prop} in ${scopeOf(decl)}`
		tokens.set(key, [...(tokens.get(key) ?? []), decl.value.replace(/\s+/g, ' ')])
	})
	return new Map([...tokens].map(([key, values]) => [key, values.join(' | ')]))
}

// the tokens in which a site's theme differs from the template
export function themeTokenDifferences(site: string, template: string, file: string): string[] {
	const own = tokensByScope(site, file)
	const core = tokensByScope(template, file)
	return [...new Set([...core.keys(), ...own.keys()])].flatMap((key) => {
		const [mine, theirs] = [own.get(key), core.get(key)]
		if (mine === theirs) return []
		if (mine === undefined) return [`${key}: missing, the core has ${theirs}`]
		if (theirs === undefined) return [`${key}: not in the core theme`]
		return [`${key}: ${mine}, the core has ${theirs}`]
	})
}
