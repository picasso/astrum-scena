# @picasso-ai/astrum-scena

[![CI](https://img.shields.io/github/actions/workflow/status/picasso/astrum-scena/ci.yml?branch=main&label=CI&style=for-the-badge)](https://github.com/picasso/astrum-scena/actions/workflows/ci.yml)
[![npm](https://github.com/picasso/astrum-scena/raw/main/.github/assets/badge-npm.svg)](https://www.npmjs.com/package/@picasso-ai/astrum-scena)
![Node](https://github.com/picasso/astrum-scena/raw/main/.github/assets/badge-node.svg)
![Astro](https://github.com/picasso/astrum-scena/raw/main/.github/assets/badge-astro.svg)
[![License](https://github.com/picasso/astrum-scena/raw/main/.github/assets/badge-license.svg)](https://github.com/picasso/astrum-scena/blob/main/LICENSE)

The Astrum Scena core: an Astro integration for photography sites. Albums, a portfolio viewer,
articles, an image pipeline and the content tooling around them come in one package that a site
enables with one call in `astro.config`; the site keeps only its config, content, theme and images,
and everything else changes with the version of the core.

![Astrum Scena: three framed landscape photographs on a lit stage under a starry sky](https://github.com/picasso/astrum-scena/raw/main/.github/assets/astrum-scena-readme-banner.webp)

## Installation

A site starts as a directory with a `package.json` (Node 24 or later and pnpm 11.28 or later, or 12;
`init` adds `"type": "module"`). It installs the core, pinned to the exact version while the core is
`0.x`, where `0.y.z` stands for the current release, with its peer dependencies at the ranges the core
supports; `pnpm add` installs them, then stops with `ERR_PNPM_IGNORED_BUILDS` because the site has not
yet allowed the build script of esbuild; `pnpm exec` already works, and `pnpm approve-builds esbuild`
allows the script before `init`:

```sh
pnpm add --save-exact @picasso-ai/astrum-scena@0.y.z 'astro@^7.1.1' 'react@^19.2.7' 'react-dom@^19.2.7' '@astrojs/react@^6.0.1'
pnpm approve-builds esbuild
pnpm exec astrum-scena init
```

`astrum-scena init` writes the skeleton of a buildable site: `site.yaml`, the theme, the taxonomy,
the CI workflow and the configs; [getting started](docs/getting-started.md) describes it and the same
setup by hand.

## A minimal site

The integration in `astro.config.mjs`:

```js
import astrumScena from '@picasso-ai/astrum-scena'
import { defineConfig } from 'astro/config'

export default defineConfig({ integrations: [astrumScena()] })
```

the content collections in `src/content.config.ts`:

```ts
import { defineCoreCollections } from '@picasso-ai/astrum-scena/collections'

export const collections = defineCoreCollections()
```

and the site's own data in `site.yaml`, resolved into the committed `site.lock.yaml` with
`pnpm exec astrum-scena config resolve`. The demo of the core's repository is a complete site.

## Documentation

The [documentation](docs/README.md) ships in the package, for the version installed:

- guides: [getting started](docs/getting-started.md), [customization](docs/customization.md),
  [content](docs/content.md), [modules](docs/modules.md), [commands, CI and tooling](docs/tooling.md),
  [contact form](docs/contact-form.md), [upgrading](docs/upgrading.md),
  [versions and the public API](docs/versions.md), [troubleshooting](docs/troubleshooting.md);
- the reference of every name of the public API, generated from the core's sources:
  [`site.yaml`](docs/reference/site-yaml.md), [site files](docs/reference/site-files.md),
  [commands](docs/reference/cli.md), [entry points](docs/reference/exports.md),
  [MDX components](docs/reference/mdx-components.md),
  [directives](docs/reference/directives.md), [tokens](docs/reference/tokens.md),
  [UI texts](docs/reference/i18n.md), [environment variables](docs/reference/env.md),
  [replacement points](docs/reference/replacement-points.md) and [modules](docs/reference/modules.md).

## Versions and upgrades

Until the owner releases `1.0.0`, a separate decision with no date, the version is `0.y.z`, where a
breaking release raises `y` and any other `z`, and a site pins the exact version; from `1.0.0` it
follows semver. Every breaking release has a section in
[`UPGRADING.md`](https://github.com/picasso/astrum-scena/blob/main/UPGRADING.md), which a site applies
one release at a time; the [version policy](docs/versions.md#versions) and
[upgrading](docs/upgrading.md) describe both.
What each release changed is in
[`CHANGELOG.md`](https://github.com/picasso/astrum-scena/blob/main/CHANGELOG.md).

## License

MIT, see `LICENSE`. A few assets are based on third-party work and keep their own licences; each is
listed with its source in `THIRD_PARTY_NOTICES.md`, which the package ships.
