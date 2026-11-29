// the icon of a directive block as an mdast node. Markdown keeps the raw `html` node, whose bytes the
// render tests pin (a hast element would print `<path …></path>` for the SVG's `<path …/>`); MDX
// escapes `html` nodes into visible text, so there the same markup becomes a hast element tree carried
// by `data.hName`/`hProperties`/`hChildren`. The markup is one of the core's fixed icon strings,
// never author input, so the small tag reader below only needs elements with quoted attributes

type HastElement = {
	type: 'element'
	tagName: string
	properties: Record<string, string>
	children: HastElement[]
}

const TAG = /<(\/?)([a-z][a-z0-9]*)((?:\s+[a-zA-Z:-]+="[^"]*")*)\s*(\/?)>/gy
const ATTRIBUTE = /([a-zA-Z:-]+)="([^"]*)"/g

export function parseIconHtml(html: string): HastElement {
	const root: HastElement = { type: 'element', tagName: '', properties: {}, children: [] }
	const stack = [root]
	TAG.lastIndex = 0
	while (TAG.lastIndex < html.length) {
		const at = TAG.lastIndex
		const match = TAG.exec(html)
		if (!match) throw new Error(`icon markup is not plain elements at ${at}: ${html}`)
		const [, closing, tagName, attributes, selfClosing] = match
		if (closing) {
			if (stack.pop()?.tagName !== tagName)
				throw new Error(`icon markup closes <${tagName}> out of order: ${html}`)
			continue
		}
		const properties = Object.fromEntries(
			[...attributes!.matchAll(ATTRIBUTE)].map(([, name, value]) => [name!, value!]),
		)
		const element: HastElement = {
			type: 'element',
			tagName: tagName!,
			properties,
			children: [],
		}
		stack.at(-1)!.children.push(element)
		if (!selfClosing) stack.push(element)
	}
	if (stack.length !== 1 || root.children.length !== 1)
		throw new Error(`icon markup must be one closed element: ${html}`)
	return root.children[0]!
}

export type IconNode = {
	type: string
	value?: string
	data?: { hName: string; hProperties: Record<string, string>; hChildren: HastElement[] }
	children?: []
}

// `sourceFormat` is satteri's `ctx.sourceFormat`: `markdown` or `mdx`
export function iconNode(html: string, sourceFormat: string | undefined): IconNode {
	if (sourceFormat !== 'mdx') return { type: 'html', value: html }
	const { tagName, properties, children } = parseIconHtml(html)
	return {
		type: 'emphasis',
		data: { hName: tagName, hProperties: properties, hChildren: children },
		children: [],
	}
}
