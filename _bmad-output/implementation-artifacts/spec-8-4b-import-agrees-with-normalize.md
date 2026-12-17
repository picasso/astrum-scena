---
title: '8.4b — импорт согласован с normalize, конфигом источника и decisions'
type: 'bugfix'
created: '2026-12-17'
status: 'done'
baseline_commit: '5ca26267976ea3135e34223d612d66938711bc0d'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/.cursor/rules/code-style.mdc'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-8-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** импорт migrate-wp расходится с тем, что видели normalize и `decisions:check`. Normalize
кладёт в `photo.albumIds` объединение вложений, папок и галерей с `tag=`, а импортёр берёт «вложения,
иначе папки» и тегов не знает (R3). Манифест корпуса не помнит `source.yaml`, и правка конфига после
normalize молча меняет импорт (R5). Пути опций резолвятся то от cwd, то от корня сайта, а корень
`--root` вычисляется в семи местах (R8). `import` не сверяет decisions: открытые блокирующие пункты и
решения без источника его не останавливают (deferred 8.1c). Оверлей утверждённого перевода
применяется после проверок публикации и не меняет `snapshot`, поэтому кириллический EN-заголовок
валит кандидата до замены (deferred 8.1c).

**Approach:** одна функция состава галереи в normalize, которой пользуются и normalize, и импортёр;
фото, которое правило галереи оставило вне альбома, — строка отчёта импорта. Normalize пишет в
манифест digest каждого верхнего ключа разобранного `source.yaml`; `import` и `decisions:check`
сравнивают и называют разошедшиеся ключи. `run.ts` вычисляет корень один раз и передаёт его командам
в контексте; все пути опций резолвятся от одной базы. Сверка decisions выносится из `decisions:check`
в общую функцию, которую вызывает и `checkFullCandidate`. Утверждённый перевод входит в документы до
`buildImportCandidate`, так что проверки публикации и `snapshot` видят утверждённый текст.

**Решения владельца (2026-12-17):**

1. R8: все относительные пути опций резолвятся от cwd (`--reconciliation`, `--masters`,
   `--tracked-output` у `masters:*` меняют базу; `normalize` не меняется); `--root` — тоже от cwd.
   Тексты `OPTION_DESCRIPTIONS` говорят «from the current directory».
2. R3: состав галереи — вложения, иначе фото её папок, иначе фото с её тегом (правило импортёра).
   Normalize перестаёт добавлять фото папок и тега к галерее с вложениями; такие фото — строки
   `review` отчёта импорта.

## Boundaries & Constraints

**Always:**

- Ядро не трогается: правки только в `packages/migrate-wp`, импорт ядра — через
  `@picasso-ai/astrum-scena/migration`; `migrate-wp-boundary.test.ts` зелёный.
- Ожидаемые значения в тестах — из фикстур и констант, не литералами.
- Сообщения CLI — по-английски; новые отказы называют файл и команду, которая чинит (`normalize`).
- `--check` и `--bootstrap` проходят через те же новые проверки, что и обычный `import`.
- Выпуск migrate-wp и ядра (`0.8.4`) — после 8.4c; версии здесь не меняются.

**Never:**

- Не трогать 8.4c (S5, A4, errata, `translations:review`, `masters:match` auto-matched) и R9–R12.
- Не добавлять отдельный гейт в `scripts/`: проверки живут в командах migrate-wp и их тестах.
- Не хешировать сырые байты `source.yaml`: комментарии и пробелы не должны валить импорт.
- Не делать отсутствие digest в манифесте молчаливым проходом.

## I/O & Edge-Case Matrix

| Сценарий | Вход / состояние | Ожидаемо |
|----------|------------------|----------|
| Галерея только с `tag=` | альбом `[gallery tag="dusk"]`, фото с тегом dusk | фото в `albumIds` корпуса и в `photoIds` альбома импорта |
| Вложения и тег | `[gallery ids="1101" tag="dusk"]`, фото 1102 с тегом | 1102 нет ни в `albumIds`, ни в альбоме; строка отчёта `review` называет 1102 и галерею |
| Конфиг изменён | после normalize правка `media` в `source.yaml` | `import`, `import --check`, `decisions:check`: exit 1, текст называет `media` и `normalize` |
| Только комментарий | в `source.yaml` добавлен комментарий | проходит |
| Манифест без digest | корпус старого normalize | exit 1, текст просит перезапустить `normalize` |
| Открытый блокер | у решения `reviewItems: [..]` | `import` exit 1 с тем же текстом, что `decisions:check` |
| Решение без источника | опубликованное намерение без owner-provenance | `import` exit 1 |
| Кириллический EN | опубликованная статья, `title.en` кириллицей, перевод утверждён | кандидат строится; `snapshot.articles` и `documents` несут утверждённый заголовок |
| Тот же, перевод — draft | как выше, без утверждения | прежний отказ «still holds ru text» |
| Пути | cwd ≠ корень сайта, относительные пути опций | все резолвятся от cwd, корень — от cwd через `--root` |

</frozen-after-approval>

## Code Map

Пути от `packages/migrate-wp/src`.

- `wordpress/normalize.ts:17-31` `GalleryRef`, `galleryPhotoIds`; `:264-276` `resolveFolders`
  (`folderAttachmentIds`); `:323-361` `albumByPhoto` (объединение + `derivedAttachmentIds` по тегу,
  `source.taxonomies.tags`). Добавить в `GalleryRef` поле `tagAttachmentIds?` (ставит normalize, как
  `folderAttachmentIds`), `galleryPhotoIds` берёт его третьим; `albumByPhoto` строится через
  `galleryPhotoIds`. Схема — `legacy-corpus.ts:~38-44` `galleryRefSchema`.
- `importer.ts:511` `albumPhotoIds`, вызовы `full-mapping.ts:438`, `importer.ts:1219`; отчёт
  `reportGalleries` (`importer.ts:~1077-1105`) уже пишет «photos of media folders … not added» —
  добавить такой же `review` для фото тега, оставленных правилом.
- `cli/commands/normalize.ts:~503-534` манифест `source-manifest.json` в `paths.legacy` (литерал,
  читателей нет); `:452` `loadSourceConfig`; `:68` и `masters/files.ts:6` — дубли sha256 потока.
  Добавить `sourceConfig: { keys: { <ключ>: sha256 стабильного JSON } }`; читатель и сравнение —
  новый модуль рядом с `source-config.ts`, ключи из `SourceConfig`.
- `source-config.ts:78` `loadSourceConfig`; вызовы: `decisions.ts:45` (`decisions:check`, `load`),
  `import-modes.ts:207` `loadFullInputs`, `__fixtures__/migration/site.ts:213` (фикстура строит корпус
  без normalize — ей нужен манифест с digest).
- `import-modes.ts:~230` `checkFullCandidate`: после `loadFullInputs` — проверка digest и сверка
  decisions (до `buildFullDraftCandidate`); оба `runCheck`/`runWrite` (`cli/commands/import.ts:788,826`)
  идут через неё.
- `decisions.ts:439` `reconcileDecisions` → `{errors, blocking, counts}`; `cli/commands/decisions.ts`
  `load` (сверка `anchors.about` с `aboutMedia.legacyId`, `loadContentInventory`) и `decisionsCheck`
  (тексты отказа). Вынести «загрузить инвентарь + сверить + бросить на errors/blocking» в функцию,
  которую зовут обе команды. Проверить первый `--bootstrap`: правило «published target must be
  imported» читает sidecar (`importedCanonicalIds`), которого ещё нет.
- `full-mapping.ts:499` `applyApprovedTranslations` (меняет только `documents`, title/excerpt/body);
  `importer.ts:599` `assertTranslated`, `:915` `importDocuments`, `:1114` `entriesOf`, `:~1325`
  `snapshot`. Утверждённый текст подставляется в документы маппинга до `buildImportCandidate`;
  снятие строк «body omitted» из отчёта сохраняется.
- `cli/run.ts:25-35` `CliContext`, `:163-168` корень гейта; копии корня: `commands/masters.ts:12`,
  `decisions.ts:37`, `translations.ts:~35`, `errata.ts:15`, `import.ts:864` `workspaceOf`,
  `normalize.ts:436-449`. `CliContext` получает `root`; `masters.ts:15` `resolveOption` и замыкание
  `resolve` normalize — одна функция. `registry.ts:105-126` `OPTION_DESCRIPTIONS` — тексты баз
  (влияют на снимок API migrate-wp — обновить снимок).
- Тесты: `wordpress/normalize.test.ts` (87, 171), `importer.test.ts`, `full-mapping.test.ts` (206,
  258), `import-modes.test.ts`, `cli/commands/{normalize,import,decisions,masters}.test.ts`.
- Документация: `skills/import-wp/SKILL.md`, `README.md` migrate-wp, `docs/adr/0011-*` (строка о
  манифесте), если описывают базу путей или манифест; `CHANGELOG.md` `[Unreleased]` — одна запись
  `### Fixed`.
- `_bmad-output/planning-artifacts/epics.md` 8.4, критерии 3, 5, 8, 11, 12 — отметить по итогу;
  пять записей `deferred-work.md` (две из 8.1c — closed_by этим спецом).

## Tasks & Acceptance

**Execution:**

- [x] `wordpress/normalize.ts`, `legacy-corpus.ts`, `importer.ts` + тесты -- одна функция состава,
  отчёт о фото вне альбома.
- [x] `cli/commands/normalize.ts`, новый модуль digest, `import-modes.ts`, `cli/commands/decisions.ts`,
  фикстура `__fixtures__/migration/site.ts` + тесты -- digest `source.yaml`.
- [x] `decisions.ts`/`cli/commands/decisions.ts`, `import-modes.ts` + тесты -- сверка decisions в импорте.
- [x] `full-mapping.ts`, `importer.ts` + тест с кириллическим EN -- оверлей до проверок.
- [x] `cli/run.ts`, `registry.ts`, команды + тест cwd ≠ корень -- одна база путей, корень один раз.
- [x] `SKILL.md`, README, ADR-0011, `CHANGELOG.md`, `epics.md`, `deferred-work.md` -- по итогу.

**Acceptance Criteria:**

- [x] Normalize и импортёр получают состав галереи из одной функции, включая `tag=`; фото, которое
  правило оставило вне альбома, — строка `review` отчёта импорта.
- [x] Манифест хранит digest ключей `source.yaml`; `import`, `import --check` и `decisions:check`
  падают на изменённом конфиге или манифесте без digest и называют ключи и `normalize`.
- [x] Все относительные пути опций резолвятся от одной базы, корень сайта вычисляется один раз в
  `run.ts`, тест с cwd ≠ корень это проверяет.
- [x] `import` останавливают открытые блокирующие пункты и решения без источника, с текстом
  `decisions:check`.
- [x] Утверждённый перевод применяется до проверок публикации и меняет `snapshot`; тест с
  кириллическим EN-заголовком это проверяет.
- [x] `pnpm check`, `pnpm build` и `pnpm demo:packed` зелёные.

## Implementation Notes

- Состав галереи: `galleryPhotoIds` (`wordpress/normalize.ts`) — вложения, иначе `folderAttachmentIds`,
  иначе новое `tagAttachmentIds` (normalize ставит его любой галерее с `tag=`, как папки). `albumByPhoto`
  normalize и `albumPhotoIds` импортёра идут через неё; `reportGalleries` пишет `review` «photos N of
  tag "x" not added: the gallery names attachments|media folders» и «photos N of media folders F not
  added: the gallery names attachments» — только для фото вне `galleryPhotoIds`.
- Digest: новый `source-config-digest.ts` — sha256 стабильного JSON каждого верхнего ключа разобранного
  `SourceConfig`, в манифесте `sourceConfig.keys`. `assertSourceConfigUnchanged` зовут `checkFullCandidate`
  и `load` у `decisions:*`. Фикстура `__fixtures__/migration/site.ts` уже строит корпус через `normalize`,
  так что правка ей не понадобилась. Дубль sha256 потока в normalize заменён на `masters/files.ts`.
- Сверка decisions: `decisions-gate.ts` — `reconcileSiteDecisions` (якорь About, инвентарь, сверка) и
  `decisionsFailure` (текст `decisions:check`). Первый `--bootstrap`: с `importing: true` канонические цели
  контракта считаются импортированными (sidecar ещё нет; кандидата с контрактом сверяет
  `reconcileFullCandidate`), иначе первый импорт синтетического сайта падал на «neither imported nor in
  the active image set». Тест «published photo without active images» теперь ловит сверка decisions
  (`current-active … not present in the active image descriptor`), раньше `assertPublishedMediaCovered`.
- Перевод: `applyApprovedTranslations` удалён; `buildFullMapping` (новое необязательное
  `FullMappingInputs.translations`) проверяет утверждённые записи и кладёт текст в
  `approvedTranslations` маппинга документа; `importDocuments` берёт из него title/excerpt/body до
  `assertTranslated`, пропускает эти локали в отчёте о переводе и не пишет для них «body omitted».
- Пути: `CliContext.root` считается в `run.ts` один раз (`optionPath` в `cli/option-path.ts`: в
  `registry.ts` импорты запрещены тестом); `masters:*` резолвят опции от cwd. Тексты
  `OPTION_DESCRIPTIONS` изменены, `pnpm docs:reference` переписал `packages/core/docs/reference/migrate-wp-cli.md`
  (файл ядра, генерируется из реестра migrate-wp); снимок `cli.json` не изменился (тексты в него не входят).
- В тесте расширения владения (`import.test.ts`) фото 1103 получило строку реестра мастеров: сверка
  decisions в импорте требует мастер у импортируемого фото.

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind, edge, verification-gap).

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|------|---------|---------|-------------|---------|
| 1 | blind | `albumIds` получает альбом дважды, если фото в двух галереях альбома | false | `normalize.ts` при сборке фото пишет `albumIds: [...new Set(albumByPhoto.get(id) ?? [])]` — дубли снимаются | reject |
| 2 | blind | `content-inventory.ts` `galleryIds` берёт только `attachmentIds`: фото галерей документов из папок и тега не входят в сверку `documentMedia` | medium | `content-inventory.ts:37-38` (`galleryIds`) не менялся в этом диффе и не зовёт `galleryPhotoIds`; R3 касается состава альбома, а не медиа документов | defer |
| 3 | blind | то же для галерей About (`aboutGalleries`, фильтр пустых сдвигает позиции) | medium | `content-inventory.ts:63-65`, та же причина, что №2 | defer (с №2) |
| 4 | blind, edge | строка «photos of media folders … not added» срабатывает, даже когда все фото папок есть среди вложений, и не называет оставленные фото | low | условие проверяет только непустоту обоих списков (`importer.ts`, `reportGalleries`); правка — сравнить с `galleryPhotoIds`, как у строки тега | patch |
| 5 | blind | фото тега, взятое другой галереей того же альбома, всё равно попадает в отчёт как «not added» | low, отклонено | `reportGalleries` судит галерею, а не альбом: строка верна для галереи, фото в альбоме есть; учёт всего альбома — новый проход по альбомам ради строки `review`, а такой альбом (тег и вложения одного фото в разных галереях) — редкость | reject |
| 6 | blind | `tagMembers` обходит все вложения для каждой галереи с тегом | low, отклонено | прежний код делал тот же обход `attachmentRows` для каждой галереи альбома (`normalize.ts`, удалённый `derivedAttachmentIds`); normalize запускается разово, на сайтах владельца — тысячи вложений и десятки галерей с тегом | reject |
| 7 | blind | `epic-8-context.md` относит оверлей перевода и к 8.4b, и к 8.4c | low | строка 25 контекста называла оверлей в 8.4c, а критерий 10 (A4) — в 8.4b, вопреки разбиению в `epics.md` | patch (исправлено оркестратором) |
| 8 | verification-gap | нет теста галереи без вложений с папкой и тегом сразу: перестановка приоритета папка/тег остаётся зелёной | gap | заявлено слоем по `normalize.test.ts:87,159` и `importer.test.ts:265` | patch |

Патчи 4 и 8 применены (тот же субагент реализации): строка о фото папок называет только фото, которых
нет в `galleryPhotoIds`, и только когда они есть; тесты галереи «папка + тег без вложений» в normalize
и импортёре (красные при перестановке приоритета). №7 исправлен в контексте эпика. №2–3 —
`deferred-work.md`, `target: triage`.

## Verification

**Commands:**

- `pnpm check` -- expected: зелёный.
- `pnpm build` -- expected: зелёный.
- `pnpm demo:packed` -- expected: зелёный (`errata:check` открытой фазы проходит).

Для каждой новой или изменённой проверки здесь записываются регрессия (поломка продукта,
демонстрируется один раз и откатывается) и положительный контроль.

Прогон 2026-12-17: `pnpm check` (3741 тест), `pnpm build`, `pnpm demo:packed` — зелёные.

- Состав галереи: регрессия — `galleryPhotoIds` без ветки тега → 3 теста normalize/importer красные;
  контроль — галерея только с `tag=` даёт фото в `albumIds` и `photoIds`, вложения + тег — строка `review`.
- Порядок «папки, затем тег»: регрессия — в `galleryPhotoIds` тег поставлен перед папками → 2 теста
  красные (normalize: галерея папки и тега берёт фото тега; importer: альбом и строка отчёта); контроль —
  галерея без вложений с папкой и тегом берёт фото папки, отчёт `review` называет оставленные фото тега.
- Строка о фото папок: называет только фото папок вне `galleryPhotoIds` (их ID); контроль — папка,
  чьи фото все среди вложений, строки не даёт.
- Digest и сверка decisions: регрессия — в `checkFullCandidate` убраны проверка digest и бросок на
  `decisionsFailure` → 5 тестов красные (изменённый `media`, манифест без digest, блокер, источник не
  владелец, фото без активных изображений); контроль — комментарий в `source.yaml` проходит
  `import --check`; текст блокера у `import` и `decisions:check` совпадает.
- Первый импорт: регрессия — `importing: false` → 24 теста `import.test.ts` красные; контроль — первый
  `import` синтетического сайта проходит.
- Перевод: регрессия — заголовок без утверждённого текста → тест кириллического EN красный; контроль —
  draft-перевод даёт прежний отказ «en title still holds ru text».
- Пути: тест `masters:*` идёт с `--root site` и относительными `--reconciliation`, `--masters`,
  `--tracked-output` от cwd ≠ корень (со старой базой от корня путь `site/reconciliation` не существует).

После патчей ревью (2026-12-17): `pnpm check` exit 0 (288 файлов, 3743 теста), `pnpm build` exit 0,
`pnpm demo:packed` exit 0 со строкой «astrum-scena-migrate-wp errata:check passes the open phase».
