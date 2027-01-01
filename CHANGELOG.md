# Changelog

All notable changes to this project are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
The versions below are those of the npm packages `@picasso-ai/astrum-scena` and `@picasso-ai/astrum-scena-migrate-wp`, released together under one version: `0.y.z`, where a breaking release raises `y` and any other `z`, until the owner releases `1.0.0` by a separate decision with no date, and semver from then on (see `packages/core/docs/versions.md`); the transitions of breaking releases are in `UPGRADING.md`. Entries up to `0.6.8` are versions of the repository alone, and the npm releases start at `0.6.9`; up to `0.8.5` a version was the `0.<epic>.<story>` of the story that released it. These entries were numbered `1.x.y` before, so a `1.x.y` named inside an entry is the former number of the renamed entry, and the git tags of those releases keep their former `v1.<epic>.<story>` names.

## [Unreleased]

## [0.15.0] - 2027-01-01

### Added

- `astrum-scena photos identify` hands the photos of a site to a separate matching tool and carries the owner's decisions from `data/images/photo-matches.json` into the master registry: `matched`, `fallback`, `later`, `skip` or `open`. It checks every decision before the first write and changes nothing when the tool fails. `IMAGES_IDENTIFY_ROOT` names the directory of the tool, `init` writes the script `photos:identify`, and the new guide `photo-identify.md` has the contract of the tool and the order of the work.
- `astrum-scena photos pending` lists the photos that still wait: the temporary ones, those whose master changed or is gone and those without a picture. `photos identify` and `images build` print the same list.
- Temporary photos: a photo decided `later` is published from its fallback copy, found under `IMAGES_FALLBACK_ROOT` or `--fallback`. When its master is found, that one photo is cut again, and its address, albums and texts stay.
- `images build --rebuild` encodes every photo that has a master again; one without keeps its files or is left out.
- `astrum-scena-migrate-wp photos:list` adds an `open` row to the master registry for each imported photo without one, with the path of its fallback copy.
- The import returns `[gallery randset="true"]` without a folder, photo or tag to its text, as a gallery that draws from the photos of every folder that is not private, once `documentMedia` has its `randomGalleries` row: `decisions:draft` proposes the row in a new contract, and the owner adds it to an existing one.
- The CI workflow runs `errata:check` while the migration of a site is open.

### Changed

- **Breaking:** a master is found by its sha256 in one directory, `IMAGES_MASTERS_ROOT`, whatever its name or folder, so files of one name and copies of a master are no longer an error. `images.archive` of `site.yaml` and `site.images.archive` of the lock, `IMAGES_ARCHIVE_ROOT`, `astrum-scena images build --archive <dir>` and `astrum-scena images colormode --archive <dir>` are gone: remove them and run `astrum-scena config resolve`.
- **Breaking:** the statuses `matched`, `fallback`, `later`, `excluded` and `open` of a row of `data/images/masters.jsonl` say where its master comes from, and a new row may carry a status too. `rows[].masterFilename` and `rows[].masterSha256` may be `null` in a new row, and the checks of `rows[]` changed with them. The existing rows stay valid without an edit.
- **Breaking:** the check of `src/content/photos/**/*.{yaml,yml}` for a published photo without `publishedAt` says what to write, and the error names the photo and its file; the import names every such photo at once, with `activationDate`. The rule itself is the same.
- **Breaking:** `astrum-scena-migrate-wp decisions:check` and `import` stop on a draft photo put back into the text of a published document. `documentMedia[]` of `content-decisions.yaml` takes a row of random galleries alone; the rows it had stay valid.
- **Breaking:** `astrum-scena-migrate-wp translations:refresh-digest` returns an approved translation to draft when its digest changes; the owner approves it again before the import takes its text.
- `images build` encodes only the photos whose master or settings changed and takes the others from the active release. A photo without a master no longer stops the others: a published one keeps its files of the active release, a draft is left out, and both are named. The build fails, with the whole list, only for published photos it has no files for. `images colormode` and `images ladder-report --pixels` name such photos and go on.
- A published album is built without its draft photos, and `check content` and the build name the album and the photos. A `<Gallery>` of an image set, of an album or with `randomCount` leaves its drafts out and names them. A draft cover, a draft photo named in a text or on the home page and a gallery left with too few photos stay errors.
- `decisions:check` and `import` name the draft photos of a published album, and those of a random gallery of a published document, in a warning instead of failing, and no longer check their texts. A draft cover and a gallery with fewer published photos at least 4:3 wide than `randomCount` stay errors.

### Removed

- **Breaking:** the master matching of the migration package: `astrum-scena-migrate-wp masters:match`, `astrum-scena-migrate-wp masters:match --root <dir>`, `astrum-scena-migrate-wp masters:match --masters <dir> (required)`, `astrum-scena-migrate-wp masters:match --reconciliation <dir> (required)`, `astrum-scena-migrate-wp masters:match --tracked-output <file>`, `astrum-scena-migrate-wp masters:map`, `astrum-scena-migrate-wp masters:map --root <dir>`, `astrum-scena-migrate-wp masters:map --reconciliation <dir> (required)`, `astrum-scena-migrate-wp normalize --reconciliation <dir>` and `astrum-scena-migrate-wp normalize --uploads <dir>`. `photos:list` and `photos identify` take their place.

## [0.14.5] - 2026-12-30

### Added

- `addresses.planned` of `site.yaml` lists the sections a site does not have yet: `dist check` lets the links to them pass, warns about an address no page links to and fails once the address is built and still listed.
- `migration.strictImport` of `site.yaml`: while it is `true`, `import --check` fails on every edited or missing imported file and names each, and the shared CI workflow runs the check.
- `menu.logoFade: off` keeps the header logo, or the section icon in its place, from fading as the page scrolls.
- The import returns the random galleries of WordPress (`randset="true"`) that name a folder, a tag or photos to their texts as a gallery that draws its photos at random, by the new `randomGalleries` of `documentMedia`; `decisions:draft` proposes them.
- A photo put back into a text takes a side by `position: left` or `right`, on the About page and in every other document; `decisions:draft` reads it from the old text, and `decisions:check` names a photo of the right side without it.
- The import report names each link of an imported text to a page the new site will not have.
- `normalize` marks an entry the old site showed only with a password, and `decisions:draft` asks about it instead of proposing it as published.
- `dist check` warns about a contact form built without a Turnstile site key, which rejects every message; with `--require-form-key`, which the CI of a site it deploys gives, it fails.
- The `preview` job checks that the contact API is closed on `*.pages.dev`.
- `check core-version` fails in CI when the pinned SHA of `site.yml` is not the commit the installed core was built from, and names the right one.
- `check contrast` measures the chips of the taxonomy dimensions, `--color-dimension-*`, on the page background; a chip below 4.5:1 fails.
- The Telegram message of the contact form names the site it was sent from.

### Changed

- `import --bootstrap` follows a changed decision that removes or renames a file: it deletes the files no decision imports any more and names them, only while no imported file is edited.
- `decisions:check` fails on an imported album without a category or with one the site does not have, and on a published About page with a restored photo whose images are not in the active release.
- `errata:check` passes on a site without `errata.yaml`.
- `translations:review` and `translations:refresh-digest` say that the owner reads a stale translation again before its digest is refreshed, since the refresh keeps the approval.
- The skill `import-wp` no longer runs `import --check` between a changed decision and the import, where it could only fail.

### Fixed

- The import keeps the line breaks of a photo description, those written as `<br>` too.
- `decisions:check` counts a photo as shown only when an imported album, a restore or a random gallery shows it, not when the text merely had it.
- The quality report of `normalize` counts the random galleries, not only the documents that have them.
- The infrastructure guide uses one name for its example bucket.

## [0.14.4] - 2026-12-29

### Fixed

- A site that installs `@picasso-ai/astrum-scena-migrate-wp` keeps its `format:check` green: the Prettier preset leaves the skill `import-wp` as `astrum-scena install` writes it, like the skills of the core.

### Changed

- The upgrade guide says what to do when pnpm refuses a release younger than a day.

## [0.14.3] - 2026-12-29

### Added

- `astrum-scena-migrate-wp decisions:draft` writes a first `content-decisions.yaml` over the whole corpus: albums with photos, published articles and the photos they show are imported as drafts, photos uploaded twice are proposed as duplicates, and inline photos get the place in the text they stood at. What the corpus does not settle is a `reviewItems` entry for the owner. It names the texts a repeated upload would lose and never replaces an existing contract.
- Decisions for what an export often holds: `albums[].missingAttachments` imports an album without the photos the corpus lacks, `attachments[].duplicateOf` shows one photo in place of its repeated uploads, and `documentMedia[].restores` puts the photos of any article or page back into its text, not only those of the About page. The review packet and the import report list them.
- `astrum-scena check migration-data`: while the migration phase is open, the data and the reports of the migration may hold no email address, since the git history would keep it. The gate names the file and the line, or a path that holds an address, never the address itself.
- The `AGENTS.md` block of a site gains a rule: a gap of the core or of `migrate-wp` is fixed in the core and the site is upgraded, never worked around in the site. Run `astrum-scena install` after the bump.

### Changed

- `import` and `decisions:check` run without a master registry, so a site can be imported as drafts before its masters are found; a published photo still needs its images in the active release. The number of matched masters counts only registry rows with a file and a digest.
- The editorial, the taxonomy aliases, the translations and the publication input are optional: a missing file is an empty one, though an article marked `translate` still needs its entry in `import-translations.yaml`; `album-editorial.yaml` and `photo-editorial.yaml` may hold empty lists.
- A `decisions:check` that passes names the imported photos no imported album or document shows, which stay after their document is excluded.
- `aboutMedia` is optional: without it the About page is a document like any other. A site of one locale needs no `provenance` for `translationAction: not-needed`.

### Fixed

- A translation that repeats an English reference text is no longer published when only one of the two texts has a restored photo.
- `decisions:check` names at once every place of the decision contract `import` would stop on, among them an action and a collection the import has no way for, which `import` named one at a time.

## [0.14.2] - 2026-12-29

### Added

- Optional theme tokens for the menu button of a phone, which stays in place while light and dark bands scroll under it: `--color-menu-button` colors its lines, closed and open, and `--color-menu-button-bg` lays a backing under the closed button of an inner page. A theme that sets neither looks as before. `astrum-scena check contrast` holds the lines to 3:1 on the backing the theme sets, at the opacity the button is drawn at.
- `astrum-scena init` writes a starting privacy page, `src/content/pages/privacy.en.mdx`, to which the contact form and the footer link. It says only what the core does; replace it with the site's own policy before the launch.

### Fixed

- `astrum-scena dist check` asks for the CSS of the album layouts only when the site has a published album, so a site without albums passes, the untouched skeleton of `init` among them.

## [0.14.1] - 2026-12-29

### Added

- Optional theme tokens for a header and a footer whose color is far from the page's, such as a dark band on a light page: `--color-footer-link` and `--color-footer-link-hover` (the footer menu and the legal links), `--color-hero-heading` (the heading of a page without a photo) and `--color-accent-on-surface` (the current menu item, the section icon, the main links and theme button of the full-screen menu, focus in the footer, the photo link in the viewer, a card without an image). `--cf-button-bg` and `--cf-button-text` color the submit button of the contact form. A theme that sets none of them looks as before.
- `astrum-scena check contrast` measures each of these colors the theme sets on its background and names the pairs it added; a theme without them is checked as before.
- The `facebook` icon for the links of `social` in `site.yaml`.

## [0.14.0] - 2026-12-28

### Added

- `addresses` in `site.yaml`: `localePrefix: false` drops the locale from every address of a one-locale site (`/articles/<slug>/`, the home page at `/`), and `albumsSegment` names the section of the albums (`/en/albums/<album>/<photo>/`). Both keep the present addresses by default. Choose them before the launch: the core writes no redirects from the old addresses, and a second language needs the prefix back. The heading of the section stays the text `nav.portfolio` of the site's dictionary.
- The build of a site without the locale prefix fails on a page whose slug is taken at the root (`rights`, `status`, `api`, the images, a directory of `public/`) and on a rule for `/` in `public/_redirects`, naming the owner of the address.

### Changed

- **Breaking:** the effective config of `site.lock.yaml` gains `site.addresses`; run `astrum-scena config resolve` after the bump. `site.yaml` and the `site` of the lock gain the checks of the section: `localePrefix: false` needs a single locale, and `albumsSegment` may not be a taken name, so a site whose `images.publicPath` is `/portfolio` or under it must rename one of the two.
- **Breaking:** `params.locale` of `DraftPath`, which `draftPaths` of `@picasso-ai/astrum-scena/draft` returns, is `string | undefined`: it is undefined without the locale prefix. A draft's page reads `Astro.props.locale`, which always has it.
- The `preview` job of `site.yml` compares the home page at the root of a site without the locale prefix.

### Fixed

- `astrum-scena dist check` no longer asks a one-locale site for the `hreflang` links its pages rightly do not have.

## [0.13.1] - 2026-12-28

### Fixed

- `astrum-scena-migrate-wp decisions:check`, `decisions:review` and `import` count the photos a gallery shows from its folders or by its tag, as albums do, so `documentMedia` and `aboutMedia` must list them. A gallery of the About page that shows no photo needs no entry and no longer shifts the `gallery[N]` of the ones after it.
- `decisions:check` and `decisions:review` pass before the first import on a contract that publishes documents, and `decisions:check` lists the same contract errors as `import`. A published photo without its images or a required role in the active release fails both with one text that names the photo.
- An edit of `anchors`, `placeholderMarkers` or `postFormats` in `source.yaml` no longer asks for `normalize --bootstrap`, which overwrites the corrections of the corpus. The digest covers only the keys `normalize` reads; a corpus written by an earlier version stays valid.
- `extraMasters.count` in `content-decisions.yaml` is the owner's number; it was compared with a constant in the package, so a site with another number of unmatched masters could not pass.

## [0.13.0] - 2026-12-27

### Added

- `footer.badge` in `site.yaml`, off by default: a "Made with Astrum Scena" badge in the footer that links to the npm page of the core. `variant` is `line`, `logo`, `plate` or `card`, `color` is `theme`, `mono` or `brand`, `background` adds a backing (`card` always has one) and `place` names the footer element it stands under. When the page has no such element, the badge moves to the end of its column or under the columns, so another setting never hides it. The look of the demo: `footer: { badge: { variant: card } }`; the defaults: `footer: { badge: {} }`.
- `footer.version` in `site.yaml`, off by default: a small chip with the version of the site and of the core, so the page itself shows which release is out. The defaults, next to the copyright line: `footer: { version: {} }`. The site needs a `version` in its `package.json`; without it the build fails and names both. The default `muted` color is faded on purpose, and the accepted findings of the core cover its contrast in Lighthouse.
- Every page carries `<meta name="astrum-scena-build" content="<commit>">`, the commit it was built from: `GITHUB_SHA` in CI, `git rev-parse HEAD` elsewhere, no label where neither is known.
- `astrum-scena images preview [--release <id>]` opens the site in `astro dev` with the photos of a release under `.cache/images/releases/`, before it is uploaded. Without `--release` it takes the release cut last. It changes no tracked file of the site.

### Changed

- **Breaking:** the effective config of `site.lock.yaml` gains `site.footer.badge` and `site.footer.version`; run `astrum-scena config resolve` after the bump.
- **Breaking:** the dictionaries gain `footer.madeWith`, `footer.siteVersion` and `footer.coreVersion`. The core has them in `en` and `ru`; a site with a locale of its own adds them to `src/i18n/<locale>.yaml`.
- The `preview` job of `site.yml` opens the published preview and fails when it is not the build of this run: another build, an empty page, an error, or a redirect to a login. A preview behind a login, such as a Cloudflare Access policy, was green and is now red.

### Fixed

- The contact form loads the Turnstile script again after a failed load, on the next focus or submit. Before, one failure left every submit answered with "complete the check" until the page was reloaded.

## [0.12.0] - 2026-12-26

### Changed

- The slider of the home page and the contact form are plain scripts over the markup the server renders, no longer React islands. They look and behave as before, and the two pages load about 200 KB less JavaScript (before compression). A contact form submitted before its script runs no longer puts the message into the URL. A script or a test of the site that waited for `astro-island` waits for `data-ready` on `.hero-shell` and `.contact-form` instead.

### Removed

- **Breaking:** the peer dependencies `react`, `react-dom` and `@astrojs/react`, and the React JSX settings of `@picasso-ai/astrum-scena/tsconfig.json`. The core no longer registers the React integration; a site removes the three packages.

### Fixed

- `astrum-scena live check` works on a copy of an earlier release after a rollback: it reads only the origin, the locales and the image host from `site.lock.yaml`, so a key the installed core no longer has does not stop it. It finds the contact form of releases before and after this one.
- After the system setting for reduced motion is turned off, the slider of the home page stays paused until its button is pressed; before, closing the menu started it.

## [0.11.0] - 2026-12-24

### Added

- `theme.matchCore` in `site.yaml`, off by default: with it, `astrum-scena check theme`, a gate of `astrum-scena check`, fails when `src/theme/theme.css` differs from the theme of the installed core and names the tokens, and `astrum-scena theme sync` rewrites the file from that theme. A site with taxonomy dimensions cannot use it.

### Removed

- **Breaking:** `album.justified.tolerance` (`site.album.justified.tolerance` in the lock). It changed nothing on any page; a `site.yaml` that sets it fails as an unknown key, and `astrum-scena config resolve` rewrites the lock without it.

### Fixed

- The inset shadow of `topSection.shadow` (on by default) is drawn over the banner photo, which hid it, and is now 70px wide, so the edges of every banner are visibly darkened.

## [0.10.3] - 2026-12-23

### Added

- `astrum-scena dist check` holds `public/_redirects` to the redirect contract of the core and prints a `warn` line per violation with the line of the file: a status other than 301, a repeated source, a chain, a splat or a placeholder, a missing trailing slash, a source that is an existing page or a protected path (anything under a locale of the site included), a target that is not published or is unlisted without `# owner-approved-unlisted`. The warnings do not change the exit code.
- `astrum-scena live check --analytics` warns, without failing, when the Web Analytics script on the site's domain comes from the Pages project, whose page views are counted under `*.pages.dev`, and names the guide to move them.

### Changed

- The infrastructure guide sets up Web Analytics for the domain of the site and no longer in the metrics of the Pages project. A site that followed the former guide should check which entry of Web Analytics its page views go to; when it is `*.pages.dev`, the section "Page views go to `*.pages.dev` and the domain shows none" of `packages/core/docs/troubleshooting.md` moves them to the domain. The views counted so far stay where they are.

### Fixed

- `astrum-scena live check` asks for the pages with `Accept: text/html`, as a browser does, so `--analytics` finds the script Cloudflare inserts for a domain instead of failing with `has 0 beacon.min.js, expected 1`.
- The contact form with a Turnstile site key holds the place of the widget from its first render, so the submit button no longer moves when the widget appears or resets. Without a site key the layout is unchanged.

## [0.10.2] - 2026-12-23

### Added

- `analytics.cloudflare: true` in `site.yaml` lets Cloudflare Web Analytics through the Content Security Policy: the build adds `https://static.cloudflareinsights.com` to `script-src` and `https://cloudflareinsights.com` to `connect-src`, and `dist check` holds `_headers` to the setting. A site without the section keeps its policy and its lock as they are.

### Changed

- `astrum-scena live check --analytics` also reads the Content Security Policy of each home page and fails when the header is missing or one of its policies blocks the Web Analytics script or its reports, naming the locale, the directive, the source and the setting; before, it passed on a page whose policy blocked the beacon.
- The version policy and the package README no longer tie `1.0.0` to the first site: the version stays `0.y.z` until the owner releases `1.0.0` by a separate decision with no date.

### Fixed

- The `deploy` job of `site.yml` gives the GitHub Deployment `production` the address of the build, `https://<hash>.<project>.pages.dev`, as `preview` already did.

## [0.10.1] - 2026-12-22

### Added

- `astrum-scena live check [--origin <url>] [--www] [--analytics]` checks a deployed site over the network, reading only: every sitemap URL answers 200, every exact rule of `public/_redirects` and the root redirect lead to their targets, an image of the Portfolio index is served by `images.publicOrigin`, and the contact form is on its pages and rejects an empty message with exactly 400 (403 on `*.pages.dev`). The flags add the redirect of the `www.` host and the Web Analytics beacon; a check that finds nothing to check fails.
- The package documentation holds rules that only the ADRs had: what an entry needs to be published, the whole meaning of `unlisted`, the fallbacks of a photo's alt and caption, the width ceiling of each place of a page and why nothing is enlarged, why running text stays at 680 px, how to add interaction without jQuery, why TypeScript stays on 6, how long the messages of the contact form are kept and what the errata digest of migrate-wp does not notice.
- `pnpm check:doc-links`, a gate of this repository in `pnpm check`, fails on a relative Markdown link that reaches no file, and `docs/adr/README.md` maps each ADR to its rule in the package documentation.

### Changed

- The CI workflow `astrum-scena init` writes, and both examples of the documentation, have `name: CI`, so the checks of a new site's pull request are listed under `CI` instead of the path of the file. A site created earlier may add the line by hand.

### Fixed

- The reference describes the fields as the core treats them: a photo's `alt` left out is its title, with the first sentence of its description when there is one; `slug` and `status` of a document are the same in every locale; and the fields that sit on the reference locale only are `coverId`, `publishedAt`, `legacyId`, `courseStatus` and `unlisted`.
- The links of `docs/` to code paths of the former repository lead to the files of this one.

## [0.10.0] - 2026-12-21

### Changed

- **Breaking:** the `live` job of `site.yml` fails on a push to `main` with `deploy: true` when an `R2_IMAGES_*` secret is missing, with `live: <name> is required to deploy`, so production never ships without the live check of its bucket; a pull request, another branch and `deploy: false` still skip with a notice, and a site that deploys without a bucket sets `live-checks: false`.
- **Breaking:** the `gates` job of `site.yml` runs the site's `format:check` and `lint:md` scripts after the typecheck, both required. `astrum-scena init` writes them (with `format`), the devDependencies `prettier`, `prettier-plugin-astro` and `markdownlint-cli2` at the ranges of the core's optional peers, `markdownlint-cli2` now among them, and a `.prettierignore`; Prettier and markdownlint check every file of the site but `src/content`, the build output and the files the core writes, with the configs `install` writes over the core's presets.
- **Breaking:** the gate `images-bucket-peer` of `astrum-scena check` fails a site with `images.publicOrigin` that lacks `@aws-sdk/client-s3`, naming `pnpm add -D @aws-sdk/client-s3`, instead of the `live` job of CI failing on it later; a site without a bucket passes without the package.
- **Breaking:** the gate `config-defaults` of `astrum-scena check` fails on each key of `site.yaml` whose deletion leaves `site.lock.yaml` as it is, naming its path, so a key that repeats a core default no longer pins the old value when the default changes; a key whose deletion changes the lock or breaks the config passes. The demo drops none, since its `site.yaml` already holds only its own values.

### Fixed

- The unit tests of the core run with a 30 s test timeout, as the repository's script tests do, and a 30 s hook timeout, which the script tests keep at the default 10 s, so the tests that copy the demo and spawn git and node no longer time out on a loaded machine.

## [0.9.2] - 2026-12-21

### Changed

- The READMEs of both packages link to this changelog, so the npm page leads to what each release changed.

### Fixed

- A card's cover and a thumbnail of the footer's recent works render with an empty `alt`: the visible title inside the same link names it, so a screen reader no longer reads the name twice and Lighthouse no longer reports `image-redundant-alt`. Every other image keeps the alt of its model.
- The core's accepted findings include the contact form's subheading text and its link and the submit button for `color-contrast`, the owner's colors in both themes, so a site on the core's theme passes Lighthouse on its contacts page without records of its own; the demo drops the same two records.
- The `public-env` check of `site.yml` fails a value that is blank as an empty one and a value with a space or tab inside with `<name> has whitespace in its value`, before the build instead of in the browser.
- `astrum-scena init` adds `@aws-sdk/client-s3` to the devDependencies of a new site at the range of the core's optional peer, since the `live` job of the CI it writes opens the bucket; a site created earlier that has a bucket adds it with `pnpm add -D @aws-sdk/client-s3`.

## [0.9.1] - 2026-12-20

### Fixed

- The `astrum-scena init` template declares and serves all five Ubuntu faces of both families (regular, italic, 500, 500 italic and 700) as the demo does, so a new site draws real italic and medium text instead of a synthesized slant and weight. A site created earlier keeps building; to draw the real faces it copies the six new woff2 files and their `@font-face` declarations from the template by hand.

## [0.9.0] - 2026-12-20

### Added

- The core ships `src/accepted-findings.yaml` and a site may add `accepted-findings.yaml`: each record names a check (`lighthouse` or `contrast`), the keys that check matches, and a `reason`. A finding with no record fails Lighthouse or `astrum-scena check contrast`; a record that matches nothing only warns. `astrum-scena check accepted-findings` fails on a broken file. `astrum-scena lighthouse run` measures accessibility in the `dark` and the `light` theme as well (a force-dark page counts as dark in every pass, and a theme pass fails on a page that does not show the saved theme), drops accepted elements from the score before `lhci assert`, and writes `accepted-findings.json`; `astrum-scena lighthouse stale --reports <dir>` warns about a Lighthouse record that matched no shard. The managed `AGENTS.md` block tells agents that a listed finding is an owner decision.
- `astrum-scena dist check [--dist <dir>]` checks a built site against its config and content and reports every problem at once: the sitemap, robots.txt and `_redirects` against the published and unlisted routes, the metadata, alternates and internal links of every page, the rights statement and the social image, no source map or analytics host, the CSS variants the config selects and no other, `_headers` and its CSP against the inline scripts of the pages, the host of every image URL, and a class only the core's markup uses in the CSS. The `gates` job of `site.yml` runs it after `astro build`, and the packed demo runs it from the tarball on its build and on a second build with every variant family switched.
- `astrum-scena commit-msg (--file <path> | --range <base>..<head>)` checks a commit message, or every commit of a range, against the types and scopes of the "Commits" section of the site's `AGENTS.md`: the format `type(scope)?!?: subject`, listed types and scopes and no AI attribution; a missing or unreadable list fails, naming the file, the merges, reverts and fixups git writes pass, and every problem of every commit is reported at once. The rule moves from the repository's `scripts/check-commit-msg.ts` into the core, which the script now imports, keeping its identity checks on top.
- `astrum-scena dist budget [--dist <dir>] [--write]` measures the CSS and JS weight, raw and gzip, of the pages a site names in `page-budget.yaml` (linked and inline stylesheets; scripts, island modules and their static imports, each file once) and, with `--write`, records it there, changing only the numbers. `astrum-scena lighthouse shards` prints the groups of `lighthouse.yaml` as the matrix of the site's CI, and `astrum-scena lighthouse run --shard <n>` runs Lighthouse CI, from the core's own `@lhci/cli` 0.15.1, on one group against the built site with the core's assertions: the performance and accessibility scores, CLS and TBT fail, LCP and FCP warn, each on the median of three runs, with the reports kept on disk; a path of the group the build lacks fails before lhci starts. `astrum-scena dist check` also compares every page of `page-budget.yaml` with the build and lists every number a page exceeds by more than the file's `tolerance`, a percent of the number (2 by default, 0 fails on one byte), since builds of the same code differ by a few bytes with the directory `astro build` runs from and with the bundler versions a fresh install resolves. `astrum-scena init` writes both files for the skeleton's home and contacts pages, the budget without numbers.

### Changed

- Links in the contact-form subheading are underlined with a dotted line, so they are not distinguished from the surrounding text by color alone. The photo place separator is a CSS ring centered on the cap height of the surrounding capitals.
- The light theme of the demo and the `init` template darkens `--color-heading` from `#696969` to `#666666`, so a card title reads at 4.5:1 on the card body where narrow screens shrink it below large text.
- **Breaking:** the current album of the album list and the accented end of a photo title take the required theme token `--color-accent-text` instead of `--color-accent`, and the current album keeps its hover lines, so it is not told apart by color alone. The demo and the `init` template set it to the accent in the dark theme and to `#d0271b` in the light one, where the pale accent read at 1.9:1.
- **Breaking:** a card without an image fills its placeholder with the required theme token `--color-card-placeholder` and draws the icon in the full `--color-accent` instead of 40% of it over the faded surface, where the icon barely read. The demo and the `init` template set it to `#363636` in the dark theme and `#696969` in the light one.
- **Breaking:** `site.yml` has a `preview` job that on a pull request of the same repository deploys the `dist` of `gates` with `wrangler pages deploy --branch=<pull request branch>` into the Pages project of the site's `wrangler.toml`, after `gates`, `live` (success or skipped) and `lighthouse` (success). It does not wait for `deploy: true`. A site that passes `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` needs `wrangler` in its lockfile and a `wrangler.toml`, even while `deploy` stays `false`. Without those secrets the job skips with a notice. The URL is registered as a GitHub Deployment of the `preview` environment. Production `deploy` is unchanged.
- **Breaking:** `page-budget.yaml` and `lighthouse.yaml` are files every site has. The gate `page-budget` fails without the budget or on a page without recorded numbers, naming `astrum-scena dist budget --write`; the gate `lighthouse-config` fails without the Lighthouse file or on a field outside its schema; `astrum-scena dist check` fails when a budgeted page is missing from the build or outgrows any number by more than the tolerance, listing every excess as `budget: <page> <route> <kind> <metric>: <actual> / <budget> (<tolerance>%: <allowed>)`. `site.yml` gets the jobs `lighthouse-shards`, `lighthouse <n>` (one per group, its reports the artifact `lighthouse-<n>`) and `lighthouse`, which fails unless every shard passed; `deploy` waits for it, and a push `reuse` verified skips it with a notice of `gates`. A site from `init` passes `astrum-scena check` once `astro build` and `dist budget --write` have run.
- **Breaking:** `site.yml` has a `commits` job that runs `astrum-scena commit-msg --range` on every commit of a pull request (skipped, with a notice of `gates`, for a site taken from `site-artifact`), and `astrum-scena install` writes the stamped hook `.husky/commit-msg`, which runs the same command on every commit and which the gate `skills` holds like the skills; a site file under that name stops `install`. Both read the "Commits" section of the site's `AGENTS.md`, which `astrum-scena init` writes when the file has none, and `init` adds `husky` and `"prepare": "husky"` to `package.json`; `install` warns when the site lacks either.
- **Breaking:** `site.yml` skips, on a push to `main`, the lint, typecheck, `astrum-scena check` and the ledger check of `gates` that a passed pull request run proved on the same tree (ADR-0015): the pull request run records the artifact `tested-tree-<tree sha>`, and the new `reuse` job verifies a two-parent merge commit against it, running every check on any doubt; the build and `dist check` always run, and `live` and the deploy keep their own conditions regardless of reuse. The job needs `actions: read`, which the caller job of the site's workflow must grant, and `astrum-scena init` writes it. The input `reuse` (default `true`) turns it off, the output `verified` lets the site's own jobs skip on the same tree, and the core's demo runs with `reuse: false`.
- **Breaking:** `astrum-scena content factcheck extract --check` fails when a document or a body URL has no entry in the fact-check ledger; a stale digest only warns, and a site without a ledger passes. The `gates` job of `site.yml` runs it after `astrum-scena check`.

### Fixed

- A masonry item holds its card's shadow in its own padding: Safari no longer paints the shadow of a column's last card as a band at the top of the next column, shifting its first card down, nor the shadow of a column's first card as a line under the previous column. The vertical gap between masonry cards grows by 8px.
- An inverse footer curve overlaps the page by 1px: at a fractional display scale its top edge no longer shows a light seam where the content meets the curve.

## [0.8.5] - 2026-12-17

### Changed

- The repository takes the version of the core: the entries of this changelog and the root `package.json` move from the repository's own `1.<epic>.<story>` numbering to the matching `0.<epic>.<story>` of the core, and `check:upgrading` and the `package versions` step of `release:check` fail when the repository, the core and migrate-wp differ in version, naming each. After `0.8.5`, the last release numbered by story, the core and migrate-wp follow semver under `1.0.0` as well: `check:api-breaking` takes a patch as a fix or a compatible feature and only the next minor or `1.0.0` as the breaking release, a new `UPGRADING.md` section must be a `0.y.0`, `0.y.z → 1.0.0` without transitions declares the core stable, and `release:check` no longer ties the core version to a story.
- An open entry of `deferred-work.md` may target `backlog`, work without an epic yet, and `check:deferred-work` accepts it; the entries about the WordPress import move there from epic 9.
- The README of `@picasso-ai/astrum-scena-migrate-wp` is a short front page with badges, a banner, the installation, the five steps of the migration and its commands; the reference of the commands and the migration data files moves to `docs/reference.md`, which ships with the package.

## [0.8.4] - 2026-12-17

### Fixed

- The release of the two packages and the end of the migration phase: the `package versions` step of `release:check` fails when the core and migrate-wp leave a release at different npm versions, naming both. The closed-phase messages of `install`, the gate `core-version` and `astrum-scena-migrate-wp` name `site.lock.yaml` and `astrum-scena config resolve` instead of `site.yaml`; an import interrupted before the closure keeps its rollback, as `import` then only rolls it back from `.cache/content-import` and fails while every other command names the transaction, and the closure in the `/import-wp` skill and the migration guide starts with `import --check`. The field `astrum-scena` of an extension accepts only the known phase `migration`, and `install` and the gate fail on another phase or shape, naming the package; the build from the packed core runs `errata:check` of the packed migrate-wp in the open phase on an errata log of the demo's reference locale.
- `astrum-scena-migrate-wp import` agrees with what `normalize` and `decisions:check` saw: album membership comes from one rule for both, a gallery's attachments, else the photos of its folders, else the photos of its `tag=`, and the import report lists for review the folder or tag photos a gallery of attachments leaves out. `normalize` records a digest of each top-level key of `source.yaml` in the corpus manifest, and `import`, `import --check` and `decisions:check` fail on a config changed since, naming the keys, or on a manifest without the digest, asking to run `normalize` again. `import` stops on the structural errors and open blocking items of the decision contract with the text of `decisions:check`, an approved translation replaces the legacy text of its document before the publication gates, so a Cyrillic English title approved in translation no longer fails the import, and `--root` and every other path option resolve from the current directory, `--reconciliation`, `--masters` and `--tracked-output` of `masters:match` and `masters:map` included.
- `astrum-scena-migrate-wp masters:match` fails before writing anything when `--tracked-output` names the site's master registry, by any path or symlink, which `@picasso-ai/astrum-scena/migration` now exports as `MASTERS_REGISTRY_PATH`, and a file name two masters match sends the photo to `review` instead of `auto-matched`. `translations:review` renders its packet over a stale source digest, marks the translation `stale` and warns naming its key, while `translations:check` and `import` still fail on it; ADR-0011, the `/import-wp` skill and the migration docs give the errata loop to that skill, with the owner correcting the translation in `import-translations.yaml`, and ESLint bans locale literals in the code of migrate-wp outside its tests, fixtures and `language.ts`, as its site-literals test does.

## [0.8.3] - 2026-12-16

### Added

- `astrum-scena install` installs the skills of every package the site depends on whose `package.json` has the field `astrum-scena` (`{ "skills": "<dir>", "phase"?: "<phase>" }`) into `.agents/skills/` and `.claude/skills/` with that package's version stamp; a skill name the core or another package already takes fails. The gate `skills` holds those copies like the core's and fails on a stamped skill no installed package ships any more, and the gate `core-version` fails while such a package's version differs from the core's.
- `@picasso-ai/astrum-scena-migrate-wp` ships the skill `/import-wp`, which walks the migration in its order (normalize, decide, import, translations and errata, closure) and stops for the owner before each write; the skills guide describes it.
- The optional `migration.closed` of `site.yaml` closes the migration phase: once `config resolve` writes it into the lock, every `astrum-scena-migrate-wp` command but `--help` fails before writing, `install` refuses to run and the gate `core-version` fails while the migration package is installed, and the gate `skills` fails on the `import-wp` directories left behind; the package's version is no longer compared, and the migration data stays in the repository. The entry point `@picasso-ai/astrum-scena/migration` exports `isMigrationClosed`, the migration guide describes the closure, and the build from the packed core walks a site through the open phase, the closed one and the removal.

## [0.8.2] - 2026-12-16

### Added

- `@picasso-ai/astrum-scena-migrate-wp` reads the WordPress source of a site from `<migration.dataDir>/source.yaml`, a strict config that selects the language adapter (qTranslate or a single language), the root pages, the taxonomies, the media library adapter with its folder taxonomy, private folders and gallery syntax, what each post format becomes (an article or a skip) and the anchors; the corpus and the importer follow the site's locales, the package's code names no concrete site, and an existing corpus is rebuilt with `normalize --bootstrap`. Broken media folders and removed embeds are reported.
- `normalize --table-prefix <prefix>` reads a dump whose tables use a prefix other than `wp_`; a dump without them fails, naming the prefixes it found.
- The README of migrate-wp describes every migration input file (`source.yaml`, `content-decisions.yaml`, `album-editorial.yaml`, `photo-editorial.yaml`, `taxonomy-aliases.yaml`, `import-translations.yaml`, `publication-input.yaml`, `errata.yaml`) with a key table and a synthetic example that a test parses against the file's schema, and its API snapshot covers those schemas. The core's migration guide documents `source.yaml`, the table prefix, the media and post-format settings, and links each input file to its README section.

### Fixed

- The SQL dump parser reads inserts with a column list and fails on a cut-off dump instead of yielding an incomplete corpus, and the qTranslate parser no longer leaks a third language or an empty English block into both locales; the quality report lists the dropped foreign blocks and every missing translation.
- The importer joins all galleries of an album instead of its first, writes an About page with a restore as MDX with WrapAround before its anchor, reconciles inline images in `documentMedia` and reports the dropped ones, and omits the English body of a translated article whose translation is not approved.

## [0.8.1] - 2026-12-15

### Added

- The entry point `@picasso-ai/astrum-scena/migration` gives the WordPress migration package what it builds on without a deep import: the lock reader `loadSiteSection`, the locale and localized-text types, the content schemas (`articleSchema`, `pageSchema`, `albumSchemaFor`, `photoSchemaFor` and the id and date schemas), the taxonomy loader, the content check `assertValidRepositoryContent` and `validateContentSnapshot`, the content file writers, the legacy-link helpers, the release descriptor reader and the master registry reader, which moves out of the CLI so the entry's graph stays outside it. `tsc` builds it into `dist/`, and its graph runs in plain Node, which a test checks by importing the built package in a Node process.
- The optional section `migration:` of `site.yaml` sets where a migration keeps its data, `dataDir` (`migration/data` by default), and its reports, `reportsDir` (`docs/migration`), as two different directories relative to the site root without `..`; a site that leaves the section out has none in its lock.
- The workspace package `@picasso-ai/astrum-scena-migrate-wp` holds the WordPress migration, reaching the core only through `@picasso-ai/astrum-scena/migration`: the SQL dump and PHP-serialized metadata parsers, the qTranslate parser, the normalization of pages, posts, attachments and taxonomies, image matching and the reader of the normalized corpus. Its bin `astrum-scena-migrate-wp` has one subcommand, `normalize`, which writes the corpus under `<migration.dataDir>/legacy` and the reports `wordpress-inventory.md` and `wordpress-quality-report.md` into `<migration.reportsDir>`, fails for a site without `migration:`, and keeps refusing to overwrite an existing corpus without `--bootstrap`. Its tests run on a synthetic WordPress dump in `pnpm test`, and a test of the repository fails when a file of the core names the package or its manifest depends on it.
- The bin of `@picasso-ai/astrum-scena-migrate-wp` gains the rest of the migration as subcommands, each reading `<migration.dataDir>` and writing its reports into `<migration.reportsDir>`: `import` builds `src/content` from the normalized corpus, the decision contract and the owner's editorial as one rolled-back-on-failure transaction with an ownership sidecar, and its `--check` always checks the inputs and the candidate but compares the bytes with `src/content` only while every owned file still matches its recorded SHA-256, passing in working mode (ADR-0012) once one is edited; `decisions:review` and `decisions:check` render and check the decision contract; `translations:review`, `translations:check` and `translations:refresh-digest` render, check and resync the import-only translations; `errata:check` validates the errata log and lists every wrong entry; `masters:match` and `masters:map` match the clean masters to the WordPress photos in a reconciliation directory. The data and report files carry no stage names (`content-decisions.yaml`, `import-ownership.json`, `publication-input.yaml`, `import-report.{md,json}`, `content-review.md`, `translation-review.md`), and the errata order of ADR-0011 runs `translations:refresh-digest` and `translations:check` before `import`, which rejects an approved translation with a stale source digest. The tests run on the synthetic dump and synthetic migration data.

### Changed

- `@picasso-ai/astrum-scena-migrate-wp` is public and released with the core under one version (ADR-0016), and its bin is a public API like the core's: the subcommands, their options and the description of each option live in a registry that imports neither the runners nor the core, `pnpm api:snapshot` writes its lines into `packages/migrate-wp/api-snapshot/cli.json`, and `check:api-snapshot` and `check:api-breaking` hold it as they hold the core's `cli.json`, a removed subcommand or option breaking and needing its `**Breaking:**` entry and its section of the same `UPGRADING.md`. `check:api-breaking` fails a change to a file migrate-wp ships without a new migrate-wp version and published packages whose versions differ, naming them; `pnpm release:check` checks the version of each published package against the story of the repository version. The core's documentation gains the migration guide `docs/migration.md` and the generated reference `docs/reference/migrate-wp-cli.md`, whose every option `check:api-docs` requires a description of, the build from the packed core installs the packed migrate-wp beside the core's tarball outside the workspace and fails unless its `--help` lists every subcommand of the registry, and the package's README maps the earlier stage-named migration files to their names now.

## [0.7.6] - 2026-12-14

### Fixed

- The `sizes` of a card of the articles and courses indexes follows the layout the index draws, as MoreDocuments does: in the page's `.content--<width>`, `100vw − 32px` up to the site's `layout.<width>`, a masonry counts the columns of `portfolio.masonry` and a grid those of `card-grid.css` from `portfolio.grid` and the number of cards; a list keeps its row estimate. The literal `SURFACE_SIZES.documentCard`, which gave a one-column masonry at 641px half the viewport and a wide one a quarter, is gone. A grid index, which drew `--card-grid-columns:undefined`, takes `columns` and `gap` from `portfolio.grid`.
- A card cover cropped to a fixed `ratio` (`object-fit: cover`) asks for a file as wide as the photo it draws: a photo wider than its frame renders wider than the card by `photo / frame`, which now widens every part of the `sizes` of the index cards, the MoreDocuments cards and the list rows, so a 3:2 photo in a 2:3 frame of a 300px card asks for 675px instead of 300px. The crop takes the widest aspect among the photo's derivatives, whose heights are rounded: a rect or square Gallery took its smallest, so a 16:9 photo whose 200px file is 200×113 promised a square cell about 2px less than its 800×450 file draws. The list row keeps its full width up to a 1023.98px viewport, which `card-list.css` still stacks. The e2e `sizes` spec measures a cropped image at the width its photo draws, not its box.
- The `sizes` of a rect or square Gallery counts its columns over the scrollbar allowance, as a justified one did, so a 535px viewport whose scrollbar leaves the block one 488px column no longer promises half of it; Wrap Around switches to the stacked width up to a 530px viewport, the 480px container that stacks it plus the page padding and the allowance, where a viewport of 520px with a scrollbar stacked the media and promised it 45% of the column. The e2e `sizes` spec checks the articles and courses indexes, the rect and square Galleries and the Wrap Around of the blocks page, also beside a styled 15px scrollbar across the widths where a column count or the stacking turns.
- A setup of the integration that fails because `astro.config` sets `site` or `i18n` records the lock it saw, as a setup failing on any later check already did: the lock it read first counted as unread, so `astro dev` replayed its change every 500ms for 30 seconds after the error.
- The build from the packed core fails when the site from `astrum-scena init` builds without the not-found pages, `404.html` and the `404.html` of each locale of its `site.yaml`, and CI checks that site on pnpm 11.28.0, the lowest pnpm the core supports, instead of 11.29.1; the check also runs `pnpm exec astrum-scena --help` before `pnpm approve-builds esbuild` and fails when it does not work, as the guides say it does.
- The `/front-audit` skill calls the pages gate `pnpm exec astrum-scena check pages`, as it calls the other gates, instead of a bare `check pages` its guide check could not see, and its section of the skills guide lists the command.
- A draft that lacks the file of one of the site's locales builds, as `astrum-scena check content` already let it through: `/status/` lists it by the title of a locale it has and leaves its translation cell empty, out of the up-to-date and needs-review counts, where the build failed on the missing locale. A published document missing a locale still fails the build.

## [0.7.5] - 2026-12-13

### Fixed

- The `sizes` of a MoreDocuments card follows the layout its CSS draws: a grid counts its columns as `card-grid.css` does, auto-fitting 220px tracks below a 720px block and collapsing those its cards leave empty, and a masonry counts the columns of its multicol from the block's `width`, `columns` and `gap` and the minimum column width of `portfolio.masonry`; each range of viewports gets the exact card width of the block's container, without the 800px ceiling, which `SURFACE_MEDIA` keeps on the files. A narrow grid asked for half the width of its cards and a masonry always for a quarter of the viewport, so a 1x screen got a file softer than the card. A Portfolio grid counts its albums too, so a lone album no longer gets a cover for a third of the main column, and the unread `SURFACE_SIZES.portfolioCard` is gone. A new e2e spec resolves the `sizes` of each card image in the browser at four viewports and fails when it is narrower than the drawn image.
- The `sizes` of a justified Gallery and a justified album follows the rows they are drawn in. A random Gallery sizes each cell for the sample of the narrowest frames it can land in, since the browser packs the sample with a row height inverse to its mean frame, and a pool of two squares and two 3:1 frames no longer promises a square half its 316px; its `<noscript>` copies, and every cell of a static Gallery, take the widest of the flex rows `gallery.astro` draws without JS and, for a static Gallery, the rows the coordinator packs, in steps of viewports, so a first row of two 3:2 cells stretched to 392px no longer asks for about 261px. A justified album sizes each photo from the flex rows of its `targetRowHeight` in the album's grid width instead of a blanket 400px, which a 2:1 photo in a 300px row overflowed at 600px, and the mosaic of its description shares each photo's `sizes`; `SURFACE_SIZES.albumGrid` is gone. The client's column count of a justified Gallery allows for a scrollbar. The e2e `sizes` spec checks the justified galleries of the demo with JS and without, and its justified albums. The scrollbar allowance of every computed `sizes` grows from 17px to 18px, a 17px scrollbar plus the fraction of a viewport that takes the next whole pixel's condition, which moves one MoreDocuments masonry boundary by a pixel.

## [0.7.4] - 2026-12-12

### Added

- The core has a not-found page: `/{locale}/404.html` for each locale and `/404.html` on the default locale, which Cloudflare Pages serves with status 404 for an unknown path under them, in the site's shell with the header, menu and footer, no language switcher, `noindex,follow` and no sitemap entry. Its texts are the new dictionary keys `notFound.title`, `notFound.heading`, `notFound.text` and `notFound.home`, which a site overrides like any UI text, and `404` becomes a route segment of the core that no page, module or draft may take; the build from the packed core checks that the pages are where Pages looks for them and out of the sitemap.
- **Breaking:** `astrum-scena check contrast`, a gate of `astrum-scena check` and of the demo's `pnpm check:contrast`, fails when the body text (`--color-foreground`) or the links (`--color-link`) on `--color-background`, or the footer text (`--color-footer-text`) on `--color-surface`, fall below 4.5:1 in the dark or the light theme of `src/theme/theme.css`, naming the theme, the pair, the file and the ratio; a translucent text is blended over its background first, `var()` resolves in the same theme, and an undeclared token or a value that is not a hex or `rgb()` color fails with its name. A test of the core runs it on the theme `astrum-scena init` writes.

### Changed

- The repository runs on pnpm 12 (`packageManager` `pnpm@12.29.0`, the pnpm of the Docker e2e commands and of CI), and the core supports pnpm 11.28 or later, or 12: the README, getting started and troubleshooting name them and describe what both do on a new site, where `pnpm add` stops with `ERR_PNPM_IGNORED_BUILDS` until `pnpm approve-builds esbuild` while `pnpm exec` already works, and troubleshooting explains that pnpm 12's `Packages awaiting approval` for the core's skills needs nothing. The build from the packed core runs the site from `astrum-scena init` through corepack on the repository's pnpm, or on the one `--init-pnpm <version>` names, failing on a version below 11.28.0 or of another major; `--init-site-only` reruns only that site on the tarball of an earlier `--out` build, and CI runs it on pnpm 11.29.1 too. The check no longer expects `pnpm exec` to fail before the approval, since pnpm 11.28 and later run it; it expects `pnpm add` to exit with `ERR_PNPM_IGNORED_BUILDS`.
- **Breaking:** an added key of the core dictionaries is breaking, since a site locale without a core dictionary must define every key in its own: the keys `notFound.title`, `notFound.heading`, `notFound.text` and `notFound.home` of the not-found page are such keys, and `check:api-breaking` now lists an added `i18n` key as breaking.
- **Breaking:** the digest of a check in the API snapshot covers the primitive values its closure captured, so a field of `localizedText(locales, { required: true })` differs from one of `localizedText(locales)`; the digests of the localized texts change once, with no change to what they accept: `title`, `description` and `excerpt` of an album, `title`, `description`, `caption` and `alt` of a photo, `categories[].label`, `tags[].label`, `places[].name`, `<dimension>[].label`, `slides[].copy.title` and `slides[].copy.description`.
- The schema of `site.yaml` loads without Node: the module checks that read a site's files moved out of the module registry, a module of the core names its pages directory relative to the core's `src/`, and the watermark path check no longer imports `node:path`; a test bundles the schema for a neutral platform and fails on any Node built-in it reaches.
- The core's test fixtures all sit in `__fixtures__` directories beside their tests, which the package's `files` leaves out with one rule; a test fails on a fixture of another name or a second rule, and the build from the packed core fails when the package holds a test or a fixture.
- The build from the packed core checks its one-locale variant on `de`, a locale the core ships no dictionary for, made of the demo's Russian content and texts, instead of English: its pages, no other locale and no `hreflang`, and the site's name of the language on `/rights/`.
- The light palette of the demo and of the site `astrum-scena init` writes reaches 4.5:1: the body text `--color-foreground` is `#767676`, the links `--color-link` `#9f5a26` and the footer text `--color-footer-text` `#6b6b6b`, the same hues darker; the plain tags, which take the faded link color, darken with it.

### Fixed

- `astrum-scena <command> --help` prints the help of that command: its usage line, its purpose and each of its options with its description, `--help` included; after the words of a group, such as `images`, `content factcheck` or `check`, it lists the commands of the group with their own options (`check --help` gives the help of `check` and then its gates), and words that name neither a command nor a group fail with code 2 and the usage. A bare `astrum-scena --help` prints the usage as before.
- `astrum-scena init` in a root without `package.json` gives the install commands of the README and getting started: the core pinned to its version, each peer at the range the core declares, `pnpm approve-builds esbuild`, then `pnpm exec astrum-scena init`; it gave the peers without ranges and no approval. A test keeps the hint and the install block of both guides equal.
- A site with a locale the core ships no dictionary for builds: it writes the name of that language as `language.<code>` in the dictionary of each of its locales, which the language switcher, the fullscreen viewer and `/rights/` show, and a dictionary without it fails the build naming the key and the locale (`i18n (de): missing keys: language.de`); a `language.<code>` for a code outside `content.locales` is an unrecognized key. The build failed on any such locale, since the core asked its own dictionaries for the name.
- In `astro dev`, the core's pages render on the config of the last setup that succeeded, which the integration serves them as a module, instead of reading `site.lock.yaml` at load: a lock the schema rejects no longer answers every page with a 500 while the log shows its error and that the previous configuration goes on. A change of the lock saved while `astro dev` was restarting, which Astro drops, is emitted again until a setup reads it, logging `the lock changed while astro dev restarted; restarting again` each time, so an invalid lock is reported and a valid one applied without a restart by hand; a lock removed during a restart is replayed too. The variant stylesheets take the setup's config too, and `loadFeaturedHome` takes the locales from its caller. A lint rule keeps the loader and the lock readers out of the pages, components, layouts, `i18n` and the config modules they load. The build from the packed core saves an invalid lock while the edit of a draft restarts `astro dev` and expects the core's replay line, the setup's rejection of the lock in the log and the previous title, never the rejected one, on the home page, then saves a valid lock the same way and expects its title, running a race that missed the restart again up to five times; it fails on a restart of `astro dev` before its first edit, as Astro's update check on a synced volume causes, and the environment that turns that check off is tested.
- `check pages` also fails on a test file with an extension Astro builds a page from, such as `foo.test.astro`, `foo.spec.mdx` or `foo.test.html`, under a pages directory of the core, a module, the site or a draft, which became a route as a `.test.ts` does.

## [0.7.3] - 2026-12-11

### Added

- The core's documentation has a content skills guide, `docs/skills.md`: the main rule of editing by hand and validating after, the everyday order of work, what the translation status of `/status/` means, and a section for every skill the core ships with its purpose, when to run it, where it stops for the owner and the commands of the bin it calls; the skills and presets section of the tooling guide and the content guide link to it instead of listing the skills. A test in `pnpm check` fails when a shipped skill has no section, a section has no shipped skill or lacks one of its parts, or the commands a section lists differ from the registry commands the skill's files call. The build from the packed core fails when a guide of the core's documentation is missing from the package.

## [0.7.2] - 2026-12-11

### Added

- The core reads a site's drafts: each directory `src/drafts/<id>/` with a `draft.ts` that declares it through the new `defineDraft` export of `@picasso-ai/astrum-scena` is wired like a module, with its collections, its routes from `src/drafts/<id>/pages/`, its menu segments, its dictionaries and its settings in the new optional `drafts.<id>` section of `site.yaml`, which `astrum-scena config resolve` writes into the lock with the draft's defaults. Every name of a draft must start with `site-`, which no name of the core or of its modules does, and the collision gate covers drafts with the core, the modules and the slugs of the content; a site without drafts resolves and builds as before.
- The new entry point `@picasso-ai/astrum-scena/draft` gives a draft's pages the site's shell without deep imports: `DraftPage` renders the header, menu, footer, title, canonical URL and language alternates around a text hero and the page's content, `draftPaths` routes a page once per locale, and `draftTranslations`, `draftConfig` and `draftEntries` read the draft's texts with the site's keys of its namespace laid over them, its section `drafts.<id>` and the entries of its collections, typed from the manifest that `defineDraft` now keeps as written. An edit of a draft's files outside `pages/` drops the cached entries of its collections, so a changed schema parses them anew, and the core's ESLint style preset allows the default export of `src/drafts/<id>/draft.ts`. The demo has a draft, `site-gear`, on this API alone, which the e2e suite and the build from the packed core check.
- `CONTRIBUTING.md` describes the extension procedure, the path of a feature from an idea or a site's draft through an API extension request and the maintainer's decision to a module or a change of the core, its pull request checks, the release whose `UPGRADING.md` entry moves the draft's data to the module or the core, and the removal of the draft; the new pull request template lists the same steps as a checklist, a test keeps the two equal, and the core's drafts guide points to the procedure.

### Changed

- `check:api-breaking` requires a `CHANGELOG.md` entry for every change of the public API, compatible ones included: when the snapshot differs from the merge base, `## [Unreleased]` (or the section of the repository version the branch bumps to) must hold an entry the merge base does not have, and one entry covers every change of the branch; a breaking change must still be named in a `**Breaking:**` entry and in `UPGRADING.md`.

## [0.7.1] - 2026-12-10

### Added

- `astrum-scena init` writes the skeleton of a new site into a directory where `pnpm add` installed the core and its peers: one `en` locale with example values in `site.yaml`, the theme with every required token, the taxonomy and legal files, the Ubuntu fonts and a watermark, `.env.example`, `.gitignore`, `.nvmrc`, `pnpm-workspace.yaml` and a CI workflow pinned to the commit the core was built from; it then writes the lock, the layout tokens, the public images config and an empty release descriptor and runs `install`, so after `pnpm install` `astrum-scena check` and `astro build` pass without an edit. It adds only the missing `type`, `version`, `packageManager` and scripts to `package.json`, merges its `allowBuilds` into the `pnpm-workspace.yaml` that `pnpm add` wrote, and any other existing file of the skeleton stops it with nothing written.
- The core's build records the commit it was built from in `dist/build-commit`, which the package ships.
- The core ships its documentation in `docs/`: guides to getting started, customization, content, modules, the commands and tooling, the contact form, upgrading, versions and troubleshooting, the last naming the traps of the Prettier preset, the global `jitless` mode of zod and the stale `:::note`/`:::links` headings of a `.md` document in `astro dev`. Its reference, one page per surface of the public API, is generated by `pnpm docs:reference` from descriptions kept next to the declarations (`.meta({ description })` on the schemas, the command and option registry, the directive attributes, the replacement points, the token and entry-point maps, `CONSUMER_ENV` and a comment above each export), and the API snapshots carry those descriptions.
- The core's documentation has a guide to a site's infrastructure: the Cloudflare Pages project and its `wrangler.toml`, the R2 bucket with a write token kept on the owner's machine and a read-only one in CI, the media domain behind `images.publicOrigin`, the Turnstile widget and the form's Pages secrets, the secrets and variables of the CI workflow, the order of an album's deploy from `images build` to the push, and where each value is kept; a test fails when it leaves out a secret of the site workflow or a public environment variable of the core.
- The packed demo build makes the edits the documentation leads a new owner to in the site from `astrum-scena init`: a new `origin` and title in `site.yaml`, a new `--color-accent-fixed` in the theme and a `footer-copyright` replacement; it resolves the config, reruns `check:site`, builds again and fails naming the edit that did not reach `dist/`. The site's `pnpm` commands run without the setting pnpm gives its own scripts, so a step the documentation leaves out fails there as it would in the owner's shell.
- `pnpm check` runs `check:api-docs`, which fails on a public name without a description, a reference that differs from what `pnpm docs:reference` writes, a surface without a reference page, a reference section back in the core's README and a relative link or anchor of the docs that does not resolve.

### Changed

- The core's README is a storefront: what the core is, its installation, a minimal site, links to the documentation and the version policy; its reference sections moved into `docs/`.
- The install commands of the core's README and getting started add the peers at the ranges the core declares and approve the build script of esbuild before `astrum-scena init`, without which every `pnpm exec` fails with `ERR_PNPM_IGNORED_BUILDS`; a test keeps them equal to the core's `peerDependencies` and to the steps of the packed demo build. Getting started says that `init` adds `"type": "module"`, names the `site.yaml` fields that carry the site's name and runs `images public-init` after an edit of the `images` section; customization names the tokens of the accent, light and dark, and the `site.yaml` keys of the favicon's colors; the replacement points say that the home page has neither the header's logo nor the footer; troubleshooting explains `ERR_PNPM_IGNORED_BUILDS` and the empty-collection warnings of a site without content.
- **Breaking:** `--content-gap-*` of a theme takes one px value each, which the build reads to count a Gallery's columns; a value in another unit fails the build naming the file and the token.
- `check images-policy`, `check image-files` and `images check-live` no longer compare the `configDigest` of an inactive release descriptor without photos with the config, so a site edits its `origin` or `images` section freely until its first release.

### Fixed

- A Gallery's `sizes` count its columns as the grid does, with the theme's gap between cells and `mobileFirstOnly`, which shows the first photo alone across a phone's width, so near a column threshold a cell no longer asks for a file a column narrower than it renders.
- Wrap Around never asks for less than the 160px its floated media keeps, so a narrow `width` no longer gets a blurry file, and in a `layout.prose` too narrow to float it asks for the stacked width.
- The album mosaic and the `sizes` of the album grid and the Portfolio index follow the width of their page's container from `layout` instead of a fixed 1440px gallery, and the MoreDocuments grid and the contacts image take theirs from `layout.prose`, `medium` and `standard`; the `wide` MoreDocuments block is as wide as `layout.standard`, 1200px by default.
- `astro dev` restarts the integration's setup when a file is added to or removed from `src/overrides/`, the content of the core or of an enabled module, the taxonomy files of `src/content/config/`, or `theme.favicon.file`, so a new replacement point, page or favicon is picked up and a wrong one reported without a manual restart; an edit of an existing file restarts nothing.
- A missing optional site file (`featured/home.yaml`, the image sets, the GPS zones of the places, the fact-check ledger) still means none, while a broken one now names its file, and every schema error of a site file, a content entry, the props of a Gallery or a Wrap Around, the masters registry and the publication ledger has one format, `<file>: <path>: <message>`.

## [0.6.19] - 2026-12-04

### Added

- The core's MDX components are typed in the site: the integration references the new entry point `@picasso-ai/astrum-scena/mdx` from `.astro/types.d.ts`, so the editor offers the props of `Gallery`, `WrapAround` and `PrivacyController` in `.mdx` and, with `"mdx": { "checkMdx": true }` in the site's `tsconfig.json`, flags a wrong one; `astro check` rejects one in TypeScript.
- `astro dev` warns `site.yaml changed; run astrum-scena config resolve` when `site.yaml` changes, since only the lock reaches the site.
- `astrum-scena content factcheck apply-plan [--key <key>]` prints, without writing, what `/factcheck-apply` still has to do in each locale of each document: the accepted fixes in place still to apply in the reference locale or to mirror into a translation, and the end notes to add, replace or drop, a document with a note region but no accepted end note included.

### Fixed

- `/factcheck-apply` follows `content factcheck apply-plan`, so a run repeated after stopping between the reference locale and the translations mirrors the fix into the translations instead of skipping the finding, and a note whose finding is no longer an accepted end note leaves every locale, even when the document has no accepted end note left.
- `/factcheck-apply` no longer breaks an autolink `<https://…>` it rewrites to a site path or a `#` fragment: such a target cannot be an autolink, so the link becomes `[/path/](/path/)` instead of `</path/>`, which rendered as markup and dropped the link.
- The shared safety rules of the skills and `/factcheck` agree: `content factcheck extract`, `merge`, `researched` and `review` are service writes of `data/factcheck/` that need no separate "yes" of the owner, since they never touch `src/content` and never accept a finding (`merge` only returns a changed one to `open`).
- An edit of `site.lock.yaml`, `src/generated/images-public.json` or a site dictionary in a running `astro dev` restarts the integration's setup, so the origin, the locales, the favicon check and the titles of the `note` and `links` blocks follow it without a manual restart; an invalid lock reports its schema error and the server keeps the previous configuration until the next edit.

## [0.6.18] - 2026-12-03

### Added

- `theme.favicon.file` of `site.yaml` names the site's own favicon in `public/` (`.svg`, `.png` or `.ico`); the pages link it with the type of its extension, and the build and `astro dev` fail when the file is missing. Without it the core keeps its neutral favicon.

### Changed

- A category or tag label, a place name, a label of a `content.taxonomy.dimensions` value and the inline `copy.description` of a `featured` slide must not be empty or blank in any active locale; the build fails naming the field and the locale instead of rendering an empty chip, place name or slide text.

### Fixed

- The fullscreen menu scrolls inside its panel on a viewport shorter than the menu (a phone in landscape, a 200% zoom), so its first and last items are reachable; a menu that fits stays centered.
- The closed hamburger of an inner page in the light theme is drawn in the site's `--color-logo` with a light halo instead of the pale `--color-surface`, so its contrast with the page follows the site's logo color; the demo's colors give it well above 3:1.
- The `sizes` of a `rect` or `square` Gallery cell account for the `cover` crop: a photo wider than its frame asks for a file as much wider as it renders (a 3:1 panorama in a square cell, three times the cell), so wide photos are no longer blurry.
- Wrap Around images compute their `sizes` from the site's `layout.prose`, as Gallery already did, instead of the core's fixed 680px column.
- The mosaic beside an album description hides whenever the header leaves the text less than 320px beside it, by a threshold computed for each album, so tablet and narrow desktop widths no longer squeeze the text. A mosaic that would stand more than one row of its tiles above the text, even narrowed to 320px, is not shown, and a header without a mosaic keeps its text in a column of at least three lines instead of one long line across the header.
- The more-documents block under a course is headed and labelled "More Courses" / "Другие курсы", matching the courses section title, instead of "More Tours" / "Другие туры".

## [0.6.17] - 2026-12-03

### Added

- `astrum-scena images activate --redigest` moves a release descriptor cut under digest version 1 of the same image config to the current digest without re-encoding, and refuses, naming both digests, a descriptor cut from another config.
- `astrum-scena install` writes the contact form's `functions/api/contact.ts` and `_middleware.ts` wrappers when a site with the form module lacks them.
- The `pages` e2e project loads one page of every core and module route under the site's CSP and expects no violation; an unknown path returns 404 with the site-wide `_headers`. The packed demo checks that unlisted pages stay out of its sitemap, `robots.txt` and root redirect.
- `check:code-comments` rejects story and epic numbers in comments (`story 6.12`, `(6.4, part D)`), while versions and durations pass.

### Changed

- **Breaking:** A site build fails when `astro.config` sets `site` or `i18n`, naming the `site.yaml` field that sets them, and when any built page carries an inline `<script type="module">`, naming the pages; the core no longer replaces those fields silently, and the site's `vite.build.assetsInlineLimit` applies to assets other than scripts and fonts.
- **Breaking:** A token a core utility is built on (`--color-background`, `--color-foreground`, `--color-menulink`, `--color-menulink-hover`) must be declared inside `@theme`, not only in `:root`, or the build fails naming the file and the tokens; the API snapshot marks these tokens `theme` by compiling the core's utilities with Tailwind.
- **Breaking:** `check color-literals` also reads `.tsx` and `.jsx` components: hex and color functions anywhere, named colors in `style` values.
- **Breaking:** The `configDigest` of the image manifest hashes version 2 of the core's projection of the `images` section of `site.yaml` (`IMAGE_DIGEST_VERSION` 2), which holds only the fields encoding reads, so changing `publicOrigin`, `publicPath` or `archive.ignoreDirs` no longer makes a release stale. Every site's digest changes once and its descriptor moves with `images activate --redigest`.
- The publication ledger records a sync of the same release to another `publicOrigin` as a new publication.

## [0.6.16] - 2026-12-02

### Added

- The PR's title, body and branch pass through the identity gate in a new CI job `pr-text`, which reads them from the event file, so the text never reaches the log. `check:identity` also scans the text runs of binary files and the `tEXt`, `zTXt` and `iTXt` chunks of PNGs, decompressed with a 1 MB limit per chunk. The owner's list is compared with the fingerprint `scripts/identity-denylist.sha256`, which `pnpm identity:fingerprint` rewrites, and a stale local list or CI secret fails, naming which side is stale. A PR from a fork, which gets no secret, checks only the patterns with a warning. The full list applies on `main` and in the owner's local check before merge (`docs/publication.md`).
- `pnpm check` runs two planning gates. `check:sprint-status` matches each story spec's status with its key in `sprint-status.yaml`, keeps a parent story `done` exactly when all its children are, and fails a `done` epic with an open story. `check:deferred-work` requires one target per open entry, an open target story carrying an `epics.md` criterion linked to the entry's spec, and `closed_by` or `wontfix` on each history entry.
- `pnpm release:check` repeats before the release PR the gates CI shows only after a push. It runs `check:api-breaking` and the commit messages against `origin/main`, checks that a changed core version is `0.<epic>.<story>` of the repository version, then runs `check:upgrading` and `check:identity --require-list`, stopping at the first failure.

### Changed

- The npm release runs only after CI on `main` passes (`workflow_run`), builds the commit CI checked, and queues consecutive releases without cancelling any. Pull requests and manual runs only do a dry run. Every CI job has a timeout.
- Any change to a file the core ships (its `files`, plus `package.json`, `README.md` and `LICENSE`) needs a new core version: `check:api-breaking` fails such a change without one, even outside a story, and lists up to 10 of the changed files. Core tests and fixtures are exempt. The ruleset of `main` and its required checks are described in `docs/publication.md`.

## [0.6.15] - 2026-11-30

### Added

- `pnpm test:e2e` also serves the packed demo with `wrangler pages dev`, which runs its Pages Functions and applies its `_headers`, with the form's Turnstile and Telegram upstreams on a local mock. A new `pages` project checks the contact form end to end (validation, honeypot, Turnstile failure, delivery failure, exactly one message) and the security headers, and asserts that the home page, the viewer, the contacts page (loaded directly and through ClientRouter) and a form submit raise no CSP violation.

### Fixed

- The contact form and ClientRouter navigations no longer raise CSP violations under the site's `_headers`. zod's jitless mode is now set before any schema of the form's client graph is built, so no schema probes `Function` (blocked as `eval`). Processed scripts are always built as files instead of being inlined, so ClientRouter no longer appends its `data:` module script after the inline script of the sticky header. Scripts with an `.mjs` name stay files too. The packed demo build in CI now fails, naming every page, if the core's own output still has an inline `<script type="module">`. Site builds are not checked.

## [0.6.14] - 2026-11-30

### Added

- The entry point `@picasso-ai/astrum-scena/contact` exports the contact form's handler `handleContact(request, env)`, the host guard `guardApiHost(request, next)` and the type `ContactEnv` of the form's public Cloudflare variables, so a site's Pages Functions `functions/api/contact.ts` and `functions/api/_middleware.ts` wrap them without a deep import; its graph reaches neither the integration nor Node modules. The core's README shows both wrappers, which the demo carries, and the packed demo build type-checks them with `tsc` against the tarball's declarations and bundles them with esbuild for the Workers runtime, failing on any Node module in the graph.

## [0.6.13] - 2026-11-30

### Fixed

- `prettier --write .` of a site on the core's Prettier preset no longer breaks the gates `config-lock`, `images-public-config` and `skills`: the preset formats `site.lock.yaml`, `pnpm-lock.yaml` and the core's installed skills and Claude Code agents only with a `@format` pragma, and prints `src/generated/images-public.json` with the `json-stringify` parser as its writer does, so the files the core writes keep their bytes while a skill of the site is still formatted. The packed demo build proves it: after the writers it runs `prettier --check .`, `prettier --write .` and `astrum-scena check`, failing on any core file the formatter changed, and checks that the site's Prettier ignores the built `dist/`.

## [0.6.12] - 2026-11-29

### Added

- The optional theme token `--color-tag` colours the plain tags of the photo page; without it they keep the faded link colour.

### Fixed

- The `:::links`, `:::note` and `:::callout` directives render their icons in `.mdx` documents: their mdast plugins inserted each icon as a raw `html` node, which MDX escapes, so the page showed the SVG markup as text; in MDX the icon is now an element tree (`data.hName`/`hProperties`/`hChildren`), while the HTML of a `.md` document stays byte for byte the same.
- The accent marker `|` of a heading no longer leaks out of its hero: album titles drop it in the album list, cards, cover alt, photo page and tab, the base layout strips it from every `<title>`, `og:title` and structured data (dictionary titles included), and documents sort by the title without it.
- A Gallery block no longer serves blurry wide cells or watermarked small ones: its `sizes` follow the site's prose column widened by `outside`, the columns of 240px tiles that really fit, and for a justified cell its frame's aspect against the gallery's mean, while the cell takes the full derivative ladder instead of the 800px preview cap.
- The section-icon swap of the header keeps the logo in the icon's place and fully opaque: the link no longer carries the flex and scroll-fade utilities that set the two side by side and faded the logo, and the scroll fade applies to the icon alone.
- A `:::links` block keeps the prose rhythm of 28px on both sides, and a `:::note` 28px below, so a note right after links no longer sticks to them.

### Changed

- The demo's six procedural plates are replaced by 32 generated photos (CC0) in six albums, one per grid layout, a black-and-white album and a `panoramas` album that reuses the 3:1 frames of the others, every format in colour and in black and white; their JPEG masters, prompts and parameters are in `demo/masters/`, with synthetic capture times and GPS points inside the demo places (`place-gps-bounds.yaml`). `pnpm demo:images` cuts each master into the core's ladder, a rung wider than the master from one Lanczos enlargement of it, and `pnpm check:masters-budget` (part of `pnpm check`) keeps the masters within 50 MB. Both articles become `.mdx` with a Gallery, the demo gets a new watermark, and the visual baselines are re-rendered.
- The demo shows the edge cases of its content: album titles and descriptions from one word to ten lines, five articles in every Gallery and Wrap Around variant with `moreDocs` on, off and hand-picked, course covers and excerpts, a contacts image and index banners, accent markers in titles and dictionary keys, seasonal and subject tags and a third dimension `moments`, and a header logo drawn from the watermark.
- The dominant colour of a photo is the hue the eye reads as its own: near-black and near-white pixels are dropped and the rest vote by hue, weighted by saturation and mid-lightness, while a near-neutral frame gets the mean of its mid-tones; the most frequent histogram cell had made dark frames grey-black. A site gets the new colours the next time it builds its images.
- The description mosaic of an album page keeps its tiles at 56px or more: when they tower over the text, the text narrows to the mosaic's height down to 320px, and a text under three lines at that width shows without a mosaic.
- The dimension chips of the photo page show their colour at full strength: the fade of plain tags moved from `opacity` into their colour.

## [0.6.11] - 2026-11-26

### Added

- **Breaking:** A site declares non-geographic taxonomy dimensions beside the places and tags: `site.yaml` `content.taxonomy.dimensions.<id>` has a `label` in every locale of `content.locales` and an optional `icon`, the name of a Lucide icon; the id is kebab-case and not the name of another file of `src/content/config/` (`categories`, `places`, `tags`, `image-sets`, `place-gps-bounds`), and `site.lock.yaml` holds the dimensions (`dimensions: {}` without any), so a lock written before fails until `astrum-scena config resolve`. Each dimension has the flat dictionary `src/content/config/<id>.yaml` (`schemaVersion: 1`, a list of `{id, label}` under the dimension's id, each id once), read by the one loader `loadDimensionConfig`; a photo refers to its values with the optional `dimensions: { <id>: [<value ids>] }`, without a new version of the `photos` collection; `astrum-scena check content` rejects an undeclared dimension or an unknown value with the path and the known ones (`photos.<id>.dimensions.events: Unknown events "nope"; known: [tide-fair]`), and a declared dimension without its dictionary fails with the file. The photo page shows the values as chips in the row of the tags, after them and in the order of the config, with the dimension's label as their `title`; the theme declares `--color-dimension-<id>` for each dimension, the chips' color, the build failing without it and on such a token of an undeclared dimension. The icon's SVG is embedded before the text of each chip from the core's new dependency `lucide-static` (ISC, recorded in `THIRD_PARTY_NOTICES.md`), and an unknown name fails `astrum-scena config resolve` and the build with `site.yaml: content.taxonomy.dimensions.<id>.icon`. A site without dimensions renders the same photo page markup. The demo declares its own categories (`journeys`, `studies`), place kinds (`land`, `shore`), tag kinds (`mood`, `form`) an `events` dimension with an icon and a `projects` dimension without one, which e2e checks on the photo page; the icon SVG keeps the package's licence comment. The API snapshot changes: `site`, `site.yaml`, `src/content/photos/**/*.{yaml,yml}` and its `dimensions`, `content.taxonomy` of `site.yaml`; `src/content/config/<dimension>.yaml` is added.

### Changed

- **Breaking:** The taxonomy enumerations come from the config: `site.yaml` `content.taxonomy` declares the album `categories`, the `placeKinds` from the root of the hierarchy down and the `tagKinds`, each a non-empty list of distinct kebab-case ids, with the core's former lists as defaults (`series`, `places`; `country`, `region`, `locality`; `subject`, `condition`, `motif`, `moment`, `technique`), and `site.lock.yaml` holds the effective lists. The album, category, place and tag schemas, `astrum-scena check content` and the place and tag proposals of the authoring helpers are built from them: a value outside a list fails with the file, the field and the list (`places.0.kind: "country" is not one of content.taxonomy.placeKinds [land, spot]`), the rank of a place kind is its position in `placeKinds` with the first kind as the root, which `src/content/config/places.yaml` follows (a root place has no `parentId`, any other has one of a lower rank), and `src/content/config/categories.yaml` labels exactly the declared categories, a missing or undeclared one failing with its id. A lint rule bans the default values as literals in the core outside the config layer and tests. The API snapshot changes: `site.content.taxonomy`, `src/content/config/categories.yaml`, `places` of `src/content/config/places.yaml`; `content.taxonomy` is added to `site.yaml`.
- `check:api-breaking` fails a pull request that bumps the repository version and changes the core without a new npm version of the core, since the merge to `main` publishes only a version npm does not have yet.

## [0.6.10] - 2026-11-25

### Added

- `pnpm demo:packed` also builds the demo with its reference locale only, without the other locale's texts, documents and dictionary, and checks that the build has every page of that locale, no other locale's pages, no `hreflang` and no translation freshness on `/status/`.

### Changed

- The `Release` workflow publishes to npm from `main`: the core is public, its first version went out by hand and the trusted publisher is set, so the `main` step runs without `--dry-run`; pull requests and other refs still stop at `npm publish --dry-run`.
- **Breaking:** Every localized field of a site holds exactly the locales of `content.locales` in its lock, so a one-locale site writes one text: the album and photo fields (`title`, `description`, `excerpt`, `caption`, `alt`), the taxonomy labels and names (`categories[].label`, `places[].name`, `tags[].label`), the inline copy of the featured slides (`slides[].copy.title`, `slides[].copy.description`) and the config texts of `site.yaml`, now also `privacy.controller.name` and `seo.description`; another locale or a missing one fails with the file, the field path and the locale (`title.ru: not one of content.locales [en]`). The shapes are versioned: `site.yaml` moves to `schemaVersion` 4, the lock's `collections.albums` and `collections.photos` to 2, and `src/content/config/categories.yaml`, `places.yaml`, `tags.yaml` and `src/content/featured/home.yaml` to `schemaVersion` 2, an older version failing with the upgrade hint; a two-locale site changes only the numbers (`UPGRADING.md`). `defineCoreCollections()` builds the album and photo schemas from the lock, and `CoreCollections` names their types. The API snapshot changes: `site.yaml`, `site`, `site.schemaVersion`, `schemaVersion`, `privacy.controller.name.(keys)`, `privacy.controller.name.en`, `privacy.controller.name.ru`, `seo.description.(keys)`, `seo.description.en`, `seo.description.ru`, `site.privacy.controller.name.(keys)`, `site.privacy.controller.name.en`, `site.privacy.controller.name.ru`, `site.seo.description.(keys)`, `site.seo.description.en`, `site.seo.description.ru`, `collections.albums`, `collections.photos`, `title`, `title.(keys)`, `title.en`, `title.ru`, `description`, `description.(keys)`, `description.en`, `description.ru`, `excerpt`, `excerpt.(keys)`, `excerpt.en`, `excerpt.ru`, `caption`, `caption.(keys)`, `caption.en`, `caption.ru`, `alt`, `alt.(keys)`, `alt.en`, `alt.ru`, `categories[].label`, `categories[].label.(keys)`, `categories[].label.en`, `categories[].label.ru`, `places[].name`, `places[].name.(keys)`, `places[].name.en`, `places[].name.ru`, `tags[].label`, `tags[].label.(keys)`, `tags[].label.en`, `tags[].label.ru`, `slides[].copy.title`, `slides[].copy.title.(keys)`, `slides[].copy.title.en`, `slides[].copy.title.ru`, `slides[].copy.description`, `slides[].copy.description.(keys)`, `slides[].copy.description.en`, `slides[].copy.description.ru`, `CoreCollections`.
- The default titles of the `:::note` and `:::links` blocks come from the core's dictionaries under the new keys `note.title` and `links.title`, which a site may override in `src/i18n/<locale>.yaml`; a document in a locale outside `content.locales` without an explicit `title` fails the build.
- The lint rule against hardcoded locales also rejects an `en` or `ru` object key and a `.en` or `.ru` property read outside the config layer, the declarations of the shipped dictionaries and tests, and the album header's glyph width per locale moves into the locale catalog as `charWidthPx`.
- **Breaking:** The locale catalog comes from the config: the core's defaults for `en` and `ru` (`script`, `ogLocale`, `intl`, `charWidthPx`) are overridden field by field and extended with new codes in `site.yaml` `content.catalog`, a new code needing every field and a `script` the core has fonts for (`latin`, `cyrillic`), and `site.lock.yaml` holds the effective entry of each locale of `content.locales` and of `en`, the language of `/status/`, which the fonts, `og:locale`, the capture date and the album header read. A locale is any code of two or three lowercase letters with a catalog entry, so `content.locales`, `content.referenceLocale`, the keys of the config texts and a content file's `locale` accept that format and are checked against the config, a locale without an entry failing with its path (`content.locales.0: "de" has no entry in the catalog`); the dictionaries, module texts and language names of a third locale are not part of this change. The lint rule against hardcoded locales also bans importing the default catalog outside the config layer, the shipped dictionaries and tests. The API snapshot changes: `content`, `content.locales[]`, `content.locales[0]`, `content.referenceLocale`, `identity.title.(keys)`, `identity.photoAlt.(keys)`, `identity.copyright.holder.(keys)`, `menu.items[].label.(keys)`, `social[].label.(keys)`, `site.content`, `site.content.catalog`, `site.content.locales[]`, `site.content.locales[0]`, `site.content.referenceLocale`, `site.identity.title.(keys)`, `site.identity.photoAlt.(keys)`, `site.identity.copyright.holder.(keys)`, `site.menu.items[].label.(keys)`, `site.social[].label.(keys)`, `locale`.
- The place and tag proposals of the authoring helpers take the site's locales: a name needs a text in each, and the id comes from the reference locale's text, or from the first other locale whose text has Latin letters or digits.
- A one-locale site renders no bilingual leftovers: no `<link rel="alternate" hreflang>` (neither the locale nor `x-default`), no language block in the menu overlay, and one plain privacy link without a locale suffix in the footer of the language-neutral `/rights/` page; a two-locale site is unchanged.

## [0.6.9] - 2026-11-22

### Added

- The repository gets the MIT `LICENSE` at its root, a root `README.md` and an Installation section in the core's README (the peers, `astrumScena()` in `astro.config`, `defineCoreCollections()`, `site.yaml` with its lock and `astrum-scena install`).
- `THIRD_PARTY_NOTICES.md` records the source and licence of every asset the core ships (the package carries it to npm) and, at the root, of the demo's Ubuntu font and the BMAD Method tooling; three icons are based on Typicons (CC BY-SA 4.0), the GitHub and Telegram glyphs on Material Design Icons (Apache-2.0) and the viewer sprite on PhotoSwipe 4 (MIT).
- `pnpm check:notices`, part of `pnpm check`, fails when an asset of the core or a font of the demo is missing from its notices file or the notices name a file that is gone.
- `pnpm check:publication-tree` checks the tree the public repository is created from: it makes `HEAD` the only commit of an orphan branch in a throwaway clone and runs the identity gate with the owner's list and gitleaks, in a pinned Docker image, on that commit, reporting paths and rules only; it fails without the list or Docker. Gitleaks reads the tree's own `.gitleaks.toml`: the default rules with an allowlist for the hashes of the BMAD files manifest and the sample expired token of the BMAD TEA API testing guide.
- `docs/publication.md` is the owner's runbook for opening the core: the checks, the orphan commit, the public repository and its CI secret, the manual first npm release with 2FA, the trusted publisher, the commit that drops `--dry-run` from the `main` release step and the first tag `v1.6.9`.

### Changed

- The identity gate scans the whole tree, `docs/` and `_bmad-output/` included.
- Public reference hosts cited by the image protection guide join `PUBLIC_HOSTS`, and the provenance metadata of the brand PNGs is removed without touching their pixels.
- Outside CI (`CI` unset) `check:identity` and the `commit-msg` hook without the owner's list check only the generic patterns and warn on stderr instead of failing, so a contributor can run `pnpm check` and commit; in CI the list is still required.
- The npm version of the core is `0.<epic>.<story>` of the story that releases it until the first site adopts it: the core's `package.json` moves to `0.6.9`, the first release, any higher `0.y.z` may be breaking when `UPGRADING.md` has a section for it, a site pins the exact version, and `check:upgrading` and `check:api-breaking` follow that rule; from `1.0.0` semver applies as before. The READMEs install the core from npm.

## [0.6.8] - 2026-11-18

### Added

- The gate `core-version` joins `astrum-scena check`: every reference of a site workflow under `.github/workflows/` to the core's reusable `site.yml` must be pinned to a 40-hex commit SHA whose `# v<version>` comment names the installed core, and with `CI=true` the core must be installed under the site's `node_modules` rather than linked by `pnpm link`, a `workspace:` dependency excepted; the demo and the repository get a `check:core-version` alias, and `api-snapshot/cli.json` lists the command.
- The bin's gate registry gives each gate one contract and its writer, a command of the bin or the site's owner, and a test keeps the contracts distinct and every writer a known command.
- The packed demo build runs `check core-version` with `CI=true` on the installed tarball and checks that it passes a probe workflow at the installed version and rejects one whose comment names another.
- The core ships the CI of a site as the reusable workflow `.github/workflows/site.yml`, which a site calls pinned to a commit SHA with the version as a comment: `gates` runs the site's install from its lockfile, its `lint` and `typecheck` scripts, `astrum-scena check` with `CI=true` and the one `astro build` of the run, `live` the read-only `images check-live`, and `deploy`, only on a push to `main` with `deploy: true`, publishes that build with the site's Wrangler after checking that the run's commit is still the head of `main`, one deploy at a time. Every secret is declared by name and optional, so a job without its secret skips with a notice; `PUBLIC_*` build variables come through the `public-env` input and fail the run on a name the core does not read or an empty value.
- The packed demo build leaves a portable site: the tarball of the core inside the site directory, linked by a relative path the lockfile keeps, with `packageManager` and `.nvmrc` of the repository, so the directory installs with `--frozen-lockfile` wherever it is copied.

### Changed

- CI builds the demo through the core's `site.yml`: a job builds the packed demo and uploads its site directory, which `site.yml` takes in place of a checkout; a test keeps the invariants of the workflows (no `secrets: inherit`, every action pinned to a SHA, no bucket write, the deploy guarded by its event, queue and freshness check).

### Fixed

- The courses transition of `UPGRADING.md` also moves the fact-check ledger entries of the moved courses to `targetCollection: courses`, without which `astrum-scena check factcheck` fails on every course.

## [0.6.7] - 2026-11-17

### Added

- The core ships the `astrum-scena` bin, compiled JavaScript that Node runs from `node_modules` with no build step: `astrum-scena config resolve` writes `site.lock.yaml`, `astrum-scena layout-tokens` writes the layout tokens, and `astrum-scena check` runs every gate of the site files (`check <gate>` one of them: `config-lock`, `layout-tokens`, `color-literals`, `css-layers`, `pages`, `image-files`) on the site `--root <dir>` names, the current directory by default, reading the core's sources from the installed package. A failure names the file and the command that fixes it, a directory without `site.yaml` fails with its path, and an unknown command or option exits with 2 and the list of commands; `api-snapshot/cli.json` lists every command with its options, so removing one is breaking.
- The packed demo build runs `astrum-scena check` through the demo's `check:site` script from the installed tarball and fails unless every gate passes on the core sources under `node_modules`.
- The image pipeline is a part of the bin: `astrum-scena images build` cuts the derivatives of the photos from their masters into a release under `.cache/images/releases/`, with the rights written into their XMP by `exiftool-vendored` (a new dependency of the core), `images check-derivatives` checks a release against its manifest, rights and privacy metadata, `images activate` switches the release descriptor to a checked release under a journal (`--recover` finishes an interrupted one), `images colormode` writes the detected `colorMode` into the photos, `images ladder-report` reports and replays the width ladder of a release, and `images public-init` writes `images-public.json`. The masters and the archive come from `--masters` and `--archive` or `IMAGES_MASTERS_ROOT` and `IMAGES_ARCHIVE_ROOT`, read from the environment and the site's `.env` (new public names in `api-snapshot/env.json`); the commands take their own options, and an option a command does not take exits with 2 and the command's options.
- Three gates join `astrum-scena check`: `images-policy` (the release descriptor is canonical, current with the `images` section, within the policy and the width ladder, and no activation is unfinished), `images-public-config` (the public image config is a fresh projection) and `place-gps-bounds` (the optional `src/content/config/place-gps-bounds.yaml` names only places of `places.yaml`, read through the core's places loader). `images build` warns when the GPS of a master proposes another place than the photo's `placeId`.
- Bucket commands for a site whose `publicOrigin` is an R2 bucket: `astrum-scena images sync --release <id> [--dry-run]` uploads the missing derivatives of a checked release with immutable caching and their sha256 in the object metadata, verifies them and appends the release to `data/images/publication-ledger.jsonl` (every local check first, so a failure makes no request, and a key already holding other bytes aborts the run), `images prune [--release <id>]` reports the bucket objects referenced neither by the release descriptor nor by the release `--release` names, without deleting any, and `images check-live [--release <id>]` checks every object of the active release descriptor or of a release in the bucket and through the public origin. They read `R2_IMAGES_ACCOUNT_ID`, `R2_IMAGES_ACCESS_KEY_ID`, `R2_IMAGES_SECRET_ACCESS_KEY` and `R2_IMAGES_BUCKET` from the environment and the site's `.env` (new public names in `api-snapshot/env.json`), naming the missing ones without printing a value. `@aws-sdk/client-s3` is an optional peer of the core, loaded only by these commands: without it they fail asking to install it, and every other command and gate runs.
- The packed demo build checks that the installed bin's `astrum-scena images --help` lists every image command and that a bucket command fails asking for `@aws-sdk/client-s3`, which the packed demo does not install.
- Content validation and the translation markers are a part of the bin: the gate `content` joins `astrum-scena check` (the content parses against its schemas and holds together, with the locales of the lock, and nothing belongs to a module the lock leaves disabled; an integrity failure names its error code and the entry, the others name the file), and `astrum-scena content translation-marker check` reports each translation of `articles`, `pages` and the document collections of the enabled modules (`courses`) as `current` or `needs-review` (advisory, exit 0), `content translation-marker confirm (--document <collection>/<key>… | --all) [--write]` plans and, with `--write`, inserts the `translatedFromDigest` marker of the selected translations and formats the file with the site's prettier config, so the body of a prettier-clean file stays as it was, and `content translation-marker compute --key <key>` prints the digest of a reference body. A command option may now be repeated (`…` in `api-snapshot/cli.json` and in `--help`). `prettier` is an optional peer of the core, loaded only by the commands that write content, which format with the site's prettier config and fail asking to install it without the package. The demo gets a `check:content` alias, and the packed demo build runs `content translation-marker check` from the installed tarball.
- Fact-checking is a part of the bin: `astrum-scena content factcheck extract [--check]` seeds the ledger `data/factcheck/ledger.yaml` with every reference-locale document of `articles`, `pages` and the enabled modules and the URLs of its body, `merge --key <key> --findings <file> [--date <yyyy-mm-dd>]` merges a researcher's findings, `researched --key <key> [--date …]` stamps a document as researched, `decide --key <key> --set <id=status>…` records the owner's decisions and `review` writes the review packet `data/factcheck/review.md`; the gate `factcheck` joins `astrum-scena check` and fails on a ledger that breaks its schema, names a key without a document, carries a blocking issue or whose packet is out of date, while a stale digest or a document without an entry only warns (an annotation on GitHub Actions). Without a ledger the gate passes. The writing commands and the gate with a ledger need the optional `prettier` peer. The demo and the repository get a `check:factcheck` alias, and the ledger is a site file of the API snapshot.
- `astrum-scena install` puts the core's content skills (`validate`, `fixcontent`, `sync-mdx`, `factcheck`, `factcheck-apply` and their shared rules) into `.agents/skills/` and `.claude/skills/`, the fact-check agents into `.claude/agents/` and `.codex/agents/`, the managed block of `AGENTS.md` between `<!-- astrum-scena:begin -->` and `<!-- astrum-scena:end -->`, and a config for each preset the site has none of, every installed file stamped with the core's version; a second run changes nothing, a site file under a name of the core stops it with nothing written, and the skills run only `pnpm exec astrum-scena …` commands, which a test checks against the registry. The gate `skills` joins `astrum-scena check` and fails on a core skill or agent in the site that is not the installed core's copy.
- Presets as entry points of the package: `@picasso-ai/astrum-scena/prettier`, `/tsconfig.json` and `/markdownlint.json`, and `astrumScenaStyle()` in `/eslint`, the code style of the core on `typescript-eslint` and `eslint-plugin-simple-import-sort`, optional peers like `prettier-plugin-astro`; the repository lints, formats and checks Markdown with them.
- `astrum-scena install` also installs the skills `translate` (with the agents `translator` and `translation-reviewer`, which `factcheck-apply` uses for its end notes too), `add-album`, `process-images` and `front-audit` (with the core's catalog of Astro traps; a site keeps its own traps in a catalog its `AGENTS.md` names); like the others, they name no model and run only commands of the core.
- The packed demo build runs the installed `astrum-scena install` and `check skills`, and lints the site with the installed ESLint config, which must pass and must reject an `eslint-disable` comment.

### Changed

- The demo's package scripts alias the core's bin (`config:resolve`, `layout:tokens`, `check:site` and one `check:<gate>` per gate) and Astro only, which a test enforces; the repository's `pnpm config:resolve`, `pnpm layout:tokens` and the six `pnpm check:<gate>` scripts call those aliases, `pnpm check` runs the gates once through `check:site`, and the repository scripts that implemented them are gone, so their `--site <dir>` option becomes `--root <dir>` relative to the current directory.
- **Breaking:** The image data files of a site become site files of the core: the place zones move from `config/place-gps-bounds.yaml` to `src/content/config/place-gps-bounds.yaml` with `schemaVersion: 1` instead of `version: 1`, and `data/images/masters.jsonl` and `data/images/publication-ledger.jsonl` start with the line `{"schemaVersion":1}`, their rows unchanged; a file in the old form fails with its path and the supported version. `api-snapshot/site-files.json` lists the three files.
- A schema error of a content entry names its file from the site root rather than from the current directory, and no module of the core outside the bin's entry reads the current directory, which a lint rule enforces.
- A missing lock or branch of it now says `run astrum-scena config resolve`; `postcss` moves to the core's dependencies, since `check css-layers` parses CSS with it.
- **Breaking:** The fact-check ledger `data/factcheck/ledger.yaml` becomes a site file of the core with `schemaVersion: 1` instead of `version: 1` (the old form fails naming the missing `schemaVersion`), its `targetCollection` also takes `courses`, and the review packet moves beside it to `data/factcheck/review.md`; `UPGRADING.md` describes the transition.
- **Breaking:** The ESLint preset `astrumScenaEslint()` (`LintConfig`) sets `linterOptions.noInlineConfig` and the rule `astrum-scena/no-inline-config`: an inline config comment no longer suppresses a rule and is reported as an error.
- **Breaking:** The fact-check review packet `data/factcheck/review.md` shows the id of each finding, which `astrum-scena content factcheck decide --set` takes; a packet written before fails `check factcheck` until `astrum-scena content factcheck review` writes it again.
- A draft document missing a locale no longer fails the `content translation-marker` commands: its missing locales have no pair, as the content gate requires every locale only of a published document.

## [0.6.6] - 2026-11-14

### Added

- Modules: an optional feature of the core declares a typed manifest (its collections with their versions, route segments and pages, the schema of its `modules.<id>` section of `site.yaml`, its i18n namespace and dictionaries, MDX and directive names, tokens, menu segments and dependencies), and one registry lists them. A site enables a module with its section; `pnpm config:resolve` checks the section with the module's schema and writes the versions of its collections into the lock, and the build reads the enabled modules from the lock once, so `src/content.config.ts` stays one `defineCoreCollections()` line. An unknown module, a dependency on a disabled one, a menu segment of a disabled module and a segment no section or published page serves each fail with the key path; the content of a disabled module and a `moreDocs` target of one fail the build with the directory or the file and key.
- A collision gate for module names: the build fails, in one error naming both sides and the owner, when an enabled module takes an id, a collection or its source directory, a route or menu segment, an MDX component, a directive, a theme token or an i18n namespace of the core or of another module, or has a dictionary key outside its namespace; a test in `pnpm check` runs it over every module of the registry. The modules are a new API snapshot surface (`modules.json`): an added or removed module, an added collection, a removed collection version, an added route segment or dependency and a changed namespace are breaking, the settings of `modules.<id>` are compared as a schema with their defaults, and the packed demo build adds a page whose slug is the courses segment, which must fail naming it.
- The packed demo build also builds the demo without the courses module, which must have no course page and no course URL in its sitemap, and with the course content left in place, which must fail naming it.

### Changed

- **Breaking:** Courses are the reference module, enabled by `modules.courses` of `site.yaml`, which now has `schemaVersion: 3` (version 2 fails with a pointer to `UPGRADING.md`): the course settings move from the top-level `courses`, `moreDocs.course`, `surfaces.coursesIndex` and `banners.surfaces.coursesIndex` into the section as `order`, `currentFirst`, `moreDocs`, `surface` and `banner`, and the lock follows under `site` (`site.schemaVersion`, `site.modules`, `site.courses`, `site.moreDocs`, `site.moreDocs.course`, `site.surfaces.coursesIndex`, `site.banners.surfaces.coursesIndex`), with the checks of `site.yaml` and of `moreDocs` changed accordingly. Courses are a collection of their own in `src/content/courses/` instead of pages with `kind: course`, so the page frontmatter loses `kind` and `courseStatus`, and `defineCoreCollections` adds the collection while the module is enabled. Without the module a site has no course routes, collection, menu item or sitemap entries; the demo enables it and builds the same pages, markup and sitemap as before.
- **Breaking:** A generic page of `src/content/pages` whose `slug` is the route segment of the core (`portfolio`, `articles`, `contacts`) or of an enabled module (`courses`), published or unlisted, fails the build (`page "<translationKey>": slug "courses" is the route segment of module "courses"`) instead of being silently hidden by that route; a site renames the slug.
- **Breaking:** The course texts are the courses module's `courses.*` keys: `course.status.archive`, `course.status.current`, `moreDocuments.course.heading` and `moreDocuments.course.label` become `courses.status.archive`, `courses.status.current`, `courses.moreDocuments.heading` and `courses.moreDocuments.label` (`courses.title` keeps its name), a locale of `content.locales` missing one fails the build while the module is enabled, and a site dictionary may override them only then.

## [0.6.5] - 2026-11-13

### Added

- A site overrides any UI text of the core in `src/i18n/<locale>.yaml`, one file per locale of `content.locales` with `schemaVersion: 1` and only the keys it changes; for each locale the build lays it over the core's dictionary, and a locale without a file keeps the core's texts. An unknown key, a blank text, a missing or unsupported `schemaVersion` and any entry of `src/i18n/` other than `<locale>.yaml` for a locale of `content.locales` fail with the file and the key path; `footer.quote` and `contacts.intro` get a short neutral default in the core, and the demo sets its own text.
- The packed demo build fails when its CSS lacks a utility class that only the core's markup uses, so a core whose sources do not reach the site's Tailwind is caught.
- Named replacement points: a site puts `src/overrides/logo.astro` (the brand mark in the header's logo slot and in the banner) or `src/overrides/footer-copyright.astro` (the footer's copyright line) in its root, and the core renders it inside its own link or element, which keep the home link, its label, pinning and the swap with the section icon; the props types `LogoReplacementProps` and `FooterCopyrightReplacementProps` come from the package root. A file for an unknown point or one that is not an `.astro` component fails the build and `astro dev` with the file and the known points, the point names are a new API snapshot surface (`replacement-points.json`) where a removal is breaking, and the demo replaces the logo with a mark and its title.

### Changed

- **Breaking:** The default logo draws the layers of the site's brand SVG (`src/assets/brand/brand-logo.svg`, `src/assets/brand/menu-logo.svg`) instead of a fixed list of five fragment ids: every element right under the root `<svg>` that has an `id` is drawn by `<use>` in document order and the root's `viewBox` frames them, so the demo no longer renders three empty `<use>`; a brand file without a `viewBox` or without any top-level `id` fails the build with its path.
- A UI key that a locale gets from neither the core nor the site fails the build with the locale and the keys (`i18n (ru): missing keys: …`) instead of falling back to the English text.
- **Breaking:** The build and `astro dev` check the site's `src/theme/theme.css` against the token list the core ships in `api-snapshot/tokens.json`: an unknown token, a `--container-*` layout token (generated from `layout.*` of `site.yaml`) and a missing required token each fail with the file and the names. The Tailwind tokens the core reads (`--font-sans`, `--font-weight-*`, `--ease-out`, `--text-base` and others) are listed as `optional`, so a theme may override them; `pnpm check:api-snapshot` no longer checks the demo's theme, and the demo's theme drops the tokens nothing read.
- **Breaking:** The two colors of the placeholder favicon come from `theme.favicon.background` and `theme.favicon.foreground` of `site.yaml`, which default to the previous colors, so `site.theme.favicon` is a new required branch of `site.lock.yaml` and a site reruns `pnpm config:resolve`; the dark layer of the banner shade takes `--color-shade` from the theme, and `pnpm check:color-literals` now also finds hex colors and color functions in the frontmatter, markup and scripts of `.astro` files.

## [0.6.4] - 2026-11-12

### Added

- Core defaults for every behaviour field of `site.yaml`, so a site writes only its own data (`schemaVersion`, `origin`, `identity`, `content`, `privacy.controller`, `menu.items`, `social`, `seo.description`, `images.rights` and `images.watermark`) and the values where it differs from the core. An override merges into the defaults key by key, a written array or scalar replaces the default whole, a `moreDocs.<kind>` block is written whole, and `images.publicPath` defaults to `/media` unless `images.publicOrigin` is set; a file that writes every field stays valid with the same config, an unknown key still fails with its path, and `configDigest` keeps its bytes.

### Changed

- The `configDigest` of the image manifest hashes a projection of `config/images.yaml` that the core defines under a digest version instead of the parsed file as a whole, so a field the schema gains later reaches the digest only through a new digest version, while key order and defaults still do not affect it; digest version 1 keeps today's bytes, so no derivative is re-encoded.
- **Breaking:** The config the core reads is one tree, `site.yaml` at the site root with `schemaVersion: 2`: `src/config/site.yaml` moves there, and `src/config/seo.yaml` and `config/images.yaml` become its `seo` and `images` sections without versions of their own, read and validated in one pass. An old file left in place, the old `schemaVersion: 1` and an unknown key at any depth each fail with the file and the key path; `configDigest` keeps its bytes, so no derivative is re-encoded.
- **Breaking:** The core reads the site config only from `site.lock.yaml`, which the site commits next to `site.yaml`: `pnpm config:resolve [--site <dir>]` writes it from `site.yaml` and the core defaults as the strict effective config under `site`, with the version of each content collection under `collections`, so a new core default reaches a site only as a diff of its lock. The build and `astro dev` read the lock without comparing it with `site.yaml`, and `pnpm check:config-lock` (part of `pnpm check`) fails when the lock differs byte for byte from a fresh resolve; a missing lock, a missing or unknown key in it and an unsupported collection version each fail with the key path, while the effective config and `configDigest` stay the same.
- **Breaking:** `images.rights.source` and `images.rights.webStatement` of `site.yaml` are derived from `origin` when the site leaves them out (its host and the URL of its `/rights/` page), so the domain is written once instead of three times; a written value still wins, and resolve writes the derived values into `site.lock.yaml`, where `site.images.rights.source` and `site.images.rights.webStatement` stay required. A site whose values equal the derived ones may drop both lines with no other change: its lock and `configDigest` stay the same, so no derivative is re-encoded.
- The CI gate on breaking API changes also accepts a `**Breaking:**` entry in the `CHANGELOG.md` section of the repository version the pull request bumps to, so a story release that moves `[Unreleased]` into its version passes.

## [0.6.3] - 2026-11-07

### Added

- An ESLint preset in the core, `@picasso-ai/astrum-scena/eslint`, that lets a site import the core only through the entry points of its `exports`: deep imports, re-exports and dynamic `import()` of internal paths fail lint. The allowed list comes from the core's `package.json`, so a new entry point reaches the site without a config change; the demo is linted with it, and the packed demo build checks that every entry point resolves from the tarball, an internal path does not, and the installed preset tells them apart.
- The build fails when a site's MDX imports or re-exports core internals, by the same `exports` rule as the ESLint preset, since ESLint does not read `.mdx`.
- A snapshot of the core's public API in `packages/core/api-snapshot/`: the `exports` and their declarations, the schemas of the site files, the MDX components with their props, the Markdown directives with their attributes, the theme tokens, the i18n keys, the CLI commands and the public env names, each derived from the source the core reads; a check or a transform JSON Schema cannot express is recorded by a digest of its source, and any change of a transform is breaking. `pnpm check` fails when the snapshot drifts from the source and names each change as compatible or breaking; `pnpm api:snapshot` regenerates it. On a pull request, CI compares it with the merge base with `main` and requires an entry under `[Unreleased]`, marked as breaking, that names each breaking change.
- A version policy for the npm package of the core: until the first site adopts it the version stays `0.x`, a breaking release bumps the minor, a fix or a compatible feature the patch, and a site pins `~0.y.z`; from `1.0.0` it follows semver. `UPGRADING.md` describes each breaking release, keyed by the core's npm version, with an entry per breaking change: before and after, order, the writer versions and how to verify the result. `pnpm check` validates its structure; on a pull request CI requires an entry that names each breaking change of the API snapshot and fails a bump of the core's version that does not match its transitions.
- The `configDigest` of the image manifest, the object keys of derivatives and `translatedFromDigest` are pinned byte for byte on fixed inputs, since reusing derivatives and translations depends on them.

### Changed

- The package root `@picasso-ai/astrum-scena` exports only the integration; `INTEGRATION_NAME`, `SITE_ROOT_MODULE`, `coreRoutes` and `siteSourcesCss` are internal.
- **Breaking:** Every site file the core reads declares the shape it is written in with a required `schemaVersion`, checked before its schema: `src/config/site.yaml`, `src/config/seo.yaml`, the taxonomy files, `src/content/config/image-sets.yaml` and `src/content/featured/home.yaml` start at `1`, `config/images.yaml` renames its `version` to `schemaVersion: 2`, and the generated `images-public.json` and `images-release.json` carry `schemaVersion: 1`. A missing or unsupported version, as in a release manifest of another version, fails with the file and the versions the core reads; `configDigest` keeps its bytes, so no derivative is re-encoded.
- Every environment variable the core reads is declared public or internal in one list of the core, and the Markdown directives (with the attributes each parser accepts), the MDX components and the content collection paths are declared in one list each, which the code and the API snapshot share.

## [0.6.2] - 2026-11-02

### Added

- The core as an npm package, `@picasso-ai/astrum-scena`: an Astro integration that a site enables with one call in its config. Core files resolve from the package and site files from the site root, so the core builds from an installed tarball.
- A synthetic demo site that covers every route of the core in two locales, with procedural photos, albums and articles served from its own media. CI builds it from the `pnpm pack` tarball installed outside the workspace and runs the functional e2e and visual baselines against it.
- The image derivative engine in the core, with derivatives that a site can serve from its own `public/` directory.
- A release workflow for the core: a version bump of the packages in `main` publishes to npm, through trusted publishing without an npm token, every package version npm does not have yet, from the same `pnpm pack` tarball the demo installs; a version already on npm is skipped, so a re-run is safe. Until the repository goes public every run stops at `npm publish --dry-run`, and pull requests always do.

### Changed

- A document slide with `mediaSource: target` takes its hero photo from the cover of its entry in the reference locale; without a cover the build fails and names the document.

### Removed

- The test-only `/e2e-harness/` route and its build flags `PORTFOLIO_E2E`, `MORE_DOCS_E2E`, `IMAGES_E2E_MANIFEST` and `IMAGES_E2E_ORIGIN`; the core ignores them, and Gallery, MoreDocuments and touch input in the viewer are tested on the demo's own pages.

### Fixed

- The underline of the MoreDocuments heading stops at the block's edge instead of running toward the viewport edge on narrow screens.

## [0.6.1] - 2026-10-25

### Changed

- Choose public npm as the delivery channel for the core package (ADR-0016). A spike installed and updated trial packages from git tags, GitHub Packages and npm on the project's pnpm and Astro versions; npm lets sites install the core without accounts or tokens, and CI will publish releases through trusted publishing with provenance. `core` and `migrate-wp` share one version.
- Record what a packaged core integration needs: routes, content collections, MDX components, virtual modules and Tailwind `@source` work from an installed tarball; `@astrojs/react` stays a site dependency and the build's working directory must contain the output directory. The places where `variantCssPlugin` mixes package and site roots are listed for the extraction.

## [0.5.13] - 2026-10-24

### Fixed

- Contact messages reserve space for Telegram service text within a shared UTF-8 budget, and the form explains when a message is too long.
- Import boundaries consistently separate computation from I/O adapters across static and dynamic imports.
- Image publication validates ledger entries when reading and writing, rejecting invalid history before any R2 operation.
- Gallery geometry follows the theme's computed spacing, including customized gaps, without a separate numeric copy.

### Changed

- Define practical contracts for extracting the core, customizing it and upgrading sites.

## [0.5.12] - 2026-10-23

### Changed

- Navigation uses native Astro and browser code. Album, photo and article pages no longer load React for the menu, and page budgets now check JavaScript alongside CSS.
- English pages load Latin Ubuntu subsets; Cyrillic locales keep the full font files to preserve kerning. Language names follow the page language, and priority images no longer carry an async decoding hint.
- `pnpm check` runs independent groups in parallel while preserving all 17 checks and propagating failures and cancellation.
- Lighthouse checks the same ten URLs in five parallel groups, with three runs per URL, median assertions and the existing thresholds.
- CI looks up exact pass markers before starting Playwright containers or building the portfolio harness. Keys include build inputs, commands and the resolved Node version; failed or cancelled checks cannot record a pass.
- Playwright is upgraded manually together with `@playwright/test` and its visual baselines. Dependabot no longer tracks the image; its digest remains pinned and every copy is checked against the e2e workflow.

### Removed

- Unused Ubuntu `.woff` files; supported browsers use `.woff2`.

## [0.5.11] - 2026-10-21

### Security

- The build generates `_headers`. It contains a Content Security Policy (CSP) with no `'unsafe-inline'` for scripts: the theme script and other inline scripts are allowed by their hashes. It also sets `frame-ancestors 'none'`, HSTS, `Referrer-Policy`, `Permissions-Policy` and `nosniff`. The image host comes from the config and the Turnstile host from the form's single constant. `check:production-build` fails when the file is missing, a directive is absent or an inline script has no hash.
- Every action in CI is pinned to a commit SHA, and the Playwright image is pinned by digest. Dependabot updates both weekly. A test in `pnpm check` fails on an unpinned action or image.
- Telegram messages from the contact form are sent without link previews. `TURNSTILE_VERIFY_URL` and `TELEGRAM_API_BASE` take effect only with `CONTACT_E2E_MOCK_UPSTREAMS=1`; without that flag, production ignores them.

### Changed

- Hashed `/_astro/*` files and fonts are served with `Cache-Control: public, max-age=31536000, immutable`.

## [0.5.10] - 2026-10-20

### Added

- `check:code-comments` in `pnpm check` lexes comments in TypeScript, JavaScript, Astro, CSS, YAML and shell files across the repository (except `src/content`, `docs/` and vendored folders) and fails on Cyrillic, milestone references (`S<n>`, `EH-<n>`, `AD-<n>`) and the legacy theme name in a comment, and on the legacy class prefix anywhere in code; strings and YAML data are left alone.

### Changed

- Code comments in `src`, `scripts`, `functions`, `migration`, `e2e`, `config`, `.github` and the root configs are short English explanations of why, with stage and audit references dropped and stale claims corrected rather than translated; test names and CLI messages are in English too.

## [0.5.9] - 2026-10-19

### Added

- `check:css-layers` in `pnpm check` fails on CSS outside a cascade layer, an entry stylesheet without `layers.css` first, an unlayered inline `<style>` and a `global.css` that does not import the layout tokens into `layer(theme)`.
- CI checks the CSS weight of the home, album, photo and article pages against the site's page budget file with no tolerance, and builds the site with every variant family switched to show that `dist` holds exactly the selected variants.
- CI checks every commit message of a pull request; the allowed types (the Conventional Commits set) now sit in `AGENTS.md` beside the scopes.
- Gates check that `site.yaml` and `seo.yaml` are read only by the config loader, that the image descriptor path, manifest file name and reader and the sha256 format are each declared once, and that no Playwright config builds the site.

### Changed

- Lighthouse asserts on the median of three runs instead of the best, Playwright fails a CI run on a test that passes only on retry, the portfolio and gallery baselines are compared in CI, and `pnpm test` fails when it finds no tests; the Lighthouse pass is re-measured after a change to `ci.yml` or `.nvmrc`.
- The fact-check ledger and coverage checks run in CI; a stale digest or a document without a fact-check only warns, and the review packet no longer shows freshness.
- The `migration/` and `src/lib` → `src/components` boundaries also catch dynamic `import()`, and `migration/data` paths and root tool configs fall under the migration boundary; the image-site fixture follows the main lint style.
- `commit-msg` rejects an unlisted type, a malformed header and AI attribution in any trailer or "made/generated with" phrase; `check:local-paths` catches home, Windows, escaped, Homebrew and temp-folder paths in files of any size; the production build scan covers every text file and checks the image host on every page.
- e2e tests take the viewer copyright from the image config instead of a literal.

## [0.5.8] - 2026-10-18

### Changed

- Unlisted documents, albums and photos (a photo inherits it from its album) stay reachable by URL but leave the sitemap and carry `noindex,follow`; `check:seo-artifact` fails when one is indexed, listed in the sitemap or not built, and checks that the image rights URL points at this site's `/rights/` page (ADR-0010).
- The migration suite is green again and runs as its own CI job; the import tests keep the hand-written legal texts in their sandboxes.
- A push to `main` skips the checks a PR already passed only when that PR run tested the exact tree that landed, recorded as a `tested-tree-*` artifact; anything unproven runs everything (ADR-0015).
- `src/lib` no longer imports `src/components`, and lint enforces it: the image `sizes` and viewer-data modules moved to `src/lib/portfolio/`, and the home slider receives its featured set from the route instead of reading the file itself.
- Unit tests build their site config inside the test; only the loader test reads the real `site.yaml`, and only for the schema and required keys.
- The language switcher and theme toggle use sibling stylesheets instead of scoped `<style>` blocks; the toggle icons are renamed `theme-toggle__icon--*`.

### Fixed

- With reduced motion requested, hovered or focused menu labels and the sticky header's logo swap no longer move.
- A hovered home slider arrow now reaches full opacity instead of staying at 0.55.

## [0.5.7] - 2026-10-16

### Changed

- The hero slider's legacy class names are renamed to `hero-swiper` and `hero-section`; no legacy-prefixed names remain in code.
- Every CSS comment is a short English note on why, or is gone: stage labels, audit references and legacy theme file paths are removed, as are the Russian header of the generated layout tokens file and the legacy names in the menu animation comments.
- The CSS rework is complete: against the measurement before it, CSS per page is down 52 % raw on the home page, 36 % on an album, 37 % on a photo and 30 % on an article.

## [0.5.6] - 2026-10-16

### Changed

- Every menu hover effect, top-section pattern, album page layout and compact card look (`title-strip`, `title-slide`) has its own stylesheet, and a page loads only the variants `site.yaml` selects: the menu effect, the pattern, the album layout plus any album's own `layout`, and every card look chosen by `portfolio.card` or `moreDocs.*.card`. Changing a value in the config changes the loaded file without a code edit.
- CSS per page drops further on pages with these components: an album from 18.2 to 17.0 KB gzip, a photo from 17.6 to 16.6 KB and an article from 20.7 to 19.5 KB; the home page, which renders none of them, is unchanged.
- E2E harness builds (`PORTFOLIO_E2E`, `MORE_DOCS_E2E`) load every variant, because the harness renders unselected ones; production builds are unaffected.

## [0.5.5] - 2026-10-16

### Changed

- Portfolio cards and their layouts, the album list, album intro and album grid, MoreDocuments, the course badge, the PhotoSwipe viewer, the photo page, the contacts page and the contact form each own a stylesheet, imported by the component or route itself into the `components` layer; route stylesheets live in `src/styles/pages/`. `components.css` is gone, and `global.css` keeps only the layer order, Tailwind, the theme, layout tokens, base rules and prose, including the Callout, Note and Links blocks that remark renders inside it.
- A page loads only the CSS of the components it renders: against the baseline measured before the CSS rework, CSS per page drops from 23.4 to 12.4 KB gzip on the home page, from 22.8 to 18.2 KB on an album and from 23.8 to 20.7 KB on an article.
- The Note block's root rule and the Wrap Around link rule use zero-specificity `:where()`, so the rules that override them win whichever order the stylesheets load in after a View Transition.
- Social link items carry a `social-icon--<id>` modifier instead of the bare id as a class, so a link id no longer collides with page classes such as the contacts layout's `.contacts`; the icons stay in place.
- These stylesheets also bypass Tailwind's lightningcss step, so the course badge's `-webkit-backdrop-filter` (Safari before 18) is written by hand, and `color-mix()` fallbacks are dropped there as in 1.5.4.

## [0.5.4] - 2026-10-16

### Changed

- Header, navigation, fullscreen menu, hero slider, top section, footer, social icons, the text page hero and both page layouts each own a stylesheet next to the component, imported by the component itself into the `components` layer; the shared `components.css` keeps only page components and prose until they are split too.
- A page now loads only the shell CSS of the components it renders: the hero and fullscreen-home rules ship with the home page alone, the header, footer and top section with inner pages alone; this saves about 7 KB raw on inner pages and 18 KB on the home page.
- Shell component stylesheets no longer pass through Tailwind's lightningcss step, so their `color-mix()` rules lose the `@supports` fallbacks Tailwind added (about 6 KB raw per page); browsers without `color-mix()` (Safari before 16.2, Chrome before 111) — below Tailwind v4's own targets — get no fallback colors there.
- CI on a merge into `main` skips the Playwright jobs, Lighthouse and `pnpm check` when the merged tree is identical to a PR head whose CI run passed; the build and the live image and portfolio checks still run, and any other case runs every check.
- A new push to a PR cancels that PR's stale CI run; runs on `main` are never cancelled.
- The contact-form and MoreDocuments E2E suites run in one CI job, `contact-more-docs-e2e`, to share one container start.

## [0.5.3] - 2026-10-15

### Changed

- All CSS lives in cascade layers whose order — `properties, theme, base, vendor, components, utilities` — is declared once in `src/styles/layers.css`; every stylesheet entry point imports it first, so the order holds whichever chunk the browser parses first.
- Swiper and PhotoSwipe styles load into the `vendor` layer, so site rules beat them by layer order instead of doubled selectors such as `.pswp.pswp`, which are gone; the slider controls keep their place after a View Transition round trip.
- Component rules sit below Tailwind utilities, so a utility class in markup now overrides a component rule; the published site renders unchanged.
- `pnpm css:coverage` counts unlayered rules and the `components` layer as own CSS; Tailwind's `theme`, `base` and `utilities` layers and the `vendor` layer are not counted.

## [0.5.2] - 2026-10-14

### Added

- `pnpm check:color-literals` (part of `pnpm check`) fails on any color literal — hex, color function or named color — in CSS or an Astro `<style>` block outside the theme file.

### Changed

- Fonts, design tokens, the light-theme overrides and every component palette (Callout, Note, contact form, image frame) live in one theme file, `src/theme/theme.css`; component rules reach colors only through its tokens, so a site restyles by replacing that file. Alpha variants are mixed in place from a few base tokens, so 112 color values became 54 tokens.
- `/status/` badges and freshness labels use Tailwind's built-in palette, so their hues shift slightly.
- Shared CSS grows by about 1 KB gzip, because Tailwind adds a fallback to every `color-mix()`; the growth is accepted and the CSS baseline is updated.

### Fixed

- The header logo scroll-fade and the top-section parallax work again in production builds: the CSS minifier no longer merges `animation-timeline` into the `animation` shorthand, which Chrome rejected.

## [0.5.1] - 2026-10-14

### Added

- `pnpm css:coverage` builds the site for the base `site.yaml` and for variant configs covering every enum, boolean and literal value of the schema, opens every page in the browser in both themes, at every viewport and with the menu, slider and viewer open, and reports which own CSS rules never match any element. It also prints the CSS weight of the typical pages. It builds, so it is not part of `pnpm check`.
- A CSS baseline records the weight of the home, album, photo and article pages, before and after the dead-rule cleanup, for the rest of the CSS rework.

### Changed

- `/status/` no longer assumes the site's locales: its English copy carries an explicit `lang="en"` while the header, footer and `<html lang>` stay on the default locale, translation freshness labels name the translated locales from `content.locales`, and document titles keep their own language.
- On a one-locale site `/status/` lists documents under "Documents" without the freshness column, translation summary or Translations metric; `build:one-locale` fails if any of them remains.

### Removed

- Five `/status/` tone classes (`fg`, `note`, `heading`, `published`, `review`) that no markup emitted.

## [0.4.5] - 2026-10-14

### Added

- `menu.items` in `site.yaml` sets the navigation shared by the desktop menu, the overlay panel and the footer: section segment, a label per locale and an optional section icon. Removing an item hides the section from navigation; its routes keep working.
- `identity` in `site.yaml` sets the site title, the fallback photo alt text and the copyright holder per locale, plus the copyright start year.
- The `/rights/` text lives in `src/content/legal/rights.<locale>.md`, one section per active locale; `pnpm content:validate` requires it in every locale.
- Config labels must cover every locale in `content.locales`; a missing one fails with its key path.

### Changed

- Social links in `site.yaml` are a single record shape (`id`, `href`, `label`, `icon`, `hover`). Icons load by name from `src/assets/icons/social/`, so a new network needs no component change, and the hover colour comes from the config.
- Footer privacy links on language-neutral pages follow `content.locales`, reference locale first.

### Removed

- `menu.courses`, the hardcoded `navItems` list and the per-network hover CSS rules.
- Per-network host pinning for social links; external links must be https.
- Owner name and site title from the i18n dictionaries, and the temporary locale-literal ESLint exemption for `rights.astro` and `site-footer.astro`.

## [0.4.4] - 2026-10-14

### Added

- `origin` in `site.yaml` sets the canonical production origin (https, no path or trailing slash). Astro `site`, canonical and hreflang URLs, the sitemap, `/status/`, the SEO artifact gate and `smoke:prod` read it from there.
- `factcheck.ownHosts` in `site.yaml` lists the author's former hosts. Together with the origin host and the `www.` variants of each, they mark fact-check links as self-links.
- The SEO artifact gate and `build:one-locale` require the first rule of `_redirects` to send the root to the default locale.

### Changed

- `robots.txt` and the root redirect `/ → /<default locale>/` in `_redirects` are written at build time from the config. `public/robots.txt` is removed, and `public/_redirects` keeps only the legacy rules.

### Removed

- The hardcoded `SITE_ORIGIN` constant and the fact-check own-domain list.

## [0.4.3] - 2026-10-14

### Added

- `pnpm build:one-locale` builds the site from `site.yaml` narrowed to its reference locale into a scratch directory. It fails if any page, sitemap URL or language switcher of another locale remains, or if a published route of the kept locale is missing. CI runs it after the production build.
- The `SITE_CONFIG_PATH` environment variable points the config loader at another `site.yaml`. It defaults to `src/config/site.yaml`.

### Changed

- Pages live once under `src/pages/[locale]/` instead of the duplicated `en/` and `ru/` trees. Each route builds its static paths from `content.locales`, and the published URLs are unchanged.
- The privacy link on the contacts page is built from the page locale.
- The language switcher renders nothing on a one-locale site.
- The ESLint ban on `'en'`/`'ru'` literals now covers the page tree. Only `rights.astro` and `site-footer.astro` stay exempt until 1.4.5.

## [0.4.2] - 2026-10-13

### Added

- `content.locales` in `site.yaml` lists the site's active locales. The order is the language switcher order, and the first one is the default locale (x-default, Astro `defaultLocale`). `content.referenceLocale` must be one of them.
- `LOCALE_CATALOG` in `src/config/locale-schema.ts` declares each supported locale once, with its switcher label, `og:locale` and Intl tag.
- ESLint bans `'en'`/`'ru'` literals in live code outside `src/config`, tests and the smoke/e2e runners. The per-locale page trees, `rights.astro` and `site-footer.astro` are exempt until 1.4.3 and 1.4.5.

### Changed

- Astro `i18n`, the sitemap filter, hreflang alternates and x-default, `og:locale`, the SEO artifact check, the redirect contract and `/status/` take their locales from the config instead of hardcoded `en`/`ru` lists.
- Translation pairs are built from the reference locale and each other active locale. `content:translation-marker` labels each line with the translation locale.
- `translatedFromDigest` is forbidden on the reference locale instead of being allowed only on `en`. The rule moved from the content schema to `content:validate` (code `reference-marker`), and `locale-gap` now requires every active locale.

## [0.4.1] - 2026-10-13

### Changed

- `lib` modules no longer import the site config singleton. Content loaders, banners, document cards, MoreDocuments, the photo page and `/status/` take the config section they need as an argument, and routes pass `site`.
- The variant lists (card presentations, album and portfolio layouts, card grid ratios, footer curve shapes) moved to `src/config/variants.ts`, so `src/config` no longer imports `lib`.
- ESLint bans `src/lib` from importing `config/site`, and from importing `config/loader` outside tests. It also bans `src/config` from importing `lib`.
- The banner assignment check is cached per `banners` object and reference locale instead of once per module.

### Removed

- `src/lib/cards/presentation.ts`; the card presentation list now lives in `src/config/variants.ts`.

## [0.3.3] - 2026-10-13

### Changed

- The `translatedFromDigest` marker is written only by `content:translation-marker:confirm --document <collection>/<key> --write`. `/translate` calls it after writing a translation instead of adding the digest by hand. The CLI is now `scripts/translation-marker.ts`.
- Every write to `data/factcheck/ledger.yaml` goes through `scripts/factcheck.ts`, which has four modes. `extract` seeds the ledger. `merge` merges a researcher's findings by `(kind, raw)`, keeps each finding's id, and keeps the owner decision only while the recommendation is unchanged; a changed recommendation goes back to `open`. `researched` stamps the research date and source digest, replacing `extract --restamp`. `decide` records owner decisions. `/factcheck` calls these instead of editing the YAML and running prettier. A failed run leaves the ledger untouched.

### Removed

- The one-off `content:translation-marker:stamp` backfill and its mode.

## [0.3.2] - 2026-10-12

### Changed

- The image release descriptor (`src/generated/images-release.json`) and cache-release manifests are read only through `src/lib/images/release.ts`: `loadReleaseDescriptor` and the new `loadManifestFile`. Image CLIs, gates, the catalog and migration go through them, and the descriptor path, the releases folder and the manifest filename are each declared once.
- A pre-v3 release manifest gets the same "not renderable by the v3 site runtime" error wherever it is read. Other manifest read errors name the file. Activation reports why the current descriptor could not be loaded.
- The sha256 format is declared once, in `src/lib/sha256-schema.ts`, and imported by the content, image, fact-check and migration schemas.

## [0.3.1] - 2026-10-12

### Changed

- `src/config/site.yaml` and `src/config/seo.yaml` are read only by `src/config/loader.ts`, straight from disk instead of through Vite `?raw` imports. The site, CLIs, gates, migration and e2e all go through it, and each file's path is declared in one place.
- The `en`/`ru` locale schema is declared once, in `src/config/locale-schema.ts`, and imported by the config, content and contact-form schemas.
- In `astro dev`, editing either config file reloads the open page automatically, as before.

### Removed

- `scripts/lib/site-content.ts` and `scripts/lib/site-layout.ts`; their callers load the section they need through the shared loader.

## [0.2.6] - 2026-10-12

### Fixed

- Fact-check end notes (`:::note{claim=…}`) may sit before or after an article's trailing `:::links` blocks: `/factcheck-apply` edits them in place instead of stopping, a new note block goes before the links, and translation freshness ignores the notes in both layouts.

## [0.2.5] - 2026-10-12

### Changed

- WordPress migration tests run in their own vitest project, `pnpm test:migration`, and are no longer part of `pnpm test` or `pnpm check` (`pnpm check` went from ~47 s to ~35 s); `/import-wp` runs them, followed by `content:fixture:check`, before any re-import and stops if either is red.
- ESLint enforces import boundaries: `src`, `scripts`, `functions`, `e2e` and `astro.config.mjs` may not import `migration/`, and `src` may not import `scripts/`.

### Removed

- `fixture-drift.test.ts`, which only re-ran `content:fixture:check`.

## [0.2.4] - 2026-10-12

### Changed

- WordPress migration code, CLIs, their tests and import data moved into one `migration/` zone (`migration/lib`, `migration/scripts`, `migration/data`): the WordPress, qTranslate, importer, decision, translation and errata modules from `src/lib`, the migration scripts and their `scripts/lib` helpers, and the migration and legacy data. `data/` now holds only live data (`factcheck/`, `images/`), and no route or live script imports the migration zone.
- `pnpm` command names are unchanged and point at `migration/scripts/`; `/import-wp` uses the new paths.
- `content:translations:draft` writes its reading files to the ignored `.cache/translation-drafts/`.

### Fixed

- `content:import:fixture:check` copies `src/config/site.yaml` into its temporary root and passes again.

### Removed

- The empty translation drafts folder under `docs/` and its `.gitignore`, `.prettierignore` and `lint:md` exclusions.

## [0.2.3] - 2026-10-12

### Changed

- `images:colormode` writes the detected `colorMode` straight into `src/content/photos/<id>.yaml`, inserting one line and leaving the rest of the file untouched; an existing value is kept as an authored override (ADR-0010), and a mismatch with detection is printed as a warning.
- The importer no longer fills `colorMode` from a sidecar; `/import-wp` runs `images:colormode` after its validation phase and checks that the masters/archive roots are set before the destructive write.

### Removed

- The `src/generated/photo-colormode.json` sidecar and the `check:colormode` gate in `pnpm check`.

## [0.2.2] - 2026-10-10

### Changed

- Live data now sits in folders named by its reader: the master registry moved to `data/images/masters.jsonl` (the fixture registry follows as `tests/fixtures/images/masters.jsonl`), and the fact-check ledger to `data/factcheck/ledger.yaml`; `/add-album`, `/process-images`, `/factcheck` and `/factcheck-apply` use the new paths.
- The registry and the ledger are each read through one loader with the path defined in one place; `content:factcheck:extract` recreates the ledger folder when it is missing.

## [0.2.1] - 2026-10-10

### Changed

- Fact-check (`/factcheck` and `content:factcheck:extract`/`review`/`check`) reads the reference-locale documents in `src/content` instead of the legacy WordPress corpus and migration decisions, so it checks the published text; every article and page is in scope, including ones without a legacy id.
- A fact-check digest covers the reference-locale title and body without the managed `:::note` region; `content:factcheck:extract --restamp <key>` refreshes it after re-research, and `/factcheck` runs `extract` first so a document edited since its research is picked up again.
- CI fails before the production build when the public Turnstile site key is not configured, instead of shipping a contact form that always answers "challenge".
- ESLint ignores inline config comments (`noInlineConfig`), so an `eslint-disable` no longer suppresses an error and fails `lint:ci` as a warning.

### Removed

- The unused `appliedAt`/`appliedDigest` markers and the `applied` count in the fact-check ledger and review packet.

## [0.1.8] - 2026-10-09

### Changed

- CI skips a Playwright job (`e2e`, `contact-e2e`, `images-e2e`, `portfolio-e2e`, `more-docs-e2e`) when the same build with the same test inputs already passed it, so commits that touch only documentation run no Playwright at all; a skipped job stays green and states the reason in the run summary, and the live image and portfolio checks always run.
- The five Playwright jobs share one reusable workflow, and their reports are now named `<job>-playwright-report`.

## [0.1.7] - 2026-10-09

### Changed

- Content-ops skills no longer forbid `pnpm build`: after a run that changed files they build the site before reporting done, like any other change; `/validate` keeps its own build order after owner confirmation.
- PR labels follow one documented scheme: at least one type label and every matching risk label.

## [0.1.6] - 2026-10-09

### Added

- A `commit-msg` hook rejects AI attribution (a `Co-authored-by` trailer naming Claude, Codex, Cursor, Copilot, Gemini or another AI tool, and "Generated with…" lines) and scopes outside the list in `AGENTS.md`, which it reads as the single source; commits without a scope, merges, reverts and fixups pass.

## [0.1.5] - 2026-10-09

### Changed

- ESLint enforces the code style that used to live only in agent instructions: `type` instead of `interface`, comments that start lowercase (acronyms, CamelCase names, ids and continuation lines are left as written), named exports outside tool configs, and no `enum` or JSDoc; existing code was brought in line in one autofix pass.
- `@ts-ignore` and `@ts-expect-error` without an explanation are lint errors, and an unused `eslint-disable` directive is now an error instead of a warning.
- Agent style instructions drop every rule the linter or Prettier now checks.

## [0.1.4] - 2026-10-09

### Changed

- CI builds the production site once, in the `gates` job, and shares that `dist` as an artifact with e2e, contact E2E, Lighthouse and the portfolio live smoke, so later jobs test exactly the build that passed the checks; only the portfolio and MoreDocuments harness jobs still build, under their own E2E flags.
- Lighthouse runs only on a build it has not already passed: `gates` fingerprints `dist` (leaving out `status/`) and a cached pass for the same fingerprint, Lighthouse config and lockfile skips the measurement.
- Playwright configs share one base and only start a preview; `pnpm test:e2e` and the harness runners build `dist` before testing.

### Fixed

- Builds are reproducible: the gallery script loads from one fixed place instead of following whichever gallery finishes rendering first.

## [0.1.3] - 2026-10-09

### Changed

- CI now runs every gate in `pnpm check`, including the page-route, local-path, image-policy, image-public-config, color-mode and layout-token checks that only the local pre-push hook used to run; the pre-push hook is removed.

### Removed

- Tests that duplicated a gate or pinned the current corpus: the repository content snapshot test and the layout-token check against the real `site.yaml`.

## [0.1.2] - 2026-10-09

### Fixed

- Script headers, the content-model doc and ADR-0011 no longer claim that the on-demand migration checks run in `pnpm check` or CI, or that `/factcheck-apply` writes applied markers or refreshes the fact-check digest.
- Code comments no longer name the retired image domain or the site domain.

## [0.1.1] - 2026-10-08

### Removed

- Unused code, one-off scripts and their package aliases (`content:import:check`, `test:e2e:update`, `images:manifest:init`, `images:contact-sheet`, the factcheck digest and apply-plan helpers), plus image assets that no page used.

### Changed

- Image descriptor checks now suggest commands that exist, and docs and agent skills no longer point at removed tools.

## Before [0.1.1], the former 1.1.1 (2026-07-19 to 2026-09-29)

The site's earlier numbering, the versions before the former 1.1.1 (now [0.1.1]), built the engine as a single photography site, migrated from WordPress, before the cleanup that started there. In summary:

- Astro with React islands, strict TypeScript and Tailwind v4; ESLint, Prettier, Vitest, markdownlint and Husky; a CI workflow for typecheck, lint, format, markdown, tests and build.
- A bilingual site shell: header, desktop navigation, a fullscreen menu overlay, footer, a route-aware language switcher, a no-flash theme toggle with a dark default, and design tokens with self-hosted Ubuntu and fluid typography.
- A fullscreen home with a Swiper hero slider fed from a featured-content file and the active image manifest, with a pause contract between the menu and the slider.
- A WordPress migration pipeline: dump and WXR parsing, qTranslate splitting, normalization into intermediate data, master-image matching, and a fail-closed importer into Content Collections with ownership hashes, rollback and drift checks.
- A photo taxonomy of top-level categories, albums referencing photos, a place hierarchy and controlled tags, with Recent and Favorites slices derived from the data.
- An image platform: a `sharp` and ExifTool derivative pipeline with an AVIF/WebP width ladder, role-based watermarks, dominant-color placeholders, stripped sensitive metadata, content-hashed releases, a deterministic manifest, publication to R2 and live integrity checks.
- Portfolio, album and photo routes with masonry, justified, square and rect layouts and a PhotoSwipe viewer; articles, pages and courses with MDX blocks (Callout, Wrap Around, galleries, `:::links`, `:::note`) and related-document sections.
- A Turnstile-protected contact form handled by a Cloudflare Pages Function with shared client and server validation and delivery to Telegram.
- A working mode where authored Markdown and MDX in `src/content` are the edit surface: `content:validate`, translation markers, fact-check and errata workflows, and content-ops agent skills.
- A noindex `/status/` page with publication and translation freshness, a bilingual privacy policy, SEO descriptions with a post-build artifact check, and a production smoke test.
- Release gates: Playwright e2e and visual snapshots, contact-form E2E, and release-blocking Lighthouse.
