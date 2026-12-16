---
title: '8.2d — migrate-wp: пробелы импортёра (галереи альбома, restore About, инлайн-изображения, латинское EN-тело)'
type: 'bugfix'
created: '2026-12-16'
status: 'done'
baseline_commit: '94a341f0ecee9c87c8f455a447da063207fc3a51'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/.cursor/rules/code-style.mdc'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-8-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Четыре пробела импортёра из ревью 8.1c (критерии 8–11 истории 8.2): альбом берёт
состав и обложку только из `galleries[0]`, фото остальных галерей молча теряются; решение `restore`
для медиа About проходит сверку decisions, но в страницу не попадает — сериализатор снимает
легаси-изображение, а нового ничего не ставит; инлайн-изображения `wp-image-N` документов кроме About
не видит ни inventory, ни отчёт импорта, импортёр их снимает молча; опубликованная статья с
`translationAction: translate` без утверждённого перевода публикует легаси EN-тело, если оно латиницей
(`isUntranslated` ловит только кириллицу).

**Approach:** Альбом собирается из всех галерей по порядку; `restore` применяется к странице About
как MDX-блок ядра; inventory и сверка decisions учитывают инлайн-изображения всех документов,
отчёт импорта перечисляет каждое снятое; у опубликованной статьи `translate` переведённые тела без
утверждённого перевода опускаются всегда, а не по эвристике алфавита.

**Решение владельца (2026-12-16):** `restore` применяется (вариант A). Страница About, у которой есть
хотя бы один `restore`, пишется как `.mdx`; в каждой локали с якорем `placement.<locale>` перед блоком,
текст которого содержит якорь, ставится `<WrapAround imageId="<canonicalPhotoId>" />`. Якорь, которого
нет в теле локали, — ошибка до записи; локаль без якоря остаётся без изображения, это строка `review`
в отчёте. Вариант «убрать `restore` из контракта» отклонён: About каждого сайта пришлось бы доделывать
руками.

## Boundaries & Constraints

**Always:**

- Состав альбома — `galleryPhotoIds` каждой галереи по порядку, без повторов (первое вхождение);
  обложка — первое фото первой непустой галереи. Правило «галерея с ID и папками даёт только ID» из
  8.2c не меняется, его строка отчёта остаётся.
- Инлайн-изображение — `wp-image-N` в теле любой локали. `documentMedia` покрывает ровно документы с
  галереями или инлайн-изображениями: новое поле `inProseAttachmentIds` сверяется точным множеством,
  как `galleryAttachmentIds` (оба необязательны, хотя бы одно непустое).
- Отчёт импорта: строка `drop` с ID документа и ID вложения на каждое снятое инлайн-изображение
  документа, кроме того, что `restore` вернул в страницу.
- `translate` + `published`: все переведённые локали — в `omittedBodies`, пока перевод не утверждён;
  `applyApprovedTranslations` ставит утверждённое тело как сейчас. Draft-статьи и `not-needed` — как
  сейчас.
- Тесты — на синтетических дампах и decisions из `__fixtures__`; ни одного реального слага, ID,
  домена или текста эталона.
- Схема `content-decisions.yaml` и маппинга — в снапшоте migrate-wp; документация входов — 8.2e.

**Never:**

- Не менять ядро (`packages/core`), его схемы и блоки.
- Не трогать адаптеры 8.2b/8.2c, разбор дампа и qTranslate.
- Не закрывать критерии 8.2e (сверка сайта №1, гейт идентичности, описание форматов входов) и
  записи deferred-work с `target: triage`.
- Не выпускать версию ядра или migrate-wp: выпуск — веткой истории после 8.2e.

## I/O & Edge-Case Matrix

| Сценарий | Вход | Ожидаемый результат | Ошибка |
|----------|------|---------------------|--------|
| Две галереи | альбом `[gallery ids="1,2"]…[gallery ids="3,2"]` | `photoIds: [1,2,3]`, обложка 1 | — |
| Первая пустая | `[gallery ids="folder:99"]` (битая), затем `ids="5"` | `photoIds: [5]`, обложка 5 | — |
| Ни одной галереи с фото | — | — | `Error` «no gallery» как сейчас |
| Инлайн в статье | `<img class="wp-image-7">` в статье, decisions без него | — | `decisions:check` ошибка с документом и ID 7 |
| Инлайн покрыт | `documentMedia.inProseAttachmentIds: [7]` | строка `drop` в отчёте импорта, тело без изображения | — |
| Латинское EN, translate | published, EN `Lorem ipsum`, перевод draft | EN-тело опущено (`omittedBodies: [en]`) | — |
| То же, перевод approved | approved EN | EN из перевода | — |
| `restore` About | ссылка `restore`, `canonicalPhotoId`, `placement.<locale>` | About пишется `.mdx`, `<WrapAround imageId>` перед блоком с якорем | якорь не найден в теле — `Error` до записи |

</frozen-after-approval>

## Code Map

- `packages/migrate-wp/src/full-mapping.ts` -- `:383-409` альбомы из `galleries[0]`, `galleryIndex: 0`;
  `:147-165` `untranslatedBodies`/`omittedBodies` (эвристика `isUntranslated`); `:174-200`
  `buildDocuments` (решение статьи с `translationAction` есть здесь).
- `packages/migrate-wp/src/importer.ts` -- `:68-84` `mappingSchema.albums` (`galleryIndex` убрать или
  заменить); `:1114-1118` проверка «Gallery order drift» по одной галерее; `:970-1000`
  `reportGalleries` (образец строк отчёта); `:270-300` `stripNonStructuralMarkup`/`stripPresentation`
  (снимают `<img>`); `:459-492` `serializeLegacyMarkdownDetailed` (блоки, куда вставлять restore);
  `:736-867` `importDocuments`.
- `packages/migrate-wp/src/wordpress/normalize.ts:26-31` -- `galleryPhotoIds` (переиспользовать).
- `packages/migrate-wp/src/content-inventory.ts:36-79` -- `buildMediaIndex`: инлайн `wp-image` только
  у About; расширить на все документы.
- `packages/migrate-wp/src/decisions.ts` -- `:177-255` `aboutMedia` (`restore`, `placement`,
  `canonicalPhotoId`, `stage`); `:257-266` `documentMediaSchema`; `:360-372` `DecisionInventory`;
  `:553-590` проверка целей restore; `:646-676` точное множество `documentMedia`.
- `packages/migrate-wp/src/decisions-review.ts:192-220`, `cli/commands/import.ts:343-412` -- отчёты
  по `aboutMedia`/`documentMedia` (добавить инлайн).
- `packages/migrate-wp/src/cli/commands/import.ts:429-430` -- `documentPath` (`.md` вшит; расширение по документу:
  `.mdx` у About с `restore`, ownership и `--check` берут тот же путь); `:290-340` отчёт и `translationBatch`.
- `packages/migrate-wp/src/language.ts:92-101` -- `isUntranslated` (не менять, перестаёт решать для
  `translate`).
- Фикстуры: `__fixtures__/wordpress/{mysql.sql,dump.ts}`, `__fixtures__/migration/site.ts`;
  тесты `full-mapping.test.ts`, `importer.test.ts`, `decisions.test.ts`, `content-inventory.test.ts`.
- `packages/migrate-wp/api-snapshot/` -- снапшот схемы decisions.
- Не менять: `packages/core`, `media.ts`, `wordpress/mysql-dump.ts`, `qtranslate.ts`,
  `monolingual.ts`.

## Tasks & Acceptance

**Execution:**

- [x] `full-mapping.ts`, `importer.ts` -- альбом из всех галерей; маппинг без `galleryIndex`, сверка
  порядка по объединению.
- [x] `full-mapping.ts` -- `translate` + `published`: все переведённые локали в `omittedBodies`.
- [x] `content-inventory.ts`, `decisions.ts`, `decisions-review.ts` -- инлайн-изображения всех
  документов в inventory, `documentMedia.inProseAttachmentIds` с точной сверкой.
- [x] `importer.ts`, `cli/commands/import.ts` -- строка `drop` на снятое инлайн-изображение; счётчики
  отчёта.
- [x] `importer.ts`, `cli/commands/import.ts` -- `restore` About: `.mdx` и `<WrapAround>` по якорю.
- [x] Фикстуры и тесты матрицы; `pnpm api:snapshot`.

**Acceptance Criteria:**

- [x] Альбом синтетического дампа с двумя галереями содержит фото обеих, без повторов, обложка —
  первое фото первой галереи.
- [x] `decisions:check` падает на документе с инлайн-изображением, не покрытым `documentMedia`, и
  проходит с покрытием; отчёт импорта перечисляет каждое снятое инлайн-изображение.
- [x] Опубликованная статья `translate` с латинским непереведённым EN и draft-переводом импортируется
  без EN-тела; с approved-переводом — с ним.
- [x] Импорт About с `restore` пишет `.mdx` с `<WrapAround imageId>` перед блоком якоря в каждой локали с
  якорем; отсутствующий якорь — ошибка до записи.
- [x] Записи deferred-work 8.1c о галереях, `restore`, инлайн-изображениях и латинском EN закрыты
  (`closed_by`), критерии 8–11 истории 8.2 отмечены в epics.md.
- [x] `pnpm check` и `pnpm build` зелёные.

## Implementation Notes

- Маппинг: у альбома нет `galleryIndex`, состав — `albumPhotoIds` (объединение `galleryPhotoIds` по
  порядку, первое вхождение), импортёр сверяет порядок по тому же объединению. У страницы — новое
  `restores: [{ photoId, attachmentId?, placement }]`, его заполняет `buildFullMapping` из `restore`
  в `aboutMedia` для страницы `aboutMedia.legacyId`; исключённая About с `restore` — ошибка.
- `ImportedDocument.format` (`md` | `mdx`): `mdx` у документа с `restores`; `documentPath` в
  `cli/commands/import.ts` берёт расширение из него (ownership, `--check`), `importedCanonicalIds`
  в inventory читает `.mdx`.
- Якорь ищется в блоках тела (разбиение по пустой строке) с снятыми Markdown-экранами; якорь
  локали с опущенным телом тоже ошибка. Сверх спеки: `restore` на фото, которого нет в
  `mapping.photos`, — ошибка до записи (иначе `<WrapAround>` ссылается на несуществующее фото).
- Строки отчёта: `content.images` / `drop` «inline image of attachment N removed» (по документу,
  уникальные ID всех локалей), `content.<locale>.restore` / `review` для локали без якоря.
- Снапшот: `scripts/lib/api-surface.ts` добавляет `<migration.dataDir>/content-decisions.yaml`
  (`contentDecisionsSchemaFor(['<locale>'])`, ключ `placement` — плейсхолдер локали); маппинг —
  внутренняя структура, не файл сайта, в снапшот не входит.

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind, edge, verification-gap).

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|------|---------|---------|-------------|---------|
| 1 | blind | `importer.ts:1306` — restore фото `current-active`, которого нет в `mapping.photos`, роняет импорт | low | реально, но громко и до записи: `current-active` (`decisions.ts:566-585`) доказывает лишь деривативы, а `<WrapAround>` ядра бросает на фото вне коллекции (`core/src/lib/blocks/managed-image.ts:31`); в фазе миграции коллекцию фото пишет импорт, так что проверка не даёт собрать страницу со ссылкой в пустоту; поддержка фото вне импорта — новое чтение коллекции сайта | reject |
| 2 | blind, edge, vgap | `import.ts:436` — появление или снятие restore после первого импорта меняет путь About `.md`↔`.mdx`, а `expandPreflight` (`import.ts:627`) запрещает снимать владеемый путь | low | реально, но громко («must not remove owned path» с путём) и так же, как до диффа при любом решении, которое убирает документ после импорта (`exclude`); ре-импорт поверх поколения — намеренная редкая операция ADR-0011 (`--bootstrap`), restore решается до первого импорта вместе со сверкой decisions; исправление — переименование путей во владении, новая ветка | reject |
| 3 | blind, edge | `importer.ts:972` — якорь локали с опущенным телом роняет импорт | false | так и задано: замороженное решение — «якорь, которого нет в теле локали, — ошибка до записи», опущенное тело пусто; локаль без якоря даёт строку `review` (`reportInlineImages`) | reject |
| 4 | blind | `importer.ts:845` — якорь, скопированный из текста с жирным или ссылкой, не совпадает с сериализованным блоком | low | реально: `readableText` снимает только `\`-экраны, разметка `**`/`_`/`[..](..)` остаётся; исправление — прямая правка одной функции | patch |
| 5 | blind, edge | `importer.ts:873,516` — строка `drop` подавлена для восстановленного вложения во всех локалях, повторы одного вложения дают одну строку | low | потеря видна: локаль без якоря получает строку `review` «shows no image» (`reportInlineImages`, второй цикл), повторное вхождение того же вложения названо его строкой `drop` с ID; исправление — учёт вхождений по локалям, новая структура | reject |
| 6 | blind | `importer.ts:516` — `wp-image-N` ищется в любом тексте, а не только в разметке изображения | low | то же регулярное выражение, что сверяло About до диффа (`content-inventory.ts`, прежняя строка 63); лишнее совпадение громко падает в `decisions:check`, ничего не теряя; класс `wp-image-N` ставит редактор WordPress, в прозе он не встречается | reject |
| 7 | blind | `full-mapping.ts:170` — у опубликованной статьи `translate` с утверждённым переводом отчёт пишет «body omitted; translation deferred», хотя файл получил перевод | low | реально: `applyApprovedTranslations` меняет `documents`, но не `report`; после правила 8.2d это бывает у каждой такой статьи; исправление — снять строку при применении перевода | patch |

## Verification

**Commands:**

- `pnpm --filter @picasso-ai/astrum-scena-migrate-wp test` -- expected: зелёные, включая матрицу.
- `pnpm check:api-snapshot` -- expected: зелёный после `pnpm api:snapshot`.
- `pnpm check` и `pnpm build` -- expected: зелёные.

Регрессии (продемонстрировать по разу и откатить), с позитивным контролем:

- галереи: вернуть `galleries[0]` → тест двух галерей красный; контроль — фото первой галереи в
  альбоме.
- инлайн: не собирать `wp-image` вне About → тест `decisions:check` зелёный там, где должен падать;
  контроль — inventory About по-прежнему видит свои ID.
- строка `drop`: не писать её → тест отчёта красный; контроль — тело статьи импортировано.
- латинское EN: вернуть `isUntranslated` для `translate` → тест красный; контроль — с approved-переводом
  EN-тело есть.
- `restore`: не применять → тест About красный; контроль — решение `restore` прошло сверку.

Наблюдалось (по разу, правка откачена): `galleries[0]` — тесты двух галерей красные, альбом первой
галереи зелёный; без `wp-image` вне About — тесты inventory и `decisions:check` красные, About
зелёный; без строки `drop` — проверки отчёта красные, тело статьи импортировано; `isUntranslated` для
`translate` — тест латинского EN красный, approved-перевод зелёный; без применения `restore` — четыре
теста restore красные, сверка `restore` зелёная; прежний `readableText` (патч ревью) — тест якоря через
жирный и ссылку красный. Итог: `pnpm check` и `pnpm build` — exit 0 после патчей ревью.
