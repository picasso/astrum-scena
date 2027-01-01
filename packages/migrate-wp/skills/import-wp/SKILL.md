---
name: import-wp
description: "Explicit invocation only: /import-wp in Claude Code or $import-wp in Codex. Walk the WordPress migration phase of the site with the astrum-scena-migrate-wp commands: normalize the export, review and check the owner's decisions, import into src/content, keep the translations and errata current, then close the phase. Stops for the owner before the normalization, the import, a refreshed translation digest, an edit of the owner's data files and each step of the closure; never edits the owner's decisions, deletes migration data or closes the phase on its own."
---

# Import WP — the migration phase of a site, from the export to its closure

A site that starts from a WordPress export moves its content into `src/content` with the migration
package and its bin `astrum-scena-migrate-wp`. The phase has a fixed order: normalize the export,
decide what each entity becomes, import, keep the translations and errata current, close. This skill
reports where the site stands in that order, runs the next step after the owner's "yes" and stops.

## When to use

Only when the user explicitly invokes `/import-wp` in Claude Code or `$import-wp` in Codex, optionally
followed by a step name (`normalize`, `decide`, `import`, `translate`, `close`). Never trigger on
"import my blog". Without an argument the skill finds the current step itself.

## Shared safety

This skill inherits [`../astrum-scena-shared/safety.md`](../astrum-scena-shared/safety.md) and
[`AGENTS.md`](../../../AGENTS.md). The rules below narrow them for the migration.

## Core contract

- **The package is installed only for the phase.** The skill comes with the package and goes with it.
  Once `migration.closed: true` in `site.yaml` is resolved into `site.lock.yaml`, every
  `astrum-scena-migrate-wp` command fails without writing; the skill then only walks the owner through the closure.
  The lock decides: an edit of `site.yaml` alone closes nothing until `astrum-scena config resolve`.
  The one exception is an import interrupted before the closure: `import` then only rolls it back
  from `.cache/content-import` and still fails, and every other command names it.
- **The owner decides.** The decisions, the editorial, the taxonomy aliases, the translations and the
  errata in `<dataDir>` are the owner's. The skill renders the review packets, explains the checks
  and proposes an edit; it writes one of these files only after the owner's "yes" to that exact edit.
- **The commands do the work.** Every parse, check and import is a command of
  `pnpm exec astrum-scena-migrate-wp …` or `pnpm exec astrum-scena …` from the site root; never
  reimplement them and never edit the corpus, a report or `src/content` to make a check pass.
- **No workarounds in the site.** When a command lacks something the migration needs, or fails on data
  it should take, stop and describe it: the fix belongs to the package or the core, as an issue or a
  change there, and the site takes the release with it. Never patch the package, write a one-off script or
  bend the corpus.
- **The edited content wins.** Once the owner edits a file the import wrote, the site is in its
  working mode: `import --check` says so and stops comparing. Never re-import with `--bootstrap` over
  an edited `src/content`; the import refuses, and so does this skill.
- **Migration data stays.** `<dataDir>` and `<reportsDir>` stay in the repository after the phase as
  its record. Never delete them, not even at the closure.

## Workflow

### Phase 0 — Find the step without questions

Read the `migration:` section of the resolved `site.lock.yaml` (`dataDir`, `reportsDir`, `closed`;
`site.yaml` may leave the paths at their defaults, and a `closed: true` there acts only once
`config resolve` writes it into the lock) and what exists
under `<dataDir>`: the corpus in `legacy/normalized/`, `source.yaml`, the decisions, the translations,
the errata and the import's ownership sidecar. Run `pnpm exec astrum-scena-migrate-wp --help` to
confirm the package is installed. Report the step the site is at and the next one, then stop for the
owner's choice.

A site without the `migration:` section has no migration: say that the owner adds `migration:` to
`site.yaml` and runs `pnpm exec astrum-scena config resolve` first.

Before the first run on the site, propose a trial: a temporary copy of the site outside the repository,
without its git history, where `normalize`, `decisions:draft`, `import`, `astrum-scena check` and the
build run to the end. When a decision is `translate`, `import` stops until `import-translations.yaml` has an
entry for it, a draft at least, so the trial writes those entries before `import`. Its answers to the open
items are throwaway. Report what the export holds and what
the package lacks; only then start on the site itself. The copy and the export hold personal data, so
the owner deletes them afterwards.

### Phase 1 — Normalize the export

The owner names the SQL zip and the WXR export; `<dataDir>/source.yaml` must exist first. After a
"yes", run:

```sh
pnpm exec astrum-scena-migrate-wp normalize --sql-zip <zip> --wxr <xml>
```

with `--table-prefix <prefix>` for a dump whose tables have another prefix. Summarize the inventory
and quality reports in `<reportsDir>`: missing translations, broken gallery links, skipped pages. A
second run over an existing corpus needs `--bootstrap`, which re-creates it and drops the owner's
edits to the corpus: ask for it by name and never add it on your own.

The corpus records the keys of `source.yaml` it was normalized with: `language`, `media`, `roots`,
`skipPages`, `tablePrefix` and `taxonomies`. A later edit of one fails `decisions:check` and `import`,
which name the keys: tell the owner, who either reverts the edit or asks for `normalize --bootstrap`.
`anchors`, `placeholderMarkers` and `postFormats` may change at any time without it. Relative paths of
every option resolve from the current directory.

### Phase 2 — Decide

Without `content-decisions.yaml` in `<dataDir>`, draft it after a "yes"; the command refuses to replace
an existing one:

```sh
pnpm exec astrum-scena-migrate-wp decisions:draft
```

The draft decides only what the corpus settles. Go through its `reviewItems` with the owner, a group at
a time: the photos proposed as duplicates, the IDs made from non-ASCII names, the pages, the photos and
galleries of the texts. The owner corrects the decision and removes the item; an agent does it only on
a "yes". Then render and check the contract and the editorial, whose files are needed only when they hold
something:

```sh
pnpm exec astrum-scena-migrate-wp decisions:review
pnpm exec astrum-scena-migrate-wp decisions:check
```

Both run before the first import too and list every contract error `import` would stop on. A document may
be `published` already; a photo only once its images are in the active release, so until then it stays a draft. A published album may hold
draft photos: both commands that read the decisions, `decisions:check` and `import`, name them in a `WARN`, which you pass on
to the owner; its cover may not be one. The
galleries in `documentMedia` and `aboutMedia` include the photos shown from folders and by tag. The
owner sets `extraMasters.count`, the number of masters without a photo; no command checks it.

Explain each failure of `decisions:check` with the entity it names and the choice it needs. An open
blocking item is a question for the owner, never a default the skill picks. When the check passes and
names imported photos that nothing imported shows, ask the owner whether to exclude them.

### Phase 3 — Import

After the owner's "yes", run the import:

```sh
pnpm exec astrum-scena-migrate-wp import
```

It checks the inputs and the whole candidate before it writes, so it needs no check first. A later
import, after the owner changed a decision or the corpus, takes `--bootstrap`: it writes only while no
imported file is edited, adds the files of the new decisions and removes those no decision imports any
more, naming them. Do not run `import --check` between a changed decision and that import: it compares
`src/content` with the decisions, so it fails until the import has run. After the import it confirms that
`src/content` is what the import wrote:

```sh
pnpm exec astrum-scena-migrate-wp import --check
```

While the owner does not edit the content by hand yet, propose `strictImport: true` in the `migration:`
section of `site.yaml`, then `astrum-scena config resolve`: the check then fails on an edited or missing
file, naming each, and the site's CI runs it. The owner removes the key when hand editing starts.

Then run `pnpm exec astrum-scena check` and report the import report in `<reportsDir>`: stripped
embeds, skipped post formats, missing media, restored photos and duplicates. Its gate `migration-data`
names each line of the migration data with an email address, which must go before a commit. Photos are published only with a registered
master and an active release. After a "yes", list the imported photos in the master registry; the
command needs the decisions, the corpus and the directory of the copies but not the import, so it may also run before it:

```sh
pnpm exec astrum-scena-migrate-wp photos:list
```

It takes the directory of the fallback copies, the files of the WordPress uploads, from `--fallback <dir>` or from
`IMAGES_FALLBACK_ROOT` in `.env`, and never changes a row that is there. Name to the owner each photo it
lists without a copy. Then the photos get their masters, in this order:

1. the owner runs `pnpm exec astrum-scena photos identify` in their own terminal: the matching tool opens a
   page that waits for their decisions, maybe for hours. It needs `IMAGES_MASTERS_ROOT`,
   `IMAGES_FALLBACK_ROOT` and `IMAGES_IDENTIFY_ROOT` in `.env`, and may run before the import too;
2. after the import, `/process-images` cuts, checks and activates the release. A photo decided `later` is cut
   from its fallback copy, as a temporary photo. Its colour-mode phase (`images colormode`) waits until no
   import follows, after the last `import --bootstrap` and `import --check` of step 3: it writes `colorMode`
   into the imported photo files, which counts as hand editing, and `import --bootstrap` then refuses;
3. the owner publishes the photos in the decisions: `publicationIntent: published` with an owner `provenance`
   (`source: image-activation`) and a `publicationStage` that is no longer `awaiting-images`, and sets
   `activationDate` in `publication-input.yaml` for the photos without a date. Run `decisions:review` and
   `decisions:check`, then, after a "yes", `import --bootstrap` and `import --check` again. A photo that is not ready stays a draft and holds up no album, unless it is
   the cover.

`pnpm exec astrum-scena photos pending` lists the photos that still wait.

### Phase 4 — Translations and errata

Keep the import-only translations and the corrections of the corpus current:

```sh
pnpm exec astrum-scena-migrate-wp translations:review
pnpm exec astrum-scena-migrate-wp translations:check
pnpm exec astrum-scena-migrate-wp errata:check
```

This skill runs the errata loop of the corpus; the core's `/translate` and `/fixcontent` edit
`src/content` and take no part in it before its last step. The owner writes the translations, this skill starts no
translation agent:

1. with the owner's consent, edit the reference-locale side of the field in
   `<dataDir>/legacy/normalized/*.jsonl` and show the changed passage for approval;
2. add the entry to `<dataDir>/errata.yaml` and run `errata:check`;
3. run `translations:check` and name the keys it reports stale, then run `translations:review`: it
   renders the packet over a stale digest, marks those translations `stale` and warns, so the owner
   reads the old translation next to the corrected source. A correction of `title` or `excerpt` has
   no stale key, since the digest covers the body only, so name that translation to the owner
   yourself;
4. the owner (or an agent at the owner's request) corrects the translation in
   `<dataDir>/import-translations.yaml`; when the owner confirms the existing text already matches
   the correction, it stays as it is;
5. only then, for each stale key, run
   `pnpm exec astrum-scena-migrate-wp translations:refresh-digest --key <key>`: the translation becomes a
   draft, whose text the import leaves out. A translation whose `title` or `excerpt` alone was concerned has a
   current digest, and the command leaves it approved: with the owner's consent return it to draft by hand,
   `status: draft` and `reviewedByOwner: false` in its `review`, until the owner approves it again;
6. run `translations:review` again; the owner reads the translation in the packet, confirms it and sets its
   approval themselves. Then run `translations:review` and `translations:check`;
7. apply the correction to `src/content`. While no imported file is edited, run, after the owner's "yes",
   `pnpm exec astrum-scena-migrate-wp import --bootstrap` and then `import --check`, which fails before that
   import, since `src/content` does not have the correction yet. In working mode never re-import, and
   `import --bootstrap` refuses to: the owner makes the same correction in `src/content` by hand or with the
   core's `/fixcontent` and `/translate`.

`translations:check` and `import` keep failing on a stale digest until step 5.

### Phase 5 — Close the phase

When the content lives in `src/content` and the owner works on it directly, propose the closure as one
plan and wait for the "yes":

1. run `pnpm exec astrum-scena-migrate-wp import --check`: it fails while an interrupted import
   transaction is left in `.cache/content-import`. Only when the failure names that transaction (its
   lock or journal) run `import`, which rolls it back first; any other failure is fixed where the
   check points, never by running `import`, which would publish. Repeat the check until it passes;
2. remove `strictImport` from the `migration:` section of `site.yaml` if it is there, set `closed: true` in it and run
   `pnpm exec astrum-scena config resolve`: the phase is closed only once the lock says so;
3. the owner removes the migration package from the site's dependencies with the package manager;
4. remove this skill's directory `import-wp` from `.agents/skills/` and `.claude/skills/`;
5. run `pnpm exec astrum-scena check`: it fails while the package or the skill is still there, naming
   each, and passes once both are gone.

Keep `<dataDir>` and `<reportsDir>`. Propose a commit message for the closure; never commit.
