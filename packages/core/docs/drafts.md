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
may have none. The files stay in `pages/[locale]/` on a site without the locale in its
[addresses](customization.md#addresses), where the same page is `/site-gear/`.

## Its pages

A page of a draft imports only [`@picasso-ai/astrum-scena/draft`](reference/exports.md#draft-DraftPage)
and its own `draft.ts`; the site's ESLint preset fails an import of the core's internals there as
anywhere in the site. The demo's draft `site-gear` lists the entries of its collection in the order
its section sets:

```astro
---
// src/drafts/site-gear/pages/[locale]/site-gear/index.astro
import {
	draftConfig,
	draftEntries,
	DraftPage,
	draftPaths,
	draftTranslations,
} from '@picasso-ai/astrum-scena/draft'

import draft from '../../../draft.ts'

export const getStaticPaths = draftPaths

const t = draftTranslations(draft, Astro.props.locale)
const { order } = draftConfig(draft)
const gear = (await draftEntries(draft, 'site-gear')).toSorted((a, b) =>
	order === 'year' ? a.data.year - b.data.year : a.data.name.localeCompare(b.data.name),
)
---

<DraftPage draft={draft} title={t('site-gear.title')} heading={t('site-gear.title')}>
	<ul>
		{
			gear.map(({ data }) => (
				<li>
					{data.name}, {data.year}
				</li>
			))
		}
	</ul>
</DraftPage>
```

- [`DraftPage`](reference/exports.md#draft-DraftPage) renders the page in the site's shell: the
  header and menu, the footer, the `<title>`, the canonical URL and the language alternates, the
  `heading` as the page's one H1 in a text hero, and the page's content in its slot; `description`
  and `width` are optional. It has no banner photo, cards or more documents. The language alternates
  swap the locale prefix of the page's path, so every locale serves the same path below its prefix.
- [`draftPaths`](reference/exports.md#draft-draftPaths) is the `getStaticPaths` of a page under
  `pages/[locale]/<segment>/`: one page per locale of `content.locales`, its locale in
  `Astro.props.locale`. Take it from there, never from `Astro.params`, whose `locale` is undefined on a
  site without the locale in its [addresses](customization.md#addresses). A nested page with parameters
  of its own takes `params.locale` and `props` from `draftPaths()` too and adds only those parameters
  ([example](#nested-pages)).
- [`draftTranslations`](reference/exports.md#draft-draftTranslations) gives the draft's texts in a
  locale: its dictionary, with the keys of its namespace that the site's `src/i18n/<locale>.yaml`
  gives laid over it. A key of the namespace the draft does not declare, and a key no source gives in
  the locale, fail the build.
- [`draftConfig`](reference/exports.md#draft-draftConfig) gives the draft's section `drafts.<id>` as
  the lock holds it, with the defaults of its schema.
- [`draftEntries`](reference/exports.md#draft-draftEntries) gives the entries of one of the draft's
  collections, each with its `id` (the id the collection's loader gives it: its `slug`, the path
  of its file below the collection's directory, or its localized id) and its `data`.

### Nested pages

```astro
---
// src/drafts/site-gear/pages/[locale]/site-gear/[slug].astro
import { draftEntries, draftPaths } from '@picasso-ai/astrum-scena/draft'

import draft from '../../../draft.ts'

export const getStaticPaths = async () => {
	const gear = await draftEntries(draft, 'site-gear')
	return draftPaths().flatMap(({ params, props }) =>
		gear.map(({ id }) => ({ params: { ...params, slug: id }, props })),
	)
}
---
```

Never write the locale into `params` yourself: on a site without the locale in its addresses
`params.locale: 'en'` builds the page under `/en/`, and no check reports it.

### Types and edits

Every type follows from the draft's manifest, which `defineDraft` keeps as written: `t` takes only
the keys of the draft's dictionaries (`t('courses.title')` fails `astro check`), `draftConfig` returns
the output of `config` and an entry's `data` the output of the collection's schema. In the site's
Vite graph `@picasso-ai/astrum-scena` gives `defineDraft` alone, so a page that imports `draft.ts`
never takes the integration into the site's bundle.

An edit of a draft's files outside `pages/` (its `draft.ts` and any module it imports) drops the
entries the content layer keeps for the draft's collections, so the next build parses them with the
new schema rather than reusing the old ones. In `astro dev` an edit of `draft.ts` reloads the draft;
an edit of a module it imports takes effect after a restart of `astro dev`.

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

## When a draft needs more

A draft relies only on the public API. When it needs a name the API does not give, the site requests
an API extension: the core may add only that name, and the draft stays in the site and uses it. When
the feature itself belongs in the core and the maintainer accepts, it becomes a
[module](modules.md), its settings under `modules.<module-id>`, or a part of the core itself, its
settings under a section of the core's own. The release that ships it has an entry in `UPGRADING.md`
that maps the draft's data to the new names: `drafts.<draft-id>` to the new section (a module is
enabled only by its section, so a site that used the draft's defaults writes `modules.<module-id>: {}`),
its content and collections, the keys of its namespace, its route segments and the `menu.items` that
name them, and the links to its old URLs. The site then follows the [upgrade steps](upgrading.md),
which re-pin its CI and rerun `astrum-scena install`, applies the entry and deletes the draft. The
steps are the extension procedure in `CONTRIBUTING.md` at the root of the core's repository.
