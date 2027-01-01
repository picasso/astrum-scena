# Reference

The reference of `@picasso-ai/astrum-scena-migrate-wp`: its bin and commands, the skill it ships, the
migration source config and every file of the migration data, with an example of each file the owner
writes. The order of the work is in the core's migration guide:
<https://github.com/picasso/astrum-scena/blob/main/packages/core/docs/migration.md>.

## The bin

`astrum-scena-migrate-wp <command> [options]` runs a subcommand; `--help` lists the subcommands,
and `<command> --help` lists the options of one. Exit codes: `0` done, `1` the command failed, `2`
the command line is wrong.

| Command                                     | What it does                                                                  |
| ------------------------------------------- | ----------------------------------------------------------------------------- |
| `normalize`                                 | parses the WordPress export into the normalized legacy corpus and its reports |
| `import`                                    | imports the corpus into `src/content`; `--check` checks it without writing    |
| `decisions:draft`                           | writes a first decision contract over the whole corpus                        |
| `decisions:review`, `decisions:check`       | render and check the decision contract                                        |
| `translations:review`, `translations:check` | render and check the import-only translations                                 |
| `translations:refresh-digest`               | sets the source digest of one translation, which returns to draft (ADR-0011)  |
| `errata:check`                              | checks the errata log of the corpus                                           |
| `photos:list`                               | adds the imported photos to the master registry                               |

Every command takes `--root <dir>`, the site root, the current directory by default; it and every
other path an option names resolve from the current directory. The commands
that read migration data take it from `<dataDir>` and write their reports and review packets into
`<reportsDir>`; both come from the `migration:` section of the site's `site.yaml`, read from its
resolved lock. A site without the section fails, so add `migration:` and run
`astrum-scena config resolve` first.

Once the site closes its migration phase, `closed: true` in that section resolved into
`site.lock.yaml`, every command but `--help` fails before writing anything and says the phase is
closed; remove the package and its skill then (below). An import interrupted before the closure keeps
its rollback: `import` then only rolls it back and fails, and the other commands name it.

## The skill and the phase

The package ships the skill `import-wp`, the agent workflow of the migration in its order: normalize,
decide, import, translations and errata, closure. Its `package.json` declares it to the core with the
field `"astrum-scena": { "skills": "skills", "phase": "migration" }`, `migration` being the one phase
the core knows, so `astrum-scena install`
puts the skill into `.agents/skills/` and `.claude/skills/` with the package's version stamp while
the site depends on the package. The core's gates check that copy and that the package's version is
the core's. To close the phase, check with `import --check` that no import was left half done, set
`migration.closed: true` in `site.yaml`, run
`astrum-scena config resolve`, remove the package from the site's dependencies and the `import-wp`
directories; until both are gone `astrum-scena check` fails and names them. The migration data stays
in the repository. The steps are in the core's guide:
<https://github.com/picasso/astrum-scena/blob/main/packages/core/docs/migration.md#closing-the-phase>.

## `normalize`

```sh
pnpm exec astrum-scena-migrate-wp normalize --sql-zip <zip> --wxr <xml> [--table-prefix <prefix>] [--root <dir>] [--bootstrap]
```

It reads the SQL zip of the WordPress host (the dump at `wp-content/mysql.sql`) and the WXR export,
and writes:

- the corpus as JSONL (`albums`, `articles`, `pages`, `photos`, `taxonomies`, and the `categories`,
  `tags` and `places` slices of the taxonomies) into `<dataDir>/legacy/normalized/`, and
  `<dataDir>/legacy/source-manifest.json` with the size and SHA-256 of each export and a digest of
  each key of `source.yaml` that `normalize` reads (`language`, `media`, `roots`, `skipPages`,
  `tablePrefix` and `taxonomies`) as parsed, so a comment or a layout change is no change;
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
corpus; `--bootstrap` re-creates it from the export on purpose.

Albums are the child pages of the album roots of the config, articles the child pages of its article
roots and the posts; a root the source lacks is listed in the quality report, and so is every page of
`skipPages`, which the corpus leaves out. Every text field holds one value per locale of the site
(`content.locales`). The `qtranslate` adapter reads qTranslate markup for a site of two or more
locales: a block of a site locale fills that locale, an empty or absent one takes the text of the
reference locale (`content.referenceLocale`) and counts as a missing translation, and blocks of
other languages are left out, listed in the quality report. The `monolingual` adapter reads a
WordPress site of one language for a site of one locale; it fails on qTranslate markup.

## `source.yaml`, the migration source config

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

| Key                  | What it holds                                                       | Required |
| -------------------- | ------------------------------------------------------------------- | -------- |
| `version`            | `1`                                                                 | yes      |
| `tablePrefix`        | the table prefix of the dump, `wp_` by default                      | no       |
| `language`           | `{ adapter }`: `qtranslate` or `monolingual`                        | yes      |
| `roots`              | the pages whose child pages are albums and articles                 | no       |
| `skipPages`          | slugs of pages left out of the corpus                               | no       |
| `taxonomies`         | the WordPress taxonomies of the tags, the places and the dimensions | no       |
| `media`              | the media library adapter and its folder privacy                    | no       |
| `postFormats`        | `article` or `skip` for each post format but `standard`             | no       |
| `anchors`            | legacy IDs the decisions are checked by                             | no       |
| `placeholderMarkers` | texts of unfinished copy, searched before publishing                | no       |

The adapter must fit the site: `monolingual` needs one locale, `qtranslate` two or more. A root
category must be a category of the site and a dimension one of its `content.taxonomy.dimensions`. An
album takes the category of its editorial, else the default of its root. The term slug of a dimension
taxonomy is the value of the dimension; a slug its dictionary lacks fails the import with the photo
and the slug. An anchor left out is not checked.

`language`, `media`, `roots`, `skipPages`, `tablePrefix` and `taxonomies` shape the corpus: once it is
written, an edit of any of them fails `decisions:check` and `import` until `normalize --bootstrap`
re-creates it. `anchors`, `placeholderMarkers` and `postFormats` act on the import alone and are free to
change.

`media.adapter` names the media library plugin. Its folders are the terms of its taxonomy,
`zumedia-folders` for `zu-media` and `wpmf-category` for `wp-media-folder`, unless `media.taxonomy`
names another (a zu-media library kept in the WP Media Folder taxonomy). A gallery names folders by
`albums="N"`, `ids="folder:N"` and `randset="N"` of the zu theme or `wpmf_folder_id="N,M"` of WP Media
Folder, whatever the adapter. A gallery shows its attachment IDs, else the photos of its folders, by
folder and then by ID, else the photos whose tag (in `taxonomies.tags`) matches its `tag=`;
`normalize` and `import` take an album's members from this one rule, and the import report lists for
review, by ID, the photos of folders or of a tag that this rule leaves out. `randset="true"`, a gallery of
random photos from its folders or its own list, is drawn at random by the core too once `documentMedia` names it in
`randomGalleries`; the import report lists it otherwise. One that names no folder, photo or tag draws from
the photos of every media folder, without any photo a private folder holds. A folder is private when its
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

The owner keeps these files in `<dataDir>`, next to the corpus in `legacy/normalized/` and the
`source.yaml` above. Every file is a YAML document with `version: 1`, and its schema is strict: an
unknown key fails with its path. The `import` needs `content-decisions.yaml`; the editorial, the aliases,
the translations and the publication input are optional, and a missing file is an empty one: a legacy
term that needs a mapping or an album that needs a category still fails the import, and so does an
article marked `translate` without its entry in `import-translations.yaml`, a draft one at least: only a
contract that translates nothing goes without that file. `errata.yaml` is
read only by `errata:check`. The import also reads the site's master registry
`data/images/masters.jsonl`, where a missing file or an `open` row is a photo
without a master, and its active image release, which a published photo needs. A site whose masters are
not found yet is thus imported as drafts. The examples are synthetic and each one passes the schema of its file; the
test `readme-examples.test.ts` keeps them so. A text value such as `title` holds one entry per locale of the site; `placement` is the exception,
where a restore needs at least one locale and a locale without an anchor shows no image and gets a
`review` row. The examples are for a site of `ru` and `en`, with `ru` as the reference locale.

### `content-decisions.yaml`

The decision contract: what each WordPress entity becomes, over the whole legacy inventory.
`decisions:draft` writes the first one, the owner edits it, `decisions:review` renders it for review, and `decisions:check`, `translations:check`
and `import` read it. Each legacy ID of the corpus appears exactly once.

| Key                                                              | What it sets                                                                                                                                                                                                                                                                                                                                                                                                                 | Required      |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `version`                                                        | `1`                                                                                                                                                                                                                                                                                                                                                                                                                          | yes           |
| `albums[]`, `attachments[]`, `pages[]`                           | one decision per album, photo and page: `legacyId`, `action`, `reason` and the keys below                                                                                                                                                                                                                                                                                                                                    | yes           |
| `articles[]`                                                     | the same, plus `translationAction`: `translate`, `not-needed` or `exclude`                                                                                                                                                                                                                                                                                                                                                   | yes           |
| `*[].action`                                                     | `import`, `transform` or `exclude`. An album is imported into `albums`, an attachment into `photos`, an article into `articles` or by `transform` into `courses`, a page into `pages`; the dynamic album is a `transform` without `canonical`. `decisions:check` names every other pair                                                                                                                                      | yes           |
| `*[].canonical`                                                  | `{ collection, id }` the entity becomes; required by `import`, forbidden by `exclude`                                                                                                                                                                                                                                                                                                                                        | no            |
| `albums[].missingAttachments`                                    | the attachment IDs its galleries name and the corpus lacks, all of them and no other: the album is imported without them                                                                                                                                                                                                                                                                                                     | no            |
| `attachments[].duplicateOf`                                      | the legacy ID of the imported attachment this excluded one repeats; albums and restored photos show that photo in its place, once                                                                                                                                                                                                                                                                                            | no            |
| `*[].publicationIntent`                                          | `draft` (the default) or `published`; `published` needs `provenance`, and a published photo its images in the active release                                                                                                                                                                                                                                                                                                 | no            |
| `*[].publicationStage`                                           | `current-active`, `awaiting-images` or `draft`; `awaiting-images` cannot be published                                                                                                                                                                                                                                                                                                                                        | no            |
| `*[].provenance`                                                 | `{ source, note? }`; a published source is `owner-review`, `publication-input`, `import-confirmation` or `image-activation`. An article with `translationAction: not-needed` needs one on a site of several locales                                                                                                                                                                                                          | no            |
| `*[].revisit`, `*[].reviewItems`                                 | work deferred to later; items the owner still has to resolve, which fail `decisions:check` until none                                                                                                                                                                                                                                                                                                                        | no            |
| `extraMasters`                                                   | `{ count, action: defer, reason, provenance }`: the masters no photo took, kept as one pool; they lie outside the repository, so `count` is the owner's number and is checked against nothing                                                                                                                                                                                                                                | yes           |
| `aboutMedia`                                                     | `{ legacyId, galleries[], inProse[] }`: without it the About page is a document like any other, its media in `documentMedia`; with it, the media of the About page, each `restore`, `defer` or `exclude`; one `galleries` entry per gallery that shows photos, in page order, its `ref` starting with `gallery[N]`, where N counts every gallery of the page from 0                                                          | no            |
| `aboutMedia.*[].placement`                                       | per locale, the text the restored image goes before; `restore` needs at least one                                                                                                                                                                                                                                                                                                                                            | for `restore` |
| `aboutMedia.*[].position`, `documentMedia[].restores[].position` | `left` (the default) or `right`: the side of the text the photo stands on; the draft takes it from the old text, and `decisions:check` names a photo of the right side without it                                                                                                                                                                                                                                            | no            |
| `aboutMedia.*[].canonicalPhotoId`, `.provenance`, `.stage`       | a `restore` needs all three: the photo, the owner provenance and `current-active` or `awaiting-images`; no other disposition may set `canonicalPhotoId` or `stage`                                                                                                                                                                                                                                                           | for `restore` |
| `documentMedia[]`                                                | the galleries and inline images of the other documents: `legacyId`, `galleryAttachmentIds` and `inProseAttachmentIds` (together exactly the photos its galleries show and its inline `wp-image-N` images; only a document whose one medium is a random gallery of every folder has neither, and it may go without an entry), `disposition` `defer` or `exclude` of the photos `restores` leaves out, `reason`, `reviewItems` | yes           |
| `documentMedia[].restores[]`                                     | the photos put back into the text: `legacyAttachmentId`, one of the document's, imported or the duplicate of an imported one; `placement`, per locale the text the photo goes before; `reviewItems`, needed without a `placement`. The document becomes an `.mdx`                                                                                                                                                            | no            |
| `documentMedia[].randomGalleries[]`                              | the random galleries put back into the text: `position`, the place of the gallery among all those of the text from 0; `randomCount`, how many photos it shows at a time; `placement` and `reviewItems` as in `restores`. Its photos are the imported ones of its folders, at least `randomCount` of them 4:3 or wider, and in a published document as many of them published; the document becomes an `.mdx`                 | no            |
| `ownerDecisions`                                                 | `{ publishedSubset, favorites, heroSlides, provenance }`: the owner's global choices                                                                                                                                                                                                                                                                                                                                         | yes           |

```yaml
version: 1
albums:
    - legacyId: wp:album:1012
      action: import
      canonical: { collection: albums, id: salt-flats }
      reason: a series album published with its images
      publicationIntent: published
      provenance: { source: image-activation, note: synthetic batch activation }
attachments:
    - legacyId: wp:attachment:1106
      action: import
      canonical: { collection: photos, id: salt-dawn }
      reason: the cover of the salt flats album
      publicationIntent: published
      publicationStage: current-active
      provenance: { source: image-activation }
articles:
    - legacyId: wp:article:1020
      action: import
      canonical: { collection: articles, id: field-notes }
      reason: an article with an approved translation
      publicationIntent: published
      provenance: { source: import-confirmation }
      translationAction: translate
    - legacyId: wp:article:1030
      action: transform
      canonical: { collection: courses, id: first-snow }
      reason: a post that becomes an archive course
      translationAction: translate
pages:
    - legacyId: wp:page:1001
      action: exclude
      reason: the portfolio root
    - legacyId: wp:page:1003
      action: import
      canonical: { collection: pages, id: about }
      reason: the About page
      publicationIntent: published
      provenance: { source: import-confirmation }
extraMasters:
    count: 5
    action: defer
    reason: unmatched masters stay outside the corpus
    provenance: { source: owner-review }
aboutMedia:
    legacyId: wp:page:1003
    galleries: []
    inProse:
        - ref: wp-image-1107
          legacyAttachmentId: 1107
          disposition: restore
          canonicalPhotoId: salt-crust
          stage: current-active
          placement: { en: The crust cracks in the heat., ru: Корка трескается на жаре. }
          reason: the portrait the page was written around
          provenance: { source: owner-review }
documentMedia:
    - legacyId: wp:article:1030
      inProseAttachmentIds: [1106, 1108]
      disposition: exclude
      reason: the second photo of the text is out of date
      restores:
          - legacyAttachmentId: 1106
            placement: { ru: Утром соль розовая }
            position: right
ownerDecisions:
    publishedSubset: [salt-dawn]
    favorites: []
    heroSlides: { status: deferred, reason: chosen after the import }
    provenance: { source: owner-review }
```

### `album-editorial.yaml`

The category of each album that cannot be read from the source. The owner writes it and `import` reads
it. An album without an entry takes the default category of its root in `source.yaml`.

| Key                 | What it sets                                 | Required |
| ------------------- | -------------------------------------------- | -------- |
| `version`           | `1`                                          | yes      |
| `albums[]`          | the entries, with an ID of its own each time | yes      |
| `albums[].id`       | the album's canonical ID                     | yes      |
| `albums[].category` | a category of the site                       | yes      |

```yaml
version: 1
albums:
    - { id: salt-flats, category: journeys }
```

### `photo-editorial.yaml`

The photo fields no source provides. The owner writes it and `import` reads it; it covers a subset of
the photos.

| Key                   | What it sets                                          | Required |
| --------------------- | ----------------------------------------------------- | -------- |
| `version`             | `1`                                                   | yes      |
| `photos[]`            | the entries, with an ID of its own each time          | yes      |
| `photos[].id`         | the photo's canonical ID                              | yes      |
| `photos[].capturedAt` | the capture date, partial allowed (`2020-07`)         | no       |
| `photos[].placeId`    | a place for a photo whose source has no location term | no       |

An entry sets `capturedAt`, `placeId` or both.

```yaml
version: 1
photos:
    - { id: salt-dawn, capturedAt: '2020-07' }
```

### `taxonomy-aliases.yaml`

How the legacy terms of the corpus become the site's tags and places. The owner writes it and
`import` reads it.

| Key                  | What it sets                                               | Required |
| -------------------- | ---------------------------------------------------------- | -------- |
| `version`            | `1`                                                        | yes      |
| `tagAliases`         | a map of a legacy tag slug to the ID of the site's tag     | yes      |
| `tagDrops`           | legacy tag slugs the import leaves out                     | yes      |
| `geographicTagDrops` | legacy tag slugs that name a place, left out of the tags   | yes      |
| `locationAliases`    | a map of a legacy place slug to the ID of the site's place | yes      |
| `locationDrops`      | legacy place slugs the import leaves out                   | yes      |

A key with nothing to map is an empty map or list, not left out.

```yaml
version: 1
tagAliases:
    dusk: dusk
tagDrops: []
geographicTagDrops: []
locationAliases:
    northern-coast: amber-bay
locationDrops: []
```

### `import-translations.yaml`

The translations the import applies from the reference locale into another locale, for the entities
the decisions mark `translate`. The owner writes and approves them by editing the file, an agent
only at the owner's request; a model never sets `reviewedByOwner`. In the errata loop a translation
whose source changed is redone here too. `translations:review` and `translations:check` read it,
`import` applies an entry only once approved and fresh, and `translations:refresh-digest` rewrites a
`sourceDigest` and returns an approved entry to draft. A site of one locale has `translations: []`.

| Key                               | What it sets                                                                                                                                                                                | Required |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `version`                         | `1`                                                                                                                                                                                         | yes      |
| `translations[].key`              | the canonical ID of the target document                                                                                                                                                     | yes      |
| `translations[].sourceLegacyId`   | the legacy ID of the source article                                                                                                                                                         | yes      |
| `translations[].targetCollection` | `articles` or `courses`                                                                                                                                                                     | yes      |
| `translations[].sourceLocale`     | the site's reference locale                                                                                                                                                                 | yes      |
| `translations[].targetLocale`     | a locale of the site other than the reference one                                                                                                                                           | yes      |
| `translations[].sourceDigest`     | the SHA-256 of the source's reference body as the importer writes it; a stale one is rejected                                                                                               | yes      |
| `translations[].review`           | `{ status: draft or approved, reviewedByOwner, provenance? }`; approved needs `reviewedByOwner: true` and a `provenance` whose `source` is `owner-review`, any other source fails the check | yes      |
| `translations[].<locale>`         | the text under the key of the target locale: `title`, `excerpt?`, `body`; approved needs a title and a body                                                                                 | yes      |

```yaml
version: 1
translations:
    - key: field-notes
      sourceLegacyId: wp:article:1020
      targetCollection: articles
      sourceLocale: ru
      targetLocale: en
      sourceDigest: 40f82e0aa294abd384f6a45da145fdf9bf8aa1276a28c52fa09818b6c60363c4
      review:
          status: approved
          reviewedByOwner: true
          provenance: { source: owner-review }
      en:
          title: Field Notes
          excerpt: Two paragraphs from the field.
          body: The first paragraph, then the second one.
```

### `publication-input.yaml`

The owner-approved editorial of the one album the import publishes and its photos. The owner writes it
and `import` reads it; it never changes the album's members or a status. It checks that the category and the cover agree
with the mapped album and that `photos[]` covers the album's photos exactly, none missing and none
extra.

| Key                  | What it sets                                                                                  | Required      |
| -------------------- | --------------------------------------------------------------------------------------------- | ------------- |
| `version`            | `1`                                                                                           | yes           |
| `activationDate`     | the date of the image batch activation, the `publishedAt` of a photo without its own          | no            |
| `album`              | `{ id, category, coverId, title, description }`, the text per locale                          | with `photos` |
| `photos[]`           | at least one: `id`, `title`, `description`, `caption?` per locale, `colorMode`, `publishedAt` | with `album`  |
| `photos[].colorMode` | `color` or `black-and-white`                                                                  | yes           |

`album` and `photos` come together or not at all: a file with `activationDate` alone adds no text.
`album.coverId` is one of the photos' IDs and the IDs are unique.

```yaml
version: 1
activationDate: '2026-01-15'
album:
    id: salt-flats
    category: journeys
    coverId: salt-dawn
    title: { en: Salt Flats, ru: Солончак }
    description: { en: A white plain at first light., ru: Белая равнина на рассвете. }
photos:
    - id: salt-dawn
      title: { en: Salt Dawn, ru: Рассвет на солончаке }
      description: { en: The sun over the salt., ru: Солнце над солью. }
      colorMode: color
      publishedAt: '2026-01-15'
```

### `errata.yaml`

The log of corrections to the reference-locale text of the corpus (ADR-0011): what changed and why, not
the text itself, which is in the git diff of the corpus. The owner writes it and `errata:check`
reads it; `import` does not.

| Key                         | What it sets                                                             | Required |
| --------------------------- | ------------------------------------------------------------------------ | -------- |
| `version`                   | `1`                                                                      | yes      |
| `corrections[].date`        | the date of the correction, `YYYY-MM-DD`                                 | yes      |
| `corrections[].docLegacyId` | the legacy ID of the document, photo or term, as in the corpus           | yes      |
| `corrections[].locale`      | the site's reference locale                                              | yes      |
| `corrections[].field`       | `title`, `excerpt`, `content`, `caption`, `description`, `alt` or `name` | yes      |
| `corrections[].kind`        | `typo`, `factcheck`, `linkfix`, `deadnote` or `deletion`                 | yes      |
| `corrections[].summary`     | one line, no pipe character                                              | yes      |
| `corrections[].note`        | one more line, no pipe character                                         | no       |

```yaml
version: 1
corrections:
    - date: 2026-09-01
      docLegacyId: wp:attachment:1101
      locale: ru
      field: caption
      kind: factcheck
      summary: renamed the pier after a fact-check
      note: the old name is in the git diff
```

### `import-ownership.json` and `import-report.json`

Written by `import`, never by the owner: the SHA-256 of each file the import owns in `src/content`
(`import-ownership.json`) and the machine-readable report of the run (`import-report.json`), both in
`<dataDir>`; the readable `import-report.md` goes to `<reportsDir>`.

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

Before it builds anything it fails when a key of `source.yaml` that `normalize` reads changed since the
corpus was written, naming the changed keys, or when the corpus manifest has no digest of it; either
way `normalize` runs again. It then reconciles the decision contract as `decisions:check` does and stops with the same
text on a structural error or an open blocking item. An approved translation replaces the
legacy text of its document before the publication gates run.

It builds the content candidate from the corpus and the data above, checks it (the translations
against their sources, the coverage of the photos, the publication gates and the site's content
schemas), and writes `src/content`, the sidecar `import-ownership.json` with the SHA-256 of each file
it owns, and the reports `import-report.md` in `<reportsDir>` and `import-report.json` in `<dataDir>`.
The write is one transaction under a lock in `.cache/content-import/`, rolled back on failure; an
interrupted run is rolled back by the next one.

The first run bootstraps and refuses to overwrite a file it does not own. Once the sidecar exists, the
import writes again only with `--bootstrap`, since the content may already carry corrections
(ADR-0011), and never over a file edited since the import. The new files of a changed decision join the
import's ownership, and the files no decision imports any more are removed and named; with
`--expand-ownership <key,key>` only the files of the listed source keys may be added, and none removed.

`--check` writes nothing. It always checks the inputs and the candidate; while every file of the
sidecar still matches its SHA-256 it also compares the candidate byte for byte with `src/content` and
fails on drift, so after a changed decision it fails until the import has run. Once a file is edited, the
site is in working mode (ADR-0012): the check says so and passes without comparing. With
`migration.strictImport: true` in `site.yaml` there is no working mode yet: the check fails on edited and
missing files, naming each, and the shared CI workflow of the core runs it.

The report also names each link of an imported text to a page the new site will not have: one the
decisions leave out, or one the corpus does not hold.

## `decisions:draft`

```sh
pnpm exec astrum-scena-migrate-wp decisions:draft [--root <dir>]
```

It writes `content-decisions.yaml` with a decision for every record of the corpus, for the owner to
edit. An existing file stops it with nothing written. It publishes nothing and never signs as the
owner; whatever the corpus does not settle becomes a `reviewItems` entry, which keeps
`decisions:check` red until the owner corrects the decision and removes the entry.

- An entry the old site showed only with a password is left out with a question; an album of that kind is
  imported with one.
- An album with photos is imported, with the attachments the corpus lacks in `missingAttachments` and a
  question about them; an album without photos is excluded with a question.
- A published article is imported; an unfinished one and one whose format `postFormats` skips are
  excluded, and a private or scheduled one is excluded with a question. On a site of several locales an
  article whose text is not its own in each of them gets `translationAction: translate`.
- The page of a section root is excluded; another published page is imported with the question whether the new
  site needs it.
- A photo is imported when an imported album or document shows it.
- An `id` comes from the file name, for an album or a document from its slug, in Latin letters. A name that was
  not ASCII, or an ID already taken, gets a question. A Cyrillic letter inside a Latin word is read as the
  Latin letter it looks like.
- An attachment with the file name and frame size of an earlier one is proposed as its duplicate, with a
  question; the images are not compared, so look at both. The question names the description, caption or
  alt text of the later upload that the earlier one does not have, since only the earlier one is imported.
- An inline photo returns to its text at the start of the paragraph it stood before, as many words as
  make it unique. A photo with no such paragraph after it gets a question, and so does one that a text
  waiting for its translation shows too, or that the text shows twice by its duplicate. The watermark
  stays out. A photo the old text
  aligned right keeps that side. A gallery of random photos returns the same way, three photos at a
  time; the other galleries of a text are deferred with a question.

## `decisions:review` and `decisions:check`

`decisions:review` renders the owner review of the decision contract into
`<reportsDir>/content-review.md`. `decisions:check` validates the contract against the corpus and
fails on a key of `source.yaml` that `normalize` reads changed since the corpus was written, a
structural error, an open blocking item, or a review that no longer matches the contract.
Both run once the contract is written, before or after the first import, with the same result: they
never read the import's sidecar. A document may be `published` before it is imported, since the import
writes it; a published photo also needs its images with every required role in the active release, and
the error names the photo. That holds for the photos put back into a published page too, the About page
included. The category of every imported album must be one the site has.

`decisions:check` names at once every place of the contract `import` would stop on: an action and a
collection the import has no way for, an album photo that is neither imported nor a duplicate nor listed
as missing, a duplicate of an attachment that is not imported, a restored photo the document does not
show or whose anchor its text lacks, one photo at two anchors of a text, a published album whose cover is a draft, a draft photo restored into a published
document, a random gallery of a published document with too few published photos, an article marked `not-needed` without a text of its own. The import alone
checks the other files: the mapping of the legacy terms, the album categories, the translations and
the texts to publish. A check that passes also names the imported photos no
imported album or document shows, which stay after the owner excludes the document they came with. It warns on stderr, as `import` does, of the draft
photos a published album or a random gallery of a published document is built without; the exit code stays `0`. The
packet of `decisions:review` lists the restored photos, the duplicates and the missing
photos of a contract that has any.

The photos of a gallery are those the import shows: its attachments, else the photos of its folders,
else those of its tag. `documentMedia` and, when the contract has it, `aboutMedia` cover them all; a gallery that shows no photo
needs no entry.

## `translations:review`, `translations:check` and `translations:refresh-digest`

`translations:review` renders the owner review of `import-translations.yaml` into
`<reportsDir>/translation-review.md`. A translation whose source digest is stale is still rendered,
marked `stale` beside the changed source, and the command warns naming its key; any other
reconciliation error stops it. `translations:check` fails when the contract does not cover the
entities the decisions mark for translation exactly, carries a stale source digest, is approved
without the owner's provenance, or its review no longer matches it.

`translations:refresh-digest --key <key>` sets the source digest of one translation to its current
reference-locale source: the manual step of the errata loop of ADR-0011 once the text was corrected, or
confirmed, against the changed source. When the digest changes, an approved translation becomes a draft
(`status: draft`, `reviewedByOwner: false`) with its text and provenance as they were, and the import leaves its text
out until the owner approves it again. A current digest leaves the file alone.

## `errata:check`

It validates `<dataDir>/errata.yaml` against its schema and lists every wrong entry; a site without the
file has no correction yet and passes. The errata loop
of ADR-0011 is run by the `import-wp` skill, never by the core's `/translate` or `/fixcontent`, which
edit `src/content`: correct the reference-locale side of the corpus with the owner's consent, log the
correction here and run `errata:check`, read the stale keys `translations:check` names in the
`translations:review` packet, let the owner correct each translation in `import-translations.yaml`,
run `translations:refresh-digest --key <key>`, which returns it to draft, render `translations:review` again for
the owner to read and approve, and then run `translations:review` and `translations:check`. The import
and `translations:check` reject a stale digest and name its key until it is refreshed.

The correction reaches `src/content` by `import --bootstrap`, followed by `import --check`, which fails before
that import. The import runs only while no imported file is edited or missing; in working mode it refuses, and the
owner makes the same correction in `src/content` by hand or with the core's `/fixcontent` and `/translate`.

The digest covers the body alone. A correction of the `title` or the `excerpt` leaves it fresh, so no
check names the translation: after one, correct `title` and `excerpt` of the entry in
`import-translations.yaml` by hand, before the import. `translations:refresh-digest` leaves such an entry
approved, so return it to draft by hand as well (`status: draft`, `reviewedByOwner: false` in its `review`) until the
owner approves it again.

## `photos:list`

```sh
pnpm exec astrum-scena-migrate-wp photos:list [--fallback <dir>] [--root <dir>]
```

It adds an `open` row to the site's master registry `data/images/masters.jsonl` for each photo whose
decision is `import` and that has no row yet, in the order of the corpus; duplicates and excluded photos get
none. It needs the corpus and `content-decisions.yaml` alone, so it runs before the import as well as
after it. A row that is there already stays as it is, and with nothing to add the file is not written.

`--fallback <dir>`, or `IMAGES_FALLBACK_ROOT` in the environment or in the site's `.env`, is the
directory of the fallback copies, laid out as the WordPress uploads; the command fails without it. A new row
records in `fallback` the path of the photo's copy there, which the core's `astrum-scena photos identify`
gives the matching tool to compare. A photo without a copy gets a row without `fallback` and is named on stderr: put the file
under that path, delete the row and run the command again. A copy that is there and cannot be read stops the
command with nothing written.
