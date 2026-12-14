---
title: '8.1a — публичный API ядра для миграции'
type: 'feature'
created: '2026-12-14'
status: 'done'
baseline_commit: '9c03b4978d818ad23263876782bf59026b6c9e14'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/.cursor/rules/code-style.mdc'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-8-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Пакет migrate-wp (8.1b–d) должен брать загрузчик конфига, схемы и валидацию контента только из
публичного API ядра (критерий 3 истории 8.1). Сейчас всё это внутреннее. Кроме того, пути вывода
миграции зашиты в код как `migration/data` и `docs/migration`, а их нужно брать из конфига сайта
(критерий 6).

**Approach:** Ядро получает новую Node-точку входа `@picasso-ai/astrum-scena/migration`. Это именованные
реэкспорты того, что импортирует миграционная зона эталонного сайта. Точка собирается `tsc` в `dist/`,
как `contact`. В `site.yaml` появляется необязательный раздел `migration:` с путями данных и отчётов.
Решения владельца (2026-12-14): разбиение 8.1 на a–d, а ядро выпускается как `0.8.1` после последней
части, поэтому версия ядра в этой части не меняется.

## Boundaries & Constraints

**Always:**

- Точка входа — `packages/core/src/migration.ts`. В ней только именованные реэкспорты, без логики. Её
  граф импортов работает в обычном Node: без `astro:*`, `.astro`, `import.meta.glob`, `?raw` и
  `process.cwd()`.
- Состав экспорта:
  - Конфиг: `loadSiteSection`, `SITE_CONFIG_PATH`, `Locale`, `SHA256_HEX_PATTERN`, `localizedText`,
    `LocalizedText`.
  - Контент: `loadTaxonomyConfig`, `LEGAL_CONTENT_DIR`, `assertValidRepositoryContent`,
    `serializeMarkdownDocument`, `serializeYamlDocument`.
  - Схемы: `kebabIdSchema`, `sourceLegacyId`, `isoDateSchema`, `partialCapturedAtSchema`,
    `articleSchema`, `pageSchema`, `albumSchemaFor`, `photoSchemaFor`.
  - Целостность контента: `validateContentSnapshot`, `ContentEntry`, `ContentSnapshot`.
  - Legacy-ссылки: `extractLegacyLinks`, `protectLegacyLinks` и их типы.
  - Изображения: `loadReleaseDescriptor`, `ReleaseDescriptor`, `hasSurfaceMedia`.
  - Реестр мастеров: `isLegacyRegistryRow`, `loadMastersRegistry`, `RegistryRow`,
    `LegacyRegistryRow`.
- Над исходным объявлением каждого экспортируемого имени стоит `//`-комментарий, без пустой строки
  между ними, как требует `check:api-docs`.
- Чтение реестра мастеров (`isLegacyRegistryRow`, `loadMastersRegistry`, `parseRegistry`,
  `MASTERS_REGISTRY_PATH`, типы строк) переезжает из `cli/images/masters.ts` в модуль `lib/images/`.
  CLI импортирует его оттуда, а запрет `src/** → cli/` остаётся без исключений.
- Раздел `migration:` в `siteSchema`:
  - Он `.optional()` и строгий.
  - Поля `dataDir` (по умолчанию `migration/data`) и `reportsDir` (по умолчанию `docs/migration`).
    Это POSIX-пути относительно корня сайта: не абсолютные, без сегментов `..`, не равные друг другу.
  - У каждого поля есть `.meta({ description })`.
  - Если раздела нет, его нет и в lock-файле.
- Запись в `CHANGELOG.md` `[Unreleased]` → `### Added` описывает новую точку входа и раздел
  `migration:`. Снапшоты API и `packages/core/docs/reference/*` регенерированы.

**Never:**

- Не экспортировать хелперы managed-note-региона и свежести перевода: миграционный код их не
  импортирует. Не экспортировать ничего сверх списка выше.
- Не добавлять `migration.closed`: это история 8.3.
- Не менять версию ядра, `UPGRADING.md` и бейджи.
- Не создавать `packages/migrate-wp` и ничего туда не переносить: это 8.1b.
- Не трогать эталонный сайт.
- Не добавлять раздел `migration:` в `demo/site.yaml`.
- Не глушить ошибки линтера и типов.

## I/O & Edge-Case Matrix

| Сценарий | Вход | Ожидаемо | Ошибка |
|---|---|---|---|
| Раздела нет | `site.yaml` без `migration` | В lock-файле нет `migration`, `loadSiteSection(root, 'migration')` → `undefined` | — |
| Пустой раздел | `migration: {}` | lock содержит `dataDir: migration/data`, `reportsDir: docs/migration` | — |
| Свои пути | `dataDir: data/wp`, `reportsDir: reports/wp` | Значения попадают в lock как заданы | — |
| Абсолютный путь или `..` | `dataDir: /tmp/x` или `../x` | Отказ валидации | Ошибка схемы называет поле |
| Одинаковые пути | `dataDir` = `reportsDir` | Отказ валидации | Ошибка схемы называет раздел |
| Лишний ключ | `migration: { closed: true }` | Отказ (strict) | Ошибка схемы называет ключ |
| Импорт в Node | `node` импортирует `@picasso-ai/astrum-scena/migration` из собранного `dist/` | Модуль загружается, имена из списка — функции и значения | — |

</frozen-after-approval>

## Code Map

Все пути ниже — внутри `packages/core/`, кроме корневых `eslint.config.mjs` и `CHANGELOG.md`.

- `src/contact.ts` — образец тонкой Node-точки входа с реэкспортами.
- `tsconfig.build.json` — список `files` для `tsc`: сюда добавляется `src/migration.ts`.
- `package.json` `exports` — добавляется
  `"./migration": { "types": "./dist/migration.d.ts", "default": "./dist/migration.js" }`.
- `src/entry-points.ts` `ENTRY_POINT_DESCRIPTIONS` — нужен ключ `./migration`. Если ключа нет или
  есть лишний, падает `check:api-docs`.
- `src/eslint.ts:100` `deepImportRules()` читает разрешённые точки входа из `package.json`, менять
  его не нужно.
- Символы и строки:
  - `config/loader.ts:30` `loadSiteSection(root, key, lockPath?)` читает `site.lock.yaml`, а не
    `site.yaml`. Значения по умолчанию в lock заполняет `config resolve`.
  - `config/lock.ts:26` `SITE_CONFIG_PATH`.
  - `config/locale-schema.ts:9` `Locale`.
  - `config/sha256-schema.ts:4` `SHA256_HEX_PATTERN`.
  - `config/localized-text.ts:8,34` `LocalizedText` и `localizedText`.
  - `lib/content/files.ts`: `:50`, `:58`, `:209`, `:303`, `:351`.
  - `lib/content/schemas.ts`: `:27`, `:31`, `:52`, `:116`, `:239`, `:347`, `:450`, `:466`.
  - `lib/content/integrity.ts:249`, `lib/content/model.ts:13,18`.
  - `lib/content/legacy-links.ts`: функции `:319` и `:342`, типы `:4–37`.
  - `lib/images/release.ts:59,113`. `loadReleaseDescriptor` возвращает `{ descriptor, raw }`.
  - `lib/portfolio/surface.ts:50`.
  - `cli/images/masters.ts:16,46–57` — переносимый реестр.
- Объявления без `//`-комментария сверху, их нужно описать:
  - конфиг и контент: `SITE_CONFIG_PATH`, `serializeYamlDocument`, `serializeMarkdownDocument`,
    `loadTaxonomyConfig`, `assertValidRepositoryContent`;
  - схемы: `kebabIdSchema`, `sourceLegacyId`, `photoSchemaFor`, `articleSchema`;
  - модель и ссылки: `ContentEntry`, `ContentSnapshot`, `extractLegacyLinks`, `protectLegacyLinks`;
  - изображения и реестр: `ReleaseDescriptor`, `hasSurfaceMedia`, `isLegacyRegistryRow`,
    `loadMastersRegistry`.
- `src/config/site-schema.ts`:
  - `siteSchema` (`:950`) строгий на всех уровнях.
  - Образец необязательного раздела — `drafts` (`:918–934`).
  - Образец полей с `default` и `meta` — `theme` (`:964–1000`).
  - Тесты схемы лежат рядом. Найди существующий `site-schema*.test.ts` и пиши в его стиле.
- `eslint.config.mjs`:
  - `boundaries(CORE/**, [scriptsImport, cliImport])` (`:335`) запрещает `src/**` импортировать
    `cli/`. Поэтому реестр и переезжает.
  - `ADAPTERS` (`:142`): новый модуль реестра читает fs, значит, он адаптер, и его нужно добавить в
    список. `COMPUTATIONS` (`:162`) не должны его импортировать.
- `scripts/lib/api-surface.ts`:
  - `extractExports` (`:536`) пишет в `exports.json` полный тип каждого имени.
  - `SITE_FILE_SCHEMAS` (`:131`) включает `siteSchema` и `siteLockSchema`, поэтому меняются обе
    записи в `site-files.json`.
  - Регенерация: снапшот-скрипт из `package.json` (`api:snapshot` или похожий) и
    `pnpm docs:reference`.
- `CHANGELOG.md:8` — раздел `[Unreleased]` пуст. Образец формулировки — пункт про
  `@picasso-ai/astrum-scena/contact` (около `:176`).

## Tasks & Acceptance

**Execution:**

- [x] `packages/core/src/lib/images/masters-registry.ts` (имя на твой выбор, в `lib/images/`) —
  перенести чтение реестра мастеров из `cli/images/masters.ts`. Импорты в CLI обновить. Модуль
  добавить в `ADAPTERS` в `eslint.config.mjs`. Так `src/migration.ts` сможет экспортировать реестр, не
  нарушая границу `cli/`.
- [x] `packages/core/src/config/site-schema.ts` — добавить раздел `migration` по правилам Always.
  Добавить тесты схемы на все строки матрицы, кроме «Импорт в Node».
- [x] `packages/core/src/migration.ts`, `tsconfig.build.json`, `package.json` `exports`,
  `src/entry-points.ts` — завести новую точку входа. Добавить недостающие `//`-комментарии над
  исходными объявлениями.
- [x] Тест строки «Импорт в Node». Ядро собирается, потом отдельный процесс `node` (не Vite и не
  vitest-трансформ) импортирует `dist/migration.js` или specifier пакета и проверяет, что имена из
  списка определены. Можно опереться на существующий тест или скрипт, который так же проверяет `dist`
  CLI или `contact`, если он есть. Тест должен идти в `pnpm check` или CI.
- [x] Тест `loadSiteSection(root, 'migration')` на временном lock-файле: раздела нет → `undefined`,
  раздел `{}` после resolve → значения по умолчанию.
- [x] `CHANGELOG.md` — запись в `[Unreleased]` → `### Added`. Снапшоты `packages/core/api-snapshot/`
  и `packages/core/docs/reference/` регенерированы.

**Acceptance Criteria:**

- [x] `pnpm check` и `pnpm build` зелёные.
- [x] `exports.json` содержит ключ `./migration` ровно с именами из списка Always.
- [x] `site-files.json` и `docs/reference/site-yaml.md` описывают `migration.dataDir` и
  `migration.reportsDir` с описаниями и значениями по умолчанию.
- [x] В `packages/core/src` нет импорта `cli/` вне `src/cli`. Это охраняет существующее правило
  `boundaries`, проверь, что оно не ослаблено.
- [x] Версия в `packages/core/package.json`, `UPGRADING.md` и бейджи не изменены.

## Implementation Notes

- Реестр мастеров переехал в `lib/images/masters-registry.ts` (адаптер, добавлен в `ADAPTERS`). Вместе с
  ним в `lib/images/jsonl.ts` переехал чистый парсер `jsonl.ts`, который реестр импортирует: иначе
  `lib/` импортировал бы `cli/`. `jsonl.ts` — вычисление без fs, в `ADAPTERS` и `COMPUTATIONS` не
  добавлен. Тест `cli/images/jsonl.test.ts` остался в CLI, потому что проверяет и журнал публикаций.
- Пути `migration.*` проверяет одна refine-проверка: путь делится по `/`, и ни один сегмент не пустой,
  не `.` и не `..`. Это отвергает абсолютный путь, `..`, хвостовой `/` и `./`, поэтому равенство строк
  означает равенство каталогов. Ошибка равенства ставится на путь `migration`.
- `scripts/site-yaml-readers.test.ts` разрешает `src/migration.ts`: точка входа реэкспортирует
  `SITE_CONFIG_PATH` по списку Always. `scripts/lib/api-surface.test.ts` знает новую точку входа.
  `lock.test.ts` исключает `migration` из ключей по умолчанию, как `drafts`.
- `pnpm check:api-breaking --base origin/main` падает: изменены поставляемые файлы ядра, а версия
  осталась `0.7.6`. Это ожидаемо по решению владельца (ядро выпускается как `0.8.1` после 8.1d), но CI
  упадёт на PR, который несёт только эту часть.

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind, edge-case, verification-gap), 2026-12-14.

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|---|---|---|---|---|
| 1 | blind, edge | `site-schema.ts:940`: обратные слэши и `C:\` пропускаются, на Windows путь может выйти за корень | low | Реально только на Windows. Ядро работает на macOS и Linux (`engines`, CI в Linux-образе), а там `C:\x` — одно имя каталога внутри корня. Исправление — новая проверка, на практике не встречается | reject |
| 2 | blind, edge | `site-schema.ts:940`: символ NUL проходит схему и падает позже в fs | low | Чтобы NUL оказался в `site.yaml`, автор должен вписать его специально. Fs всё равно упадёт с ошибкой. Исправление — новая проверка | reject |
| 3 | blind | `site-schema.ts:959`: регистр и симлинки обходят проверку «разные каталоги» | low | На регистронезависимой macOS `Migration/data` и `migration/data` — один каталог. Но автору незачем писать один путь в двух регистрах. Исправление — разрешение путей на fs внутри схемы | reject |
| 4 | blind | `site-yaml.md:135`: правила путей не описаны | low | Описания `dataDir` и `reportsDir` не называют ограничения, автор узнаёт их только из ошибки. Исправление — правка текста `.meta` | patch |
| 5 | blind | `files.ts:356`: комментарий обещает все ошибки, а функция бросает на первой категории | low | Подтверждено: `files.ts:366–380` бросает по очереди на ошибках legal, markup и integrity. Комментарий добавлен в этом изменении | patch |
| 6 | blind | `exports.md:86`: описание `loadSiteSection` не говорит о lock | false | Комментарий `loader.ts:30` прямо говорит «a section of the whole lock». Значения по умолчанию в lock записывает `config resolve` | reject |
| 7 | blind | `exports.md:122`: `hasSurfaceMedia` ссылается на неэкспортированные `ManifestV3` и `PortfolioSurface` | false | Единственный вызывающий в эталонной миграции (`image-coverage.ts:13–16`) передаёт `descriptor.manifest` из экспортированного `ReleaseDescriptor` и строковые литералы поверхностей. Типы выводятся без называния | reject |
| 8 | blind | `migration.test.ts:29`: имена сверяются с исходником, удаление имени из обоих пройдёт | false | Список имён охраняет `check:api-snapshot`: `compareExports` в `scripts/lib/api-surface.ts:1015` считает удалённое имя breaking, `exports.json` содержит ключ `./migration` | reject |
| 9 | blind | `migration.test.ts:30`: проверены виды только трёх экспортов | false | Типы всех экспортов зафиксированы в `exports.json` полным объявлением (`extractExports`, `api-surface.ts:536`) и сверяются `check:api-snapshot` | reject |
| 10 | blind, vgap | Тест импортирует пакет из workspace, а не из упакованного tarball | false | В `files` ядра входит весь `dist/`, так что в пакет попадает любой модуль, собранный `tsc`. Упакованное демо уже запускает CLI из tarball, а граф CLI содержит те же модули (`masters-registry`, `files`, `schemas`). Цели экспорта проверяет `build-demo-from-pack.ts:240,315` | reject |
| 11 | blind | `check:api-breaking` красный без бампа версии | false | Решение владельца в frozen Intent: ядро выпускается как `0.8.1` после 8.1d, версия в этой части не меняется | reject |
| 12 | vgap | Свои пути `migration` не проверены через resolve и lock | low | Подтверждено: `loader.test.ts:266` проверяет только отсутствие раздела и значения по умолчанию | patch |

## Design Notes

Раздел `migration` — `.optional()` без `prefault`. Поэтому сайт, который никогда не мигрировал, не
получает раздел в lock-файле, а lock демо не меняется. `migration.closed` для 8.3 ляжет в этот же
раздел. Реестр мастеров переезжает в `lib/`, а не получает исключение из `boundaries`: правило «ядро
вне CLI не зависит от CLI» остаётся без дыр.

## Verification

**Commands:**

- `pnpm check` — expected: все группы зелёные, включая `api-snapshot`, `api-docs`, `lint` и `test`.
- `pnpm build` — expected: ядро и демо собираются, в `packages/core/dist/` есть `migration.js` и
  `migration.d.ts`.

У каждого нового теста в этом разделе указаны регрессия, которую он ловит, и позитивный контроль.
Регрессию нужно один раз показать вживую: внести поломку, увидеть красный тест, откатить ровно эту
правку. Команду и наблюдённый сбой запиши сюда.

- Тест Node-импорта.
  - Регрессия: в граф `src/migration.ts` попал импорт `astro:content`, или точка входа пропала из
    `tsconfig.build.json`.
  - Позитивный контроль: процесс `node` вернул список имён, и `loadSiteSection` в нём — функция.
- Тесты схемы `migration`.
  - Регрессия: убрали проверку `..` или равенства путей, или раздел получил `prefault`.
  - Позитивный контроль: валидный раздел `{}` даёт значения по умолчанию.

**Наблюдённые регрессии (2026-12-14):**

- Node-импорт, граф: в `lib/portfolio/surface.ts` временно добавлен `import 'astro:content'`, затем
  `pnpm --filter @picasso-ai/astrum-scena build` и `npx vitest run packages/core/src/migration.test.ts`.
  Тест красный: `ERR_UNSUPPORTED_ESM_URL_SCHEME ... Received protocol 'astro:'`. Правка откачена.
- Node-импорт, сборка: `src/migration.ts` временно убран из `tsconfig.build.json`, ядро пересобрано. Тест
  красный: `build the core: expected false to be true`. Правка откачена.
- Схема, `..`: из refine убран сегмент `..`. Тест `site.test.ts -t migration` красный на `../x` и
  `data/../x`. Правка откачена.
- Схема, равенство: проверка равенства отключена. Красный тест `rejects the same directory for data and
  reports, naming the section`. Правка откачена.
- Схема, `prefault`: `.optional()` заменён на `.prefault({})`, lock демо перерезолвлен. Красные тесты
  `stays out of a config that does not write it` (`site.test.ts`) и `locks migration only for a site that
  writes it` (`loader.test.ts`). Без перерезолва lock демо падает сам vitest config:
  `site.migration: missing`. Правка и lock демо откачены.
- Позитивный контроль: процесс `node` вернул все рантайм-имена точки входа, `loadSiteSection` —
  `function`; `migration: {}` даёт `migration/data` и `docs/migration`.
