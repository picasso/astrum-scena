# Customization

A site changes the core only through its public API, on five levels. Each level is tried before the
next one: what the config can say needs no theme, and what the theme can say needs no component.

1. [Config](#1-config-siteyaml): `site.yaml`.
2. [Theme](#2-theme-tokens-fonts-logo-and-watermark): tokens, fonts, logo and watermark.
3. [Content, dictionaries and legal texts](#3-content-dictionaries-and-legal-texts).
4. [Replacement points](#4-replacement-points): named visual parts a site draws itself.
5. [The site's own pages and features](#5-the-sites-own-pages-and-features).

A site imports the core only through the entry points of its `package.json` `exports`
([reference](reference/exports.md)); anything under `src/` or `dist/` is internal and changes in any
release, and the core's ESLint preset reports such an import ([imports](tooling.md#imports-and-the-eslint-preset)).

## 1. Config: `site.yaml`

`site.yaml` requires only the site's own data: `schemaVersion`, `origin`, `identity`, `content`,
`privacy.controller`, `menu.items`, `social`, `seo.description`, `images.rights` and
`images.watermark`. Every other field has a default in the core, so a site writes only where it
differs, and the effective config is the defaults with those overrides merged in. Every field, its
type, default and values are in the [`site.yaml` reference](reference/site-yaml.md).

- a section or object left out takes its defaults, and one written in part keeps the defaults of the
  keys it leaves out (`viewer: { counter: on }` changes only the counter);
- a written scalar or array replaces the default whole, so
  [`images.privacy.deniedFields`](reference/site-yaml.md#images-privacy-deniedfields) repeats every
  tag it keeps;
- a [`moreDocs.<kind>`](reference/site-yaml.md#moredocs) block is written whole, since its fields
  constrain each other: a written block gets no defaults;
- [`images.publicPath`](reference/site-yaml.md#images-publicpath) defaults to `/media` unless
  `images.publicOrigin` is set;
- [`images.rights.source`](reference/site-yaml.md#images-rights-source) and
  [`images.rights.webStatement`](reference/site-yaml.md#images-rights-webstatement), which the image
  pipeline embeds in the XMP of every derivative, are derived from `origin`: `source` is its host and
  `webStatement` the URL of the `/rights/` page on it, so the domain is written once. A written value
  overrides the derivation: a site that moves to another domain may keep the old values in the XMP
  instead of re-encoding its derivatives, since a changed value changes `configDigest`; the old URL
  must then keep serving the rights page or redirect to it;
- [`content.catalog`](reference/site-yaml.md#content-catalog) describes each locale: its font
  `script` (`latin` or `cyrillic`, the scripts the core has fonts for), `ogLocale`, the Intl tag
  `intl` of its dates and `charWidthPx`, the mean glyph width that sizes the album header. The core
  has entries for `en` and `ru`, which a site overrides field by field
  (`catalog: { en: { ogLocale: en_GB } }`); a locale of `content.locales` (two or three lowercase
  letters) without an entry fails with its path, and a new code needs every field. The lock holds
  the entries of the site's locales and of `en`, the language of `/status/`. The core ships UI texts
  and language names for `en` and `ru` only;
- [`content.taxonomy`](reference/site-yaml.md#content-taxonomy) declares the enumerations of the
  photo taxonomy ([taxonomy](content.md#taxonomy)).

A default left in place is checked by the same cross-field rules as a written value, so changing one
side of a coupled pair means writing the other too: `surfaces.articlesIndex: { kind: grid }` keeps the
default `ratio: original` and fails, and `footer.recentWorks: { count: 1 }` keeps `favorites: 2`.

A key the schema does not know fails at any depth with its path (`site.yaml: theme.defualt:
unrecognized key`) instead of falling back to a default, and a file that writes every field stays
valid. The defaults are part of the public API: the snapshot of the `site.yaml` schema records them.

### The lock

The core does not merge `site.yaml` with its defaults while it builds.
[`astrum-scena config resolve`](reference/cli.md#config-resolve) writes the effective config into
`site.lock.yaml` next to it, and the site commits both, so a new default of the core reaches the
site as a diff of its lock, never silently.

- The lock holds its own `schemaVersion: 1`, the version of each content collection under
  `collections` and the effective config under `site`, every branch written out with its keys in
  schema order ([reference](reference/site-files.md#sitelockyaml)). A rerun on the same `site.yaml`
  and core is byte-identical. Resolve keeps the collection versions the lock already has and writes
  the core's current one only for a collection it lacks; an upgrade step of `UPGRADING.md` raises a
  version.
- The build, `astro dev`, the commands and the gates read only the lock, through one loader, and do
  not compare it with `site.yaml`: after editing `site.yaml`, run `astrum-scena config resolve`.
  The lock is strict and gets no defaults: a missing lock
  (`site.lock.yaml: missing; run astrum-scena config resolve`), a missing branch
  (`site.lock.yaml: site.viewer.counter: missing`), an unknown key and a collection version the
  core does not read each fail.
- [`astrum-scena check config-lock`](reference/cli.md#check-config-lock), part of
  `astrum-scena check`, fails when the lock differs byte for byte from a fresh resolve
  (`site.lock.yaml is stale; run astrum-scena config resolve`), which catches a forgotten resolve
  and a hand edit alike. A `site.yaml` that fails resolve leaves the lock as it was.

### Addresses

By default every address starts with its locale, and the albums are under `portfolio`:
`/en/portfolio/<album>/<photo>/`, `/en/articles/<slug>/`, `/en/contacts/`. The section
[`addresses`](reference/site-yaml.md#addresses) changes both:

```yaml
# site.yaml
addresses:
    localePrefix: false
    albumsSegment: albums
menu:
    items:
        - segment: albums
          label: { en: Albums }
```

- `localePrefix: false` drops the locale: `/` is the home page, and the rest is `/articles/<slug>/`,
  `/<page>/`, `/contacts/`. It needs a single locale in `content.locales`. The build then writes no rule
  for `/` into `_redirects` and fails on one of the site, since `/` is a page.
- `albumsSegment` names the section of the albums and photos: `/albums/<album>/<photo>/`. It may not be
  a segment of the core (`articles`, `contacts`), of an enabled module, or a name the core keeps at the
  root (`404`, `rights`, `status`, `api`, `cdn-cgi`, the first segment of `images.publicPath`). The
  default name becomes free for a page.

**Choose both before the launch.** The core writes no redirects from the old addresses, so a change
afterwards breaks every link and search result, and a second language needs `localePrefix: true`
back, which moves every page.

A menu item names the segment itself (`segment: albums`); a leftover `portfolio` fails the build with
the list of known segments. The heading and the browser title of the section are a text, not an
address: the key `nav.portfolio` of `src/i18n/<locale>.yaml`. Templates such as
`/{lang}/contacts/` in `site.yaml` work with the locale and without it. `/rights/`, `/status/`,
`/404.html` and `/api/contact` never change.

**Sections to come.** `dist check` fails on a link to a page the build lacks. While a section is still
planned and the texts already link to it, name it:

```yaml
# site.yaml
addresses:
    planned: ['/{lang}/tours/']
```

A link to that address or to a page under it then passes, in every locale. Once the build has the
address, `dist check` fails until it is taken off the list, and it warns about a listed address no page
links to. A link to a page that will never come is corrected in the text instead.

Without the locale the pages share the root with the site's other files, so a page may not take as its
slug a name from the list above, a directory of the site's `public/`, or the code of the locale; the
build names the page and the owner of the address. The routes of `page-budget.yaml` and
`lighthouse.yaml` are addresses too and follow both settings.

## 2. Theme: tokens, fonts, logo and watermark

The theme `src/theme/theme.css` declares the CSS custom properties the core reads but does not
define, and only those: the [token reference](reference/tokens.md) lists them with their kind. The
theme defines every `required` and `theme` one, and may override an `optional` one, which the core
reads with a fallback or Tailwind defines (`--font-sans`, `--font-weight-*`, `--ease-out`,
`--text-base`…). The layout tokens (`--container-prose` and the other widths) come from the
generated `src/generated/layout-tokens.css`, which
[`astrum-scena layout-tokens`](reference/cli.md#layout-tokens) writes from
[`layout`](reference/site-yaml.md#layout), never from the theme, and the core's own primitives
(`--container-max`) are not listed.

The integration checks the theme whenever the site builds or runs `astro dev`: an unknown token, a
layout token and a missing required one each fail with the file and the names
(`src/theme/theme.css: unknown tokens: --color-acent`); only names are checked, never values, except
the spacing scale `--content-gap-*`: a Gallery's `sizes` counts its columns from the gap between
cells as the grid does, so each of the five takes one value in px (`0px` for `none`), and any other
fails the build with the file and the token
(`src/theme/theme.css: --content-gap-small needs one value in px, …`). A
`theme` token is required and is one a utility class of the core is built on (`text-menulink` reads
`--color-menulink`); Tailwind generates such a utility only from a token declared in `@theme`, so the
theme declares it at least once inside `@theme { … }` (an override in `[data-theme='light']` or
`:root` may follow, beside a plain `@theme`, not `@theme inline`), and a theme that declares it only
elsewhere fails with
`src/theme/theme.css: tokens a core utility is built on must be declared inside @theme { … }, not only in :root or another rule: --color-menulink`.

Beside the list, each dimension of `content.taxonomy.dimensions` requires the token
`--color-dimension-<id>`, the color of its chips, with no fallback to the tags' color; a
`--color-dimension-*` token of a dimension the site does not declare is unknown. The plain tags take
the optional `--color-tag`, else the faded link color.

**Bands of another color.** The header, the footer and the heading of a page without a photo lie on
`--color-surface`. When it is far from `--color-background`, such as a dark band on a light page, one
color cannot read on both, so the elements of the bands take optional tokens of their own:

| Token                                              | Without it                           | What it colors                        |
| -------------------------------------------------- | ------------------------------------ | ------------------------------------- |
| `--color-footer-link`, `--color-footer-link-hover` | `--color-link`, `--color-link-hover` | the footer menu and the legal links   |
| `--color-hero-heading`                             | `--color-heading`                    | the heading of a page without a photo |
| `--color-accent-on-surface`                        | `--color-accent`                     | the places listed below               |
| `--cf-button-bg`, `--cf-button-text`               | `--color-alt-fixed`, `--color-paper` | the submit button of the contact form |

`--color-accent-on-surface` colors the current menu item, the section icon, the focus ring in the
footer, the photo link in the viewer, the icon of a card without an image, and in the full-screen menu
the main links and the theme button under the pointer or in focus; the language links there keep a
color of their own. It also colors the accented end of a heading without a photo, but only with
`topSection.accent.section: accent`. The focus outline of the submit button stays `--color-alt-fixed`,
since it lies on the page.

[`check contrast`](reference/cli.md#check-contrast) measures what the theme sets:

- the footer links in both states once either token is set, the other state with the color it falls
  back to;
- the hero heading on its band, `--color-surface` with 30% `--color-shade`;
- the submit button at rest and under the pointer, where its fill takes 10% `--color-shade`, once
  either of its tokens is set;
- `--color-accent-on-surface` on `--color-surface` only;
- the lines of the menu button on their backing once `--color-menu-button-bg` is set, at 3:1: the
  button is no text.

So check by eye that the accent also reads on `--color-surface-fixed` (the viewer, where the link is
drawn at 70% opacity), on `--color-card-placeholder`, on the gradient of the full-screen menu from
`--color-menu-overlay` to `--color-alt-fixed` and, when it colors the end of a heading, on the hero
band, `--color-surface` with 30% `--color-shade`.

**The menu button on a phone.** Below 1024 px the menu button of an inner page stays in place while the
page scrolls, so it passes over the header, the page and the footer. By default its lines take
`--color-on-image` in the dark theme and, in the light one, `--color-logo` while the menu is closed and
`--color-surface` while it is open. On a light page with dark bands no one color reads on both, so two
optional tokens go together:

- `--color-menu-button` colors the lines, closed and open, on the home page too;
- `--color-menu-button-bg` lays a backing under the closed button of an inner page. It is a little
  larger than the button, takes no clicks and moves nothing; the open menu and the home page have none.

The closed button is drawn at 70% opacity, so the page shows through both colors. `check contrast`
counts that in and measures the lines on the backing over `--color-background` and over
`--color-surface`, at 3:1. Without a backing it measures nothing. Check by eye that the lines also read
in the open menu, on the gradient from `--color-menu-overlay` to `--color-alt-fixed`, and on the photos
of the home page.

**The core theme unchanged.** A site with no values of its own in the theme sets
[`theme.matchCore`](reference/site-yaml.md#theme-matchcore) to `true` in `site.yaml` and runs
`astrum-scena config resolve`. [`check theme`](reference/cli.md#check-theme), part of
`astrum-scena check`, then fails when `src/theme/theme.css` differs from the theme of the installed
core and names each differing token, and [`theme sync`](reference/cli.md#theme-sync) overwrites the
file with it: run it after an upgrade of the core. The core theme declares no
`--color-dimension-*` token, so a site with taxonomy dimensions keeps a theme of its own. Without the
key the theme is not compared.

The gate [`check color-literals`](reference/cli.md#check-color-literals) keeps every color literal of
the site in its theme file.

**Accent.** The site's brand color is the accent. The skeleton's theme, whose defaults are the dark
theme, gives it in `--color-accent-fixed`, the accent of the places that keep their color in both
themes, and points the dark `--color-accent` at it (`var(--color-accent-fixed)`); the light theme
overrides `--color-accent` in `[data-theme='light']` with a paler shade. So a new accent goes into
`--color-accent-fixed` and the light `--color-accent`, and also into the tokens the skeleton draws
in the same color with literals of their own: the `accent` tone of `:::callout`
(`--callout-accent-fill`, with a `--callout-accent-text` that keeps its contrast), the `outdated`
tone of `:::note` (`--note-outdated-fill`, `--note-outdated-border`) and, in the light theme,
`--color-link` and the form's focus ring `--cf-field-ring`, both of them derived from the light
accent. The favicon is not drawn from the theme: without a file of its own
([`theme.favicon.file`](reference/site-yaml.md#theme-favicon-file)) the core draws a disc in
[`theme.favicon.foreground`](reference/site-yaml.md#theme-favicon-foreground) on
[`theme.favicon.background`](reference/site-yaml.md#theme-favicon-background), set in `site.yaml`.

**Fonts.** The theme declares the font faces and `--font-sans`. The skeleton carries five faces of each Ubuntu
family (regular, italic, 500, 500 italic and 700), the ones the core's CSS draws, and the browser
loads italic and 500 on demand. The core preloads only the regular and 700 faces of `/fonts/ubuntu/`
for the script of each locale
([`content.catalog.*.script`](reference/site-yaml.md#content-catalog-script)), so a site serves those
files from `public/fonts/`, as the demo does.

**Widths.** `layout` of `site.yaml` holds four widths, `prose` (680), `medium` (960), `standard`
(1200) and `gallery` (1440), and each `surfaces.*.width` names one of them. Running text stays in
`prose`: at the 18 px of the skeleton's theme 680 px hold about 68 characters a line, while 1200 px
hold about 130. WCAG 1.4.8, a criterion of level AAA, asks that a reader have a way to get lines of at
most 80 characters; at 680 px every reader has them from the start. `standard` is for an index of cards, which
has no lines to read across, never for an article or a page of text; a theme that changes
`--text-base` moves the number, not the rule
([why](https://github.com/picasso/astrum-scena/blob/main/docs/adr/0008-layout-container-widths.md)).

**Logo.** Without a `logo` [replacement](#4-replacement-points) the core draws the site's brand
files: `src/assets/brand/menu-logo.svg` in the header (or `brand-logo.svg` when it is missing) and
`brand-logo.svg` in the banner. The file must be one root `<svg>` with a `viewBox`, and every element
right under the root that has an `id` is a layer: the core draws it with
`<use href="<file>#<id>">` in document order, so a layer keeps `fill="currentColor"` to follow the
theme or a fill of its own. A file without a `viewBox` or without any top-level `id` fails the build
with its path. [`menu.logoSize`](reference/site-yaml.md#menu-logosize) and
[`menu.topLogoSize`](reference/site-yaml.md#menu-toplogosize) size it. The header logo fades as the page
scrolls; [`menu.logoFade: off`](reference/site-yaml.md#menu-logofade) keeps it as it is.

**Watermark.** The image pipeline stamps the derivatives with
[`images.watermark`](reference/site-yaml.md#images-watermark); a change of it changes
`configDigest`, so the derivatives are cut again ([versions](versions.md#byte-stable-values)).

## 3. Content, dictionaries and legal texts

The content is the site's: its collections, taxonomy, featured slides and MDX blocks are described
in [content](content.md), and the legal texts `src/content/legal/<key>.<locale>.md`
([reference](reference/site-files.md#srccontentlegalmdmdx-frontmatter)) render on routes of their
own, such as `/rights/`.

**The privacy page.** The contact form and the footer link to `/{locale}/privacy/`, or `/privacy/`
[without the locale prefix](#addresses), an ordinary page of the site,
`src/content/pages/privacy.<locale>.mdx`, which every locale needs. With no published privacy page at
all `astro build` passes, and [`dist check`](reference/cli.md#dist-check) fails on the links; a page
published in only some of the locales fails the build itself. `astrum-scena init` writes a
starting text in `en` that says only what the core itself does: what the form asks for, the Turnstile
check, the delivery to Telegram and the stored choice of the theme. **Replace it before the launch**
with the site's own policy: how long messages are kept, the rights of a visitor and how to use them,
web analytics and any other service of the site. A site that changes its locale renames the file and
its `locale`. [`<PrivacyController />`](reference/mdx-components.md) in it prints
[`privacy.controller`](reference/site-yaml.md#privacy-controller).

### The footer badge and the versions

Two marks of the footer are off by default; `{}` turns one on with its defaults:

```yaml
# site.yaml
footer:
    badge: { variant: card }
    version: {}
```

[`footer.badge`](reference/site-yaml.md#footer-badge) is a link "Made with Astrum Scena" to the npm page
of the core:

- `variant`: `line` is the star with one line of text, `logo` (default) the mark with the name alone,
  `plate` a two-part plate, `card` a card with the star, the text and the mountains;
- `color`: `theme` (default) follows the theme of the site in both its modes, `mono` takes the footer
  text color, `brand` the colors of Astrum Scena;
- `background: on` adds a backing with a border. `card` always has one, so the two together fail;
- `place`: the element it stands under, one of `copyright`, `quote`, `social`, `menu`, `privacy`
  (default), `recentWorks`, or `columns` for a row under the columns.

[`footer.version`](reference/site-yaml.md#footer-version) is a chip with two versions, the site on the
left and the core on the right, each with a tooltip that names it. The first is the `version` of the
site's `package.json`, and a site without one fails the build. Its `place` is `copyrightInline`
(default), right of the copyright line, or `copyright`, `privacy`, `recentWorks` or `columns`; `color`
is `muted` (default), translucent until the pointer is over it, or `accent`; `size` is `small` or
`medium`; `radius` is `4`, `8` or `full`. `muted` is below the 4.5:1 of the contrast rules on purpose;
`accent` is the choice for a site that wants the versions readable by everyone.

No other setting hides a mark. When a page lacks the element of its `place` (the quote is off, a page has
no privacy link), the mark stands at the end of that column, and without the column under all of them.
With both in one place the badge comes first. The marks add no script, and their CSS reaches only a site
that turns one on. The texts are the [UI texts](#ui-texts) `footer.madeWith`, `footer.siteVersion` and
`footer.coreVersion`.

Whatever these settings are, every page names the commit it was built from in
`<meta name="astrum-scena-build">`; the CI workflow
[checks a preview](infrastructure.md#the-hosting-project) by it.

### The not-found page

The core builds a not-found page for each locale, `/{locale}/404.html`, and one at the root,
`/404.html`, on the default locale (the first of `content.locales`). Cloudflare Pages answers an
unknown path with the nearest `404.html` up the tree and status 404, under the same `_headers` rule
as any page, so `/ru/no-such-page` gets the Russian page and a path outside every locale the root
one. A site without the locale in its [addresses](#addresses) has `/404.html` alone. The page is the site's shell, header, menu and footer, with a heading, one sentence and a link
to the home page of its locale; it has no language switcher, since the same path in another locale is
just as missing, no canonical URL or language alternates, `noindex,follow`, and no sitemap entry.
Its texts are the keys `notFound.title` (the browser tab), `notFound.heading`, `notFound.text` and
`notFound.home` (the link), which a site overrides in `src/i18n/<locale>.yaml` like any other
[UI text](#ui-texts). `404` is a route segment of the core, so no page, module or draft may take it.

### UI texts

The core ships a full dictionary of UI texts for every locale it supports. A site overrides any of
them in `src/i18n/<locale>.yaml`, one file per locale of `content.locales`, with a required
`schemaVersion: 1` and the keys it changes ([every key with its English text](reference/i18n.md)):

```yaml
# src/i18n/en.yaml
schemaVersion: 1
footer.quote: Notice where the light falls.
```

For each locale of `content.locales` the build lays the site's file over the core's dictionary and
those of the enabled modules; a locale without a file keeps the core's texts. A module's keys sit in
its namespace (`courses.title`), and a site may override them only while the module is enabled. The
site's own copy, such as `footer.quote` and `contacts.intro`, has a neutral default in the core for a
site to replace. A key the core does not know (`src/i18n/en.yaml: nav.hom: unrecognized key`), a
blank text, a missing or unsupported `schemaVersion` and any entry of `src/i18n/` other than
`<locale>.yaml` for a locale of `content.locales` (a file for another locale, `en.yml`) each fail the
build with the file. A key that neither the core nor the site gives a locale fails the build too
(`i18n (ru): missing keys: footer.quote`): a text never falls back to another locale.

The language switcher, the fullscreen viewer and the rights page name each locale with the key
`language.<code>`. The core has the names of the locales it ships dictionaries for (`language.en`,
`language.ru`), which a site may override like any key. For any other locale of `content.locales` the
site writes its name in the dictionary of every one of its locales, each in the language of that
file; a dictionary without it fails the build (`i18n (de): missing keys: language.de`), and a
`language.<code>` for a code the core has no name for and `content.locales` does not list is an
unrecognized key:

```yaml
# src/i18n/de.yaml
schemaVersion: 1
language.de: Deutsch
```

A changed `note.title` or `links.title` reaches a `.md` document in `astro dev` only after a reset
of the content cache ([troubleshooting](troubleshooting.md#a-dictionary-edit-leaves-old-note-and-links-headings-in-md)).

## 4. Replacement points

A site changes a visual part of the core by putting a component for a named replacement point in
`src/overrides/<point>.astro`; `astro.config` stays one `astrumScena()` call. The core renders that
component in place of its own part, while the element around it, its links, labels, classes and
scripts stay the core's, so the behaviour keeps working through core updates. The points and their
props are in the [replacement point reference](reference/replacement-points.md):

| Point              | Where                                                                                                                                                                          | Props                             | The core keeps                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `logo`             | the header's logo slot, where a section icon replaces it or swaps with it once the bar is pinned, and the banner logo on a phone on pages with a heading; not on the home page | `LogoReplacementProps`            | the home link and its label, pinning, the swap with the section icon; `menu.logoSize` scales only an `<svg>` inside it |
| `footer-copyright` | the copyright line of the footer; not on the home page, which has no footer                                                                                                    | `FooterCopyrightReplacementProps` | the `.site-footer__copyright` element                                                                                  |

The props types come from the package root:

```astro
---
// src/overrides/logo.astro
import type { LogoReplacementProps } from '@picasso-ai/astrum-scena'

type Props = LogoReplacementProps
const { placement, title } = Astro.props // placement: 'header' | 'banner'
---

<span class="flex items-center gap-3">…</span>
```

[`LogoReplacementProps`](reference/exports.md#LogoReplacementProps) gives `placement`, `lang` and the
localized `identity.title`;
[`FooterCopyrightReplacementProps`](reference/exports.md#FooterCopyrightReplacementProps) gives
`lang`, `since` (`identity.copyright.since`), `year` (the build year), the localized `holder` and the
`rights` text of the locale. An `<svg>` inside the logo takes the height of the logo slot
(`menu.logoSize`, `menu.topLogoSize`); text and other content keep their own size. A block-level root
keeps the header from growing by a line's descender. The `logo` replacement renders inside the
core's home link, so it must contain no interactive elements (links, buttons, form controls); the
`footer-copyright` replacement renders inside the core's `<p>`, so it must be phrasing content
(`<span>`, `<em>`, text), never a `<div>` or `<p>`. With a `logo` replacement the slot shows even
without a brand SVG. A file for a point the core does not know
(`src/overrides/footer.astro: unknown replacement point "footer"; known: footer-copyright, logo`) and
anything but an `.astro` component in `src/overrides/` fail the build and `astro dev`. The
integration reads `src/overrides/` when it starts, so a file added or removed while `astro dev` runs
takes effect after a restart; an edit of an existing replacement reloads as usual.

## 5. The site's own pages and features

What none of the levels above can say is a [draft](drafts.md) of the site: its own pages and
features, written in the site on the public API alone, under names of its own (`site-*` for its
collections, route segments, menu segments and dictionary keys), so that they never collide with a
name the core takes later. A draft is a directory `src/drafts/<id>/` whose `draft.ts` declares it
with `defineDraft`; the core finds it, wires its collections, routes, menu segments and dictionaries
like a module's, takes its settings from `drafts.<id>` of `site.yaml` and fails the build on a name
outside `site-*` or one the core, a module or another draft owns. Its pages render in the site's shell
through [`@picasso-ai/astrum-scena/draft`](drafts.md#its-pages), which types the draft's texts,
settings and entries from its manifest. A need for an internal of the core
is a request to extend the API, not a deep import. When a draft is needed by a second site it may
move into the core as a [module](modules.md); the release that moves it describes in `UPGRADING.md`
how the draft's data moves, and the site then deletes its draft.

### Interaction and animation

The core carries no jQuery, and a site adds none, in a draft or in a replacement. Take the first of
these that does the job ([why](https://github.com/picasso/astrum-scena/blob/main/docs/adr/0006-replace-jquery.md)):

1. CSS: hover, transitions, `@keyframes`, `scroll-behavior`. It sends no JavaScript to the browser.
2. A native API in a small script of the component: `IntersectionObserver` for what appears on
   scroll, `scrollIntoView`, the Web Animations API.
3. A small module of plain TypeScript that the script imports, for state that the first two cannot
   hold. The core brings no UI framework, and its own slider and contact form are written this way.

The slider of the home page (Swiper) and the fullscreen viewer (PhotoSwipe) are the core's own; a site
sets them in `site.yaml` instead of adding a second library.
