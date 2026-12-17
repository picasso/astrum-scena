---
title: '8.4a — релиз двух пакетов вместе и конец фазы миграции'
type: 'bugfix'
created: '2026-12-16'
status: 'done'
baseline_commit: '3b17dda628bc79280fe53c57bec2af8dce8bf08b'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/.cursor/rules/code-style.mdc'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-8-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** ретро эпика 8 (R1, R2, R4, R6, R7) нашла дыры на конце фазы миграции. Сообщения о
закрытой фазе называют `site.yaml`, хотя решает `site.lock.yaml`. Прерванный импорт после закрытия
нельзя откатить, потому что гейт закрытой фазы отказывает раньше отката. Поле `phase` расширения
принимает любую строку, и опечатка делает пакет вечным. Обход упакованного демо в открытой фазе не
запускает ни одной настоящей команды migrate-wp. Кроме того, `release:check` не проверяет в своём
шаге версий, что ядро и migrate-wp выходят одной версией.

**Approach:** сообщения называют `site.lock.yaml` и шаг `config resolve`. При закрытой фазе
`import` только откатывает незавершённую транзакцию, а остальные команды называют её в отказе. Шаг
закрытия в skill и в гайде начинается с `import --check`. Поле `phase` проверяется по списку
известных фаз. Обход упакованного демо в открытой фазе запускает `errata:check` на настоящем журнале.
Шаг версий `release:check` сверяет версии двух пакетов между собой.

**Решения (владелец заранее подтвердил 8-4a и разрешил идти без чекпоинтов, 2026-12-16; выбор
сделал агент, владелец проверяет утром):**

1. R1: проверка уже есть — `check:api-breaking` (`sharedVersionErrors`, с `c3cfd68`). Она идёт в CI
   на каждом PR и первым шагом `release:check`. Ретро смотрело только на `packageVersionErrors`.
   Здесь добавляется сверка версий в шаг `package versions` `release:check` той же функцией: шаг,
   названный по версиям, падает сам и называет оба пакета. Нового гейта нет.
2. R2: выбрана ветка критерия «сообщения называют файл, который решает, и шаг `config resolve`».
   Чтение `site.yaml` вне resolve запрещено гейтом `scripts/site-yaml-readers.test.ts` (решение
   владельца в 8.3, триаж №1–2). Сверка лока с `site.yaml` в migrate-wp потребовала бы загрузки
   черновиков ядра (`loadDrafts`), этого здесь не делаем.
3. R4: ветка «откат остаётся доступным» плюс предохранитель в процедуре закрытия. При закрытой фазе и
   существующем журнале или замке в `.cache/content-import` команда `import` выполняет только откат
   (`recoverIfNeeded`), пишет об этом и возвращает 1. Она не строит кандидата и ничего не публикует.
   Шаг 5 `import-wp` и раздел закрытия `docs/migration.md` начинаются с `import --check`: он падает
   на незавершённой транзакции (`assertNoTransaction`).
4. R6: известные фазы — список из одной `migration`. Неизвестная фаза валит `install` и гейты с
   текстом, который называет пакет и допустимые фазы.
5. R7: в открытой фазе упакованный сайт получает секцию `migration:` и журнал `errata.yaml` с одной
   правкой на опорной локали демо (её берём из конфига демо, не литералом). Затем `errata:check`
   читает лок через упакованное ядро; ожидается exit 0 и `corrections: 1`.

## Boundaries & Constraints

**Always:**

- `site.yaml` читает только resolve; `site-yaml-readers.test.ts` не расширяется.
- Ядро не знает migrate-wp: путь `.cache/content-import` и откат остаются в migrate-wp;
  `migrate-wp-boundary.test.ts` зелёный.
- Откат при закрытой фазе не пишет ничего, кроме восстановления из резервных копий журнала, и не
  трогает `src/content` сверх отката.
- Ожидаемые значения в обходе демо и в тестах берутся из конфигов и констант, а не из литералов.
- Выпуск ядра и migrate-wp (`0.8.4`) делается после 8.4c; здесь версии не меняются.

**Never:**

- Не добавлять отдельный гейт: проверки встраиваются в `release:check`, `install` и
  `check core-version`, а также в обход упакованного демо.
- Не менять семантику `isMigrationClosed` (корень без лока считается открытым).
- Не трогать R3, R5, R8 (`--root` и корень в шести местах) — это 8.4b.

## I/O & Edge-Case Matrix

| Сценарий | Вход / состояние | Ожидаемо |
|----------|------------------|----------|
| Закрыто, транзакции нет | `closed: true` в локе, команда migrate-wp | exit 1, текст называет `site.lock.yaml` и `astrum-scena config resolve` |
| Закрыто, журнал остался | `closed: true`, `journal.json` и резервные копии | `import`: откат, сообщение «rolled back», exit 1, журнала больше нет; любая другая команда: отказ называет незавершённую транзакцию и `import` |
| Закрыто, только замок | `closed: true`, замок без журнала | `import` снимает протухший замок (как сейчас `acquireLock`), exit 1 |
| Кривое поле | `"astrum-scena": { "skills": 1 }` или `"phase": "migratoin"` | `install` и `check core-version` падают и называют пакет; для фазы — список известных |
| Версии разошлись | ядро `0.8.4`, migrate-wp `0.8.3` | шаг `package versions` `release:check` красный и называет оба пакета |
| Открытая фаза, упакованное демо | секция `migration:`, `errata.yaml` с одной правкой | `errata:check` exit 0, `corrections: 1` |

</frozen-after-approval>

## Code Map

- `scripts/release-check.ts` `packageVersionsStep` -- цикл по `PACKAGES`; вынести решение в
  `scripts/lib/release-check.ts` (функция над списком `{label, from, to, name}` → ошибки), добавить
  `sharedVersionErrors` из `scripts/lib/upgrading.ts:293`; тест в `scripts/release-check.test.ts`.
- `packages/migrate-wp/src/cli/run.ts:61-63,140` `CLOSED_PHASE`, проверка `isMigrationClosed` --
  текст про лок; ветка отката для `import` и упоминание незавершённой транзакции для других команд.
- `packages/migrate-wp/src/cli/commands/import.ts` -- `CACHE_DIR` (47), `acquireLock` (~160),
  `recoverIfNeeded` (~262), `runImport` (~858), `assertNoTransaction` (~658). Экспортировать
  функцию «есть ли незавершённая транзакция» и «только откат» (замок → `recoverIfNeeded` → снять
  замок), не дублируя пути воркспейса. Тесты рядом в `import.test.ts`: шов `interruptAfter`
  оставляет журнал (строка 62).
- `packages/core/src/cli/install/commands/install.ts:27`,
  `packages/core/src/cli/commands/check-core-version.ts:109` -- `migration.closed in site.yaml` →
  `site.lock.yaml` (`SITE_LOCK_PATH`) и шаг `config resolve` (`RESOLVE_HINT`, `config/lock.ts:33`).
- `packages/core/src/cli/install/bundle.ts:152-192` `MIGRATION_PHASE`, `extensionOf` -- список
  известных фаз и ошибка для неизвестной. Тесты: `install-commands.test.ts` (`addExtension`, ~84) и
  `check-core-version.test.ts` (`addExtension`, ~203) — кривое поле (`skills` не строка, `phase` не
  строка, неизвестная фаза).
- `scripts/build-demo-from-pack.ts:243-420` `closedMigrationConfig`, `MigrationPhaseRuns`,
  `migrationPhaseProblems`, `assertMigrateWpPacked` -- открытая секция, журнал errata, прогон
  `errata:check` (`openCommand`); тест хелперов в `scripts/build-demo-from-pack.test.ts` (~3229).
  Формат журнала: `packages/migrate-wp/src/errata.ts:64-70`, пример —
  `src/__fixtures__/migration/errata.yaml`.
- Тексты ожидания в тестах, которые меняются вместе с сообщениями: `install-commands.test.ts:362`,
  `check-core-version.test.ts:243`, `build-demo-from-pack.ts:300-312`,
  `migrate-wp/src/cli/commands/import.test.ts` (закрытая фаза).
- Документация: `packages/migrate-wp/skills/import-wp/SKILL.md` (фаза 5, ~120),
  `packages/core/docs/migration.md` («Closing the phase», ~149), `packages/migrate-wp/README.md`,
  если там описано закрытие; `packages/core/docs/tooling.md`, если цитирует сообщения. Для поля
  `phase` — описание поля расширения там, где оно есть (`grep '"phase"' packages/core/docs`).
- `CHANGELOG.md` `[Unreleased]` -- одна запись `### Fixed` на часть (запись `/ver` объединит).
- `_bmad-output/planning-artifacts/epics.md` 8.4, критерии 1, 2, 4, 6, 7 -- отметить по итогу.

## Tasks & Acceptance

**Execution:**

- [x] `scripts/lib/release-check.ts`, `scripts/release-check.ts`, `scripts/release-check.test.ts` --
  шаг версий сверяет версии пакетов между собой.
- [x] `packages/core/src/cli/install/bundle.ts` + тесты install и core-version -- известные фазы,
  кривое поле.
- [x] `install.ts`, `check-core-version.ts`, `run.ts` + их тесты -- сообщения называют лок и resolve.
- [x] `import.ts`, `run.ts`, `import.test.ts` -- откат при закрытой фазе, отказ других команд
  называет транзакцию.
- [x] `scripts/build-demo-from-pack.ts` + тест -- `errata:check` в открытой фазе.
- [x] `SKILL.md`, `docs/migration.md`, README, `CHANGELOG.md` -- `import --check` перед закрытием,
  лок решает, откат при закрытой фазе.
- [x] `epics.md` -- критерии 1, 2, 4, 6, 7.

**Acceptance Criteria:**

- [x] `release:check` (шаг `package versions`) и CI (`check:api-breaking`) падают, когда версии ядра
  и migrate-wp не равны, и называют оба пакета.
- [x] Отказ команды migrate-wp, `install` и `check core-version` при закрытой фазе называет
  `site.lock.yaml` и шаг `astrum-scena config resolve`; skill и гайд говорят, что фаза закрывается
  только после resolve.
- [x] При закрытой фазе с журналом в `.cache/content-import` `import` откатывает транзакцию и
  восстанавливает файлы, а другие команды отказывают с указанием на `import`. Шаг закрытия начинается
  с `import --check`.
- [x] Поле `phase` с неизвестным значением и поле `astrum-scena` не той формы валят `install` и
  `check core-version`; это проверяют тесты обеих команд.
- [x] `pnpm demo:packed` запускает `errata:check` упакованного migrate-wp в открытой фазе и ждёт
  exit 0 и `corrections: 1`.
- [x] `pnpm check`, `pnpm build` и `pnpm demo:packed` зелёные.

## Implementation Notes

- R1: `releaseVersionErrors` в `scripts/lib/release-check.ts` = `packageVersionErrors` по каждому
  пакету + `sharedVersionErrors` по их версиям на HEAD; имя пакета — `name` манифеста (или метка).
- R2: фраза «как правка `site.yaml` доходит до лока» — `SITE_EDIT_HINT` в `config/lock.ts`, чтобы
  гейт `site-yaml-readers` не расширять; `closedPhaseSource(context)` в `site-skills.ts` называет
  `siteLockPath(context.env)`. В migrate-wp `CLOSED_PHASE` пишет `site.lock.yaml` текстом: экспорт
  `SITE_LOCK_PATH` из `/migration` изменил бы публичный API ради сообщения.
- R4: `import.ts` экспортирует `IMPORT_CACHE_DIR`, `hasImportTransaction` и `rollbackImport` (замок →
  `recoverIfNeeded` → снятие замка) над общим `workspaceOf`. `import --check` при закрытой фазе не
  откатывает (он ничего не пишет), а отказывает, как остальные команды, с `PENDING_TRANSACTION`.
  Активный (не протухший) замок при закрытой фазе даёт прежнюю ошибку `The import lock is active`.
- R4 меняет контракт закрытой 8.3 («запись в `src/content` невозможна»): критерий 8.3 в `epics.md`
  дополнен исключением для отката.
- R7: имя журнала в скрипте — константа `ERRATA_FILE`: модуль `paths.ts` migrate-wp грузит ядро, и
  скрипты его как исходник не читают (как `registry.ts`).

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind, edge, verification-gap — у последнего находок нет).

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|------|---------|---------|-------------|---------|
| 1 | blind | `migration.md` (шаг 1 закрытия): запускать `import` при любом провале `import --check`, а проверка падает и на кривых входах и без sidecar, где `import` публикует | low | текст шага 1 велит `import` без условия; без sidecar `runWrite` идёт в bootstrap и публикует (`import.ts`, `runWrite`) | patch |
| 2 | blind | то же в `SKILL.md`, фаза 5, шаг 1 | low | тот же текст для агента; общая причина с №1, правка — та же формулировка | patch |
| 3 | blind | `runCheck` проверяет транзакцию только после построения кандидата: кривой вход прячет незавершённую транзакцию | low | `assertNoTransaction` стоит после `checkFullCandidate` и `project` (`import.ts`, `runCheck`); шаг закрытия теперь опирается на этот отказ | patch |
| 4 | blind | фаза проверяется один раз до команды: импорт, идущий во время `config resolve`, допубликует после закрытия | low, отклонено | закрытие идёт после зелёного `import --check` (шаг 1, `migration.md`), который падает при живом замке; на сайте одного владельца импорт и закрытие запускает один человек последовательно, правка — повторная проверка фазы под замком, новый guard | reject |
| 5 | blind | замок перехватывается до записи токена в журнал: падение между ними делает откат невозможным | low, отклонено | окно — между `rename` замка и `writeJson` журнала (`import.ts`, `recoverIfNeeded`, две соседние операции); код не новый, `rollbackImport` вызывает тот же `recoverIfNeeded`, что и `runWrite`; хрупкость замка ретро приняло (R11) | reject |
| 6 | blind | `CLOSED_PHASE` в migrate-wp называет `site.lock.yaml` текстом, хотя загрузчик читает `SITE_LOCK_PATH` | low, отклонено | `SITE_LOCK_PATH` нужен сборке из другого лока (тесты, `loader.ts:15`), сайт при закрытии его не задаёт; правка требует нового экспорта `/migration` ради сообщения (Implementation Notes, R2) | reject |
| 7 | blind | `"skills": ""` проходит проверку формы, и каталогом skills становится корень пакета | low | `extensionOf` проверяет только `typeof skills === 'string'` (`bundle.ts`); правка — одно условие | patch |
| 8 | blind, edge | `openMigrationConfig` оставляет `closed: true` существующей секции, и открытая фаза упакованного демо упадёт | low | `document.has('migration')` оставляет секцию как есть (`build-demo-from-pack.ts`); у демо секции сейчас нет, правка — удалить ключ | patch |
| 9 | edge | журнал без замка (замок удалён вручную): `acquireLock` берёт новый замок, `recoverIfNeeded` бросает «journal does not match», замок остаётся, и откат больше не пройдёт | medium | `recoverIfNeeded` требует `replacedToken` журнала, а свежий замок его не даёт; `stopHeartbeat` не снимает замок при журнале; код и путь те же в `runWrite`, т.е. существуют до 8.4a; ретро (R11) называет удаление замка вручную выходом | defer |

Патчи 1–3, 7, 8 применены (тот же субагент реализации): шаг 1 закрытия в `migration.md` и
`SKILL.md` запускает `import` только при отказе, называющем транзакцию; `runCheck` первым делом
вызывает `assertNoTransaction` (тест «names an interrupted transaction in --check … before a broken
input», красный без вызова); пустой `skills` — ошибка формы (оба теста формы); `openMigrationConfig`
снимает `closed` с существующей секции (тест хелпера). №9 — `deferred-work.md`, `target: triage`.

## Verification

**Commands:**

- `pnpm check` -- expected: зелёный.
- `pnpm build` -- expected: зелёный.
- `pnpm demo:packed` -- expected: зелёный, в выводе строка про `errata:check` в открытой фазе.

Для каждой новой или изменённой проверки здесь записаны: регрессия, которую она ловит (поломка
продукта, демонстрируется один раз и откатывается), и положительный контроль.

**Results (2026-12-16):** `pnpm check` exit 0 (288 файлов, 3730 тестов), `pnpm build` exit 0,
`pnpm demo:packed` exit 0 со строкой «astrum-scena-migrate-wp errata:check passes the open phase».
После патчей ревью: `pnpm check` exit 0 (3731 тест; первый прогон упал на `format:check` двух тестов
ядра, исправлено `prettier --write`), `pnpm demo:packed` exit 0 с той же строкой; `pnpm build` exit 0
(до форматирования тех двух тестовых файлов, сборку они не затрагивают).

- Версии: регрессия — убран `sharedVersionErrors` из `releaseVersionErrors`; красные
  `release-check.test.ts` «fails a release that bumps the core alone, naming both packages» и
  `lib/release-check.test.ts` «… different versions, naming both». Контроль — те же пакеты при
  `0.8.4`/`0.8.4` проходят, прежние тесты шага зелёные.
- Фаза: регрессия — проверка `KNOWN_PHASES` выключена; красные «refuses an unknown phase …»
  (install) и «fails on an unknown phase …» (core-version). Контроль — фаза `migration` проходит
  («installs an extension's skills …», «passes an extension at the version of the core»).
- Откат: регрессия — `import` при закрытой фазе отказывает, как остальные; красные «lets import only
  roll back …» и «lets import remove an expired lock …». Контроль — без журнала и замка `import` даёт
  прежний `CLOSED_PHASE` («fails every command but --help»).
- Обход демо: `migrationPhaseProblems` называет `errata:check` открытой фазы с иным exit или без
  `corrections: 1` (тест «names a run with the wrong exit or output …»); положительный контроль —
  зелёный `pnpm demo:packed`.
