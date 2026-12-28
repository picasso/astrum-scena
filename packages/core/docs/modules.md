# Modules

An optional feature of the core is a module: courses are the first, the reference one. A site enables
a module with its section `modules.<id>` of `site.yaml`; a module left out builds nothing at all, no
route, collection, menu segment, sitemap entry or text. Each module, its settings and what it owns
are in the [module reference](reference/modules.md).

```yaml
# site.yaml (excerpt)
modules:
    courses: {}
```

`{}` enables the module with its defaults; the section takes the module's settings, checked by the
module's own schema like any other section (`site.yaml: modules.courses.order: …`), and an unknown
module fails with the known ones (`site.yaml: modules.tours: unknown module; known: courses`).
`astrum-scena config resolve` writes the section and the versions of the module's collections into
the lock, and the build reads the enabled modules from there, so enabling a module needs no edit of
`src/content.config.ts`. The routes of the modules are added when the dev server starts, so after a
change of the enabled modules restart `astro dev`. To disable a module, remove its `modules.<id>`
section, its content directory (`src/content/courses/`), its menu item, its `moreDocs` targets and its
keys in the site's dictionaries, then run `astrum-scena config resolve`.

Each module declares a manifest in the core: its collections (name, source directory, schema and
versions), the route segments its pages own and the directory of those pages, the schema of its
section, its i18n namespace with a dictionary per locale, its MDX component and directive names, the
tokens its styles read, the segments a site may put in the menu and the modules it depends on. The
build fails, naming the key or the file, on:

- a dependency on a module that is not enabled;
- a `menu.items` segment of a disabled module, or one that neither a section of the core, an enabled
  module nor a published page serves
  (`site.yaml: menu.items.2.segment: "tours" is not a known segment; known: …`); the site still
  writes the menu item itself;
- content of a disabled module
  (`src/content/courses: content of module "courses", which is not enabled in site.yaml (modules.courses)`)
  and a `moreDocs` target of one;
- a key of a disabled module in the site's dictionary.

The build also fails, in one error that lists every collision, when a name of an enabled module is
taken: by the core or by another module (its id, a collection name or a source directory equal to,
inside or around another collection's, a route or menu segment, an MDX component, a directive, a
token of the theme contract, its i18n namespace), or by a dictionary key of the module outside its
namespace (`module "tours": segment "articles" is the core's`). A generic page that the
`/{locale}/<slug>/` route builds, published or unlisted, may not take the segment of the core or of
an enabled module, whose route would hide it
(`page "workshops": slug "courses" is the route segment of module "courses"`); the segment of a
disabled module is free. A site without the locale in its [addresses](customization.md#addresses)
serves the page at `/<slug>/`, where the names at the root are taken too. A test in the core's `pnpm check` runs the same check over every module of
the registry, so the core never ships a collision between its modules.

## Courses

[`modules.courses`](reference/modules.md#courses) takes `order` (`title` or `newest`) and
`currentFirst` of the index, the index `surface` (`width`, `kind`, `ratio`, as
`surfaces.articlesIndex`), its `banner` photo or `off`, and the `moreDocs` block of a course, written
whole like a `moreDocs.<kind>` block. The courses are the collection
`src/content/courses/<translation-key>.<locale>.md`
([fields](reference/site-files.md#srccontentcoursesmdmdx-frontmatter)), with the fields of a page
plus `courseStatus` (`archive` or `current`) on the reference locale, which every course needs; they
are served at `/{locale}/courses/` and `/{locale}/courses/<slug>/` (`/courses/` and
`/courses/<slug>/` without the locale in the [addresses](customization.md#addresses)), and a `moreDocs.docs` target
names one with `kind: course`. The module's texts are the [`courses.*` keys](reference/i18n.md#courses).
