---
title: 'Проверки леджера фактчека и собранного dist сайта в gates'
type: 'feature'
created: '2026-12-18'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '7dda0abd18eb2ebb4ad8dfa9bc53be15e736dfcc'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `site.yml` ядра не проверяет ни леджер фактчека, ни собранный `dist` сайта: SEO-артефакты,
CSS-варианты, CSP в `_headers`, источник картинок и границу Tailwind монолит проверял в CI
(`check-seo-artifact`, `build-variant-check`, `check:production-build`), а у ядра часть этого живёт копией
только в `scripts/build-demo-from-pack.ts`, часть не существует. `content factcheck extract --check`
всегда выходит с 0.

**Approach:** Новая команда bin `astrum-scena dist check` (вне `GATES`: тем нужна только папка сайта, а
`check` идёт до сборки) проверяет `dist` сайта; `site.yml` вызывает её после `astro build`, а
`extract --check` — в шаге gates. Упакованное демо зовёт ту же команду вместо своих копий.

Решения владельца (2026-12-18), Objective — в `epics.md`, история 6.20:

1. `extract --check` выходит с 1, когда у документа или URL из тела нет записи в леджере; устаревший
   digest только предупреждает; сайт без леджера проходит.
2. SEO-проверка переносится из монолита целиком, а не узкая копия демо.
3. CSS-варианты в CI сайта проверяются на его одной сборке; вторая сборка с другими вариантами
   проверяет логику ядра и идёт только в упакованном демо.
4. Из `check:production-build` переносятся источник картинок, CSP `_headers` и граница Tailwind;
   проверка утечек e2e устарела (ниже, в Design Notes).

## Boundaries & Constraints

**Always:** Проверка собирает все проблемы и падает одним сообщением, называя файл/маршрут и правило; все
входы — из конфига и контента сайта (`loadSiteSection`, `buildRedirectRouteSets`, `selectVariantCss`,
`headersFile`), никаких литералов сайта. Код — в `packages/core/src`, по образцу gate
`check-content.ts`; разбор HTML — `parse5`, CSS — `postcss` (уже зависимости ядра).

**Never:** Не трогать эталонный сайт и не переносить из него имена, маршруты, классы и тексты (AD-22);
не добавлять `dist check` в `GATES`; не делать вторую сборку в `site.yml`; не менять поведение gate
`check factcheck`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Чистая сборка | `dist` демо после `astro build` | `dist check OK` с числом маршрутов, выход 0 | — |
| Нет `dist` | папки нет | выход 1 | `dist/ missing; run astro build` |
| Маршрут потерян | опубликованный путь не в sitemap, или unlisted в нём | выход 1 | путь и правило |
| Невыбранный вариант | в CSS `dist` есть сигнатура невыбранного варианта, или нет выбранного | выход 1 | семейство и вариант |
| CSP | встроенный скрипт без хэша в `_headers`, или лишний источник | выход 1 | страница и хэш |
| Чужая картинка | URL производной не на `publicOrigin` | выход 1 | страница и URL |
| Леджер отстал | новый документ без записи | `extract --check` выход 1 | документ/URL |
| Нет леджера | `data/factcheck/ledger.yaml` нет | `extract --check` выход 0 | — |

</frozen-after-approval>

## Code Map

- `packages/core/src/cli/registry.ts` -- `COMMANDS`: добавить `dist check` с `--root`, `--dist <dir>` (по
  умолчанию `dist`); `GATES` не трогать. API-снапшот меняется (`pnpm api:snapshot`), CLI-справочник
  перегенерируется (`check:api-docs`).
- `packages/core/src/cli/run.ts` -- `RUNNERS`: связать команду.
- `packages/core/src/cli/content/commands/factcheck.ts:89-134` -- `factcheckExtract`: при `--check`
  `missing` непуст → ошибка и 1; `existing === undefined` → OK без проверки (как `check-factcheck.ts:33`).
- `scripts/build-demo-from-pack.ts:677-985` -- `assertBuiltFromTarball`, `siteRouteSets`,
  `assertSiteFiles`, `assertCoreOnlyClass`: источник для узкой части SEO и Tailwind; после переноса
  демо зовёт bin. Демо-требование «unlisted-статья, альбом и фото в каждой локали» (`:761-766`) остаётся
  в скрипте — это покрытие фикстур, не правило сайта.
- `scripts/build-demo-from-pack.test.ts:314-490, 640-690` -- тесты переносимых функций переезжают к
  модулям ядра.
- Монолит (чтение, `$REFERENCE_SITE_ROOT`): `scripts/check-seo-artifact.ts` + `scripts/lib/seo-artifact.ts`
  (sitemap-index на origin, без дублей; нет `.map` и preview/analytics; корневая заглушка-редирект; HTML
  только `/…/index.html`; метаданные каждой страницы; `reconcileRouteSets`; alternate/hreflang;
  внутренние ссылки и ресурсы; `_redirects`; web statement прав; `robots.txt`; social image),
  `scripts/lib/variant-output.ts` (сигнатуры вариантов по нормализованным селекторам, `withSharedImports`,
  `alternativeVariantConfig`), `scripts/lib/production-build.ts:108-237` (`foreignImageUrls`,
  `headersViolations`, `tailwindSourceViolations`).
- В ядре уже есть: `lib/redirects/contract.ts` (`buildRedirectRouteSets`), `lib/site-files.ts`
  (`robotsTxt`, `rootRedirectRule`), `lib/security-headers.ts` (`headersFile`, `inlineScriptHashes`),
  `lib/variant-css.ts` (`selectVariantCss`, `readAlbumLayouts`, `VARIANT_CSS_DIRS`),
  `cli/css-layers.ts:110` (`astroStyleBlocks`), `config/rights.ts` (`RIGHTS_PATH`).
- `.github/workflows/site.yml:111-117` -- шаг `extract --check` после gates, шаг `dist check` после Build.
- `scripts/ci-workflows.test.ts` -- закрепляет шаги `site.yml`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/src/cli/content/commands/factcheck.ts` -- `--check` падает на пропусках, без леджера OK -- решение 1.
- [x] `packages/core/src/lib/built-site/` (новый; см. Spec Change Log) -- чистые проверки: `seo.ts` (перенос монолита + `assertSiteFiles` демо без демо-допущений), `variants.ts` (сигнатуры от `selectVariantCss`), `headers.ts` (CSP против `headersFile`/хэшей страниц), `images.ts` (`publicOrigin` из публичного конфига картинок), `tailwind.ts` (класс только ядра есть в CSS, как `assertCoreOnlyClass`); тесты рядом на синтетическом `dist`.
- [x] `packages/core/src/cli/commands/dist-check.ts`, `registry.ts`, `run.ts` -- команда собирает все проверки.
- [x] `.github/workflows/site.yml`, `scripts/ci-workflows.test.ts` -- два шага в `gates`.
- [x] `scripts/build-demo-from-pack.ts` (+ тест) -- зовёт `dist check` bin из tarball; удалить перенесённые копии; добавить вторую сборку демо с `site.yaml`, где каждое семейство вариантов переключено на невыбранное значение, и `dist check --dist <её outDir>`.
- [x] `packages/core/docs/infrastructure.md`, `tooling.md`, `UPGRADING.md` `[Unreleased]` -- шаги CI сайта, команда, `extract --check` теперь падает; критерии 5–7 и решение по `check:production-build` отмечены в `epics.md`.

**Acceptance Criteria:**
- [x] `astrum-scena dist check` на собранном демо проходит, и на каждое правило из матрицы есть тест, где синтетический `dist` с ровно этим нарушением валит проверку с названием нарушения.
- [x] `site.yml` на демо (`ci.yml`, джоб `demo`) запускает `extract --check` и `dist check`; `ci-workflows.test.ts` падает без любого из шагов.
- [x] `pnpm demo:packed` вызывает `dist check` из tarball дважды (выбранные и переключённые варианты), а `assertSiteFiles`/`assertCoreOnlyClass` в скрипте больше нет.
- [x] `extract --check` выходит с 1 на документе без записи и с 0 без леджера (тесты CLI).
- [x] `pnpm check` и `pnpm build` зелёные; `check:api-snapshot`, `check:api-docs`, `check:upgrading` приняли новую команду.

## Design Notes

**Утечки e2e (`leakViolations`) устарели после 6.2-D3:** маршрут `e2e-harness`, `e2e-fixture.ts` и флаги
`PORTFOLIO_E2E`/`MORE_DOCS_E2E`/`IMAGES_E2E_*` удалены из ядра, а `packages/core/src/no-test-harness.test.ts`
в `pnpm check` не даёт им вернуться в исходники; в `dist` сайта им неоткуда взяться. Список обязательных
страниц монолита (`REQUIRED_ROUTES`, конкретный альбом) — частный случай сверки sitemap с HTML и не
переносится.

**Social image:** монолит проверял `git ls-files`; `dist check` проверяет, что файл есть в `public/` и в
`dist`. CI собирает из checkout, где неотслеживаемых файлов нет, так что это та же гарантия, а в temp-папке
упакованного демо git нет.

**Вторая сборка только в демо:** выбор файлов вариантов — логика ядра, одна для всех сайтов; в CI сайта она
удвоила бы время сборки без новой информации о сайте.

## Verification

**Commands:**
- `pnpm check` -- зелёный (typecheck, unit, lint, gates, api-snapshot/docs, upgrading).
- `pnpm build` -- зелёный.
- `pnpm demo:packed` -- обе сборки проходят `dist check`.

Для каждого нового теста `## Verification` после реализации называет регрессию (поломку в коде ядра) и
положительный контроль; каждая регрессия показана один раз (сломать → красный → откатить).

## Implementation Notes

Состояние на 2026-12-18 (прошлая сессия прервалась; рабочее дерево не закоммичено, продолжать поверх):
- Сделано: `factcheck.ts` и его тесты (задача 1); `site.yml` и `ci-workflows.test.ts` (задача 4);
  `dist check` в `registry.ts` и `run.ts`; `cli/commands/dist-check.ts` и `dist-check.test.ts` написаны.
- Сессия 2026-12-18 (вечер): модули проверок — в `packages/core/src/lib/built-site/`; демо зовёт
  `dist check` из tarball на основной сборке и на второй, с переключёнными вариантами
  (`switchedVariantConfig`, `withSwitchedVariants`); из скрипта удалены `assertSiteFiles`,
  `siteRouteSets`, `assertCoreOnlyClass`, осталась `assertUnlistedCoverage`; API-снапшот, справочник
  CLI, `tooling.md`, `infrastructure.md`, `UPGRADING.md` и `CHANGELOG.md` под `[Unreleased]`, критерии
  5–7 в `epics.md` отмечены. Версия ядра не поднята: ветку выпускает 6.20e, так что
  `check:api-breaking` до неё красный по версии (ожидаемо).

## Spec Change Log

- 2026-12-18: папка проверок — `packages/core/src/lib/built-site/`, а не `lib/dist/`: шаблон `dist/`
  в `.gitignore`, `.prettierignore`, игнорах ESLint и исключениях Vitest по умолчанию скрыл бы её код
  от git, форматтера, линтера и тестов. Намерение не меняется.
- 2026-12-18: в демо семейство `album-layout` не имеет невыбранного значения (альбомы демо задают все
  четыре раскладки), поэтому вторая сборка снимает `layout` с альбомов и берёт другую раскладку сайта;
  семейство, где выбраны все файлы, берёт значение без файла (`card-look` → `details`). Демо даёт:
  `menu-effect borders-slide-in, top-pattern carbon, album-layout masonry, card-look details`.

### Результаты

- `pnpm check` зелёный (294 файла тестов, 3794 теста), `pnpm build` зелёный, `dist check` на `demo/dist`
  — OK (126 маршрутов, 115 в sitemap, 4 хэша встроенных скриптов).
- `pnpm demo:packed` зелёный: `dist check` из tarball проходит на `dist` и на `switched-variants-dist`.
- Положительный контроль второй сборки: `dist check` исходной сборки демо при переключённом конфиге
  падает по каждому семейству (выбранный вариант отсутствует, невыбранные есть в CSS).
- Регрессии (сломать → красный → откатить → зелёный), по одной на тест:
  - `seo.ts`: unlisted-маршрут в sitemap не сообщается → `seo.test.ts` красный;
  - `variants.ts`: невыбранный вариант в `dist` не сообщается → `variants.test.ts` красный;
  - `headers.ts`: хэш встроенного скрипта не сверяется → красный; сравнение с `headersFile` выключено
    (лишний источник CSP) → красный;
  - `images.ts`: любой хост картинок разрешён → `images.test.ts` красный;
  - `tailwind.ts`: класс ядра не требуется → `tailwind.test.ts` красный;
  - `factcheck.ts`: `--check` выходит с 0 на пропусках → красный; без леджера проверяется как пустой →
    красный;
  - `dist-check.ts`: отсутствие `dist` не сообщается → `dist-check.test.ts` красный;
  - `site.yml`: шаг `extract --check` или `dist check` заменён → `ci-workflows.test.ts` красный.

## Review Triage Log

Итерация 1 (Codex: blind, edge-case, verification-gap).

| # | Находка | Вердикт | Маршрут | Основание |
|---|---------|---------|---------|-----------|
| 1 | `seo.ts` `sitemapRoutes`: относительный или битый `<loc>` в `sitemap-index.xml` бросает из `new URL` (blind + edge) | medium | patch | `new URL('/x.xml')` бросает TypeError, `dist check` падает со стеком вместо отчёта по всем проблемам (нарушение Always). Исправлено: нарушение `names <loc>, not a URL`, тест в `seo.test.ts` |
| 2 | `dist-check.test.ts` не проверяет нарушение картинок через команду (verification-gap) | medium | patch | Удаление вызова `imageViolations` из `distCheck` оставляло тесты зелёными. Исправлено: чужой URL в scratch-`dist`, проверка строки `images:`; регрессия показана (удалён вызов → красный → возвращён → зелёный) |
| 3 | Sitemap разбирается регуляркой без проверки XML (blind) | low | reject | Sitemap пишет `@astrojs/sitemap` ядра; битый XML с валидными `<loc>` в обычной работе не встречается, а исправление требует XML-парсера; тот же `locs()` в `check-seo-artifact.ts` монолита |
| 4 | `localReferences` не смотрит `srcset`, скрипты и стили (blind + edge) | low | reject | Функция идентична `localReferences` монолита (`seo-artifact.ts:43`), которую решение 2 переносит целиком; производные картинок ядра идут с хоста картинок, а не из `dist`, так что локальный `srcset` почти не встречается; исправление добавляет ветки разбора |
| 5 | Ссылки только с фрагментом пропускаются, фрагменты не проверяются (blind) | low | reject | Якоря на несуществующий id не ломают маршрут и SEO; проверка id требует индекса id по всем страницам — новая логика; монолит так же (`reference.startsWith('#')`) |
| 6 | Wildcard-правило `_redirects` не сверяется с маршрутами sitemap (blind) | low | reject | Ядро пишет в `_redirects` только точные правила (`rootRedirectRule` и правила контента); splat может добавить лишь сайт вручную, а поддержка splat — новая логика сопоставления; монолит сравнивал так же (`redirectArtifactIssues`) |
| 7 | Внешние цели редиректа не проверяются (blind) | false | reject | Внешняя цель (переезд на другой домен) — законное правило, её нельзя найти в `dist`; проверка по замыслу — только цели `/…`, как `target?.startsWith('/')` в `redirectArtifactIssues` монолита |
| 8 | Скан запрещённых хостов ловит любое упоминание `localhost` в тексте (blind) | low | reject | Регулярка идентична `hasForbiddenProductionPayload` монолита (решение 2); статья с `localhost` на фотосайте — редкость, а при срабатывании ошибка называет файл; сужение до атрибутов загрузки — новая логика |
| 9 | Картинки без расширения и SVG обходят проверку хоста (blind + edge) | low | reject | `IMAGE_URL` идентична `production-build.ts:75` монолита; все производные ядра — `avif`/`webp`/`jpg` с расширением; разбор элементов — новая логика |
| 10 | Проверка вариантов смотрит селекторы, а не декларации (blind) | false | reject | Цель проверки (Code Map: сигнатуры по нормализованным селекторам, как `variant-output.ts`) — какой файл варианта попал в сборку; декларации приходят из того же файла ядра вместе с селекторами, их содержимое проверяют исходники ядра, а не `dist` сайта |
| 11 | Класс Tailwind засчитывается в любом CSS `_astro`, даже не подключённом (blind) | low | reject | Поведение перенесено без изменений из `assertCoreOnlyClass`; неподключённый CSS-чанк с классом ядра в сборке Astro на практике не возникает; проверка подключения — разбор всех `<link>` страниц |
| 12 | Страницы 404 не проверяются на метаданные, ссылки и ресурсы (blind) | low | reject | 404 — не маршрут: их нет в sitemap и на них не ведут alternate; монолит так же исключал их из проверки маршрутов; проверка ссылок на 404 — отдельная ветка |
