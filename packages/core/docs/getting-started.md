# Getting started

## What the core is

The Astrum Scena core is an Astro integration for photography sites: albums, a portfolio viewer,
articles, an image pipeline and the content tooling around them. A site enables it with one call in
`astro.config`:

```js
import { defineConfig } from 'astro/config'
import astrumScena from '@picasso-ai/astrum-scena'

export default defineConfig({ integrations: [astrumScena()] })
```

and with one line in `src/content.config.ts`:

```ts
import { defineCoreCollections } from '@picasso-ai/astrum-scena/collections'

export const collections = defineCoreCollections()
```

The integration adds the routes, content collections, MDX, Markdown directives, sitemap, site files,
Vite plugins and CSS. The site declares the peer dependency `astro` itself.

Two roots: the core's routes, components and styles resolve from the installed package; the site's
files resolve from the Astro root (`config.root`), never from the working directory:

- `site.yaml`, the one config tree, with its `seo` and `images` sections, and `site.lock.yaml`, the
  effective config resolved from it ([reference](reference/site-yaml.md));
- `src/content/**` (collections, `config/` taxonomy, image sets and place zones,
  `featured/home.yaml`; [reference](reference/site-files.md));
- `data/images/` (the master registry and the publication ledger, read by the image commands);
- `src/generated/` (image release, public image config, layout tokens);
- `src/theme/theme.css`, `src/assets/brand/*.svg`, `public/` (fonts, social image);
- `page-budget.yaml` and `lighthouse.yaml` (the page budget and the Lighthouse CI pages and
  thresholds; [page budget](tooling.md#page-budget), [Lighthouse](tooling.md#lighthouse));
- `accepted-findings.yaml` (optional: the site's accepted findings,
  [Lighthouse](tooling.md#lighthouse));
- `package.json` (the version on `/status/`).

A site keeps only these files; everything else comes from the core and changes with its version.
The `demo/` site of the core's repository is a complete example of each of them.

## A new site with `astrum-scena init`

A site starts as a directory with a `package.json`, Node 24 or later and pnpm 11.28 or later, or 12; `init` adds the
`"type": "module"` the Astro project needs. The site installs the core from npm, pinned to the exact
version while the core is `0.x` ([versions](versions.md)), where `0.y.z` stands for the current
release of the core, with its peer dependency at the range the core supports: a peer added without
a range may take a major the core does not support (`pnpm peers check` names it).

```sh
pnpm add --save-exact @picasso-ai/astrum-scena@0.y.z 'astro@^7.1.1'
pnpm approve-builds esbuild
pnpm exec astrum-scena init
```

pnpm runs no build script of a dependency the site has not allowed: `pnpm add` installs the packages,
then exits with `ERR_PNPM_IGNORED_BUILDS` for esbuild; `pnpm exec` already works, and
`pnpm approve-builds esbuild` allows the script in `pnpm-workspace.yaml` and runs it
([troubleshooting](troubleshooting.md#pnpm-add-stops-with-err_pnpm_ignored_builds)). pnpm 12 may also
list the core under `Packages awaiting approval` with `skills`; nothing needs approving there.

[`astrum-scena init`](reference/cli.md#init), the one command whose root needs no `site.yaml`, only to
exist, writes the skeleton of a new site: one `en` locale, example values in `site.yaml`, the theme,
the taxonomy and legal files, a starting privacy page, `lighthouse.yaml` ([Lighthouse](tooling.md#lighthouse)) and
`page-budget.yaml` ([page budget](tooling.md#page-budget)), `.env.example`, `.gitignore`, `.nvmrc`,
`pnpm-workspace.yaml` and `.github/workflows/ci.yml` pinned to the commit the installed core was
built from (`<sha>` and a warning when it records none), then runs `config resolve`, `layout-tokens`,
`images public-init`, writes the empty release descriptor and the "Commits" section of `AGENTS.md`
with the commit types and scopes ([commit messages](tooling.md#commit-messages)) and runs `install`.
After `pnpm install`, `astro build` passes; `astrum-scena check` and `astrum-scena dist check` pass once
`pnpm exec astrum-scena dist budget --write` has recorded the weights of the pages the budget names
(until then each fails on the page budget alone, naming that command), and `check` also once a
`<sha>` is replaced:

```sh
pnpm exec astro build
pnpm exec astrum-scena dist budget --write
pnpm exec astrum-scena dist check
pnpm exec astrum-scena check
```

It adds the missing
`type`, `version`, `packageManager` (the pnpm running it, or a warning), scripts and the
devDependencies to `package.json`: `husky`, which runs the `commit-msg` hook, and at the ranges of the
core's optional peers `@aws-sdk/client-s3`, which the bucket commands and the `live` job of the CI it
writes need, and `prettier`, `prettier-plugin-astro` and `markdownlint-cli2`, which run the scripts
`format:check` and `lint:md` that the `gates` job of that CI runs. Next to the `prettier.config.mjs`
and `.markdownlint.json` that extend the core's presets it writes a `.prettierignore` that leaves
`src/content` and pnpm's `pnpm-workspace.yaml` out; `lint:md` leaves it out too, with the build output and the fact-check packet the core writes, and
lints the skills and agents `install` writes with the rest.
It merges the build
scripts it allows into the `allowBuilds` of an existing `pnpm-workspace.yaml`, and fails naming every
other file of the skeleton that already exists, writing nothing.

From there, replace the example values of `site.yaml` with the site's own, run
`pnpm exec astrum-scena config resolve`, then `pnpm exec astrum-scena images public-init` when the
edit touched the `images` section (its `rights` carry the site's name too; after an edit of
`rights.copyright`, `rights.credit`, `publicOrigin`, `publicPath`, `ladder.widths` or `formats`,
`check images-public-config` fails until then), and go on with [customization](customization.md). The skeleton writes
the site's name and owner in several fields, each of which the site replaces:
[`origin`](reference/site-yaml.md#origin), [`identity.title`](reference/site-yaml.md#identity-title)
(the name in page titles and the logo's label), [`identity.photoAlt`](reference/site-yaml.md#identity-photoalt),
[`identity.copyright.holder`](reference/site-yaml.md#identity-copyright-holder),
[`privacy.controller.name`](reference/site-yaml.md#privacy-controller-name),
[`seo.description`](reference/site-yaml.md#seo-description) and the
[`images.rights`](reference/site-yaml.md#images-rights) embedded in every photo (`copyright`,
`credit`, `licensor`, `imageId`). Before the launch, replace the text of
`src/content/pages/privacy.en.mdx` with the site's own policy: the skeleton's says only what the core
does ([the privacy page](customization.md#3-content-dictionaries-and-legal-texts)). Until the site has content, `astro build` warns that each content
collection does not exist or is empty ([troubleshooting](troubleshooting.md#the-build-warns-that-a-collection-does-not-exist-or-is-empty)).

### TypeScript stays on 6

A site that type-checks with `astro check` installs `typescript` at `^6`, not the latest, next to
`@astrojs/check`: `pnpm add -D @astrojs/check 'typescript@^6'`.

TypeScript 7 has no compiler API yet, and `astro check` and typescript-eslint are built on that API, so
both fail on it. The pin goes once the peer range of
`@astrojs/check` accepts 7 ([why](https://github.com/picasso/astrum-scena/blob/main/docs/adr/0005-toolchain-version-pins.md)).

## Setting up a site by hand

The same result without `init`, step by step, after the `pnpm add` and `pnpm approve-builds` above,
in a `package.json` with `"type": "module"`:

1. Enable the integration in `astro.config.mjs`. The integration owns `site` and `i18n`, which come
   from `site.yaml`, so the Astro config sets neither; the build fails when it does. A site's
   `vite.build.assetsInlineLimit` applies to every asset but a script or a font, which stay files for
   the CSP; a built page with an inline `<script type="module">` (`is:inline`) fails the build, naming
   the page:

    ```js
    import astrumScena from '@picasso-ai/astrum-scena'
    import { defineConfig } from 'astro/config'

    export default defineConfig({ integrations: [astrumScena()] })
    ```

2. Declare the content collections in `src/content.config.ts` with one call:

    ```ts
    import { defineCoreCollections } from '@picasso-ai/astrum-scena/collections'

    export const collections = defineCoreCollections()
    ```

3. Write `site.yaml` at the site root with the site's own data ([site config](customization.md#1-config-siteyaml);
   the demo's `site.yaml` is a complete example), then resolve it into `site.lock.yaml`, which the
   build reads, and commit both:

    ```sh
    pnpm exec astrum-scena config resolve
    ```

4. Install the core's content skills, their agents, the `commit-msg` hook, the managed block of
   `AGENTS.md`, the configs that extend the presets and the contact form's Pages Function wrappers
   ([skills and presets](tooling.md#skills-and-presets)); rerun it after every upgrade of the core.
   The hook needs `husky` (`pnpm add -D husky`, `"prepare": "husky"` in the scripts) and a "Commits"
   section in `AGENTS.md` ([commit messages](tooling.md#commit-messages)):

    ```sh
    pnpm exec astrum-scena install
    ```

5. Create the theme `src/theme/theme.css`, which defines every `required` and `theme` token of the
   [token reference](reference/tokens.md), each `theme` one at least once inside `@theme`
   ([the theme](customization.md#2-theme-tokens-fonts-logo-and-watermark)), and write the layout
   tokens `src/generated/layout-tokens.css` from `layout.*`; the core's global stylesheet imports
   both, so the build fails without them:

    ```sh
    pnpm exec astrum-scena layout-tokens
    ```

6. Write the public image config `src/generated/images-public.json` from the `images` section, and
   give the site its release descriptor `src/generated/images-release.json`; the build reads both.
   A site without photos takes the empty descriptor `astrum-scena init` writes; a site with photos
   cuts a release with [`images build`](reference/cli.md#images-build) and activates it with
   [`images activate --release <id>`](reference/cli.md#images-activate)
   ([the image pipeline](content.md#photos-and-the-image-pipeline)):

    ```sh
    pnpm exec astrum-scena images public-init
    ```

7. Alias the commands the site uses in its package scripts (`"check:site": "astrum-scena check"`),
   then build with `astro build`. The site's CI runs its scripts `format:check` and `lint:md`, so the
   site adds them, `prettier`, `prettier-plugin-astro`, `markdownlint-cli2` and a `.prettierignore`
   with `src/content/` as `init` does ([upgrading](upgrading.md)). The other optional peers
   (`@aws-sdk/client-s3` and the ESLint plugins) are added only by a site that runs the commands
   needing them; a site with an image bucket needs `@aws-sdk/client-s3`, and the gate
   `images-bucket-peer` fails without it ([the image bucket](infrastructure.md#the-image-bucket)).

8. Write the privacy page `src/content/pages/privacy.<locale>.mdx` in every locale: the contact form and
   the footer link to it, and `dist check` fails without it
   ([the privacy page](customization.md#3-content-dictionaries-and-legal-texts)).

9. Name the typical pages of the site in `page-budget.yaml` and record their weights after the build,
   and name the pages and thresholds of Lighthouse CI in `lighthouse.yaml`
   ([page budget](tooling.md#page-budget), [Lighthouse](tooling.md#lighthouse) show both files); the
   gates and the site's CI fail without them. Add `.lighthouseci/`, where a local Lighthouse run
   writes its reports, to `.gitignore`:

    ```sh
    pnpm exec astrum-scena dist budget --write
    ```

## Next

- [Customization](customization.md): what a site may change, from config to its own pages.
- [Content](content.md): collections, taxonomy, MDX blocks, translations and the image pipeline.
- [Commands, CI and tooling](tooling.md): the `astrum-scena` bin, the reusable CI workflow, ESLint,
  Prettier, skills and presets.
- [Site infrastructure](infrastructure.md): what to set up in Cloudflare and GitHub before the site
  goes live.
- [Troubleshooting](troubleshooting.md): the traps a site meets only when something fails.
