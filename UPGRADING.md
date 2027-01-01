# Upgrading

How a site moves from one release of `@picasso-ai/astrum-scena` to the next, when the move needs
more than a new version: every change that requires editing the site's config, content or code, or
re-encoding its image derivatives. The [version policy](packages/core/docs/versions.md#versions) says which
releases those are.

Sections are keyed by the npm version of the core, the version a site pins, not by the repository
versions of `CHANGELOG.md`. There is one section per breaking release, newest first; a release
without a section needs no action. To skip several releases, apply the sections between the pinned
version and the target from the oldest to the newest, each completely and verified, before the next.

Each entry names, in its heading, the breaking changes it covers the way the `**Breaking:**` entry of
`CHANGELOG.md` names them (a field path, `Component.prop`, a key, a token or an export), and has five
parts, each a paragraph that starts with its label:

```md
### `<name>`, `<name>`

**Before:** what the site has now, with an example of the file or code.

**After:** what it must have after the transition, with the same example rewritten.

**Order:** where the step goes relative to the other entries of the release and to the build, the
image pipeline and the commit.

**Writers:** the commands that regenerate derived files, with the core version they must come from
(`none` when nothing is regenerated).

**Verify:** how to confirm the result from the data the site started with: the commands to run and
what they must report.
```

A transition that is laborious or easy to get wrong also gets a script, named in its entry.
`pnpm check:upgrading` checks this file's structure; on a pull request, `check:api-breaking` requires
an entry under `[Unreleased]` that names each breaking change of the API snapshot, and a section for
the core version a breaking release bumps to.

## [Unreleased]

## [0.15.0] - 2027-01-01

### `images.archive`, `site.images.archive`, `IMAGES_ARCHIVE_ROOT`, `astrum-scena images build --archive <dir>`, `astrum-scena images colormode --archive <dir>`

**Before:** the masters lie in two directories, one flat and one with a folder per year, and `site.yaml`
may say which folders of the second to skip:

```yaml
# site.yaml (excerpt)
images:
    archive:
        ignoreDirs: [exports]
```

```sh
# .env
IMAGES_MASTERS_ROOT=/path/to/masters
IMAGES_ARCHIVE_ROOT=/path/to/archive
```

**After:** the masters lie in one directory, in any folders, and each is found by the sha256 of its registry
row. Delete `archive` from `images` in `site.yaml`, `IMAGES_ARCHIVE_ROOT` from `.env` and `--archive` from
the site's scripts:

```sh
# .env
IMAGES_MASTERS_ROOT=/path/to/masters
```

Keep the directory that has every master; the two may also be put under one parent, which
`IMAGES_MASTERS_ROOT` then names, since copies are no longer an error. `site.lock.yaml` records
`site.images.archive` even when `site.yaml` never set it, so every site resolves the config.

**Order:** with the version bump, before the first command or build: until then they fail on the unknown key
of the lock. First read the next entry, whose step runs on the former version.

**Writers:** `astrum-scena config resolve` of this release rewrites `site.lock.yaml` without the key. The
registry, the photo records and the descriptor of the active release do not change, and nothing is
encoded again.

**Verify:** `astrum-scena check` passes, the diff of `site.lock.yaml` is the removed section, and
`git status` shows no change of `data/images/masters.jsonl`, `src/content/photos/` and
`src/generated/images-release.json`. On the machine with the masters, `astrum-scena images build` reports
the photos it encoded: none, when the files of the active release are in `.cache/images/releases/`.

### `images activate --redigest` on a site with `images.archive.ignoreDirs`

**Before:** the descriptor `src/generated/images-release.json` was cut by a core older than `0.6.17`, was
never rewritten by `--redigest`, and `images.archive.ignoreDirs` of `site.yaml` is not empty. Its
`configDigest` covers that list.

**After:** the descriptor carries the digest of the present version, which never covered the list. This
release no longer knows the key, so it cannot prove that such a descriptor belongs to the config, and
`--redigest` of this release refuses it. Every other site has nothing to do here.

**Order:** before the version bump and before `archive` is deleted from `site.yaml`.

**Writers:** `astrum-scena images activate --redigest` of the version the site has now, `0.6.17` or later;
a second run writes nothing.

**Verify:** `astrum-scena check images-policy` passes before the bump and after it.

### `rows[].masterFilename`, `rows[].masterSha256`, `rows[]` of `data/images/masters.jsonl`

**Before:** a row of a new master always has a name and a sha256 and never a `status`:

```json
{ "id": "red-hill", "masterFilename": "Red Hill.jpg", "masterSha256": "<64 hex>" }
```

**After:** that row stays valid, and no row needs an edit. `photos identify` may write others:

```json
{ "id": "red-hill", "masterFilename": "Red Hill.jpg", "masterSha256": "<64 hex>", "status": "matched" }
{ "id": "old-pier", "masterFilename": null, "masterSha256": null, "status": "open" }
```

A script of the site that reads the registry itself checks `status` before it uses the name and the sha256:
`excluded` and `open` have no master, `fallback` and `later` name a copy by `fallback`, and any other status
or none means a master in `IMAGES_MASTERS_ROOT`. It also checks the values for `null` before it uses the row:
a `later` row without a copy has no `masterSha256` or no `fallback`, and a row of a migrated master may have
a `null` name and sha256 under any status.

**Order:** before the first run of `photos identify`; a site without such a script does nothing.

**Writers:** none.

**Verify:** `astrum-scena photos pending` prints no warning about `data/images/masters.jsonl`.

### `photos:identify`

**Before:** the site has no such script, and a site that tried the matching tool earlier may have its
decisions in another directory.

**After:** `package.json` calls the command, since the messages of `images build` name `pnpm photos:identify`:

```json
{
	"scripts": {
		"photos:identify": "astrum-scena photos identify"
	}
}
```

Earlier decisions move to `data/images/photo-matches.json`, unchanged. `.env` names the directory of the
tool and, for photos that keep a copy in place of a master, the directory of the copies:

```sh
# .env
IMAGES_IDENTIFY_ROOT=/path/to/the-matching-tool
IMAGES_FALLBACK_ROOT=/path/to/clean-copies
```

**Order:** after the version bump, before the first run of the command. A site that knows all its masters
needs only the script, and no tool.

**Writers:** none.

**Verify:** `astrum-scena photos pending` prints no `warn` line; its exit code is always 0. What it lists still
waits for a master.

### `src/content/photos/**/*.{yaml,yml}`

**Before:** `astrum-scena check content` fails on a draft photo in a published album, and on a published
photo without `publishedAt` with `Published photo requires publishedAt`.

**After:** the second is still an error, with another text that names the photo and its file:
`a published photo needs a date; add publishedAt: YYYY-MM-DD`. The first is a warning now, and the album
is built without the photo. Drafts in a `<Gallery>` of an image set, of an album or with `randomCount` are
left out and named too. These stay errors: a draft cover of a published album, a draft photo named in a text, as
the cover of a document or on the home page, and a gallery with no published photo or with fewer than
`randomCount`. No file needs an edit; a script that looks for the former text looks for the new one.

**Order:** independent of the other entries.

**Writers:** none.

**Verify:** `astrum-scena check content` passes; each line `check content WARN: …` names an album that
waits for a photo, which is for the owner to publish or to leave.

### `astrum-scena-migrate-wp masters:match`, `astrum-scena-migrate-wp masters:match --root <dir>`, `astrum-scena-migrate-wp masters:match --masters <dir> (required)`, `astrum-scena-migrate-wp masters:match --reconciliation <dir> (required)`, `astrum-scena-migrate-wp masters:match --tracked-output <file>`, `astrum-scena-migrate-wp masters:map`, `astrum-scena-migrate-wp masters:map --root <dir>`, `astrum-scena-migrate-wp masters:map --reconciliation <dir> (required)`, `astrum-scena-migrate-wp normalize --reconciliation <dir>`, `astrum-scena-migrate-wp normalize --uploads <dir>`

Only for a site whose migration is open.

**Before:** the migration package finds the masters of a migrated site itself, from the reconciliation data
of `normalize`:

```sh
pnpm exec astrum-scena-migrate-wp masters:match --masters <dir> --reconciliation <dir>
pnpm exec astrum-scena-migrate-wp masters:map --reconciliation <dir>
```

**After:** `photos:list` puts the imported photos into the registry, and the core finds their masters. Both
take the directory of the fallback copies from `IMAGES_FALLBACK_ROOT` in `.env`; a `--fallback <dir>` given to
`photos:list` alone is not remembered, and `photos identify` then stops on the new rows:

```sh
pnpm exec astrum-scena-migrate-wp photos:list
pnpm photos:identify
```

Rows the former commands led to stay as they are, and `normalize` does not have to run again.

**Order:** after the entry `photos:identify`.

**Writers:** `photos:list` of this release adds rows to `data/images/masters.jsonl`, `photos identify` fills
them.

**Verify:** `photos:list` run again adds no row, and `astrum-scena photos pending` names the photos that
still wait.

### `documentMedia[]`, `decisions:check`, `translations:refresh-digest`, `errata:check`

Only for a site whose migration is open.

**Before:** `decisions:check` fails on any draft photo of a published album or of a random gallery of a
published document; a draft photo put back into a published text passes; `translations:refresh-digest` keeps `status: approved`; CI does not run
`errata:check`.

**After:** those drafts are a warning, with two errors left: a draft cover of a published album, and a random
gallery with fewer published photos at least 4:3 wide than `randomCount`. One error is new: a draft photo put
back into the text of a published document by `documentMedia[].restores` or by a `restore` of `aboutMedia`.
Publish the photo in `content-decisions.yaml`, or leave the document a draft:

```yaml
# content-decisions.yaml (excerpt)
attachments:
    - legacyId: wp:attachment:10
      action: import
      canonical: { collection: photos, id: harbor-pier }
      reason: a photo put back into a published article
      publicationIntent: published
      provenance: { source: image-activation }
```

A row of `documentMedia` may now hold `randomGalleries` alone, for a `[gallery randset="true"]` that names
no folder. A contract without such a row stays valid, but the gallery returns to the text only once
`documentMedia` has the row; until then the import report alone names it. `decisions:draft` proposes the row in a
new contract, and the owner adds it to an existing one
([keys](packages/migrate-wp/docs/reference.md#content-decisionsyaml)). `translations:refresh-digest` returns an approved
entry to draft, so the owner approves it again. The `site.yml` of this release runs `errata:check` while
the migration is open, so the site needs the migration package installed and a valid `errata.yaml`, or
none; a finished migration is closed instead (`migration.closed: true`).

**Order:** right after the version bump and before the next `import`: the owner's edits, then
`decisions:review` and `translations:review`, then `decisions:check` and `translations:check`, which fail on a
packet older than the edit. `errata:check` before the first pull request on the new `site.yml`.

**Writers:** `decisions:review` and `translations:review` of this release rewrite the review packets in
`<migration.reportsDir>`; the owner edits the decisions and approves the translations.

**Verify:** `decisions:check`, `translations:check` and `errata:check` of this release pass.

## [0.14.0] - 2026-12-28

### `site`, `site.addresses`, `site.yaml`

**Before:** `site.lock.yaml` has no such section:

```yaml
# site.lock.yaml (excerpt)
site:
    factcheck:
        ownHosts: []
```

**After:** The lock holds the section with its defaults, and every address stays as it was:

```yaml
# site.lock.yaml (excerpt)
site:
    addresses:
        localePrefix: true
        albumsSegment: portfolio
    factcheck:
        ownHosts: []
```

`site.yaml` needs no edit, with one exception: the new checks of the config concern a site that sets
`addresses` and one whose `images.publicPath` is `/portfolio` or under it, which fails with
`addresses.albumsSegment: "portfolio" is taken by the images`. There, rename the path of the images in
`images.publicPath`, together with the place the files are served from, or give the albums another
`addresses.albumsSegment`, which moves their pages. Set other values of `addresses` only on a site that
is not launched yet: the core writes no redirects from the old addresses.

**Order:** the bump, the writer below, then the build and the commit.

**Writers:** `pnpm exec astrum-scena config resolve` of this version.

**Verify:** `pnpm exec astrum-scena check` and the build pass, and the pages of the build are at the same
addresses as before it.

### `DraftPath`

**Before:** a page of a draft may read its locale from the route parameter:

```astro
---
const { locale } = Astro.params
---
```

**After:** it reads the locale from its props, which hold it with the locale prefix and without it:

```astro
---
const { locale } = Astro.props
---
```

A page with its own `getStaticPaths`, such as a nested `[slug].astro`, takes `params.locale` and `props`
from `draftPaths()` and adds only its own parameters. A locale written there by hand
(`params: { locale: 'en', slug }`) builds `/en/…` on a site without the prefix, and no check reports it:

```ts
export const getStaticPaths = async () => {
	const gear = await draftEntries(draft, 'site-gear')
	return draftPaths().flatMap(({ params, props }) =>
		gear.map(({ id }) => ({ params: { ...params, slug: id }, props })),
	)
}
```

**Order:** independent of the other entry; a site whose drafts read only `Astro.props.locale` and
take their paths from `draftPaths()` edits nothing.

**Writers:** none.

**Verify:** `astro check` passes, and the page of the draft in the build has the `lang` of its locale.

## [0.13.0] - 2026-12-27

### `site.footer.badge`, `site.footer.version`

**Before:** `site.lock.yaml` has no such keys:

```yaml
# site.lock.yaml (excerpt)
site:
    footer:
        recentWorks:
            count: 6
            favorites: 2
            freshness: 10
```

**After:** The lock holds both, `off` unless `site.yaml` sets them, and the footer looks as before:

```yaml
# site.lock.yaml (excerpt)
site:
    footer:
        recentWorks:
            count: 6
            favorites: 2
            freshness: 10
        badge: off
        version: off
```

`site.yaml` needs no edit. To turn the two on, write `badge: {}` and `version: {}` under its `footer`;
the chip shows the `version` of the site's `package.json`, which must have one.

**Order:** Right after the bump of the core, before the first command or build: until then they fail
with `site.lock.yaml: site.footer.badge: missing`.

**Writers:** `astrum-scena config resolve` of this release rewrites `site.lock.yaml`.

**Verify:** `astrum-scena check config-lock` passes, and the diff of the lock is the two keys.

### `footer.madeWith`, `footer.siteVersion`, `footer.coreVersion`

**Before:** A site whose `content.locales` include a locale the core has no dictionary for (the core
ships `en` and `ru`) gives every key of the core in its `src/i18n/<locale>.yaml`, without these three:

```yaml
# src/i18n/de.yaml (excerpt)
schemaVersion: 1
footer.privacy: Datenschutz
```

**After:** That dictionary also gives the caption of the badge, which the name "Astrum Scena" follows,
and the names of the two versions of the chip, even while both are off. A site whose locales all have a
core dictionary needs no edit:

```yaml
# src/i18n/de.yaml (excerpt)
schemaVersion: 1
footer.privacy: Datenschutz
footer.madeWith: Erstellt mit
footer.siteVersion: Version der Website
footer.coreVersion: Version des Astrum-Scena-Kerns
```

**Order:** Before the first build on this release; the edit needs nothing else first.

**Writers:** none.

**Verify:** `astro build` passes without `i18n (<locale>): missing keys: footer.…`.

### `preview` behind a login

**Before:** The `preview` job of `site.yml` is green once Wrangler has uploaded the build, also when the
Pages project puts its previews behind a login, such as a Cloudflare Access policy.

**After:** The job then opens the home page of a locale at the address Wrangler printed and compares its
build label with the one in `dist`. Behind a login it gets a redirect and fails, naming the host it leads
to. A site with such a policy removes it from the previews, or runs its pull requests without the two
Cloudflare secrets, which skips the job. A site with public previews needs no edit.

**Order:** Before the first pull request on the `site.yml` of this release.

**Writers:** none.

**Verify:** The `preview` job of a pull request ends with the notice
`preview: https://<hash>.<project>.pages.dev/<locale>/ serves the build <commit>`.

## [0.12.0] - 2026-12-26

### `react`, `react-dom`, `@astrojs/react`

**Before:** The site declares the three packages, which the core's slider and contact form needed:

```json
{
	"dependencies": {
		"@astrojs/react": "^6.0.1",
		"@picasso-ai/astrum-scena": "0.11.0",
		"astro": "^7.1.1",
		"react": "^19.2.7",
		"react-dom": "^19.2.7"
	}
}
```

**After:** `astro` is the only required peer. Remove the three packages, and `@types/react` and
`@types/react-dom` if the site has them:

```json
{
	"dependencies": {
		"@picasso-ai/astrum-scena": "0.12.0",
		"astro": "^7.1.1"
	}
}
```

Delete `jsx` and `jsxImportSource` from the site's `tsconfig.json` if it sets them; the core's preset
no longer does. A test of the site that waits for `astro-island` to lose `ssr` waits for `data-ready`
on `.hero-shell` (home) and `.contact-form` (contacts). A site with a React component of its own keeps
the packages, adds `react()` from `@astrojs/react` to `integrations` in `astro.config.mjs`, since the
core no longer does, and sets `"jsx": "react-jsx"` and `"jsxImportSource": "react"` itself.

**Order:** With the version bump, before the first build. A site that used React only through the core
runs `pnpm remove react react-dom @astrojs/react`; a site with React components of its own keeps the
packages and makes the config changes above instead.

**Writers:** `pnpm` rewrites `pnpm-lock.yaml`. After the build, `astrum-scena dist budget --write` of
this release records the new weights in `page-budget.yaml`: the JavaScript of the home and contacts
pages drops, and their raw CSS grows by about 100 bytes, which fails `astrum-scena dist check` on a
budget with `tolerance: 0` until it is recorded.

**Verify:** `pnpm peers check` reports no issue, `astrum-scena check` and the build pass, and on the
built site the slider moves and the contact form reports an empty submit. On a site that used React
only through the core, no page of `dist/` contains `astro-island`; on a site with React components of
its own, only those components are islands.

### `live check` after a rollback

**Before:** On a copy of an earlier release, `astrum-scena live check --root <copy>` of a newer core
stopped at `site.lock.yaml` when that core had removed a key, such as
`site.album.justified.tolerance: unrecognized key`, and the copy needed `astrum-scena config resolve`
first.

**After:** The command reads only `origin`, `content.locales` and `images.publicOrigin` of the lock and
runs on the copy as it is. Drop the `config resolve` step from the site's rollback instructions.

**Order:** Any time after the version bump; nothing in the build depends on it.

**Writers:** none.

**Verify:** `astrum-scena live check --root <copy of the release production serves>` prints a line per
check instead of an error about `site.lock.yaml`.

## [0.11.0] - 2026-12-24

### `album.justified.tolerance`, `site.album.justified.tolerance`

**Before:** `site.yaml` may set the key, and `site.lock.yaml` always records it; it changed nothing
on any page, since CSS lays the rows out:

```yaml
album:
    justified:
        tolerance: 0.25
```

**After:** The key is gone and `site.yaml` with it fails as an unknown key. Delete the line; the
pages look as before. A `justified` map left empty goes too:

```yaml
album:
    layout: justified
```

**Order:** With the version bump, before the first build.

**Writers:** `astrum-scena config resolve` of this release rewrites `site.lock.yaml` without the key;
run it also when `site.yaml` never set the key, since the old lock records it.

**Verify:** `astrum-scena check config-lock` passes and `site.lock.yaml` holds no
`album.justified.tolerance`.

## [0.10.0] - 2026-12-21

### `live`

**Before:** On a push to `main` with `deploy: true`, the `live` job of `site.yml` skips with a
notice when an R2 secret is missing, and production deploys without a live check of the bucket.

**After:** On that run a missing `R2_IMAGES_ACCOUNT_ID`, `R2_IMAGES_ACCESS_KEY_ID`,
`R2_IMAGES_SECRET_ACCESS_KEY` or `R2_IMAGES_BUCKET` fails `live` with
`::error::live: <name> is required to deploy`, and the deploy waits for it. A pull request, a push to
another branch and a run with `deploy: false` still skip with the notice. A site that deploys passes
the four secrets in the caller job of its workflow:

```yaml
jobs:
    site:
        uses: <owner>/<repo>/.github/workflows/site.yml@<40-hex SHA> # v<version>
        with:
            deploy: true
        secrets:
            R2_IMAGES_ACCOUNT_ID: ${{ secrets.R2_IMAGES_ACCOUNT_ID }}
            R2_IMAGES_ACCESS_KEY_ID: ${{ secrets.R2_IMAGES_ACCESS_KEY_ID }}
            R2_IMAGES_SECRET_ACCESS_KEY: ${{ secrets.R2_IMAGES_SECRET_ACCESS_KEY }}
            R2_IMAGES_BUCKET: ${{ secrets.R2_IMAGES_BUCKET }}
```

A site that deploys without a bucket turns the live check off with `live-checks: false`.

**Order:** Before the first push to `main` on this release: set the secrets in the repository, then
bump the core and the `site.yml` reference.

**Writers:** none.

**Verify:** The push to `main` after the bump shows a green `live` job that ran
`astrum-scena images check-live`, not the notice `live: skipped`; a pull request still shows the
notice when it has no secrets.

### `format:check`, `lint:md`

**Before:** The `gates` job of `site.yml` runs the site's `lint` and `typecheck` scripts when they
exist and checks neither the formatting nor the Markdown of the site.

**After:** `gates` runs `pnpm run format:check` and `pnpm run lint:md` after the typecheck, both
required: a site without either script fails. The scripts check every file of the site Prettier and
markdownlint read, except `src/content`, the build output and the files the core writes in its own
format (Prettier) or the fact-check packet (markdownlint), with the
configs that extend the core's presets. `astrum-scena init` writes all of it for a new site; a site
created earlier adds it by hand:

```json
{
	"scripts": {
		"format": "prettier --write .",
		"format:check": "prettier --check .",
		"lint:md": "markdownlint-cli2 \"**/*.md\" \"!**/node_modules/**\" \"!dist/**\" \"!.astro/**\" \"!.cache/**\" \"!src/content/**\" \"!data/factcheck/review.md\""
	}
}
```

with the core's optional peers at its ranges:

```sh
pnpm add -D 'prettier@^3.9.5' 'prettier-plugin-astro@^0.14.1' 'markdownlint-cli2@^0.23.1'
```

the `prettier.config.mjs` and `.markdownlint.json` that `astrum-scena install`
writes when the site has none, and a `.prettierignore` with the lines `src/content/` and
`pnpm-workspace.yaml` (pnpm writes that file in its own style).

**Order:** After the bump of the core and before the push: add the scripts, the packages and the
files, run `pnpm format` once, commit the result, then push.

**Writers:** `astrum-scena install` of the new core, for the two configs.

**Verify:** `pnpm run format:check` and `pnpm run lint:md` exit 0, and the `Format` and `Markdown`
steps of the next pull request's `gates` job are green.

### `check images-bucket-peer`

**Before:** A site whose derivatives a bucket serves (`images.publicOrigin` in `site.yaml`) may lack
`@aws-sdk/client-s3`; `astrum-scena check` passes and only the `live` job of CI or a bucket command
fails on the missing package.

**After:** The new gate `images-bucket-peer`, part of `astrum-scena check`, fails such a site with
`check images-bucket-peer FAIL: images.publicOrigin <origin> is a bucket; the bucket commands need
@aws-sdk/client-s3 …` and the install command. A site without `publicOrigin` passes without the
package.

**Order:** Together with the bump of the core, before `astrum-scena check`.

**Writers:** none; the site runs `pnpm add -D @aws-sdk/client-s3`.

**Verify:** `pnpm exec astrum-scena check images-bucket-peer` reports `check images-bucket-peer OK`
with `bucket: <origin>` or `no bucket: images.publicOrigin is unset`.

### `check config-defaults`

**Before:** `site.yaml` may write a key with the value the core gives it anyway, such as
`publicPath: /media` without `publicOrigin`; the key silently keeps that value when a later core
changes its default:

```yaml
images:
    publicPath: /media
    rights:
        credit: Example
viewer:
    counter: off
```

**After:** The new gate `config-defaults`, part of `astrum-scena check`, fails while a key of
`site.yaml` changes nothing in `site.lock.yaml`, naming the path of each such key; the site deletes
them:

```yaml
images:
    rights:
        credit: Example
```

A key whose deletion changes the lock or breaks the config stays.

**Order:** After the bump of the core: delete the keys the gate names, then run
`astrum-scena config resolve`, which must leave `site.lock.yaml` unchanged.

**Writers:** `astrum-scena config resolve` of the new core.

**Verify:** `pnpm exec astrum-scena check config-defaults` reports `check config-defaults OK`, and
`git diff site.lock.yaml` is empty after the resolve.

## [0.9.0] - 2026-12-20

### `--color-accent-text`

**Before:** The current album of the album list and the accented end of a photo title are drawn in
`--color-accent`, whatever its contrast with the page, and only its color sets the current album
apart.

**After:** The core draws both in `--color-accent-text` and keeps the hover lines of the current
album, so the theme declares the token in each theme: the accent where it reads at 4.5:1 on the page,
another color where it does not:

```css
/* src/theme/theme.css (excerpt) */
@theme {
	--color-accent-text: var(--color-accent);
}

[data-theme='light'] {
	--color-accent-text: #d0271b;
}
```

**Order:** Together with the bump of the core, before the first `astro build` on this release.

**Writers:** none.

**Verify:** `astro build` passes; without the token it stops on the theme tokens with
`src/theme/theme.css: missing required tokens: --color-accent-text`. On an album page the current album
shows the new color and its two lines in both themes, and on a photo page the accented end of the
title shows the new color.

### `--color-card-placeholder`

**Before:** The theme has no token for the placeholder of a card without an image; the core fills it
with the surface faded to 80% and draws the icon in the accent at 40% opacity.

**After:** The core fills the placeholder with `--color-card-placeholder` and draws the icon in the
full `--color-accent`, so the theme declares the token in each theme, dark enough for the accent icon
to read on it:

```css
/* src/theme/theme.css (excerpt) */
@theme {
	--color-card-placeholder: #363636;
}

[data-theme='light'] {
	--color-card-placeholder: #696969;
}
```

**Order:** Together with the bump of the core, before the first `astro build` on this release.

**Writers:** none.

**Verify:** `astro build` passes; without the token it stops on the theme tokens with
`src/theme/theme.css: missing required tokens: --color-card-placeholder`. A card without an image shows the
accent icon on the new fill in both themes.

### `preview`

**Before:** `site.yml` deploys only production: a push to `main` with `deploy: true`. A pull request
build stays in the `dist` artifact of `gates`. A site that has not yet written `wrangler.toml` can
still pass the Cloudflare secrets, because `deploy: false` never runs Wrangler.

**After:** On a pull request of the same repository, the new `preview` job deploys that `dist` with
`wrangler pages deploy --branch=<pull request branch>` into the Pages project of `wrangler.toml`,
after `gates`, `live` (success or skipped) and `lighthouse` (success). It does not wait for
`deploy: true`. The caller job already grants `deployments: write`; the preview URL shows on the
pull request as a GitHub Deployment of the `preview` environment. Without the Cloudflare secrets the
job skips with a notice. A site that passes those secrets needs `wrangler` in its lockfile
(`pnpm add -D wrangler`) and a `wrangler.toml` with the project `name` and
`pages_build_output_dir = "dist"`, even while `deploy` stays `false`. No new secret, input or
workflow permission is required. Preview URLs on `*.pages.dev` are public unless the Pages
project enables an Access policy for previews; a hash URL of an older deployment stays reachable
until Cloudflare deletes that deployment.

**Order:** After the bump of the core and of the `site.yml` reference: add `wrangler` and
`wrangler.toml` before the first pull request that should publish a preview.

**Writers:** none.

**Verify:** A pull request of the same repository with the Cloudflare secrets set shows a green
`preview` job and a GitHub Deployment `preview` with the Pages URL; a pull request from a fork, or
the core's demo, shows `preview: skipped — CLOUDFLARE_API_TOKEN is not available` (or
`CLOUDFLARE_ACCOUNT_ID`); a push to `main` does not start `preview`, and `gates` notices that
preview runs only on a pull request.

### `actions: read`, `reuse`

**Before:** The site's workflow grants the caller job of `site.yml` `contents: read` and
`deployments: write`, and every push to `main` runs all the checks of `gates` again:

```yaml
jobs:
    site:
        uses: <owner>/<repo>/.github/workflows/site.yml@<40-hex SHA> # v<version>
        permissions:
            contents: read
            deployments: write
```

**After:** `site.yml` has a `reuse` job that reads the artifacts of pull request runs, so the caller
job also grants `actions: read`; without it GitHub rejects the whole workflow, even with
`reuse: false`. On a push to `main` that merges a pull request whose passed run tested the same tree,
`gates` skips the lint, typecheck, `astrum-scena check` and the ledger check; the build,
`dist check`, `live` and the deploy run as before. The new input `reuse` (default `true`) turns it
off, and the output `verified` lets the site's own jobs skip on the same tree:

```yaml
jobs:
    site:
        uses: <owner>/<repo>/.github/workflows/site.yml@<40-hex SHA> # v<version>
        permissions:
            contents: read
            actions: read
            deployments: write
```

**Order:** In the same commit as the bump of the core and of the `site.yml` reference.

**Writers:** none.

**Verify:** The next pull request run passes and its `gates` job uploads an artifact
`tested-tree-<tree sha>`; after its merge commit lands on `main`, the `reuse` job reports
`reuse: verified` with a link to that run, and `gates` shows the four checks skipped; a site that
merges by squash or rebase sees `reuse: not a two-parent merge` instead, and every check runs.

### `content factcheck extract --check`, `dist check`

**Before:** The `gates` job of the core's `site.yml` runs `astrum-scena check` and `astro build`. A
document or a body URL without an entry in `data/factcheck/ledger.yaml` only warns, in the gate
`factcheck` and in `astrum-scena content factcheck extract --check`, which always exits 0.

**After:** `gates` runs `astrum-scena content factcheck extract --check` after the gates and
`astrum-scena dist check` after the build. The first fails when the ledger lags the content: a
document or a body URL without an entry, each named; a stale digest still only warns, and a site
without a ledger passes. The second fails on a problem of the built site, each named by its file or
route and the rule. A site needs no new input, secret or file; a site with a ledger brings it up to
date, and a site that edits its build after Astro (its `_headers`, `robots.txt` or sitemap) drops
the edit, since the core writes those files.

**Order:** After the bump of the core and before the push: the writer first, then the checks below.

**Writers:** `astrum-scena content factcheck extract` of the new core, for a site with a ledger.

**Verify:** `pnpm exec astrum-scena content factcheck extract --check`, then `pnpm exec astro build`
and `pnpm exec astrum-scena dist check`, each exiting 0; the gates job of the next pull request
shows both steps green.

### `commits`, `.husky/commit-msg`

**Before:** The site's commit messages are checked nowhere: `site.yml` has no job that reads them,
`astrum-scena install` writes no hook, and the site's `AGENTS.md` holds only the core's block (and
the site's own rules) with no list of commit types and scopes.

**After:** On a pull request, the new `commits` job of `site.yml` runs
`astrum-scena commit-msg --range` on every commit of `base..head`, and `install` writes the stamped
hook `.husky/commit-msg`, which the gate `skills` holds like the skills. Both read the types and
scopes of a "Commits" section of `AGENTS.md` outside the core's block, and fail without it, naming
the file. The site adds the section, `husky` and its `prepare` script; the job needs only
`contents: read`, which the caller job already grants:

```md
## Commits

- Commit messages are `type(scope)?!?: subject`; the `commit-msg` hook and the site's CI check them
  with `astrum-scena commit-msg` against the lists below. The types:
  `feat` · `fix` · `docs` · `style` · `refactor` · `test` · `chore` · `perf` · `build` · `ci` ·
  `revert` — the Conventional Commits set; and the scopes:
  `content` · `ui` — domain scopes in kebab-case.
```

```json
{
	"scripts": { "prepare": "husky" },
	"devDependencies": { "husky": "^9.1.7" }
}
```

A site with its own `.husky/commit-msg` removes it first: the name is the core's, and `install`
refuses to run over it.

**Order:** After the bump of the core: the section in `AGENTS.md`, `pnpm add -D husky` and the
`prepare` script, `pnpm install`, then `astrum-scena install`, all in the commit of the bump, whose
own message already follows the new lists.

**Writers:** `astrum-scena install` of the new core, for `.husky/commit-msg`.

**Verify:** `pnpm exec astrum-scena check skills` passes; `git config core.hooksPath` prints
`.husky/_`; a commit with the message `wip: x` stops with `commit-msg FAIL` naming the type; and the
`commits` job of the next pull request passes, naming each commit it checked in
`commit-msg OK (AGENTS.md, <n> commits of <base>..<head>)`.

### `page-budget.yaml`, `lighthouse.yaml`

**Before:** The site has neither file. `astrum-scena check` has no gate `page-budget` or
`lighthouse-config`, `astrum-scena dist check` does not weigh the pages, and `site.yml` runs no
Lighthouse: `deploy` waits only for `gates` and `live`.

**After:** Two files at the site root. `page-budget.yaml` names the typical pages of the site (an
album, a photo, an article, the home page…) and records what each downloads, which
`astrum-scena dist budget --write` writes after a build; `dist check` fails when a page outgrows any
number by more than its tolerance, 2% unless the file sets `tolerance`. `lighthouse.yaml` names the URL paths Lighthouse CI measures, in groups (one CI job each),
and its six thresholds; the levels, the median and the three runs are the core's. The new gates
`page-budget` and `lighthouse-config` of `astrum-scena check` fail without them, and the new
`lighthouse` jobs of `site.yml` run on the `dist` of `gates`, with the Chrome of the runner and no
secret or permission beyond what the caller job grants; `deploy` waits for them, and a push `reuse`
verified skips them:

```yaml
# page-budget.yaml: the names and routes by hand, the numbers from `dist budget --write`
schemaVersion: 1
pages:
    - name: home
      route: /en/
    - name: article
      route: /en/articles/first/
```

```yaml
# lighthouse.yaml
schemaVersion: 1
groups:
    - - /en/
      - /en/articles/first/
thresholds:
    performance: 0.92
    accessibility: 0.9
    cls: 0.1
    tbt: 300
    lcp: 3000
    fcp: 2000
```

Each assertion reads the median of three runs. Set each threshold with a little room past what the
site measures on the CI runner: the scores a little below it, `cls`, `tbt`, `lcp` and `fcp` a little
above it; the first pull request run shows the measures in the reports of its `lighthouse` jobs.

**Order:** After the bump of the core: write both files, `astro build`, then
`astrum-scena dist budget --write`, all in the commit of the bump.

**Writers:** `astrum-scena dist budget --write` of the new core, for the numbers of
`page-budget.yaml`.

**Verify:** `pnpm exec astrum-scena check page-budget` and
`pnpm exec astrum-scena check lighthouse-config` pass;
`pnpm exec astrum-scena dist check` reports `budget: <n> pages within page-budget.yaml`; and the
`lighthouse` job of the next pull request passes, its shards keeping their reports as the artifacts
`lighthouse-<n>`.

## [0.7.4]

### `--color-foreground`, `--color-link`, `--color-footer-text`

**Before:** The light theme of a site gives its body text, links and footer text any color, and
`astrum-scena check` passes even when they read at 2.3–2.7:1, as the light palette of the former demo
and `init` template did:

```css
/* src/theme/theme.css (excerpt) */
[data-theme='light'] {
	--color-foreground: #9d9d9d;
	--color-link: #e59254;
	--color-footer-text: #9d9d9d;
}
```

**After:** The new gate `astrum-scena check contrast`, part of `astrum-scena check`, fails when one of
these tokens reads below 4.5:1 on its background (`--color-background`, and `--color-surface` for the
footer) in the dark or the light theme, naming the theme, the pair and the ratio. A theme below the
threshold darkens or lightens the token; the demo and the `init` template use the same hues darker:

```css
/* src/theme/theme.css (excerpt) */
[data-theme='light'] {
	--color-foreground: #767676;
	--color-link: #9f5a26;
	--color-footer-text: #6b6b6b;
}
```

**Order:** Before the first `astrum-scena check` on this release; the edit needs nothing else first.

**Writers:** none.

**Verify:** `astrum-scena check contrast` reports `check contrast OK (6 pairs: …)`, and
`astrum-scena check` passes.

### `notFound.title`, `notFound.heading`, `notFound.text`, `notFound.home`

**Before:** A site whose `content.locales` include a locale the core has no dictionary for (the core
ships `en` and `ru`) gives every key of the core in its `src/i18n/<locale>.yaml`, and the not-found
page does not exist:

```yaml
# src/i18n/de.yaml (excerpt)
schemaVersion: 1
nav.home: Startseite
```

**After:** That dictionary also gives the four texts of the not-found page; a site whose locales all
have a core dictionary needs no edit, and may still override the texts. A locale without a core
dictionary also names its own language, `language.<code>`, in the dictionary of every locale of the site:

```yaml
# src/i18n/de.yaml (excerpt)
schemaVersion: 1
nav.home: Startseite
language.de: Deutsch
notFound.title: Seite nicht gefunden
notFound.heading: Seite nicht gefunden
notFound.text: Unter dieser Adresse gibt es keine Seite.
notFound.home: Zur Startseite
```

**Order:** Before the first build on this release; the edit needs nothing else first.

**Writers:** none.

**Verify:** `astro build` passes without `i18n (<locale>): missing keys: notFound.…`, and
`dist/<locale>/404.html` shows the texts.

### `title`, `description`, `excerpt`, `alt`, `caption`, `categories[].label`, `tags[].label`, `places[].name`, `<dimension>[].label`, `slides[].copy.title`, `slides[].copy.description`

**Before:** The API snapshot gave every localized text the same digest of its check, whether it
rejects a blank text or not:

```yaml
# src/content/photos/<id>.yaml (excerpt)
title:
    en: Harbour at dawn
description:
    en: ''
```

**After:** The digests of these fields change once, because the digest now covers the `required`
setting the check captured; what the fields accept is unchanged, so the same file stays valid. A
required text (an album's or a photo's `title`, a label, a place name, a slide's copy) was already
rejected when blank, and a site that still has one fills it in:

```yaml
# src/content/photos/<id>.yaml (excerpt)
title:
    en: Harbour at dawn
description:
    en: ''
```

**Order:** Any time; no other step depends on it.

**Writers:** none.

**Verify:** `astrum-scena check content` and `astro build` pass.

## [0.7.1]

### `--content-gap-*`

**Before:** A theme gives the spacing scale of the content blocks any CSS length, `rem` and `em`
included, and the core never reads it:

```css
/* src/theme/theme.css (excerpt) */
--content-gap-small: 0.5rem;
```

**After:** Each of `--content-gap-none`, `-tiny`, `-small`, `-medium` and `-large` has one value in
px, which the build reads to count a Gallery's columns for its `sizes`; any other value fails the
build with the file and the token (`src/theme/theme.css: --content-gap-small needs one value in px,
…`):

```css
/* src/theme/theme.css (excerpt) */
--content-gap-small: 8px;
```

**Order:** Before the first build on this release; the edit needs nothing else first.

**Writers:** none.

**Verify:** `astro build` passes, and `grep -n -- '--content-gap-' src/theme/theme.css` shows each of
the five tokens once, with a px value.

## [0.6.19]

### `@picasso-ai/astrum-scena/mdx`

**Before:** The core's MDX components (`Gallery`, `WrapAround`, `PrivacyController`) have no types
in the site: the editor offers no props for them in `.mdx` and does not flag a wrong one, which only
the build reports.

**After:** No edit is required for a site whose `tsconfig.json` includes `.astro/types.d.ts`, as
Astro's starter and the demo's do: the integration adds a reference to the new entry point
`@picasso-ai/astrum-scena/mdx` there, which declares the global `MDXProvidedComponents` with the
props of each component's schema. A site whose `tsconfig.json` leaves the file out adds it. The MDX
language server reports a wrong prop in an `.mdx` body only with `"mdx": { "checkMdx": true }` in the
site's `tsconfig.json`, which the core's preset does not set; without it the editor still completes
the props:

```json
{
	"extends": "@picasso-ai/astrum-scena/tsconfig.json",
	"include": [".astro/types.d.ts", "**/*"],
	"exclude": ["dist"],
	"mdx": { "checkMdx": true }
}
```

**Order:** Any time after moving to this release, before the next `astro check`.

**Writers:** `astro sync`, `astro check` or `astro dev` of this release regenerate `.astro/types.d.ts`
and the integration's `mdx.d.ts` under `.astro/integrations/`; both stay out of version control.

**Verify:** `pnpm typecheck` passes, and `.astro/types.d.ts` references the integration's `mdx.d.ts`,
which holds `/// <reference types="@picasso-ai/astrum-scena/mdx" />`; with `checkMdx` on, the editor
reports `position="wrong"` on a `<WrapAround>` of an `.mdx` body as an error (`astro check` does not
check `.mdx` bodies; the build rejects the prop).

## [0.6.18]

### `site.theme.favicon.file`

**Before:** The core links its neutral favicon, a rounded square with a disc in
`theme.favicon.background` and `theme.favicon.foreground`, and a site cannot serve its own icon:

```yaml
# site.yaml (excerpt)
theme:
    favicon:
        background: '#1b1b1f'
        foreground: '#fcbf00'
```

**After:** No edit of `site.yaml` is required: without `file` the core links the same neutral
favicon. A site that has its own icon puts it in `public/` and names it, relative to `public/`, in
`theme.favicon.file` (an `.svg`, `.png` or `.ico` file); the pages then link it from the site root
with the type of its extension, and the build and `astro dev` fail when the file is missing:

```yaml
# site.yaml (excerpt), a site with public/favicon.svg
theme:
    favicon:
        file: favicon.svg
```

**Order:** Any time after moving to this release; with `file`, put the icon in `public/` before the
next build, and run `pnpm config:resolve` after editing `site.yaml`.

**Writers:** `pnpm config:resolve` of this release, only when `file` is set; a site without it keeps
its lock.

**Verify:** `pnpm check:config-lock` and `pnpm build` pass; with `file`, every built page has
`<link rel="icon" href="/favicon.svg" type="image/svg+xml">` (the name and type of the site's file),
without it the same favicon data URI as before.

## [0.6.17]

### `site` and `i18n` of `astro.config`

**Before:** The site's `astro.config.mjs` sets `site` or `i18n`. The integration always replaced both
with the values of `site.yaml` (`origin` and `content.locales`, whose first locale is the default
one), so the build never used them:

```js
// astro.config.mjs
export default defineConfig({
	site: 'https://photos.example.com',
	i18n: { locales: ['en', 'ru'], defaultLocale: 'en', fallback: { ru: 'en' } },
	integrations: [astrumScena()],
})
```

**After:** `astro.config.mjs` sets neither, and the build fails on either one in `astro:config:setup`
with `astro.config sets what the core takes from site.yaml: …; remove them from astro.config`.
`site.yaml` already holds the values the build used, so nothing moves into it. The `i18n` fields
that have no `site.yaml` field (`fallback`, `domains`, `routing`) were not applied before either and
are not applied now:

```js
// astro.config.mjs
export default defineConfig({
	integrations: [astrumScena()],
})
```

**Order:** Before the first build with this release, delete `site` and `i18n` from
`astro.config.mjs`. Neither `astrum-scena config resolve` nor the image pipeline is rerun.

**Writers:** none

**Verify:** `astro build` passes, and `dist/` holds the same pages as the last build with the
previous release.

### `<script type="module" is:inline>` in built pages

**Before:** A replacement point (`src/overrides/<point>.astro`) or an MDX document of the site
carries an inline module script, which the build accepted although the CSP breaks it after a
ClientRouter navigation:

```astro
<!-- src/overrides/logo.astro (excerpt) -->
<script type="module" is:inline>
	document.documentElement.dataset.logo = 'ready'
</script>
```

**After:** The build fails in `astro:build:done` with `inline <script type="module"> on built pages:
…`, listing every such page relative to `dist/`. The script drops `is:inline`, so Astro bundles it
into a file, or the site loads it by `src`:

```astro
<!-- src/overrides/logo.astro (excerpt) -->
<script>
	document.documentElement.dataset.logo = 'ready'
</script>
```

**Order:** Before the first build with this release, in any order with the other entries.

**Writers:** none

**Verify:** `astro build` passes.

### `--color-background`, `--color-foreground`, `--color-menulink`, `--color-menulink-hover`

**Before:** A token a utility class of the core is built on (`text-menulink`, `bg-background`, …) is
declared in the site's theme only in `:root` or another rule. The build passed, but Tailwind
generates such a utility only from a token declared inside `@theme`, so the element silently lost
its color:

```css
/* src/theme/theme.css (excerpt) */
:root {
	--color-menulink: rgba(255, 255, 255, 0.7);
}
```

**After:** The core's `api-snapshot/tokens.json` marks these tokens `theme`, and the build and
`astro dev` fail with `src/theme/theme.css: tokens a core utility is built on must be declared inside
@theme { … }, not only in :root or another rule: …` until each is declared at least once inside
`@theme`. An override in `[data-theme='light']` or `:root` stays allowed beside a plain `@theme`
declaration; `@theme inline` must not be used for a token the site overrides, since Tailwind then
writes the value into the utility and the override has no effect:

```css
/* src/theme/theme.css (excerpt) */
@theme {
	--color-menulink: rgba(255, 255, 255, 0.7);
}
[data-theme='light'] {
	--color-menulink: #1b1b1f;
}
```

**Order:** Before the first build with this release, in any order with the other entries.

**Writers:** none

**Verify:** `astro build` passes, and the menu link, theme toggle and page colors look as before.

### color literals in `.tsx` and `.jsx` components

**Before:** `astrum-scena check color-literals` read only `.css` and `.astro` files, so a site's
React component carried a color literal in its inline style unnoticed:

```tsx
// src/components/badge.tsx (excerpt)
export const Badge = () => <b style={{ color: '#fff', borderColor: 'red' }} />
```

**After:** The check also reads `.tsx` and `.jsx`: a hex color or color function anywhere in the
file, and a named color in a `style` value, fail it with `file:line: value`. The component reads a
token the theme declares (one of the core's `api-snapshot/tokens.json`) with `var()` instead:

```tsx
// src/components/badge.tsx (excerpt)
export const Badge = () => (
	<b style={{ color: 'var(--color-contrast)', borderColor: 'var(--color-accent)' }} />
)
```

**Order:** Before the first `astrum-scena check color-literals` with this release, in any order with
the other entries.

**Writers:** none

**Verify:** `astrum-scena check color-literals` reports OK.

### `configDigest` of `src/generated/images-release.json`, `IMAGE_DIGEST_VERSION` 2

**Before:** `configDigest` hashed version 1 of the core's projection of the `images` section of
`site.yaml`, which also held `publicOrigin`, `publicPath`, `archive.ignoreDirs` and the constant
`version: 2` of the former `config/images.yaml`. Moving the derivatives to another media domain or
path, or skipping another archive directory, changed the digest and made the release stale, although
no byte of a derivative changed:

```json
// src/generated/images-release.json (excerpt)
{
	"active": true,
	"configDigest": "<sha256 of the version 1 projection>",
	"manifest": { "configDigest": "<sha256 of the version 1 projection>", "photos": { … } }
}
```

**After:** Version 2 hashes only the fields encoding reads (`formats`, `ladder`, `rights`, `privacy`,
`watermark`), so `publicOrigin`, `publicPath` and `archive.ignoreDirs` no longer reach it. The same
config gets a new digest, and until the descriptor carries it `astrum-scena check images-policy`,
`check image-files`, `images activate --release` and `images check-live` report it stale. Run
`astrum-scena images activate --redigest`: it rewrites both `configDigest` fields of the descriptor
to the version 2 digest without re-encoding, only when the descriptor's digest is the version 1 digest
of the current config. A descriptor cut from another config is left unchanged, and the command fails
naming both digests; that release is rebuilt the usual way: `images build`, then `images sync` (or
the site's own copy of the derivatives into its media directory), then `images activate --release`.
A cache release under `.cache/images/releases/` built before the move keeps the version 1 digest:
`images sync` and `images activate --release` reject it, and `images check-derivatives` can no longer verify it
against the current config, so checking the derivatives offline after the move needs a rebuild.

```json
// src/generated/images-release.json (excerpt)
{
	"active": true,
	"configDigest": "<sha256 of the version 2 projection>",
	"manifest": { "configDigest": "<sha256 of the version 2 projection>", "photos": { … } }
}
```

**Order:** After installing this release and before any other image command, with `site.yaml` and
`site.lock.yaml` unchanged since the descriptor was cut (the image commands read the lock):
`astrum-scena check config-lock` must pass first. Change the media domain or the archive directories
only after the move. A site that already changed `publicOrigin`, `publicPath` or
`archive.ignoreDirs` puts the old value back in `site.yaml`, runs `astrum-scena config resolve`,
runs `--redigest`, then makes the change again and resolves the lock once more. Commit the rewritten
descriptor; the derivatives, `src/generated/images-public.json` and the bucket stay as they are.

**Writers:** `astrum-scena images activate --redigest` from this release; a second run writes
nothing and reports `already current`.

**Verify:** `astrum-scena check images-policy` reports OK; a site that serves its images itself also
gets OK from `astrum-scena check image-files`, and a site with `publicOrigin` from
`astrum-scena images check-live`, since `check image-files` checks nothing for it. `git diff` shows
only the two `configDigest` lines of `src/generated/images-release.json`.

## [0.6.11]

### `site.content.taxonomy`, `src/content/config/categories.yaml`, `places` of `src/content/config/places.yaml`

**Before:** The album categories (`series`, `places`), the place kinds (`country`, `region`,
`locality`) and the tag kinds (`subject`, `condition`, `motif`, `moment`, `technique`) are fixed in
the core, `site.lock.yaml` has no taxonomy, and `src/content/config/categories.yaml` may label only
some of the categories:

```yaml
# site.lock.yaml (excerpt)
site:
    content:
        locales:
            - en
        referenceLocale: en
```

```yaml
# src/content/config/categories.yaml, on a site with `locales: [en]`
schemaVersion: 2
categories:
    - id: series
      label:
          en: Series
```

**After:** The lists come from `site.yaml` `content.taxonomy` (optional; `categories`, `placeKinds`
and `tagKinds`, each a non-empty list of distinct kebab-case ids that replaces the default whole), and
the core's defaults are the lists above. `site.lock.yaml` holds the effective lists; a lock without
them fails with `site.lock.yaml: site.content.taxonomy: missing; run astrum-scena config resolve`.
The rank of a place kind is its position in `placeKinds`, and `places.yaml` follows it: a place of
the first kind has no `parentId`, any other has one, and a parent in the file has a lower rank;
otherwise it fails with the path, e.g. `places.2.parentId: a locality place requires a parentId
(content.taxonomy.placeKinds [country, region, locality])`.
`categories.yaml` labels exactly the declared categories: an undeclared id fails with
`categories.1.id: "studies" is not one of content.taxonomy.categories [series, places]` and a
declared one without a label with
`src/content/config/categories.yaml: categories: missing "places" of content.taxonomy.categories [series, places]`.
A site that keeps the defaults and labels both categories edits nothing; one that labels only some
either labels the rest or declares only those it uses:

```yaml
# site.lock.yaml (excerpt)
site:
    content:
        locales:
            - en
        referenceLocale: en
        taxonomy:
            categories:
                - series
                - places
            placeKinds:
                - country
                - region
                - locality
            tagKinds:
                - subject
                - condition
                - motif
                - moment
                - technique
```

```yaml
# site.yaml (excerpt), a site with only the series category
content:
    locales:
        - en
    referenceLocale: en
    taxonomy:
        categories:
            - series
```

**Order:** Before the first build with this release: declare `content.taxonomy` in `site.yaml` when
the site needs other lists than the defaults, make `categories.yaml` label exactly the declared
categories and give every place of `places.yaml` a parent as its kind requires, then run `astrum-scena config resolve`, which writes `site.content.taxonomy` into
`site.lock.yaml`. Do not rerun the image pipeline: the image digests do not read the taxonomy.

**Writers:** `astrum-scena config resolve` of this release.

**Verify:** `astrum-scena check config-lock` and `astrum-scena check content` pass; `git diff
site.lock.yaml` adds only `site.content.taxonomy`, and a site without `content.taxonomy` in
`site.yaml` builds the same pages with the same markup as before.

### `site`, `site.yaml`, `src/content/photos/**/*.{yaml,yml}`

**Before:** `site.lock.yaml` has no dimensions under `site.content.taxonomy`, and the theme declares
no `--color-dimension-*` token:

```yaml
# site.lock.yaml (excerpt)
site:
    content:
        taxonomy:
            tagKinds:
                - subject
```

**After:** `site.content.taxonomy.dimensions` is part of the lock, `{}` for a site without
dimensions; a lock without it fails with `site.lock.yaml: site.content.taxonomy.dimensions: missing;
run astrum-scena config resolve`. A site that declares no dimensions edits nothing else: its photos
need no `dimensions` and its theme no new token. A site that declares one adds its label (and
optionally a Lucide icon) to `site.yaml`, its dictionary `src/content/config/<id>.yaml`, the theme
token `--color-dimension-<id>` and the values on its photos; a photo with a repeated value in one
dimension fails with `dimensions.<id>.1: repeats "<value>"`:

```yaml
# site.lock.yaml (excerpt), a site without dimensions
site:
    content:
        taxonomy:
            tagKinds:
                - subject
            dimensions: {}
```

```yaml
# site.yaml (excerpt), a site with an events dimension
content:
    taxonomy:
        dimensions:
            events:
                label:
                    en: Events
                icon: calendar-days
```

```yaml
# src/content/config/events.yaml
schemaVersion: 1
events:
    - id: tide-fair
      label:
          en: Tide Fair
```

```css
/* src/theme/theme.css (excerpt) */
:root {
	--color-dimension-events: #7fc4ff;
}
```

```yaml
# src/content/photos/wide-tide.yaml (excerpt)
dimensions:
    events:
        - tide-fair
```

**Order:** Together with the `site.content.taxonomy` entry above and before the first build with
this release: declare any dimension in `site.yaml`, write its dictionary and theme token, then run
`astrum-scena config resolve`, which writes `site.content.taxonomy.dimensions` into `site.lock.yaml`,
and only then refer to the values from the photos. Do not rerun the image pipeline: the image digests
do not read the taxonomy.

**Writers:** `astrum-scena config resolve` of this release.

**Verify:** `astrum-scena check config-lock` and `astrum-scena check content` pass; `git diff
site.lock.yaml` adds only `site.content.taxonomy.dimensions` (`{}` without dimensions), and a site
without dimensions builds the same photo pages with the same markup as before.

## [0.6.10]

### `schemaVersion` 4 of `site.yaml`, `site.yaml`, `site`, `site.schemaVersion`, `privacy.controller.name.(keys)`, `privacy.controller.name.en`, `privacy.controller.name.ru`, `seo.description.(keys)`, `seo.description.en`, `seo.description.ru`, `site.privacy.controller.name.(keys)`, `site.privacy.controller.name.en`, `site.privacy.controller.name.ru`, `site.seo.description.(keys)`, `site.seo.description.en`, `site.seo.description.ru`

**Before:** `site.yaml` has `schemaVersion: 3`. `privacy.controller.name` and `seo.description`
always hold an `en` and a `ru` text, whatever `content.locales` lists, and the other config texts
(`identity`, `menu.items[].label`, `social[].label`) may carry a locale the site does not build:

```yaml
# site.yaml (excerpt)
schemaVersion: 3
content:
    locales:
        - en
    referenceLocale: en
privacy:
    controller:
        name:
            en: Example Person
            ru: Пример Человека
seo:
    description:
        en: Photographs by Example.
        ru: Фотографии Примера.
```

**After:** `site.yaml` has `schemaVersion: 4`; version 3 fails with
`site.yaml: schemaVersion 3 is not supported; supported: 4; see UPGRADING.md`. Every config text,
`privacy.controller.name` and `seo.description` included, holds exactly the locales of
`content.locales`: a missing one fails with
`site.yaml: seo.description.ru: missing the "ru" text required by content.locales` and another one
with `site.yaml: privacy.controller.name.ru: not one of content.locales [en]`. A site with two
locales changes only the number; a one-locale site deletes the texts of the other locale.

```yaml
# site.yaml (excerpt)
schemaVersion: 4
content:
    locales:
        - en
    referenceLocale: en
privacy:
    controller:
        name:
            en: Example Person
seo:
    description:
        en: Photographs by Example.
```

**Order:** In one commit with the content entry below, before the first build with this release:
edit `site.yaml`, then run `astrum-scena config resolve`, which writes `site.schemaVersion: 4` into
`site.lock.yaml` (the lock's own `schemaVersion` stays 1) once the collection versions of the entry below are raised. Do not rerun the image
pipeline: `configDigest` does not read these sections.

**Writers:** `astrum-scena config resolve` of this release.

**Verify:** `astrum-scena check config-lock` (`pnpm check:config-lock` in the demo) passes; on a
two-locale site `git diff site.yaml` shows only the `schemaVersion` line, and the site builds the same
pages with the same markup as before.

### `collections.albums`, `collections.photos`, `schemaVersion` 2 of `src/content/config/categories.yaml`, `places.yaml`, `tags.yaml` and `src/content/featured/home.yaml`, `title`, `title.(keys)`, `title.en`, `title.ru`, `description`, `description.(keys)`, `description.en`, `description.ru`, `excerpt`, `excerpt.(keys)`, `excerpt.en`, `excerpt.ru`, `caption`, `caption.(keys)`, `caption.en`, `caption.ru`, `alt`, `alt.(keys)`, `alt.en`, `alt.ru`, `categories[].label`, `categories[].label.(keys)`, `categories[].label.en`, `categories[].label.ru`, `places[].name`, `places[].name.(keys)`, `places[].name.en`, `places[].name.ru`, `tags[].label`, `tags[].label.(keys)`, `tags[].label.en`, `tags[].label.ru`, `slides[].copy.title`, `slides[].copy.title.(keys)`, `slides[].copy.title.en`, `slides[].copy.title.ru`, `slides[].copy.description`, `slides[].copy.description.(keys)`, `slides[].copy.description.en`, `slides[].copy.description.ru`, `CoreCollections`

**Before:** The localized fields of the albums and photos, the labels and names of the taxonomy
files and the inline copy of the featured slides are `{en, ru}` pairs, both required on every site;
the lock reads the two collections at version 1 and the four files carry `schemaVersion: 1`:

```yaml
# site.lock.yaml (excerpt)
collections:
    albums: 1
    photos: 1
```

```yaml
# src/content/config/tags.yaml
schemaVersion: 1
tags:
    - id: dusk
      label:
          en: Dusk
          ru: Сумерки
      kind: moment
```

```yaml
# src/content/photos/harbor-dawn.yaml (excerpt), on a site with `locales: [en]`
title:
    en: Harbor at Dawn
    ru: Гавань на рассвете
```

**After:** Each of these fields holds exactly the locales of `content.locales`, the same rule as the
config texts: `src/content/photos/harbor-dawn.yaml: title.ru: not one of content.locales [en]` for
another locale, `alt.ru: missing the "ru" text required by content.locales` for a missing one; an
optional field (`excerpt`, `caption`, `alt`, a photo's `description`) may still be left out, and a
`title` may not be blank in any locale. The collections `albums` and `photos` are at version 2 in the
lock, and the four files at `schemaVersion: 2`; an older version fails with
`site.lock.yaml: collections.albums: version 1 is not supported; supported: 2; see UPGRADING.md` or
`src/content/config/tags.yaml: schemaVersion 1 is not supported; supported: 2; see UPGRADING.md`. A
site with two locales changes only the numbers; a one-locale site deletes the texts of the other
locale from every album, photo, taxonomy entry and inline slide copy. `src/content.config.ts` stays
`defineCoreCollections()`, which now builds the two schemas from the lock, and the type
`CoreCollections` names them by their new types.

```yaml
# site.lock.yaml (excerpt)
collections:
    albums: 2
    photos: 2
```

```yaml
# src/content/config/tags.yaml, on a site with `locales: [en]`
schemaVersion: 2
tags:
    - id: dusk
      label:
          en: Dusk
      kind: moment
```

```yaml
# src/content/photos/harbor-dawn.yaml (excerpt), on a site with `locales: [en]`
title:
    en: Harbor at Dawn
```

```yaml
# src/content/albums/harbor.yaml (excerpt), on a site with `locales: [en]`
title:
    en: Harbor
description:
    en: Mornings at the old harbor.
excerpt:
    en: Mornings at the harbor.
```

```yaml
# src/content/featured/home.yaml (excerpt), on a site with `locales: [en]`
schemaVersion: 2
slides:
    - id: harbor
      copySource: inline
      copy:
          title:
              en: Harbor
          description:
              en: Mornings at the old harbor.
```

**Order:** In one commit with the `site.yaml` entry above, before the first build with this release:
set `albums` and `photos` under `collections` of `site.lock.yaml` to `2` (resolve keeps the versions
a lock holds, so this is the step that raises them), set `schemaVersion: 2` in the three taxonomy files and in `src/content/featured/home.yaml` when the
site has one, delete
the texts of a locale the site does not build, then run `astrum-scena config resolve`. Do not rerun
the image pipeline: the image digests do not read these fields.

**Writers:** `astrum-scena config resolve` of this release.

**Verify:** `astrum-scena check content` and `astrum-scena check config-lock` pass, and the site
builds (`astro build`), which is what reads `src/content/featured/home.yaml`; on a two-locale site
`git diff` shows only the version lines, the site builds the same pages with the same markup as
before, and its visual baselines, if it has any, pass unchanged.

### `content`, `content.locales[]`, `content.locales[0]`, `content.referenceLocale`, `identity.title.(keys)`, `identity.photoAlt.(keys)`, `identity.copyright.holder.(keys)`, `menu.items[].label.(keys)`, `social[].label.(keys)`, `site.content`, `site.content.catalog`, `site.content.locales[]`, `site.content.locales[0]`, `site.content.referenceLocale`, `site.identity.title.(keys)`, `site.identity.photoAlt.(keys)`, `site.identity.copyright.holder.(keys)`, `site.menu.items[].label.(keys)`, `site.social[].label.(keys)`, `locale`

**Before:** A locale is one of the codes the core lists (`en`, `ru`), with the core's fixed `og:locale`,
Intl tag, font script and glyph width; `site.yaml` cannot change them, and `site.lock.yaml` holds
only the list and the reference locale:

```yaml
# site.lock.yaml (excerpt)
site:
    content:
        locales:
            - en
            - ru
        referenceLocale: en
```

**After:** A locale is any code of two or three lowercase letters that has an entry in the catalog:
the core's defaults for `en` and `ru`, overridden field by field and extended with new codes in
`site.yaml` `content.catalog` (optional; a new code needs `script`, `ogLocale`, `intl` and
`charWidthPx`, and `script` is `latin` or `cyrillic`). A locale without an entry fails with
`site.yaml: content.locales.0: "de" has no entry in the catalog; add content.catalog.de`, a malformed
code with `expected a locale code of two or three lowercase letters`. The lock holds the effective
entry of each locale of `content.locales` and of `en`, the language of `/status/`; a lock without it
fails with `site.lock.yaml: site.content.catalog: missing; run astrum-scena config resolve`. A
content file's `locale` and the keys of the config texts accept any code of that format, and the
loader still checks them against `content.locales`. A site that keeps the defaults edits nothing:

```yaml
# site.lock.yaml (excerpt)
site:
    content:
        locales:
            - en
            - ru
        referenceLocale: en
        catalog:
            en:
                script: latin
                ogLocale: en_US
                intl: en-US
                charWidthPx: 7.1
            ru:
                script: cyrillic
                ogLocale: ru_RU
                intl: ru-RU
                charWidthPx: 8.1
```

```yaml
# site.yaml (excerpt), a site that announces British English
content:
    locales:
        - en
    referenceLocale: en
    catalog:
        en:
            ogLocale: en_GB
```

**Order:** After the entries above, before the first build with this release: run
`astrum-scena config resolve`, which writes `site.content.catalog` into `site.lock.yaml`. Do not
rerun the image pipeline: the image digests do not read the catalog.

**Writers:** `astrum-scena config resolve` of this release.

**Verify:** `astrum-scena check config-lock` passes; `git diff site.lock.yaml` adds only
`site.content.catalog`, and a site without `content.catalog` in `site.yaml` builds the same pages
with the same markup as before.

## [0.6.9]

### `schemaVersion` in every site file the core reads, `version` of `config/images.yaml`, `src/content/config/image-sets.yaml`

**Before:** The site files carry no version, except `config/images.yaml`, which has `version: 2`:

```yaml
# config/images.yaml
version: 2
publicPath: /media
```

```yaml
# src/content/config/tags.yaml
tags:
    - id: dusk
```

**After:** Every site file the core reads starts with a `schemaVersion`. `config/images.yaml` renames
its `version` to `schemaVersion: 2`; `src/config/site.yaml`, `src/config/seo.yaml`,
`src/content/config/categories.yaml`, `places.yaml`, `tags.yaml`, `image-sets.yaml` and
`src/content/featured/home.yaml` add `schemaVersion: 1`; the generated
`src/generated/images-public.json` and `src/generated/images-release.json` add a top-level
`"schemaVersion": 1`, as their last key, since the files keep their keys sorted. An
`image-sets.yaml` without sets holds only its `schemaVersion`; an empty one now fails. A missing
`featured/home.yaml` stays valid, and the content collections (`albums`, `photos`, `articles`,
`pages`, `legal`) are not versioned.

```yaml
# config/images.yaml
schemaVersion: 2
publicPath: /media
```

```yaml
# src/content/config/tags.yaml
schemaVersion: 1
tags:
    - id: dusk
```

**Order:** Edit every file in one commit together with the one-`site.yaml` entry below, before the
first build with this release: the build fails until both are applied. Edit the two
generated JSON files by hand rather than rerunning the image pipeline: `configDigest` still hashes
the version under the key `version`, so it stays the same and no derivative is re-encoded.

**Writers:** none.

**Verify:** The build and `pnpm check:image-files` are checked on the combined result, as the
one-`site.yaml` entry below describes. `git diff` of `src/generated/images-release.json` shows only the added
`schemaVersion` line and the comma before it, with `configDigest` unchanged. A file left without the
field fails with `<path>: missing schemaVersion; supported: <versions>`.

### `src/config/site.yaml`, `src/config/seo.yaml`, `config/images.yaml` into one `site.yaml`

**Before:** The config the core reads is split into three files with a version each:

```yaml
# src/config/site.yaml
schemaVersion: 1
origin: https://example.com
```

```yaml
# src/config/seo.yaml
schemaVersion: 1
description:
    en: Photographs by Example.
```

```yaml
# config/images.yaml
schemaVersion: 2
publicPath: /media
```

**After:** One `site.yaml` at the site root, next to `astro.config.mjs`, with `schemaVersion: 2`.
The content of `src/config/site.yaml` stays at the top level; `seo.yaml` and `images.yaml` become
its `seo` and `images` sections, nested as they are, without their own `schemaVersion`. Delete the
three old files: the core fails while any of them is left, naming it, for example
`config/images.yaml: folded into site.yaml (images); see UPGRADING.md`. A `site.yaml` still at
`schemaVersion: 1` fails with `site.yaml: schemaVersion 1 is not supported; supported: 2; see UPGRADING.md`, and an
unknown key anywhere in the file fails with its full path, such as
`site.yaml: images.ladder.widthz: unrecognized key`. Every field outside the site's own data has a
core default (the site config of `packages/core/docs/customization.md`), so values equal to it may be dropped, but
need not be.

```yaml
# site.yaml
schemaVersion: 2
origin: https://example.com
seo:
    description:
        en: Photographs by Example.
images:
    publicPath: /media
```

**Order:** After the `schemaVersion` entry above, in the same commit, before the first build with
this release. A script that sets `SITE_CONFIG_PATH` points it at the new file. Do not rerun the image
pipeline: `configDigest` keeps the `2` of the old file's version as a constant, so it stays the same
and no derivative is re-encoded.

**Writers:** none.

**Verify:** The site builds, and `pnpm check:image-files` (in the demo) or the site's own image
tooling reports the release descriptor current, since `configDigest` did not change; `git status`
shows the three old files deleted and `site.yaml` added, and `src/generated/images-*.json` unchanged.

### `site.lock.yaml`

**Before:** The site has only `site.yaml`, and the build merges it with the core defaults on every
run, so a new default of the core changes the site without a diff:

```yaml
# site.yaml
schemaVersion: 2
origin: https://example.com
viewer:
    counter: on
```

**After:** Next to `site.yaml` the site commits `site.lock.yaml`, the effective config that
`pnpm config:resolve` writes from it: `site.yaml` with every core default filled in, under `site`,
and the version of each content collection, under `collections`. The build, `astro dev`, the
commands and the gates read only the lock and never compare it with `site.yaml`; without it they fail
with `site.lock.yaml: missing; run pnpm config:resolve`. The lock is strict: an unknown key, a
missing branch (`site.lock.yaml: site.viewer.counter: missing; run pnpm config:resolve`) or a
collection version the core does not read fails. It is never edited by hand: after every edit of
`site.yaml`, and after moving to a core with other defaults, rerun the command and commit both files.

```yaml
# site.lock.yaml
# generated by pnpm config:resolve from site.yaml and the core defaults; do not edit
schemaVersion: 1
collections:
    albums: 1
    articles: 1
    legal: 1
    pages: 1
    photos: 1
site:
    schemaVersion: 2
    origin: https://example.com
    viewer:
        counter: on
        # …and every other field at its default
```

**Order:** After the one-`site.yaml` entry above, in the same commit, before the first build with
this release: run `pnpm config:resolve` once `site.yaml` is in place. A script that set
`SITE_CONFIG_PATH` to build from another `site.yaml` puts that file in a directory of its own inside
the repository, runs `pnpm config:resolve --site <dir>` and sets `SITE_LOCK_PATH` to the
`site.lock.yaml` it writes there (a relative path resolves against the site root). Do not rerun the image pipeline: the effective image config is the same, so
`configDigest` stays the same and no derivative is re-encoded.

**Writers:** `pnpm config:resolve` of this release.

**Verify:** `pnpm check:config-lock` passes, and a second `pnpm config:resolve` leaves `git diff`
empty. The site builds, `pnpm check:image-files` (in the demo) or the site's own image tooling
reports the release descriptor current, and `git status` shows only `site.lock.yaml` added.

### `images.rights.source`, `images.rights.webStatement`, `site.images.rights.source`, `site.images.rights.webStatement`

**Before:** `site.yaml` writes the domain of `origin` again in the two rights fields that the image
pipeline embeds in the XMP of every derivative:

```yaml
# site.yaml (excerpt)
origin: https://example.com
images:
    rights:
        copyright: © Example
        source: example.com
        webStatement: https://example.com/rights/
```

**After:** No action is required. The core derives both fields from `origin` when `site.yaml` leaves
them out (`source` is its host, `webStatement` the URL of `/rights/` on it) and writes them into
`site.lock.yaml`, where both stay required; a written value still overrides the derivation. Both
lines may be deleted when they equal the derived values; a site that keeps other values, such as the
old domain after a move, keeps writing them.

```yaml
# site.yaml (excerpt)
origin: https://example.com
images:
    rights:
        copyright: © Example
```

**Order:** Any time after the `site.lock.yaml` entry above, in a commit of its own or with it: delete
the two lines, then run `pnpm config:resolve`. Do not rerun the image pipeline.

**Writers:** `pnpm config:resolve` of this release.

**Verify:** `pnpm config:resolve` leaves `site.lock.yaml` unchanged (`git diff` shows only the two
deleted lines of `site.yaml`), `pnpm check:config-lock` passes, and `pnpm check:image-files` (in the
demo) or the site's own image tooling reports the release descriptor current, since `configDigest`
did not change. If `site.images.rights.source` or `webStatement` in the lock changes, the written
values differed from the derived ones: restore those lines.

### `src/assets/brand/brand-logo.svg`, `src/assets/brand/menu-logo.svg` layers

**Before:** The core drew a fixed list of fragment ids from the brand files, wherever in the file each
id sat, and took the `viewBox` from its own list:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 144">
	<g transform="translate(120 0)">
		<g id="menu-photography" fill="currentColor">…</g>
		<g id="menu-signature" fill="#EE112D">…</g>
	</g>
</svg>
```

**After:** Every element right under the root `<svg>` that has an `id` is a layer, drawn in document
order, and the root must have a `viewBox`; a nested id is no longer drawn, and a file without any
top-level id fails the build. Move each layer to a direct child of the root as it is: `<use>` never
applied the wrapper's attributes, so leaving them behind keeps the drawn logo the same:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 144">
	<g id="menu-photography" fill="currentColor">…</g>
	<g id="menu-signature" fill="#EE112D">…</g>
</svg>
```

**Order:** Before the build with the new core version; independent of the other entries.

**Writers:** none.

**Verify:** `pnpm build` passes without a `src/assets/brand/…: …` error, and the header and the banner
on a phone show the same logo as before.

### `site.theme.favicon`

**Before:** The lock of the site has no `favicon` under `theme`, and the core paints the placeholder
favicon with fixed colors:

```yaml
# site.lock.yaml (excerpt)
site:
    theme:
        default: dark
        toggleVisible: true
```

**After:** No edit of `site.yaml` is required. `theme.favicon.background` and
`theme.favicon.foreground` of `site.yaml` set the two colors of the placeholder favicon (a hex color
or a color function such as `oklch(…)`); left out, they default to the colors the favicon had before,
and resolve writes them into `site.lock.yaml`, where both are required.

```yaml
# site.lock.yaml (excerpt)
site:
    theme:
        default: dark
        toggleVisible: true
        favicon:
            background: '#1b1b1f'
            foreground: '#fcbf00'
```

**Order:** Before the first build with this release, in any commit: run `pnpm config:resolve` and
commit the lock. Do not rerun the image pipeline: `configDigest` does not read the theme.

**Writers:** `pnpm config:resolve` of this release.

**Verify:** `pnpm check:config-lock` passes, `git diff` shows only the `favicon` block added to
`site.lock.yaml`, and the built pages carry the same favicon data URI as before.

### `src/theme/theme.css` tokens

**Before:** The site's theme may declare any custom property; a token the core does not read, a
misspelt one or a `--container-*` layout token is silently ignored:

```css
/* src/theme/theme.css (excerpt) */
@theme {
	--color-accent: #fcbf00;
	--color-logo-dark: #3a86ff; /* read by nothing */
	--container-prose: 700px; /* overridden by the generated layout tokens */
}
```

**After:** The theme declares only the tokens of the core's `api-snapshot/tokens.json`: every
`required` one, and any `optional` one it overrides (the Tailwind tokens the core reads, such as
`--font-sans`). The build and `astro dev` fail with the file and the names on an unknown token
(`src/theme/theme.css: unknown tokens: --color-logo-dark`), a layout token (they are generated from
`layout.*` of `site.yaml`) and a missing required one. A rule of the site's own that needs a private
custom property declares it in the site's own stylesheet, not in the theme.

```css
/* src/theme/theme.css (excerpt) */
@theme {
	--color-accent: #fcbf00;
}
```

**Order:** Before the first build with this release, in any commit: delete or move the tokens the
build names, then build. The image pipeline is not involved.

**Writers:** none.

**Verify:** The site builds, and its built CSS differs from the previous build only by the deleted
declarations; the visual baselines of the site, if it has any, pass unchanged. One exception: the
mono shade of a banner now paints `var(--color-shade)` instead of a fixed `#000`, so a theme whose
`--color-shade` is not black sees its mono banners change; to keep the old look, set
`--color-shade: #000` in the theme.

### `schemaVersion` 3 of `site.yaml`, `modules`, `courses`, `moreDocs`, `moreDocs.course`, `surfaces.coursesIndex`, `banners.surfaces.coursesIndex`, `site`, `site.schemaVersion`, `site.modules`, `site.courses`, `site.moreDocs`, `site.moreDocs.course`, `site.surfaces.coursesIndex`, `site.banners.surfaces.coursesIndex`, `kind` and `courseStatus` of `src/content/pages`, `course.status.archive`, `course.status.current`, `moreDocuments.course.heading`, `moreDocuments.course.label`, `defineCoreCollections`

**Before:** Courses are pages: a course is a file of `src/content/pages` with `kind: course` and,
on the reference locale, `courseStatus`; their settings are top-level sections of `site.yaml`, and
the core's dictionary holds their texts:

```yaml
# site.yaml (excerpt)
schemaVersion: 2
menu:
    items:
        - segment: courses
courses:
    currentFirst: off
moreDocs:
    course:
        source: off
        # …the rest of the block
surfaces:
    coursesIndex:
        kind: grid
banners:
    surfaces:
        coursesIndex: dawn-ridge
```

```yaml
# src/content/pages/night-sky.en.md (frontmatter)
translationKey: night-sky
locale: en
slug: night-sky
title: Night Sky
status: published
kind: course
courseStatus: current
```

```yaml
# src/i18n/en.yaml (excerpt)
schemaVersion: 1
course.status.current: Enrolling
moreDocuments.course.heading: More workshops
```

**After:** Courses are the courses module, enabled by its section `modules.courses` of `site.yaml`,
which now has `schemaVersion: 3`; version 2 fails with
`site.yaml: schemaVersion 2 is not supported; supported: 3; see UPGRADING.md`. The section takes the
course settings under new names: `courses.order` and `courses.currentFirst` keep theirs,
`moreDocs.course` becomes `moreDocs` (still written whole), `surfaces.coursesIndex` becomes
`surface` and `banners.surfaces.coursesIndex` becomes `banner`; `modules: { courses: {} }` enables
the module with all its defaults, which are the old ones. The courses move, file names unchanged, to
`src/content/courses/`, without `kind` (a page with `kind` or `courseStatus` now fails its schema);
`courseStatus` stays on the reference locale. The menu item keeps its segment `courses`. The module's
texts are `courses.*` keys: `courses.title` keeps its name, `course.status.archive` and
`course.status.current` become `courses.status.archive` and `courses.status.current`, and
`moreDocuments.course.heading` and `moreDocuments.course.label` become
`courses.moreDocuments.heading` and `courses.moreDocuments.label`; a site dictionary may write them
only while the module is enabled. `src/content.config.ts` stays one line: `defineCoreCollections()`
adds the `courses` collection while the lock enables the module, and its type now also names it.
A site with a fact-check ledger, `data/factcheck/ledger.yaml`, changes `targetCollection: pages`
to `courses` on the entries of moved courses that it has, and adds none; their `sourceDigest` and
findings stay, since the body is the same. An entry left at `pages` fails
`astrum-scena check factcheck` with
`factcheck "night-sky": targetCollection "pages" disagrees with the document folder "courses"`.

```yaml
# site.yaml (excerpt)
schemaVersion: 3
menu:
    items:
        - segment: courses
modules:
    courses:
        currentFirst: off
        moreDocs:
            source: off
            # …the rest of the block
        surface:
            kind: grid
        banner: dawn-ridge
```

```yaml
# src/content/courses/night-sky.en.md (frontmatter)
translationKey: night-sky
locale: en
slug: night-sky
title: Night Sky
status: published
courseStatus: current
```

```yaml
# src/i18n/en.yaml (excerpt)
schemaVersion: 1
courses.status.current: Enrolling
courses.moreDocuments.heading: More workshops
```

A site without courses writes no `modules` section and removes the `courses` menu item, any
`moreDocs.docs` target with `kind: course` and the files of `src/content/courses/`: the build fails
on each of them while the module is disabled, naming the key or the file
(`src/content/courses: content of module "courses", which is not enabled in site.yaml (modules.courses)`).

**Order:** In one commit, before the first build with this release: edit `site.yaml`, move the
course files with `git mv` and drop their `kind` line, set `targetCollection: courses` on their
entries of the fact-check ledger if it has any, rename the keys of `src/i18n/<locale>.yaml`, then
run `pnpm config:resolve`, which writes `schemaVersion: 3`, `modules` and the `courses` collection
version into `site.lock.yaml`. After a ledger edit, run `astrum-scena content factcheck review`
once both this edit and the ledger entry below are applied, in whichever order: the review packet
names the collection of each document. Do not rerun the image pipeline: `configDigest` does not
read these sections, and `translatedFromDigest` of a moved course stays valid, since its body is
the same.

**Writers:** `pnpm config:resolve` of this release, and `astrum-scena content factcheck review` of
this release after a ledger edit.

**Verify:** `pnpm check:config-lock` passes; `git diff --stat` shows the course files as renames.
With a ledger, `astrum-scena check factcheck` passes once the ledger entry below is applied too; the
courses' part of the ledger diff is only their `targetCollection` lines, and the review packet
`data/factcheck/review.md` changes only in the headings of the moved courses, which now end in
`→ courses`. The site builds the same course pages (`/{locale}/courses/` and
`/{locale}/courses/<slug>/`) with the same markup and sitemap entries as before, and its visual
baselines, if it has any, pass unchanged.

### A `slug` of `src/content/pages` equal to a route segment

**Before:** A generic page whose `slug` is the route segment of the core (`portfolio`, `articles`,
`contacts`) or of an enabled module (`courses`) built nothing of its own: the static route of that
segment took `/{locale}/<slug>/`, so the page was silently lost, whether published or unlisted.

```yaml
# src/content/pages/workshops.en.md (frontmatter)
translationKey: workshops
locale: en
slug: courses
title: Workshops
status: published
```

**After:** The build fails, naming the page and the owner of the segment:
`page "workshops": slug "courses" is the route segment of module "courses"` (or `… of the core`).
Rename the slug in every locale of the page; the page was never served at the old address, so
there is nothing to redirect from it. A segment of a disabled module stays free: with no `modules.courses`, a
page with `slug: courses` builds as before.

```yaml
# src/content/pages/workshops.en.md (frontmatter)
translationKey: workshops
locale: en
slug: workshops
title: Workshops
status: published
```

**Order:** Before the first build with this release, in any order relative to the other entries;
the page's `translatedFromDigest` stays valid, since its body is the same.

**Writers:** none.

**Verify:** The site builds; `/{locale}/<new slug>/` serves the page, and the address of the route
segment still serves the route's own page.

### `config/place-gps-bounds.yaml` into `src/content/config/place-gps-bounds.yaml`, `version` of the place zones, `data/images/masters.jsonl`, `data/images/publication-ledger.jsonl`

**Before:** The image scripts of the site read their own files: the coarse place zones at
`config/place-gps-bounds.yaml` with `version: 1`, and the master registry and the publication ledger
as rows only, one JSON object per line:

```yaml
# config/place-gps-bounds.yaml
version: 1
bounds:
    - placeId: coastland
      box: { south: 0, west: 0, north: 40, east: 40 }
```

```text
{"id":"amber-dunes","masterFilename":"amber-dunes.jpg","masterSha256":"3c20…"}
```

**After:** The core's image commands read them. The place zones move next to `places.yaml`, to
`src/content/config/place-gps-bounds.yaml`, and rename `version` to `schemaVersion: 1`; the file
stays optional, and a zone of a place that `places.yaml` does not list fails `astrum-scena check
place-gps-bounds` with the file and the id. Each `data/images/*.jsonl` file gains one first line,
`{"schemaVersion":1}`; the rows below it keep their bytes, and a row is still appended at the end.
A file left in the old form fails with `<path>: missing schemaVersion; supported: 1`.

```yaml
# src/content/config/place-gps-bounds.yaml
schemaVersion: 1
bounds:
    - placeId: coastland
      box: { south: 0, west: 0, north: 40, east: 40 }
```

```text
{"schemaVersion":1}
{"id":"amber-dunes","masterFilename":"amber-dunes.jpg","masterSha256":"3c20…"}
```

**Order:** Before the first image command of this release, in one commit, in any order relative to
the other entries: `git mv` the zones, edit their `version` line, and prepend the line to each
`.jsonl` file. Do not rerun the image pipeline: neither file enters `configDigest`, so no derivative
is re-encoded and the release descriptor stays as it is.

**Writers:** none.

**Verify:** `astrum-scena check` passes, `place-gps-bounds` included; `git diff` shows the zones
renamed with only the `version` line changed, and one added first line in each `.jsonl` file;
`astrum-scena images check-derivatives` reports the active release as before.

### `version` of `data/factcheck/ledger.yaml`, the fact-check review packet into `data/factcheck/review.md`

**Before:** The fact-check scripts of the site read their own ledger, `data/factcheck/ledger.yaml`
with `version: 1`, and wrote the review packet to `docs/factcheck-review.md`:

```yaml
# data/factcheck/ledger.yaml
version: 1
documents:
    - key: reading-the-light
      targetCollection: articles
      sourceDigest: 3c20…
      findings: []
```

**After:** The core's `astrum-scena content factcheck` commands and the gate `factcheck` of
`astrum-scena check` read and write them. The ledger renames `version` to `schemaVersion: 1`; it
stays optional, and without it the gate passes with nothing to check. `targetCollection` also takes
`courses`, the collection of the courses module. The review packet lives beside the ledger, at
`data/factcheck/review.md`, and the gate fails while it differs from the projection of the ledger.
A ledger left in the old form fails with
`data/factcheck/ledger.yaml: missing schemaVersion; supported: 1`.

```yaml
# data/factcheck/ledger.yaml
schemaVersion: 1
documents:
    - key: reading-the-light
      targetCollection: articles
      sourceDigest: 3c20…
      findings: []
```

**Order:** Before the first fact-check command of this release, in one commit, in any order relative
to the other entries: edit the `version` line of the ledger, delete the old packet, then run
`astrum-scena content factcheck review`, which writes the new one. The finding ids, the source
digests and the documents stay as they are, so nothing needs to be researched again. The image
pipeline is not involved.

**Writers:** `astrum-scena content factcheck review` of this release.

**Verify:** `astrum-scena check factcheck` passes; `git diff` shows the ledger with only the
`version` line changed, the old packet deleted and `data/factcheck/review.md` added.

### The finding ids of `data/factcheck/review.md`

**Before:** The review packet listed each finding without its id, so the owner could not record a
decision from the packet alone:

```md
- `https://example.com/page` — _url_ · status: **dead** · decision: open
    - Доказательство: gone for good
```

**After:** Each finding shows its id, the one `astrum-scena content factcheck decide --set <id>=<status>`
takes. A packet written by the previous release differs from the projection of the ledger, and
`astrum-scena check factcheck` fails until it is written again.

```md
- `https://example.com/page` — _url_ · status: **dead** · decision: open
    - id: `url-3f2a9c1b`
    - Доказательство: gone for good
```

**Order:** Right after installing this release, before the next fact-check command or commit; it is
independent of the other entries. The ledger and the image pipeline are not involved.

**Writers:** `astrum-scena content factcheck review` of this release.

**Verify:** `astrum-scena check factcheck` passes; `git diff` of `data/factcheck/review.md` shows only
added `- id:` lines, one per finding.

### `LintConfig`, `astrumScenaEslint`: no inline config

**Before:** The ESLint preset of the core only banned deep imports, and an inline comment could turn a
rule off:

```js
// eslint-disable-next-line no-restricted-imports
import { x } from '@picasso-ai/astrum-scena/src/lib/x'
```

**After:** The objects of `astrumScenaEslint()` set `linterOptions.noInlineConfig` and the rule
`astrum-scena/no-inline-config`: ESLint ignores every inline config comment (`eslint-disable…`,
`eslint-enable`, `/* eslint … */`, `/* global … */`) and reports each as an error. The code the comment
covered is fixed instead, and the comment removed:

```js
import { x } from '@picasso-ai/astrum-scena'
```

**Order:** With the upgrade of the core, before the site's next lint run; independent of the other
entries, the build and the image pipeline.

**Writers:** none.

**Verify:** The site's ESLint run passes with no `astrum-scena/no-inline-config` error, and
`grep -rn "eslint-disable" src` finds nothing.
