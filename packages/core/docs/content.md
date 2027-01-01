# Content

The content of a site lives in `src/content/` and is checked against the core's schemas whenever the
site builds, runs `astro dev` or runs [`astrum-scena check content`](reference/cli.md#check-content).
Every file, field, type and default is in the [site file reference](reference/site-files.md); the
demo's `src/content/` has an example of each.

## Collections

`src/content.config.ts` declares them with one call, `defineCoreCollections()`
([reference](reference/exports.md#collections-defineCoreCollections)); the collections of an enabled
[module](modules.md) join without an edit of the file.

- **Photos**, `src/content/photos/<id>.yaml`
  ([fields](reference/site-files.md#srccontentphotosyamlyml)): the texts of a photo per locale, its
  place, tags and dimensions, and the identity of its master.
- **Albums**, `src/content/albums/<id>.yaml`
  ([fields](reference/site-files.md#srccontentalbumsyamlyml)): an ordered list of photos with a
  cover, a category and texts per locale. A photo is one record however many albums list it: its
  texts and place are written once, and each album gives it a page of its own,
  `/{locale}/portfolio/<album>/<photo>/` unless the site sets
  [other addresses](customization.md#addresses). An album may not take the id `recent-works` or
  `favorites`: the recent and the favorite photos are derived from `publishedAt` and `favorite` for the
  grid of [`footer.recentWorks`](reference/site-yaml.md#footer-recentworks), never kept as a list
  ([why](https://github.com/picasso/astrum-scena/blob/main/docs/adr/0007-photo-taxonomy.md)).
- **Articles** and **pages**, `src/content/{articles,pages}/<translation-key>.<locale>.md` or `.mdx`
  ([article fields](reference/site-files.md#srccontentarticlesmdmdx-frontmatter),
  [page fields](reference/site-files.md#srccontentpagesmdmdx-frontmatter)): one file per locale. The
  fields shared by every translation (`coverId`, `publishedAt`, `legacyId`, `unlisted` and the
  `courseStatus` of a course) sit on the reference locale (`content.referenceLocale`) only and fail
  `astrum-scena check content` on any other, so each has one place to edit
  ([why](https://github.com/picasso/astrum-scena/blob/main/docs/adr/0013-reference-locale-single-source.md)). `slug` and `status` are the
  exception: every file carries both, with the same values in every locale. A page is served at
  `/{locale}/<slug>/`, and its slug may not take a route segment of the core or of an enabled
  module; `404` is one, the core's [not-found page](customization.md#the-not-found-page). A site
  without the locale in its [addresses](customization.md#addresses) serves the page at `/<slug>/`, where
  more names are taken.
- **Legal texts**, `src/content/legal/<key>.<locale>.md`
  ([fields](reference/site-files.md#srccontentlegalmdmdx-frontmatter)), such as the `/rights/` page.
- **Featured slides**, `src/content/featured/home.yaml`
  ([fields](reference/site-files.md#srccontentfeaturedhomeyaml)): the slider of the home page.

## Publishing

`status: published` puts an entry into the build and `draft` keeps it out. What else a published
entry needs is checked by its schema, by `astrum-scena check content` or by the build:

- a **photo** needs `publishedAt` and a title in every locale, and its derivatives in the active
  release (`src/generated/images-release.json`), without which the page that shows it fails to build.
  Its description, caption, alt and `colorMode` are optional and can come any time later;
- an **album** needs a title and a description in every locale (the description may be empty) and a
  published cover among its `photoIds`. Its other photos may be drafts ([below](#draft-photos-on-a-published-site));
- a **document** needs a file with `status: published` for every locale of `content.locales`; an
  article also needs `publishedAt` and a course `courseStatus`, each on the reference locale.

So the act that lets a batch of photos out is the activation of its images, not the writing of its
texts ([why](https://github.com/picasso/astrum-scena/blob/main/docs/adr/0010-auto-publish-then-enhance.md));
the order of the steps is in [deploying an album](infrastructure.md#deploying-an-album).

### Draft photos on a published site

One unfinished photo does not hold up the rest. Where a page can do without it, the site is built without
it and the photo is named; where the photo was chosen for its place, a draft is an error:

| Where the draft stands                                                                                                                             | What happens                                                                                                               |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| among the photos of a published album                                                                                                              | the album is built without it and it gets no page; `astrum-scena check content` and the build name the album and the photo |
| in the image set or the album of a `<Gallery>`, or in its `images` with `randomCount`                                                              | the gallery draws from the others, and the build names the page, the source and the photo                                  |
| the same gallery when only drafts are left, or fewer published photos than `randomCount` (with `layout="rect"` only those at least 4:3 wide count) | an error that names the drafts                                                                                             |
| the cover of a published album                                                                                                                     | an error that names the album, the photo and its file                                                                      |
| the cover or banner of a document, a slide of the home page, or a photo a text names, `images` without `randomCount` included                      | an error                                                                                                                   |

Publishing the photo later adds it to the album and the galleries with no other edit. A photo whose master
is not found yet need not stay a draft: with a fallback copy it can be published as a
[temporary photo](photo-identify.md#temporary-photos).

### `unlisted`

`unlisted: true` on a published photo, album or document keeps its page and takes it out of what
helps a visitor or a search engine find it. It is independent of `status`: an unlisted draft is still
a draft.

- The page is built at its usual URL, carries `noindex,follow` and is absent from the sitemap.
- An unlisted **album** is left out of the Portfolio index and of the album list beside an album. The
  pages of its photos in that album are unlisted with it; the same photo in a listed album keeps an
  indexed page there. The footer grid may still show its photos: to keep them out, mark them too.
- An unlisted **photo** is left out of the footer grid. It stays in the grid of an album that lists it
  and in the `<Gallery>` and `<WrapAround>` blocks of a document.
- An unlisted **document** is left out of the index of its section and of the automatic "more
  documents" list; a `moreDocs` of a document that names it still links it. The field sits on the
  reference locale and holds for every translation.

## Taxonomy

[`content.taxonomy`](reference/site-yaml.md#content-taxonomy) of `site.yaml` declares the
enumerations of the photo taxonomy, each a non-empty list of distinct kebab-case ids that replaces
the default whole: `categories`, the album categories (default `series`, `places`), whose labels
`src/content/config/categories.yaml` holds for exactly these ids; `placeKinds`, the place kinds from
the root of the hierarchy down (default `country`, `region`, `locality`), a kind's rank being its
position and the first kind having no parent; and `tagKinds` (default `subject`, `condition`,
`motif`, `moment`, `technique`). The lock holds the effective lists, which the content schemas,
`astrum-scena check content` and the `/add-album` helpers read; a value outside a list fails with the
file, the field and the list.

Its `dimensions` (default none) declare flat taxonomies beside the places and tags, such as events or
people: `dimensions.<id>` has a `label` in every locale and an optional `icon`, the name of a
[Lucide](https://lucide.dev/icons) icon the core embeds from its `lucide-static` (an unknown name
fails with `site.yaml: content.taxonomy.dimensions.<id>.icon`). The id is kebab-case and not the name
of another file of `src/content/config/` (`categories`, `places`, `tags`, `image-sets`,
`place-gps-bounds`). Its values are the flat dictionary `src/content/config/<id>.yaml`
([fields](reference/site-files.md#srccontentconfigdimensionyaml)), a photo refers to them with
`dimensions: { <id>: [<value ids>] }`, `astrum-scena check content` rejects an unknown dimension or
value, and the photo page shows them as chips after the tags, colored by the theme's
`--color-dimension-<id>`.

The places, tags and categories are `src/content/config/{places,tags,categories}.yaml`; the optional
`src/content/config/place-gps-bounds.yaml` gives a place GPS zones, against which
`astrum-scena images build` warns when a master was taken elsewhere, and the optional
`src/content/config/image-sets.yaml` names pools of photos for a gallery.

## The texts of a photo

Only the title is required. The rest has a fallback, so a photo never waits for a text
([why](https://github.com/picasso/astrum-scena/blob/main/docs/adr/0009-alt-caption-derivation.md)):

- **alt**: the `alt` of the photo when written, else its title followed by the first sentence of its
  description, else the title alone. It is never taken from the caption or from a file name. Write an
  `alt` only where the derived one describes the picture badly.
- **caption** on the album and photo pages: the photo page shows the written `caption` under the
  picture and nothing without one; the fullscreen viewer of an album shows the caption, else the
  title, and the viewer of the photo page the title.
- **caption** in `<Gallery>` and `<WrapAround>`: the written `caption`, else "Place, YYYY" from
  `placeId` and `capturedAt`, and nothing when either is missing. A block can replace or drop it for
  one image ([props](reference/mdx-components.md)).

## MDX components and directives

A `.mdx` document uses the global components `<Gallery>`, `<WrapAround>` and `<PrivacyController>`
without an import ([props](reference/mdx-components.md)); a `.md` or `.mdx` document uses the
container directives `:::callout`, `:::links` and `:::note`
([attributes](reference/directives.md)). An unknown prop, attribute or value fails the build instead
of falling back to a default.

For type hints in `.mdx`, the entry point `@picasso-ai/astrum-scena/mdx`
([reference](reference/exports.md#mdx-MDXProvidedComponents)) gives the props to the MDX language
server. ESLint does not read `.mdx`, so the build applies the import rule of the core's ESLint preset
to ESM `import` and `export … from` in a site's MDX and fails on an internal path.

## Translations

A translation carries `translatedFromDigest`, the digest of the reference body it was translated
from. [`content translation-marker check`](reference/cli.md#content-translation-marker-check)
reports each translation as `current` or `needs-review` against it, and
[`content translation-marker confirm`](reference/cli.md#content-translation-marker-confirm) records
the marker of a translation the owner confirmed. The content skills
[`/translate`](skills.md#translate) and [`/validate`](skills.md#validate) run these commands, and
[the translation status](skills.md#the-translation-status) explains what `/status/` shows.

## Fact-check

The optional fact-check ledger `data/factcheck/ledger.yaml`
([fields](reference/site-files.md#datafactcheckledgeryaml)) records the external claims of each
reference-locale document, the findings of the research and the decisions of the owner. The
`content factcheck` commands ([reference](reference/cli.md#content-factcheck-extract)) seed it,
merge findings, record decisions and write the review packet `data/factcheck/review.md`; the skills
[`/factcheck`](skills.md#factcheck) and [`/factcheck-apply`](skills.md#factcheck-apply) drive them,
and the gate [`check factcheck`](reference/cli.md#check-factcheck) keeps the ledger and its packet
consistent.

## Photos and the image pipeline

The image commands ([reference](reference/cli.md#images-build)) cut the derivatives of the photos
from their masters, check them, activate a release and publish it.

The masters and the optional fallback copies live outside the site: an option names them, or
[`IMAGES_MASTERS_ROOT`](reference/env.md#images-masters-root) and
[`IMAGES_FALLBACK_ROOT`](reference/env.md#images-fallback-root) in the environment or in the site's
gitignored `.env` (read from the site root, the process environment first). The master registry is
`data/images/masters.jsonl`, whose first line is `{"schemaVersion":1}`, followed by one row per
master; the image commands share a lock under `.cache/images/`. `exiftool-vendored`, a dependency of
the core, writes and reads the XMP and runs on Perl, which macOS and Linux have.

A master is found by the sha256 its registry row holds, anywhere under the masters root: its name and
folder do not matter, files of one name are told apart by their bytes, and of several copies the first by
path is taken. A row with the status `fallback` or `later` is cut from its copy under the fallback root
instead, at the row's `fallback` path and with the row's sha256. The rows come from `/add-album` for new
photos and from [`photos identify`](photo-identify.md) for the ones whose masters have to be found.

`images build` encodes only what changed. A photo whose master and `images` settings are those of the
active release takes its files from it, when they are still on this machine and their sha256 is right;
`--rebuild` encodes every photo that has a master again. A photo without a master holds up only itself: the command names it
and cuts the others. When the master changed or is gone, the photo keeps its files of the active release. A
draft without them is left out. The build stops, with the whole list, only for the published photos it has
no files for ([a master that changed or is gone](photo-identify.md#a-master-that-changed-or-is-gone)).

The widths of the derivatives come from [`images.ladder`](reference/site-yaml.md#images-ladder-widths),
and no file is ever wider than its master or longer than `images.ladder.native.maxLongSide`: the
pipeline does not enlarge ([why](https://github.com/picasso/astrum-scena/blob/main/docs/adr/0014-image-width-ladder.md)).
A small master therefore gets fewer widths, up to its own, and looks soft where a page shows it
larger; `images build` warns of it (`small-source`), and only a larger master helps. It warns
`no-watermarked-file` when no file of the photo is wider than `images.watermark.aboveWidth`, so none
carries the watermark: the cause is a small master or the settings, so look at that threshold and at
`widths`, `native.enabled` and `native.maxLongSide` of `images.ladder`.

Each place of a page takes files up to a ceiling of its own, whatever the ladder holds:

| Ceiling          | Where                                                                                                                             |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 400 px           | the footer grid                                                                                                                   |
| 800 px           | the cards of the Portfolio index and of documents, the album grid, `<WrapAround>`, related photos, the image of the contacts page |
| the whole ladder | the banner, the photo page, the fullscreen viewer, `<Gallery>`                                                                    |

So a site that sets `images.ladder.widths` keeps a width of at most 400 and one of at most 800 in it:
an album whose photos have no file within the ceiling fails to build.

The bucket commands (`sync`, `prune`, `check-live`) work on a site whose `images.publicOrigin` serves
the derivatives from a Cloudflare R2 bucket. They read `R2_IMAGES_ACCOUNT_ID`,
`R2_IMAGES_ACCESS_KEY_ID`, `R2_IMAGES_SECRET_ACCESS_KEY` and `R2_IMAGES_BUCKET`
([reference](reference/env.md)) the same way as the roots, never print their values and fail naming
the ones missing; `prune` and `check-live` open the bucket read-only. They need
`@aws-sdk/client-s3`, an optional peer of the core that `astrum-scena init` adds to a new site and
an older site adds itself (`pnpm add -D @aws-sdk/client-s3`); without it they fail asking for it,
and no other command loads it.

The skills [`/add-album`](skills.md#add-album) and [`/process-images`](skills.md#process-images)
run the pipeline from local masters to the active release. The bucket, its two tokens, the media
domain and the order of an album's deploy are in [site infrastructure](infrastructure.md).
