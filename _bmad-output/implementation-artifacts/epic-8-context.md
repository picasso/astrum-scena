# Epic 8 Context: Migration for new sites

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Turn WordPress migration from code that only fits one source repo into a standalone package, migrate-wp, that knows no particular site. Source differences are handled by adapters, site specifics by a per-site migration config, and the package is installed in a site only for the migration phase and removed when the phase closes. This lets the next WordPress sites move over without forking the importer, and keeps migration code and gates out of a living site.

## Stories

- Story 8.1: Migrate-wp package (parts a to d, done; released as 0.8.1)
- Story 8.2: Migration source adapters (parts a to e, done)
- Story 8.3: Migration phase install (done; released as 0.8.3)
- Story 8.4: Migrate-wp fixes after epic 8 (split a/b/c; part 8.4a done, 8.4b and 8.4c open; retro findings and open importer deferred-work)

## Requirements & Constraints

- migrate-wp is a separate package in the core repo with its own tests outside a site's `check`; its `bin` ships as built JS.
- The core runtime never imports migrate-wp; helpers the runtime needs (managed-note region, translation freshness) and factcheck live in the core. migrate-wp reaches config loading and content validation only through the core's public API.
- Nothing site-specific lives in the package: mappings, decisions, errata and the legacy corpus are site migration data. Fixtures are synthetic WP dumps. The identity gate must pass; a source-literals test guards categories, roots and locales.
- Adapters cover language (qtranslate, monolingual WP), media library (zu-media, WP Media Folder) and post formats such as `video`. The migration config has a strict schema and sets category/taxonomy mapping, skipped pages, rights credit, adapter choice and output paths. Every partial translation, missing media or unknown format is reported, never lost silently.
- After migration closes (`migration.closed: true`), neither migrate-wp nor the `import-wp` skill may remain installed, their version check is lifted, and writing `src/content` through migrate-wp fails with a clear error.
- Story 8.4 is split: 8.4a (done) made a release require equal core and migrate-wp versions, made closing the phase visible to commands and gates (or messages name the deciding file), kept rollback of an interrupted import after closing, restricted the extension `phase` field to known phases, and added a real migrate-wp command to the packed demo walk-through.
- Open in 8.4b: normalize and import derive album membership with one function (including `tag=` galleries) and report dropped photos; the corpus manifest stores the `source.yaml` digest and `import`/`decisions:check` fail, naming keys, when source config changed after normalize; all option paths resolve from one base with the site root computed once; `import` stops on open blocking decisions and decisions without a source; the approved translation overlay applies before publication checks and changes `snapshot`.
- Open in 8.4c: the ESLint locale-ban comment matches `site-literals.test.ts`; the ADR-0011 errata loop and `/translate`, `/fixcontent` skills agree with `errata.yaml` and `import-translations.yaml`; `translations:review` renders stale-digest packages with a `stale` label; `masters:match` never sets `auto-matched` when a name matches two candidates, and `--tracked-output` refuses to write the masters registry.

## Technical Decisions

- Migration is a phase, not part of a site's life. Data is classified by reader: what the living site reads (master registry, factcheck ledger) is core live data independent of migrate-wp; what only the importer reads is site migration data kept in the site repo.
- ADR-0011 (legacy-corpus errata) applies only inside migrate-wp; ADR-0012 sets single-source working mode, so `import --check` compares only on re-bootstrap and tolerates edited `src/content`.
- One version per site: migrate-wp releases with the core under one version (public npm, trusted publishing, ADR-0016) and carries a version stamp checked by the version gate; `import-wp` carries it too. Installed as a normal dependency, the skill via skills install.
- Operations are CLI: one `bin` with subcommands modeled on the core CLI registry; commands and config schema fall under snapshot gates and core docs.
- The demo is verified in both modes: open migration on a synthetic dump, and closed; the packed demo walk-through is the place for a real migrate-wp command reading the site through the packed core.
- Process: a story that changes the core releases it in its own PR (`0.8.<story>`) and a changed contract updates the closed story's criterion in the epics file; every suite runs in `pnpm check` or CI; breaking changes get an `UPGRADING.md` section.

## Cross-Story Dependencies

- 8.2 built on 8.1's package and moved site-1 knowledge into config; 8.3 depended on 8.1 and 8.2 plus the version-stamp gate, skills install, snapshot gates, core docs and skills-guide gate from epics 6 and 7.
- 8.4 fixes seams between 8.1 to 8.3 found by the epic 8 retro, and closes importer deferred-work from 8.1c; parts run a, b, c, and core and migrate-wp release after the last part, before the first core release in epic 9, or sites in the migration phase break.
- Depends on the identity gate (6.9) and the delivery channel (ADR-0016); epic 9 migrates sites 2 and 3 with this package.
