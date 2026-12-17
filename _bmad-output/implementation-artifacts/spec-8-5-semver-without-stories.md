---
title: '8.5 — semver без историй'
type: 'chore'
created: '2026-12-17'
status: 'done'
baseline_commit: '1dcf0f2d6af8c6ce394760450e92da5dd479b5d6'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/.cursor/rules/code-style.mdc'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-8-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** эпиков ядра больше нет (эпик 9 ведётся в репо сайта), а гейты и правила требуют, чтобы
каждый выпуск ядра был `0.<epic>.<story>` истории ядра; первая же правка ядра при переезде сайта упрётся
в номер, которого нет. Репо при этом идёт своей версией `1.<epic>.<story>`, отдельно от ядра.

**Approach:** ядро и migrate-wp выходят по semver одной версией без историй: до перехода сайта в 9.3
`0.y.z`, где ломающий выпуск поднимает `y`, остальные `z`; с 9.3 `1.0.0` и обычный semver. Репо берёт
версию ядра: записи `CHANGELOG.md` `1.x.y` переименованы в `0.x.y`. Выпуск этой истории — `0.8.5`,
последний по номеру истории (решения владельца 2026-12-17).

## Boundaries & Constraints

**Always:**
- Правила до и после `0.8.5` различаются только для новых выпусков: разделы `UPGRADING.md` и выпуски
  до `0.8.5` включительно (нумерация историй) проверяются как сейчас.
- Ломающее изменение снимка API по-прежнему требует записи `**Breaking:**` в `CHANGELOG.md`, записи в
  `UPGRADING.md` и ломающего подъёма; цепочка `check:api-breaking` сохраняется, меняется только то, какой
  подъём считается ломающим.
- `0.y.z → 1.0.0` разрешён и без переходов в `UPGRADING.md` (объявление стабильности); с переходами
  ему нужен раздел `[1.0.0]`, как любому ломающему выпуску.
- Версии репо (корневой `package.json`), ядра и migrate-wp всегда равны; это проверяет гейт в
  `pnpm check`, а `release:check` использует ту же функцию.
- Тексты на английском, кроме `docs/`, ADR и BMAD-артефактов (русский); идентичность по AD-22.

**Never:**
- Не удалять и не переписывать старые git-теги `v1.*` и записи `UPGRADING.md`.
- Не поднимать версии ядра и migrate-wp до `0.8.5` и не делать `/ver` в этой реализации: это шаг
  выпуска владельца (цепочка build), коммиты — только по его команде.
- Не менять `_bmad/custom/*.toml` и оверлей BMAD (оверлей — отдельная работа вне репо).
- Не трогать спеки, ретро и прочие закрытые записи истории ради новых номеров.

## I/O & Edge-Case Matrix

| Сценарий | Вход | Ожидаемо |
|---|---|---|
| Исправление в 0.x | `0.8.5 → 0.8.6`, переходов нет | OK |
| Ломающее в 0.x | `0.8.6 → 0.9.0`, раздел `[0.9.0]` с записью | OK |
| Ломающее без раздела | `0.8.6 → 0.9.0`, переходов нет | ошибка: нужен раздел `[0.9.0]` |
| Переходы при patch | `0.8.6 → 0.8.7`, есть `[Unreleased]` в `UPGRADING.md` | ошибка: нужен `0.9.0` |
| Прыжок minor | `0.8.6 → 0.10.0` | ошибка: ни исправление, ни ломающий `0.9.0` |
| Стабильность | `0.9.3 → 1.0.0` без переходов | OK; с переходами — нужен `[1.0.0]` |
| После 1.0 | `1.2.0 → 2.0.0` / `1.2.0 → 1.3.0` | как сейчас |
| Раздел новой формы | `[0.9.1]` в `UPGRADING.md` | ошибка: не версия ломающего выпуска (`0.y.0`) |
| Старые разделы | `[0.6.9]…[0.7.4]` | проходят, как сейчас |
| Версии разошлись | корень `0.8.4`, ядро `0.8.5` | `check:upgrading` падает и называет обе |
| Свободная спека | `spec-fix-foo.md` без ключа в sprint-status | `check:sprint-status` её не проверяет |
| Цель `backlog` | открытая запись `target: backlog` | `check:deferred-work` принимает |

</frozen-after-approval>

## Code Map

- `scripts/lib/upgrading.ts` -- `isBreakingBump`, `isCompatibleBump`, `isBreakingForm`, `breakingHint`,
  `nextBreaking`, `checkUpgrading` (порядок разделов через `isBreakingBump`), `versionBumpErrors`,
  тексты `unreleasedPackageErrors` и `sharedVersionErrors` («story's 0.<epic>.<story>»). Сюда — граница
  `0.8.5` и функция равенства версий репо/ядра/migrate-wp.
- `scripts/check-upgrading.ts` -- читает версию ядра; добавить чтение корневого и migrate-wp
  `package.json` и вызов равенства (гейт в `pnpm check`, группа в `scripts/check.ts:15`).
- `scripts/lib/release-check.ts` -- `packageVersionErrors` (правило `0.<epic>.<story>`) и
  `releaseVersionErrors`; заменить на равенство версий из `upgrading.ts`. `scripts/release-check.ts`
  вызывает их.
- `scripts/check-api-breaking.ts` -- логику не менять; комментарий в начале и разделы CHANGELOG по
  версии репо остаются верными после переименования.
- `scripts/lib/sprint-status.ts` + `scripts/check-sprint-status.ts:24` -- спеки собираются по
  `specKey`; проверять только ключи формы истории (`STORY_KEY`), свободные `spec-<slug>.md` пропускать.
- `scripts/lib/deferred-work.ts:83` -- принять `target: backlog`; сообщение на строке 93 перечисляет цели.
- Тесты рядом: `scripts/lib/upgrading.test.ts`, `scripts/lib/release-check.test.ts`,
  `scripts/release-check.test.ts`, `scripts/lib/deferred-work.test.ts`, тест sprint-status,
  `scripts/check-api-breaking.test.ts` (фикстуры с `1.x`/`0.<epic>`).
- `CHANGELOG.md` -- заголовки `## [1.x.y]` → `## [0.x.y]` (все, включая 1.5.x и ниже); абзац в начале
  (строка 6) переписать; ссылки на старые версии внутри записей не трогать. `package.json` (корень) —
  `1.8.4` → `0.8.4`.
- Тексты политики: `packages/core/docs/versions.md` (раздел Versions), `packages/core/README.md:75`,
  `CONTRIBUTING.md:56`, `AGENTS.md` (Planning; Running — `release:check` строка 97; Commits — `/ver`
  строки 143–155, «work outside a story touches no shipped file»), `docs/adr/0016-core-delivery-channel.md`
  (Решение п. 1: закрепление до `1.0.0`), спайн `ARCHITECTURE-SPINE.md:150-154`, критерий 6.9 в
  `_bmad-output/planning-artifacts/epics.md:278-283`.
- `_bmad-output/implementation-artifacts/deferred-work.md` -- 5 записей про импорт WordPress (R9 из ретро,
  инвентарь галерей из 8.4b, N1, N2, N3): `target: epic 9` → `target: backlog`. Остальные не трогать.
- Не менять: `release.yml`/`release.ts` (публикуют то, чего нет в npm, от номера не зависят),
  `generate-badges.ts` (берёт версию ядра), `api-snapshot/`.

## Tasks & Acceptance

**Execution:**
- [x] `scripts/lib/upgrading.ts` -- новые правила 0.x после `0.8.5` (ломающий = `0.(y+1).0` или `1.0.0`,
  совместимый = выше в том же minor), форма раздела `0.y.0` для новых разделов, старые до `0.8.5` как
  сейчас; `versionErrors(repo, packages)` равенства версий; тексты без `0.<epic>.<story>` -- ядро гейтов.
- [x] `scripts/check-upgrading.ts`, `scripts/lib/release-check.ts`, `scripts/release-check.ts` --
  равенство версий в `pnpm check` и в `release:check`, правило `0.<epic>.<story>` удалено.
- [x] `scripts/lib/sprint-status.ts` / `scripts/check-sprint-status.ts` -- свободные спеки без ключа истории
  не проверяются.
- [x] `scripts/lib/deferred-work.ts` -- цель `backlog`.
- [x] Тесты -- по строке на каждую строку матрицы; фикстуры с `1.x` и `0.<epic>` обновлены.
- [x] `CHANGELOG.md`, `package.json` -- переименование и абзац о нумерации.
- [x] Тексты политики из Code Map -- новый порядок; критерий 6.9 и спайн переписаны (AGENTS.md требует
  в том же изменении).
- [x] `deferred-work.md` -- 5 записей импорта на `backlog`.
- [x] Записи под `## [Unreleased]` в `CHANGELOG.md` о новом порядке версий (ядро и репо).

**Acceptance Criteria:**
- [x] `pnpm check` и `pnpm build` зелёные на дереве с корнем `0.8.4`, ядром и migrate-wp `0.8.4`.
- [x] Ни один текст вне истории (спеки, ретро, старые записи CHANGELOG) не требует `0.<epic>.<story>` для
  будущих выпусков: `rg '0\.<epic>|1\.<epic>'` по `AGENTS.md`, `CONTRIBUTING.md`, `packages/`, `scripts/`,
  `docs/adr/` находит только описание прошлого.
- [x] `check:api-breaking` с этой ветки против `origin/main` падает только на отсутствие подъёма
  версии ядра (поставляемые `README.md` и `docs/versions.md` изменены) — это закроет шаг выпуска.

## Implementation Notes

**Решения:**
- Граница — `LAST_STORY_RELEASE = 0.8.5` в `scripts/lib/upgrading.ts`. Для подъёмов старое правило
  действует при `from` строго ниже границы (`isStoryNumbered`), поэтому `0.8.4 → 0.8.5` — совместимый
  patch, а с `0.8.5` действует новое. Для разделов `UPGRADING.md` граница включительна
  (`isStorySection`): раздел до `0.8.5` любой формы, а следующий за ним только выше
  (`followsAsBreaking`), форма `0.y.0` проверяется отдельно (`isBreakingForm`).
- `nextBreaking` после границы даёт `0.(y+1).0`; `1.0.0` из `0.x` всегда ломающий; `breakingHint`
  пишет `0.9.0 or 1.0.0`. `0.y.z → 1.0.0` без переходов проходит (`isStableRelease`), с переходами
  нужен раздел `[1.0.0]` — для старых `0.x` тоже (тест `0.6.9 → 1.0.0` обновлён).
- Равенство версий: `versionErrors(repo, packages)` и `publishedVersions(read)` в `upgrading.ts`
  (пропускают отсутствующий или `private` манифест); вызываются из `check-upgrading.ts` (в
  `pnpm check`) и шага `package versions` в `release-check.ts`. `packageVersionErrors` и
  `releaseVersionErrors` удалены, шаг больше не читает merge base. `sharedVersionErrors` в
  `check:api-breaking` оставлен, изменён только текст.
- Общий хелпер `readOptionalText` добавлен в `scripts/lib/cli.ts`.

**Файлы по областям:**
- Гейты: `scripts/lib/upgrading.ts`, `scripts/check-upgrading.ts`, `scripts/lib/release-check.ts`,
  `scripts/release-check.ts`, `scripts/lib/deferred-work.ts`, `scripts/lib/cli.ts`,
  `scripts/check-api-breaking.ts` (только комментарий «a story release» → «a release»).
- Тесты: `scripts/lib/upgrading.test.ts`, `scripts/check-upgrading.test.ts`,
  `scripts/lib/release-check.test.ts`, `scripts/release-check.test.ts`,
  `scripts/lib/deferred-work.test.ts`, `scripts/check-api-breaking.test.ts`,
  `scripts/lib/api-surface.test.ts` (фикстуры CHANGELOG `1.6.x` → `0.6.x`).
- Версии: `CHANGELOG.md` (64 заголовка `1.x.y` → `0.x.y`, абзац о нумерации, две записи под
  `[Unreleased]`), корневой `package.json` `1.8.4` → `0.8.4`.
- Тексты политики: `packages/core/docs/versions.md`, `packages/core/README.md`, `CONTRIBUTING.md`,
  `AGENTS.md`, `docs/adr/0016-core-delivery-channel.md`, `ARCHITECTURE-SPINE.md`, критерий 6.9 в
  `epics.md`.
- Планирование: `deferred-work.md` — 5 записей импорта на `target: backlog`.

**Неожиданности:**
- `check-sprint-status.ts` уже пропускал свободные спеки без ключа истории (`STORY_KEY`, коммит
  6c9afc6), и тест на это был; кода не потребовалось.
- Точное закрепление версии сайтом до `1.0.0` сохранено в текстах: `init`/`install` и гейт версии ядра
  закрепляют точно, менять код вне Code Map не стал, хотя semver `0.y.z` допускал бы `~0.y.z`.
- Коммиты `/ver` (корень) и `build(core)` (пакеты) между собой расходятся в версиях; гейт равенства
  проверяет только итоговое дерево, поэтому это важно лишь для покоммитной проверки.

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind, edge-case, verification-gap).

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|---|---|---|---|---|
| 1 | blind, edge, vgap | `followsAsBreaking` (`upgrading.ts:75`) отвергает `[2.0.0]` после последнего `0.y.0`, если `1.0.0` вышел без раздела | medium | `isBreakingBump(0.9.0, 2.0.0)` ложно (`nextBreaking` даёт `0.10.0`), а для старого раздела `nextBreaking` даёт `1.0.0`; при этом матрица разрешает `1.0.0` без переходов, так что первый мажор после 9.3 упрётся в гейт | patch |
| 2 | blind | `publishedVersions` пропускает отсутствующий манифест migrate-wp, и равенство версий проходит без него | false | отсутствующий манифест значит, что пакета в репо нет: выпускать нечего, расхождения быть не может; `release.ts` тоже публикует только существующие пакеты, и прежний `release-check.ts` пропускал их так же (`existsSync`) | reject |
| 3 | edge | `readOptionalText` (`cli.ts:32`) глотает ошибку чтения существующего манифеста (EACCES) | low | реально только при нечитаемом отслеживаемом файле репо, в обычной работе не встречается, а исправление добавляет ветку по коду ошибки | reject |
| 4 | blind | абзац в начале `CHANGELOG.md` называет все записи выпусками двух пакетов, хотя записи до `0.6.8` — версии репо, а migrate-wp появился в 0.8.x | low | Tasks требуют строку «записи до `0.6.8` — версии репо, выпуски в npm начинаются с `0.6.9`», в абзаце её нет | patch |
| 5 | blind | граница `## Before 1.1.1` и ссылки `1.x.y` внутри записей не объяснены после переименования; старая строка `0.x` сайта пересекается с новыми номерами | low | `CHANGELOG.md:830-832` говорит «`0.x` line … before 1.1.1», что теперь читается как наши `0.x`; правка — текст границы и одна фраза в абзаце в начале, внутренние ссылки остаются | patch |

## Design Notes

Граница — константа последнего выпуска по номеру истории (`0.8.5`). В `checkUpgrading` разделы не
новее неё сравниваются по старому правилу (любой более высокий `0.y.z`); первый новый раздел после
старого должен быть просто выше и формы `0.y.0`. В `versionBumpErrors` новое правило действует, когда
`from` не ниже границы: выпуск `0.8.4 → 0.8.5` этой истории — совместимый patch.

## Verification

**Commands:**
- `pnpm check` -- зелёный.
- `pnpm build` -- зелёный.
- `pnpm check:api-breaking --base origin/main` -- падает только с «bump» ядра и migrate-wp.

Для каждого нового или изменённого теста в реализации записать регрессию, которую он ловит, и
позитивный контроль, и один раз показать падение, сломав продуктовый код.

**Тесты и пробные поломки** (каждая поломка — правка `scripts/lib/upgrading.ts` или
`deferred-work.ts`, затем `pnpm exec vitest run <тест>`, затем возврат файла):
- `version policy > takes 0.(y+1).0 or 1.0.0 as breaking from the last story release 0.8.5 on` —
  ловит ломающий подъём, отличный от `0.(y+1).0`/`1.0.0` после `0.8.5`; позитивный контроль
  `0.8.6 → 0.9.0`, `→ 1.0.0`. Поломки: удалена строка `1.0.0` из `isBreakingBump`; граница для
  подъёмов сделана включительной (`< 0` → `<= 0`) — тест упал в обоих случаях.
- `version policy > takes only a higher patch as compatible from the last story release on` — ловит
  minor, принятый за совместимый; контроль `0.8.4 → 0.8.5`, `0.8.6 → 0.8.12`. Поломка:
  `|| to.minor === from.minor` → `|| true` в `isCompatibleBump` — упал вместе с тестом ниже.
- `versionBumpErrors > takes a patch as a fix and the next minor as the breaking release after 0.8.5`
  — строки матрицы «исправление», «ломающее», «без раздела», «переходы при patch», «прыжок minor»;
  контроль `0.8.5 → 0.8.6` и `0.8.6 → 0.9.0` с разделом. Та же поломка `isCompatibleBump` — упал.
- `versionBumpErrors > passes 1.0.0 without transitions as a declaration of stability, a section with
  them` — строка «стабильность»; контроль `0.9.3 → 1.0.0` с разделом `[1.0.0]`. Поломка:
  `isStableRelease(...)` → `false` — упал.
- `versionBumpErrors > releases this story as a compatible 0.8.4 → 0.8.5` и `requires a section for
  each major from 1.0.0 on` — выпуск истории и строка «после 1.0»; покрываются теми же прогонами.
- `checkUpgrading > requires a section after the last story release to be a 0.y.0, the old ones as
  they are` — строки «раздел новой формы» и «старые разделы»; контроль `[0.10.0]` над `[0.9.0]` над
  `[0.7.4]…[0.6.9]`. Поломка: `version.major === 0 ? version.patch === 0` → `? true` в
  `isBreakingForm` — упал. Поломка `isStorySection(older) && newer.major === 0` → `false` в
  `followsAsBreaking` сначала выжила (для старых разделов ниже `0.8.5` `isBreakingBump` и так берёт
  любой более высокий); добавлен случай `[0.10.0]` над `[0.8.5]`, после чего поломка валит тест.
- `versionErrors > names the repository and each package when one differs` и
  `check-upgrading.test.ts > fails when the repository, the core and migrate-wp differ in version,
  naming each` — строка «версии разошлись»; контроль — все три `0.4.0`. Поломка: `versionErrors`
  всегда возвращает `[]` — упали оба.
- `publishedVersions > reads the core and migrate-wp, skipping a missing or private one`;
  `release-check.test.ts > fails a core version that differs from the repository version` и
  `checks the version of a published migrate-wp` — шаг `package versions` на той же функции.
- `deferred-work.test.ts > passes a story target with a linked criterion, an epic, the backlog and
  triage` — строка «цель backlog». Поломка: удалено `|| target === 'backlog'` — упал.
- `check-api-breaking.test.ts > passes 1.0.0 without transitions and requires its UPGRADING.md section
  with them` — стабильность через весь гейт; прошёл, отдельно не ломался.
- Строка «свободная спека» — существующий тест `check-sprint-status.test.ts > ... skips a freeform
  spec`, код не менялся.

**Прогоны:** `pnpm check` — зелёный (288 файлов, 3755 тестов, `check:upgrading OK (core 0.8.4)`,
`check:deferred-work OK`); `pnpm build` — зелёный; `pnpm check:api-breaking --base origin/main` —
падает только на «shipped files of the core change (README.md, docs/versions.md) but its npm version
stays 0.8.4». После добавления случая `[0.8.5]` повторно запущены только `upgrading.test.ts` (42
теста), eslint и prettier на нём; `pnpm check` после этого не перезапускался.
