# Epic 7 Context: Core you can evolve (Ядро, которое можно развивать)

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Give the published core package (`@picasso-ai/astrum-scena`) minimal English documentation and one described procedure for extending it, so a new site can be set up without reading core sources and every addition to the core (from a site draft to a module) passes the same mandatory checks. It also closes the epic 6 leftovers so none stays without a story. Planning docs available: epics file, spec and architecture spine; no PRD, UX or brief exist (redesign is out of scope).

## Stories

- Story 7.1: Core documentation
- Story 7.2: Core extension procedure
- Story 7.3: Skills operations guide
- Story 7.4: Core debt after epic 6

## Requirements & Constraints

- Documentation is English markdown in the core repo, versioned with the core and published with the release tag; the package README stays a short showcase and reference sections move into the docs.
- Every public API item from the snapshots must be documented; a gate fails on an undocumented name. Likewise a gate fails on a shipped skill missing from the skills guide.
- Docs must tell what a site otherwise learns only from a failure: the Prettier preset is wired only via `prettier.config.mjs` and a site's `useTabs`/`endOfLine` rewrite core-written files; `z.config({ jitless: true })` is global for the site's zod; after a dictionary edit, `:::note`/`:::links` headings in dev refresh only after a content cache reset.
- 7.1 also carries small core fixes: `sizes` without hard 680 px for `moreDocumentsSizes` and aware of grid gap, `mobileFirstOnly`, Wrap Around minimum, mosaic header width; dev restart on changes to `src/overrides/`, module content and the favicon file; optional YAML reading via `readYaml` and one schema error format.
- Verification "from scratch": an agent with only the docs and installed package runs `core init`, edits config, theme and one allowed visual part, and builds; the log is kept. `core init` scaffolds `site.yaml`, lock, one-line `astro.config` and `content.config.ts`, the workflow call and `.env.example`.
- Extension procedure: idea or site draft -> API extension request -> module or core change -> release with the draft's data transition in `UPGRADING.md`. Drafts live in the `site-*` namespace (collections, segments, i18n keys, `site:` section), declared by manifest; the collision gate from 6.6 covers drafts; the demo holds a draft using only public API. Core CI rejects a public API change lacking an updated snapshot, version, CHANGELOG entry and docs; the core PR template lists the steps.
- Skills guide (from the source site's RUNBOOK): per content-ops skill purpose, when to run, where it stops for the owner, CLI commands called; no site mentioned, examples from the demo. Site-specific notes stay in the site repo (Russian) and link to the guide version; the reference repo is not modified.
- 7.4 debt: unknown path returns the core's 404 page inside the site shell with its nav and language; API snapshot distinguishes `localizedText(locales)` from `localizedText(locales, { required: true })` and `check:api-breaking` sees narrowing to non-empty text; importing `siteSchema` must not pull `node:fs`; one convention for core test fixtures excluded from package `files` by a single rule; the packed demo builds with a single non-`en` language.
- Repo rules apply: nothing names the reference site or owner (identity gate); docs in `docs/` are Russian per repo language rule, but the core's shipped documentation is English as these stories require; every check runs in `pnpm check` or CI; a story touching shipped files releases the core in its own PR.

## Technical Decisions

- Customization is limited: config, theme and a small documented set of visual replacement points; interactive behavior stays core-owned (AD-3/AD-24).
- Versioning (AD-7): breaking releases get a section in `UPGRADING.md` with from/to versions, before/after examples, order and verification; an old site follows the chronological chain of skipped transitions; no universal upgrade command. Core is 0.x until the first real site (9.3), where a breaking change bumps minor.
- Extension path (AD-4): drafts in `site-*` space, promoted via a documented procedure, with a script only where a transition is laborious; module manifest and collision gate (AD-18).
- Skills ship in the package and are version-stamped (AD-13); site infrastructure (hosting project, R2 bucket, media domain, form/Turnstile secrets, separate image deploy) belongs to the site (AD-15, ADR-0004) and is documented with demo examples.
- Core resolves its files from the package and site files from the site root, never from the cwd.
- Public API is enumerated and guarded by snapshots (6.3) and `check:api-breaking`.

## Cross-Story Dependencies

- 7.1 documents the API from 6.3 snapshots, the manifest from 6.6 (used by 7.2's drafts), `core init` and skills from 6.7/6.19; the 7.1 docs gate and 7.2's CI rule both lean on the snapshot gates.
- 7.2's procedure and PR template must be referenced from the 7.1 docs; 7.3's guide lives in the same documentation set and its skill-coverage gate follows 7.1's docs gate pattern.
- 7.4 must land before the first site migrates (9.3); epic 9 (site repo) consumes the released core, and epic 8 (migrate-wp) is independent.
- Each story changing shipped files releases the core in its own version/PR; keep numbering `0.<epic>.<story>`.
