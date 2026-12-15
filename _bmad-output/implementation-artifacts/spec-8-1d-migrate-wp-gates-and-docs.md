---
title: '8.1d — migrate-wp: снапшот CLI, гейты релиза обоих пакетов, документация'
type: 'feature'
created: '2026-12-15'
status: 'done'
baseline_commit: 'b528793b9a63e07a77a3cd6c8f984f95bb878e9c'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/.cursor/rules/code-style.mdc'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-8-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** CLI migrate-wp не стоит ни под одним гейтом: удалённая подкоманда или опция не
краснеет в `check:api-snapshot`/`check:api-breaking`, изменение файла, который пакет поставляет, не
требует новой версии, а пакет приватный и в релиз не попадает. В документации ядра нет ни
migrate-wp, ни раздела `migration:`, а таблица старых имён файлов миграции, обещанная 8.1c, не
написана. Это последний критерий (8) истории 8.1; после неё ядро и migrate-wp выпускаются как `0.8.1`.

**Approach:** Обобщить гейты API на второй пакет: снапшот CLI migrate-wp в его собственном
`api-snapshot/cli.json`, сравнение в `check:api-breaking`, правило «изменённый поставляемый файл →
новая версия» и равенство версий обоих пакетов. Сделать migrate-wp публичным, проверить его tarball
в собранном вне воркспейса сайте, написать руководство по миграции в документации ядра со
сгенерированной справкой CLI, и закрыть историю 8.1 целиком.

Решения владельца (2026-12-15):

1. Первая публикация migrate-wp — вручную до мержа (вариант A): владелец с 2FA публикует
   `@picasso-ai/astrum-scena-migrate-wp@0.8.1` из tarball ветки PR и настраивает trusted publisher;
   CI на `main` пропускает его как «already published» и публикует ядро. 8.1d добавляет этот шаг в
   `docs/publication.md`; у `0.8.1` migrate-wp нет provenance.
2. Спека не делится, несмотря на размер выше 3000 токенов.

## Boundaries & Constraints

**Always:**

- Спецификации подкоманд migrate-wp (имя, summary, опции, обязательные) и описания опций —
  в `packages/migrate-wp/src/cli/registry.ts` без импорта раннеров и ядра, по образцу
  `packages/core/src/cli/registry.ts`; `run.ts` берёт оттуда спецификации и добавляет раннеры.
  Скрипты репо читают реестр через `--experimental-strip-types`, без собранного `dist/` ядра.
- Снапшот CLI migrate-wp — `packages/migrate-wp/api-snapshot/cli.json`, отсортированные строки
  `astrum-scena-migrate-wp --help`, `… <cmd>`, `… <cmd> <option>`, как `cliSurface` ядра;
  `pnpm api:snapshot` пишет, `check:api-snapshot` сверяет оба пакета. Удалённая строка — breaking,
  добавленная — совместимая, теми же `compareList` и правилами CHANGELOG/`UPGRADING.md`.
- Схема `migration:` уже в `site-files.json` ядра (8.1a); её отдельный снапшот не нужен — тест
  фиксирует, что `dataDir` и `reportsDir` в нём есть.
- `check:api-breaking`: изменённый поставляемый файл migrate-wp (`files`, `package.json`,
  `README.md`, `LICENSE`) требует новую версию migrate-wp; версии публикуемых пакетов равны
  (ADR-0016: одна версия на оба). `release:check`: обе версии — `0.<epic>.<story>` версии репо.
  Ошибки называют пакет.
- `UPGRADING.md` и `CHANGELOG.md` общие: breaking-изменение CLI migrate-wp требует ту же секцию
  `UPGRADING.md`, что и ядро.
- Манифест migrate-wp: без `private`, `publishConfig.access: public`. Пик `@picasso-ai/astrum-scena`
  остаётся `workspace:*` (pack ставит точную версию).
- `pnpm demo:packed` пакует и migrate-wp, ставит оба tarball в временный сайт и запускает там
  `astrum-scena-migrate-wp --help`, ожидая все подкоманды реестра.
- Документация ядра (английский): руководство `packages/core/docs/migration.md` — когда ставить
  пакет, раздел `migration:`, порядок шагов (normalize → decisions → translations/errata → import →
  masters), рабочий режим ADR-0012; ссылка на README пакета — по URL (гейт ссылок).
  Сгенерированная страница `docs/reference/migrate-wp-cli.md` из реестра и снапшота; `check:api-docs`
  требует описание каждой опции и свежесть страницы. Индекс `docs/README.md`, `versions.md`
  (migrate-wp, общая версия, его снапшот), `tooling.md` (ссылка).
- README migrate-wp: снять «private until…», добавить раздел «Earlier file names» — таблица старых
  имён файлов, провенансов и стадий → новых (8.1c, `src/paths.ts`).
- `docs/08-content-model.md`, ADR-0010 и ADR-0011 называют файлы и значения новыми именами.
- Закрыть историю 8.1: критерии 1–12 в `epics.md` отмечены; семь открытых записей
  `deferred-work.md` с `target: story 8-1-migrate-wp-package` получают `closed_by:` спеки, которая их
  закрыла (8.1c для пунктов импортёра, 8.1b/8.1c по факту), и переезжают в историю.

**Never:**

- Не поднимать версии (`0.8.1` ядра и migrate-wp, `1.8.1` репо), не писать секцию `UPGRADING.md`
  выпуска и бейджи: это цепочка релиза после ревью (`/ver` и `build(core)`).
- Не снапшотить форматы файлов данных миграции (`content-decisions.yaml` и др.): их перестроит 8.2.
- Не трогать эталон и репо сайта; не менять поведение подкоманд.
- Не создавать git-тегов, не менять `release.ts`/`release.yml` сверх нужного (они уже публикуют
  все непривативные пакеты одной версией).

## I/O & Edge-Case Matrix

| Сценарий | Вход | Ожидаемо | Ошибка |
|---|---|---|---|
| Снапшот свеж | Реестр = `cli.json` | `check:api-snapshot` 0 | — |
| Новая опция без обновления снапшота | Реестр ≠ `cli.json` | — | дрейф, называет migrate-wp |
| Подкоманда удалена | Снапшот базы её содержит | — | breaking: нужны `**Breaking:**` и `UPGRADING.md` |
| README migrate-wp изменён, версия та же | Поставляемый файл в диффе | — | `check:api-breaking` требует версию migrate-wp |
| Версии расходятся | Ядро `0.8.1`, migrate-wp `0.8.0` | — | ошибка называет оба пакета |
| Опция без описания | Реестр | — | `check:api-docs` называет опцию |
| Справка устарела | Реестр ≠ `migrate-wp-cli.md` | — | `check:api-docs` |
| Packed | Оба tarball вне воркспейса | `--help` перечисляет подкоманды | ненулевой код |

</frozen-after-approval>

## Code Map

- `scripts/lib/api-surface.ts` — `CORE_DIR` `:90`, `SNAPSHOT_DIR` `:91`, `SURFACES` `:93-104`,
  `extractCliCommands` `:634-642`, `extractSnapshot` `:896-921`, `surfaceFile` `:956`,
  `compareSurface`/`compareList` `:1003,:1520`. Добавить пакет migrate-wp со своей поверхностью `cli`.
- `scripts/api-snapshot.ts`, `scripts/check-api-snapshot.ts` — пишут/сверяют; обойти оба пакета.
- `scripts/check-api-breaking.ts` — база merge-base `:39-41`, чтение снапшота базы `:73-79`,
  CHANGELOG `:96-114`, breaking `:115-134`, версия `CORE_PACKAGE` `:35-36,:135-141`, поставляемые
  файлы `:142-168`; `scripts/lib/upgrading.ts:242-272` (`shippedFiles`, `unreleasedCoreErrors`,
  дифф ограничен `packages/core`).
- `scripts/lib/release-check.ts` — `coreVersionErrors`/`coreVersionStep`; добавить migrate-wp.
- `scripts/lib/api-docs.ts` — константы `:41-44`, `cliPage` `:406-468`, `collectReference`
  `:711-769`; `scripts/check-api-docs.ts` (ссылки внутри `packages/core` `:966-1000`);
  `scripts/docs-reference.ts`.
- `scripts/build-demo-from-pack.ts:173-174` — пакует только ядро.
- `scripts/release.ts` — `publishablePackages` `:30-44`, `sharedVersion` `:46-56`; не менять.
- `packages/core/src/cli/registry.ts` — образец: `CommandSpec` `:98`, `OPTION_DESCRIPTIONS` `:256`,
  `cliSurface` `:294-303`.
- `packages/migrate-wp/src/cli/run.ts:16-129` — `BIN`, `HELP_OPTION`, `CommandSpec` с `run`,
  `COMMANDS`; разделить на `registry.ts` и раннеры.
- `packages/migrate-wp/src/paths.ts:13-28` — новые имена; старые: `s12-content-decisions.yaml`,
  `s8-import-ownership.json`, `s10-publication-input.yaml`, провенансы `s10-publication-input` →
  `publication-input`, `s8-import` → `import-confirmation`, стадия `after-s12-images` →
  `awaiting-images`; имена отчётов эталона — по `$REFERENCE_SITE_ROOT/migration` (только чтение).
- `packages/migrate-wp/README.md:8` («private until…»), `:56-72` («The migration data»).
- `packages/core/docs/{README,versions,tooling}.md`; `docs/08-content-model.md:230,333`,
  `docs/adr/0010-*.md:11,53`, `docs/adr/0011-legacy-corpus-errata.md:22`.
- `_bmad-output/planning-artifacts/epics.md:1108-1156` — критерии 8.1;
  `_bmad-output/implementation-artifacts/deferred-work.md` — семь записей `target: story 8-1-…`.

## Tasks & Acceptance

**Execution:**

- [x] `packages/migrate-wp/src/cli/registry.ts`, `run.ts` — разделить спецификации и раннеры;
  описания опций; `cliSurface()`.
- [x] `scripts/lib/api-surface.ts`, `scripts/api-snapshot.ts`, `scripts/check-api-snapshot.ts` и
  тесты — второй пакет; `packages/migrate-wp/api-snapshot/cli.json`.
- [x] `scripts/check-api-breaking.ts`, `scripts/lib/upgrading.ts`, `scripts/lib/release-check.ts` и
  тесты — поставляемые файлы и версия migrate-wp, равенство версий.
- [x] `scripts/lib/api-docs.ts`, `scripts/docs-reference.ts`, `scripts/check-api-docs.ts` и тесты —
  страница `migrate-wp-cli.md`.
- [x] `scripts/build-demo-from-pack.ts` и тест — tarball migrate-wp и `--help`.
- [x] `packages/migrate-wp/package.json`, `README.md` — публичный манифест, таблица старых имён.
- [x] `packages/core/docs/migration.md`, `README.md`, `versions.md`, `tooling.md`, `reference/` —
  руководство и справка.
- [x] `docs/08-content-model.md`, ADR-0010, ADR-0011 — новые имена.
- [x] `docs/publication.md` — ручная первая публикация migrate-wp и его trusted publisher (решение 1).
- [x] `CHANGELOG.md` `[Unreleased]` — гейты и публикация migrate-wp.
- [x] `epics.md`, `deferred-work.md`, `deferred-work-history.md` — закрытие 8.1.

**Acceptance Criteria:**

- [x] `pnpm check` и `pnpm build` зелёные; `pnpm demo:packed` проходит со шагом migrate-wp.
- [x] Каждая строка матрицы покрыта тестом скриптов.
- [x] `pnpm release:check` против `origin/main` падает только на ожидаемых версиях (до цепочки
      релиза) и называет migrate-wp.
- [x] `pnpm check:identity` со списком владельца проходит.
- [x] `check:deferred-work` и `check:sprint-status` зелёные после закрытия 8.1.

## Implementation Notes

Реализовано 2026-12-15, решения исполнителя:

- Реестр `packages/migrate-wp/src/cli/registry.ts` (`COMMANDS` `as const`, `OPTION_DESCRIPTIONS`,
  `cliSurface`); `run.ts` собирает `COMMANDS` с раннерами по `Record<CommandName, Runner>`, так что
  подкоманда без раннера не компилируется. Вывод `--help` не менялся.
- `scripts/lib/api-surface.ts`: `ApiPackage` (`CORE_API`, `MIGRATE_WP_API`, `API_PACKAGES`), флаг
  `--migrate-wp-snapshot-dir` рядом с `--snapshot-dir`; дрейф migrate-wp подписан `migrate-wp cli:`.
  В `check:api-breaking` изменения обоих пакетов идут одним списком в общие CHANGELOG/`UPGRADING.md`.
- `unreleasedCoreErrors` → `unreleasedPackageErrors(label, …)`, новое `sharedVersionErrors`; правила
  поставляемых файлов и равенства версий касаются пакетов без `private`. Пакет без версии на merge base
  (migrate-wp против нынешнего `origin/main`) считается новым, как ядро раньше, поэтому до цепочки
  релиза `check:api-breaking` называет migrate-wp через расхождение версий (`0.7.6` против `0.0.0`).
- Шаг `release:check` «core version» переименован в «package versions» (`packageVersionErrors`).
- Справка: `commandsPage` общий для обеих страниц; `migrate-wp-cli.md` без относительной ссылки на
  руководство (тест скриптов документации пишет справку в пустой каталог пакета).
- Packed: migrate-wp ставится в отдельный `migration-site/` рядом с `site/` (манифест демо плюс
  tarball migrate-wp), чтобы артефакт демо для CI и сайт из `init` не менялись.
- Регрессия «`bin` убран из `files`» не воспроизводима: npm всегда кладёт в tarball файлы поля `bin`,
  packed-шаг прошёл. Вместо неё показан `dist` убран из `files` (ниже).

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind, edge-case, verification-gap), 2026-12-15. edge-case: `[]`; verification-gap:
«No verification gaps found».

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|---|---|---|---|---|
| 1 | blind | `packages/migrate-wp/package.json:3`: публичный пакет `0.0.0` при ядре `0.7.6`, гейты версий не пропустят релиз | false | Так задумано: Never запрещает поднимать версии до цепочки релиза, критерий «`release:check` падает только на ожидаемых версиях» требует этого отказа | reject |
| 2 | blind | `packages/core/docs/migration.md:16`: плейсхолдер `<the core's version>` с апострофом ломает кавычки при копировании | low | Подтверждено; правка прямая (плейсхолдер без апострофа) | patch |
| 3 | blind | `packages/migrate-wp/README.md:131` говорит, что `decisions:*` идут после первого импорта, руководство ставит их до | low | Подтверждено: `content-inventory.ts:79` без sidecar считает, что импорту ничего не принадлежит, команды работают и до импорта; README противоречит руководству | patch |
| 4 | blind | Руководство не даёт форматов и примеров входов (decisions, editorial, aliases, publication-input) | medium | Подтверждено: ни README, ни руководство не описывают схемы этих файлов; пробел был до 8.1d, а форматы перестраивает 8.2 (адаптеры и конфиг миграции) | defer → story 8-2 |
| 5 | blind | `reference/migrate-wp-cli.md:11` не помечает обязательные опции | low | `--help` подкоманды печатает `(required)` (`run.ts:79`), так что владелец видит это при запуске; пометка в справке — новая ветка общего генератора | reject |
| 6 | blind | `registry.ts:124`: снапшот без признака обязательности, перевод опции в обязательные не ловится как breaking | medium | Подтверждено: `cliSurface` пишет только имя и форму опции, `compareList` не видит смены `required` | patch |

## Verification

**Commands:**

- `pnpm check` — expected: все группы зелёные.
- `pnpm build`, `pnpm demo:packed` — expected: оба пакета собраны, packed-шаг migrate-wp печатает
  подкоманды.

Регрессии, которые нужно показать вживую (команда и наблюдённый сбой — сюда):

- Опция удалена из реестра migrate-wp → `check:api-snapshot` красный. Контроль: в `cli.json` ≥ 10
  строк `astrum-scena-migrate-wp <cmd>`.
- Правило поставляемых файлов снято для migrate-wp → тест «README изменён, версия та же» падает.
  Контроль: тест видит `packages/migrate-wp/README.md` в диффе.
- Проверка равенства версий снята → тест расхождения падает.
- Страница справки не генерируется для migrate-wp → тест `check:api-docs` падает. Контроль: на
  странице есть каждая подкоманда реестра.
- `bin` убран из `files` migrate-wp → packed-шаг падает.

Наблюдено (2026-12-15; правка вносилась вживую и откатывалась):

- `pnpm check` — 0 (3530 тестов), `pnpm build` — 0, `pnpm demo:packed` — 0: «astrum-scena-migrate-wp
  from the packed @picasso-ai/astrum-scena-migrate-wp lists its 10 subcommands». `check:identity` в
  `pnpm check` — со списком владельца (12 записей), OK.
- `pnpm release:check` против `origin/main` падает на первом шаге `check:api-breaking`: ядро
  `0.7.6` с изменёнными поставляемыми файлами и «@picasso-ai/astrum-scena@0.7.6,
  @picasso-ai/astrum-scena-migrate-wp@0.0.0» — ожидаемо до `/ver` и `build(core)`.
- `--check` убран из опций `import` в реестре → `check:api-snapshot` 1: «migrate-wp cli: … differs»,
  «astrum-scena-migrate-wp import --check — removed [breaking]». Контроль: в `cli.json` 10 строк
  подкоманд.
- migrate-wp пропущен в правиле поставляемых файлов → падает «fails a change to a shipped file of
  migrate-wp…»; без правки ошибка называет `(README.md)`.
- `sharedVersionErrors([])` вместо списка пакетов → падает «fails published packages whose versions
  differ, naming both».
- `migrateWpCliPage()` убран из `collectReference` → падают «have a page of the reference with every
  subcommand of the registry» и «fails on a stale page of the migrate-wp commands».
- `bin` убран из `files` → packed-шаг migrate-wp проходит (npm пакует `bin` сам); `dist` убран из
  `files` → `assertMigrateWpPacked` падает: «--help exited with 1», `ERR_MODULE_NOT_FOUND …/dist/cli/index.js`.
- Тест «holds the migration section migrate-wp reads its paths from» (`scripts/lib/api-surface.test.ts`,
  добавлен при сверке задач): `reportsDir` переименован в `packages/core/src/config/site-schema.ts` →
  падает «expected [ 'dataDir', 'reportsDirX' ] to deeply equal ArrayContaining…». Контроль: тест
  читает `site.yaml` → `migration.properties` из снапшота источника. `pnpm check` после этого теста
  не перезапускался; файл прошёл prettier и eslint.
- После патчей ревью (проход 1): признак `(required)` убран из `optionLine` → падает «marks a required
  option, so making one required changes its line» («expected […] to include 'astrum-scena-migrate-wp
  normalize --s…'»), правка откачена. Затем `pnpm check` — 0 (3533 теста), `pnpm build` — 0,
  `pnpm demo:packed` — 0 («lists its 10 subcommands»).
