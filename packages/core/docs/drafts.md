# Drafts

A draft is a feature of the site's own: a module that lives in the site instead of the core. It is
the last step of [customization](customization.md#5-the-sites-own-pages-and-features), for what
config, theme, content, dictionaries and replacement points cannot say. The core finds a draft by
itself and wires it like a [module](modules.md): its collections, routes, menu segments, dictionaries
and the section `drafts.<id>` of `site.yaml`. Every name a draft takes starts with `site-`, which no
name of the core or of its modules does, so a later core never takes a draft's name.

## Where it lives

A draft is a directory `src/drafts/<id>/` whose `draft.ts` declares it, its `id` the name of the
directory; it is enabled while the directory is there. Neither `astro.config.mjs` nor
`src/content.config.ts` changes:

```ts
// src/drafts/site-gear/draft.ts
import { defineDraft } from '@picasso-ai/astrum-scena'
import { z } from 'astro/zod'

export default defineDraft({
	id: 'site-gear',
	collections: {
		'site-gear': {
			source: { base: 'src/content/site-gear', pattern: '*.yaml' },
			schema: z.object({ name: z.string(), year: z.number().int() }),
		},
	},
	segments: ['site-gear'],
	menu: ['site-gear'],
	config: z.object({ order: z.enum(['name', 'year']).default('name') }).strict(),
	i18n: {
		namespace: 'site-gear',
		dictionaries: {
			en: { 'site-gear.title': 'Gear' },
			ru: { 'site-gear.title': 'Снаряжение' },
		},
	},
})
```

`draft.ts` imports only from `@picasso-ai/astrum-scena` and `astro/zod`: the integration reads it
when Astro loads the config, and `astrum-scena config resolve` reads it in plain Node, whose type
stripping runs it without a build step. Its pages are `src/drafts/<id>/pages/`, routed like the
core's `src/pages/` (`pages/[locale]/site-gear/index.astro` serves `/{locale}/site-gear/`); a draft
may have none.

## What it declares

[`defineDraft`](reference/exports.md#defineDraft) takes a
[`DraftManifest`](reference/exports.md#DraftManifest):

- `id`: the name of its directory, `site-*`;
- `collections`: each collection by its `site-*` name, with the directory and pattern its loader
  reads, relative to the site root, and the schema of an entry;
- `segments`: the first path segments under `/{locale}/` its pages serve, each `site-*`; they are
  published routes, in the sitemap;
- `menu`: the segments a site may put in [`menu.items`](reference/site-yaml.md#menu-items), each
  `site-*`;
- `config`: the schema of its section `drafts.<id>` of `site.yaml`, with its defaults;
- `i18n`: its namespace, `site-*`, and a dictionary per locale; every key is in the namespace, and a
  locale of `content.locales` without a dictionary of the draft needs the keys in the site's own
  `src/i18n/<locale>.yaml`, as for a module.

A draft declares no MDX components, directives or tokens, depends on no module and takes no part in
`content factcheck`, the translation markers or `moreDocs`; a field of a module it may not declare
fails as an unrecognized key.

## Its settings

```yaml
# site.yaml (excerpt)
drafts:
    site-gear:
        order: year
```

The section is optional: `astrum-scena config resolve` writes every draft's section into the lock
with the draft's defaults, checked by its schema (`site.yaml: drafts.site-gear.order: …`). A section
without a draft fails with the known ones
(`site.yaml: drafts.site-kit: unknown draft; known: site-gear`). The lock records no versions of a
draft's collections; a site without drafts has no `drafts` key in its lock. A draft added or removed
since the lock was resolved, or a locked section its schema no longer resolves to the same value,
fails the build until resolve runs again
(`site.lock.yaml: drafts.site-gear: missing; run astrum-scena config resolve`), and
`astrum-scena check config-lock` reports any lock that resolve would now write differently as stale.

## What is checked

`astrum-scena config resolve` and the build fail, naming the draft's file
(`src/drafts/site-gear/draft.ts: segment "gear" does not start with "site-"`), on:

- a directory of `src/drafts/` without `draft.ts`, a file there that is not a directory, and a
  `draft.ts` without a default export;
- an `id` other than the directory's name, and an `id`, collection, segment, menu segment or
  namespace outside `site-*`;
- a dictionary key outside the draft's namespace;
- a page of the draft outside `pages/[locale]/<segment>/` of one of its `segments`
  (`src/drafts/site-gear/pages/[locale]/privacy.astro: route "/[locale]/privacy" is not under …`).

The build also fails, in one error that lists every collision, on a name the core, an enabled module
or another draft owns: a collection, a segment or a namespace, a collection source equal to, inside or
around another's, and a published page whose slug is a draft's segment
(`page "kit": slug "site-gear" is the route segment of draft "site-gear"`). A key of the draft's
namespace in the site's dictionary is accepted when the draft declares it and fails otherwise, as for
a module.

In `astro dev` a draft or a content file of its collections added or removed, and an edit of its
`draft.ts`, restart the setup. `astrum-scena check pages` fails on a test file under a draft's
`pages/`.
