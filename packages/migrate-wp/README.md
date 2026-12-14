# @picasso-ai/astrum-scena-migrate-wp

The WordPress migration of an Astrum Scena site. A site installs the package for its migration phase
only: it turns a WordPress export into the normalized legacy corpus the import builds on, and it
reaches the core only through the entry point `@picasso-ai/astrum-scena/migration`. The core never
imports it. The package is private until it is released together with the core under one version.

## The bin

`astrum-scena-migrate-wp <command> [options]` runs a subcommand; `--help` lists the subcommands,
and `<command> --help` lists the options of one. Exit codes: `0` done, `1` the command failed, `2`
the command line is wrong.

## `normalize`

```sh
pnpm exec astrum-scena-migrate-wp normalize --sql-zip <zip> --wxr <xml> [--root <dir>] [--uploads <dir>] [--reconciliation <dir>] [--bootstrap]
```

It reads the SQL zip of the WordPress host (the dump at `wp-content/mysql.sql`) and the WXR export,
and writes:

- the corpus as JSONL (`albums`, `articles`, `pages`, `photos`, `taxonomies`, and the `categories`,
  `tags` and `places` slices of the taxonomies) into `<dataDir>/legacy/normalized/`, and
  `<dataDir>/legacy/source-manifest.json` with the size and SHA-256 of each export;
- the reports `wordpress-inventory.md` and `wordpress-quality-report.md` into `<reportsDir>`: the
  counts of each kind, and the missing translations, broken gallery links, broken parents and the
  other gaps of the source.

`dataDir` and `reportsDir` come from the `migration:` section of the site's `site.yaml`, read from its
resolved lock: a site without the section fails, so add `migration:` and run
`astrum-scena config resolve` first. `--root` names the site root, the current directory by default.

The corpus is edited by hand after the first run, so `normalize` refuses to overwrite an existing
corpus; `--bootstrap` re-creates it from the export on purpose. `--reconciliation <dir>` also writes a
catalog, previews and contact sheets for matching the clean masters to the WordPress photos, cut
from the files it finds under `--uploads <dir>`.

Albums are the child pages of the page `portfolio`, articles the child pages of `articles` and the
posts; the text is parsed as qTranslate markup in Russian and English.
