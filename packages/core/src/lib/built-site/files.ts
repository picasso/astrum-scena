import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import type { DefaultTreeAdapterMap } from 'parse5'

// the built site as the checks of `astrum-scena dist check` read it: its files by POSIX path relative to
// the build directory, and the elements of its pages

export type Element = DefaultTreeAdapterMap['element']
export type Document = DefaultTreeAdapterMap['document']
type Node = DefaultTreeAdapterMap['node']

export const distFiles = (dist: string): string[] =>
	readdirSync(dist, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) =>
			path.relative(dist, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'),
		)
		.sort()

export const isFile = (file: string): boolean =>
	statSync(file, { throwIfNoEntry: false })?.isFile() ?? false

export const readDist = (dist: string, file: string): string =>
	readFileSync(path.join(dist, file), 'utf8')

export const readIfFile = (file: string): string | undefined =>
	isFile(file) ? readFileSync(file, 'utf8') : undefined

export function elements(node: Node, name: string): Element[] {
	const found: Element[] = []
	if ('tagName' in node && node.tagName === name) found.push(node)
	if ('childNodes' in node)
		for (const child of node.childNodes) found.push(...elements(child, name))
	return found
}

export const attribute = (node: Element, name: string): string | undefined =>
	node.attrs.find((item) => item.name === name)?.value

export const textContent = (node: Node): string =>
	'value' in node
		? node.value
		: 'childNodes' in node
			? node.childNodes.map(textContent).join('')
			: ''
