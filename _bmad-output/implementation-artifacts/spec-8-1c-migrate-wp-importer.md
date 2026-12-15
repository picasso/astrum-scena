---
title: '8.1c — импортёр migrate-wp: import, decisions, translations, errata, masters'
type: 'feature'
created: '2026-12-14'
status: 'done'
baseline_commit: '7ed4181d0190e6e58303d271d9ca6e5c705d996d'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/.cursor/rules/code-style.mdc'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-8-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-8-1b-migrate-wp-package-and-wp-parsing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** В migrate-wp из 8.1b есть только разбор WordPress и `normalize`. Импортёр в `src/content`,
decisions, переводы, errata, publication-input и сопоставление мастеров по-прежнему живут в миграционной
зоне эталона: пути вшиты, в строках устаревшие этапы, тесты читают реальный корпус, режим фикстуры
опирается на реальные WP-ID, а `--check` полного импорта падает на правленом `src/content`.

**Approach:** Перенести остальную миграционную зону в migrate-wp как подкоманды единственного `bin`,
по образцу `normalize`: пути из `migration.dataDir` и `migration.reportsDir`, тесты на синтетическом
дампе и синтетических данных миграции. Попутно закрыть критерии 5, 6, 7, 9–12 истории 8.1. Ядро не
меняется: всё нужное уже есть в `@picasso-ai/astrum-scena/migration` (исследование 2026-12-14).

Решения владельца (2026-12-14):

1. Режим фикстуры удаляется (`content:fixture*`, `--fixture`, `content:import:fixture:check`,
   s8-отчёты, отказ полного импорта без sidecar). `import` сам делает bootstrap, его защита от чужих
   файлов остаётся. Критерий 10 закрыт удалением фикстуры и тестами `decisions:check` в `pnpm check`.
2. Файлы данных и отчётов без этапов: `content-decisions.yaml`, `import-ownership.json`,
   `publication-input.yaml`, `import-report.{md,json}`, `content-review.md`, `translation-review.md`.
   Остальные имена (`import-translations.yaml`, `errata.yaml`, `taxonomy-aliases.yaml`,
   `album-editorial.yaml`, `photo-editorial.yaml`) не меняются. Таблицу соответствия даст 8.1d.
3. `recover-content-links` и его тест не переносятся.
4. Реализация идёт тремя партиями с ревью после каждой, каждая партия — в своей сессии:
   A — `language`, importer, full-mapping, import-modes, content-inventory, decisions,
   publication-input, image-coverage, aliases, подкоманды `import` и `decisions:*`;
   B — translations, errata, подкоманды `translations:*` и `errata:check`, ADR-0011;
   C — `masters:*`, README, CHANGELOG.
   Импортёру A нужны функции перевода (`reconcileTranslations`, `applyApprovedTranslations`), поэтому
   модули `translations.ts` и `content-translations-io.ts` с их тестами переносятся в A, а B добавляет
   review-пакет, подкоманды и errata.

## Boundaries & Constraints

**Always:**

- Подкоманды (имена без префикса `content:`): `import` (`--check`, `--bootstrap`,
  `--expand-ownership`), `decisions:review`, `decisions:check`, `translations:review`,
  `translations:check`, `translations:refresh-digest`, `errata:check`, `masters:match`, `masters:map`.
  Все принимают `--root`; ни одна не читает `process.cwd()` в обход `CliEnv.cwd`.
- Входные данные миграции читаются из `<dataDir>`, отчёты и review-пакеты пишутся в `<reportsDir>`.
  Без раздела `migration:` команда падает так же, как `normalize`.
- Схемы альбома и фото — из `albumSchemaFor`/`photoSchemaFor` с локалями сайта и категориями из
  `loadTaxonomyConfig`; `localizedText(locales)` вместо `localizedTextSchema`. Реестр мастеров — через
  `loadMastersRegistry` ядра.
- `containsRussian`/`countRussianLetters` — свой модуль migrate-wp (`src/language.ts`): из ядра они
  удалены в 6.2.
- `yaml` переходит из devDependencies в dependencies.
- Знание сайта в логике (ru/en, корни, курсы) переносится как есть, его вынесет 8.2. Константы сайта
  (`WATERMARK_LEGACY_ID`, `DYNAMIC_ALBUM`, `ABOUT_PAGE`, `EXTRA_MASTERS_COUNT`) становятся параметрами
  функций со значениями по умолчанию; тесты передают синтетические.
- `import --check` (ADR-0012):
  - всегда проверяет входы и кандидат: сверку переводов, покрытие, decisions;
  - сравнивает байты с `src/content` и sidecar только когда каждый файл sidecar ещё совпадает со
    своим sha256, то есть дерево не правили после bootstrap;
  - иначе печатает, что дерево в рабочем режиме и проекция не сравнивается, и выходит с 0.
- Errata (критерий 9): код отвергает approved-перевод с протухшим `sourceDigest`
  (`reconcileTranslations`), поэтому порядок шагов в `docs/adr/0011-legacy-corpus-errata.md`
  меняется: `refresh-digest` и `translations:check` до `import`. Тест фиксирует отказ.
- Мёртвое удаляется (критерий 12): `translations` в результате `checkFullCandidate`,
  `DecisionInventory.masterExcluded`, скрипт `content:translations:draft`. `stripPresentation`
  остаётся (вторая серия замен снимает закодированные теги), но `&amp;` раскодируется последним.
  `refresh-digest` остаётся ручной процедурой ADR-0011.
- Строки вывода и отчёты без «plan 7», «S6/S8/S10/S12», `S12/4` и `data/migration/…` (критерий 11);
  сообщения называют подкоманды `astrum-scena-migrate-wp`, а не `pnpm content:*`.
- Тесты — на синтетическом дампе 8.1b (через `normalize`) и синтетических decisions, editorial,
  translations, errata, publication-input, aliases, реестре и release-дескрипторе в
  `src/__fixtures__/`. `loadContentInventory` покрыт загрузкой из путей `migration:` (критерий 5).
  `masters:*` тестируются на JPEG, которые тест генерирует `sharp`.
- `masters:match` и `masters:map` экспортируют `main`/чистые функции без top-level `await`.
- `CHANGELOG.md` `[Unreleased]` → `### Added`; README пакета перечисляет подкоманды.

**Never:**

- Не менять `packages/core`, его версию, `UPGRADING.md`, бейджи. Манифест migrate-wp остаётся
  `private`, `0.0.0` (выпуск — 8.1d).
- Не переносить данные сайта, реальный корпус, `content-fixture.ts` с реальными WP-ID.
- Не трогать эталон и репо сайта, не регенерировать там отчёты: регенерация — на синтетике в тестах и
  при переходе сайта (эпик 9).
- Снапшоты CLI и схемы, гейты релиза и документация ядра — 8.1d.
- Не глушить ошибки линтера и типов.

## I/O & Edge-Case Matrix

| Сценарий | Вход | Ожидаемо | Ошибка |
|---|---|---|---|
| Bootstrap | Синтетический корпус и данные, пустой `src/content` | `src/content`, sidecar, отчёт импорта в `reportsDir` | — |
| Повторный импорт без `--bootstrap` | Sidecar есть | Ничего не записано | Код ≠ 0, ADR-0011 |
| `--check` после bootstrap | Дерево не правлено | Сравнение байт, 0 | Дрейф → код ≠ 0 |
| `--check` в рабочем режиме | Один файл `src/content` правлен | Сообщение о рабочем режиме, 0 | — |
| Протухший digest | Approved-перевод, RU-тело изменено | — | `import` и `translations:check` отвергают, называя ключ |
| Errata | `errata.yaml` с неверной записью | — | `errata:check` ≠ 0 со списком |
| decisions-пакет устарел | review-пакет не совпадает с decisions | — | `decisions:check` ≠ 0 |
| Своя раскладка | `dataDir: data/wp`, `reportsDir: reports/wp` | Чтение и запись там | — |
| Нет раздела | Lock без `migration` | Ничего не записано | Код ≠ 0, называет `migration:` |

</frozen-after-approval>

## Code Map

Эталон — `$REFERENCE_SITE_ROOT/migration` (только чтение):

- `lib/importer.ts` (987) — `stripPresentation` `:240-256` (`&amp;` раньше `&lt;` на `:249-250`);
  «S8 mapping» `:142,752,843,892`; `RepresentativeFixture` уже стал `NormalizedCorpus` в
  `packages/migrate-wp/src/legacy-corpus.ts`.
- `lib/import-modes.ts` (378) — пути `:83-88`, «S8 importer» `:75,80`, фикстура
  `loadFixtureCandidate` `:240-258`, `checkFullCandidate` возвращает мёртвое `translations`
  `:332,375`; `reconcileTranslations` бросает `:351-361`.
- `lib/full-mapping.ts` (546) — editorial `:36,66`; `applyApprovedTranslations` `:430-441`.
- `lib/content-inventory.ts` (145) — `loadContentInventory` `:96-141`: normalized JSONL, реестр
  (`loadProductionRegistry` = файл `data/images/masters.jsonl` = `loadMastersRegistry` ядра), sidecar,
  release-дескриптор; `EXTRA_MASTERS_COUNT` `:18`; `masterExcluded` `:106-108,136`.
- `lib/decisions.ts` (683) — пути `:20-21`, константы `:25-27`, enum `'s10-publication-input'`,
  `'s8-import'` `:36-37`, `after-s12-images` `:63-65,126,184`, «plan 7» `:129,543`, «S6» `:403`.
- `lib/decisions-review.ts`, `lib/content-decisions-io.ts`, `lib/publication-input.ts`,
  `lib/image-coverage.ts`, `lib/taxonomy-aliases.ts` (путь `:8`).
- `lib/translations.ts` (484) — путь `:28`, `sanitizedSourceDigest` `:128`, проверка digest
  `:413-421`; `lib/translation-review.ts` — заголовок `S12/4` `:123`, путь `:126`, файл `:15`;
  `lib/content-translations-io.ts`; `lib/errata.ts` — путь `:14`.
- `scripts/import-content.ts` (959) — lock `.cache/content-import` `:41-45`, `ps -o lstart` `:118`,
  отчёты `:487-584`, `--check` `runFullCheck` `:854-875` → `checkOnly` `:754-786`, отказ без sidecar
  `:906-911` (снять, если фикстура удаляется), preflight `:615-627`.
- `scripts/{check-content-decisions,build-content-decisions-review,check-translations,
  build-content-translations-review,check-errata,refresh-translation-digest,match-masters,
  map-found-masters}.ts` — по подкоманде каждый; `match-masters.ts:421` заголовок «S6».
- Тесты: `errata`, `refresh-translation-digest` — синтетика; `translations`, `translation-review`,
  `decisions`, `publication-input` — в памяти с реальными ID (заменить); `importer`, `import-*`,
  `full-mapping`, `taxonomy-aliases`, `image-coverage` — реальные данные (переписать на синтетику).

Репо ядра:

- `packages/migrate-wp/src/cli/run.ts` — реестр `COMMANDS`; `src/cli/commands/normalize.ts` — образец
  `migrationPaths` и отказа без раздела; `src/__fixtures__/wordpress/dump.ts` — `zipDump`, `writeSite`,
  `parseDumpTables`.
- `packages/core/src/migration.ts` — публичный API (только импорт из него).
- `docs/adr/0011-legacy-corpus-errata.md:44-51` — порядок шагов.

## Tasks & Acceptance

**Execution:**

Партия A:

- [x] `packages/migrate-wp/package.json` — `yaml` в dependencies.
- [x] `packages/migrate-wp/src/__fixtures__/` — синтетические данные миграции под ID дампа.
- [x] `packages/migrate-wp/src/{language,importer,full-mapping,import-modes,content-inventory,decisions,decisions-review,content-decisions-io,publication-input,image-coverage,taxonomy-aliases,translations,content-translations-io}.ts` и тесты — перенос по Always и решениям 1–2.
- [x] `packages/migrate-wp/src/cli/commands/{import,decisions}.ts` и регистрация в `run.ts`.
- [x] `packages/migrate-wp/src/stale-strings.test.ts` — проверка строк и `process.cwd()`.

Партия B:

- [x] `packages/migrate-wp/src/{translation-review,errata}.ts` и тесты; `src/cli/commands/{translations,errata}.ts`.
- [x] `docs/adr/0011-legacy-corpus-errata.md` — порядок шагов errata.

Партия C:

- [x] `packages/migrate-wp/src/masters/{match,map}.ts` и тесты; `src/cli/commands/masters.ts`.
- [x] `packages/migrate-wp/README.md`, `CHANGELOG.md`.

**Acceptance Criteria:**

- [x] `pnpm check` и `pnpm build` зелёные; тесты всех подкоманд идут в проекте vitest migrate-wp.
- [x] Каждая строка матрицы покрыта тестом.
- [x] В `packages/migrate-wp/src` нет `migration/data`, `docs/migration`, `data/migration`, `S12/`,
      `plan 7`, метки «S8» с пробелом и `process.cwd()` вне входа `bin` (`src/cli/index.ts`, он
      заполняет `CliEnv.cwd`) — проверяет тест пакета.
- [x] `pnpm check:identity` с локальным списком владельца проходит.
- [x] `git diff --stat packages/core` пуст.

## Implementation Notes

Партия C закрыта 2026-12-15 (проход 3 ревью); критерии приёмки закрыты целиком, после патчей C `pnpm check` (3511 тестов), `pnpm build` и `pnpm check:identity` со списком владельца зелёные, `git diff --stat packages/core` пуст. Партия A закрыта 2026-12-14 (проход 1 ревью), партия B закрыта 2026-12-14 (проход 2 ревью); после патчей B `pnpm check` (3502 теста), `pnpm build` и `pnpm check:identity` со списком владельца зелёные.

Партия A (2026-12-14), решения исполнителя:

- Пути и имена файлов — `src/paths.ts`; локали, категории и схемы сайта — `src/site.ts`.
- Данные без этапов: провенанс `s10-publication-input` → `publication-input`, `s8-import` →
  `import-confirmation`, стадия `after-s12-images` → `awaiting-images` (в таблицу соответствия 8.1d).
- Курсы: у ядра нет `kind` страницы, поэтому преобразованная статья идёт в коллекцию `courses`
  (`src/content/courses/<key>.<locale>.md`), `courseStatus: archive` — только у опорной локали.
- `buildFullMapping` принимает `exclude` для альбома; его фото помечаются как пропущенные.
- ID водяного знака, динамического альбома, страницы About и `EXTRA_MASTERS_COUNT` — параметры с
  прежними значениями по умолчанию; CLI берёт About из `contract.aboutMedia.legacyId`.
- Без sidecar ничего не принадлежит импорту. С sidecar `import --bootstrap` без `--expand-ownership`
  сам расширяет владение на новые пути, как в эталоне.
- `flipStatus` у publication-input удалён: оверлей статус не меняет.
- `decisions:review`/`decisions:check` работают после первого импорта, как в эталоне.
- В синтетический дамп добавлены альбом 1012 и фото 1106/1107: ни один альбом из 8.1b не импортировался.
- Тесты эталона на реальных данных не копировались, а написаны заново на синтетике (меньше по объёму).
- Критерии приёмки закрываются целиком после партии C; для A выполнены все, кроме строк матрицы
  про `errata:check` и `translations:check` (партия B).

Партия B (2026-12-14), решения исполнителя:

- `renderTranslationReview`, `refreshDigestScalar` и `refreshTranslationDigest` — в
  `content-translations-io.ts` рядом с загрузкой входов; подкоманда `translations:refresh-digest`
  только печатает результат и следующий шаг.
- Review-пакет переводов: заголовок без этапа, комментарий «GENERATED FILE» как у пакета decisions,
  группа курсов — `courses` (так целевую коллекцию назвала партия A).
- `errata:check` перечисляет все проблемы схемы строками `путь: сообщение` (`errataIssues`);
  нечитаемый YAML и отсутствующий файл — отдельные сообщения.
- В синтетические данные добавлен `errata.yaml`; `writeMigrationSite` копирует его вместе с остальными.
- ADR-0011: шаги переписаны на подкоманды `astrum-scena-migrate-wp` и пути `<migration.dataDir>`;
  переводы (`refresh-digest`, `translations:review`, `translations:check`) стоят шагом 3, `import
  --bootstrap` — шагом 4. Тест «runs before the import in the errata order» фиксирует отказ импорта и
  порядок.

Партия C (2026-12-15), решения исполнителя:

- `masters:map` принимал `--root` как каталог сверки; теперь `--root` — корень сайта, как у всех
  подкоманд, а каталог сверки — `--reconciliation`, как у `masters:match` и `normalize`. Относительные
  пути обеих команд разрешаются от корня сайта; раздел `migration:` им не нужен: они не читают ни
  `dataDir`, ни `reportsDir`.
- Модули: `src/masters/match.ts` (`matchMasters` и чистые `classifyCandidates`, `matchPhoto`,
  `candidatesCsv`, `proposedMapCsv`, `trackedRows`, `summarizeMatches`), `src/masters/map.ts`
  (`mapMasters`, `masterMapStatus`, `masterMapCsv`, `countByStatus`), общие `sha256File`, `csv`,
  `wordpressKey` — в `src/masters/files.ts`.
- Превью ищется только для JPEG-фото; JPEG без превью — ошибка с WordPress ID (в эталоне падал `sharp`
  на чтении файла). Исключённое фото в pair sheets не попадает: превью у него нет.
- Заголовок HTML-ревью — «Сопоставление мастеров», без «S6». Файлы в `masters-found/wp-NNNNNN/`
  сортируются, чтобы строки `ambiguous` шли в одном порядке.
- `normalize` пишет только JPEG-вложения, поэтому тест `excluded` дописывает PNG-строку в
  `legacy-photos.jsonl`. Изображения тест рисует `sharp` блоками псевдослучайного шума: синусы разных
  частот давали ложное `auto-matched`.

## Spec Change Log

## Review Triage Log

Проход 1, партия A (Codex: blind, edge-case, verification-gap), 2026-12-14. Логика импортёра перенесена
из эталона; «как в эталоне» означает, что то же поведение стоит в `$REFERENCE_SITE_ROOT/migration` по
тем же функциям.

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|---|---|---|---|---|
| 1 | blind | `import-modes.ts:229`: импорт не вызывает `reconcileDecisions`, открытые блокирующие пункты decisions не мешают импорту | medium | Подтверждено: в `checkFullCandidate` (`:225-270`) сверки decisions нет; в эталоне `import-content.ts` её тоже не вызывает. Не вызвано этим переносом | defer → triage |
| 2 | blind | `full-mapping.ts:382`: решение `restore` для медиа About не применяется к странице | maybe-false | Нужно проследить, где `aboutMedia` с `restore` доходит до сериализатора страницы; в эталоне тот же код | defer → 8.2 |
| 3 | blind, edge | `import-modes.ts:244`: переводы применяются после проверок публикации; кириллический EN-заголовок валит кандидата до замены | maybe-false | Нужно проверить, бросает ли `buildFullDraftCandidate` на кириллическом заголовке опубликованного документа; порядок как в эталоне (`import-modes.ts:363`) | defer → triage |
| 4 | blind, edge | `full-mapping.ts:125`: латинское непереведённое EN-тело публикуется при draft-переводе | maybe-false | `englishBodyUntranslated` смотрит только на кириллицу; нужно найти документ с `translate` и латинским RU-телом; как в эталоне | defer → 8.2 |
| 5 | blind | `full-mapping.ts:463`: перевод меняет `documents`, но не `snapshot` | maybe-false | Та же причина, что #3: оверлей перевода не доходит до снимка, который читает гейт; как в эталоне | defer → triage (вместе с #3) |
| 6 | blind | `translations.ts:129`: digest не покрывает excerpt | low | Подтверждено: хэшируются тело и заголовок. Правка формулы обесценит каждый записанный `sourceDigest` данных сайта, а правка excerpt в errata редкая | reject |
| 7 | blind | `translations.ts:182`: относительные ссылки (`guide/`) блокируют перевод | low | Экспорт WordPress пишет абсолютные и корневые ссылки; исправление расширяет список допустимых схем, который охраняет безопасность | reject |
| 8 | blind | `full-mapping.ts:350`: альбом берёт только первую галерею | medium | Подтверждено: `source.galleries[0]`, остальные молча отбрасываются; как в эталоне | defer → 8.2 |
| 9 | blind | `content-inventory.ts:61`: инлайн `wp-image-N` вне About не учитываются | maybe-false | Нужно проверить, снимает ли импортёр такие изображения без записи в отчёт; как в эталоне | defer → 8.2 |
| 10 | blind | `content-inventory.ts:22`: `EXTRA_MASTERS_COUNT = 34` по умолчанию | low | Решение владельца в истории 8.1: знание сайта переносится как есть и уходит в конфиг в 8.2; критерий 8.2 «В коде пакета нет имён, доменов и категорий конкретного сайта» | reject |
| 11 | blind | `import.ts:774`: удалённый файл засчитывается как правка, `--check` проходит | false | Удаление — правка автора в рабочем режиме ADR-0012; строка матрицы «`--check` в рабочем режиме → 0» требует именно этого | reject |
| 12 | blind, edge | `import.ts:706`: журнал пишется сразу в итоговый путь | low | Подтверждено; исправление прямое (временный файл и `rename`) | patch |
| 13 | edge | `import.ts:220-230`: гонка двух процессов за протухшую блокировку | low | Импорт запускает один владелец вручную; исправление — протокол атомарного захвата | reject |
| 14 | edge | `import.ts:725-730`: сбой очистки бэкапов запускает откат при частично удалённых бэкапах | low | Подтверждено: очистка шла внутри `try`. Исправление прямое: staging и бэкапы чистятся после `try`, удаление журнала осталось точкой коммита | patch |
| 15 | edge | `import.ts:774-781`: параллельный импорт во время `--check` | low | `runCheck` проверяет отсутствие журнала и блокировки до чтения (`assertNoTransaction`); оставшееся окно требует блокировки на чтение, а команды запускает один владелец | reject |
| 16 | vgap | Дата активации в `applyPublicationIntent` проверяется только по форме | — | Пробел проверки, принят как подан | patch |
| 17 | vgap | Гейт для опубликованного фото вне альбома не покрыт | — | Пробел проверки, принят как подан | patch |

Проход 2, партия B (Codex: blind, edge-case, verification-gap), 2026-12-14. Дифф только партии B (снимок
дерева до неё).

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|---|---|---|---|---|
| 18 | blind | ADR-0011 `:50,72`: петля идёт через `/translate` и `/fixcontent`, а они правят `src/content`, не журнал и не контракт переводов | medium | Подтверждено: в `packages/core/skills` нет ни `errata`, ни `import-translations`; текст про скиллы был в ADR до переноса | defer → triage |
| 19 | blind | `translations.ts:70`: `translations:check` не проверяет блокирующие проблемы `verifyTranslation` | low | Импорт их проверяет (`full-mapping.ts:436`) и падает громко; в эталоне `check-translations.ts` так же; правка добавляет ветку | reject |
| 20 | blind | `translations.ts:53`: при протухшем digest пакет не рендерится, метка `stale` недостижима из CLI | medium | Подтверждено: `reconcileTranslations` кладёт протухший digest в `errors`, рендер на них бросает; в эталоне так же | defer → triage |
| 21 | blind | `translation-review.ts:66`: в пакете нет RU-excerpt | low | Подтверждено, как в эталоне; правка excerpt редкая (#6), правка добавляет поле в пакет | reject |
| 22 | blind | `translation-review.ts:68`: заголовки и excerpt вставлены как сырой Markdown | low | Значения пишет сам владелец в своём контракте, тела уже в ограде | reject |
| 23 | blind, edge | `content-translations-io.ts:68`: digest-якорь YAML с алиасами меняет чужие записи | low | Контракт якорей не использует; защита — новая ветка | reject |
| 24 | blind, edge | `content-translations-io.ts:81`: параллельная правка контракта во время refresh теряется | low | Команду запускает один владелец вручную, как #13 | reject |
| 25 | blind | ADR-0011 `:56`: «digest покрывает `title`+`content`» неверно | low | Подтверждено: `sanitizedSourceDigest` хэширует тело, заголовок лишь снимает его повтор (`translations.ts:129-131`); правка — формулировка ADR | patch |
| 26 | edge | `content-translations-io.ts:86`: refresh обновляет и draft-перевод | low | Обновление draft нужно (сверка отвергает и протухший draft, как в эталоне), но сводка в `run.ts` говорила «approved» | patch |
| 27 | vgap | EN-заголовок в пакете не проверяется | — | Пробел проверки, принят как подан | patch |

Проход 3, партия C (Codex: blind, edge-case, verification-gap), 2026-12-15. Дифф от коммита партии B.
Логика `masters:*` перенесена из `match-masters.ts` и `map-found-masters.ts` эталона.

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|---|---|---|---|---|
| 28 | blind | `match.ts:144`: JPEG без превью обрывает весь `masters:match` | low | Достижимо (`normalize` пишет «Нет превью» при пропавшем файле), но отказ громкий и называет WP ID, в эталоне был сбой `sharp`; продолжение потребовало бы нового статуса | reject |
| 29 | blind, edge | `match.ts:125`: совпадение имени даёт `auto-matched` даже при втором кандидате с тем же нормализованным именем | maybe-false | Мастера читаются из одного каталога, где точные дубли имён невозможны; неясно, даёт ли `filenameSimilarity` 1 вариантам вроде `x (1).jpg`; как в эталоне (`match-masters.ts:115`). Решит тест с двумя такими файлами | defer → triage |
| 30 | blind, edge | `match.ts:318`: мастера во вложенных каталогах не читаются | low | Как в эталоне; README описывает плоский каталог `--masters` | reject |
| 31 | blind, edge | `map.ts:39`: папки `wp-` с ID длиннее шести цифр пропускаются | low | Подтверждено: `normalize` дополняет до шести цифр, но не обрезает; правка прямая | patch |
| 32 | blind | `map.ts:94`: удалённая папка не даёт строки `missing` | low | Папки создаёт `normalize`, удаляет только владелец; сверка с каталогом — новая логика | reject |
| 33 | blind, edge | `match.ts:386`: повторный запуск оставляет устаревшие листы пар | low | Подтверждено, как в эталоне; правка прямая (очистить каталог листов) | patch |
| 34 | blind | `match.ts:490`: `--tracked-output` может перезаписать реестр | low | README прямо предупреждает; путь задаёт владелец явно | reject |
| 35 | blind | `match.ts:457`: неограниченный параллелизм `sharp` | low | Как в эталоне, где команда прошла на реальном архиве; ограничение — новая логика | reject |
| 36 | vgap | SHA-256 в `master-map.generated.csv` проверяется только по форме | — | Пробел проверки, принят как подан | patch |
| 37 | vgap | `candidates.csv` проверяется только на непустоту | — | Пробел проверки, принят как подан | patch |

## Design Notes

`--check` по sha256 sidecar: sidecar уже хранит хэш каждого принадлежащего импорту файла, поэтому
«дерево не правили после bootstrap» проверяется без нового состояния. Правка одного файла переводит
сайт в рабочий режим ADR-0012, где проекция и `src/content` законно расходятся.

## Verification

**Commands:**

- `pnpm check` — expected: все группы зелёные.
- `pnpm build` — expected: ядро, migrate-wp и демо собраны.

Регрессии, которые нужно показать вживую (команда и наблюдённый сбой — сюда):

- `import` bootstrap: путь вывода вшит обратно → тест «своя раскладка» падает. Контроль: в
  `src/content/albums` ≥ 1 файла.
- `import --check`: сравнение байт снято → тест дрейфа после bootstrap падает; проверка sha256 снята
  → тест рабочего режима падает. Контроль: в рабочем режиме тест видит сообщение о рабочем режиме.
- Протухший digest: проверка `:413-421` снята → тест отказа падает. Контроль: ошибка называет ключ.
- `loadContentInventory`: путь корпуса вшит → тест загрузки падает. Контроль: inventory содержит
  синтетический альбом.
- Тест строк: в `src` вписано `data/migration/x` → тест падает. Контроль: просмотрено > 0 файлов.
- `masters:match`/`map`: пропуск файлов мастеров → CSV пуст и тест падает. Контроль: в CSV ≥ 1 строки.

Наблюдено в партии A (2026-12-14; правка вносилась вживую и откатывалась):

- `pnpm check` — 0, `pnpm build` — 0 (ядро, migrate-wp, демо), `pnpm check:identity` со списком владельца —
  OK, `git diff --stat packages/core` пуст. Проект vitest migrate-wp: 23 файла, 126 тестов.
- Путь sidecar в `import.ts` вшит как `<root>/migration/data/import-ownership.json` → «reads and writes under
  its own migration layout» падает на `existsSync(data/wp/import-ownership.json)`; контроль до неё
  (`src/content/albums` ≥ 1 файла) проходит.
- Вызов `compareProjection` в `--check` снят → «--check fails on a candidate that drifted» падает: код 0
  вместо 1.
- `editedOwnedFiles` заменён пустым списком → «--check in working mode…» падает: вместо сообщения о
  рабочем режиме `Generated content drift`.
- Сравнение `sanitizedSourceDigest` в `reconcileTranslations` снято → «rejects an approved translation whose
  RU source changed» падает: импорт проходит с кодом 0. С проверкой ошибка называет `field-notes`.
- Путь корпуса в `loadContentInventory` вшит как `migration/data/legacy/normalized` → тест загрузки из
  `data/wp` падает с ENOENT; без правки inventory содержит `wp:album:1012`.
- В `src/probe-stale.ts` вписано `data/migration/x` → тест строк падает с хитом
  `probe-stale.ts: data/migration`; проверка «просмотрено > 0 файлов» стоит до списка хитов.
- В `runPublishGateForAllPublished` (`import-modes.ts`) вызов `collectPhotoPublishIssues` для фото вне
  опубликованных альбомов снят → `npx vitest run --project migrate-wp src/import-modes.test.ts -t Cyrillic`
  падает: «promise resolved … instead of rejecting». Контроль: тот же standalone `harbor-pier` с латинским
  заголовком проходит и публикуется.

Наблюдено в партии B (2026-12-14; правка вносилась вживую и откатывалась):

- `pnpm check` — 0 (3502 теста), `pnpm build` — 0, `pnpm check:identity` со списком владельца — OK,
  `git diff --stat packages/core` пуст. Проект vitest migrate-wp: 28 файлов, 171 тест.
- Сравнение `sanitizedSourceDigest` в `reconcileTranslations` снято → падают «rejects an approved
  translation whose RU source changed, naming its key» (`translations:check` выдаёт вместо ошибки
  digest расхождение пакета) и «runs before the import in the errata order». С проверкой ошибка
  называет `"field-notes": sourceDigest is stale`.
- `errataIssues` всегда возвращает пустой список → «fails on wrong entries and lists every problem»
  падает. Контроль: без правки ошибка содержит `2 problem(s)` и строки `corrections.0.kind`,
  `corrections.1.date`.
- Сравнение пакета в `translations:check` снято → «fails the check when the review no longer matches
  the contract» падает.
- Путь журнала в `errata:check` вшит как `<root>/migration/data/errata.yaml` → падает только «reads under
  its own migration layout» (код 1 вместо 0); остальные тесты errata на раскладке по умолчанию проходят.

Наблюдено в партии C (2026-12-15; правка вносилась вживую и откатывалась):

- `pnpm check` — 0 (3511 тестов), `pnpm build` — 0, `pnpm check:identity` со списком владельца — OK
  (12 записей), `git diff --stat packages/core` пуст. Проект vitest migrate-wp: 30 файлов, 180 тестов.
- Фильтр файлов мастеров в `listMasters` (`match.ts`) и в `mapMasters` (`map.ts`) заменён на `false` →
  падают «proposes a master by name and by image…» (`masterPath` пуст вместо `harbor-01.jpg`) и «maps
  one dropped master as found…» (7 строк CSV вместо 8). Контроль: без правки в предложенной карте
  строка на каждое фото, в карте найденных — строка `found` для `wp-001101`.

- Патчи ревью B (проход 2): EN-заголовок проверяется внутри секции `field-notes` — с заголовком-константой в
  `translation-review.ts` тест «marks an approved entry» падает; сводка `translations:refresh-digest` без
  «approved»; ADR-0011 говорит, что digest — хэш RU-тела, а `title` и `excerpt` гейт не ловит.
- Патчи ревью C (проход 3): папки `wp-` с ID длиннее шести цифр попадают в карту; `pair-sheets` очищается
  перед записью; тест `masters:map` сверяет SHA-256 с независимо посчитанным, тест `masters:match` —
  строки `candidates.csv` фото 1102 (ранги 1–3, мастер `DSC_7731.jpg`, статус).
