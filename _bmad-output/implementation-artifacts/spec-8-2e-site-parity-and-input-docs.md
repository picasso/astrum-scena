---
title: '8.2e — migrate-wp: сверка сайта №1, гейт идентичности, документация входов миграции'
type: 'feature'
created: '2026-12-16'
status: 'done'
baseline_commit: 'acfb859493346361e7a82549cbae1e9a32756b5f'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/.cursor/rules/code-style.mdc'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-8-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Три последних критерия истории 8.2 (4, 5, 12). Никто не проверил, что импорт сайта №1
через адаптеры и его конфиг миграции даёт то же, что прежний код эталона. Нет доказательства, что
в коде пакета не осталось имён и категорий сайта №1. Форматы входов миграции (`content-decisions`,
`album-editorial`, `photo-editorial`, `taxonomy-aliases`, `import-translations`,
`publication-input`, `errata`) README перечисляет одной строкой назначения, без схемы и без
примера, поэтому сайт с одним экспортом не дойдёт по документации до первого импорта.

**Approach:** Разовая локальная сверка на реальном дампе. Прежний код эталона и migrate-wp
прогоняются на клонах во временной папке, их корпус и `src/content` сравниваются, каждое
расхождение либо объясняется поведением 8.2a–d, либо исправляется. Код пакета сканируется по
терминам реального корпуса. В README migrate-wp у каждого входа появляется раздел с таблицей
ключей и примером, а тест проверяет, что пример проходит схему.

**Решения владельца (2026-12-16):**

1. Неожиданное расхождение сверки (баг migrate-wp, а не решение 8.2a–d) чинится в этой части
   с тестом на синтетическом дампе; если правка выходит за одну функцию — остановиться и спросить.
2. Пять остальных файлов входов (`album-editorial`, `photo-editorial`, `taxonomy-aliases`,
   `import-translations`, `publication-input`) и `errata.yaml` входят в `MIGRATE_WP_SITE_FILES`:
   изменение их схемы ловит `check:api-breaking`.
3. Спека остаётся целой (≈4000 токенов), без отделения документации в 8.2f.

## Boundaries & Constraints

**Always:**

- Реальный дамп, конфиг и данные сайта №1, а также результаты сверки остаются вне репо, во
  временной папке. В репо (спека, тесты, документация, сообщения) нет ни реальных имён, ни слагов,
  ни ID, ни доменов, ни путей. В спеку попадают только счётчики и обезличенные классы расхождений.
- Эталон (`$REFERENCE_SITE_ROOT`) только читается. Его скрипты запускаются только в `git clone`
  во временной папке.
- База сравнения — свежий прогон прежнего кода на том же дампе, а не закоммиченный `src/content`
  эталона: тот правился после импорта (из 62 владеемых файлов 4 совпадают, 43 правлены, 15 нет).
  В закоммиченном корпусе 4 правки errata: обе стороны получают их одинаково.
- «То же» значит байт в байт после нормализации известных изменений формата. Нормализация:
  `enMissing` → `missing`, снятие `format` и `otherLanguages` в корпусе, переносы путей
  `pages/`→`courses/` и About `.md`→`.mdx` в `src/content`. Все остальные расхождения
  перечислены классами и сопоставлены с решением 8.2a–d, у которого они намеренные: блоки чужих
  языков, пустой EN-блок как `missing`, все галереи альбома, `restore` About, опущенное
  неутверждённое EN-тело, строки `review` у `video` и `drop` у инлайн-изображений.
- `placement` у About на сайте №1 — описания, а не якоря. В копии данных для сверки они
  заменяются якорями из тела, чтобы `restore` прошёл на реальных данных.
- Скан идентичности: каждый слаг, название категории, тега, места, страницы и альбома реального
  корпуса ищется в коде пакета (`packages/migrate-wp/src` без тестов и фикстур) и в его README.
  Попадание убирается из кода. Строки, которые стоит внести в список владельца, называются
  владельцу в чате, не в репо. Постоянные стражи — `check:identity` с его списком и
  `site-literals.test.ts`.
- Документация — в `packages/migrate-wp/README.md`, по образцу раздела `source.yaml`. У каждого
  файла — заголовок, таблица ключей (ключ / что задаёт / обязателен), пример на синтетических
  значениях из `__fixtures__/migration/` и кто его пишет и читает. `packages/core/docs/migration.md`
  в шагах ссылается на эти разделы.

**Never:**

- Не коммитить ничего от сайта №1 и не писать в `$REFERENCE_SITE_ROOT` и `$SITE_REPO_ROOT`.
- Не держать в репо скрипт сверки: проверку, которая не может идти в `pnpm check` или CI, не
  хранят (AGENTS.md).
- Не менять поведение 8.2a–d ради совпадения с эталоном. Намеренное расхождение остаётся, его
  строка — в Verification.
- Не поднимать версии и не писать `UPGRADING.md`: выпуск `0.8.2` — отдельные коммиты цепочки
  выпуска после этой части.
- Не трогать записи deferred-work с `target: triage`.

## I/O & Edge-Case Matrix

| Сценарий | Вход | Ожидаемый результат | Ошибка |
|----------|------|---------------------|--------|
| Пример README верен | yaml-блок раздела файла | проходит схему файла (`contentDecisionsSchemaFor` и т. д.) | — |
| Пример устарел | ключ убран из схемы, пример прежний | тест README красный, называет файл | — |
| Раздела нет | новый ключ в `DATA_FILE` без раздела README | тест красный, называет ключ | — |
| Расхождение сверки | различие, не покрытое нормализацией и списком 8.2a–d | исправление migrate-wp + синтетический тест | — |

</frozen-after-approval>

## Code Map

- `packages/migrate-wp/src/paths.ts:12-22,51` -- `DATA_FILE` и `dataFile`: имена всех входов; тест
  README обходит `DATA_FILE`.
- Схемы: `decisions.ts:325` `contentDecisionsSchemaFor`; `full-mapping.ts:38,60` `albumEditorialSchema`,
  `:67,105` `photoEditorialSchema`; `taxonomy-aliases.ts:7`; `publication-input.ts:50`
  `publicationInputSchemaFor`; `translations.ts:186` `translationsSchemaFor`; `errata.ts:64`
  `errataSchemaFor`; `source-config-schema.ts:35` (уже описан в README).
- Читатели: `import-modes.ts:187-205` (`loadFullInputs`, import читает всё кроме `errata`),
  `content-decisions-io.ts:23`, `content-translations-io.ts:29,89-110` (`refresh-digest` правит
  `sourceDigest`), `cli/commands/errata.ts:16`.
- `packages/migrate-wp/src/__fixtures__/migration/*.yaml`, `site.ts:41-49` (`DATA_FIXTURES`),
  `:182` (`readDataFixture`), `writeMigrationSite` -- синтетические примеры и шаблон корня сайта
  для сверки.
- `packages/migrate-wp/README.md:72-118` -- образец раздела (`source.yaml`); `:120-138` «The
  migration data» (переписать в разделы); `:140-165` таблица прежних имён (сохранить).
- `packages/core/docs/migration.md:44-93,106-112` -- шаги со ссылками на файлы входов.
- `packages/migrate-wp/src/site-literals.test.ts` -- страж литералов; новый литерал сайта, если скан
  его найдёт, добавляется сюда пробой.
- `scripts/lib/api-surface.ts:122-125` `MIGRATE_WP_SITE_FILES`, `packages/migrate-wp/api-snapshot/`
  -- сюда шесть файлов входов (решение 2).
- Сверка (вне репо): эталон — `migration/scripts/normalize-wordpress.ts --sql-zip --wxr --bootstrap`
  и `import-content.ts --fixture`, затем `--full`, cwd = клон. Дамп — ранний экспорт из
  `$LEGACY_EXPORTS_ROOT` эталона, sha256 совпадает с `source-manifest.json`. migrate-wp —
  `normalize --root --bootstrap`, `import --root`. Корень сайта по `writeMigrationSite`: `site.yaml`
  схемы ядра + `config resolve`, словари `schemaVersion: 2`, `legal`, `images-release.json`,
  `masters.jsonl`, prettier-конфиг эталона. Данные эталона переименовать (`s12-content-decisions` →
  `content-decisions`, `s12-publication-input` → `publication-input`) и привести: provenance
  `s8-import`/`s10-publication-input` → `import-confirmation`/`publication-input`,
  `after-s12-images` → `awaiting-images`, цели `pages` курсов → `courses` (decisions и
  translations), `documentMedia.inProseAttachmentIds` у документов с инлайн-изображениями.
  `source.yaml`: `qtranslate`, корни альбомов и статей, `tags`/`places`, `zu-media` с таксономией
  папок и приватным шаблоном, `postFormats: {video: article}`, якоря (водяной знак, динамический
  альбом, About), маркер заглушки.

## Tasks & Acceptance

**Execution:**

- [x] (вне репо) -- сверка по процедуре Code Map; исправления migrate-wp по решению 1 --
  критерий 4.
- [x] (вне репо) -- скан терминов реального корпуса по коду и README пакета; попадания убрать,
  литерал — пробой в `site-literals.test.ts` -- критерий 5.
- [x] `packages/migrate-wp/README.md` -- раздел на каждый файл входа: таблица ключей, пример,
  кто пишет и читает -- критерий 12.
- [x] `packages/migrate-wp/src/readme-examples.test.ts` -- у каждого ключа `DATA_FILE` есть раздел
  README, его yaml-пример проходит схему файла -- страж документации.
- [x] `packages/core/docs/migration.md` -- шаги ссылаются на разделы README.
- [x] `scripts/lib/api-surface.ts`, `pnpm api:snapshot` -- шесть файлов входов в `MIGRATE_WP_SITE_FILES`
  (решение 2); добавление — совместимое изменение снапшота.
- [x] `deferred-work.md`, `epics.md`, `sprint-status.yaml` -- запись 8.1d о форматах входов закрыть
  (`closed_by`), критерии 4, 5, 12 и 1–3, 6–7 (закрыты в 8.2a–c) отметить.

**Acceptance Criteria:**

- [x] В Verification записаны счётчики сверки (документы, фото, альбомы, файлы `src/content`) и
  каждый класс расхождения с решением 8.2a–d, которое его объясняет. Неожиданных расхождений нет.
- [x] Скан терминов реального корпуса по коду и README пакета пуст, `check:identity
  --require-list` зелёный.
- [x] У каждого из семи файлов входа (и `source.yaml`) есть раздел README со схемой ключей и
  примером, тест примеров зелёный, без раздела или с устаревшим примером — красный.
- [x] `pnpm check` и `pnpm build` зелёные.

## Implementation Notes

- Сверка и скан (две задачи «вне репо») выполнены оркестратором до передачи; их итог — ниже и в
  Verification. Исполнитель делает только задачи в репо и в чекбоксах сверки и скана ничего не
  меняет. Исправлений migrate-wp сверка не потребовала (решение 1 не сработало).
- Сверка (2026-12-16): sha256 дампа совпал с `source-manifest.json` эталона. Корпус: 8 файлов
  JSONL, по каждой коллекции тот же состав и порядок (6 альбомов, 19 статей, 10 страниц, 31 фото,
  14 категорий, 18 мест, 33 тега, 69 терминов). Отличия только аддитивные поля 8.2b–c: `root` у
  6 альбомов, `dynamic` и `folderAttachmentIds` у галерей-папок 2 страниц. Правки errata эталона —
  4 RU-тела статей — применены к обеим сторонам.
- `src/content`: 58 файлов против 58, 52 байт в байт. Отличия: 4 курса (8 файлов) лежат в
  `courses/` вместо `pages/`, у 4 RU-файлов курса нет `kind: course` — это перенос курсов в свою
  коллекцию; About стал `.mdx` с `<WrapAround>` перед якорями (`restore`, 8.2d), остальной текст
  тот же.
- Отчёт импорта: 217 строк против 160. Добавлены 50 `review` галерей (пропавшие вложения,
  динамические галереи, фото папок — 8.2c), 10 `drop` инлайн-изображений (8.2d), 1 `review`
  формата `video` (8.2c), 1 `review` локали About без якоря (8.2d). Убраны 5 строк «EN body omitted»
  у статей с утверждённым переводом (патч ревью 8.2d, тела файлов те же).
- Приведение данных сайта №1 к migrate-wp (только в копии): переименования файлов из таблицы README,
  provenance и стадия по новым именам, цели курсов `courses`, `inProseAttachmentIds` у двух
  документов, якоря `placement` у трёх `restore` About, заголовки `schemaVersion` у реестра мастеров,
  дескриптора выпуска и словарей. Это то, что README должен описывать для сайта с прежними данными.
- Скан: 269 терминов реального корпуса (слаги, названия, хосты) по `packages/migrate-wp/src`,
  README, снапшоту и `migration.md`. В коде — только общие слова ядра (portfolio, places, recent
  works, video); в тестах — синтетические страны с другими ID. Литералов сайта нет, списку
  владельца добавлять нечего.

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind, edge, verification-gap — у последнего находок нет).

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|------|---------|---------|-------------|---------|
| 1 | blind | README, вступление «The migration data»: «каждый файл может быть пустым списком» | low | `albumEditorialSchema`/`photoEditorialSchema` требуют `.min(1)` (`full-mapping.ts`), `publicationInputSchemaFor` — `album` и `photos.min(1)` | patch |
| 2 | blind | вступление: `placement` будто бы содержит все локали | low | схема `aboutMedia` принимает подмножество локалей, локаль без якоря даёт строку `review` (8.2d) | patch |
| 3 | blind | таблица `content-decisions`: `documentMedia` без `galleryAttachmentIds`/`inProseAttachmentIds` | medium | `decisions.ts:263-274` требует хотя бы одно, точная сверка множеств; по README запись не составить — критерий 12 | patch |
| 4 | blind | таблица `content-decisions`: нет условий `restore` (`canonicalPhotoId`, `provenance`, `stage`) | medium | `decisions.ts:178-255` требует их у `restore`; без них `decisions:check` падает | patch |
| 5 | blind, edge | таблица `photo-editorial`: `capturedAt` и `placeId` «требуют друг друга» | low | схема принимает любое из двух, абзац под таблицей ей противоречит | patch |
| 6 | blind, edge | `publication-input`: «проверяет только категорию и обложку» | medium | `publication-input.ts:108-127` требует покрыть `album.photoIds` ровно, без лишних; ввод по README падает на импорте | patch |
| 7 | blind | `import-report.json` будто бы в `<reportsDir>` | low | `paths.ts:16-17` кладёт JSON и sidecar в `<dataDir>`, в `<reportsDir>` только `.md` (`:28`) | patch |
| 8 | blind | `import-translations`: не сказано, что `provenance.source` утверждённого перевода — только `owner-review` | medium | `translations.ts:43-44` `TRANSLATION_OWNER_PROVENANCE_SOURCES`; другой источник проходит схему, но падает в сверке | patch |
| 9 | blind, edge | `readme-examples.test.ts` не ловит ключ схемы, которого нет в README | medium | тест сверяет только примеры, новый необязательный ключ проходит молча — страж документации неполон | patch |
| 10 | blind | `epic-8-context.md`: правки разборщика приписаны 8.2d | low | разбор дампа и qTranslate закрыты в 8.2a (`spec-8-2a`), 8.2d — импортёр | patch |

## Verification

**Commands:**

- `pnpm --filter @picasso-ai/astrum-scena-migrate-wp test` -- expected: зелёные, включая тест README.
- `pnpm check:identity --require-list` -- expected: зелёный.
- `pnpm check` и `pnpm build` -- expected: зелёные.

Регрессии (продемонстрировать по разу и откатить), с позитивным контролем:

- пример README: убрать обязательный ключ из примера `content-decisions` → тест красный, называет
  файл; контроль — тест разобрал не меньше семи примеров.
- раздел: удалить раздел `errata.yaml` → тест красный, называет ключ; контроль — остальные разделы
  найдены.
- сверка: перед итоговым прогоном вернуть одно намеренное изменение (например, `galleries[0]`) →
  дифф показывает класс «все галереи альбома»; контроль — нормализованный дифф без изменений пуст
  вне перечисленных классов.

Наблюдалось (по разу, правка откачена): без `extraMasters` в примере `content-decisions` — тест
примеров красный и называет `content-decisions.yaml`, контроль «не меньше семи примеров» зелёный;
переименованный заголовок `errata.yaml` — красный «README has no section for errata.yaml
(DATA_FILE.errata)», остальные разделы найдены. Сверка: сравнение нашло 6 файлов с отличиями
(About `.mdx` с `<WrapAround>`, 4 RU-файла курсов без `kind: course`) — позитивный контроль того,
что дифф смотрит содержимое; контрольный импорт без 4 правок errata падает на протухших
`sourceDigest` переводов — сверка читала исправленный корпус. Возврат `galleries[0]` не
показателен: ни один альбом сайта №1 не меняет состав от всех галерей (файлы альбомов совпали),
поэтому вместо него — контроль errata. Патч ревью №9: строка `locationDrops` убрана из таблицы
`taxonomy-aliases.yaml` — проверка ключей красная и называет `locationDrops`, откачено. После патчей
ревью `pnpm check` (3696 тестов, включая гейт идентичности со списком владельца) и `pnpm build` —
exit 0.

**Manual checks:**

- Сверка: обезличенный протокол — sha256 дампа совпал, счётчики обеих сторон и классы
  расхождений с решениями 8.2a–d — в Implementation Notes (корпус, `src/content` 58/58 и 52 байт в
  байт, отчёт 217/160); неожиданных расхождений нет.
