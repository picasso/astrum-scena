import { readdirSync } from 'node:fs'
import path from 'node:path'

import type { Locale } from '../config/locale-schema.ts'

// the named replacement points: a site puts `src/overrides/<point>.astro` in its root and the
// core renders that component in place of its own visual part, while the element around it, its
// links, classes and scripts stay the core's

// the props the core passes to `src/overrides/logo.astro`
export type LogoReplacementProps = {
	// the header's logo slot, or the banner corner that shows the logo below the menu breakpoint
	placement: 'header' | 'banner'
	lang: Locale
	// the localized `identity.title`; the core's link around the mark already carries it as its name
	title: string
}

// the props the core passes to `src/overrides/footer-copyright.astro`
export type FooterCopyrightReplacementProps = {
	lang: Locale
	// `identity.copyright.since` and the year of the build
	since: number
	year: number
	// the localized `identity.copyright.holder`
	holder: string
	// the `home.copyright.rights` text of the locale
	rights: string
}

// the props of each replacement point by its name, the file name under `src/overrides/`
export type ReplacementPointProps = {
	logo: LogoReplacementProps
	'footer-copyright': FooterCopyrightReplacementProps
}

export type ReplacementPoint = keyof ReplacementPointProps

// what each point replaces, for the API reference; a Record, so a point added to the props map cannot
// be left out of the list
export const POINTS: Record<ReplacementPoint, string> = {
	logo: "The site's mark in the header's logo slot and in the banner corner below the menu breakpoint. Where `menu.sectionIcon` gives the current section an icon, the header slot shows that icon instead, or, with `menu.sectionIconSwap` and `menu.sticky` on, both, swapping to the mark once the bar is pinned; the banner shows the mark only on a page with a heading while `menu.topLogoSize` is not `off`, and the home page has neither header nor banner. It renders inside the core's home link, which keeps its label, pinning and the swap with the section icon, so it holds no interactive element; `menu.logoSize` and `menu.topLogoSize` scale only an `<svg>` inside it.",
	'footer-copyright':
		'The copyright line of the footer, on every page but the home page, which has no footer and keeps the core\'s own line over the slider. It renders inside the core\'s `<p class="site-footer__copyright">`, so it is phrasing content (`<span>`, `<em>`, text), never a `<div>` or `<p>`.',
}

export const REPLACEMENT_POINTS = (Object.keys(POINTS) as ReplacementPoint[]).sort()

export const OVERRIDES_DIR = 'src/overrides'

const isPoint = (name: string): name is ReplacementPoint => Object.hasOwn(POINTS, name)

export type OverrideEntry = { name: string; isFile: boolean }

// one problem per entry of the site's overrides directory that does not replace a known point; a
// hidden entry (`.DS_Store`) is the file system's, not the site's
export function replacementProblems(entries: readonly OverrideEntry[]): string[] {
	return entries.flatMap(({ name, isFile }) => {
		if (name.startsWith('.')) return []
		const file = `${OVERRIDES_DIR}/${name}`
		if (!isFile || !name.endsWith('.astro'))
			return [`${file}: only .astro components replace a point`]
		const point = name.slice(0, -'.astro'.length)
		return isPoint(point)
			? []
			: [
					`${file}: unknown replacement point "${point}"; known: ${REPLACEMENT_POINTS.join(', ')}`,
				]
	})
}

// the absolute file of each point the site replaces; a site without the directory replaces none
export function siteReplacements(siteRoot: string): Map<ReplacementPoint, string> {
	const dir = path.join(siteRoot, OVERRIDES_DIR)
	let entries: OverrideEntry[]
	try {
		entries = readdirSync(dir, { withFileTypes: true }).map((entry) => ({
			name: entry.name,
			isFile: entry.isFile(),
		}))
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Map()
		throw error
	}
	entries.sort((a, b) => a.name.localeCompare(b.name))
	const problems = replacementProblems(entries)
	if (problems.length > 0)
		throw new Error(
			`replacement points (${OVERRIDES_DIR}/<point>.astro):\n  ${problems.join('\n  ')}`,
		)
	return new Map(
		entries
			.filter(({ name }) => !name.startsWith('.'))
			.map(({ name }) => [
				name.slice(0, -'.astro'.length) as ReplacementPoint,
				path.join(dir, name),
			]),
	)
}
