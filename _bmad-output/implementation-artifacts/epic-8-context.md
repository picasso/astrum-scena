# Epic 8 Context: Migration for new sites

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Turn WordPress migration from code that only fits one source repo into a standalone package, migrate-wp, that knows no particular site. Source differences are handled by adapters, site specifics by a per-site migration config, and the package is installed in a site only for the migration phase and removed when the phase closes. This lets the next WordPress sites move over without forking the importer, and keeps migration code and gates out of a living site.

## Stories

- Story 8.1: Migrate-wp package (split into 8.1a core public API and `migration:` section, done; 8.1b package skeleton and WP parsing, done; 8.1c importer, decisions, translations, errata, master matching, done; 8.1d snapshots, release gates, docs, done; released as 0.8.1)
- Story 8.2: Migration source adapters (split into 8.2a SQL dump and qTranslate parsing, done; 8.2b migration config and language adapters, done; 8.2c media and post-format adapters, done; 8.2d importer gaps, done; 8.2e site 1 parity, identity gate, input docs; order a to e)
- Story 8.3: Migration phase install

## Requirements & Constraints

- migrate-wp is a separate package in the core repo with its own version and tests; its tests are outside a site's `check`; its `bin` ships as built JS.
- The core runtime never imports migrate-wp. Helpers the runtime needs (managed-note region, translation freshness for the status page) and factcheck live in the core, decoupled from importer and legacy-corpus modules.
- migrate-wp gets the config loader and content validation only through the core's public API.
- Nothing site-specific lives in the package: mappings, decisions, errata and the legacy corpus stay in the site repo as migration data. Test fixtures are synthetic WP dumps. The identity gate must pass for the package.
- Source adapters: language (qtranslate, monolingual WP), media library (zu-media, WP Media Folder), post formats such as `video`. The per-site migration config (strict schema) sets category and taxonomy-dimension mapping, skipped pages, rights credit and adapter choice. Output paths come from this config, not hardcoded.
- Each adapter has its own synthetic dump covering partial translations, missing media and unknown post formats; the import reports every such case and loses nothing silently.
- Importing site 1 through adapters and its config must match the current result; that comparison runs locally on a real dump that never enters the repo.
- Carried-over checks: `content:import:full --check` compares only on re-bootstrap and tolerates edited `src/content`; the errata order (ADR-0011) must not make `content:import:full` reject an approved translation with a stale `sourceDigest`; `content:import:fixture:check` and `content:decisions:check` run in the package's CI or are removed; output strings and reports drop stale stage and path names and reports are regenerated; suspected dead code (`stripPresentation`, `translations` from `checkFullCandidate`, `DecisionInventory.masterExcluded`, the `content:translations:draft` and `refresh-digest` scripts) is verified by callers and removed if dead; `loadContentInventory` is covered on the synthetic dump.
- Package CLI commands and migration-config schema fall under the snapshot gates and the core docs.

## Technical Decisions

- Migration is a phase, not part of a site's life: the package and the `import-wp` skill install only for that phase; `migration.closed: true` removes them and lifts their version check, after which migrate-wp cannot write to `src/content` (the command fails with a clear error). It writes only in the explicit migration phase.
- Data is classified by reader, not folder: what the living site or pipeline reads (master registry, factcheck ledger) is core live data and must not depend on migrate-wp; what only the importer reads (decisions, errata, mappings, legacy corpus) is site migration data.
- ADR-0011 (legacy-corpus errata) applies only inside migrate-wp; ADR-0012 governs the single-source working mode.
- Operations are core CLI; the package ships built JS (Node does not run `.ts` in `node_modules`) with no build scripts on install.
- One version per site: migrate-wp is released with the core under one version (public npm, trusted publishing; ADR-0016) and carries a version stamp checked by the version gate; `import-wp` carries it too. Linked cores are local-only. Install as a normal dependency; the skill via the skills install.
- Core and migrate-wp tests use fixtures or the demo site, never a real site's config. Identity gate: no domains, names, accounts, local paths or real-site content in the package; owner-specific strings come only from the gitignored denylist.
- Site-specific knowledge in the ported code (languages ru/en, `wpmf-category`, portfolio/articles roots, course pages) is carried over as-is in 8.1 and moved into adapters and config in 8.2; real slugs and WP IDs in tests are replaced with synthetic ones already in 8.1. One `bin` with subcommands modeled on the core CLI registry; `content:translations:draft` is deleted, `refresh-digest` stays as a manual ADR-0011 procedure. Core and migrate-wp release as `0.8.1` in the branch of the last 8.1 part; for 8.2 they release in the branch of the last part (8.2e).
- The core exposes a migration entry point and a `migration` section in `site.yaml` (8.1a). The `packages/migrate-wp` package now exists with its skeleton, WordPress parsing (`wordpress/*`, normalize), qtranslate handling and the legacy corpus, on synthetic fixtures (8.1b); the importer, decisions, translations, errata, `loadContentInventory` and master matching/mapping are ported too (8.1c); the snapshot gates, joint release gates and docs followed (8.1d), so story 8.1 is done and shipped as `0.8.1`. Parser gaps found in 8.1b and importer gaps found in 8.1c were deferred to 8.2; the parser ones are closed in 8.2a (SQL table prefix and truncated dumps, qTranslate language mixing and empty EN blocks) and the importer ones in 8.2d (multiple galleries per album, About-page media `restore`, inline document images in inventory, untranslated Latin EN body published under a draft translation).
- Process conventions: story changes to the core release it in the story's own PR (`0.8.<story>`); a changed contract updates the closed story's criterion in the epics file; every suite runs in `pnpm check` or CI; breaking changes get an `UPGRADING.md` section.

## Cross-Story Dependencies

- 8.2 builds on the package from 8.1 and adds the site inventory (kept in the site repo) to its inputs. Its parts run in order: 8.2b moves site 1 knowledge from code into config; 8.2c added media and post-format adapters on that config; 8.2d closed the importer gaps (all album galleries, About `restore`, inline-image reporting, untranslated Latin EN body not published as draft translation); 8.2e compares site 1 output locally against a real dump and documents the input formats.
- 8.3 depends on 8.1 and 8.2: the version-stamp gate (6.8), skills install (6.7), snapshot gates (6.3) and docs (7.1), and the skills-guide gate (7.3) must account for migrate-wp and `import-wp`.
- 8.3 verifies the demo in two modes: open migration on a synthetic dump, and closed.
- Depends on the identity gate (6.9) and the delivery channel (ADR-0016) from earlier epics.
