---
title: '8.1b — пакет migrate-wp и разбор WordPress'
type: 'feature'
created: '2026-12-14'
status: 'done'
baseline_commit: '3733befb5bf50c3a8de06d0ef2a692477bc0043a'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/.cursor/rules/code-style.mdc'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-8-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** На месте пакета migrate-wp лежит только README-заглушка, а разбор WordPress живёт в
миграционной зоне эталонного сайта и годится только для него. Части 8.1c–d (импортёр, снапшоты, релиз)
нужен готовый пакет: сборка, `bin`, тесты в `pnpm check` и синтетический WP-дамп.

**Approach:** Завести `packages/migrate-wp` как workspace-пакет `@picasso-ai/astrum-scena-migrate-wp`.
Перенести в него из эталона `lib/wordpress/*` (mysql-dump, php-serialize, normalize, image-match),
`lib/qtranslate.ts`, `lib/legacy-corpus.ts` и скрипт `normalize-wordpress` как подкоманду `normalize`
единственного `bin`. Тесты перевести на синтетический дамп. Знание сайта в логике (языки ru/en,
`wpmf-category`, корни `portfolio`/`articles`) переносится как есть, его вынесет 8.2. Ядро не меняется.

Решения владельца (2026-12-14): спека не делится, несмотря на размер; `normalize` перестаёт писать
репрезентативную фикстуру, а судьбу режима фикстуры решает 8.1c (критерий 10 истории 8.1).

## Boundaries & Constraints

**Always:**

- Манифест: `"private": true` и версия `0.0.0` до 8.1d. `release.ts` пропускает tarball приватного
  пакета, поэтому пакет не опубликуется раньше времени. `type: module`, `engines.node >=24`.
- Зависимости:
  - `@picasso-ai/astrum-scena`, `astro` и `prettier` — peer; ядро ещё и devDependency `workspace:*`.
  - `sharp` — dependency, версия как у ядра.
  - zod импортируется как `astro/zod`, как в ядре.
- Сборка: `tsc` собирает `src/` в `dist/`, тесты в сборку не входят. `bin/astrum-scena-migrate-wp.js` —
  закоммиченный лаунчер, как у ядра, он импортирует `../dist/cli/index.js`. В `files` только `bin`,
  `dist`, `README.md`, `LICENSE`.
- CLI устроен по образцу ядра: реестр подкоманд, `runCli(argv, context)` с `cwd`, `out`, `err`, код
  выхода. Сообщения на английском. Неизвестная подкоманда или `--help` печатают список подкоманд.
- `normalize`:
  - Принимает `--root` (по умолчанию cwd), `--sql-zip`, `--wxr` и необязательные `--uploads`,
    `--reconciliation`, `--bootstrap`.
  - Каталог данных — `<migration.dataDir>/legacy`, отчёты — в `<migration.reportsDir>`. Оба пути
    читаются через `loadSiteSection(root, 'migration')` из `@picasso-ai/astrum-scena/migration`.
  - Если раздела нет, команда падает и называет раздел `migration:` в `site.yaml` и
    `astrum-scena config resolve`.
  - Защита `--bootstrap` из ADR-0011 сохраняется.
  - Отчёты называются `wordpress-inventory.md` и `wordpress-quality-report.md`, без этапов «S6/S7».
    Текст отчётов остаётся русским: это документы сайта.
- `loadNormalizedCorpus(directory)` принимает каталог `normalized/` и больше не вшивает путь. Тип
  выборки корпуса (`NormalizedCorpus`, бывший `RepresentativeFixture`) объявлен в `legacy-corpus.ts`,
  а не в импортёре.
- Синтетический дамп лежит в `packages/migrate-wp/src/__fixtures__/wordpress/`: `mysql.sql` и
  `export.xml` (WXR), текстом. Zip тест собирает сам во временном каталоге. Дамп содержит:
  - корни `portfolio` и `articles`, альбом с галереей и вложениями, статью и запись `post`;
  - вложения с PHP-сериализованными `_wp_attachment_metadata`;
  - qTranslate-поля, в том числе с пропавшим EN-блоком;
  - галерею со ссылкой на несуществующее вложение;
  - термины `category`, `wpmf-category`, `post_tag`, `location`.

  Все имена, слаги, домены (`example.test`) и ID выдуманы. Дамп рассчитан и на 8.1c
  (`loadContentInventory`).
- Тесты пакета входят в `pnpm test` через проект в корневом `vitest.config.ts`. Сборка и проверка типов
  пакета входят в корневые `build` и `typecheck`.
- Граница «рантайм ядра не импортирует migrate-wp» охраняется проверкой в `pnpm check`. Она смотрит,
  что в `packages/core/{src,bin,presets}` нет спецификатора `@picasso-ai/astrum-scena-migrate-wp` и
  что манифест ядра от него не зависит.
- Файлы `packages/migrate-wp/**` в ESLint получают `deepImportRules()` ядра: импортировать можно только
  объявленные точки входа ядра.
- Запись в `CHANGELOG.md` `[Unreleased]` → `### Added`. README пакета заменяет заглушку и описывает
  назначение, `bin` и `normalize`.

**Never:**

- Не менять `packages/core` и его версию, `UPGRADING.md` и бейджи.
- Не переносить `content-fixture.ts` с его реальными WP-ID. `normalize` больше не пишет
  `fixtures/representative.json`.
- Не переносить данные сайта (`migration/data`, errata, decisions, маппинги) и реальный корпус.
- Не переносить импортёр, decisions, translations, errata, publication-input, `masters:*`. Это 8.1c.
- Не трогать эталонный сайт. Не глушить ошибки линтера и типов.

## I/O & Edge-Case Matrix

| Сценарий | Вход | Ожидаемо | Ошибка |
|---|---|---|---|
| Нормализация | Синтетические zip и WXR, сайт с `migration: {}` в lock | JSONL в `migration/data/legacy/normalized/`, `source-manifest.json`, два отчёта в `docs/migration/`; пропавший EN и битая ссылка галереи есть в quality-отчёте | — |
| Свои пути | `dataDir: data/wp`, `reportsDir: reports/wp` | Вывод идёт туда | — |
| Нет раздела | Lock без `migration` | Ничего не записано | Код ≠ 0, сообщение называет `migration:` |
| Корпус есть | Повторный запуск без `--bootstrap` | Файлы не изменены | Код ≠ 0, отказ по ADR-0011 |
| Битая строка корпуса | JSONL с невалидной строкой | — | Ошибка перечисляет все плохие строки с номерами |
| Неизвестная подкоманда | `astrum-scena-migrate-wp foo` | Список подкоманд в stderr | Код ≠ 0 |
| Запуск собранного `bin` | `node bin/astrum-scena-migrate-wp.js --help` после сборки | Список подкоманд, код 0 | — |

</frozen-after-approval>

## Code Map

Эталон — `$REFERENCE_SITE_ROOT/migration` (только чтение):

- `lib/wordpress/{mysql-dump,php-serialize,normalize,image-match}.ts` и их тесты переносятся как есть.
  `parseSqlZip` вызывает `unzip -p <zip> wp-content/mysql.sql`. Image-match нужен `masters:match`
  (8.1c), но лежит в `wordpress/`.
- `lib/qtranslate.ts` и тест — без зависимостей.
- `lib/legacy-corpus.ts`: `NORMALIZED_DIR` вшит (`:166`), тип `RepresentativeFixture` импортируется из
  `importer.ts:184`. Его тест читает реальный корпус и фикстуру; он переписывается на синтетический
  дамп, а тест надмножества фикстуры удаляется.
- `scripts/normalize-wordpress.ts`: `parseOptions`, `assertBootstrapSafe`, `generateReconciliation`
  (sharp) и отчёты. Вывод вшит: `migration/data/legacy` и `docs/migration`. Тест
  `normalize-wordpress.test.ts` проверяет отказ без `--bootstrap`.
- `lib/content-fixture.ts` — реальные WP-ID. Не переносится.

Репо ядра:

- `packages/core/bin/astrum-scena.js`, `packages/core/src/cli/{index,run,registry}.ts` — образец bin и
  реестра.
- `packages/core/tsconfig.build.json`, `tsconfig.base.json` — образец сборки.
- `packages/core/src/migration.ts` — источник `loadSiteSection`.
- `vitest.config.ts` (корень) — список `projects`.
- `package.json` (корень) — скрипты `build` и `typecheck`.
- `scripts/check.ts` — группы `pnpm check`. Проверку границы удобно сделать тестом в `scripts/`
  (проект `scripts` в vitest).
- `eslint.config.mjs`:
  - `coreImports = deepImportRules()` (`:197`). Для migrate-wp нужен свой объект правил.
  - `boundaries()` вешает запрет литералов локалей, а в migrate-wp `ru`/`en` пока переносятся как
    есть, поэтому `boundaries()` к пакету не применять.
- `.github/workflows/release.yml:59–67` пакует `./packages/*`. Приватный tarball `release.ts`
  пропускает.
- `pnpm-workspace.yaml` — `packages/*` уже в workspace. Пакет появится после `package.json` и
  `pnpm install`, lockfile обновится.

## Tasks & Acceptance

**Execution:**

- [x] `packages/migrate-wp/{package.json,tsconfig.json,tsconfig.build.json,vitest.config.ts,bin/astrum-scena-migrate-wp.js,LICENSE,README.md}` — каркас пакета по правилам Always. Затем `pnpm install`.
- [x] `packages/migrate-wp/src/{wordpress/*,qtranslate,legacy-corpus}.ts` и тесты — перенос с правками
  Always. Комментарии на английском, без устаревших этапов.
- [x] `packages/migrate-wp/src/cli/{index,run}.ts`, `src/cli/commands/normalize.ts` — CLI и `normalize`.
- [x] `packages/migrate-wp/src/__fixtures__/wordpress/` — синтетический дамп. Тесты на все строки
  матрицы; строку «Запуск собранного `bin`» проверяет отдельный процесс `node` на собранном `dist/`.
- [x] `vitest.config.ts`, корневой `package.json`, `eslint.config.mjs` — подключить тесты, сборку,
  проверку типов и ESLint-правило.
- [x] `scripts/migrate-wp-boundary.test.ts` — проверка границы ядра.
- [x] `CHANGELOG.md` — запись `[Unreleased]`.

**Acceptance Criteria:**

- [x] `pnpm check` и `pnpm build` зелёные; `packages/migrate-wp/dist/cli/index.js` собран.
- [x] `pnpm check:identity` с локальным списком владельца проходит, `packages/migrate-wp` в него входит.
- [x] В `packages/migrate-wp` нет реальных WP-ID, слагов и данных сайта (просмотр диффа).
- [x] `git diff --stat packages/core` пуст.

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind, edge-case, verification-gap), 2026-12-14.

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|---|---|---|---|---|
| 1 | blind, edge | `mysql-dump.ts:163`: `INSERT` с другим префиксом таблиц, списком колонок или отступом молча пропускается, корпус может выйти пустым | medium | Подтверждено: регэксп `^INSERT INTO \`([^\`]+)\`\s+VALUES` и `supportedTables` знают только `wp_*`. Код перенесён как есть, на сайте №1 префикс `wp_`; другие источники — тема адаптеров | defer → 8.2 |
| 2 | blind, edge | `mysql-dump.ts:184`: два `INSERT` в одной строке | low | mysqldump пишет каждый `INSERT … ;` отдельной строкой, а после завершённой строки парсер начинает новый оператор на `\n` (`mysql-dump.ts:199–205`). Исправление — переписать токенизатор операторов | reject |
| 3 | blind, edge | `mysql-dump.ts:211`: обрезанный дамп заканчивается внутри `INSERT`, а разбор проходит без ошибки | medium | Подтверждено: в конце потока `mode`/`rowParser.complete` не проверяются. Перенесено как есть; «ничего не теряя молча» — критерий 8.2 | defer → 8.2 |
| 4 | blind | `normalize.ts:437`: при `--bootstrap` корпус перезаписывается до отчётов, и сбой оставит частичный корпус | false | `--bootstrap` по ADR-0011 — явный отказ владельца от текущего корпуса (`assertBootstrapSafe`), а сырые экспорты остаются источником для повторного запуска | reject |
| 5 | blind, edge | `normalize.ts:397`: повторная сверка перезаписывает `master-map.csv` | low | CSV — шаблон со статусом `pending`. Найденные мастера кладутся в `masters-found/wp-NNNNNN/` (README сверки), а эти папки `generateReconciliation` не очищает. Исправление — новая защита от перезаписи | reject |
| 6 | blind | `normalize.ts:217`: часть категорий quality-отчёта — только счётчики без ID | low | Так в эталоне: отчёт обзорный, а сущности целиком лежат в JSONL корпуса. Исправление — новые разделы отчёта | reject |
| 7 | blind | `normalize.ts:123`: `decodeXml` раскодирует `&amp;` первым, и `&amp;lt;` становится `<` | low | Подтверждено порядком `replaceAll`. Исправление — прямая перестановка | patch |
| 8 | blind, edge | `qtranslate.ts:73`: блок третьего языка (`[:de]`) попадает в оба языка как нейтральный | medium | Подтверждено: ветка `else target = 'neutral'`. Сайт №1 двуязычный, другие языки — адаптеры языка в 8.2 | defer → 8.2 |
| 9 | blind | `qtranslate.ts:83`: пустой EN-блок (`[:en][:]`) не помечается `enMissing` | medium | Подтверждено: достаточно наличия маркера `hasEn`. Частичные переводы и «ничего не теряя молча» — критерий 8.2 | defer → 8.2 |
| 10 | blind | `normalize.ts:94`: атрибуты шорткода с пробелами вокруг `=` или без кавычек теряются | low | Редактор WordPress сам генерирует `[gallery ids="…"]` в кавычках без пробелов. Исправление — расширить разбор атрибутов | reject |
| 11 | blind, edge | `php-serialize.ts:40`: длина строки не сверяется с границей UTF-8 и синтаксисом скаляров | low | Метаданные пишет `serialize()` WordPress, длины согласованы. Нарушенная структура падает на `expect('";')` и попадает в `unparsedAttachmentMetadata` через `tryUnserializePhp`. Исправление — новые проверки | reject |
| 12 | edge | `normalize.ts:422`: WXR не валидируется против SQL | low | WXR даёт только необязательные постоянные ссылки (`extractWxrLinks`). Без них `normalizeWordPress` берёт GUID, остальные данные идут из SQL. Исправление — новая валидация | reject |
| 13 | edge | `normalize.ts:263`: путь вложения с `..` выходит за `--uploads` | low | Пути приходят из собственного экспорта владельца, а файл только читается для превью. Исправление — новая защита | reject |
| 14 | edge | `normalize.ts(wordpress):130`: ключ termmeta `constructor` читает унаследованное свойство `{}`, и spread падает | low | Подтверждено: `values[key] ?? []` возвращает функцию. Исправление — прямая замена на объект без прототипа | patch |
| 15 | edge | `image-match.ts:60`: пустые сигнатуры дают `NaN` | false | `createImageSignature` строится из пикселей кадра фиксированного размера (`image-match.ts:13`), пустого массива вызывающий (`masters:match`, 8.1c) не передаёт | reject |
| 16 | vgap | Постоянные ссылки WXR в записанном корпусе не проверены | — | Пробел проверки, принят как подан | patch |
| 17 | vgap | Содержимое `source-manifest.json` не проверено | — | Пробел проверки, принят как подан | patch |

## Design Notes

Пути берутся из `migration:` уже здесь. Критерий 6 формально у 8.1c, но новая команда с вшитым
`migration/data` противоречила бы ему, а API для чтения пути уже есть в 8.1a. `normalize` без раздела
падает, а не берёт значения по умолчанию: миграция — явная фаза сайта (8.3).

## Verification

**Commands:**

- `pnpm check` — expected: все группы зелёные, тесты migrate-wp идут в проекте vitest.
- `pnpm build` — expected: ядро, migrate-wp и демо собраны.

Для каждой проверки ниже регрессию нужно один раз показать вживую. Команду и наблюдённый сбой
записать сюда.

- Тест `normalize` на дампе.
  - Регрессия: путь вывода снова вшит, или пропавший EN не попадает в отчёт.
  - Позитивный контроль: в JSONL альбомов ≥ 1 строки, отчёт перечисляет синтетический ID.
- Тест собранного `bin`.
  - Регрессия: `src/cli/index.ts` выпал из сборки, или лаунчер указывает не туда.
  - Позитивный контроль: stdout содержит `normalize`.
- Проверка границы.
  - Регрессия: в файл `packages/core/src` добавлен импорт migrate-wp.
  - Позитивный контроль: проверка просмотрела больше 0 файлов ядра.
- ESLint-правило.
  - Регрессия: импорт `@picasso-ai/astrum-scena/src/...` из migrate-wp проходит линт.
  - Позитивный контроль: `eslint` на временном файле с таким импортом выдаёт ошибку.

**Наблюдённые регрессии (2026-12-14):**

- Тест `normalize`: в `migrationPaths` вывод вшит как `path.join(root, 'migration/data', LEGACY_DIR)` →
  `vitest run src/cli/commands/normalize.test.ts` падает на «writes to the paths the `migration`
  section names». Список отсутствующих переводов в quality-отчёте заменён на «Не обнаружены.» →
  падают два теста, ждущие `` `wp:album:1011` ``. Позитивный контроль: `albums.jsonl` не пуст, отчёт
  перечисляет `wp:album:1011` и `1199`.
- Тест собранного `bin`: лаунчер указывает на `../dist/cli/run.js` → оба теста запуска падают;
  `dist/cli/index.js` убран из сборки → падают все три. Позитивный контроль: stdout `--help`
  содержит `normalize`.
- Проверка границы: в `packages/core/src/migration.ts` дописан
  `export type { CliEnv } from '@picasso-ai/astrum-scena-migrate-wp'` → тест падает с
  `["src/migration.ts"]`. Позитивный контроль: `scanned > 0`, плюс тест на временном дереве с
  импортом и peer-зависимостью.
- ESLint-правило: с объектом для `packages/migrate-wp/**`, переведённым на несуществующий путь,
  `eslint` на временном `packages/migrate-wp/src/deep-import-probe.ts` с импортом
  `@picasso-ai/astrum-scena/src/config/loader.ts` выходит с кодом 0; с правилом — ошибка
  `no-restricted-imports`, код 1.
