# Troubleshooting

The traps a site meets only when something fails, with the way out of each.

## `pnpm add` stops with `ERR_PNPM_IGNORED_BUILDS`

pnpm runs the build script of a dependency only when the site allows it in the `allowBuilds` of its
`pnpm-workspace.yaml`. On a new site `pnpm add` of the core installs every package, then exits with
`ERR_PNPM_IGNORED_BUILDS` (pnpm 12 prints it as `Error: ERR_PNPM_IGNORED_BUILDS`) for esbuild; the
packages are installed and `pnpm exec` works. `pnpm approve-builds esbuild` sets esbuild to `true` in
that file and runs its script; `init` then adds the other packages the skeleton allows (`sharp`,
`workerd`), and the `pnpm install` after it runs theirs
([getting started](getting-started.md#a-new-site-with-astrum-scena-init)). pnpm before 11.28, which
the core does not support, also fails every `pnpm exec` until the approval.

## pnpm 12 may list the core under `Packages awaiting approval`

pnpm 12 can end `pnpm add`, `pnpm install` and `pnpm exec` with `Packages awaiting approval:` naming the
core with `skills`, and `Run "pnpm approve" to review the packages awaiting approval.` The core ships
agent skills, which pnpm reports; the message is harmless, nothing fails, and the site needs no
`pnpm approve`: `astrum-scena install` copies the skills into the site.

## The build warns that a collection does not exist or is empty

A site without content, such as the skeleton of `astrum-scena init`, builds with a warning from
Astro for each of its content collections (`The collection "albums" does not exist or is empty`).
They are expected and go away as each collection gets its first entry; the build passes either way.

## The Prettier preset does not apply

The preset applies only through `prettier.config.mjs`, which default-exports it
([Prettier](tooling.md#prettier)). Named by a string, in `.prettierrc.json` or the `prettier` key of
`package.json` (`"@picasso-ai/astrum-scena/prettier"`), it does not apply at all: the entry point
has no default export, so Prettier warns `Ignored unknown option { astrumScenaPrettier: … }` and
formats with its own defaults. `astrum-scena install` accepts such a config as extending the preset
and does not replace it, so the site replaces it with the `prettier.config.mjs` that install writes.

## `prettier --write .` breaks `images-policy` and `layout-tokens`

The release descriptor `src/generated/images-release.json` and the layout tokens
`src/generated/layout-tokens.css` are written by the core in the preset's form (tabs, `\n` line
ends), and the gates [`check images-policy`](reference/cli.md#check-images-policy) and
[`check layout-tokens`](reference/cli.md#check-layout-tokens) compare them byte for byte. A site
whose `prettier.config.mjs` sets `useTabs: false` or `endOfLine: 'crlf'` over the preset gets both
files rewritten by `prettier --write .`, and both gates fail.

Keep the preset's `useTabs` and `endOfLine`, or list the two files in the site's `.prettierignore`.
To repair the files, restore the descriptor from Git and rerun `astrum-scena layout-tokens`.

## The site's zod schemas run without JIT

The core calls `z.config({ jitless: true })` before it builds a schema: a zod object schema otherwise
probes `Function` to pick a compiled parser, and the CSP of a site's pages has no `'unsafe-eval'`.
The setting is global to the zod instance, and a site that imports `z` from `astro/zod` shares it,
so the site's own schemas parse without JIT too: they behave the same and may be slower on large
inputs. A site must not set `jitless: false`, which would make the core's schemas probe `Function`
on its pages again.

## A dictionary edit leaves old `:::note` and `:::links` headings in `.md`

The default heading of [`:::note`](reference/directives.md#note) and
[`:::links`](reference/directives.md#links) is the `note.title` and `links.title` text of the site's
dictionary. After an edit of `src/i18n/<locale>.yaml`, `astro dev` restarts its setup and a `.mdx`
document shows the new heading at once, but a `.md` document keeps the old one, even across a stop
and start of `astro dev`: Astro caches the rendered HTML of a `.md` entry until the entry itself
changes. Either edit the document, or stop `astro dev`, delete the content cache
`.astro/data-store.json` and start it again. A build in a fresh checkout, as in CI, has no cache.

## An invalid lock in `astro dev`

When `site.lock.yaml` changes, `astro dev` restarts its setup, which reads the lock again. A lock
the schema rejects fails that setup: the log shows its error and `Continuing with previous valid
configuration`, and the pages keep the config of the last setup that succeeded; they never read the
lock themselves. This holds for a lock saved while `astro dev` is already restarting, say after an
edit of a draft's `draft.ts`, which Astro itself would ignore: the integration repeats the change
until a setup reads it, logging `the lock changed while astro dev restarted; restarting again`. Fix the lock, usually with
[`astrum-scena config resolve`](reference/cli.md#config-resolve), and the next setup applies it
without a restart by hand. `astro build`, and `astro dev` at its start, fail on an invalid lock.

When that restart had already read the previous lock and succeeded, the content layer it restarts
reads the new lock itself and logs the same error once more, as `Error loading content config.
Skipping sync.` followed by the lock's error. It is not a separate problem with the content: the
pages and the content stay as the last valid setup left them, and the next setup after the lock is
fixed syncs the content again.

## A change `astro dev` does not pick up

The integration reads some files only when the dev server starts, so after these changes restart
`astro dev`:

- a [replacement](customization.md#4-replacement-points) added to or removed from `src/overrides/`
  (an edit of an existing one reloads as usual);
- a change of the enabled [modules](modules.md), whose routes are added at start;
- an edit of `site.yaml`, which the dev server only reports: run
  [`astrum-scena config resolve`](reference/cli.md#config-resolve), and the edited lock restarts it.

## Page views go to `*.pages.dev` and the domain shows none

Web Analytics is enabled in the Pages project, not for the domain: Cloudflare then writes the project's
script into the pages at a deploy, and every visit of the domain is counted in the entry of
`*.pages.dev`. `astrum-scena live check --analytics` warns about it. To move a running site to the
entry of its domain ([how the two differ](infrastructure.md#web-analytics)):

1. in the Cloudflare dashboard open **Workers & Pages**, the project, **Metrics**, and disable Web
   Analytics there;
2. deploy the site again: the script is a part of the deployed pages and stays in them until the next
   deploy;
3. open **Web Analytics**, choose the domain, then **Manage site**, and select **Enable**;
4. open a page of the domain in a browser: its HTML has one `beacon.min.js`, and the request to
   `/cdn-cgi/rum` on the domain answers 2xx. `pnpm exec astrum-scena live check --analytics` then ends
   without the warning.

`analytics.cloudflare: true` in `site.yaml` stays as it is. The page views counted so far stay in the
entry of `*.pages.dev`: Cloudflare does not move them between entries.

## The build says `/` is a page of the site

`_redirects has a rule for "/", which is a page of the site: its home page` means that `site.yaml` has
[`addresses.localePrefix: false`](customization.md#addresses) and `public/_redirects` still sends `/`
somewhere, usually to the locale root of an earlier setup. The home page is at `/` now: remove the rule.

## `dist check` warns about a rule of `public/_redirects`

The core holds the site's own redirects to a contract stricter than what Cloudflare Pages accepts: one
exact path to another, both with a trailing slash, status 301, each source once, no chain, no splat or
placeholder, a published page as the target, and a source that is neither an existing page nor a
protected path (`/rights/`, `/status/`, `/api/contact`, `/_astro/`, `/fonts/`, `/sitemap…` and
everything under a locale of the site, such as `/en/…`, when the addresses have it). A rule outside it may still work on Cloudflare, so
[`astrum-scena dist check`](reference/cli.md#dist-check) prints a line per violation, such as
`warn  redirects: public/_redirects line 3: only status 301 is allowed`, and does not fail on it. Correct
the rule, or keep it knowingly: the warning then stays. A redirect to an unlisted page is accepted with
the comment `# owner-approved-unlisted` on the line before the rule.

A target the build has no page for, and a source the sitemap lists, are errors of `dist check` as well,
and those fail it.
