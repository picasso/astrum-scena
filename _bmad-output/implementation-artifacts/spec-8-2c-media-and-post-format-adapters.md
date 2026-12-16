---
title: '8.2c — migrate-wp: адаптеры медиатеки (zu-media, WP Media Folder) и форматов записей'
type: 'feature'
created: '2026-12-16'
status: 'done'
baseline_commit: '424d652a220d6a477486c94643cca0dd515d9579'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/.cursor/rules/code-style.mdc'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-8-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** migrate-wp знает медиатеку только одного вида: папки — термины одной таксономии из
`mediaFolders.taxonomy`, ссылка галереи на папку — атрибут `albums=` темы zu, приватная папка — по
шаблону имени. Нынешний zu-media хранит папки в `zumedia-folders`, приватность — в termmeta `lock`,
а галерея темы ссылается на папку через `ids="folder:N"` и `randset=N`; WP Media Folder (сайты №2 и
№3) — `wpmf-category` и `[gallery wpmf_folder_id="…"]`. Формат записи (`post_format`) не читается
вовсе: ~30 видеозаписей сайта №2 (встраивания vzaar, титры) стали бы обычными статьями, а iframe и
шорткоды встраиваний молча вырезаются импортёром.

**Approach:** Конфиг `source.yaml` выбирает адаптер медиатеки (`zu-media` или `wp-media-folder`),
который знает таксономию папок по умолчанию, правило приватности и синтаксис ссылок галереи на
папку, и задаёт обращение с форматами записей. Нормализация хранит формат записи в корпусе; импорт
сообщает в отчётах о каждой неизвестной ссылке на папку, пропавшем медиа, неизвестном формате и
вырезанном встраивании.

**Решения владельца (2026-12-16):**

1. Запись формата `video` импортируется статьёй: URL встраивания остаётся в теле ссылкой, отчёт
   импорта перечисляет каждое видео (`review`); видеоблок ядра — BK06, не 8.2c.
2. Формат записи, которого нет в `postFormats` конфига, — ошибка до импорта с ID записи и форматом;
   владелец называет каждый формат источника: `article` или `skip` (`skip` — запись перечислена в
   отчёте как пропущенная). `standard` всегда `article`.
3. Таксономия папок — по умолчанию из адаптера (`zu-media` → `zumedia-folders`,
   `wp-media-folder` → `wpmf-category`), `media.taxonomy` её перекрывает; имена таксономий плагинов
   живут только в модуле адаптера, тест литералов разрешает их там одном. Конфиг сайта №1:
   `adapter: zu-media`, `taxonomy: wpmf-category` (дамп снят до конверсии zu-media).

## Boundaries & Constraints

**Always:**

- Схема строгая, как в 8.2b; ключ, которого нет, выключает функцию, а не угадывает сайт №1.
- Членство в папке — строки `wp_term_relationships` таксономии папок, иерархия — `parent`; у обоих
  плагинов корневого термина нет.
- zu-media: папка приватна, если её termmeta `lock` истинна; дочерние папки наследуют приватность
  только при `inheritPrivacy: true` в конфиге. `privatePattern` по имени остаётся для обоих адаптеров.
- Ссылки галереи на папку: `albums=`, `ids="folder:N"`, `randset=N` (zu) и `wpmf_folder_id=` (WPMF)
  разбираются всегда и ведут в таксономию папок адаптера; `randset=true` (все папки) отмечается в
  отчёте как динамическая галерея, а не раскрывается.
- Папка галереи, которой нет в таксономии, — в quality-отчёте (`brokenGalleryFolderIds`), рядом с
  `brokenGalleryAttachmentIds`; оба списка видит и отчёт импорта.
- Формат записи — слаг термина `post_format` без префикса `post-format-`; у записи без термина —
  `standard`. Формат хранится в корпусе (`format`) у статей.
- Встраивание (`<iframe>`, `[embed]…[/embed]`, `[video …]`, строка с голым URL) в теле, которое
  импортёр вырезает, попадает в отчёт импорта отдельной строкой `drop` с ID документа и URL.
- Тесты — на синтетических дампах: zu-media (`zumedia-folders`, `lock`, `ids="folder:N"`), WP Media
  Folder (`wpmf-category`, `wpmf_folder_id`), запись формата `video` и запись неизвестного формата;
  в дампах есть пропавшее медиа и битая папка. Ни одного реального слага, ID или домена.
- Схема конфига — в снапшоте migrate-wp, README и `packages/core/docs/migration.md` с примером.

**Never:**

- Не менять ядро (`packages/core/src`): видеоблока и поля видео в схемах ядра нет и не будет в 8.2c.
- Не закрывать пробелы 8.2d (все галереи альбома, `restore` About, инлайн-изображения, латинское
  EN-тело) — разбор нескольких галерей уже есть в нормализации, их сборку в альбом не трогать.
- Не читать данные плагинов, которых импорт не использует (цвет папки, `wpmf_size`, сортировку).
- Не выпускать версию ядра или migrate-wp: выпуск — веткой истории после 8.2e.

## I/O & Edge-Case Matrix

| Сценарий | Вход | Ожидаемый результат | Ошибка |
|----------|------|---------------------|--------|
| zu-media, папка | `[gallery ids="folder:7"]`, фото в `zumedia-folders` 7 | фото в альбоме | — |
| zu-media, приватная | папка 7 с termmeta `lock=1` | её фото `unlisted` | — |
| WPMF, папка | `[gallery wpmf_folder_id="4,5"]` | фото обеих папок в альбоме | — |
| Сайт №1 | `albums="6"`, `taxonomy: wpmf-category`, `privatePattern` | кандидат как сейчас | — |
| Битая папка | `ids="folder:99"`, термина нет | `brokenGalleryFolderIds: [99]` | — |
| Пропавшее медиа | `ids="383"`, вложения нет | `brokenGalleryAttachmentIds: [383]` | — |
| Формат `video` | термин `post-format-video`, `postFormats: {video: article}`, `[embed]URL[/embed]` | статья, URL ссылкой в теле, строка `review` в отчёте | — |
| Неизвестный формат | `post-format-chat`, не в конфиге | — | `Error` с ID записи и форматом до импорта |
| Формат `skip` | `postFormats: {aside: skip}` | записи нет в кандидате, она в отчёте как пропущенная | — |
| Встраивание | `<iframe src="https://video.example/1">` в статье | строка `drop` в отчёте с URL | — |

</frozen-after-approval>

## Code Map

- `packages/migrate-wp/src/source-config-schema.ts:61-69` -- `mediaFolders` → `media` (`adapter`,
  `taxonomy?`, `privatePattern?`, `inheritPrivacy?`); новый ключ форматов записей.
- `packages/migrate-wp/src/source-config.ts:99-113` -- `languageAdapter`, `privateFolderMatcher`:
  образец выбора адаптера по конфигу; приватность по `lock` требует termmeta, она уже в корпусе
  (`LegacyTaxonomy.meta`, `normalize.ts:357`).
- `packages/migrate-wp/src/wordpress/normalize.ts` -- `:102-124` `extractGalleryRefs` (только
  `albums=`, `ids=`, `tag=`); `:170-175` `NormalizeSource` (Pick, расширить); `:183`, `:299-302`,
  `:397` таксономия папок; `:265-271` `postArticles` без терминов (`relations` есть, `:197-213`);
  `:76-90`, `:365-375` quality.
- `packages/migrate-wp/src/legacy-corpus.ts:55-71` -- строгая схема статьи: добавить `format`.
- `packages/migrate-wp/src/full-mapping.ts:230,337` -- `isLegacyPrivate` → правило адаптера.
- `packages/migrate-wp/src/importer.ts` -- `:202-209` `ImportReportItem`; `:255-273`
  `stripNonStructuralMarkup`/`stripPresentation` (шорткоды → пробел, теги → ничего); `:847-855`
  обобщённая строка `sanitize`; `:736-867` `importDocuments`.
- `packages/migrate-wp/src/cli/commands/normalize.ts:195-260` -- quality-отчёт markdown.
- `packages/migrate-wp/src/site-literals.test.ts:7-16,54-77` -- запрещённые литералы.
- Фикстуры: `__fixtures__/wordpress/{mysql.sql,dump.ts,source.yaml}` (`monolingualDump`,
  `writeSite`, `prefixedDump`); `wordpress/normalize.test.ts:19-42` (`post`, `emptyTables`, `source`).
- Не менять: `packages/core`, `wordpress/mysql-dump.ts`, `wordpress/php-serialize.ts`.

## Tasks & Acceptance

**Execution:**

- [x] `source-config-schema.ts`, `source-config.ts` -- ключ `media` с адаптером, ключ форматов
  записей; проверка; удалить `mediaFolders`.
- [x] новый `media.ts` -- адаптеры `zu-media`, `wp-media-folder`: таксономия, приватность папки,
  ссылки галереи на папку.
- [x] `wordpress/normalize.ts`, `legacy-corpus.ts`, `cli/commands/normalize.ts` -- ссылки галереи
  всех синтаксисов, `brokenGalleryFolderIds`, динамические галереи, `format` статьи, quality-отчёт.
- [x] `full-mapping.ts`, `importer.ts` -- приватность из адаптера; форматы записей по конфигу
  (`article` — статья, `skip` — пропуск с отчётом, неизвестный — ошибка); URL встраивания `video`
  остаётся ссылкой; строки отчёта о встраиваниях и видео.
- [x] Фикстуры и тесты матрицы; `site-literals.test.ts` -- `wpmf-category`/`zumedia-folders`
  разрешены только в `media.ts`.
- [x] `api-snapshot`, README migrate-wp, `packages/core/docs/migration.md`; `pnpm api:snapshot`,
  `pnpm docs:reference`.

**Acceptance Criteria:**

- [x] Синтетические дампы zu-media и WP Media Folder проходят `normalize` и `content:import:full` до
  кандидата: фото папок попадают в альбомы, приватные — `unlisted`.
- [x] Конфиг в форме сайта №1 даёт прежний кандидат: существующие тесты импортёра зелёные.
- [x] Пропавшее медиа, битая папка, неизвестный формат и вырезанное встраивание перечислены в
  отчётах; тест на каждый случай.
- [x] Тест литералов пакета в `pnpm check` зелёный и ловит имя таксономии плагина вне разрешённого
  места.
- [x] `pnpm check` и `pnpm build` зелёные.

## Implementation Notes

- Сборка альбома из `galleries[0]` не тронута (8.2d): галерея без attachment ID показывает фото своих
  папок (`folderAttachmentIds` в корпусе — по порядку папок, внутри папки по ID); галерея с ID и
  папками даёт альбому только явные ID, как сейчас, — так конфиг сайта №1 сохраняет прежний кандидат.
- `inheritPrivacy` наследует приватность и по `lock`, и по `privatePattern`; `lock` читается только
  адаптером `zu-media` (ложные значения — пусто, `0`, `false`, `no`, `off`).
- `skip` перекрывает решение контракта: статья пропущенного формата не строится, строка `format`/`drop`
  в отчёте; `reconcileFullCandidate` берёт пропущенные из этих строк и считает `skipped`.
- Встраивания: в записи `video` все четыре вида становятся ссылками (`review`); в прочих документах
  `drop` пишется для iframe и `[video]`, чей URL санитизация вырезает; `[embed]URL[/embed]` и строка с
  голым URL оставляют URL текстом и строки не дают.
- Отчёт импорта перечисляет битые вложения, битые папки и динамические галереи по всем элементам
  корпуса (`galleries[i]`, `review`).

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind, edge, verification-gap).

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|------|---------|---------|-------------|---------|
| 1 | blind, edge | `importer.ts:1116` — пропавшее вложение импортируемого альбома обрывает импорт («Unmapped gallery photo») до отчёта импорта | false | обрыв громкий и называет фото; то же поведение было до диффа (`photoIds` = `gallery.attachmentIds`), а `normalize` уже перечислил вложение в `brokenGalleryAttachmentIds` quality-отчёта — ничего не теряется молча | reject |
| 2 | blind, edge | `full-mapping.ts:393` — альбом только с битой папкой или `randset="true"` падает «no gallery» до отчёта импорта | false | ошибка громкая и называет альбом; `normalize` до импорта перечисляет папку в `brokenGalleryFolderIds`, а галерею — в `dynamicGalleries` (`normalize.ts`, quality) | reject |
| 3 | blind | `normalize.ts:27` — галерея с `ids` и папками молча теряет фото папок в альбоме | medium | реально: альбом берёт только `attachmentIds`, когда они есть (решение реализации ради кандидата сайта №1), строки отчёта нет — нарушает «ничего не теряет молча» | patch |
| 4 | blind | `importer.ts:972` — вложение без файла не попадает в отчёт импорта | false | его перечисляет `missingAttachmentFiles` quality-отчёта (`normalize.ts:390-392`), как до диффа | reject |
| 5 | blind, edge | `normalize.ts:119`, `importer.ts:741` — атрибуты без кавычек не читаются (`wpmf_folder_id=4`, `src=…`) | low | реально: синтаксис шорткода WordPress допускает значения без кавычек; исправление — прямая правка регулярного выражения | patch |
| 6 | blind | `importer.ts:752` — `[video]URL[/video]` без атрибута не даёт ни ссылки, ни строки `drop` | low | реально: тело парного шорткода не захватывается; исправление — одна группа в шаблоне | patch |
| 7 | blind, edge | `importer.ts:765` — у `[video]` с несколькими источниками в отчёт попадает только первый URL | low | альтернативные кодировки одного ролика; первый URL в отчёте, так что встраивание не теряется молча; исправление — список URL на встраивание, новая ветка | reject |
| 8 | blind | `importer.ts:864` — встраивания в теле альбома не проверяются | low | тело альбома сводится к тексту отдельным путём; iframe в альбоме источников не встречался (`albums.jsonl` эталона без `<iframe`/`[embed`/`[video`); исправление — новый путь для альбомов | reject |
| 9 | blind | `full-mapping.ts:130` — `postFormats[format]` читает унаследованные свойства (`constructor`) | low | реально: `z.record` даёт обычный объект; исправление — `Object.hasOwn` | patch |
| 10 | vgap | нет теста iframe в записи `video` | — | gap-находка слоя, принята как подана | patch |

## Design Notes

```yaml
media: { adapter: zu-media, taxonomy: wpmf-category, privatePattern: _private }  # сайт №1
media: { adapter: wp-media-folder }                                             # сайты №2, №3
postFormats: { video: article }
```

## Verification

**Commands:**

- `pnpm --filter @picasso-ai/astrum-scena-migrate-wp test` -- expected: зелёные, включая матрицу.
- `pnpm check:api-snapshot && pnpm check:api-docs` -- expected: зелёные после `pnpm api:snapshot`.
- `pnpm check` и `pnpm build` -- expected: зелёные.

Регрессии (продемонстрировать по разу и откатить), с позитивным контролем:

- `folder:N`: не разбирать `ids="folder:N"` → тест zu-media без фото в альбоме; контроль — `ids` с
  числами в той же галерее даёт фото.
- `lock`: игнорировать termmeta → фото не `unlisted`; контроль — термин с `lock` есть в корпусе.
- `wpmf_folder_id`: не читать атрибут → альбом WPMF пуст; контроль — фото в папке по корпусу.
- битая папка: не сверять ID → `brokenGalleryFolderIds` пуст; контроль — та же галерея разобрана.
- встраивание: не писать строку отчёта → тест красный; контроль — тело статьи импортировано.
- формат: читать формат как `standard` → тест `video` красный; контроль — термин `post_format` в
  связях записи.
