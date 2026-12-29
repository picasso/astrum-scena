import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import postcss, { type Root } from 'postcss'

import { VARIANT_CSS_DIRS, type VariantCssFamily } from '../variant-css.ts'
import { distFiles, readDist } from './files.ts'

// a build ships the CSS of exactly the variants selectVariantCss picks, the album layouts only once an
// album is published. Variants are bundled into
// shared chunks under no name of their own, so a variant is found in dist by its signature: the
// selectors only its own stylesheet declares among the core's sources, compared after both sides are
// normalized the way the minifier rewrites them

export type VariantFiles = Record<VariantCssFamily, string[]>

// every stylesheet of each family, relative to the core package root
export const everyVariantCss = (coreRoot: string): VariantFiles =>
	Object.fromEntries(
		Object.entries(VARIANT_CSS_DIRS).map(([family, dir]) => [
			family,
			readdirSync(path.join(coreRoot, dir))
				.filter((file) => file.endsWith('.css'))
				.sort()
				.map((file) => `${dir}/${file}`),
		]),
	) as VariantFiles

// a selector list split at its top-level commas (`:is(a, b)` stays whole)
function splitSelectorList(list: string): string[] {
	const parts: string[] = []
	let depth = 0
	let start = 0
	for (let index = 0; index < list.length; index++) {
		const char = list[index]
		if (char === '(' || char === '[') depth++
		else if (char === ')' || char === ']') depth--
		else if (char === ',' && depth === 0) {
			parts.push(list.slice(start, index))
			start = index + 1
		}
	}
	return [...parts, list.slice(start)]
}

// minifiers drop the spaces around combinators and commas, the quotes of identifier attribute values
// and the second colon of the CSS2 pseudo-elements
export const normalizeSelector = (selector: string): string =>
	selector
		.replace(/\s+/g, ' ')
		.replace(/\s*([>+~,])\s*/g, '$1')
		.replace(/\(\s+/g, '(')
		.replace(/\s+\)/g, ')')
		.replace(/::(before|after|first-line|first-letter)\b/g, ':$1')
		.replace(/\[\s*([\w-]+)\s*([~|^$*]?=)\s*(['"])([\w-]+)\3\s*\]/g, '[$1$2$4]')
		.trim()

export function selectorsOf(roots: readonly Root[]): Set<string> {
	const found = new Set<string>()
	for (const root of roots)
		root.walkRules((rule) => {
			if (
				rule.parent?.type === 'atrule' &&
				/keyframes$/i.test((rule.parent as { name: string }).name)
			)
				return
			for (const selector of splitSelectorList(rule.selector))
				found.add(normalizeSelector(selector))
		})
	return found
}

// `selectors` holds the selectors of every stylesheet and Astro file of the core's sources; a variant
// file without a selector of its own cannot be told apart in dist, which is an error, not a pass
export function variantSignatures(
	selectors: ReadonlyMap<string, ReadonlySet<string>>,
	every: VariantFiles,
): Map<string, string[]> {
	const signatures = new Map<string, string[]>()
	for (const file of Object.values(every).flat()) {
		const own = selectors.get(file)
		if (!own) throw new Error(`${file}: variant stylesheet not found among the sources`)
		const elsewhere = new Set(
			[...selectors].flatMap(([other, names]) => (other === file ? [] : [...names])),
		)
		const signature = [...own].filter((selector) => !elsewhere.has(selector)).sort()
		if (signature.length === 0)
			throw new Error(
				`${file}: declares no selector of its own, so dist cannot show whether it shipped`,
			)
		signatures.set(file, signature)
	}
	return signatures
}

const INLINE_STYLE = /<style\b[^>]*>([\s\S]*?)<\/style>/g

// the normalized selectors of every stylesheet a build ships: its CSS files and the inline <style>
// blocks of its pages
export function distSelectors(dist: string): Set<string> {
	const files = distFiles(dist)
	const sheets = [
		...files.filter((file) => file.endsWith('.css')).map((file) => readDist(dist, file)),
		...files
			.filter((file) => file.endsWith('.html'))
			.flatMap((file) =>
				[...readDist(dist, file).matchAll(INLINE_STYLE)].map((match) => match[1]!),
			),
	]
	return selectorsOf(sheets.map((css) => postcss.parse(css)))
}

const IMPORT_URL = /^(?:url\(\s*)?(['"])(\.[^'"]+\.css)\1/

// the selected files plus the family's shared files they @import (compact.css, crop.css)
export function withSharedImports(
	selected: readonly string[],
	every: readonly string[],
	read: (file: string) => string,
): string[] {
	const result = new Set<string>()
	const visit = (file: string) => {
		if (result.has(file)) return
		result.add(file)
		postcss.parse(read(file), { from: file }).walkAtRules('import', (node) => {
			const specifier = IMPORT_URL.exec(node.params.trim())?.[2]
			if (!specifier) return
			const target = path.posix.normalize(
				path.posix.join(path.posix.dirname(file), specifier),
			)
			if (every.includes(target)) visit(target)
		})
	}
	selected.forEach(visit)
	return [...result].sort()
}

// the files each family must ship: the selected ones and what they import, read from the core
export const expectedVariantCss = (
	coreRoot: string,
	selected: VariantFiles,
	every: VariantFiles,
): VariantFiles =>
	Object.fromEntries(
		(Object.keys(every) as VariantCssFamily[]).map((family) => [
			family,
			withSharedImports(selected[family], every[family], (file) =>
				readFileSync(path.join(coreRoot, file), 'utf8'),
			),
		]),
	) as VariantFiles

const variantName = (file: string): string => path.posix.basename(file, '.css')

export function variantViolations({
	shipped,
	every,
	expected,
	signatures,
}: {
	shipped: ReadonlySet<string>
	every: VariantFiles
	expected: VariantFiles
	signatures: ReadonlyMap<string, readonly string[]>
}): string[] {
	const found: string[] = []
	for (const [family, files] of Object.entries(every) as [VariantCssFamily, string[]][]) {
		const wanted = new Set(expected[family])
		for (const file of files) {
			const signature = signatures.get(file) ?? []
			const present = signature.filter((selector) => shipped.has(selector))
			if (wanted.has(file) && present.length < signature.length) {
				const missing = signature.filter((name) => !present.includes(name))
				found.push(
					`${family}: the selected variant ${variantName(file)} is missing from dist (${missing.join(', ')})`,
				)
			}
			if (!wanted.has(file) && present.length > 0)
				found.push(
					`${family}: the unselected variant ${variantName(file)} is in dist (${present.join(', ')})`,
				)
		}
	}
	return found
}
