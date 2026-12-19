# Demo site

A synthetic site that consumes the core exactly as a real site does: one integration call in
`astro.config.mjs` and one line in `src/content.config.ts`, with `astro`, `react`, `react-dom` and
`@astrojs/react` declared here.

It holds only the site files the core reads: `site.yaml` (with its `seo` and `images` sections, and
only the site's own data, every behaviour left to the core's defaults) and `site.lock.yaml`, the
effective config resolved from it, the taxonomy and image sets
in `src/content/config/`, the generated image files, the theme, the Astrum Scena mark in
`src/assets/brand/`, the header logo override in `src/overrides/logo.astro` (the mark of the
watermark with the name drawn as curves) and a copy of the Ubuntu font in `public/fonts` (Ubuntu Font Licence,
`public/fonts/ubuntu/UFL.txt`). The core's unit tests run against this site.

The site has two locales, `en` (the reference) and `ru`, and every text exists in both. The
synthetic documents are the privacy policy (`src/content/pages/privacy.*.mdx`, with the
`<PrivacyController />` component), the `blocks` page that shows every content block, five articles
in `src/content/articles/`, the courses of the courses module, which `modules.courses` of `site.yaml`
enables, in `src/content/courses/` (an open, an archived and a draft one) and the rights text in
`src/content/legal/`. The site dictionaries in `src/i18n/` override a few core texts.

## Edge cases

The demo is where a change of the core is seen first, so its content covers the cases a real site
meets rather than one tidy example of each:

- album titles from one word to a long one and descriptions from none to ten lines, which exercise
  the mosaic beside the description (full size, narrowed text, no mosaic);
- articles with and without a cover and an excerpt, a very long title, and Gallery and Wrap Around
  blocks in every layout, column count, `outside`, frame, gap and caption variant; `moreDocs` of the
  articles is set in `site.yaml`, switched off in one article and hand-picked (a page and a course)
  in another;
- accent markers `|` in album, article and course titles and in dictionary titles (`courses.title`,
  `nav.contacts`), which show only in hero headings;
- banners on the portfolio, articles, contacts and courses indexes, a contacts image and a course
  cover;
- tags of three kinds (including `season` and `subject`) and three dimensions, `events` with an
  icon, `projects` without one and `moments`, each with its colour `--color-dimension-<id>` in
  `src/theme/theme.css`, while `--color-tag` colours the plain tags; three photos have no tags at
  all.

## Config

The build reads `site.lock.yaml`, not `site.yaml`. After editing `site.yaml`, or when the core's
defaults change, regenerate the lock and commit both files:

```sh
pnpm config:resolve
```

The demo's package scripts only alias the core's `astrum-scena` bin, as a thin site's do:
`config:resolve` runs `astrum-scena config resolve`, `check:site` runs every gate of the site files
and `check:<gate>` one of them; the repository root has the same scripts, which call these. The lock
is never edited by hand; `pnpm check:config-lock` (part of `pnpm check`) fails when it differs from
a fresh resolve.

`page-budget.yaml` holds the CSS and JS weight of six typical pages of the demo, which
`astrum-scena dist check` compares in CI with the packed build (`pnpm demo:packed`) and with the
build of the `gates` job of `site.yml`, which runs `astro build` from the site root rather than from
its parent and so may name chunks, and weigh pages, a few bytes apart; the default 2% tolerance
absorbs that. The packed demo installs without a lockfile, so its dependencies, and the bytes of its
pages, may differ from the workspace build's, and each number is the larger of the two.
After a change of the core that should change the weights, measure both builds with
`astrum-scena dist budget` (the workspace one in `demo/dist` after `pnpm build`, the packed one with
`--dist` in the directory of `pnpm demo:packed --out <dir>`) and write each number as the larger.
`lighthouse.yaml` holds the pages and thresholds of the `lighthouse` jobs the demo runs through
`site.yml`.

## Photos

Thirty-two generated photos in `src/content/photos/` fill six albums in `src/content/albums/`: one
per grid layout of the core, a black-and-white album and `panoramas`, which reuses the 3:1 frames of
the others, so one photo shows in several albums. They are landscape, portrait, square, panorama and
wide frames, in colour and in black and white. The places, their GPS zones (`place-gps-bounds.yaml`), the
tags and the image sets they use are in `src/content/config/`, and `src/content/featured/home.yaml`
puts four wide slides on the home page.

The pictures are generated images released under CC0 1.0, not photographs: their masters, prompts
and format matrix are in [`masters/`](masters/README.md). `scripts/lib/demo-images.ts` crops each
master as `masters/masters.yaml` says and the core's derivative engine cuts it into the core's
default AVIF and WebP ladder; a rung wider than the master is cut from one Lanczos enlargement of it,
made in memory. The watermark of the `images` section of `site.yaml` marks the files above
`watermark.aboveWidth`, and no file carries rights metadata. The derivatives live in `public/media/`
and the site serves them itself (the default `publicPath`, `/media`), so the build needs no image
host. After a change to the masters, the photo set or the `images` section, regenerate from the
repository root:

```sh
pnpm demo:images
```

It rewrites `public/media/`, `src/generated/images-release.json` and
`src/generated/images-public.json`; none of them is edited by hand. A rerun on the same machine
changes nothing, while another platform or `sharp` version may encode different bytes, so the gates
never regenerate: `pnpm check:image-files` (part of `pnpm check`) only compares the files with the
release, by size and sha256.

## Builds

In the workspace the demo links the core package (`workspace:*`, its built `dist`; `pnpm build` builds
both). CI builds it the way a site gets it, from the `pnpm pack` tarball installed outside the
workspace: `pnpm demo:packed`, which also checks the album and photo pages of both locales, their
`<picture>` sources, the image files and the home slider, and builds the demo twice more without the
courses module: with its content left in place, which must fail naming it, and without it, which
must have no course page and no course URL in its sitemap.
