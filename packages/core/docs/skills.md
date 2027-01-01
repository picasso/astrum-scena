# Content skills

The core ships content skills: agent workflows for the operations on a site that are hard or risky to
do by hand. `astrum-scena install` puts them into the site with the core's version stamp
([skills and presets](tooling.md#skills-and-presets)), and every one of them works the same way:

- it runs only when invoked by name: `/name` in Claude Code, `$name` in Codex. A request in plain
  words never starts it;
- it reports the state first, proposes a plan and changes files only after the owner's explicit
  "yes"; the one exception is the service writes a skill's section names, such as the fact-check
  ledger and the research scratch file `/factcheck` writes, which never accept anything;
- every check and every derived file goes through the `astrum-scena` bin of the installed core, run
  as `pnpm exec astrum-scena …` from the site root; the skill orchestrates, the logic lives in the
  core;
- it never commits, pushes, deploys, sets `status: published` on its own, accepts a translation or a
  fact-check finding, or writes to a bucket without a checkpoint of its own; it proposes a commit
  message and leaves the changes in the working tree.

A package that extends the core ships skills of its own the same way: the migration package brings
`/import-wp`, which `astrum-scena install` puts beside the core's skills with the package's version
stamp while the site depends on it ([migration](migration.md#closing-the-phase)). It calls the
package's bin `astrum-scena-migrate-wp` besides the core's.

These rules live once, in `astrum-scena-shared`, which every skill links instead of repeating them.
It is not a skill to invoke, so it has no section below. A skill reads a document of the site, such
as a voice guide for translations, an editorial policy or a catalog of frontend traps, only when the
site's `AGENTS.md` names it outside the block the core manages.

The section of each skill below lists the commands of the bin its files name, the catalogs it reads
included; the [commands reference](reference/cli.md) describes each of them.

The examples use the demo: its reference locale is `en`, its other locale `ru`, and its article
`reading-the-light` lives in `src/content/articles/reading-the-light.en.mdx` and
`reading-the-light.ru.mdx`.

## The main rule

Ordinary content is edited by hand in `src/content`: a typo, a rewritten paragraph, a replaced link,
a new title or excerpt are quicker in the file itself. The skills come after the edit, or for what a
person does badly by hand: checking the structure and the relations of the content, keeping the
locales of a document in step, translating, checking facts and links, preparing and publishing
images, creating an album, auditing the frontend.

The owner does not run the gates by hand. After an edit, `/validate` finds the changed files itself,
runs every check and explains the problems in plain words.

## Everyday work

### An edit of a text

1. Edit and save the file, for example `src/content/articles/reading-the-light.en.mdx`.
2. If the document has a translation, decide whether the edit changes its meaning.
3. Run `/validate`.
4. If the translation needs the change too, run `/translate reading-the-light`, or make a small
   mechanical edit in `reading-the-light.ru.mdx` by hand.
5. Run `/validate` again: with no errors it lists the documents whose translation becomes up to date
   and asks one question; a "yes" records their translation markers and builds the site.

A structural change of an MDX document, such as a `<Gallery/>` added to one locale, is brought to the
others by `/sync-mdx reading-the-light`, which moves blocks and never touches the prose.

### Finishing a piece of work

1. Run `/validate` and read what it found.
2. Fix the editorial problems by hand and run `/validate` again if you changed anything.
3. Confirm the result and the build with one answer.
4. Review the changes, then allow the commit and, separately, the push.

The site's CI runs the gates again before it deploys, and a red gate stops the deploy until it is
fixed. A job whose secrets are missing skips with a notice instead of failing, so on a site with a
bucket the live check of the images runs only while its secrets are set
([CI secrets and variables](infrastructure.md#ci-secrets-and-variables)).

### Which skill to run

| What is needed                                                         | What to run                         |
| ---------------------------------------------------------------------- | ----------------------------------- |
| Check hand edits, confirm translations, build, publish draft documents | `/validate`                         |
| Translate a document into another locale with independent reviews      | `/translate <key>`                  |
| Bring the MDX blocks of a document's locales into line                 | `/sync-mdx <key>`                   |
| A targeted correction a person would rather not make in every locale   | `/fixcontent`                       |
| Check the external claims and links of a document                      | `/factcheck [<key>\|all]`           |
| Apply the fact-check findings the owner accepted                       | `/factcheck-apply`                  |
| A new album from local masters                                         | `/add-album [<album-id>]`           |
| Build, check, publish and activate the derivatives of the photos       | `/process-images [<photo-ids>]`     |
| Audit the changed frontend against the rules and the known traps       | `/front-audit [routes\|components]` |
| Walk the WordPress migration, while its package is installed           | `/import-wp [<step>]`               |

## The translation status

The page `/status/` of the core shows a snapshot of the content at the last build, not the state of
the live site or of the image bucket. For each document it shows two separate things:

- **Status**: `Published` or `Draft`;
- the translation column, named after the other locales (`RU translation` in the demo): one value per
  document, the first of its translations, in the order of the site's locales, that is not up to
  date, or `Up to date` when none is:
    - **Up to date**: the owner confirmed the translation, and the reference-locale text has not
      changed since;
    - **Outdated**: the reference-locale text changed after the last confirmation;
    - **Unverified**: the translation has no marker yet, so nothing says which reference text it was
      made from.

A draft not yet translated into every locale shows an empty translation cell; a published document
missing a locale fails the build.

The marker is `translatedFromDigest` of the translation file, the digest of the reference-locale body
it was confirmed against; the end notes of a fact-check are left out of the digest. `/validate` and
`/translate` write it with `content translation-marker confirm`, never by hand. `Outdated` and
`Unverified` do not mean the translation is wrong: they ask the owner to compare the pair, update the
translation if needed and confirm it. Published documents show their freshness too. A site with one
locale has no translation column. The result of every translation of every locale is printed by
[`content translation-marker check`](reference/cli.md#content-translation-marker-check).

The page is not in the sitemap and asks search engines not to index it, but anyone with its URL can
open it, and its table lists the titles of draft documents too.

Astro reads the content when the dev server starts, so after a skill writes markers or a status, a
running dev server and its `/status/` may show stale data until it restarts; `/validate` warns about
it.

## /validate

**Purpose.** Checks the content the owner edited by hand, explains the failures and the translation
freshness, records the translation markers the owner confirms and builds the site. Afterwards it may
publish the drafts the owner selects. It never rewrites authored text: an error is reported, not
fixed.

**When to run.** After every hand edit of `src/content` and before finishing a piece of work:
`/validate` discovers the changed files from Git, `/validate reading-the-light` narrows it to one
document.

**Where it stops for the owner.** It runs every read-only check first, then stops: on a failed check
or on a translation whose reference text changed while the translation did not (the next step is an
edit of the translation or `/translate`). When everything is green it asks one question, the
confirmation of the listed translations and the build; the confirmation of a document covers every one
of its translations, so a document with one unresolved translation is not offered at all. After the
build it offers the publishable draft documents as a choice; a selected document gets
`status: published` in every locale and, for an article without `publishedAt`, today's date on its
reference-locale file only, then the checks and the build run again.

**Commands.**

- `astrum-scena check`
- `astrum-scena check content`
- `astrum-scena content translation-marker check`
- `astrum-scena content translation-marker confirm`

## /translate

**Purpose.** Translates one document of the reference locale into another locale of the site in the
author's voice, writes it straight into the translation file and has it reviewed twice by the
`translation-reviewer` agent on models other than the `translator`'s. A missing model choice is
reported as reduced diversity, a review that cannot run as skipped.

**When to run.** For a new translation, or when the reference text changed in meaning:
`/translate reading-the-light`. Without an argument it takes the first document whose translation is
missing, empty or not up to date. On a site with more than one other locale it asks for the target
locale when the argument does not give it. Photo and album texts and the UI dictionaries are out of its scope.

**Where it stops for the owner.** Before writing, it names the translation file and waits for a
"yes". After the reviews it presents a two-column reading file under `.cache/translate/`, the table of
the reviewers' findings and their verdicts, and stops for the approval of the document. Only then does
it record the marker, check and build; the marker covers every translation of the document, so when
another of them is not up to date it tells the owner and leaves the marker to `/validate`; without approval the draft stays in the working tree and is
restored only on the owner's "yes". When the site names a voice guide, a lesson for it is written
only after the owner agrees.

**Commands.**

- `astrum-scena check content`
- `astrum-scena content translation-marker check`
- `astrum-scena content translation-marker confirm`

## /sync-mdx

**Purpose.** Compares the MDX block structure (components and directives) of the locales of one
document and inserts or moves the missing blocks in the lagging locale. It never copies or translates
prose and never syncs the props of blocks already in place; an inserted block gets the props of its
source and a placeholder body for the author.

**When to run.** After a block was added, moved or wrapped in one locale of an `.mdx` document:
`/sync-mdx reading-the-light`.

**Where it stops for the owner.** It shows the structural diff and asks which locale leads, then lists
the exact edits and waits for a "yes". Two different blocks in one slot are reported as an author
error, and a block present only in a lagging locale is never removed: both are left to the owner.

**Commands.**

- `astrum-scena check content`

## /fixcontent

**Purpose.** Applies one targeted correction to the reference-locale file of a document (a typo, a
deletion, a link or name replacement, an excerpt) and, when it is mechanical, the same change in each
translation. It never writes new prose in a translation and never touches the translation marker: a translation that had a marker shows as
`Outdated` once the reference body changed, one without a marker stays `Unverified`, and an edit of
the excerpt alone leaves the freshness as it was.

**When to run.** For a correction that must reach every locale the same way, such as one accepted
fact-check fix. A plain typo is quicker by hand; a change of meaning or a new end note is
`/translate`, and a structural MDX change is `/sync-mdx`.

**Where it stops for the owner.** Before any edit it shows the before → after, the kind of change and
its effect on each translation, and waits for approval. A substantive change stops it with a pointer
to `/translate`.

**Commands.**

- `astrum-scena check content`

## /factcheck

**Purpose.** Has the `factcheck-researcher` agent verify the external claims of a reference-locale
document (URLs, companies, products) on the web, cross-checks the findings with the
`factcheck-reviewer` agent on another model (reported as reduced diversity when the host cannot give
the reviewer a model of its own), and records them in the fact-check ledger
`data/factcheck/ledger.yaml` with its review packet `data/factcheck/review.md`. It proposes; it never
edits the content.

**When to run.** For a document whose links and facts may have aged: `/factcheck reading-the-light`.
Without an argument it takes the first document not yet researched; `/factcheck all` researches every
such document. A document whose reference text changed since its research is due again.

**Where it stops for the owner.** The ledger writes of the research run without a separate "yes";
none of them accepts a finding. At the end it presents the findings and stops: the owner decides each
one (`accepted`, `rejected`, `deferred` or left `open`), and the skill records only those decisions.
Applying a fix is another skill.

**Commands.**

- `astrum-scena check factcheck`
- `astrum-scena content factcheck decide`
- `astrum-scena content factcheck extract`
- `astrum-scena content factcheck merge`
- `astrum-scena content factcheck researched`
- `astrum-scena content factcheck review`

## /factcheck-apply

**Purpose.** Applies the findings the owner accepted in `/factcheck` in batch: link fixes and renames
in place in every locale, then one region of end notes per document, written in the reference locale
and translated by the `translator` and `translation-reviewer` agents. It works from the plan the core
prints, so a run that stopped half-way is safe to repeat, and notes of findings no longer accepted are
removed.

**When to run.** After the owner decided the findings of one or more documents: `/factcheck-apply`.

**Where it stops for the owner.** Three approvals: the fixes in place with their before → after, the
end notes in the reference locale, then their translations. A rename whose form in a translation is
not the reference spelling waits for the owner's form. A document the plan cannot place an edit in is
reported and left out.

**Commands.**

- `astrum-scena check content`
- `astrum-scena content factcheck apply-plan`

## /add-album

**Purpose.** Creates a complete album from local masters: the rows of the master registry
`data/images/masters.jsonl`, the photo records with their ids, the new places, tags and dimension
values, the derivatives through `/process-images`, and the album record. Every authored value
(titles, descriptions, category, cover, order) is the owner's, and everything stays `draft`.

**When to run.** For a new album: `/add-album winter-coast`. The masters live outside the site, under
`IMAGES_MASTERS_ROOT` ([image pipeline](content.md#photos-and-the-image-pipeline)). Photos the site has
already and whose masters are not known go through [`photos identify`](photo-identify.md) instead.

**Where it stops for the owner.** Every write is a checkpoint of its own: the registry rows, the photo
records, each new place or tag, the album record. It stops on bytes already registered, on a master
with no file of the same bytes under the masters root, and on a photo id no suffix frees. Files of one
name and several copies of a master are no obstacle: a master is found by its sha256. The image pipeline
brings its own checkpoints.

**Commands.**

- `astrum-scena check`
- `astrum-scena check content`

## /process-images

**Purpose.** Runs the image pipeline of the core under one release id: builds the derivatives of the
photos, writes the colour mode of each photo record that has none, checks the release offline, publishes it to the bucket and activates
it. The default run stops at the local build and the offline checks.

**When to run.** When the photo records exist and their masters are registered, for example after
`/add-album` or a changed master: `/process-images`, or `/process-images snow-oak,aspen-light` for a
trial build of a few photos. A release meant for activation is built for every photo; the unchanged
ones are taken from the active release, and a photo without a master is named and holds up no other. An existing
`colorMode` is kept as authored, so after a master changed the owner deletes the field for it to be
detected again.

**Where it stops for the owner.** The plan with the release id waits for a "yes" before the build.
The upload (`images sync` without `--dry-run`) and the activation are separate checkpoints, each with
its impact and rollback; on a site that serves its images itself, the copy into `public/` is the
checkpoint instead of the upload. An interrupted activation goes through
`images activate --recover`, which finishes it or rolls it back as its journal says; it is not an undo
of a finished activation, and the descriptor is never restored by hand.

**Commands.**

- `astrum-scena check`
- `astrum-scena check image-files`
- `astrum-scena check images-policy`
- `astrum-scena check images-public-config`
- `astrum-scena images activate`
- `astrum-scena images build`
- `astrum-scena images check-derivatives`
- `astrum-scena images check-live`
- `astrum-scena images colormode`
- `astrum-scena images ladder-report`
- `astrum-scena images sync`
- `astrum-scena photos identify`

## /front-audit

**Purpose.** Audits the changed frontend surface of the site (pages, replacement points, the theme,
styles, islands, MDX blocks) against `AGENTS.md`, the contracts and gates of the core and two catalogs
of known traps: the core's, which comes with the skill, and the site's own when `AGENTS.md` names one.
Every finding cites its source; there are no findings of taste.

**When to run.** After a change of the frontend, before the commit: `/front-audit`, or
`/front-audit routes` and `/front-audit components` for a part of it.

**Where it stops for the owner.** It is read-only: it reports the findings and stops. A new trap is
added to the site's catalog only on a "yes", and a fix is a separate plan the owner asks for. The
core's catalog is never edited in the site; a trap in the core's code is reported for the core.

**Commands.**

- `astrum-scena check`
- `astrum-scena check color-literals`
- `astrum-scena check content`
- `astrum-scena check css-layers`
- `astrum-scena check layout-tokens`
- `astrum-scena check pages`
- `astrum-scena check skills`
- `astrum-scena install`
- `astrum-scena layout-tokens`

## /import-wp

**Purpose.** Walks the WordPress migration of the site in its fixed order: normalize the export into
the legacy corpus, draft, render and check the owner's decisions, import into `src/content`, keep the
import-only translations and the errata current, then close the phase. It runs the errata loop of the
corpus itself: the owner corrects the translations in `import-translations.yaml`, and the skill starts
no translation agent. It ships with the migration package, not with the core, and leaves the site
with it.

**When to run.** While the site is in its migration phase, with the package installed:
`/import-wp` finds the current step itself, `/import-wp import` names one. After the closure the
package's commands fail without writing, and the skill only walks the owner through removing the
package and itself.

**Where it stops for the owner.** Before every command that writes: the normalization (and
`--bootstrap`, which drops the owner's edits to the corpus), the import, a refreshed translation
digest and each step of the closure. The decisions, the editorial, the translations and the errata
are the owner's; the skill proposes an edit and writes it only on a "yes". It never re-imports over
an edited `src/content` and never deletes the migration data.

**Commands.**

- `astrum-scena check`
- `astrum-scena config resolve`
- `astrum-scena photos identify`
- `astrum-scena photos pending`
- `astrum-scena-migrate-wp decisions:check`
- `astrum-scena-migrate-wp decisions:draft`
- `astrum-scena-migrate-wp decisions:review`
- `astrum-scena-migrate-wp errata:check`
- `astrum-scena-migrate-wp import`
- `astrum-scena-migrate-wp normalize`
- `astrum-scena-migrate-wp photos:list`
- `astrum-scena-migrate-wp translations:check`
- `astrum-scena-migrate-wp translations:refresh-digest`
- `astrum-scena-migrate-wp translations:review`
