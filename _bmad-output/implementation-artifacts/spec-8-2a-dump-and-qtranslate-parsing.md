---
title: '8.2a — migrate-wp: разбор SQL-дампа с префиксом таблиц и разбор qTranslate без смешения языков'
type: 'bugfix'
created: '2026-12-15'
status: 'done'
baseline_commit: 'da1f6e6dec99436555ad3cc2436d91f0d31d186e'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/.cursor/rules/code-style.mdc'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-8-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Разбор SQL-дампа знает только таблицы `wp_*` без списка колонок и молча отдаёт
неполный или пустой корпус на другом префиксе и на обрезанном дампе. Разбор qTranslate кладёт блок
третьего языка (`[:de]…`) в оба языка как нейтральный текст, а пустой EN-блок (`[:ru]Текст[:en][:]`)
не считает пропущенным переводом, так что пропуск не доходит ни до quality-отчёта, ни до импорта.

**Approach:** Парсер дампа принимает префикс таблиц (по умолчанию `wp_`, в CLI — флаг
`normalize --table-prefix`), понимает заголовок `INSERT` со списком колонок и отступом и падает с
понятной ошибкой на оборванном дампе и на дампе без строк `<prefix>posts`. Парсер qTranslate
отбрасывает блоки других языков, отмечает их в результате и в quality-отчёте, а пустой блок языка
считает отсутствующим.

## Boundaries & Constraints

**Always:**

- Ключи `ParsedTables` остаются каноническими (`wp_posts`, `wp_postmeta`, …) при любом префиксе:
  префикс — свойство входа, а не корпуса; `normalize.ts` и потребители не меняются из-за префикса.
- Ошибки — исключения с именем таблицы и префиксом; частичный результат не возвращается.
- Корпус сайта №1 (без блоков других языков) сериализуется байт в байт как раньше: новое поле
  результата qTranslate появляется только когда непусто, схема корпуса принимает его как
  необязательное.
- Флаг `--table-prefix` попадает в снапшот CLI (`pnpm api:snapshot`), в README migrate-wp и в
  `packages/core/docs/migration.md` (шаг Normalize); гейты `check:api-snapshot` и `check:api-docs`
  зелёные.
- Тесты — на синтетических строках и синтетическом дампе; ни одного реального слага, ID или домена.

**Never:**

- Не автоопределять префикс по дампу и не читать его из конфига миграции: схема конфига — 8.2b,
  которая может перенести префикс туда.
- Не трогать языковую модель `ru`/`en` в типах `Localized`: адаптеры языков — 8.2b.
- Не менять импортёр (`importer.ts`, `full-mapping.ts`) и пороги `appearsCyrillic`.
- Не выпускать версию ядра или migrate-wp: выпуск — веткой истории после 8.2e.

## I/O & Edge-Case Matrix

| Сценарий | Вход | Ожидаемый результат | Ошибка |
|----------|------|---------------------|--------|
| Другой префикс | дамп `xy_posts`, `xy_terms`; `tablePrefix: 'xy_'` | строки в `tables.wp_posts`, `tables.wp_terms` | — |
| Префикс не совпал | дамп `xy_*`, префикс по умолчанию | — | `Error`: нет строк `wp_posts`, перечислены найденные таблицы `*posts` |
| Список колонок | ``INSERT INTO `wp_terms` (`term_id`,`slug`,`name`,`term_group`) VALUES …`` | значения разложены по именам колонок, не по позиции | обязательная колонка отсутствует → `Error` с её именем |
| Отступ / пробелы | `  INSERT INTO …` | разбирается как обычный | — |
| Обрыв в строке | дамп кончается внутри `'…` или `(…` | — | `Error`: дамп оборван внутри `INSERT INTO <table>` |
| Обрыв после строки | `INSERT … (1,'a'),` без `;` в конце | — | та же ошибка |
| Третий язык | `[:ru]А[:en]B[:de]C[:]` | `{ru:'А', en:'B'}`, `otherLanguages: ['de']` | — |
| Только третий язык | `[:de]C[:]` | `{ru:'', en:''}`, `enMissing: false`, `otherLanguages: ['de']` | — |
| Пустой EN | `[:ru]Текст[:en][:]` | `{ru:'Текст', en:'Текст'}`, `enMissing: true` | — |
| Пустой RU | `[:ru][:en]Text[:]` | `{ru:'Text', en:'Text'}`, `enMissing: false` (как блок только EN) | — |
| Пустой EN с нейтральным | `Фото [:ru]Причал[:en][:]` | `en = ru = 'Фото Причал'`, `enMissing: true` | — |

</frozen-after-approval>

## Code Map

- `packages/migrate-wp/src/wordpress/mysql-dump.ts` -- `TABLE_COLUMNS` (канонические имена и
  порядок колонок), регэксп заголовка в `parseSqlStream`, `InsertRowParser` (состояния `inRow`,
  `inQuote`, `complete`), `parseSqlZip` (`unzip -p`; при ошибке разбора дочерний процесс надо
  завершить, иначе он висит).
- `packages/migrate-wp/src/wordpress/mysql-dump.test.ts` -- тесты потока по чанкам; дописать матрицу.
- `packages/migrate-wp/src/__fixtures__/wordpress/dump.ts` -- `parseDumpTables`, `zipDump`
  синтетического `mysql.sql`; переиспользовать для теста префикса (переписать `wp_` в тексте дампа).
- `packages/migrate-wp/src/qtranslate.ts` -- `parseQTranslate`: ветка `else target = 'neutral'` для
  чужого языка и флаги `hasRu`/`hasEn` по маркеру, а не по тексту блока; `ParseResult`.
- `packages/migrate-wp/src/qtranslate.test.ts` -- существующие кейсы не меняются, кроме явно
  затронутых матрицей.
- `packages/migrate-wp/src/legacy-corpus.ts` -- строгие `parseResultSchema`/`parseFieldResultSchema`:
  добавить необязательное `otherLanguages`.
- `packages/migrate-wp/src/wordpress/normalize.ts` -- `localizedMissing` и `quality` (`missingEnglish`);
  рядом — новый список сущностей с блоками других языков.
- `packages/migrate-wp/src/cli/commands/normalize.ts` -- `Options`, `normalize()` (вызов
  `parseSqlZip`), `qualityMarkdown` (резюме и раздел «Требуют внимания»).
- `packages/migrate-wp/src/cli/registry.ts` -- опции `normalize`.
- `packages/migrate-wp/api-snapshot/cli.json`, `packages/migrate-wp/README.md`,
  `packages/core/docs/migration.md` -- снапшот и документация флага.
- Не менять: `translations.ts`, `importer.ts`, `full-mapping.ts` — они получают исправленный
  `enMissing` через корпус.

## Tasks & Acceptance

**Execution:**

- [x] `packages/migrate-wp/src/wordpress/mysql-dump.ts` -- `parseSqlStream(stream, { tablePrefix })`
  и `parseSqlZip(zip, { tablePrefix })`; заголовок с необязательным списком колонок и ведущими
  пробелами; раскладка по именам при списке колонок; `INSERT` чужих таблиц идёт через тот же
  разборщик строк без сохранения, чтобы обрыв внутри них тоже ловился; проверка обрыва в конце
  потока; ошибка, если
  `wp_posts` пуст, с перечнем увиденных таблиц на `posts`; убить `unzip` при ошибке разбора --
  закрывает обе записи deferred-work о дампе.
- [x] `packages/migrate-wp/src/wordpress/mysql-dump.test.ts` -- строки матрицы о дампе.
- [x] `packages/migrate-wp/src/qtranslate.ts` -- блоки других языков отбрасываются и собираются в
  `otherLanguages` (поле только когда непусто, в `parseQTranslateField` — объединение блоков);
  язык считается присутствующим, только если его блок непуст после trim.
- [x] `packages/migrate-wp/src/qtranslate.test.ts` -- строки матрицы о qTranslate.
- [x] `packages/migrate-wp/src/legacy-corpus.ts` -- необязательное `otherLanguages: string[]` в обеих
  схемах; тест на чтение корпуса с этим полем.
- [x] `packages/migrate-wp/src/wordpress/normalize.ts` -- `quality.foreignLanguageBlocks` (ID
  сущностей, где хоть одно поле несёт `otherLanguages`), тест в `normalize.test.ts`.
- [x] `packages/migrate-wp/src/cli/commands/normalize.ts`, `registry.ts` -- флаг
  `--table-prefix <prefix>`; строка резюме и раздел «Блоки других языков» в quality-отчёте; тест
  команды на дампе с другим префиксом.
- [x] `packages/migrate-wp/api-snapshot/cli.json`, `README.md`, `packages/core/docs/migration.md` --
  `pnpm api:snapshot` и описание флага.

**Acceptance Criteria:**

- [x] `normalize --table-prefix xy_` на синтетическом дампе с префиксом `xy_` даёт тот же корпус, что
  и исходный дамп с `wp_` по умолчанию.
- [x] Оборванный дамп и дамп без строк `<prefix>posts` роняют `normalize` с ненулевым кодом и
  сообщением об обрыве или префиксе; файлы корпуса при этом не пишутся.
- [x] Блок третьего языка не попадает ни в `ru`, ни в `en`, а сущность с ним перечислена в
  quality-отчёте.
- [x] Пустой EN-блок даёт `enMissing: true`, и сущность попадает в «Отсутствующие переводы»
  quality-отчёта.
- [x] Корпус синтетического дампа без новых случаев не меняется (существующие тесты `normalize` и
  `legacy-corpus` зелёные без правки ожиданий).
- [x] `pnpm check` и `pnpm build` зелёные.

## Implementation Notes

- Парсер дампа: `parseSqlStream`/`parseSqlZip` принимают `{ tablePrefix }`; каждый `INSERT` идёт
  через `InsertRowParser`, строки чужих таблиц отбрасываются; лимит заголовка вырос с 256 до 4096
  символов, потому что полный список колонок `wp_posts` длиннее 256. Мультисайт `wp_2_posts` при
  префиксе `wp_` не читается.
- Пустой `wp_posts` теперь ошибка, поэтому два старых потоковых теста получили строку `wp_posts`;
  их ожидания не менялись.
- `[:ru][:en][:]` (оба блока пусты) даёт нейтральный текст в обоих языках и `enMissing: false` —
  те же значения, что и раньше.
- `quality.foreignLanguageBlocks` включает и термины таксономий с ID вида `wp:<taxonomy>:<term_id>`:
  у терминов нет legacy-ID, форма введена здесь.
- Фикстура `dump.ts`: `prefixedDump(prefix)` переписывает только имена таблиц в обратных кавычках;
  `zipDump(dir, sql?)` принимает свой текст дампа.
- `pnpm docs:reference` обновил `packages/core/docs/reference/migrate-wp-cli.md`.
- Четыре записи deferred-work (дамп ×2, qTranslate ×2) закрыты `closed_by` и перенесены в историю.
- Не проверено: остановка `unzip` на дампе, который ещё пишется в момент ошибки разбора (тестовые
  дампы малы, `unzip` обычно уже завершён).

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind, edge, verification-gap; verification-gap — без находок).

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|------|---------|---------|-------------|---------|
| 1 | blind, edge | `mysql-dump.ts:251` — заголовок `INSERT INTO …` длиннее 4096 без `VALUES` молча пропускается | low | реально: ветка `header.length > MAX_HEADER_LENGTH` ставит `skip`; исправление — прямая замена пропуска на ошибку | patch |
| 2 | blind | `mysql-dump.ts:141` — `INSERT  INTO`, перенос внутри ключевого слова, таблица без обратных кавычек пропускаются | low | mysqldump и фикстура источника пишут ровно `INSERT INTO` и имя в обратных кавычках; регэксп до диффа требовал того же; исправление добавляет ветви грамматики для форм, которых нет ни у одного источника из `sites-inventory.md` | reject |
| 3 | blind | `mysql-dump.ts:257` — два `INSERT` в одной строке: второй читается парсером первого | low | поведение есть и до диффа (режим `relevant` был тем же); mysqldump пишет по одному оператору на строку; исправление — новый разбор хвоста строки после `;` | reject |
| 4 | blind, edge | `mysql-dump.ts:276` — обрыв внутри ключевого слова (`INSERT IN`) не считается обрывом | medium | реально: проверка в конце потока требует полного `INSERT INTO `; после `wp_posts` в дампе идут `wp_term_*`, `wp_terms`, их потеря проходит молча | patch |
| 5 | blind | `mysql-dump.ts:92` — оператор, кончающийся `),;`, принимается | low | обрыв (AC) отрезает хвост и не вставляет `;`, а `,;` — невалидный SQL, который mysqldump не пишет; исправление — отслеживание ожидаемого разделителя | reject |
| 6 | blind | `mysql-dump.ts:326` — после `kill` ненулевой код `unzip` подменяет ошибку разбора | false | процесс, убитый сигналом, отдаёт в `close` код `null`, а guard `exitCode !== null && exitCode !== 0` тогда пропускает исходную ошибку | reject |
| 7 | blind | `qtranslate.ts:27` — теги вида `[:pt-br]` не распознаются и остаются в тексте | low | регэксп `[a-z]{2,3}` до диффа; по `sites-inventory.md` qTranslate есть только у сайта №1 с ru/en, остальные источники одноязычные; исправление — новая ветка для неизвестных маркеров | reject |
| 8 | blind | `qtranslate.ts:65` — EN-блок из пустой разметки (`<p></p>`) считается переводом | low | реально: присутствие решает `text.trim()`; исправление — одна строка (снять теги перед trim) | patch |
| 9 | blind | `normalize.ts:396` — `missingEnglish` не включает термины таксономий | medium | реально: `localizedMissing` вызывается только для контента и фото, а пустой EN в имени термина теперь даёт `enMissing: true`, которого отчёт не видит — против намерения «пропуск доходит до quality-отчёта» | patch |
| 10 | blind | `normalize.ts:410` — блоки других языков в исключённых сущностях не попадают в отчёт | false | исключённые сущности не попадают в корпус целиком, их текст не идёт ни в RU, ни в EN, так что чужой язык из них ничего не теряет сверх самой сущности; отчёт перечисляет сущности корпуса | reject |
| 11 | blind | `normalize.ts:417` — отчёт не называет поле и языки | low | в JSONL корпуса каждое затронутое поле несёт `otherLanguages`, так что ID из отчёта ведёт к полю и языкам; исправление меняет форму `quality` | reject |

## Design Notes

Префикс задаётся явно: автоопределение ломается на мультисайте (`wp_2_posts`) и на дампе с двумя
установками, а ошибка «нет строк `wp_posts`, найдены `xy_posts`» сразу подсказывает флаг. Со списком
колонок порядок значений берётся из списка; колонки, которых нет в `TABLE_COLUMNS`, отбрасываются,
отсутствующая каноническая — ошибка, а не `null`, иначе нормализация молча получит пустые поля.

## Verification

**Commands:**

- `pnpm --filter @picasso-ai/astrum-scena-migrate-wp test` -- expected: зелёные, включая новые кейсы.
- `pnpm check:api-snapshot && pnpm check:api-docs` -- expected: зелёные после `pnpm api:snapshot`.
- `pnpm check` и `pnpm build` -- expected: зелёные.

Каждый новый тест называет регрессию и позитивный контроль; регрессии демонстрируются один раз
(сломать продуктовый код, увидеть красный тест, откатить):

- префикс: вернуть жёсткий `wp_` в сопоставлении таблиц → тест префикса красный (пустой
  `wp_posts` / ошибка); контроль — `tables.wp_posts.length > 0` на дампе `xy_`.
- обрыв: убрать проверку конца потока → тест обрыва не получает исключения; контроль — тот же дамп
  без обрыва разбирается в ≥ 1 строку.
- третий язык: вернуть `target = 'neutral'` для чужого языка → `C` появляется в `ru`/`en`; контроль —
  `otherLanguages` равен `['de']`.
- пустой EN: вернуть `hasEn` по маркеру → `enMissing` ложный; контроль — `value.ru === 'Текст'`.
- отчёт: убрать раздел из `qualityMarkdown` → тест команды не находит ID сущности; контроль — в
  отчёте есть ID сущности с пропущенным EN.

**Результаты (реализация):** `pnpm check` и `pnpm build` — exit 0 после последней правки кода
(прогон реализации); migrate-wp — 30 файлов, 207 тестов, зелёные (повторный прогон для аудита
матрицы). Все пять регрессий выше продемонстрированы по разу: каждая правка продуктового кода
сделала свои тесты красными и была откачена.

**Результаты (после правок ревью):** четыре патча прохода 1 (строки 1, 4, 8, 9 журнала триажа);
`pnpm check` — exit 0 (281 файл, 3561 тест), `pnpm build` — exit 0.
