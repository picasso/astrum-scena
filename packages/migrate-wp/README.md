# @picasso-ai/astrum-scena-migrate-wp

[![CI](https://img.shields.io/github/actions/workflow/status/picasso/astrum-scena/ci.yml?branch=main&label=CI&style=for-the-badge)](https://github.com/picasso/astrum-scena/actions/workflows/ci.yml)
[![npm](https://github.com/picasso/astrum-scena/raw/main/.github/assets/badge-npm.svg)](https://www.npmjs.com/package/@picasso-ai/astrum-scena-migrate-wp)
![Node](https://github.com/picasso/astrum-scena/raw/main/.github/assets/badge-node.svg)
![Astro](https://github.com/picasso/astrum-scena/raw/main/.github/assets/badge-astro.svg)
[![License](https://github.com/picasso/astrum-scena/raw/main/.github/assets/badge-license.svg)](https://github.com/picasso/astrum-scena/blob/main/LICENSE)

The WordPress migration of an [Astrum Scena](https://www.npmjs.com/package/@picasso-ai/astrum-scena)
site. It turns a WordPress export into a corpus the owner can review, imports it into the site's
content with the owner's decisions, translations and corrections, and lists the imported photos in the
site's master registry, where the core looks for their masters. A site installs it for its migration phase only and removes it once the content
lives in the site.

![Astrum Scena migrate-wp: three gold frames on a lit stage under a starry sky, each holding an unfinished sketch of the photograph to come](https://github.com/picasso/astrum-scena/raw/main/.github/assets/astrum-scena-migrate-wp-readme-banner.webp)

## Installation

The package is released together with the core under one version, recorded in
[`CHANGELOG.md`](https://github.com/picasso/astrum-scena/blob/main/CHANGELOG.md), so a site installs
the exact version of its core, then lets the core install the package's skill:

```sh
pnpm add --save-exact @picasso-ai/astrum-scena-migrate-wp@<core-version>
pnpm exec astrum-scena install
```

The site's `site.yaml` needs a `migration:` section, which says where the migration data and the
reports live; after adding it, run `astrum-scena config resolve`. The package ships compiled
JavaScript and needs no build step; its peers are the core, `astro` and `prettier`, which a site
already has.

## The migration in five steps

The skill `/import-wp` leads an agent through the steps in this order, stopping for the owner's
decisions:

1. **Normalize** the SQL dump and the WXR export into the corpus and its inventory and quality
   reports: `astrum-scena-migrate-wp normalize --sql-zip <zip> --wxr <xml>`.
2. **Decide** what each WordPress entity becomes, from the contract `decisions:draft` writes, with the albums' and photos' editorial and the
   mapping of the legacy terms; `decisions:review` renders the packet, `decisions:check` checks it.
3. **Translate and correct** the texts the import applies, and log every correction to the corpus
   in the errata.
4. **Import** the corpus into the site's content; `import --check` compares without writing.
5. **Find the masters.** `photos:list` adds the imported photos to the master registry, with the paths of
   their fallback copies; the core's `astrum-scena photos identify` then finds their masters, so the photos
   can be published from the site's own images. `photos:list` needs the decisions, the corpus and
   the directory of the copies but not the import, so it may run before it.

Once the owner edits a file the import wrote, the site is in its working mode and the phase can be
closed: set `migration.closed: true`, run `astrum-scena config resolve`, then remove the package and
its skill. Until both are gone `astrum-scena check` fails and names them.

## Commands

`astrum-scena-migrate-wp <command> [options]`; `--help` lists the commands and `<command> --help`
the options of one.

| Command                                     | What it does                                     |
| ------------------------------------------- | ------------------------------------------------ |
| `normalize`                                 | parses the WordPress export into the corpus      |
| `import`                                    | imports the corpus into the site's content       |
| `decisions:draft`                           | writes a first decision contract over the corpus |
| `decisions:review`, `decisions:check`       | render and check the owner's decisions           |
| `translations:review`, `translations:check` | render and check the translations of the import  |
| `translations:refresh-digest`               | renews the digest of a translation, for approval |
| `errata:check`                              | checks the log of corrections to the corpus      |
| `photos:list`                               | adds the imported photos to the master registry  |

## Documentation

- [Migrating a WordPress site](https://github.com/picasso/astrum-scena/blob/main/packages/core/docs/migration.md)
  — the guide: when to install, the steps, the working mode and closing the phase.
- [Reference](https://github.com/picasso/astrum-scena/blob/main/packages/migrate-wp/docs/reference.md)
  — every command, the source config and each file of the migration data, with examples; it ships
  with the package in `docs/reference.md`.
- [Command options](https://github.com/picasso/astrum-scena/blob/main/packages/core/docs/reference/migrate-wp-cli.md)
  — every command and option, generated from the bin.

## License

MIT
