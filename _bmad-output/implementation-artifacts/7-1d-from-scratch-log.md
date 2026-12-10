# Проверка «с нуля»: лог (story 7.1d)

Спека: [spec-7-1d-from-scratch-check.md](spec-7-1d-from-scratch-check.md). Агент — субагент Claude Sonnet без
доступа к репозиторию; папка — `mkdtemp` вне репо (`<site>`), в ней `package.json` с `name`/`private` и
тарбол `pnpm pack` ядра. Лог агента — на английском, как он его вёл; пути заменены, имя тарбола — на `<core-tarball>.tgz` (имя файла пакета несёт scope вне контекста, который разрешает гейт идентичности).

## Прогон 1 (2026-12-10, тарбол с коммита 78ba671)

### CHECK-LOG: from-scratch site with @picasso-ai/astrum-scena 0.6.19

#### Steps
1. `tar -xzOf <core-tarball>.tgz package/README.md` and `.../docs/getting-started.md`, `docs/README.md`: exit 0 (read before install).
2. `pnpm add --save-exact ./<core-tarball>.tgz astro react react-dom @astrojs/react`: installed astro 7.4.14, react 19.3.1, @astrojs/react 7.1.9; then `[WARN] Issues with peer dependencies found` and
   `[ERR_PNPM_IGNORED_BUILDS] Ignored build scripts: esbuild@0.28.2` (non-zero exit; pnpm-workspace.yaml was created with `esbuild: set this to true or false`).
3. `pnpm peers check`: `unmet peer @astrojs/react  Installed: 7.1.9  Wanted: ^6.0.1`.
4. `pnpm exec astrum-scena --help`: fails with the same ERR_PNPM_IGNORED_BUILDS (exec runs an install check first), exit 1.
5. `pnpm add --save-exact @astrojs/react@6`: installed 6.0.6; peers check then clean; still ERR_PNPM_IGNORED_BUILDS.
6. Wrote `pnpm-workspace.yaml` with `allowBuilds: { esbuild: true }`; `pnpm install`: exit 0, esbuild postinstall Done.
7. `pnpm exec astrum-scena --help`: exit 0, command list. `... init --help` prints the same general usage.
8. `pnpm exec astrum-scena init`: exit 0. `install OK (... 10 skills, 4 agents; 35 written)`, `init OK`; "next: run pnpm install ...; replace example values of site.yaml, then run astrum-scena config resolve". It added type/version/packageManager/scripts to package.json and sharp/workerd to allowBuilds.
9. `pnpm install`: exit 0. `pnpm exec astrum-scena config resolve`: `config resolve OK`. `pnpm exec astrum-scena check`: all gates OK (core-version OK).
10. First attempt to edit with BSD `sed` failed (`unterminated substitute pattern`, my quoting); redone with perl: site.yaml origin -> https://lumen.example.org, every `Example` -> `Lumen Field`; theme.css `--color-accent-fixed` #fcbf00 -> #2ec4b6 and light `--color-accent` #ecae80 -> #1f9e92.
11. Created `src/overrides/logo.astro` (custom markup, using `LogoReplacementProps`).
12. `pnpm exec astrum-scena config resolve`: OK. `pnpm exec astro build`: exit code not captured (`| tail`); output ends with `[build] Complete!`, `6 page(s) built`, `[@astrojs/sitemap] sitemap-index.xml created`. Many `[WARN] [content] The collection "albums"/"photos"/"articles"/"pages" does not exist or is empty` (expected for an empty site).
   (Exit code shown as blank in my shell wrapper because of the `| tail` pipe; the output says `[build] Complete!`.)

#### Docs read
1. README.md (tarball): install and minimal site.
2. docs/getting-started.md (tarball): init flow and by-hand steps.
3. docs/README.md (tarball): index.
4. docs/reference/cli.md (grep for init only), plus grep over all docs for peer/allowBuilds/approve-builds: looking for peer versions and the pnpm build-script prompt.
5. docs/customization.md: whole; config, theme, replacement points.
6. docs/reference/tokens.md (grep accent): which token is the accent.
7. docs/reference/replacement-points.md (grep logo): point name and file path.
8. docs/reference/site-yaml.md (grep origin, identity.title): fields to change.

#### Gaps
1. Peer versions are not documented. README/getting-started say `pnpm add ... astro react react-dom @astrojs/react` unpinned; that resolves @astrojs/react 7.1.9 while the core wants ^6.0.1 (found only via `pnpm peers check`). The init text claims everything passes; without pinning `@astrojs/react@6` the peer is unmet. Docs should list the supported peer ranges or give a pinned command.
2. pnpm 11 build-script approval is a hard blocker not mentioned in the install steps: right after `pnpm add`, `pnpm exec astrum-scena init` (and even `--help`) fails with ERR_PNPM_IGNORED_BUILDS for esbuild. Docs say init merges allowBuilds into an existing pnpm-workspace.yaml, but pnpm itself creates that file with `esbuild: set this to true or false` and blocks every `pnpm exec` before init can run. I set `esbuild: true` by hand (guess from pnpm's message). Docs need a step: approve builds (`pnpm approve-builds` / allowBuilds esbuild) before init.
3. `package.json` in the folder lacked `"type": "module"`; docs say init adds it, which it did, but the "A site is an Astro project (type: module...)" prerequisite wording suggests it is needed before. Minor.
4. Install instructions say `@picasso-ai/astrum-scena@0.y.z`; the placeholder is clear, but the tarball substitution made `package.json` use `file:<core-tarball>.tgz` (expected for this test only). init warns nothing about it, and the generated CI workflow is "pinned to the commit the installed core was built from" with a `<sha>` possibly left; I did not inspect it.
5. `astrum-scena init --help` prints the global usage, not init's options (--root etc.); the docs' cli.md grep for `init` found nothing useful on options at that point.
6. Accent color: docs name both `--color-accent` and `--color-accent-fixed` (tokens.md) but the theme guide never says which to edit for "the brand color"; I changed both (dark default `--color-accent-fixed`, light `--color-accent`). The dark theme `--color-accent` is `var(--color-accent-fixed)`, which is only visible in the generated theme.css comments, not in docs. Other accent-ish colors (`--callout-accent-fill`, `--note-outdated-fill`, and a favicon baked into a data URI in `<head>` with `%23fcbf00`) stay yellow; the favicon color is not themeable per the docs.
7. The home page `/en/index.html` has no logo slot rendered (no `data-lumen-logo`), so the replaced logo appears only on inner pages; docs say "header's logo slot and banner logo on a phone" but not that the home hero hides it. Unclear but not an error.
8. `identity.title` name change is spread over several fields (title, photoAlt, copyright holder, privacy.controller.name, seo.description, images.rights.*); docs do not say which constitute "the site name". I replaced all.
9. Build prints dozens of `[WARN] The collection ... does not exist or is empty` for an empty site; not mentioned in docs (troubleshooting) as expected.

#### Result
Build passed (`astro build`, 6 pages, sitemap created). Evidence in `dist/`:
1. Name and URL: `dist/en/contacts/index.html` has `<title>Contacts — Lumen Field</title>` and `<link rel="canonical" href="https://lumen.example.org/en/contacts/">`; `dist/sitemap-0.xml` has `<loc>https://lumen.example.org/en/</loc>`; `robots.txt` and `status/index.html` also contain lumen.example.org.
2. Accent: `dist/_astro/html-shell.UmBp9m_B.css` contains `--color-accent-fixed:#2ec4b6` and `--color-accent:#1f9e92`.
3. Replacement point: `dist/en/contacts/index.html` line 83 `data-lumen-logo="header"><strong>LUMEN-MARK</strong> <em>Lumen Field</em>` (and `banner` at line 74); also in `dist/status/index.html`.

### Разбор

Номера — пункты раздела Gaps прогона 1.

- G1 пиры без версий — правка документации: команды установки в `packages/core/README.md` и
  `docs/getting-started.md` дают пиры с диапазонами `peerDependencies` ядра; тест
  `scripts/install-commands.test.ts` держит их равными.
- G2 `ERR_PNPM_IGNORED_BUILDS` — правка документации и сценария CI. Причина, почему сценарий из
  `init` его не видел: pnpm даёт скриптам, которые запускает, переменную
  `pnpm_config_verify_deps_before_run=false`; `pnpm demo:packed` — такой скрипт, `runPnpm` передавал
  окружение целиком, и вложенный `pnpm exec` пропускал проверку установки, на которой падает оболочка
  владельца (воспроизведено на pnpm 11.14.0: без переменной `pnpm exec astrum-scena --help` падает,
  с ней проходит). Документация (README, getting started, troubleshooting) даёт шаг
  `pnpm approve-builds esbuild` между `pnpm add` и `init` (проверен: пишет `esbuild: true` в
  `allowBuilds` и запускает скрипт; `init` затем добавляет `sharp` и `workerd`). Сценарий
  `assertInitSite` делает тот же шаг, а `runPnpm` убирает переменную (`ownerEnv`), так что без шага
  сценарий падал бы, как у владельца. Правка `init`/CLI не понадобилась.
- G3 `"type": "module"` — правка документации: README и getting started говорят, что сайт начинается
  с папки с `package.json`, а `init` добавляет `"type": "module"`; ручной путь требует его сам.
- G4 `file:` тарбола — не пробел (подмена только этой проверки), ничего не делается.
- G5 `init --help` печатает общий usage — поведение CLI: запись в `deferred-work.md`
  (`target: story 7-4-core-debt-after-epic-6`) и критерий истории 7.4 в `epics.md`.
- G6 цвет бренда — правка документации: `customization.md`, абзац «Accent», называет
  `--color-accent-fixed` и светлый `--color-accent` (тёмный ссылается на fixed), токены того же цвета
  с собственными литералами (`--callout-accent-fill`/`-text`, `--note-outdated-fill`/`-border`,
  светлые `--color-link` и `--cf-field-ring`) и то, что favicon не темизуется, а берёт цвета из
  `theme.favicon.foreground`/`background` в `site.yaml` (записи в `deferred-work.md` не нужно).
- G7 логотип на главной — правка источника справочника (`POINTS` в
  `packages/core/src/overrides/points.ts`, затем `pnpm docs:reference`) и таблицы в
  `customization.md`: у главной нет ни шапки, ни баннера, слот шапки занимает иконка раздела, где
  `menu.sectionIcon` её даёт; у главной нет подвала, и её строка копирайта над слайдером остаётся
  ядра.
- G8 имя сайта в нескольких полях — правка документации: getting started после `init` перечисляет
  поля скелета с именем и владельцем (`origin`, `identity.title`, `identity.photoAlt`,
  `identity.copyright.holder`, `privacy.controller.name`, `seo.description`, `images.rights.*`).
- G9 предупреждения о пустых коллекциях — правка документации: раздел troubleshooting и ссылка на
  него из getting started.

## Прогон 2 (2026-12-10, свежий агент, новый тарбол с правками документации)

### CHECK-LOG

#### Steps
1. `tar -xzOf <core-tarball>.tgz package/README.md` (+ docs/README.md, docs/getting-started.md) - exit 0.
2. `pnpm add --save-exact ./<core-tarball>.tgz 'astro@^7.1.1' 'react@^19.2.7' 'react-dom@^19.2.7' '@astrojs/react@^6.0.1'` - exit 1: `[ERR_PNPM_IGNORED_BUILDS] Ignored build scripts: esbuild@0.28.2` (documented, expected). Installed astro 7.4.14, react 19.3.1, @astrojs/react 6.0.6.
3. `pnpm approve-builds esbuild` - exit 0; pnpm-workspace.yaml got `allowBuilds: esbuild: true`.
4. `pnpm exec astrum-scena --help` - exit 0 (command list).
5. Read customization.md and reference/replacement-points.md (from the tarball, before install; same content later in node_modules).
6. `pnpm exec astrum-scena init` - exit 0. "install OK ... 35 written", "init OK"; next steps printed (pnpm install, edit site.yaml, config resolve).
7. `pnpm install` - exit 0 (nothing to do).
8. Edited site.yaml (origin https://lumen.example.org, every "Example" -> "Lumen Field", imageId lumen-field); theme.css (#fcbf00 -> #2f9e8f, #ecae80 -> #8fd6cb); created src/overrides/footer-copyright.astro.
9. `pnpm exec astrum-scena config resolve` - exit 0 ("config resolve OK").
10. `pnpm exec astrum-scena check` - exit 1: `check images-public-config FAIL: public config is stale vs the images section of the site config (src/generated/images-public.json). Regenerate: astrum-scena images public-init.`
11. `pnpm exec astrum-scena images public-init` - exit 0.
12. `pnpm exec astrum-scena check` - exit 0.
13. `pnpm build` - exit 0; "6 page(s) built", only content-collection-empty warnings.

#### Docs read
1. README.md (tarball) - install command, minimal site, doc index.
2. docs/README.md - index.
3. docs/getting-started.md - init flow, which fields hold name/owner.
4. docs/customization.md - config, accent (theme section), replacement points.
5. docs/reference/replacement-points.md - points list.
6. `astrum-scena --help` - commands.
(Did not open reference/site-yaml.md or tokens.md; not needed.)

#### Gaps
1. Install command uses `@0.y.z` placeholder; for the tarball I substituted `./...tgz`. `--save-exact` did not make the other deps exact (they got ^ ranges); harmless. Docs say "pinned exact" - with a tarball package.json shows `file:` spec.
2. After editing site.yaml (changing name in `images.rights`) and running `config resolve`, `astrum-scena check` failed on stale images-public.json. The only hint is a comment at the top of the generated site.yaml ("after an images change also `astrum-scena images public-init`"); getting-started's "replace the example values, run config resolve" does not mention it. The failure message itself is clear and fixed it. `config resolve` could mention it, or getting-started should.
3. The favicon disc color stays #fcbf00 (default `theme.favicon.foreground`), not the new accent. The docs do say this (customization, Accent paragraph), but it means a "change the accent" task leaves the old yellow in dist; I did not change it (not in the task).
4. Accent doc names several tokens (accent-fixed, light --color-accent, callout/note/link/ring) but no instruction on how to find them; I used a global replace of the two hex literals. Docs say `--color-link` and `--cf-field-ring` derive from the light accent; I did not verify the derived link color. `--callout-accent-text` contrast with the new teal was not rechecked (stayed dark #211c00 / #3a2705, fine on teal but unchecked).
5. `--note-outdated-fill` was a yellow equal to the accent, but `--note-outdated-border` (#d9a400) is a separate yellow the docs do not mention as accent-related; left alone.
6. getting-started says "`astro build` warns that each content collection does not exist" - accurate; noisy output (the warning appears many times) but fine.
7. The init output says `pnpm install` "now runs the build scripts the skeleton allows"; it was a no-op for me because the build scripts had already run (sharp, workerd allowed) - did not hurt, but unclear whether sharp/workerd needed it. Build worked.
8. The footer-copyright override needed knowledge of props (`holder`, `year`) from the reference/exports.md anchor; I used the example in customization.md and the props listed in prose. I did not open exports.md. Worked without it.

#### Result
Build passed (exit 0). Evidence in dist/:
- Name: `dist/en/contacts/index.html` `<title>Contacts — Lumen Field`.
- URL: `dist/en/contacts/index.html` `<link rel="canonical" href="https://lumen.example.org/en/contacts/"`; also dist/sitemap-0.xml, dist/robots.txt.
- Accent: `dist/_astro/html-shell.DIOrLxVs.css`: `--color-accent-fixed:#2f9e8f` (dark/default), `--color-accent:#8fd6cb` (light theme), callout/note fills `#2f9e8f`. (The favicon data-URI still uses #fcbf00, see Gap 3.)
- Override: `Made by hand under the northern light, 2026 — Lumen Field` in the footer of dist/en/contacts/index.html, en/articles, en/portfolio, rights, status (not on the home page, as documented).

### Разбор

Номера — пункты раздела Gaps прогона 2. Прогон дошёл до зелёной сборки только по документации: три
правки видны в `dist/`, пробелы G1–G2 прогона 1 не повторились.

- G1 `file:` тарбола, `^` у остальных зависимостей — не пробел: подмена только этой проверки, а
  команда документации даёт пиры с диапазонами, которые ядро поддерживает.
- G2 `check images-public-config` красный после правки `images.rights` — правка документации:
  getting started после `config resolve` называет `images public-init` для правки секции `images`
  (её `rights` несут имя сайта); infrastructure уже описывал этот порядок для `publicOrigin`.
- G3 favicon остаётся жёлтым — не пробел: customization говорит, что favicon не берётся из темы, и
  называет `theme.favicon.foreground`/`background` в `site.yaml`.
- G4 нет процедуры смены акцента — не пробел: абзац «Accent» customization перечисляет токены;
  контраст `--callout-accent-text` назван там же («keeps its contrast»).
- G5 `--note-outdated-border` — не пробел: абзац «Accent» customization называет его среди токенов
  акцента.
- G6 повторяющиеся предупреждения о пустых коллекциях — описаны в troubleshooting (правка прогона 1).
- G7 смысл `pnpm install` после `init` — не пробел: troubleshooting говорит, что этот `install`
  запускает скрипты `sharp` и `workerd`, которые `init` добавил в `allowBuilds`.
- G8 props точки взяты из прозы — не пробел: агент не открыл справочник, где они есть
  (`reference/replacement-points.md` → типы из корня пакета).
