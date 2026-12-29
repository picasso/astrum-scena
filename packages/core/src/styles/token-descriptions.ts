// what each theme token of `api-snapshot/tokens.json` paints, for the API reference: a key is a token
// name or a prefix ending in `*`, and `pnpm check:api-docs` fails unless every token is covered by
// exactly one key and every key covers a token. Nothing at run time reads this map
export const TOKEN_DESCRIPTIONS: Readonly<Record<string, string>> = {
	'--callout-*':
		'The `:::callout` palette: `--callout-<tone>-fill` and `--callout-<tone>-text` for the `default`, `accent` and `alt` tones, plus `--callout-default-line`, `--callout-default-line-text` (the `line` variant) and `--callout-default-icon` (the icon disc). A fill and its text should keep WCAG contrast.',
	'--cf-*':
		'The contact form states: `--cf-error` and `--cf-error-label` (an invalid field and its label), `--cf-ok` (the success message), `--cf-field-bg` (the field fill) and `--cf-field-ring` (the focus ring). The optional `--cf-button-bg` and `--cf-button-text` color the submit button; without them it takes `--color-alt-fixed` and `--color-paper`. Its focus outline is always `--color-alt-fixed`, which should read on the page.',
	'--color-accent':
		'The main accent: the default image color, accent buttons and, unless `--color-accent-on-surface` is set, the current menu item; it may differ per theme.',
	'--color-accent-fixed':
		'The accent that keeps its color in both themes: over photos, in the viewer and on fixed calls to action.',
	'--color-accent-on-surface':
		'The accent on the header, the footer and the other dark or colored fills: the current menu item, the section icon, the main links and the theme button of the full-screen menu under the pointer or in focus (its language links keep their own color), the focus ring in the footer, the photo link in the viewer, the icon of a card without an image and, with `topSection.accent.section: accent`, the accented end of the heading of a page without a photo; `--color-accent` when the theme leaves it out.',
	'--color-accent-text':
		'The accent as text that must read: the current album in the album list and the accented end of a photo title; the accent where it reads at 4.5:1 on the page, another color that does where it does not.',
	'--color-alt':
		'The alternative accent: the split heading, the loader and the scroll-to-top button.',
	'--color-alt-fixed': 'The alternative accent that keeps its color in both themes.',
	'--color-amber-500': 'Tailwind palette color of the albums badge on `/status/`.',
	'--color-background': 'The page background; the `bg-background` utility is built on it.',
	'--color-blue-400': 'Tailwind palette color of an active document on `/status/`.',
	'--color-blue-500': 'Tailwind palette color of the articles badge on `/status/`.',
	'--color-border': 'The border of an image frame.',
	'--color-card': 'The fill of a collection card.',
	'--color-card-body': 'The underlay of the text on a collection card.',
	'--color-card-border': 'The border of a collection card.',
	'--color-card-divider': 'The divider inside a collection card.',
	'--color-card-placeholder':
		'The fill of a card without an image, under the placeholder icon drawn in `--color-accent-on-surface`, else `--color-accent`; dark enough for that icon to read on it in each theme.',
	'--color-contrast':
		'A neutral that contrasts with the page, white on dark and black on light; the core mixes it with an alpha.',
	'--color-cyan-500': 'Tailwind palette color of the assets badge on `/status/`.',
	'--color-emerald-500':
		'Tailwind palette color of a published document and of the photos badge on `/status/`.',
	'--color-footer-link':
		'A link of the footer menu and of the legal texts in the footer; `--color-link` when the theme leaves it out.',
	'--color-footer-link-hover':
		'The same link under the pointer; `--color-link-hover` when the theme leaves it out.',
	'--color-footer-text': 'The text of the footer.',
	'--color-foreground': 'The body text; the `text-foreground` utility is built on it.',
	'--color-heading': 'The headings of the content.',
	'--color-hero-heading':
		'The heading of a page without a photo, on its band of the darkened `--color-surface`; `--color-heading` when the theme leaves it out.',
	'--color-image-border-alt': 'The alternative image border of a gallery frame.',
	'--color-ink': 'Dark text on light or accent fills.',
	'--color-lime-500': 'Tailwind palette color of the courses badge on `/status/`.',
	'--color-link': 'A link in the text.',
	'--color-link-hover': 'A link in the text under the pointer.',
	'--color-logo': 'The `currentColor` of the brand logo layers that keep `fill="currentColor"`.',
	'--color-menu-button':
		'The lines of the menu button, closed and open; without it they take `--color-on-image` in the dark theme and, in the light one, `--color-logo` closed and `--color-surface` open. It must also read on the gradient of the full-screen menu, from `--color-menu-overlay` to `--color-alt-fixed`, and on the photos of the home page, where the button has no backing.',
	'--color-menu-button-bg':
		'The backing of the closed menu button of an inner page, which stays in place while light and dark bands scroll under it; none when the theme leaves it out. The color must be opaque, or `check contrast` fails. The lines keep 3:1 on it at the 70% opacity the button is drawn at, which `check contrast` measures.',
	'--color-menu-overlay': 'The start of the gradient of the full-screen menu.',
	'--color-menulink':
		'A menu link; the `text-menulink` utility is built on it, so the theme declares it inside `@theme`.',
	'--color-menulink-hover': 'A menu link under the pointer; declared inside `@theme` like it.',
	'--color-on-image':
		'Text and marks over photos and fixed dark or colored overlays; the core mixes alpha variants in place.',
	'--color-orange-500': 'Tailwind palette color of an unverified translation on `/status/`.',
	'--color-overlay': 'The overlay under a card title.',
	'--color-paper':
		'Light fills and text on colored fills: form fields, buttons, the callout icon disc.',
	'--color-red-500': 'Tailwind palette color of an outdated translation on `/status/`.',
	'--color-rose-500': 'Tailwind palette color of the translations badge on `/status/`.',
	'--color-scrim': 'The underlay of the archive course badge and other dark scrims.',
	'--color-shade':
		'Black for shadows, scrims and patterns; the core mixes alpha variants in place.',
	'--color-social': 'The social links.',
	'--color-surface': 'The header and the footer.',
	'--color-surface-fixed': 'The surface color that stays the same in both themes.',
	'--color-tag':
		'The plain tags on the photo page; the faded link color when the theme leaves it out.',
	'--color-violet-500': 'Tailwind palette color of the pages badge on `/status/`.',
	'--color-white': 'Tailwind white: the text of a badge on `/status/`.',
	'--color-zinc-900': 'Tailwind zinc: the dark text of a light badge on `/status/`.',
	'--container-*':
		'The layout widths (`prose`, `medium`, `standard`, `gallery`), generated into `src/generated/layout-tokens.css` from `layout` of `site.yaml` by `astrum-scena layout-tokens`; the theme never declares them.',
	'--content-gap-*':
		'The spacing scale of the content blocks (`none`, `tiny`, `small`, `medium`, `large`), the values of their `gap` attributes and props; one px value each, `0px` included, which the build reads for the `sizes` of a Gallery.',
	'--duration-*':
		'The transition durations: `base` for hovers, `medium` and `long` for the slower reveals.',
	'--ease-cubic': 'The easing of the core transitions.',
	'--ease-out': 'Tailwind `ease-out`, read by a few core transitions.',
	'--font-sans':
		'The text font; Tailwind defines a default. The theme may set it per locale script with `[data-script]`.',
	'--font-weight-*':
		'Tailwind font weights `normal`, `medium`, `semibold` (links with the slide-in border) and `bold` (the hero heading).',
	'--gallery-row-height':
		'The target row height of a justified gallery, recomputed from the real width; 220px when unset.',
	'--leading-hero': 'The line height of the hero heading.',
	'--note-*':
		'The `:::note` palette: `--note-<tone>-fill` and `--note-<tone>-border` for the `outdated`, `info` and `alert` tones.',
	'--radius': 'The corner radius of the menu controls; 3–4px when unset.',
	'--radius-card': 'The corner radius of a collection card.',
	'--shadow-card': 'The shadow of a collection card.',
	'--shadow-card-hover': 'The shadow of a collection card under the pointer.',
	'--text-base': 'Tailwind base font size of the text.',
	'--text-base--line-height': 'Tailwind line height of the base font size.',
	'--text-h*': 'The font sizes of the content headings `h1` to `h4`.',
	'--tracking-hero': 'The letter spacing of the hero heading.',
}
