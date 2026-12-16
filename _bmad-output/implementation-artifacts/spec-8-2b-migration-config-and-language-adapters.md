---
title: '8.2b — migrate-wp: строгий конфиг миграции сайта и языковые адаптеры (qTranslate, одноязычный WP)'
type: 'feature'
created: '2026-12-15'
status: 'done'
baseline_commit: 'e20b250c7496cf1793b473973043faf52cc299d8'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/.cursor/rules/code-style.mdc'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-8-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** migrate-wp знает сайт №1 в коде: языки только `ru`/`en` (тип `Localized`, флаг
`enMissing`, проверка кириллицы в EN), источник всегда qTranslate, корни классификации — страницы
`portfolio` и `articles`, папки медиатеки — таксономия `wpmf-category` с шаблоном `_private`,
таксономии тегов и мест — `post_tag` и `location`, якоря — `wp:attachment:372`, `wp:album:54`,
`wp:page:38`, маркер заглушки «пока ничего не придумал». Сайт №2 (только `ru`) и сайт №3 (только
`en`) без форка импортёра не переносятся.

**Approach:** Файл `<migration.dataDir>/source.yaml` со строгой схемой migrate-wp задаёт языковой
адаптер (`qtranslate` или `monolingual`), корни классификации с категорией альбомов по умолчанию,
пропускаемые страницы, таксономии WP для тегов, мест и измерений сайта, таксономию и шаблон
приватных папок, якоря, маркеры заглушек и префикс таблиц. Корпус и импортёр работают с локалями
сайта, а не с парой `ru`/`en`; конфиг сайта №1 воспроизводит нынешнее поведение.

**Решения владельца (2026-12-16):**

1. Конфиг миграции — отдельный файл `source.yaml` в `migration.dataDir`, схема в migrate-wp; ядро
   не меняется (AD-11: данные, которые читает только импортёр, — данные миграции сайта).
2. Новый формат корпуса (`value` по локалям сайта, `missing` вместо `enMissing`) без чтения
   старого; корпус сайта №1 пересобирается `normalize` из дампа в сверке 8.2e.
3. Категории и измерения подключаются в 8.2b: категория корня альбомов — значение по умолчанию для
   его альбомов, `album-editorial.yaml` её перекрывает; таксономии WP сопоставляются тегам, местам и
   измерениям сайта, и импорт их читает.
4. Подписи прав в конфиге миграции нет: её задаёт `images.rights` в `site.yaml` ядра, критерий
   эпика закрывается им.
5. Одна история, без разбиения.

## Boundaries & Constraints

**Always:**

- Схема строгая (`.strict()`, `version: 1`), ошибка называет файл и путь ключа. Значения по
  умолчанию не воспроизводят сайт №1: без `mediaFolders` нет членства по папкам и приватных фото,
  без якоря — нет его проверки, без маркеров — нет поиска заглушек. Знание сайта №1 живёт только в
  синтетической фикстуре-конфиге тестов.
- Локали значения — ровно `locales` сайта (`loadImportSite`), опорная — `referenceLocale`.
  `monolingual` требует одну локаль сайта, `qtranslate` — две и больше; несовпадение — ошибка до
  чтения дампа.
- `missing: Locale[]` — не опорные локали, чей блок пуст и заполнен опорным текстом; quality-отчёт
  и импорт видят его для любой такой локали.
- Проверка «непереведённого» текста (сейчас — кириллица в EN) — по письменности опорного языка в
  не опорной локали; таблица письменностей языков — в коде пакета (общее знание, не знание сайта),
  язык без записи проверяется только на совпадение с опорным текстом.
- Форматы данных сайта №1 (`import-translations.yaml`, `errata.yaml`, decisions, publication-input,
  editorial, taxonomy-aliases) читаются без правки: литералы `ru`/`en` в их схемах заменяются
  проверкой против локалей сайта; digest переводов — по телу опорной локали, как сейчас.
- Префикс таблиц: `tablePrefix` в конфиге (по умолчанию `wp_`), флаг `normalize --table-prefix`
  его перекрывает.
- Значение измерения — слаг термина таксономии WP; слаг вне словаря измерения сайта — ошибка с ID
  фото и слагом, как сейчас у несопоставленного `post_tag`.
- Тесты — на синтетических дампах: двуязычный qTranslate, одноязычный `ru`, одноязычный `en`; ни
  одного реального слага, ID или домена.
- Схема конфига — в снапшоте migrate-wp и в `packages/core/docs/migration.md` с примером.

**Never:**

- Не менять ядро (`packages/core/src`) и раздел `migration:` в `site.yaml`.
- Не делать адаптеры медиатеки (zu-media, WP Media Folder) и форматов записей — 8.2c; здесь только
  имя таксономии папок и шаблон приватных папок из конфига.
- Не закрывать пробелы импортёра 8.2d (галереи альбома, `restore` About, инлайн-изображения,
  латинское EN-тело).
- Не читать старый формат корпуса и не переводить русскую прозу отчётов для владельца.
- Не выпускать версию ядра или migrate-wp: выпуск — веткой истории после 8.2e.

## I/O & Edge-Case Matrix

| Сценарий | Вход | Ожидаемый результат | Ошибка |
|----------|------|---------------------|--------|
| qTranslate, две локали | `[:ru]А[:en]B[:]`, сайт `ru`+`en` | `{ru:'А', en:'B'}`, `missing: []` | — |
| qTranslate, пустой перевод | `[:ru]А[:en][:]` | `{ru:'А', en:'А'}`, `missing: ['en']` | — |
| Одноязычный `en` | `Text`, сайт `en` | `{en:'Text'}`, `missing: []` | — |
| Одноязычный с разметкой qTranslate | `[:ru]А[:en]B[:]`, `monolingual` | — | `Error`: в источнике разметка qTranslate, нужен адаптер `qtranslate` |
| Адаптер не по локалям | `monolingual`, сайт `ru`+`en` | — | `Error` до чтения дампа |
| Нет корня | корень `portfolio`, страницы нет | корень в `missingClassificationRoots` отчёта | — |
| Пропускаемая страница | `skipPages: [faq]` | страницы нет в корпусе, она перечислена в отчёте как пропущенная | — |
| Категория по умолчанию | корень `{page: men, category: men}`, editorial без альбома | альбом получает `men` | без обеих — `Error`, как сейчас |
| Измерение | `dimensions: {events: competition}`, термин `worlds-2018` есть в словаре | `dimensions.events: ['worlds-2018']` у фото | слага нет в словаре → `Error` |
| Неизвестный ключ | `language: {adapter: qtranslate, extra: 1}` | — | `Error` с путём `language.extra` |
| Нет файла | `source.yaml` отсутствует | — | `Error`: файл и что в нём задать |

</frozen-after-approval>

## Code Map

- `packages/migrate-wp/src/site.ts` -- `loadImportSite` (локали, опорная локаль, категории,
  `SiteTaxonomy.dimensions`); рядом — загрузка конфига и проверка адаптера против локалей.
- `packages/migrate-wp/src/paths.ts` -- `DATA_FILE`: добавить `source: 'source.yaml'`.
- `packages/migrate-wp/src/qtranslate.ts` -- `Localized`, `ParseResult`, `parseQTranslate(Field)`:
  адаптер `qtranslate` по локалям сайта (коды qTranslate равны кодам локалей, прочие — в
  `otherLanguages`); новый адаптер `monolingual`.
- `packages/migrate-wp/src/language.ts` -- `containsRussian`, `countRussianLetters` → таблица
  письменностей по языку.
- `packages/migrate-wp/src/legacy-corpus.ts:14-30` -- `localizedValueSchema {ru,en}`, `enMissing`.
- `packages/migrate-wp/src/wordpress/normalize.ts` -- `:208-245` корни; `:216-224`, `:300-332`
  вызовы `parseQTranslateField`; `:267` `post_tag`; `:274`, `:371` `wpmf-category`; `:145`
  `localizedMissing`; `:165`, `:381-388` проверка кириллицы нейтрального текста; `:393-394`
  `missingClassificationRoots`.
- `packages/migrate-wp/src/full-mapping.ts` -- `:114-128` `isLegacyPrivate`,
  `englishBodyUntranslated`; `:223` якорь альбома; `:226-357` категория из editorial; `:424-454`.
- `packages/migrate-wp/src/importer.ts` -- `:469-526` `LegacyLocalizedValue`, проверки EN;
  `:528-600` `canonicalTags`/`canonicalPlace` (`post_tag`, `location`); `:637-750`
  `importDocuments` (цикл `['en','ru']`, `omitsEnglishBody`); `:848-939` альбомы и фото.
- `packages/migrate-wp/src/translations.ts` -- `:67-74` литералы `sourceLocale`/`targetLocale` и
  поле `en`; `:130` digest; `:200-336`, `:457-465` проверки перевода против опорного.
- `packages/migrate-wp/src/decisions.ts:22-29,421` (якоря), `:197,221`; `content-inventory.ts:9,56,96,
  108`; `translation-review.ts:48-81`; `errata.ts:52`; `publication-input.ts:166-219`;
  `cli/commands/import.ts:324`; `cli/commands/normalize.ts:130,198-200,249,299,357,409-443`;
  `cli/commands/decisions.ts:49`; `masters/match.ts:424`.
- Переиспользовать: `publicationInputSchemaFor(locales)`/`localizedText(locales)` — образец схемы по
  локалям; `__fixtures__/wordpress/dump.ts` (`prefixedDump`, `zipDump`),
  `__fixtures__/migration/site.ts`.
- Не менять: `wordpress/mysql-dump.ts`, `wordpress/php-serialize.ts`, `packages/core`.

## Tasks & Acceptance

**Execution:**

- [x] `packages/migrate-wp/src/source-config.ts` -- схема `version`, `tablePrefix`,
  `language.adapter`, `roots.albums[]`/`roots.articles[]` (`{page, category?}`), `skipPages`,
  `taxonomies` (`tags`, `places`, `dimensions`), `mediaFolders` (`taxonomy`, `privatePattern`),
  `anchors` (`watermark`, `dynamicAlbum`, `about`), `placeholderMarkers`; загрузка и проверка против
  сайта (адаптер и локали, категории корней в категориях сайта, измерения в `dimensions` сайта).
- [x] `qtranslate.ts`, новый `monolingual.ts`, `language.ts` -- адаптеры по локалям, `missing`,
  таблица письменностей.
- [x] `legacy-corpus.ts`, `wordpress/normalize.ts`, `cli/commands/normalize.ts` -- корпус по
  локалям; корни, пропуски, папки и префикс из конфига; quality-отчёт по `missing`.
- [x] `importer.ts`, `full-mapping.ts` -- локали сайта вместо `ru`/`en`; таксономии тегов, мест и
  измерений из конфига; категория корня по умолчанию; приватные папки и якорь альбома из конфига.
- [x] `translations.ts`, `translation-review.ts`, `errata.ts`, `publication-input.ts`,
  `decisions.ts`, `content-inventory.ts`, `cli/commands/{import,decisions}.ts`, `masters/match.ts`
  -- локали сайта, якоря и маркеры из конфига; константы якорей удалить.
- [x] Фикстуры: синтетические дампы `ru`, `en`, `ru`+`en` и конфиги к ним; тесты матрицы.
- [x] Тест пакета, который ищет в `src` (без тестов и фикстур) запрещённые литералы знания сайта.
- [x] `api-snapshot`, `README.md` migrate-wp, `packages/core/docs/migration.md` -- схема конфига и
  пример; `pnpm api:snapshot`, `pnpm docs:reference`.

**Acceptance Criteria:**

- [x] В коде пакета (без тестов и фикстур) нет `wpmf-category`, `_private`, `location` как имени
  таксономии, слагов корней `portfolio`/`articles`, якорных WP-ID, маркера «пока ничего не
  придумал» и литеральных локалей `ru`/`en`; это проверяет тест пакета в `pnpm check`.
- [x] Синтетические дампы сайта `ru` и сайта `en` проходят `normalize` и `content:import:full` до
  кандидата без ошибок, с непустыми альбомами, фото и статьями.
- [x] Двуязычный дамп с конфигом в форме сайта №1 даёт кандидат импорта, равный нынешнему:
  существующие тесты импортёра зелёные, ожидания меняются только в форме корпуса.
- [x] Пропуск перевода, пропущенная страница и отсутствующий корень перечислены в quality-отчёте.
- [x] `pnpm check` и `pnpm build` зелёные.

## Implementation Notes

- Конфиг: схема в `source-config-schema.ts` (импортирует только zod, чтобы снапшот API читал её как
  исходник), загрузка и проверка против сайта — `source-config.ts`. У migrate-wp появилась
  поверхность снапшота `site-files` (`api-snapshot/site-files.json`), для этого поправлены
  `scripts/lib/api-surface.ts` и его тест; `packages/migrate-wp/api-snapshot/` добавлен в
  `.prettierignore`, как снапшот ядра.
- Корни статей принимают только `{ page }`: у категории корня статей нет потребителя, поле было бы
  мёртвым конфигом.
- Двуязычный тестовый сайт теперь с опорной `ru`, как сайт №1 (раньше фикстура держала опорную
  `en`, хотя источником всегда был RU-текст). Поэтому три ожидания сменились сверх формы корпуса:
  статус курса и опорный документ переехали с `en` на `ru`, `check.referenceLocale` — `ru`, текст
  ошибки гейта публикации. Для сайта №1 (опорная `ru`) поведение то же: источник и раньше был RU.
- Тексты отчёта импорта и ошибок обобщены (`title.en still holds ru text`, `translation gap retained
  as draft…`); сверка 8.2e сравнивает кандидат, а не формулировки отчёта.
- Язык без записи в таблице письменностей (пара латинских языков) проверяется на непереведённость
  только равенством с опорным текстом, так что совпадающее имя собственное заблокирует публикацию;
  сайта №1 не касается.
- Проверка на данных эталонного сайта (только чтение): errata, editorial, taxonomy-aliases и
  publication-input читаются с опорной `ru`; `import-translations.yaml` (`targetCollection: pages`) и
  decisions (`publicationStage: after-s12-images`) падают так же, как до изменения; корпус эталона в
  старом формате пересобирается `normalize --bootstrap`.
- Изменены отгружаемые файлы (`packages/core/docs`, README migrate-wp) без поднятия версии: выпуск —
  после 8.2e (`check:api-breaking` потребует его там).
- Отчёт HTML-ревью по-прежнему `lang="ru"`: русская проза отчётов владельца вне рамок.

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind, edge, verification-gap; verification-gap — без gap-находок, одна прочая; его
вывод диффа был усечён).

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|------|---------|---------|-------------|---------|
| 1 | blind, edge, vgap | `full-mapping.ts:233` — категория пропущенного корня альбомов не находится | medium | реально: `normalize.ts:216-235` берёт корни из всех страниц, включая `skipPages`, а `buildFullMapping` ищет корень в `corpus.pages`, откуда пропущенная страница удалена; альбом без editorial падает | patch |
| 2 | blind | `decisions.ts:446` — якорь из конфига без решения молча не проверяется | low | реально: `find` по контракту даёт `undefined`, и проверка пропускается; опечатка в рукописном `source.yaml` вероятна, исправление — одна ошибка при ненайденном якоре | patch |
| 3 | blind, edge | `translations.ts:470` — переводы по ключу документа, без целевой локали: у сайта с 3+ локалями второй перевод отвергается | low | ни у одного сайта из `sites-inventory.md` нет больше двух локалей; ошибка громкая (второй элемент отвергается), исправление — новое измерение ключа контракта переводов | reject |
| 4 | blind | `translations.ts:514` — на одноязычном сайте решение `translate` не выполнить | low | у одноязычного сайта нет не опорной локали, схема записи её не примет, и сверка падает громко с `missing translation for key "<key>"`; фикстуры одноязычных сайтов ставят `not-needed` (`__fixtures__/migration/site.ts:100`) | reject |
| 5 | blind | `language.ts:98` — при известной письменности нет проверки равенства | false | раздел Always спеки задаёт проверку равенства только для языка без записи в таблице; для `ru`→`en` поведение то же, что у `containsRussian` до диффа | reject |
| 6 | blind | `language.ts:86` — целевой язык без записи считается другой письменностью | low | кириллические языки сайтов (`ru`, `uk`, `be`) есть в таблице (`language.ts:58-59`); ни у одного сайта инвентаря нет целевой локали вне таблицы; исправление — новая ветка | reject |
| 7 | blind | `qtranslate.ts:94` — без опорного блока текст другого языка становится опорным без пропуска | false | так задано строкой «Пустой RU» матрицы 8.2a (`spec-8-2a-dump-and-qtranslate-parsing.md`): значение из блока EN, `enMissing: false`; дифф сохраняет это поведение по локалям | reject |
| 8 | blind | `qtranslate.ts:100` — пустой перевод получает опорное значение вместе с нейтральным текстом | false | строка «Пустой EN с нейтральным» матрицы 8.2a требует ровно `en = ru = 'Фото Причал'` | reject |
| 9 | blind | `qtranslate.ts:30` — блок только с изображением считается пустым | low | `hasText` введён патчем 8 ревью 8.2a (`spec-8-2a…`, журнал триажа), дифф его не меняет; блок перевода из одной картинки без текста в корпусе источника не встречался | reject |
| 10 | blind | `source-config-schema.ts:42` — одна страница может быть корнем и альбомов, и статей | low | конфиг пишет владелец по своему источнику, ни один сайт инвентаря не держит альбомы и статьи под одной страницей; исправление — новая проверка схемы | reject |

## Design Notes

Адаптер языка — функция `(raw) => { value: Record<Locale, string>; missing: Locale[];
otherLanguages?: string[] }`, выбранная по конфигу один раз; `normalize` вызывает её вместо
`parseQTranslateField`. Опорная локаль — источник заполнения пустых блоков и digest переводов.

```yaml
version: 1
language: { adapter: qtranslate }
roots: { albums: [{ page: portfolio }], articles: [{ page: articles }] }
taxonomies: { tags: [post_tag], places: [location], dimensions: {} }
mediaFolders: { taxonomy: wpmf-category, privatePattern: _private }
anchors: { watermark: 'wp:attachment:1', dynamicAlbum: 'wp:album:2', about: 'wp:page:3' }
```

## Verification

**Commands:**

- `pnpm --filter @picasso-ai/astrum-scena-migrate-wp test` -- expected: зелёные, включая матрицу.
- `pnpm check:api-snapshot && pnpm check:api-docs` -- expected: зелёные после `pnpm api:snapshot`.
- `pnpm check` и `pnpm build` -- expected: зелёные.

Регрессии (продемонстрировать по разу и откатить), с позитивным контролем:

- литералы: вернуть `'wpmf-category'` в `normalize.ts` → тест литералов красный; контроль — тест
  находит хотя бы один файл `src` для сканирования и ловит литерал во встроенной пробной строке.
- одноязычный: вернуть `{ru, en}` в адаптер → тест дампа `en` красный (лишняя локаль в схеме
  альбома); контроль — кандидат содержит ≥ 1 альбом с `title.en`.
- `missing`: считать пропуском только `en` → тест `ru`-перевода при опорной `en` не находит
  пропуск; контроль — опорное значение заполнено.
- категория по умолчанию: игнорировать `category` корня → альбом без editorial падает; контроль —
  альбом с editorial получает свою категорию.
- измерение: не читать `taxonomies.dimensions` → у фото нет `dimensions.events`; контроль — тот же
  термин виден в корпусе фото.
- проверка конфига: снять `.strict()` → неизвестный ключ проходит; контроль — валидный конфиг
  загружается.

**Результаты (реализация):** migrate-wp — 33 файла, 264 теста, зелёные; `pnpm api:snapshot`,
`pnpm docs:reference`, затем `pnpm check` (с `check:api-snapshot` и `check:api-docs`) и `pnpm build`
— exit 0 (прогон субагента реализации). Все шесть регрессий выше продемонстрированы по разу: каждая
правка продуктового кода сделала свой тест красным и была откачена.

**Результаты (после правок ревью):** два патча прохода 1 (строки 1 и 2 журнала триажа): альбом
несёт в корпусе слаг своего корня (`root`), и категория корня находится и для пропущенной страницы;
якорь из конфига без решения в контракте — ошибка. `pnpm check` — exit 0 (284 файла, 3618 тестов),
`pnpm build` — exit 0.
