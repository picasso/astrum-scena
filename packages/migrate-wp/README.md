# @picasso-ai/astrum-scena-migrate-wp

The WordPress migration of an Astrum Scena site. A site installs the package for its migration phase
only: it turns a WordPress export into the normalized legacy corpus, imports that corpus into the
site's `src/content` with the owner's decisions, translations and errata, and matches the clean
masters to the WordPress photos. It reaches the core only through the entry point
`@picasso-ai/astrum-scena/migration`. The core never
imports it. It is released together with the core under one version; install the exact version of
the site's core. The core's documentation has the migration guide and the reference of every command
and option: <https://github.com/picasso/astrum-scena/blob/main/packages/core/docs/migration.md>.

## The bin

`astrum-scena-migrate-wp <command> [options]` runs a subcommand; `--help` lists the subcommands,
and `<command> --help` lists the options of one. Exit codes: `0` done, `1` the command failed, `2`
the command line is wrong.

| Command                                     | What it does                                                                  |
| ------------------------------------------- | ----------------------------------------------------------------------------- |
| `normalize`                                 | parses the WordPress export into the normalized legacy corpus and its reports |
| `import`                                    | imports the corpus into `src/content`; `--check` checks it without writing    |
| `decisions:review`, `decisions:check`       | render and check the decision contract                                        |
| `translations:review`, `translations:check` | render and check the import-only translations                                 |
| `translations:refresh-digest`               | sets the source digest of one translation (ADR-0011)                          |
| `errata:check`                              | checks the errata log of the corpus                                           |
| `masters:match`, `masters:map`              | match the clean masters to the WordPress photos                               |

Every command takes `--root <dir>`, the site root, the current directory by default. The commands
that read migration data take it from `<dataDir>` and write their reports and review packets into
`<reportsDir>`; both come from the `migration:` section of the site's `site.yaml`, read from its
resolved lock. A site without the section fails, so add `migration:` and run
`astrum-scena config resolve` first.

## `normalize`

```sh
pnpm exec astrum-scena-migrate-wp normalize --sql-zip <zip> --wxr <xml> [--table-prefix <prefix>] [--root <dir>] [--uploads <dir>] [--reconciliation <dir>] [--bootstrap]
```

It reads the SQL zip of the WordPress host (the dump at `wp-content/mysql.sql`) and the WXR export,
and writes:

- the corpus as JSONL (`albums`, `articles`, `pages`, `photos`, `taxonomies`, and the `categories`,
  `tags` and `places` slices of the taxonomies) into `<dataDir>/legacy/normalized/`, and
  `<dataDir>/legacy/source-manifest.json` with the size and SHA-256 of each export;
- the reports `wordpress-inventory.md` and `wordpress-quality-report.md` into `<reportsDir>`: the
  counts of each kind, and the missing translations, broken gallery links, broken parents and the
  other gaps of the source.

What `normalize` knows of the WordPress source comes from the migration source config
`<dataDir>/source.yaml` (below); it is read and checked against the site's locales before the export,
so a wrong config fails before anything is parsed. The dump's tables carry the prefix of the
WordPress install: `tablePrefix` of the config, `wp_` by default, which `--table-prefix <prefix>`
overrides; the prefix is not guessed. A dump with no rows of `<prefix>posts` fails and names the
`posts` tables it has, and a dump cut inside an `INSERT` fails too, so neither writes a partial
corpus. `INSERT` statements with a column list are read by the column names.

The corpus is edited by hand after the first run, so `normalize` refuses to overwrite an existing
corpus; `--bootstrap` re-creates it from the export on purpose. `--reconciliation <dir>` also writes a
catalog, previews and contact sheets for matching the clean masters to the WordPress photos, cut
from the files it finds under `--uploads <dir>`.

Albums are the child pages of the album roots of the config, articles the child pages of its article
roots and the posts; a root the source lacks is listed in the quality report, and so is every page of
`skipPages`, which the corpus leaves out. Every text field holds one value per locale of the site
(`content.locales`). The `qtranslate` adapter reads qTranslate markup for a site of two or more
locales: a block of a site locale fills that locale, an empty or absent one takes the text of the
reference locale (`content.referenceLocale`) and counts as a missing translation, and blocks of
other languages are left out, listed in the quality report. The `monolingual` adapter reads a
WordPress site of one language for a site of one locale; it fails on qTranslate markup.

## The migration source config

`<dataDir>/source.yaml` names the parts of the WordPress source that differ from site to site. A key
left out turns its feature off rather than guessing it; an unknown key fails with its path.

```yaml
version: 1
tablePrefix: wp_ # the default
language: { adapter: qtranslate } # or monolingual
roots:
    albums: [{ page: portfolio, category: journeys }] # category: the default of the root's albums
    articles: [{ page: articles }]
skipPages: [faq] # pages left out of the corpus
taxonomies:
    tags: [post_tag] # the taxonomies whose terms are tags of the site
    places: [location] # and places
    dimensions: { events: competition } # a taxonomy per dimension of the site; values by term slug
media: { adapter: zu-media, privatePattern: _private, inheritPrivacy: true } # or wp-media-folder
postFormats: { video: article, aside: skip } # standard is always an article
anchors: { watermark: 'wp:attachment:1', dynamicAlbum: 'wp:album:2', about: 'wp:page:3' }
placeholderMarkers: [lorem ipsum] # besides the generic ones, searched before publishing
```

The adapter must fit the site: `monolingual` needs one locale, `qtranslate` two or more. A root
category must be a category of the site and a dimension one of its `content.taxonomy.dimensions`. An
album takes the category of its editorial, else the default of its root. The term slug of a dimension
taxonomy is the value of the dimension; a slug its dictionary lacks fails the import with the photo
and the slug. An anchor left out is not checked.

`media.adapter` names the media library plugin. Its folders are the terms of its taxonomy,
`zumedia-folders` for `zu-media` and `wpmf-category` for `wp-media-folder`, unless `media.taxonomy`
names another (a zu-media library kept in the WP Media Folder taxonomy). A gallery names folders by
`albums="N"`, `ids="folder:N"` and `randset="N"` of the zu theme or `wpmf_folder_id="N,M"` of WP Media
Folder, whatever the adapter; a gallery without attachment IDs shows the photos of its folders, by
folder and then by ID, and an album takes the photos of its first gallery. `randset="true"`, random
photos of every folder, is listed as a dynamic gallery and not expanded. A folder is private when its
name matches `privatePattern` or, for `zu-media`, its termmeta `lock` is set; with
`inheritPrivacy: true` the folders under a private one are private too. A private folder's photos
are imported unlisted. Without `media` no photo joins an album through a folder and none is private.

The corpus keeps the post format of each article (`standard` without one). `postFormats` makes each
other format an `article` or `skip`: a skipped article is left out of the import and listed in its
report, and an article of a format the config does not name fails the import before it builds
anything. A `video` post is imported as an article whose embeds (an iframe, `[embed]`, `[video]` or a
line holding a bare URL) stay in the body as links, each listed for review; in another document an
embed the import strips is listed as dropped with its URL. The quality report of `normalize` and the
import report both list a gallery's missing attachments and missing folders.

## The migration data

The owner keeps these files in `<dataDir>`, next to the corpus in `legacy/normalized/`:

- `source.yaml` — the migration source config above;
- `content-decisions.yaml` — the decision contract: whether each WordPress entity is imported,
  transformed or excluded, into which collection, its publication intent and translation, the About
  page and its media;
- `album-editorial.yaml` and `photo-editorial.yaml` — the owner's editorial of albums and photos;
- `taxonomy-aliases.yaml` — the map of WordPress terms to the site's categories, tags and places;
- `import-translations.yaml` — the translations the import applies from the reference locale into
  the other locales of the site, each with the digest of its reference source; a site of one locale
  has none;
- `publication-input.yaml` — the owner-approved editorial of the albums the import publishes;
- `errata.yaml` — the log of corrections to the corpus (ADR-0011);
- `import-ownership.json` and `import-report.json` — written by the import.

The import also reads the site's master registry `data/images/masters.jsonl` and its active image
release, since a published photo needs both.

### Earlier file names

Before the package, the migration kept its data in `migration/data/` and its reports in
`docs/migration/` under names that carried the stage of the plan; a site that moves its data over
renames them, and the values inside `content-decisions.yaml` with them:

| Earlier                                                                           | Now                                 |
| --------------------------------------------------------------------------------- | ----------------------------------- |
| `migration/data/`                                                                 | `<dataDir>`                         |
| `docs/migration/`                                                                 | `<reportsDir>`                      |
| `s12-content-decisions.yaml`                                                      | `content-decisions.yaml`            |
| `s8-import-ownership.json`                                                        | `import-ownership.json`             |
| `s12-publication-input.yaml`                                                      | `publication-input.yaml`            |
| `s12-import-report.json`                                                          | `import-report.json`                |
| `s12-import-report.md`                                                            | `import-report.md`                  |
| `s12-content-review.md`                                                           | `content-review.md`                 |
| `s12-translation-review.md`                                                       | `translation-review.md`             |
| `s6-inventory.md`                                                                 | `wordpress-inventory.md`            |
| `s6-quality-report.md`                                                            | `wordpress-quality-report.md`       |
| provenance `source: s10-publication-input`                                        | `source: publication-input`         |
| provenance `source: s8-import`                                                    | `source: import-confirmation`       |
| `publicationStage: after-s12-images`                                              | `publicationStage: awaiting-images` |
| `s8-content-map.yaml`, `s10-publication-input.yaml`, `s8-import-report.{md,json}` | removed with the fixture mode       |

`import-translations.yaml`, `errata.yaml`, `taxonomy-aliases.yaml`, `album-editorial.yaml` and
`photo-editorial.yaml` keep their names.

## `import`

```sh
pnpm exec astrum-scena-migrate-wp import [--root <dir>] [--check] [--bootstrap] [--expand-ownership <keys>]
```

It builds the content candidate from the corpus and the data above, checks it (the translations
against their sources, the coverage of the photos, the publication gates and the site's content
schemas), and writes `src/content`, the sidecar `import-ownership.json` with the SHA-256 of each file
it owns, and the reports `import-report.md` in `<reportsDir>` and `import-report.json` in `<dataDir>`.
The write is one transaction under a lock in `.cache/content-import/`, rolled back on failure; an
interrupted run is rolled back by the next one.

The first run bootstraps and refuses to overwrite a file it does not own. Once the sidecar exists, the
import writes again only with `--bootstrap`, since the content may already carry corrections
(ADR-0011), and never over a file edited since the import; new paths join the import's ownership by
themselves, or only the source keys listed in `--expand-ownership <key,key>`.

`--check` writes nothing. It always checks the inputs and the candidate; while every file of the
sidecar still matches its SHA-256 it also compares the candidate byte for byte with `src/content` and
fails on drift. Once a file is edited, the site is in working mode (ADR-0012): the check says so and
passes without comparing.

## `decisions:review` and `decisions:check`

`decisions:review` renders the owner review of the decision contract into
`<reportsDir>/content-review.md`. `decisions:check` validates the contract against the corpus and
fails on a structural error, an open blocking item, or a review that no longer matches the contract.
Both run once the contract is written, before or after the first import: without the import's
sidecar the inventory takes nothing as imported.

## `translations:review`, `translations:check` and `translations:refresh-digest`

`translations:review` renders the owner review of `import-translations.yaml` into
`<reportsDir>/translation-review.md`. `translations:check` fails when the contract does not cover the
entities the decisions mark for translation exactly, carries a stale source digest, is approved
without the owner's provenance, or its review no longer matches it.

`translations:refresh-digest --key <key>` sets the source digest of one translation to its current
reference-locale source: the manual step of the errata loop of ADR-0011 after the translation was redone.

## `errata:check`

It validates `<dataDir>/errata.yaml` against its schema and lists every wrong entry. The order of the
errata loop (ADR-0011): correct the corpus, log the correction, redo the translation, then
`translations:refresh-digest` and `translations:check`, and only then `import --bootstrap`, since the
import rejects an approved translation with a stale digest and names its key.

## `masters:match` and `masters:map`

```sh
pnpm exec astrum-scena-migrate-wp masters:match --reconciliation <dir> --masters <dir> [--tracked-output <file>] [--root <dir>]
pnpm exec astrum-scena-migrate-wp masters:map --reconciliation <dir> [--root <dir>]
```

Both work in the reconciliation directory `normalize --reconciliation` wrote; relative paths resolve
from the site root. `masters:match` scores every JPEG in `--masters` against the preview of each
WordPress photo, by file name and by a small grayscale signature, and writes into
`<reconciliation>/master-matching/` the proposed map `master-map.proposed.csv` (`auto-matched`,
`review`, `unmatched`, and `excluded` for a non-JPEG attachment), the three best candidates of each
photo in `candidates.csv`, an HTML review, pair sheets and the masters no photo took.
`--tracked-output <file>` also writes the proposal as JSONL with master file names only; it replaces
the file whole, so never point it at the master registry.

`masters:map` reads the masters the owner dropped into `<reconciliation>/masters-found/wp-NNNNNN/` and
writes `master-map.generated.csv` with the path, SHA-256, size and dimensions of each: `found` for one
file in a folder, `ambiguous` for several, `missing` for none. Neither command writes the master
registry: the owner moves the rows they accept into it.
