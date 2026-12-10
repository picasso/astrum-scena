import { CALLOUT_ATTRIBUTES } from './callout/schema.ts'
import { LINKS_ATTRIBUTES } from './links/schema.ts'
import { NOTE_ATTRIBUTES } from './note/schema.ts'

// the container directives (`:::name … :::`) a site's Markdown may use: each mdast plugin claims its
// name from here, and the public API snapshot lists the same names with their attributes
export const DIRECTIVES = {
	callout: 'callout',
	links: 'links',
	note: 'note',
} as const

export type DirectiveName = (typeof DIRECTIVES)[keyof typeof DIRECTIVES]

// what each directive renders, for the API reference
export const DIRECTIVE_DESCRIPTIONS: Record<DirectiveName, string> = {
	callout:
		'A highlighted aside around its Markdown body: a solid panel or a side line in the neutral or an accent tone, with an optional icon.',
	links: 'A list of links at the end of a text: every link of its body, in order, becomes one item of a semantic `<ul>`. External `http(s)` links open in a new tab, relative paths and `#anchors` in the same one; any other scheme fails the build.',
	note: 'An errata note of the fact-check: what changed since the text was written, tied to its finding by `claim`. `/factcheck-apply` adds and updates it.',
}

// an attribute without `values` takes any string, or is a bare flag; the description is for the API
// reference
export type DirectiveAttribute = {
	readonly required: boolean
	readonly values?: readonly string[]
	readonly description: string
}
export type DirectiveAttributeSpec = Readonly<Record<string, DirectiveAttribute>>

// the attributes each parser accepts, declared once by the parser itself
export const DIRECTIVE_ATTRIBUTES = {
	[DIRECTIVES.callout]: CALLOUT_ATTRIBUTES,
	[DIRECTIVES.links]: LINKS_ATTRIBUTES,
	[DIRECTIVES.note]: NOTE_ATTRIBUTES,
} as const satisfies Record<DirectiveName, DirectiveAttributeSpec>
