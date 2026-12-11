---
title: 'Процедура расширения ядра, гейт CI на изменение API и шаблон PR'
type: 'feature'
created: '2026-12-11'
status: 'done'
route: 'dispatch'
baseline_commit: '8761e826c71ee9f7e919b062c579095fd4bbc28e'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-7-2a2-draft-page-api-and-demo.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Путь фичи от черновика сайта до модуля ядра (AD-4) нигде не описан как процедура, у
репо ядра нет шаблона PR, а CI пропускает совместимое изменение публичного API без записи в
`CHANGELOG.md` (`check-api-breaking.test.ts` «passes a compatible change without a CHANGELOG entry»).

**Approach:** Процедура — в корневом `CONTRIBUTING.md` (английский, публичный репо): идея или
черновик → запрос на расширение API → модуль или изменение ядра → релиз с переходом данных черновика в
`UPGRADING.md`, отдельный скрипт по необходимости; `drafts.md` ядра ссылается на неё словами.
`.github/PULL_REQUEST_TEMPLATE.md` перечисляет те же шаги чек-листом, тест держит их равными.
`check:api-breaking` требует запись `CHANGELOG.md` для любого изменения снапшота, не только ломающего.

Закрывает критерии 1, 4 и 5 истории 7.2 — последняя часть; после неё ядро выпускается как `0.7.2`.

Решение владельца (2026-12-11): запись CHANGELOG для совместимого изменения — «раздел изменён»: при
любом изменении снапшота в `## [Unreleased]` (или в разделе версии репо, которую поднимает ветка) есть
запись, которой не было на merge base. Одна новая запись покрывает все совместимые изменения ветки;
имена в ней не проверяются.

## Boundaries & Constraints

**Always:**
- Четыре условия критерия 4 держат гейты CI, и у каждого есть тест, падающий без него: снапшот —
  `check:api-snapshot` (в `pnpm check`), версия — `unreleasedCoreErrors` в `check:api-breaking`,
  документация — `check:api-docs` (в `pnpm check`), `CHANGELOG.md` — новое правило `check:api-breaking`.
- Ломающее изменение по-прежнему должно быть названо в `**Breaking:**` и в `UPGRADING.md`.
- Шаги шаблона PR и заголовки шагов процедуры в `CONTRIBUTING.md` — один список; тест в `pnpm check`
  падает при расхождении.
- `versions.md` (поставляемый) описывает новое правило CHANGELOG; ссылки поставляемых docs не выходят
  за пакет (`check:api-docs` `linkProblems`).

**Never:**
- Не менять классификацию compatible/breaking в `api-surface.ts`.
- Скрипт перевода данных черновика не писать: процедура лишь говорит, когда он нужен.
- Коммиты `/ver` и `build(core)` (версия `0.7.2`, бейджи) — не часть этой реализации; их делает
  владелец после истории.
- Не трогать эталонный сайт.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Совместимое без записи | снапшот получил имя, раздел `[Unreleased]` CHANGELOG как на merge base | `check:api-breaking` падает, перечисляя изменения | exit 1, подсказка про `## [Unreleased]` |
| Совместимое с записью | то же + новая запись в `[Unreleased]` | проходит | N/A |
| Запись в разделе версии | ветка поднимает версию репо, записи перенесены в `## [1.x.y]` | проходит | N/A |
| Только старые записи | `[Unreleased]` непуст, но все его записи есть на merge base | падает | exit 1 |
| Ломающее без `**Breaking:**` | как сейчас | падает | как сейчас |
| Без изменений API | снапшот не менялся, CHANGELOG не менялся | проходит | N/A |
| Шаблон разошёлся | шаг есть в `CONTRIBUTING.md`, нет в шаблоне (или наоборот) | тест падает, называя шаг | — |

</frozen-after-approval>

## Code Map

- `scripts/check-api-breaking.ts:94-115` -- `changelogSections` уже вычислены (Unreleased + раздел
  новой версии репо); здесь добавить отчёт «API changes without a CHANGELOG entry». Базовый
  CHANGELOG — `showAt(mergeBase, 'CHANGELOG.md')`.
- `scripts/lib/api-surface.ts:1538-1572` -- `releaseSection`, `changelogBreakingEntries` (разбор
  записей), `namesChange`, `unannouncedBreaking`; новый чистый помощник рядом, с юнит-тестом в
  `api-surface.test.ts`. Записи без `**Breaking:**` выделить из `changelogBreakingEntries` (общий
  разбор), не дублировать парсер.
- `scripts/check-api-breaking.test.ts:128` -- тест «passes a compatible change without a CHANGELOG
  entry» переписать на падение; добавить: совместимое с записью проходит, запись в разделе версии
  репо проходит. Харнес — временный git-репо (`beforeEach` :108).
- `scripts/check-api-snapshot.test.ts`, `scripts/check-api-docs.test.ts` -- убедиться, что есть
  падающие тесты на устаревший снапшот и на имя без описания; если нет — добавить.
- `scripts/ci-workflows.test.ts:417` -- уже ищет шаг `pnpm check` джоба `gates`; добавить проверку,
  что шаг `pnpm check:api-breaking --base origin/main` есть в `gates` и идёт на `pull_request`.
- `.github/workflows/ci.yml:56-64` -- комментарий шага обновить под новое правило; команда та же.
- `CONTRIBUTING.md` (новое, корень) -- процедура: `## The extension procedure` с шагами `### 1. …`
  (идея или черновик на сайте по `packages/core/docs/drafts.md`; запрос на расширение API — issue;
  решение владельца, триггер — второй сайт; модуль (`modules.md`) или изменение ядра; проверки PR —
  `pnpm api:snapshot`, описание у объявления и `pnpm docs:reference`, запись `CHANGELOG.md`, версия
  ядра `0.<epic>.<story>`, `UPGRADING.md` для ломающего; релиз с переходом данных черновика в
  модуль в `UPGRADING.md` и скрипт по необходимости; сайт удаляет черновик). Без имени владельца и
  сайта (`check:identity`).
- `.github/PULL_REQUEST_TEMPLATE.md` (новое) -- краткое описание, ссылки на issue, чек-лист шагов.
- `scripts/contributing.test.ts` (новое) -- шаги `### N. <title>` из `CONTRIBUTING.md` равны пунктам
  `- [ ] <title>` шаблона, в том же порядке.
- `packages/core/docs/versions.md:134-140` -- абзац о гейте PR: запись CHANGELOG для любого
  изменения; `packages/core/docs/drafts.md` -- короткий раздел «When a draft needs more» о запросе
  API и переносе в модуль, со ссылкой на `CONTRIBUTING.md` репо словами.
- `CHANGELOG.md` `[Unreleased]` -- запись о правиле и процедуре; `epics.md` критерии 1, 4, 5 → `[x]`.

## Tasks & Acceptance

**Execution:**
- [x] `scripts/lib/api-surface.ts`, `scripts/check-api-breaking.ts` (+ тесты) -- правило CHANGELOG
  для любого изменения API: новая запись раздела против merge base.
- [x] `scripts/check-api-snapshot.test.ts`, `check-api-docs.test.ts`, `ci-workflows.test.ts` --
  недостающие падающие тесты четырёх условий критерия 4.
- [x] `CONTRIBUTING.md`, `.github/PULL_REQUEST_TEMPLATE.md`, `scripts/contributing.test.ts` --
  процедура, шаблон и тест их равенства.
- [x] `packages/core/docs/versions.md`, `drafts.md`, `.github/workflows/ci.yml` (комментарий),
  `CHANGELOG.md`, `epics.md`.

**Acceptance Criteria:**
- [x] Каждая строка матрицы покрыта тестом в `pnpm check`.
- [x] PR, меняющий API без обновлённого снапшота, без новой версии ядра, без описания имени или без
  записи CHANGELOG, падает в CI; у каждого из четырёх случаев есть тест.
- [x] `CONTRIBUTING.md` описывает все шаги критерия 1 и проходит `check:identity` и markdown lint.
- [x] `pnpm check` и `pnpm build` зелёные; `check:api-breaking --base origin/main` на этой ветке
  падает только на версии ядра (`0.7.1`), которую поднимет релиз.

## Implementation Notes

- Разбор записей вынесен в `changelogEntries` (все записи разделов); `changelogBreakingEntries` — его
  фильтр. Новый `unloggedChanges` сравнивает пункты списка разделов ветки с записями всех разделов
  `## [...]` CHANGELOG merge base: запись, перенесённая релизом из `[Unreleased]` в раздел версии или
  повторяющая выпущенную, не новая; заголовки `### Added` записью не считаются.
- Существующие тесты `check-api-breaking.test.ts` с совместимым изменением, ждавшие прохода без записи
  (добавление команды CLI, необязательный токен, правка без `UPGRADING.md`, неотгружаемые снапшоты),
  получили запись в `[Unreleased]`; их предмет не менялся.
- Шаг `ci.yml` переименован в «API changes (against the merge base with main)»: имя шага не входит в
  обязательные проверки ruleset (они по джобам).
- Тест CI берёт `CHECK_GROUPS` из `scripts/check.ts`: `check:api-snapshot` и `check:api-docs` в
  `pnpm check`, шаг `pnpm check` джоба `gates` без условия.
- Готовые падающие тесты двух условий уже были: устаревший снапшот — `check-api-snapshot.test.ts`
  «names the surface and the name of a difference», имя без описания — `check-api-docs.test.ts`
  «a name without a description»; версия ядра — `check-api-breaking.test.ts` «fails a change to a
  shipped file of the core without a new core version».

## Spec Change Log

## Review Triage Log

### Цикл 1 (Codex: blind, edge, verification-gap; edge и vgap — со второго запуска после лимита)

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|------|---------|---------|-------------|---------|
| R1 | blind, edge, vgap | Переформатирование (перенос строк) старой записи CHANGELOG засчитывается как новая | low | `unloggedChanges` сравнивает сырой текст записи (`api-surface.ts:1578`); правка — свернуть пробелы перед сравнением | patch |
| R2 | vgap | Нет теста на расходящуюся историю: CHANGELOG на `main` и на merge base различаются | medium | тест «already on the merge base» сливает `main` в ветку (`check-api-breaking.test.ts:170`), замена `showAt(mergeBase)` на `showAt(ref)` его не уронит | patch |
| R3 | vgap | Нет теста: только ломающее изменение с унаследованной записью `**Breaking:**` и без новой записи | medium | юнит-тесты `unloggedChanges` берут только совместимое изменение; CLI-тесты ломающих падают и на старой проверке `**Breaking:**` | patch |
| R4 | blind, edge, vgap | `contributing.test.ts` пропускает дубль последнего пункта шаблона | low | проверка членства и обход по индексам шагов (`contributing.test.ts:38-42`) не сравнивают длины; правка — сравнить длины | patch |
| R5 | blind, edge, vgap | Тест CI не ловит `continue-on-error` и удаление шага `pnpm check` | medium | `expect(check?.if).toBeUndefined()` проходит при `check === undefined`, `continue-on-error` проверен только у шага API и джоба (`ci-workflows.test.ts:372-383`) | patch |
| R6 | blind, edge | Отсутствие описания у имени не держит CLI-тест `check:api-docs` | medium | тесты «a name without a description» зовут помощники (`check-api-docs.test.ts:133`); удаление вызова `missingDescriptions` в `check-api-docs.ts` их не уронит, а критерий 4 требует падающий тест | patch |
| R7 | blind, edge, vgap | `CONTRIBUTING.md` приписывает CI точную версию `0.<epic>.<story>` и читается как «запись на каждое изменение», не называет раздел версии | low | точную версию проверяет `release:check` (`release-check.ts:21`), CI — только подъём (`check-api-breaking.ts:140`); принимается и раздел версии репо | patch |
| R8 | blind, edge | Процедура и `drafts.md`: перенос только в модуль (`modules.<id>`), нет пути «ядро добавило имя API, черновик остаётся», нет переноса прямо в ядро, нет `modules.<id>: {}` при настройках по умолчанию, маршрутов и `menu.items`, повторной привязки CI через обычный апгрейд | low | `CONTRIBUTING.md:56-68`, `drafts.md:185`; модуль включается только своей секцией (`modules.md:4`), `upgrading.md` описывает перепривязку | patch |
| R9 | blind, edge, vgap | Пункты в HTML-комментарии, тильдовом или отступном коде считаются записью/шагом | low | `CHANGELOG.md` и шаблон не содержат таких пунктов (`grep '<!--\|~~~' CHANGELOG.md` — только код в тексте записи 1.6.x), правка — разбор Markdown, новая сложность | reject |
| R10 | blind | Унаследованная запись `**Breaking:**` плюс посторонняя новая запись проходят | false | решение владельца в замороженном блоке: одна новая запись покрывает все изменения, имена в ней не проверяются; именование ломающих — прежнее правило | reject |
| R11 | edge | Тест версии ядра меняет поставляемые файлы без изменения снапшота | false | `unreleasedCoreErrors` зависит только от изменённых поставляемых файлов (`check-api-breaking.ts:131-146`), не от снапшота; изменение API — всегда правка `src` | reject |
| R12 | edge | Новая поверхность или правка только описаний не требуют записи CHANGELOG | low | новая поверхность — правка `SURFACES` в скриптах, не API («A surface the merge base has no snapshot of is new», `check-api-breaking.ts:30`); текст описания не меняет API | reject |
| R13 | edge | Повторный заголовок раздела CHANGELOG — записи второго теряются | low | у Keep a Changelog раздел версии один; `releaseSection` — прежний код; правка — новая проверка | reject |
| R14 | edge | Ошибка git при чтении CHANGELOG на merge base даёт пустую базу | low | merge base только что вычислен `git merge-base` (падает при сломанном git, `check-api-breaking.ts:75`), `CHANGELOG.md` есть с первых коммитов; правка — новая ветка | reject |
| R15 | blind | Шаблон сравнивается целиком: посторонний чек-лист уронит тест | low | падение громкое и с именем пункта, а не тихий пропуск; в шаблоне один чек-лист | reject |

## Verification

**Commands:**
- `pnpm check` -- зелёный.
- `pnpm build` -- зелёный.
- `pnpm check:api-breaking --base origin/main` -- единственная ошибка: версия ядра не поднята.

Для каждого нового теста или гейта здесь записываются ломающая правка и позитивный контроль.

- `pnpm check` -- зелёный (3136 тестов), `pnpm build` -- зелёный.
- `pnpm check:api-breaking --base origin/main` -- падает только на «a core change without a core
  release … its npm version stays 0.7.1»; шесть совместимых изменений `defineDraft`/`./draft`/`drafts`
  покрыты записями `[Unreleased]` ветки.
- Правило CHANGELOG: `unloggedChanges` всегда `[]` → падают «fails a compatible change without a new
  CHANGELOG entry» и три юнит-теста; без правки — зелёные.
- Сравнение с merge base: `before` пустой → падает «fails a compatible change when every [Unreleased]
  entry is already on the merge base»; только `[Unreleased]` merge base → падает «does not take an
  entry of a released section of the merge base as new»; без правки — зелёные.
- Шаблон PR: пункт «Request an extension» вместо «Request an API extension» → `contributing.test.ts`
  падает, называя шаг с обеих сторон; без правки — 4 зелёных.
- CI: шаг с `--base main` вместо `--base origin/main` → падает «runs the API gates in the gates job…»;
  без правки — зелёный.

- После правок по ревью (цикл 1), прогон оркестратора: `pnpm check` — зелёный (240 файлов, 3141 тест),
  `pnpm build` — зелёный (126 страниц), `pnpm check:api-breaking --base origin/main` — единственная
  ошибка: версия ядра `0.7.1` не поднята (её поднимет коммит `build(core)` выпуска `0.7.2`).
