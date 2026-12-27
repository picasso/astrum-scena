import type { SiteConfig } from '../config/site-schema.ts'

// where the badge and the version chip of the footer stand on a page. Neither disappears because another
// setting removed the element they were put under: they move to the end of its column, and to a row under
// the columns when the whole column is gone

export type FooterSpot =
	| 'copyright'
	| 'copyrightInline'
	| 'quote'
	| 'social'
	| 'menu'
	| 'privacy'
	| 'recentWorks'
	| 'columns'

export type FooterSpots = { badge: FooterSpot | undefined; version: FooterSpot | undefined }

// the elements the page shows
export type FooterElements = Record<
	'quote' | 'social' | 'menu' | 'privacy' | 'recentWorks',
	boolean
>

// `social` ends the first column and `privacy` the middle one, which is on every page, so each of the
// two spots is also the end of its column, whether the element itself is there or not
function resolveSpot(place: FooterSpot, shown: FooterElements): FooterSpot {
	switch (place) {
		case 'quote':
		case 'social':
			if (!shown.quote && !shown.social) return 'columns'
			return shown[place] ? place : 'social'
		case 'menu':
			return shown.menu ? 'menu' : 'privacy'
		case 'recentWorks':
			return shown.recentWorks ? 'recentWorks' : 'columns'
		default:
			return place
	}
}

export const footerSpots = (
	{ badge, version }: Pick<SiteConfig['footer'], 'badge' | 'version'>,
	shown: FooterElements,
): FooterSpots => ({
	badge: badge === 'off' ? undefined : resolveSpot(badge.place, shown),
	version: version === 'off' ? undefined : resolveSpot(version.place, shown),
})
