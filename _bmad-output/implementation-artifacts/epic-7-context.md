# Epic 7 Context: Core you can evolve (Ядро, которое можно развивать)

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Give the core (`@picasso-ai/astrum-scena`) minimal documentation and a single described procedure for extending it, so a site can be raised and configured without reading core source, and any addition to the core passes the same mandatory checks. Epic 7 also closes core debt left by epic 6, and fixes image `sizes` that disagree with the CSS layout, before the first real site moves onto the core (epic 9). Planning artifacts consulted: epics file and the architecture spine; no PRD, UX or brief exists.

## Stories

- Story 7.1: Core documentation (parts 7.1a–7.1e, all done)
- Story 7.2: Core extension procedure (7.2a site drafts done; 7.2a2 draft page API and demo draft; 7.2b procedure, CI gate, PR template)
- Story 7.3: Skills operations guide
- Story 7.4: Core debt after epic 6
- Story 7.5: Image sizes match the CSS layout

## Requirements & Constraints

- Documentation is English markdown in the core repo, versioned with the core and published under the release tag; the npm README is a short storefront that links to the docs, `UPGRADING.md` and the versions policy.
- Docs cover: what the core is, wiring it into a site, bounded customization, upgrading via `UPGRADING.md` (applying the chain of skipped transitions in order), site infrastructure (hosting project, R2 bucket, media domain, form/Turnstile secrets, separate image deploy; examples from the demo).
- Every public API item from the 6.3 snapshots must be documented; a gate fails on an undocumented name.
- Docs must state gotchas a site otherwise learns only by failing: the Prettier preset is wired only via `prettier.config.mjs` and site `useTabs`/`endOfLine` rewrite core-written files; `z.config({ jitless: true })` is global to the site's zod; after a dictionary edit, dev refreshes `:::note`/`:::links` headings only on a content-cache reset.
- Verification from scratch: an agent in an isolated folder with only the docs and the installed package runs `core init`, changes config, theme and one allowed visual part, builds; the log is kept.
- Drafts in the core (7.2a, done): a site's own drafts live in `src/drafts/<id>/` and are wired like modules.
- 7.2a2 (after 7.2a): a draft page renders in the site shell through a public core export with no deep imports; the demo draft `site-gear` passes the collision gate on public API only; a build that changes only the collection schema in `draft.ts` must re-parse entries with the new schema, not reuse the content-layer cache.
- Extension procedure (7.2b, after 7.2a2): draft on a site, then an API-extension request, then a module or core change, then a release whose `UPGRADING.md` carries the draft data transition. CI rejects a public-API change lacking updated snapshot, version, CHANGELOG entry and docs; the core PR template lists the procedure steps.
- Skills guide: one English guide in core docs, no site named, examples from the demo; per content-ops skill: purpose, when to run, where it stops for the owner, CLI commands it calls; a gate fails if a shipped skill is undescribed. Site-specific notes stay in the site's `docs/` (Russian), linking to the core guide.
- Debt in 7.4: `check pages` must find `.test.astro`/`.spec.astro` files in core, module, site and draft page folders, which otherwise become routes; core 404 page inside the site shell (site navigation and language); API snapshot distinguishing `localizedText(locales)` from the `{ required: true }` form, with narrowing seen by `check:api-breaking`; `siteSchema` import must not pull `node:fs`; one fixture convention excluded by one `files` rule; packed demo builds with a single non-`en` language; `astrum-scena <command> --help` prints that command's options; the `init` hint without `package.json` gives the same install command as the README (peers with core ranges, `pnpm approve-builds esbuild`); pnpm 12 support decided so README, getting started and the `init` site check hold for every pnpm version the core calls supported; demo and `init` theme palettes (light and dark) reach 4.5:1 contrast for body text, links and footer text, enforced by a gate in `pnpm check`.
- 7.5: `sizes` must match what CSS draws: random `randomCount` justified gallery (worst-case sample or client-set `sizes`), no-JS flex justified gallery, MoreDocuments grid (auto-fit below 720px, gap, card count) and masonry (block `width`/`columns`), Portfolio cards (album count), justified albums (row geometry, not fixed 400px; grid and mosaic still share one hint).
- Done in 7.1e: gallery `sizes` fixes, dev restart on `src/overrides/`, module content and favicon changes, optional YAML read via `readYaml` with one schema-error format.
- Repo language rule: docs in `docs/` are Russian per AGENTS.md, but the package documentation here is English by owner decision.
- Core `0.7.1` is released with 7.1's last part (now done); any change to a shipped file is a story with its own release and `check:api-breaking` requires a new core version.

## Technical Decisions

- Sites import only what the package `exports` declare; customization ladder: config (`site.yaml`), theme tokens, content and i18n dictionaries, a small documented set of named visual replacement points, then `site-*` drafts.
- Visual replacement: typed props/slots only; interactive behavior and its DOM stay in the core shell; unknown replacement-point or token names are errors; the demo shows one replacement, e2e checks interaction, keyboard and ClientRouter navigation.
- Public API covers: package `exports`, documented replacement points, site files the core reads (with `schemaVersion`), MDX component and directive names, token names and i18n namespaces, documented CLI commands and consumer env vars.
- Versioning: every breaking release records from/to, before/after examples, order and verification in `UPGRADING.md`; old sites follow the chronological chain; no universal upgrade command; targeted scripts only for laborious transitions. Compatible fix = patch, capability = minor, adaptation required = breaking (minor while 0.x).
- Drafts (AD-4/AD-18): live in `src/drafts/<id>/`, discovered by the core, in the `site-*` namespace (collections, route segments, i18n keys) with settings under `drafts.<id>` of `site.yaml` like `modules.<id>`, declared by a manifest, rely only on public API; a need for core internals is an API-extension request; the owner decides promotion (natural trigger: a second site needs it); after promotion the site deletes the draft. The collision gate covers core, modules, drafts and content slugs; courses are the reference module.
- Infrastructure is per site (AD-15); the core stays host-agnostic.

## Cross-Story Dependencies

- 7.1 is done in full (a–e); 7.5 follows from the 7.1e review.
- 7.2 order: 7.2a, then 7.2a2, then 7.2b; core is released as `0.7.2` with the last part. It builds on the 6.6 collision gate (drafts included) and 6.3 snapshot gates, and its docs check relies on 7.1's documented-API gate.
- 7.3 follows 6.19 skills; its gate mirrors 7.1's doc-coverage gate.
- 7.4 must finish before epic 9 story 9.3 (first site cut-over); 7.4's `--help`, `init` hint and pnpm 12 items come from the 7.1d from-scratch check; epic 8 is independent.
- Docs and the skills guide are the shipped surface other sites rely on (epic 9).
