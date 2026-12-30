import { z } from 'astro/zod'

import { DRAFT_PREFIX } from '../modules/manifest.ts'
import {
	dependencyIssues,
	disabledMenuSegmentIssues,
	enabledModules,
	MODULE_IDS,
	MODULES,
} from '../modules/registry.ts'
import { addressesSchema, addressIssues } from './addresses.ts'
import { bannersSchema } from './banners.ts'
import {
	articlesOrderSchema,
	documentSurfaceSchema,
	moreDocsConfigSchema,
	surfaceWidthSchema,
} from './document-schemas.ts'
import { deriveImageRights, imageConfigSchema, type ImageRights } from './images-schema.ts'
import { LANGUAGE_SWITCHER_MODES } from './language-switcher.ts'
import { layoutSchema } from './layout.ts'
import {
	catalogIssues,
	effectiveCatalog,
	type Locale,
	localeCatalogEntrySchema,
	localeCodeSchema,
} from './locale-schema.ts'
import { type LocalizedLabel, localizedLabelSchema } from './localized-label.ts'
import { isLocalizedRouteTemplate } from './localized-route.ts'
import { localeCoverageIssues } from './localized-text.ts'
import { iconNameSchema, menuSchema } from './menu.ts'
import { privacySchema } from './privacy.ts'
import { seoSchema } from './seo-schema.ts'
import { taxonomyConfigSchema } from './taxonomy.ts'
import {
	ALBUM_LAYOUTS,
	CARD_GRID_RATIOS,
	CARD_PRESENTATIONS,
	FOOTER_CURVE_SHAPES,
	PORTFOLIO_LAYOUTS,
} from './variants.ts'

// schema of site.yaml and of the `site` of its lock, free of side effects so plain Node can load it;
// src/config/lock.ts resolves the one into the other and src/config/loader.ts reads the lock. z comes
// from `astro/zod` (repo convention) so the schema also runs under vitest, where the virtual
// `astro:schema` does not resolve.
// The YAML 1.2 core schema parses `off` as the string "off", not a boolean, so 'off' below is a string
// literal in enums and unions.

// a social link (footer and home overlay): `id` names the `social-icon--<id>` modifier,
// `icon` an svg in src/assets/icons/social, `hover` the brand colour of the circle on hover. `href` is
// an https URL (opened in a new tab) or a `/{lang}/…` route template resolved per locale.
const socialHrefSchema = z
	.string()
	.refine(
		(value) =>
			isLocalizedRouteTemplate(value) ||
			(URL.canParse(value) && new URL(value).protocol === 'https:'),
		{ message: 'href must be an https URL or a /{lang}/ route template' },
	)

const socialSchema = z
	.object({
		id: z
			.string()
			.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
				message: 'expected an id such as `telegram`',
			})
			.meta({
				description:
					'The id of the link, unique in the list; it names the `social-icon--<id>` style modifier.',
			}),
		href: socialHrefSchema.meta({
			description:
				'An https URL, opened in a new tab, or a `/{lang}/…` route template of the site, resolved per locale.',
		}),
		label: localizedLabelSchema.meta({
			description: 'The accessible name of the link in each locale.',
		}),
		icon: iconNameSchema.meta({
			description: 'The icon, a file name of `src/assets/icons/social/` without `.svg`.',
		}),
		// a hex colour only: the value lands in an inline style attribute
		hover: z
			.string()
			.regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, {
				message: 'expected a hex colour such as #229ed9',
			})
			.meta({
				description: 'The brand color of the icon circle under the pointer, a hex color.',
			}),
	})
	.strict()

export type SocialLink = z.infer<typeof socialSchema>

// a CSS color the core writes where no theme token reaches (the favicon is a separate SVG document): a
// hex color or a color function of plain numbers, so the value cannot close the attribute it lands in
const cssColorSchema = z
	.string()
	.regex(
		/^(?:#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([0-9a-z.%+\-\s,/]*\))$/,
		{ message: 'expected a CSS color such as #1b1b1f or oklch(0.2 0.01 280)' },
	)

// the `type` of the icon link by the file's extension
export const FAVICON_TYPES = {
	svg: 'image/svg+xml',
	png: 'image/png',
	ico: 'image/x-icon',
} as const

// the schema admits only these extensions
export const faviconType = (file: string): string =>
	FAVICON_TYPES[file.slice(file.lastIndexOf('.') + 1) as keyof typeof FAVICON_TYPES]

// a file inside the site's `public/`, served from the root: every segment is names joined by single
// dots, so neither `.`, `..`, an empty segment, a scheme nor an absolute path gets through
const faviconFileSchema = z
	.string()
	.regex(
		new RegExp(
			`^(?:[a-zA-Z0-9_-]+(?:\\.[a-zA-Z0-9_-]+)*/)*[a-zA-Z0-9_-]+(?:\\.[a-zA-Z0-9_-]+)*\\.(?:${Object.keys(FAVICON_TYPES).join('|')})$`,
		),
		{
			message: `expected a path inside public/ such as favicon.svg, ending in .${Object.keys(FAVICON_TYPES).join(', .')}`,
		},
	)

const socialListSchema = z
	.array(socialSchema)
	.superRefine((links, context) => {
		const seen = new Set<string>()
		links.forEach((link, index) => {
			if (seen.has(link.id))
				context.addIssue({
					code: 'custom',
					path: [index, 'id'],
					message: `duplicate social id "${link.id}"`,
				})
			seen.add(link.id)
		})
	})
	.meta({ description: 'The social links of the footer and the home overlay, in this order.' })

// topSection and footer.curve port the legacy theme's banner and curve options (`images.php`
// add_banner_section, `_section.scss`, `curve.php`): every legacy pick-one-of-many option is a config
// value with all its variants implemented. Legacy blur-onload and blur-onhover are not implemented

// the six legacy `.background-pattern` patterns of `_section.scss`, plus off; `plain` is the base
// data URI
const topSectionPatternSchema = z.enum([
	'off',
	'plain',
	'radial',
	'diagonal',
	'hatch',
	'carbon',
	'weave',
])

// on is 8px (3px over a pattern), small is 3px; at 768px and below CSS raises `on` to 20px
const topSectionBlurSchema = z.enum(['off', 'on', 'small'])

// a dark overlay: `mode` picks the variant and each variant keeps its own calibrated opacity, since
// mono and tint look different, so switching the mode needs no number change:
//   • off  — no overlay (legacy no-shade);
//   • mono — a black overlay (legacy monoshade) at `monoOpacity`;
//   • tint — a tint of the photo's dominant colour at `tintOpacity`.
// Opacities are integer percents, 1..99
const topSectionShadeSchema = z
	.object({
		mode: z.enum(['off', 'mono', 'tint']).default('mono').meta({
			description:
				"The dark overlay over the banner photo: none, black (`mono`) or a tint of the photo's dominant color.",
		}),
		monoOpacity: z
			.number()
			.int()
			.min(1)
			.max(99)
			.default(30)
			.meta({ description: 'The opacity of the `mono` overlay in percent.' }),
		tintOpacity: z
			.number()
			.int()
			.min(1)
			.max(99)
			.default(45)
			.meta({ description: 'The opacity of the `tint` overlay in percent.' }),
	})
	.strict()
	.prefault({})
	.meta({
		description:
			'The overlay that keeps the banner heading readable; each mode keeps its own opacity, so switching needs no number change.',
	})

// the banner split-heading accent: yellow `accent` or red `alt`. It is separate from
// `hero.galleryAccent`, which drives the home slider: the legacy theme kept the yellow tail on the photo
// page only and gave section banners a red accent, while albums stay yellow here
const bannerAccentSchema = z.enum(['accent', 'alt'])

const topSectionAccentSchema = z
	.object({
		album: bannerAccentSchema.default('accent').meta({
			description: 'The accent of the split heading of an album banner: `accent` or `alt`.',
		}),
		section: bannerAccentSchema
			.default('alt')
			.meta({ description: 'The accent of the split heading of a section banner.' }),
	})
	.strict()
	.prefault({})
	.meta({
		description:
			'The accent color of the banner split heading; the home slider has `hero.galleryAccent`.',
	})

// how the H1 arrives over the photo. Every variant starts after the image reveal (a CSS delay), so the
// heading always comes second; only the entrance differs:
//   • slide — slides up from under a mask, the text stays opaque throughout;
//   • fade  — fades in;
//   • off   — appears at once, no animation.
// Animating the opacity of large shadowed text drops subpixel antialiasing, which shimmers during
// ClientRouter transitions; slide and off never go translucent
const topSectionTitleRevealSchema = z.enum(['slide', 'fade', 'off'])

const topSectionSchema = z
	.object({
		parallax: z
			.boolean()
			.default(true)
			.meta({ description: 'Whether the banner photo moves slower than the page.' }),
		shadow: z
			.boolean()
			.default(true)
			.meta({ description: 'Whether the banner has an inset shadow along its edges.' }),
		blur: topSectionBlurSchema.default('off').meta({
			description: 'Blurs the banner photo: `on` (8px, 3px over a pattern) or `small` (3px).',
		}),
		pattern: topSectionPatternSchema
			.default('off')
			.meta({ description: 'A decorative pattern over the banner photo.' }),
		shade: topSectionShadeSchema,
		accent: topSectionAccentSchema,
		titleReveal: topSectionTitleRevealSchema.default('fade').meta({
			description:
				'How the banner heading arrives after the photo: it slides up from under a mask, fades in, or appears at once (`off`).',
		}),
	})
	.strict()
	.prefault({})
	.meta({
		description:
			'The banner at the top of an album, a section or a document: its photo effects and heading.',
	})

// the decorative upper edge of the inner-page footer: off or one of the seven legacy shapes with a
// height. An absent curve is the shape object with its defaults
const footerCurveSchema = z
	.union([
		z.literal('off'),
		z
			.object({
				shape: z
					.enum(FOOTER_CURVE_SHAPES)
					.default('downright')
					.meta({ description: 'The shape of the curve.' }),
				height: z
					.number()
					.int()
					.min(20)
					.max(200)
					.default(100)
					.meta({ description: 'The height of the curve in px.' }),
			})
			.strict(),
	])
	.prefault({})
	.meta({
		description:
			'The decorative upper edge of the footer on inner pages: `off` or a shape with its height.',
	})

// legacy `footer_columns` (`_footer.scss` `.columns-2/3/4`, theme default 2). It only changes the
// layout and is an upper bound: a column with nothing visible is not rendered and the grid shrinks to
// the visible ones. The legacy four-column variant is left out: at 1440 four columns squeeze the menu
// into unreadable 25% strips
const footerColumnsSchema = z.union([z.literal(1), z.literal(2), z.literal(3)])

// the footer quote; the text is localized (i18n `footer.quote`), so the config only switches it
const footerQuoteSchema = z.enum(['off', 'on'])

// `lang` shares its modes with `menu.lang` (language-switcher.ts) but is set independently; a
// locale-neutral page (`/rights/`, `/status/`) never shows it. `social` switches the footer icons only:
// the list and order come from the top-level `social`, and the home overlay is unaffected
const footerLangSchema = z.enum(LANGUAGE_SWITCHER_MODES)
const footerSocialSchema = z.enum(['off', 'on'])

// the footer promo grid (selection in src/lib/portfolio/footer-promo.ts). It shows what the page has
// not shown yet, other albums first, and each page gets its own deterministic set:
//   • count — the number of slots (1..12);
//   • favorites — slots reserved for `favorite` photos (0..count; 0 means no quota);
//   • freshness — how many times rarer the oldest photo appears than the newest (1..1000; 1 ignores
//     age), independent of the corpus size
// An absent grid is the object with its defaults
const footerRecentWorksSchema = z
	.union([
		z.literal('off'),
		z
			.object({
				count: z
					.number()
					.int()
					.min(1)
					.max(12)
					.default(6)
					.meta({ description: 'The number of photos of the grid.' }),
				favorites: z.number().int().min(0).max(12).default(2).meta({
					description:
						'How many of them are reserved for `favorite` photos, at most `count`; 0 sets no quota.',
				}),
				freshness: z.number().min(1).max(1000).default(10).meta({
					description:
						'How many times rarer the oldest photo appears than the newest; 1 ignores age.',
				}),
			})
			.strict()
			.refine((value) => value.favorites <= value.count, {
				message: 'favorites must not exceed count',
				path: ['favorites'],
			}),
	])
	.prefault({})
	.meta({
		description:
			'The footer grid of photos the page has not shown yet, other albums first, a deterministic set per page; `off` leaves it out.',
	})

// the "Made with Astrum Scena" badge. `card` has its backing always, so it takes no `background`: a
// branch of its own rejects the key instead of ignoring it. Without a `variant` the first branch, whose
// default it is, takes the block
const FOOTER_BADGE_PLACES = [
	'copyright',
	'quote',
	'social',
	'menu',
	'privacy',
	'recentWorks',
	'columns',
] as const
const footerBadgeShape = {
	color: z.enum(['theme', 'mono', 'brand']).default('theme').meta({
		description:
			'The colors: `theme` takes them from the theme of the site, `mono` draws everything in the footer text color, `brand` in the colors of Astrum Scena.',
	}),
	place: z.enum(FOOTER_BADGE_PLACES).default('privacy').meta({
		description:
			'Under which element of the footer it stands: `copyright`, `quote`, `social`, `menu`, `privacy`, `recentWorks`, or `columns` for a row of its own under the columns. When the page has no such element, it stands at the end of its column, and without the column under the columns.',
	}),
}
const footerBadgeSchema = z
	.union([
		z.literal('off'),
		z.discriminatedUnion(
			'variant',
			[
				z
					.object({
						variant: z.enum(['line', 'logo', 'plate']).default('logo').meta({
							description:
								'The look: `line` is the star with one line of text, `logo` the mark with the name and no caption, `plate` a two-part plate under the mountains, `card` a card with the star, the text and the mountains.',
						}),
						...footerBadgeShape,
						background: z.enum(['off', 'on']).default('off').meta({
							description:
								'Whether it stands on a backing with a border. Not with `variant: card`, which always has one.',
						}),
					})
					.strict(),
				z
					.object({
						variant: z.enum(['card']),
						...footerBadgeShape,
						background: z
							.never({
								error: '`variant: card` always has its backing; remove `background`',
							})
							.optional(),
					})
					.strict(),
			],
			{ unionFallback: true },
		),
	])
	.default('off')
	.meta({
		description:
			'The "Made with Astrum Scena" badge, a link to the npm page of the core: `off` or a block.',
	})

// the chip with the version of the site (package.json at its root) and of the installed core
const footerVersionSchema = z
	.union([
		z.literal('off'),
		z
			.object({
				place: z
					.enum(['copyrightInline', 'copyright', 'privacy', 'recentWorks', 'columns'])
					.default('copyrightInline')
					.meta({
						description:
							'Where it stands: `copyrightInline` is right of the copyright line, or under it when it does not fit; the others are the places of `footer.badge`, below the badge when both share one.',
					}),
				color: z.enum(['muted', 'accent']).default('muted').meta({
					description:
						'`muted` is the footer text color, translucent until the pointer is over it; `accent` the accent text color.',
				}),
				size: z
					.enum(['small', 'medium'])
					.default('small')
					.meta({ description: 'The size.' }),
				radius: z
					.union([z.literal(4), z.literal(8), z.literal('full')])
					.default('full')
					.meta({ description: 'The corner radius in px, or `full` for round ends.' }),
			})
			.strict(),
	])
	.default('off')
	.meta({
		description:
			'The chip with two versions, the site on the left and the core on the right: `off` or a block. The site needs a `version` in its `package.json`.',
	})

const articlesSchema = z
	.object({
		order: articlesOrderSchema
			.default('newest')
			.meta({ description: 'The order of the articles index.' }),
	})
	.strict()
	.prefault({})
	.meta({ description: 'The articles section.' })

// the fields of a kind's block constrain each other, so an override writes the block whole: an
// absent block is the core's, a written one gets no defaults
const moreDocsSchema = z
	.object({
		article: moreDocsConfigSchema
			.default({
				source: 'siblings',
				layout: 'grid',
				width: 'medium',
				heading: 'on',
				media: 'on',
				excerpt: 'on',
				card: 'details',
				ratio: 'vista',
				columns: 3,
				gap: 16,
				order: 'newest',
				limit: 'all',
			})
			.meta({ description: 'The more-documents block under an article.' }),
		page: moreDocsConfigSchema
			.default({
				source: 'off',
				layout: 'grid',
				width: 'wide',
				heading: 'on',
				media: 'on',
				excerpt: 'off',
				card: 'title-slide',
				ratio: 'vista',
				columns: 3,
				gap: 16,
			})
			.meta({
				description: 'The more-documents block under a page; pages have no `newest` order.',
			}),
	})
	.strict()
	.prefault({})
	.superRefine((value, context) => {
		if (value.page.order === 'newest')
			context.addIssue({
				code: 'custom',
				path: ['page', 'order'],
				message: 'page does not support newest order',
			})
	})
	.meta({
		description:
			'The more-documents block under a document, by kind. Its fields constrain each other, so a block is written whole: a written block gets no defaults. A document names its own targets in its `moreDocs`.',
	})

// card and list rules shared by every collection (albums, articles, the courses archive), as the
// legacy theme kept them in one place (`_grid-layout.scss`) rather than per section:
//   • excerptHiddenBelow — the legacy theme hid the card excerpt below 768. A media query cannot read a
//     custom property, so this is an enum of implemented breakpoints, not a free number;
//   • moreLink — a "read more" link the legacy cards never had; the `on` variant is implemented
const excerptHiddenBelowSchema = z.union([
	z.literal('off'),
	z.literal(480),
	z.literal(768),
	z.literal(1024),
])

const listingSchema = z
	.object({
		excerptHiddenBelow: excerptHiddenBelowSchema.default(768).meta({
			description:
				'Below which viewport width in px a card hides its excerpt, or `off` to always show it.',
		}),
		moreLink: z
			.enum(['off', 'on'])
			.default('off')
			.meta({ description: 'Whether a card shows a read-more link.' }),
	})
	.strict()
	.prefault({})
	.meta({ description: 'Card rules shared by every collection index.' })

// the album page and the Portfolio index keep only a width here: `album.layout` and `portfolio.layout`
// are the only mode selectors, so two sources of truth cannot drift apart
const widthOnlySurfaceSchema = z
	.object({ width: surfaceWidthSchema.default('gallery') })
	.strict()
	.prefault({})
	.meta({
		description:
			'The width of the surface; its layout is `portfolio.layout` or `album.layout`.',
	})

const surfacesSchema = z
	.object({
		portfolioIndex: widthOnlySurfaceSchema,
		album: widthOnlySurfaceSchema,
		articlesIndex: documentSurfaceSchema({
			width: 'standard',
			kind: 'masonry',
			ratio: 'original',
		}).meta({ description: 'The articles index.' }),
	})
	.strict()
	.prefault({})
	.meta({ description: 'The width and layout of each index surface.' })

// gallery layout settings, tuned to the 1440 container and the [400, 800] grid derivatives; the
// numeric bounds are fail-closed. portfolio.layout and album.layout list the implemented modes
// (lib/portfolio/portfolio-layout.ts, album-layout.ts)
const masonryLayoutSchema = (defaults: { gap: number }) =>
	z
		.object({
			minColumnWidth: z.number().int().min(160).max(640).default(300).meta({
				description:
					'The narrowest column in px; the masonry fits as many columns as this allows.',
			}),
			gap: z
				.number()
				.int()
				.min(0)
				.max(64)
				.default(defaults.gap)
				.meta({ description: 'The gap between tiles in px.' }),
			maxColumns: z
				.number()
				.int()
				.min(1)
				.max(8)
				.default(5)
				.meta({ description: 'The most columns on a wide container.' }),
		})
		.strict()
		.prefault({})
		.meta({
			description: 'The settings of the `masonry` layout: columns of natural-height tiles.',
		})

const justifiedLayoutSchema = z
	.object({
		targetRowHeight: z
			.number()
			.int()
			.min(80)
			.max(640)
			.default(160)
			.meta({ description: 'The row height in px the layout aims for.' }),
		gap: z
			.number()
			.int()
			.min(0)
			.max(64)
			.default(12)
			.meta({ description: 'The gap between tiles in px.' }),
	})
	.strict()
	.prefault({})
	.meta({
		description:
			'The settings of the `justified` layout: rows of equal height that fill the width.',
	})

// an even card grid: `columns` is exact once the grid is at least 720px wide (narrower, it auto-fits
// cards of at least 220px), `ratio` is the preview frame (the moreDocs grid set, without original)
const cardGridLayoutSchema = z
	.object({
		columns: z.number().int().min(1).max(6).default(3).meta({
			description:
				'The number of columns once the grid is at least 720px wide; narrower, it fits cards of at least 220px.',
		}),
		gap: z
			.number()
			.int()
			.min(0)
			.max(64)
			.default(16)
			.meta({ description: 'The gap between cards in px.' }),
		ratio: z
			.enum(CARD_GRID_RATIOS)
			.default('vista')
			.meta({ description: 'The frame of a card cover.' }),
	})
	.strict()
	.prefault({})
	.meta({ description: 'The settings of the `grid` layout: an even grid of cards.' })

// a mode selector plus the settings of every implemented mode (lib/portfolio/portfolio-layout.ts), on the
// same principle as album: the inactive block is kept and validated
const portfolioLayoutSchema = z
	.object({
		layout: z.enum(PORTFOLIO_LAYOUTS).default('masonry').meta({
			description:
				'The layout of the album cards; the block of each layout keeps its settings, validated even while inactive.',
		}),
		// the album card look (variants.ts), in both modes
		card: z.enum(CARD_PRESENTATIONS).default('details').meta({
			description:
				'The album card look: `details` (title and text under the cover), `title-strip` or `title-slide`.',
		}),
		// the `details` card text: the album excerpt, else whole sentences of the description. As in
		// moreDocs, the compact looks show no text and so require `off`
		excerpt: z.enum(['on', 'off']).default('on').meta({
			description:
				'Whether a `details` card shows the album excerpt, else whole sentences of its description; a compact card needs `off`.',
		}),
		masonry: masonryLayoutSchema({ gap: 16 }),
		grid: cardGridLayoutSchema,
	})
	.strict()
	.refine((value) => value.card === 'details' || value.excerpt === 'off', {
		message: 'compact presentations require excerpt: off',
		path: ['excerpt'],
	})
	.prefault({})
	.meta({ description: 'The Portfolio index: how the album cards are laid out.' })

// album: a mode selector plus the settings of every implemented mode (lib/portfolio/album-layout.ts).
// Every block is always validated, active or not, so a typo surfaces now rather than at a
// later switch; unknown keys are errors. The square/rect crop grid: `columns` is the maximum,
// `minColumns` the minimum on a narrow container (1 | 2), and in between a tile is never narrower than
// 240px
const cropGridLayoutSchema = z
	.object({
		columns: z.number().int().min(1).max(6).default(4).meta({
			description:
				'The most columns; between `minColumns` and this, a tile is never narrower than 240px.',
		}),
		gap: z
			.number()
			.int()
			.min(0)
			.max(64)
			.default(12)
			.meta({ description: 'The gap between tiles in px.' }),
		minColumns: z
			.union([z.literal(1), z.literal(2)])
			.default(2)
			.meta({ description: 'The columns on a narrow container, at most `columns`.' }),
	})
	.strict()
	.refine((value) => value.minColumns <= value.columns, {
		message: 'minColumns must not exceed columns',
		path: ['minColumns'],
	})
	.prefault({})
	.meta({ description: 'The settings of a crop grid of equal tiles.' })

const albumLayoutSchema = z
	.object({
		layout: z.enum(ALBUM_LAYOUTS).default('justified').meta({
			description:
				'The layout of the photos of an album; every block is validated, active or not.',
		}),
		justified: justifiedLayoutSchema, // the same bounds as portfolio.masonry, with independent values
		masonry: masonryLayoutSchema({ gap: 12 }),
		square: cropGridLayoutSchema.meta({
			description: 'The settings of the `square` crop grid.',
		}),
		rect: cropGridLayoutSchema.meta({ description: 'The settings of the `rect` crop grid.' }),
	})
	.strict()
	.prefault({})
	.meta({ description: 'The album page: how its photos are laid out.' })

// photo page toggles:
//   • dominantStrip — a dominantColor strip above the menu instead of the empty legacy `.empty` banner;
//   • showRelated — a thumbnail grid of the album's other photos under the text
const photoDisplaySchema = z
	.object({
		dominantStrip: z
			.enum(['off', 'on'])
			.default('on')
			.meta({ description: "A strip in the photo's dominant color above the menu." }),
		showRelated: z
			.enum(['off', 'on'])
			.default('on')
			.meta({ description: "A grid of the album's other photos under the text." }),
	})
	.strict()
	.prefault({})
	.meta({ description: 'The photo page.' })

// the album list in the left column of Portfolio and album pages. On narrow screens (< 1024) a list
// of `collapseFrom` or more albums folds into an "Albums (N) · current" disclosure; desktop needs no
// threshold, since the column is capped at the viewport height and scrolls when the list overflows
const albumListSchema = z
	.object({
		collapseFrom: z.number().int().min(2).max(100).default(8).meta({
			description:
				'Below 1024px, a list of this many albums or more folds into a disclosure.',
		}),
	})
	.strict()
	.prefault({})
	.meta({ description: 'The album list in the side column of the Portfolio and album pages.' })

// contacts keeps the legacy image + form layout. `aside` sets the decorative, non-clickable left image:
// `image` is a photo id (`off` drops it and the form takes the full width); `width` an integer percent
// of the container, 20..40 (legacy 1/4 = 25); `ratio` a portrait frame (`original` is uncropped,
// otherwise cover at the photo's focalPoint); `frame`/`frameColor` the Wrap Around frame scale
// (image-frame.css)
export const CONTACTS_ASIDE_RATIOS = ['original', '1:1', '4:5', '3:4', '2:3', '9:16'] as const
export const CONTACTS_ASIDE_WIDTH = { min: 20, max: 40 } as const

const contactsSchema = z
	.object({
		aside: z
			.object({
				image: z
					.union([z.literal('off'), z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)])
					.default('off')
					.meta({
						description:
							'The photo id of the decorative image beside the form, or `off` to give the form the full width.',
					}),
				width: z
					.number()
					.int()
					.min(CONTACTS_ASIDE_WIDTH.min)
					.max(CONTACTS_ASIDE_WIDTH.max)
					.default(34)
					.meta({ description: 'The width of the image in percent of the container.' }),
				ratio: z.enum(CONTACTS_ASIDE_RATIOS).default('original').meta({
					description:
						"A portrait frame of the image, cropped at the photo's `focalPoint`, or `original`.",
				}),
				frame: z
					.enum(['none', 'thin', 'medium', 'thick'])
					.default('thick')
					.meta({ description: 'The width of the frame around the image.' }),
				frameColor: z
					.enum(['default', 'alt'])
					.default('alt')
					.meta({ description: 'The color of the frame.' }),
			})
			.strict()
			.prefault({})
			.meta({ description: 'The image beside the contact form.' }),
	})
	.strict()
	.prefault({})
	.meta({ description: 'The Contacts page.' })

// PhotoSwipe viewer options ported from the legacy theme (`scripts/frontend/gallery/lightbox.js`,
// `jquery.photoswipe.js`) and mapped onto PhotoSwipeLightbox v5: showHideAnimationType 'zoom' is the
// legacy showHideOpacity:false (zoom from the thumbnail), the legacy show/hide/slide durations were
// 800ms and loop defaulted to true. The island reads the values from a data attribute on its container
const viewerSchema = z
	.object({
		showHideAnimationType: z.enum(['zoom', 'fade', 'none']).default('zoom').meta({
			description:
				'How the viewer opens and closes: zooming from the thumbnail, fading or at once.',
		}),
		showAnimationDuration: z
			.number()
			.int()
			.min(0)
			.max(5000)
			.default(800)
			.meta({ description: 'The opening animation in ms.' }),
		hideAnimationDuration: z
			.number()
			.int()
			.min(0)
			.max(5000)
			.default(800)
			.meta({ description: 'The closing animation in ms.' }),
		zoomAnimationDuration: z
			.number()
			.int()
			.min(0)
			.max(5000)
			.default(800)
			.meta({ description: 'The zoom animation in ms.' }),
		loop: z
			.boolean()
			.default(true)
			.meta({ description: 'Whether the last photo leads back to the first.' }),
		bgOpacity: z
			.number()
			.min(0)
			.max(1)
			.default(1)
			.meta({ description: 'The opacity of the backdrop.' }),
		easing: z
			.string()
			.min(1)
			.default('cubic-bezier(0.4, 0, 0.22, 1)')
			.meta({ description: 'The CSS easing of the animations.' }),
		// viewer chrome and behaviour: `counter` is the "1 / N" counter, `fullscreen` the fullscreen
		// button, `moreInfo` the "More info →" link to the photo page, `copyright` the copyright line in
		// the bottom bar; `idle` is how many ms without mouse movement pass before the top bar and arrows
		// fade (off keeps them); `slideSpring` is the arrow/keyboard transition softness (lower is slower,
		// off is instant)
		counter: z.enum(['on', 'off']).default('off').meta({ description: 'The `1 / N` counter.' }),
		fullscreen: z
			.enum(['on', 'off'])
			.default('on')
			.meta({ description: 'The fullscreen button.' }),
		moreInfo: z
			.enum(['on', 'off'])
			.default('on')
			.meta({ description: 'The link to the photo page.' }),
		copyright: z
			.enum(['on', 'off'])
			.default('on')
			.meta({ description: 'The copyright line of the bottom bar.' }),
		idle: z
			.union([z.literal('off'), z.number().int().min(500).max(60000)])
			.default(4000)
			.meta({
				description:
					'The ms without pointer movement before the top bar and arrows fade, or `off` to keep them.',
			}),
		slideSpring: z
			.union([z.literal('off'), z.number().int().min(5).max(60)])
			.default(20)
			.meta({
				description:
					'The softness of the slide transition of the arrows and keys, lower being slower, or `off` for none.',
			}),
	})
	.strict()
	.prefault({})
	.meta({ description: 'The full-screen photo viewer.' })

// a tuple with a rest element types the list as non-empty
export const localesSchema = z
	.tuple([localeCodeSchema], localeCodeSchema)
	.refine((locales) => new Set(locales).size === locales.length, {
		message: 'content.locales must not repeat a locale',
	})

// `locales` lists the site's locales; its order is the language switcher order and its first entry the
// default locale (x-default, Astro `defaultLocale`). The reference locale (ADR-0013) is the only source
// of Tier-1 document-level fields (coverId, publishedAt, legacyId, courseStatus, unlisted). `catalog` overrides fields of
// the core's locale defaults and adds the codes the core has no default for, each with every field;
// the lock holds the effective entry of each locale the site builds and of the service copy's language.
// `taxonomy` holds the enumerations of the content's taxonomy (config/taxonomy.ts).
const contentConfigSchema = z
	.object({
		locales: localesSchema.meta({
			description:
				'The locale codes of the site, each two or three lowercase letters: their order is the order of the language switcher, and the first is the default locale.',
		}),
		referenceLocale: localeCodeSchema.meta({
			description:
				'The locale the content is written in first, one of `locales`; only its documents carry the fields shared by every translation (`coverId`, `publishedAt`, `legacyId`, `courseStatus`, `unlisted`).',
		}),
		catalog: z
			.record(
				localeCodeSchema,
				localeCatalogEntrySchema.partial().meta({
					description: "The entry of one locale code, field by field over the core's.",
				}),
			)
			.default({})
			.meta({
				description:
					'What the core knows of each locale. The core has entries for `en` and `ru`, which a site overrides field by field; a new code needs every field.',
			}),
		taxonomy: taxonomyConfigSchema,
	})
	.strict()
	.refine((value) => value.locales.includes(value.referenceLocale), {
		message: 'content.referenceLocale must be one of content.locales',
		path: ['referenceLocale'],
	})
	.superRefine((value, context) => {
		for (const issue of catalogIssues(value)) context.addIssue({ code: 'custom', ...issue })
	})
	.transform(({ catalog, ...value }) => ({
		...value,
		catalog: effectiveCatalog(value.locales, catalog),
	}))
	.meta({ description: 'The locales of the content and its taxonomy.' })

// the canonical production origin (`site`, canonical URLs, sitemap, robots.txt): an https origin with
// nothing after the host, so `new URL(path, origin)` never drops or doubles a segment
export const originSchema = z
	.string()
	.refine((value) => URL.canParse(value) && new URL(value).protocol === 'https:', {
		message: 'origin must be an https URL',
	})
	.refine((value) => !URL.canParse(value) || new URL(value).origin === value, {
		message: 'origin must have no path, trailing slash, query or fragment',
	})

const hostSchema = z
	.string()
	.regex(/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/, {
		message: 'expected a lowercase host name',
	})

// links to the author's own hosts are self-links, not third-party facts (ADR-0011). The origin host and
// the `www.` variants are derived; `ownHosts` lists only the other (former) hosts.
const factcheckConfigSchema = z
	.object({
		ownHosts: z.array(hostSchema).default([]).meta({
			description:
				'Former hosts of the site whose links are self-links rather than claims to check; the host of `origin` and its `www.` variant count without being listed.',
		}),
	})
	.strict()
	.prefault({})
	.meta({ description: 'The fact-check of the documents.' })

// who the site belongs to, per locale: the site name (page titles, logo and slider labels), the alt
// text of a featured slide with neither title nor description, and the copyright line of the home
// overlay and the footer (`Copyright © <since>-<current year> <holder>.`)
const identitySchema = z
	.object({
		title: localizedLabelSchema.meta({
			description:
				'The name of the site in each locale: page titles, the logo and the slider labels.',
		}),
		photoAlt: localizedLabelSchema.meta({
			description: 'The alt text of a featured slide with neither title nor description.',
		}),
		copyright: z
			.object({
				holder: localizedLabelSchema.meta({
					description: 'The copyright holder in each locale.',
				}),
				since: z
					.number()
					.int()
					.min(1900)
					.max(2100)
					.meta({ description: 'The first year of the copyright range.' }),
			})
			.strict()
			.meta({
				description:
					'The copyright line of the footer and the home overlay, `Copyright © <since>-<year> <holder>.`',
			}),
	})
	.strict()
	.meta({ description: 'Who the site belongs to, per locale.' })

export type IdentityConfig = z.infer<typeof identitySchema>

// a key per enabled module, checked by the module's own schema; a module left out is disabled, and a
// key the registry does not know fails with the known ones
const modulesSchema = z
	.object(
		Object.fromEntries(MODULES.map((module) => [module.id, module.config.optional()])) as {
			[M in (typeof MODULES)[number] as M['id']]: z.ZodOptional<M['config']>
		},
	)
	// a strict object would report a misspelt module as an unrecognized key, without the known ones
	.catchall(z.unknown())
	.superRefine((value, context) => {
		for (const key of Object.keys(value))
			if (!(MODULE_IDS as readonly string[]).includes(key))
				context.addIssue({
					code: 'custom',
					path: [key],
					message: `unknown module; known: ${MODULE_IDS.join(', ')}`,
				})
	})
	.prefault({})
	.meta({
		description:
			'The enabled modules: a section per module, checked by its own schema; `{}` enables a module with its defaults, and a module left out is disabled.',
	})

// a key per draft of the site (`src/drafts/<id>/`), checked by the draft's own schema when resolve
// reads the drafts; optional rather than defaulted, so the lock of a site without drafts has no key
const draftsSchema = z
	.record(z.string(), z.unknown())
	.superRefine((value, context) => {
		for (const key of Object.keys(value))
			if (!key.startsWith(DRAFT_PREFIX))
				context.addIssue({
					code: 'custom',
					path: [key],
					message: `not a draft; a draft's id starts with "${DRAFT_PREFIX}"`,
				})
	})
	.optional()
	.meta({
		description:
			"The settings of the site's drafts: a section per directory of `src/drafts/`, checked by the schema its `draft.ts` declares; a draft without a section gets its defaults, and a section without a draft fails.",
	})

// a directory of the site in canonical POSIX form: relative, no empty, `.` or `..` segment, so two
// paths name the same directory exactly when they are equal
const siteDirSchema = z
	.string()
	.refine((value) => value.split('/').every((part) => !['', '.', '..'].includes(part)), {
		message: 'expected a path relative to the site root, without empty, `.` or `..` segments',
	})

// the output of the WordPress migration; optional rather than defaulted, so the lock of a site that
// never migrated has no key
const migrationSchema = z
	.object({
		dataDir: siteDirSchema.default('migration/data').meta({
			description:
				'The directory of the migration data (mappings, decisions, errata, the legacy corpus): a path relative to the site root, without empty, `.` or `..` segments, other than `reportsDir`.',
		}),
		reportsDir: siteDirSchema.default('docs/migration').meta({
			description:
				'The directory the migration writes its reports to: a path relative to the site root, without empty, `.` or `..` segments, other than `dataDir`.',
		}),
		strictImport: z.boolean().optional().meta({
			description:
				'`true` while every imported file must stay as the import wrote it: `astrum-scena-migrate-wp import --check` then fails on an edited or missing file and names each, and the CI of the site runs it. Remove the key to start editing the content by hand.',
		}),
		closed: z.boolean().optional().meta({
			description:
				'`true` closes the migration phase: the gates fail while the migration package or its skills are still installed, and its commands write nothing. Left out, the phase is open; the data and reports directories stay in the repository either way.',
		}),
	})
	.strict()
	.superRefine((value, context) => {
		if (value.dataDir === value.reportsDir)
			context.addIssue({
				code: 'custom',
				path: [],
				message: 'dataDir and reportsDir must be different directories',
			})
	})
	.optional()
	.meta({
		description:
			'The paths and the phase of the WordPress migration of the site; a site that does not migrate leaves the section out.',
	})

// optional rather than defaulted, so the lock of a site without the section has no key
const analyticsSchema = z
	.object({
		cloudflare: z.boolean().meta({
			description:
				'`true` lets the Cloudflare Web Analytics beacon through the Content Security Policy of the site: `https://static.cloudflareinsights.com` in `script-src` and `https://cloudflareinsights.com` in `connect-src`. Cloudflare inserts the beacon itself once Web Analytics is enabled for the domain of the site, not for its Pages project; the core adds none.',
		}),
	})
	.strict()
	.optional()
	.meta({
		description:
			'The visitor analytics the hosting adds to the pages; a site without any leaves the section out.',
	})

// the image rights derived from `origin` need the root, which no section default can see
function withDerivedRights<
	T extends { origin: string; images: { rights: Parameters<typeof deriveImageRights>[0] } },
>(value: T): T & { images: { rights: ImageRights } } {
	return {
		...value,
		images: { ...value.images, rights: deriveImageRights(value.images.rights, value.origin) },
	}
}

// strict at every level (fail-closed): an unknown key anywhere fails the build instead of passing
// silently; exported for the accept/reject unit tests. The site's own data is required; every
// behaviour section has the core's defaults, and an override merges into them key by key (a written
// array or scalar replaces the default whole; a `moreDocs.<kind>` block is written whole)
export const siteSchema = z
	.object({
		schemaVersion: z.literal(4).meta({
			description:
				'The version of the file format; the core rejects a missing or unsupported one.',
		}),
		origin: originSchema.meta({
			description:
				'The canonical production origin, an https origin with nothing after the host: canonical URLs, the sitemap, robots.txt and the derived image rights.',
		}),
		identity: identitySchema,
		content: contentConfigSchema,
		addresses: addressesSchema,
		factcheck: factcheckConfigSchema,
		privacy: privacySchema,
		theme: z
			.object({
				// dark|light is a hard default that ignores the system; auto follows prefers-color-scheme,
				// else dark. A saved user choice always wins
				default: z.enum(['dark', 'light', 'auto']).default('dark').meta({
					description:
						"The theme of a first visit: `dark` or `light` whatever the system, or `auto` to follow its preference; a visitor's saved choice wins.",
				}),
				toggleVisible: z
					.boolean()
					.default(true)
					.meta({ description: 'Whether the site shows a theme toggle at all.' }),
				matchCore: z.boolean().optional().meta({
					description:
						"Whether the site takes the core theme unchanged: `check theme` then holds `src/theme/theme.css` to the installed core's template, and `theme sync` rewrites it from there.",
				}),
				// the site's own icon from `file`; without it, the core's neutral icon, a rounded square
				// with a disc in `background` and `foreground`
				favicon: z
					.object({
						file: faviconFileSchema.optional().meta({
							description:
								"The site's own icon, a path inside `public/` ending in `.svg`, `.png` or `.ico`; without it the core draws its neutral icon.",
						}),
						background: cssColorSchema.default('#1b1b1f').meta({
							description:
								"The background of the core's icon, a hex color or a color function.",
						}),
						foreground: cssColorSchema
							.default('#fcbf00')
							.meta({ description: "The disc of the core's icon." }),
					})
					.strict()
					.prefault({})
					.meta({ description: 'The favicon.' }),
			})
			.strict()
			.prefault({})
			.meta({ description: 'The color theme.' }),
		hero: z
			.object({
				galleryAccent: z
					.enum(['accent', 'alt'])
					.default('accent')
					.meta({ description: 'The accent of the home slider headings.' }),
			})
			.strict()
			.prefault({})
			.meta({ description: 'The home page slider.' }),
		menu: menuSchema,
		slider: z
			.object({
				speed: z
					.number()
					.int()
					.positive()
					.default(1000)
					.meta({ description: 'The slide transition in ms.' }),
				autoplayDelay: z
					.number()
					.int()
					.positive()
					.default(15000)
					.meta({ description: 'The ms a slide stays before the next.' }),
				truncateBudget: z.number().int().positive().default(400).meta({
					description: 'The characters of a slide description before it is cut.',
				}),
			})
			.strict()
			.prefault({})
			.meta({ description: 'The home slider of the featured photos.' }),
		social: socialListSchema,
		topSection: topSectionSchema,
		footer: z
			.object({
				columns: footerColumnsSchema.default(3).meta({
					description:
						'The most footer columns; a column with nothing visible is left out and the grid shrinks.',
				}),
				curve: footerCurveSchema,
				quote: footerQuoteSchema
					.default('on')
					.meta({ description: 'Whether the footer shows the `footer.quote` text.' }),
				lang: footerLangSchema.default('code').meta({
					description: 'How the footer language switcher names the languages, or `off`.',
				}),
				social: footerSocialSchema
					.default('on')
					.meta({ description: 'Whether the footer shows the `social` icons.' }),
				recentWorks: footerRecentWorksSchema,
				badge: footerBadgeSchema,
				version: footerVersionSchema,
			})
			.strict()
			.prefault({})
			.meta({ description: 'The footer.' }),
		articles: articlesSchema,
		modules: modulesSchema,
		drafts: draftsSchema,
		migration: migrationSchema,
		analytics: analyticsSchema,
		moreDocs: moreDocsSchema,
		listing: listingSchema,
		layout: layoutSchema,
		surfaces: surfacesSchema,
		banners: bannersSchema,
		portfolio: portfolioLayoutSchema,
		albumList: albumListSchema,
		album: albumLayoutSchema,
		photo: photoDisplaySchema,
		contacts: contactsSchema,
		viewer: viewerSchema,
		// nested rather than merged into the root: the site and its images both have a `privacy`
		seo: seoSchema,
		images: imageConfigSchema,
	})
	.strict()
	.superRefine((value, context) => {
		// a config text has exactly the active locales: a missing one would fail a page, another one
		// is dead text
		const requireLocales = (text: LocalizedLabel, path: (string | number)[]) => {
			for (const issue of localeCoverageIssues(text, value.content.locales))
				context.addIssue({
					code: 'custom',
					path: [...path, ...issue.path],
					message: issue.message,
				})
		}
		requireLocales(value.identity.title, ['identity', 'title'])
		requireLocales(value.identity.photoAlt, ['identity', 'photoAlt'])
		requireLocales(value.identity.copyright.holder, ['identity', 'copyright', 'holder'])
		requireLocales(value.privacy.controller.name, ['privacy', 'controller', 'name'])
		requireLocales(value.seo.description, ['seo', 'description'])
		value.menu.items.forEach((item, index) =>
			requireLocales(item.label, ['menu', 'items', index, 'label']),
		)
		value.social.forEach((link, index) =>
			requireLocales(link.label, ['social', index, 'label']),
		)
		for (const [id, dimension] of Object.entries(value.content.taxonomy.dimensions))
			requireLocales(dimension.label, ['content', 'taxonomy', 'dimensions', id, 'label'])
		const enabled = Object.keys(value.modules)
		for (const issue of [
			...dependencyIssues(enabled),
			// the album section may take the segment of a module the site has not enabled
			...disabledMenuSegmentIssues(value.menu.items, enabled).filter(
				({ path }) =>
					value.menu.items[path[2] as number]!.segment !== value.addresses.albumsSegment,
			),
			...addressIssues(value.addresses, {
				locales: value.content.locales,
				images: value.images,
				modules: enabledModules(value),
			}),
		])
			context.addIssue({ code: 'custom', ...issue })
	})
	.transform(withDerivedRights)
	.meta({
		description:
			"The one config tree of the site: its own data is required, every other section has the core's defaults. A written object merges into its defaults key by key, a written scalar or array replaces the default whole, and an unknown key fails at any depth.",
	})

export type SiteConfig = z.infer<typeof siteSchema>

export type ContentConfig = z.infer<typeof contentConfigSchema>

export type FactcheckConfig = z.infer<typeof factcheckConfigSchema>

export type FooterBadge = Exclude<SiteConfig['footer']['badge'], 'off'>
export type FooterVersion = Exclude<SiteConfig['footer']['version'], 'off'>

// the only source of Tier-1 document-level fields (ADR-0013)
export type ReferenceLocale = ContentConfig['referenceLocale']

// x-default, Astro `defaultLocale` and the fallback of `Astro.currentLocale`
export function defaultLocale(config: { content: Pick<ContentConfig, 'locales'> }): Locale {
	return config.content.locales[0]
}

// reaches the PhotoSwipe island through a data attribute on its container
export type ViewerConfig = z.infer<typeof viewerSchema>

export type TopSectionConfig = z.infer<typeof topSectionSchema>
export type TopSectionTitleReveal = z.infer<typeof topSectionTitleRevealSchema>
// `accent` is yellow, `alt` is red
export type BannerAccent = z.infer<typeof bannerAccentSchema>
// `off` plus the six legacy patterns
export type TopSectionPattern = z.infer<typeof topSectionPatternSchema>
export type TopSectionBlur = z.infer<typeof topSectionBlurSchema>

// a moreDocs target kind; `course` belongs to the courses module, whose `modules.courses.moreDocs` holds
// its block
export type MoreDocsKind = 'article' | 'course' | 'page'
export type {
	ArticlesOrder,
	ContentWidth,
	DocumentSurfaceKind,
	MoreDocumentsConfig,
} from './document-schemas.ts'
// `off` never hides the excerpt
export type ExcerptHiddenBelow = z.infer<typeof excerptHiddenBelowSchema>
export type ListingConfig = z.infer<typeof listingSchema>

export type FooterRecentWorks = z.infer<typeof footerRecentWorksSchema>
