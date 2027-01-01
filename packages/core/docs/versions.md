# Versions and the public API

## Versions

The core, the migration package and the repository share one version: the entries of `CHANGELOG.md`
are keyed by it. A change is **breaking** when a site has to edit its config, content or code, or
re-encode its image derivatives, to take it: at least every change the API snapshot gate classifies
as breaking, a changed default that breaks a site or re-encodes its derivatives, and a change of a
byte-stable value below. A different formatting of a YAML file or a report the core writes is not
breaking by itself.

Any change to what the package ships (the `files` of its `package.json`, plus the `package.json`,
`README.md` and `LICENSE` npm always packs) is released: its pull request bumps the version, and the
merge to `main` publishes it once CI on `main` has passed. Tests and fixtures of the core are not
shipped and need no release. `check:api-breaking` fails a pull request that changes a shipped file
without a new core version.

- **Until the owner releases `1.0.0`**, a separate decision with no date, the version is `0.y.z`: a
  breaking release raises `y` (`0.8.6` → `0.9.0`), any other release raises `z` (`0.8.6` → `0.8.7`).
  Up to `0.8.5` the version was the `0.<epic>.<story>` of the story that released it (the first
  release is `0.6.9`), where any higher version could be breaking. A site pins the exact version and
  reads `UPGRADING.md` before it moves: a release with a section there is breaking, one without needs
  no action.
- **From `1.0.0`** the version follows semver: a fix bumps the patch, a compatible feature the minor
  and a breaking change the major; a site pins `^x.y.z`. `0.y.z` → `1.0.0` declares the core stable
  and needs a section only when it carries transitions.

Every breaking release has a section in `UPGRADING.md`, at the root of the core's repository, keyed
by its npm version, with one entry per breaking change: the form before and after, with examples, the
order of the steps, the versions of the commands that rewrite derived files, and how to verify the
result. A site that skipped releases applies the sections in order, oldest first. `pnpm check:upgrading` checks the file's
structure; on a pull request, CI requires an entry for each breaking change of the snapshot and
checks a bump of `version` against the file: a release with transitions must be a breaking one (the
next `0.y.0` or `1.0.0` under `1.0.0`, from it on the next major), and a breaking release needs its
section.

The migration package `@picasso-ai/astrum-scena-migrate-wp` ([migrating](migration.md)) is
released together with the core under the same version: the two versions are always equal, and a
site installs the migration package at the exact version of its core. The same rules hold for it: a
change to a file it ships needs a new version of both, and a breaking change of its bin has its
entry in the same `UPGRADING.md`. `check:api-breaking` fails a pull request whose published packages
differ in version, and `pnpm check:upgrading` and `pnpm release:check` fail when either differs from
the version of the repository.

How a site moves between releases is in [upgrading](upgrading.md).

## Byte-stable values

These values keep every byte for the same input, because a site's derivatives and translations are
reused only while they do; `src/lib/images/byte-contract.test.ts` pins them:

- `configDigest` of the image manifest: the sha256 of the canonical serialization of a projection
  of the parsed `images` section of `site.yaml` that the core defines, versioned by
  `IMAGE_DIGEST_VERSION`. The projection takes values, not the file's shape: key order, a default
  written or omitted and a field the schema gains later outside the projection leave the digest
  unchanged, and changing the projection means a new digest version and a breaking release. Version
  2 holds only the fields encoding reads (`formats`, `ladder`, `rights`, `privacy`, `watermark`), so
  `publicOrigin` and `publicPath` never make a release stale; version 1, which
  also held them, the key `archive.ignoreDirs` removed in 0.15.0 (always as its empty default) and the
  constant `version: 2` of the former `config/images.yaml`, is read only by
  `images activate --redigest`;
- the object key of a derivative, `<photoId>/<width>w-<sha256 of its bytes>.<format>`, which is its
  URL path under the site's media origin and which the manifest validates;
- `translatedFromDigest`: the sha256 of the reference body, normalized and without its errata note.

## The public API

What a site may rely on is listed in `api-snapshot/` of the core's repository, one JSON file per
surface, each derived from the source the core itself reads:

- `exports.json` — the entry points of `exports` and the declaration of each of their exports; the
  package root exports the integration (`default`) and the props types of the replacement points,
  and `./contact` the contact handler, the host guard and `ContactEnv`;
- `cli.json` — the commands of the `astrum-scena` bin, each alone and with each of its options
  (`astrum-scena check pages --root <dir>`): a removed line is breaking, an added one compatible;
- `site-files.json` — the JSON Schema (input side) of every site file the core validates, keyed by
  its path: `site.yaml` (its `seo` and `images` sections included), `site.lock.yaml` (the same tree
  under `site`, with the collection versions), the content collections (by their loaders' base and
  pattern), the taxonomy and image-set files, `src/content/featured/home.yaml`, the site's
  dictionaries `src/i18n/<locale>.yaml` (one schema for every locale), the place zones
  `src/content/config/place-gps-bounds.yaml` and the image data files `data/images/*.jsonl` (the
  version of the first line, and the lines after it as `rows`). Every one of them but the content
  collections starts
  with a required `schemaVersion` (`4` in `site.yaml`, `2` in the taxonomy files
  `src/content/config/{categories,places,tags}.yaml` and in `src/content/featured/home.yaml`, `1`
  elsewhere, the lock included; the first
  line of a `.jsonl` file holds only it), as do the generated `src/generated/images-public.json` and
  `images-release.json`; the core checks it before the schema and rejects a missing or unsupported
  version with the file and the versions it reads. The schemas built from the site's lists (an
  album's `category` and the ids and kinds of the taxonomy files) show the core's default
  `content.taxonomy`, whose lists a site may replace;
- `mdx-components.json` — the global MDX components and the schema of their props;
- `directives.json` — the Markdown container directives (`:::name`) with their attributes: whether
  each is required and, for an enumerated one, its values;
- `tokens.json` — the CSS custom properties the core reads but does not define, the only names the
  site's `src/theme/theme.css` may declare: it defines every `required` and `theme` one, and may
  override an `optional` one, which the core reads with a fallback or Tailwind defines
  (`--font-sans`, `--font-weight-*`, `--ease-out`, `--text-base`…). The layout tokens (`--container-prose` and the
  other widths) come from the generated `src/generated/layout-tokens.css`, never from the theme, and
  the core's own primitives (`--container-max`) are not listed. The package ships this file, and the
  integration checks the theme against it whenever the site builds or runs `astro dev`: an unknown
  token, a layout token and a missing required one each fail with the file and the names
  (`src/theme/theme.css: unknown tokens: --color-acent`); only names are checked, never values. A
  `theme` token is required and is one a utility class of the core is built on (`text-menulink`
  reads `--color-menulink`); Tailwind generates such a utility only from a token declared in
  `@theme`, so the theme declares it at least once inside `@theme { … }` (an override in
  `[data-theme='light']` or `:root` may follow, beside a plain `@theme`, not `@theme inline`), and
  a theme that declares it only elsewhere fails with
  `src/theme/theme.css: tokens a core utility is built on must be declared inside @theme { … }, not only in :root or another rule: --color-menulink`.
  Beside the list, each dimension of `content.taxonomy.dimensions` requires the token
  `--color-dimension-<id>`, the color of its chips, with no fallback to the tags' color; a
  `--color-dimension-*` token of a dimension the site does not declare is unknown. The plain tags
  take the optional `--color-tag`, else the faded link color;
- `i18n.json` — the keys of the core dictionaries, the ones a site dictionary may override; an added
  key is breaking as well as a removed one, since a site locale without a core dictionary must define
  every key in its own;
- `replacement-points.json` — the names of the replacement points a site may fill in
  `src/overrides/`; removing or renaming one is breaking, and their props are types in `exports.json`;
- `modules.json` — each module of the registry as a site relies on it: its collections (source and
  versions), the schema of its `modules.<id>` section with every defaulted setting required as in
  the lock, its route and menu segments, i18n namespace, MDX components, directives, tokens,
  dependencies and `moreDocs` kinds. An added or removed module (a new one takes its menu segments
  and content directory at once), an added collection (the lock of a site that enables the module
  lacks its version), a removed collection version, an added route segment (it may hide a page of
  the site), an added dependency and a changed namespace are breaking, as is any other removal; the
  settings are compared as a schema, and any other addition is compatible;
- `env.json` — the environment variables a site sets. Every name the core reads is declared public or
  internal in `src/consumer-env.ts`; internal ones are not part of the API.

The migration package keeps its own snapshot in `packages/migrate-wp/api-snapshot/` of the
repository, which it does not ship: `cli.json`, the subcommands of the `astrum-scena-migrate-wp` bin,
each alone and with each of its options (`astrum-scena-migrate-wp import --check`), compared like the
core's `cli.json`. Its `migration:` section is a part of `site.yaml` and so of the core's
`site-files.json`; the formats of the migration data files are not part of the API.

The [reference](README.md#reference) documents every name of these surfaces, generated from the same
sources.

What JSON Schema cannot express is recorded on its field as a short digest of each function's
source. A check (a zod `refine`, `superRefine` or `z.custom`) goes into `x-refinements`: one that
appears or changes is breaking, one that disappears is compatible, since it only ever rejected. A
transform (`transform`, `preprocess`, `overwrite` and the built-in `.trim()`, `.toLowerCase()`,
`.toUpperCase()`, `.normalize()`) goes into `x-transforms`: any change is breaking, its removal too,
since a transform widens what a site may write (the Gallery shorthand `images: ['id']`).

A digest covers the text of the callback and the primitive values (a boolean, number, string or
`null`) its closure captured under a name the text uses, so `localizedText(locales, { required: true })`
and `localizedText(locales)` differ by their captured `required`; a callback that captures none is
digested by its text alone.

The gate sees no more than that. A digest covers neither the helpers, constants or modules the
callback calls nor an object or a list it captured, so tightening `isValidIsoDate` or a list a
callback reads changes no digest. Of a directive, the gate sees the declared attributes (their names, whether each is required
and the enumerated values), not the rest of its parser's logic, such as the syntax of `claim` or a
non-empty `title`. A change that narrows what a site may write through such code is the author's to
mark: name it in a `**Breaking:**` entry of `CHANGELOG.md` and in `UPGRADING.md` by hand.

`pnpm check:api-snapshot` fails when the snapshot differs from the source and lists each change as
compatible (an addition, a widening) or breaking (a removal, a narrowing, anything it does not
recognise). After an intended change, regenerate the snapshot with `pnpm api:snapshot` and commit it
with the change. On a pull request, CI compares the snapshot with the one at the merge base with
`main`. Any change, compatible or breaking, needs an entry under `## [Unreleased]` in `CHANGELOG.md`
(or under the section of the version the branch bumps to, where a release moves it) that the merge base does not have; one entry covers every change of the branch, and the names in
it are not checked. Every breaking change must also be named in a `**Breaking:**` entry there and in
an entry of `UPGRADING.md` ([versions](#versions)).
