# Migrating a WordPress site

A site that starts from a WordPress export moves its content over with a second package,
`@picasso-ai/astrum-scena-migrate-wp`, and its bin `astrum-scena-migrate-wp`. The core never imports
it: the package reaches the core only through the entry point `@picasso-ai/astrum-scena/migration`,
and a site without a migration never installs it. Its reference describes each file it reads and
writes: <https://github.com/picasso/astrum-scena/blob/main/packages/migrate-wp/docs/reference.md>. Every
command and option is in the [reference](reference/migrate-wp-cli.md).

## When to install it

Migration is a phase of a site, not part of its life. Install the package when the phase starts, at
the exact version of the core, since both are released together under one version:

```sh
pnpm add --save-exact @picasso-ai/astrum-scena-migrate-wp@<core-version>
```

Then run `astrum-scena install`: besides the core's skills it installs the package's skill
`/import-wp` ([content skills](skills.md#import-wp)) into `.agents/skills/` and `.claude/skills/`,
with the package's version stamp. The core finds the package by the field `astrum-scena` of its
`package.json`, `{ "skills": "skills", "phase": "migration" }`, not by its name. The gate `skills`
checks the installed copy of the skill like the core's, and the gate `core-version` fails while the
package's version differs from the core's, naming both.

Remove it once the content lives in `src/content` and the site is in its working mode (below), by
closing the phase ([closing the phase](#closing-the-phase)). The package ships compiled JavaScript,
so it needs no build step; its peers are the core, `astro` and `prettier`, which a site already has.

## The `migration:` section

The package reads where the migration data lives from the `migration:` section of `site.yaml`,
through the resolved `site.lock.yaml`:

```yaml
migration:
    dataDir: migration/data
    reportsDir: docs/migration
```

- `dataDir` holds what the owner keeps and the import reads: the normalized legacy corpus in
  `legacy/normalized/`, the decision contract, the editorial, the taxonomy aliases, the translations,
  the errata and the import's ownership sidecar;
- `reportsDir` receives the reports and the review packets the commands write.

Both are paths relative to the site root and default to the values above
([`migration`](reference/site-yaml.md#migration)). A site without the section has no migration:
every command that reads migration data fails and names `migration:`. After adding the section, run
`astrum-scena config resolve`.

## The migration source config

What the package knows of the WordPress source of one site lives in `<dataDir>/source.yaml`, not in
its code. Every command that reads the source checks it against the site's config first, so a wrong
config fails before the export is read. The schema, a strict one whose unknown key fails with its
path:

| Key                          | What it holds                                                                  | Left out                              |
| ---------------------------- | ------------------------------------------------------------------------------ | ------------------------------------- |
| `version`                    | `1`                                                                            | required                              |
| `tablePrefix`                | the table prefix of the dump; `normalize --table-prefix` overrides it          | `wp_`                                 |
| `language.adapter`           | `qtranslate` (markup, two or more site locales) or `monolingual` (one locale)  | required                              |
| `roots.albums[]`             | `{ page, category? }`: a page whose child pages are albums, and their category | no albums                             |
| `roots.articles[]`           | `{ page }`: a page whose child pages are articles, besides the posts           | the posts only                        |
| `skipPages`                  | slugs of pages left out of the corpus, listed in the quality report            | none                                  |
| `taxonomies.tags`, `.places` | the WordPress taxonomies whose terms are tags and places                       | none read                             |
| `taxonomies.dimensions`      | a WordPress taxonomy per dimension of the site; its term slug is the value     | no dimensions                         |
| `media`                      | `{ adapter, taxonomy?, privatePattern?, inheritPrivacy? }`: the media library  | no folder membership, nothing private |
| `postFormats`                | `article` or `skip` for each post format but `standard`                        | any other format fails the import     |
| `anchors`                    | `watermark`, `dynamicAlbum`, `about`: legacy ids the decisions are checked by  | not checked                           |
| `placeholderMarkers`         | texts of unfinished copy, searched before publishing besides the generic ones  | the generic ones only                 |

```yaml
version: 1
language: { adapter: qtranslate }
roots: { albums: [{ page: portfolio, category: journeys }], articles: [{ page: articles }] }
taxonomies: { tags: [post_tag], places: [location], dimensions: { events: competition } }
media: { adapter: zu-media, taxonomy: wpmf-category, privatePattern: _private }
postFormats: { video: article }
anchors: { watermark: 'wp:attachment:1', dynamicAlbum: 'wp:album:2', about: 'wp:page:3' }
```

The corpus holds one value per site locale in every text field, and the reference locale
(`content.referenceLocale`) is the source of the translations: an empty qTranslate block takes the
reference text and is listed as a missing translation. A site of one locale has no translations at
all. A root category must be a category of the site, a dimension one of
`content.taxonomy.dimensions`, and a term slug of a dimension taxonomy a value of its dictionary; the
import fails on another and names the photo and the slug.

`media.adapter` is the media library plugin, `zu-media` or `wp-media-folder`; it knows the folder
taxonomy of the plugin (`zumedia-folders`, `wpmf-category`), which `media.taxonomy` overrides. A
gallery links its folders by `albums`, `ids="folder:N"`, `randset` or `wpmf_folder_id`, and a gallery
without attachment IDs shows the photos of its folders; `randset="true"`, a gallery of
random photos, returns to its text as a `<Gallery>` that draws at random once `documentMedia` names it
in `randomGalleries`, and is listed in the import report otherwise; one that names no folder, photo or tag
draws from the photos of every folder that is not private. A folder is private by `privatePattern` on its name or, for `zu-media`, by its
termmeta `lock`; `inheritPrivacy: true` makes the folders under it private too, and the photos of a
private folder are imported unlisted. The corpus keeps each article's post format: a format
`postFormats` skips is left out and listed in the import report, one it does not name fails the
import, and a `video` post becomes an article whose embeds stay links, listed for review. The quality
and import reports list missing gallery attachments and folders, and the import report every embed it
strips.

## The steps

Each command takes `--root <dir>`, the site root, the current directory by default.

Begin with a trial run: copy the site into a temporary directory outside the repository, with the
export and without its git history, and go through steps 1, 2 and 4 there with the drafted decisions,
then `astrum-scena check` and the build. On a site of several locales step 3 comes before step 4: while
a decision is `translate`, the import stops without an entry for it in `import-translations.yaml`, and a
draft entry is enough. The trial shows what the export holds and what the core or the
package lacks before anything is written into the site. What it lacks is fixed there, not worked around
in the site: open an issue in the core's repository, or make the change if you maintain it, and upgrade the site before the real
run. Delete the copy afterwards, since the export holds personal data.

The gate `astrum-scena check migration-data` fails while a file of `dataDir` or `reportsDir` holds an
email address, which would stay in the git history, and names the file and the line. Remove the address from the
corpus, or from the source before `normalize --bootstrap`.

1. **Normalize.** `astrum-scena-migrate-wp normalize --sql-zip <zip> --wxr <xml>` parses the SQL
   dump and the WXR export into the corpus in `<dataDir>/legacy/normalized/` and writes the
   inventory and quality reports into `<reportsDir>`. The corpus is edited by hand from then on, so
   a second run refuses to overwrite it without `--bootstrap`. A dump whose tables have a prefix
   other than `wp_` needs `tablePrefix` in the source config or `--table-prefix <prefix>`; a dump
   without rows of `<prefix>posts` or cut inside an `INSERT` fails without writing.
2. **Decide.** `decisions:draft` writes `content-decisions.yaml` in `<dataDir>` over the whole corpus,
   with a `reviewItems` entry wherever the owner has to choose; the owner edits it: what each WordPress
   entity becomes, its publication intent and translation, the photos put back into a text
   ([keys and example](https://github.com/picasso/astrum-scena/blob/main/packages/migrate-wp/docs/reference.md#content-decisionsyaml)). `decisions:review` renders the review packet and
   `decisions:check` fails on a structural error, an open blocking item or a stale packet. It runs before
   the first import too and finds the same contract errors as `import`; a published photo needs its
   images in the active release, while drafts need neither a master nor a release of their own. The editorial
   is written the same way, each file only when there is something to put in it: the albums' categories in
   [`album-editorial.yaml`](https://github.com/picasso/astrum-scena/blob/main/packages/migrate-wp/docs/reference.md#album-editorialyaml), the photos' capture dates and places in
   [`photo-editorial.yaml`](https://github.com/picasso/astrum-scena/blob/main/packages/migrate-wp/docs/reference.md#photo-editorialyaml), the legacy terms' mapping in
   [`taxonomy-aliases.yaml`](https://github.com/picasso/astrum-scena/blob/main/packages/migrate-wp/docs/reference.md#taxonomy-aliasesyaml) and the published album's text in
   [`publication-input.yaml`](https://github.com/picasso/astrum-scena/blob/main/packages/migrate-wp/docs/reference.md#publication-inputyaml).
3. **Translate and correct.** The translations the import applies from the reference locale live in
   [`import-translations.yaml`](https://github.com/picasso/astrum-scena/blob/main/packages/migrate-wp/docs/reference.md#import-translationsyaml), each with the digest of its reference
   source; `translations:review` and `translations:check` keep them and their packet current. The
   `import-wp` skill runs the errata loop: a correction to the corpus, made with the owner's consent,
   is logged in [`errata.yaml`](https://github.com/picasso/astrum-scena/blob/main/packages/migrate-wp/docs/reference.md#erratayaml) (`errata:check`, which the shared CI
   workflow runs while the migration is open); `translations:review` still renders
   a translation whose digest went stale, marked `stale`, and the owner corrects it in
   `import-translations.yaml`; `translations:refresh-digest --key <key>` then returns it to draft, the owner
   approves it again, and `translations:review` and `translations:check` run. The digest covers the body alone, so an
   entry whose `title` or `excerpt` was corrected is returned to draft by hand. The import and
   `translations:check` reject a stale digest and name its key. Once the content is imported, `import --bootstrap` and
   then `import --check` apply the correction while no imported file is edited; in working mode nothing is
   re-imported, and the owner corrects `src/content` by hand or with the core's `/fixcontent` and `/translate`.
4. **Import.** `astrum-scena-migrate-wp import` builds the content from the corpus and the data,
   checks it against the site's schemas and writes `src/content` with the ownership sidecar. The
   first run bootstraps; a later one writes only with `--bootstrap`, and never over a file edited
   since. A changed decision may add, rename or remove files: the import removes the files no decision
   imports any more, names them, and only while none of the imported files is edited. `import --check`
   writes nothing.
5. **Find the masters.** `photos:list` adds an `open` row to the master registry
   `data/images/masters.jsonl` for each imported photo without one, with the path of its copy in the directory of
   the fallback copies (`--fallback <dir>` or `IMAGES_FALLBACK_ROOT`); it needs the decisions, the corpus and that directory but not the import, so it may run before step 4.
   `astrum-scena photos identify` then finds the masters and writes them into the registry
   ([finding the masters](photo-identify.md#during-a-migration)). After the import the owner cuts the
   derivatives with `astrum-scena images build` and activates them. A photo is published only with its images
   in the active release, so the import runs again with `--bootstrap` after that. `astrum-scena images colormode`, a phase of `/process-images`, waits until no import follows, after the last `import --bootstrap` and `import --check`: it writes `colorMode` into the imported photo files, and the import refuses to run over an edited file. A photo whose master is still to be
   made can be decided `later` and published from its fallback copy, and one without either stays a draft: a
   published album is imported and built without it, and only its cover has to be published.

## The working mode

While the migration runs, the corpus is the source and `src/content` its projection:
`import --check` compares them byte for byte and fails on drift. Once the owner edits a file the
import wrote, the site is in its working mode: `src/content` is the one source, `import --check`
says so and passes without comparing, and a translation is tracked by the core's
`translatedFromDigest` marker instead of the import's digest. From then on the site edits its content
directly; the migration data stays in the repository as a record, and the phase can be closed.

### Keep the import untouched

Before the first hand edit there is no reason for an imported file to differ from what the import wrote,
and a difference is a mistake that the working mode would hide. `strictImport` makes it a failure:

```yaml
migration:
    dataDir: migration/data
    reportsDir: docs/migration
    strictImport: true
```

After `astrum-scena config resolve`, `import --check` fails on every edited or missing file and names
each, and the shared CI workflow runs it on every pull request, so the corpus and the data of the
migration have to be in the repository. A correction goes into the corpus or the decisions, and
`import --bootstrap` writes it. Remove the key, and resolve the lock, on the day the hand editing starts.

## Closing the phase

The phase ends with a flag in `site.yaml`, which makes the gates require that the package and its
skill are gone and stops the package from writing. The lock decides, as for every key: the flag acts
once `astrum-scena config resolve` writes it into `site.lock.yaml`, and the messages of the gates and
of the package name the lock and that step.

1. Check that no import was left half done:

    ```sh
    pnpm exec astrum-scena-migrate-wp import --check
    ```

    It fails while an interrupted import transaction, its journal or lock, is left in
    `.cache/content-import`. Only when the failure names that transaction, run `import`: it rolls the
    transaction back before anything else. Any other failure (an input, the ownership sidecar, a
    drifted projection) is fixed where the check points, never by running `import`, which would
    publish. Repeat the check until it passes.

2. Set `closed: true` in the section, remove `strictImport` if it is still there, and resolve the lock:

    ```yaml
    migration:
        dataDir: migration/data
        reportsDir: docs/migration
        closed: true
    ```

    ```sh
    pnpm exec astrum-scena config resolve
    ```

    From then on every command of `astrum-scena-migrate-wp` but `--help` fails before writing
    anything, saying the phase is closed, so the import cannot overwrite the edited `src/content`. An
    import interrupted before the closure keeps its rollback: `import` then only restores the files
    from the transaction's backups and fails, and every other command names the transaction.

3. Remove the package, `pnpm remove @picasso-ai/astrum-scena-migrate-wp`, and the skill's directory
   `import-wp` from `.agents/skills/` and `.claude/skills/`. Until then `astrum-scena check` fails:
   the gate `core-version` names the package still installed, the gate `skills` each `import-wp`
   directory that carries the install stamp while no installed package ships it, and
   `astrum-scena install` refuses to run while the package is installed. The version of the package
   is no longer compared with the core's.

4. Run `astrum-scena check`: with both gone it passes.

`dataDir` and `reportsDir` stay in the section and their directories in the repository: the corpus,
the decisions, the errata and the reports are the record of the migration. What the living site reads
(the master registry `data/images/masters.jsonl`, the fact-check ledger `data/factcheck/`) belongs to
the core: the package reads the registry only through the core's entry point and writes neither, so
both keep working without it.
