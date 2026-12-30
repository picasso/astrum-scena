# AGENTS.md

Operational entry point for AI agents working in this repo — the single instruction file; Claude Code
and Codex both load it.

<!-- bmad:context -->
<!-- Verified 2026-10-26 (story 6.2, part A). Managed by bmad-project-context; edits inside this block are replaced on refresh. -->

## Project

Astrum Scena core: an Astro integration for photography sites, shipped as the npm package
`@picasso-ai/astrum-scena`, with a synthetic demo site and agent tooling.

- `packages/core` — the integration: the engine ships as source in `src/` (Vite compiles it), and only what
  runs outside Vite is built with `tsc` into `dist/`: the graph Node loads with the config (`src/index.ts`, `src/collections.ts`), the CLI the bin runs
  (`src/cli/index.ts`), the contact entry a site's Pages Functions bundle (`src/contact.ts`) and the
  ESLint preset (`src/eslint.ts`); the list is `packages/core/tsconfig.build.json`. `astro` is its
  peer, declared by every site itself. Core files resolve from the package
  (`CORE_ROOT`), site files from `config.root` (`siteRoot`); never from `process.cwd()`.
- `demo/` — the synthetic site, one integration call in `astro.config.mjs`; the core's unit tests run
  against it, and CI builds it from the `pnpm pack` tarball installed outside the workspace.
- `packages/core/skills`, `packages/core/agents` and `packages/core/presets` — the content skills, their
  agents, the configs a site extends and the text of the site's managed `AGENTS.md` block; they ship in
  the package and `astrum-scena install` puts them into a site with the core's version stamp.
- `packages/migrate-wp` (epic 8) — a placeholder.
- `scripts/` — repository gates and their tests.

The first site on the core lives in its own private repo, `$SITE_REPO_ROOT` (gitignored `.env`). Work
in this repo changes only the core and reads that site only for checks against a real config, such as
`astrum-scena live check --root "$SITE_REPO_ROOT"`, and trial builds. `AD-*` are decisions from the architecture
spine and `EH-*` are items from the streamline catalog.

## Planning

- Source of truth for active work: the spec
  [`_bmad-output/specs/spec-core-and-thin-sites/SPEC.md`](_bmad-output/specs/spec-core-and-thin-sites/SPEC.md),
  plus BMAD epics, stories and sprint status.
- This repo planned the core's epics 6–8 only; the site's planning (epics 1–5 and 9, the migration
  history) lives in the site's private repo, and the epic numbering is shared. After epic 8 the core
  takes changes without epics or stories: each is a branch and a pull request released by semver,
  and an open `deferred-work.md` entry no epic takes yet has `target: backlog`.
- `docs/adr/` remains the architectural memory; a change that alters an ADR's ruling updates or
  supersedes that ADR in the same change.
- A change that alters the contract of a closed story updates that story's criterion in
  `_bmad-output/planning-artifacts/epics.md` in the same change; a spec that narrows an epic criterion
  rewrites it there at once.
- Every test suite or check runs in `pnpm check` or CI (a separate job is fine); one that cannot is
  deleted, not kept by hand.
- Everything put off, ideas and debts alike, is an entry of
  `_bmad-output/implementation-artifacts/deferred-work.md`; a finished one moves to
  `deferred-work-history.md` with `closed_by`. There is no second list.
- A release covers as much as it can: its cost is the pull request, CI, the publication and the upgrade
  of each site, not the code. Before planning one, go through every open entry of `deferred-work.md` and
  the core gaps the sites recorded in their own lists, propose all that can be done now and name each one
  left out with the reason. Split the work only when the owner says so or a part is stuck; themes are
  separate commits of one pull request, not releases of their own.

## Interaction rules (non-negotiable)

- **Plan → confirm → implement.** Propose a plan and wait for confirmation before non-trivial changes.
- **Never commit without an explicit request.** Commit-pattern notes in docs are context, not permission.
- **Do not suppress** lint or type errors for convenience — rewrite the code.
- **No AI attribution** (`Co-authored-by`, "Generated with…") in commits unless explicitly requested.
- When something doesn't work, **don't fix silently** — describe the problem, propose 2–3 options with
  trade-offs, and say which you recommend.

## Identity (the repo becomes public)

- Nothing created here — code, config, README, `CHANGELOG.md`, commit messages and PRs — names the
  first site, its repo, its owner, its domains, account or bucket IDs, or local paths (AD-22).
  The owner's name appears only where authorship requires it: the npm scope of the packages and the
  GitHub repository URL; text never names the owner.
- `pnpm check:identity` enforces it. Generic patterns (URL hosts outside `PUBLIC_HOSTS`, 32-digit hex
  IDs) live in `scripts/lib/identity.ts`; the owner's concrete strings never enter the repo — they
  come from the gitignored `.identity-denylist` locally and the `IDENTITY_DENYLIST` secret in CI.
  Without a list the gate and the `commit-msg` hook fail in CI (`CI` set) and, outside it or in a PR
  from a fork, check only the patterns with a warning on stderr; `--require-list` fails without it
  anywhere. A list line `!<context>` allows an entry only inside that context (the npm
  scope, the repository URL). It scans the whole tree, `docs/` and `_bmad-output/` included, and file
  names as well as contents; binary files by their text runs and PNG text chunks, inflated. The text
  of `docs/publication.md`, the owner's runbook that names the account to enter, is exempt from the
  list but not from the patterns (`LIST_EXEMPT_FILES`). The list's sha256 is committed in `scripts/identity-denylist.sha256`; a list that differs fails, and
  `pnpm identity:fingerprint` rewrites the file when the owner changes the list. The CI job `pr-text`
  runs the PR's title, body and branch through the same rules (`docs/publication.md`, section 13).
- `pnpm check:local-paths` scans the whole repo, `docs/` included.
- `pnpm check:doc-links` (part of `pnpm check`) fails on a relative Markdown link that reaches no file of
  the repo, naming the file and the line. It reads every `.md` and `.mdx` but `_bmad*`, the agent
  directories and the skills, whose links are paths of the site they are installed into; code blocks and
  code spans are skipped. When the target is gone, name it in the text without a link.
- `pnpm check:addresses` (part of `pnpm check`) fails on an address of a site built outside `siteRoutes`
  (`packages/core/src/lib/content/routes.ts`) in the core's sources and in `e2e/`: a locale put into a path,
  a section written into one, the literal `portfolio`. Pages take addresses from `i18n/site-routes.ts`,
  `lib/` and the CLI as an argument, specs from `e2e/helpers.ts`.
- `pnpm check:publication-tree` checks the tree the public repo is created from: HEAD as the one
  orphan commit of a throwaway clone, scanned by the identity gate with the owner's list (required)
  and by gitleaks in its pinned Docker image. It is local only; the owner's steps are in
  `docs/publication.md`.

## Running and verifying

- `pnpm check` runs typecheck, unit tests, lint, format, markdown lint and the repository gates
  (the groups in `scripts/check.ts`). Typecheck builds the core's `dist/` (the demo's `astro check`
  loads the integration), then runs `astro check` on the demo and on the core, whose collection
  types come from the demo's generated `.astro/`. Also run `pnpm build` (core, then the demo
  against the workspace core) before calling a change done.
- `pnpm check` also runs the planning gates: `check:sprint-status` (each `spec-<key>.md` status
  matches its key in `sprint-status.yaml`, a parent story is `done` exactly when all its children
  are, an epic is not `done` while a story of it is open) and `check:deferred-work` (each open entry
  has one `target:`, a story target is open and links the entry's spec in `epics.md` as
  `(deferred-work: <spec>)`, each history entry has `closed_by` or `wontfix`).
- `pnpm release:check` repeats locally, before the release PR, what CI shows only after a push:
  `check:api-breaking` and the commit messages against `origin/main`, the versions of the core and
  migrate-wp equal to the repository version, `check:upgrading` and `check:identity
--require-list` (fails without the owner's list); it stops at the first failure. Build's release
  chain runs it before `pr`.
- `pnpm demo:packed` builds the demo as CI does: from the `pnpm pack` tarball of the core, installed
  in a temp directory outside the workspace, `astro build` with cwd at the site root. The addresses of its
  pages are compared with `scripts/__fixtures__/demo-routes.txt`; a page added to or removed from the demo
  changes that file by hand.
- `pnpm test:e2e` builds the packed demo into `.cache/demo-packed/` and runs the Playwright specs of
  `e2e/` against its `astro preview`; the `pages` project (contact form, security headers) runs on
  `wrangler pages dev` of the same build, which runs `functions/` and applies `_headers`, with the
  form's Turnstile and Telegram upstreams on a local mock (`e2e/contact-upstream.ts`) and the widget
  script stubbed in the browser. `--no-build` reuses that build, `--no-demo-checks` builds it without
  the packed demo's checks (CI's e2e shards; its `demo-site` job runs them), `--root-addresses` builds
  the demo as a site of one locale with `addresses: { localePrefix: false, albumsSegment: albums }` into
  `.cache/demo-packed-root/` and runs the functional specs on it (CI's `e2e-root` job), other arguments go
  to Playwright. Expected values come from the demo's config, content and the core dictionaries, never
  literals. `pnpm test:e2e:docker` runs the same in the pinned Playwright image that CI's `e2e` job
  uses. E2e is not part of `pnpm check`.
- Visual baselines (`e2e/visual.spec.ts`, PNGs in `e2e/__screenshots__/`) are rendered only in that
  image: `pnpm test:e2e:docker:update` rewrites them — review the PNG diff before committing. Outside
  the image (macOS or a native Linux host) the visual spec is skipped; CI runs in the image, only
  compares and fails on a missing baseline. A change to what pages draw (layout, image sizes, fonts)
  runs `pnpm test:e2e:docker` before the PR, since the visual spec is skipped outside the image.
- A red check is a defect, locally or in CI: never rerun it until it passes without naming the cause.
  A flake that recurs is fixed in the current story or goes to `deferred-work.md` with a `target:`.
- Keep `typescript` on `^6` until `@astrojs/check` accepts TS 7 (its peer range) — TS 7 has no
  compiler API yet, so `astro check` and typescript-eslint fail on it (ADR-0005).
- pnpm 11 and 12 read `allowBuilds` from `pnpm-workspace.yaml`; add packages with build scripts there (the
  packed demo build copies that section into its site).

## Local paths

- Paths outside the repo are named `*_ROOT` variables resolved from the gitignored `.env` (names in
  `.env.example`); if one is unset, ask.

## Language

- **Russian** — documentation in `docs/`. **English** — code, comments, test names, CLI messages, git
  messages, `CHANGELOG.md`, PRs and `AGENTS.md`.

## Commits

- Commit messages follow the global `cm` skill; this repo defines the types:
  `feat` · `fix` · `docs` · `style` · `refactor` · `test` · `chore` · `perf` · `build` · `ci` ·
  `revert` — the Conventional Commits set; and the scopes:
  `ui` · `home` · `portfolio` · `albums` · `articles` · `viewer` · `i18n` · `content` · `images` ·
  `form` · `config` · `core` · `demo` · `docs` · `scripts` · `deps` · `ci` · `e2e` · `skills` ·
  `blocks` — domain scopes only, no component scopes. The `commit-msg` hook (and CI, on every PR
  commit) parses both lists from here (keep their backtick-and-dash format) and rejects other types
  and scopes, a malformed header and AI attribution.
- `/ver`: the repo version (root `package.json`) is the npm version of `@picasso-ai/astrum-scena`
  and `@picasso-ai/astrum-scena-migrate-wp`, released together; `check:upgrading` fails when the
  three differ. The next version comes from the class of the change, not from a story: under `1.0.0`
  a breaking change raises the minor (`0.8.6` → `0.9.0`) and any other the patch (`0.8.6` →
  `0.8.7`); from `1.0.0`, semver — a fix the patch, a compatible feature the minor, a breaking change
  the major. The first site adopted the core on `0.10.x`, and `1.0.0` is a separate decision of the
  owner with no date: no change moves the core to it by itself. Up to `0.8.5` the version was
  the `0.<epic>.<story>` of the releasing story (the repository's own `1.<epic>.<story>` before its
  `CHANGELOG.md` entries were renamed; the git tags `v1.*` keep those names). Work that touches no
  shipped file is not bumped and goes under `[Unreleased]`. The policy is in
  `packages/core/docs/versions.md`; every breaking release gets a section in `UPGRADING.md`, which
  `pnpm check:upgrading` validates. Any change to a file the core or migrate-wp ships (its `files`,
  plus `package.json`, `README.md`, `LICENSE`) is released in its own pull request, never in a
  separate one: next to the `/ver` commit, a `build(core)` commit sets `packages/core/package.json`
  and `packages/migrate-wp/package.json` to that version, opens the `UPGRADING.md` section of a
  breaking release above the `[Unreleased]` transitions and carries the README badges `pnpm badges`
  regenerates from that manifest (`check:badges` fails on stale ones); merging to `main` publishes
  it once CI on `main` passes. `check:api-breaking` fails a shipped change without a new core version
  (core tests and fixtures are not shipped).
- A change whose subject is the demo, docs or tooling commits its changes to `packages/core` apart, as
  `feat(core)` or `fix(core)`, never mixed into one commit with the rest; such a change also releases
  the core.

## Code style

- Comment only what the code cannot say (why, not what); never comment line by line — simplify the
  code instead.
- Style rules, and which of them the gates enforce: [`.cursor/rules/code-style.mdc`](.cursor/rules/code-style.mdc).

<!-- /bmad:context -->
