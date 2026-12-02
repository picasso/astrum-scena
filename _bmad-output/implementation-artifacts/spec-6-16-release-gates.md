---
title: 'Гейты релиза'
type: 'feature'
created: '2026-12-01'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: 'b188b26b32e883622dac5bbf4f36c970cdc7616c'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `release.yml` публикует в npm параллельно с CI, не дожидаясь его; изменение ядра вне истории
проходит `check:api-breaking` (исключение `repoFrom === repoTo`) и остаётся невыпущенным; текст PR,
бинарные файлы и сжатые чанки PNG не проверяет гейт identity; расхождения `sprint-status.yaml` со спеками
и записи `deferred-work.md` без цели ловит только ретро.

**Approach:** История 6.16 (ретро эпика 6: R1, R2, S2, P1, P3, P4), одна история, три пакета с ревью после
каждого: **A** — порядок релиза и версия ядра; **B** — гейт identity; **C** — гейты планирования и
`pnpm release:check`. Объектив истории и критерии — `epics.md`, «Story 6.16».

**Решения владельца (2026-12-01):**
- PR из форков: CI форка (`gates`, `commit-messages`, `pr-text`) проверяет только шаблоны и пишет в лог
  предупреждение, что список не применён, а не падает; полный список применяется на push в `main`
  (красный CI — релиз не идёт) и владельцем локально перед merge (`pnpm check:identity` на ветке форка).
  Признак форка — `github.event.pull_request.head.repo.full_name != github.repository`.
- Поставляемое ядро = глобы `files` из `package.json` (без тестов и фикстур) плюс `package.json`,
  `README.md`, `LICENSE`, которые npm кладёт всегда. Поэтому 6.16, правящая README ядра, выпускает
  ядро `0.6.16`.
- Один спек на три пакета; реализатор каждого пакета делает только свой пакет.

## Boundaries & Constraints

**Always:** гейты — CLI в `scripts/` с чистой логикой в `scripts/lib/` и тестами обоих уровней, по образцу
`check-upgrading`; новые гейты `pnpm check` входят в `CHECK_GROUPS` и `ALL_CHECKS`; вывод гейтов identity
никогда не печатает совпавший текст и содержимое списка; текст PR (заголовок, тело, ветка) в CI скрипт
читает сам из события (`GITHUB_EVENT_PATH`) — ни подстановкой `${{ }}` в `run`, ни через `env` шага,
который GitHub печатает в лог (решение владельца 2026-12-02); ruleset `main` включает владелец, история его только описывает.

**Never:** не трогать эталонный сайт; не менять политику сборки `tsc`/исходников ядра; не добавлять секретов
и токенов npm (публикация остаётся trusted publishing); не ослаблять существующие проверки
`release.test.ts` и `ci-workflows.test.ts` — правятся только ожидания, которые меняет эта история.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Релиз после CI | CI на push в `main` завершился `success` | `release.yml` собирает `workflow_run.head_sha` и публикует | — |
| CI красный | CI на `main` `failure`/`cancelled` | задача публикации пропущена, ничего не публикуется | — |
| PR | `pull_request` в `main` | dry-run, как сейчас | — |
| Ядро вне истории | меняется `packages/core/src/x.ts`, версии репо и ядра прежние | `check:api-breaking` падает, называет файлы | — |
| Только тесты ядра | меняется `src/**/*.test.ts` или фикстура | проходит | — |
| Бамп без изменений | меняется только версия ядра | проходит | — |
| Утечка в PR | заголовок, тело или ветка содержат запись списка или чужой домен | задача падает, называет поле и номер записи | — |
| PNG с `zTXt` | сжатый текстовый чанк с доменом | `check:identity` падает на файле | битый чанк — ошибка с именем файла |
| Устаревший список | sha256 `.identity-denylist` ≠ отпечатку в репо | ошибка «local list is stale» | в CI — «secret is stale» |
| Спека ≠ статус | `spec-6-16-….md` `in-progress`, ключ `backlog` | `check:sprint-status` падает | — |
| Запись без цели | запись `deferred-work.md` без `target:` | `check:deferred-work` падает | — |

</frozen-after-approval>

## Code Map

**Пакет A**
- `.github/workflows/release.yml` -- триггеры `push`/`pull_request`/`workflow_dispatch`, одна задача
  `release`, публикация по `if: github.ref == 'refs/heads/main'`; checkout без `ref`.
- `.github/workflows/ci.yml` -- `name: CI`; задачи `gates` (там же `check:api-breaking --base origin/main`
  только на PR, стр. 50-52), `demo-site`, `demo` (вызов `site.yml`), `e2e`, `commit-messages`; ни у
  одной нет `timeout-minutes`. `site.yml` -- задачи `gates`, `live`, `deploy`.
- `scripts/release.test.ts:276-319` -- точные строки `if` двух шагов публикации, права `id-token` только у
  `release`, нет `secrets.` в `release.yml`; меняются только эти ожидания.
- `scripts/check-api-breaking.ts:140-153` -- «ядро изменилось» = `git diff --name-only <merge-base> --
  packages/core`; `scripts/lib/upgrading.ts:239-254` `unreleasedCoreErrors`, исключение на стр. 248.
  Тесты: `scripts/check-api-breaking.test.ts` (git-фикстуры; случай истории на стр. 402-412).
- `packages/core/package.json:41-56` -- поле `files` (включает `src` с отрицаниями тестов и фикстур).
- Политика: `packages/core/README.md:683-700` («Versions», пункт до первого сайта), `AGENTS.md`
  «Commits» (стр. 127-137: «work outside a story is not bumped…»).
- `docs/publication.md` -- 11 разделов, ни слова о ruleset и форках; раздел 5 — секрет CI.

**Пакет B**
- `scripts/lib/identity.ts` -- `parseDenylist` (94-106), `readDenylistText` (110-112, env важнее файла),
  `inCi` (119), `findLeaks(line, denylist)` (156-163), `describeLeak` (165, только номер записи).
- `scripts/check-identity.ts` -- бинарная ветка 66-70 (`isBinary` из `local-paths.ts:39`, только
  `findDenylisted`); без списка: CI падает (34-38), локально предупреждение (40-43).
- `scripts/lib/local-paths.ts` -- `findLocalPaths` (34), `textFragments` (55).
- `scripts/check-commit-msg.ts` -- `identityViolations(message, denylist, {cleanup, ci})` (126-146) —
  точка для проверки текста PR; задача CI `commit-messages` (ci.yml:139-156) — образец передачи env.
- PNG в дереве: `e2e/__screenshots__` (57), `_bmad-output/brainstorming/…/marks` (19),
  `docs/design/astrum-scena` (13), `demo/src/assets/images/watermarks` (1); парсера чанков нет,
  распаковка — `node:zlib` `inflateSync`.
- Тесты: `scripts/lib/identity.test.ts` (списки — инлайн-объекты; URL и hex собираются из частей),
  `scripts/check-identity.test.ts` (CLI во временных git-репо, `run(repo, denylist?, {ci})`).

**Пакет C**
- `_bmad-output/implementation-artifacts/sprint-status.yaml` -- плоская карта `development_status`;
  статусы `backlog`, `ready-for-dev`, `in-progress`, `review`, `done`, `optional`; эпики
  `^epic-\d+$`, ретро `^epic-\d+-retrospective$` (ключ `6-2-c3-epic-5-debt` содержит `epic-`);
  ключи без спек (родители, `6-2d-…`) допустимы. Спека `spec-<key>.md`, статус в кавычках.
- `deferred-work.md` -- записи `- source_spec:` с отступом в 2 пробела (`summary`, `evidence`,
  `target`, иногда `partial_by`, `previous_deferred_to`); `deferred-work-history.md` — `closed_by:` или
  `target: wontfix: …`. Ссылка в `epics.md` может переноситься: `\(deferred-work:\s+<basename>`;
  плейсхолдер `<source_spec>` (epics.md:719) не ссылка. Сегодня одно нарушение: запись про
  `spec-6-5a-i18n-dictionaries.md` (цель 6.18), в `epics.md:805` стоит `(deferred-work: none, 6.5)`.
- `scripts/check.ts:5-17` `CHECK_GROUPS`; `scripts/check.test.ts` `ALL_CHECKS`; YAML — `yaml` (корневая
  dev-зависимость).
- Цепочка после Build (`_bmad/custom/bmad-build.user.toml`, `on_complete`) уже запускает
  `pnpm release:check` перед `pr`, если скрипт есть, и останавливается на провале — правка не нужна.

## Tasks & Acceptance

**Пакет A — порядок релиза и версия ядра**
- [x] `.github/workflows/release.yml` -- `workflow_run` (`workflows: [CI]`, `types: [completed]`,
  `branches: [main]`) вместо `push`; публикация только при `event_name == 'workflow_run'`,
  `workflow_run.event == 'push'` и `conclusion == 'success'`; checkout `workflow_run.head_sha`; PR и
  `workflow_dispatch` — только dry-run; группа concurrency — одна на `main`, без отмены.
- [x] `scripts/release.test.ts` -- ожидания нового триггера, условий и `ref`; dry-run никогда не на
  `workflow_run`, публикация никогда не на `pull_request`/`workflow_dispatch`.
- [x] `scripts/lib/upgrading.ts`, `scripts/check-api-breaking.ts` -- «ядро изменилось» = изменён файл,
  который поставляет пакет (матчер по `files` из `package.json` базы и головы плюс `package.json`, `README.md`, `LICENSE`);
  исключение `repoFrom === repoTo` удалено; ошибка называет до 10 файлов и требует бамп версии ядра.
- [x] `scripts/check-api-breaking.test.ts`, `scripts/lib/upgrading.test.ts` -- изменение вне истории
  падает, только тесты/фикстуры проходят, бамп без изменений проходит; прежние тесты, менявшие ядро без
  бампа, получают бамп или меняют только тесты.
- [x] `.github/workflows/{ci,release,site}.yml` -- `timeout-minutes` каждой задаче (запас ≈3× обычной
  длительности по последним прогонам `gh run list`/`gh run view`; без данных — 15, e2e — 45);
  `scripts/ci-workflows.test.ts` — у каждой задачи трёх файлов он задан.
- [x] `packages/core/README.md` «Versions», `AGENTS.md` «Commits» -- любое изменение поставляемого ядра —
  история со своим номером и релизом; работа вне истории не трогает поставляемые файлы.
- [x] `docs/publication.md` -- новый раздел «Ruleset `main`»: правила (только PR, обязательные проверки,
  актуальная ветка, только merge-коммит) и точный список проверок по именам задач CI (в т.ч. `demo /
  gates` и задача PR из пакета B); переименование задачи требует правки ruleset.

**Пакет B — гейт identity**
- [x] `scripts/check-pr-text.ts` (+ тест) -- проверяет заголовок, тело и ветку PR: в CI — из
  `pull_request` события `GITHUB_EVENT_PATH`, локально — из `PR_TITLE`, `PR_BODY`, `PR_BRANCH`; через
  `identityViolations` с `cleanup: false` (`#`-строки Markdown проверяются); ошибка называет поле и строку.
- [x] `.github/workflows/ci.yml` -- задача `pr-text` на `pull_request` (`opened`, `edited`, `synchronize`,
  `reopened`; добавить эти типы в `on.pull_request`, не ломая отмену устаревших прогонов); поведение
  форка — по решению владельца для `pr-text`, `commit-messages` и `gates`.
- [x] `scripts/lib/identity.ts` (+ новый `scripts/lib/png-text.ts`) -- бинарный файл проверяется
  `findLeaks` по `textFragments`; у PNG дополнительно распакованные `tEXt`, `zTXt`, `iTXt` (сжатые — через
  `inflateSync` с `maxOutputLength` 1 МБ); нераспаковываемый или превысивший лимит чанк — ошибка с именем файла.
- [x] Отпечаток: `scripts/lib/identity.ts` `denylistFingerprint` (sha256 записей и `!`-строк после
  `parseDenylist` в исходном порядке — маскирование от него зависит), файл `scripts/identity-denylist.sha256`, команда
  `pnpm identity:fingerprint` его пишет; `check:identity` и `check-commit-msg` сверяют список с ним,
  ошибка называет сторону («local list (.identity-denylist or .env)» / «IDENTITY_DENYLIST secret»).
- [x] `docs/publication.md` -- политика форков (решение владельца; локальная проверка перед merge — `check:identity
  --require-list` и текст PR через `check-pr-text`) и обновление отпечатка при смене списка.
- [x] Тесты: PNG-фикстуры собираются в тесте (чанки с CRC), утечка в `tEXt`/`zTXt`/`iTXt` и в
  несжатом бинарнике по шаблону домена и `HEX_ID`; отпечаток совпал / локальный устарел / секрет устарел,
  без печати списка.

**Пакет C — гейты планирования и `release:check`**
- [x] `scripts/check-sprint-status.ts` + `scripts/lib/sprint-status.ts` (+ тесты) -- соответствие статусов
  спека→ключ: `draft`→`backlog`|`ready-for-dev`, `ready-for-dev`→`ready-for-dev`,
  `in-progress`→`in-progress`, `in-review`→`in-progress`|`review` (ревью пакета идёт при ключе `in-progress`), `done`→`done`; спека без ключа — ошибка; родитель
  `<e>-<s>-…` (без буквы, без спеки) `done` ⇔ все его дети `done` (дети `<e>-<s><буквы/цифры>-…` и
  `<e>-<s>-<буква><цифра>-…`); `epic-N: done` при незакрытой истории — ошибка.
- [x] `scripts/check-deferred-work.ts` + `scripts/lib/deferred-work.ts` (+ тесты) -- правила критерия
  истории; `epic <N>` и `triage` принимаются без сверки; `wontfix` в открытом файле — ошибка (ему место в
  истории); ровно один `target:` на запись.
- [x] `package.json`, `scripts/check.ts`, `scripts/check.test.ts` -- оба гейта в `pnpm check`.
- [x] `_bmad-output/planning-artifacts/epics.md:805` -- ссылка на `spec-6-5a-i18n-dictionaries.md`
  вместо `none, 6.5`, чтобы гейт был зелёным на текущем дереве.
- [x] `scripts/release-check.ts` (+ тест) и `pnpm release:check` -- последовательно:
  `check:api-breaking --base origin/main`, `check-commit-msg --range origin/main..HEAD`, версия ядра =
  `0.<epic>.<story>` версии репо, когда ядро изменено, `check:upgrading`, `check:identity` с флагом
  `--require-list` (без списка падает и локально); останавливается на первом провале.
- [x] `AGENTS.md` «Running and verifying» -- строки о `check:sprint-status`, `check:deferred-work`,
  `release:check`.

**Acceptance Criteria:**
- [x] Каждый критерий 6.16 в `epics.md` выполнен и отмечен `[x]` в конце своего пакета.
- [x] `pnpm check` и `pnpm build` зелёные после каждого пакета.
- [x] Записи `deferred-work.md` с `target: story 6-16-release-gates` закрыты `closed_by` в пакете, который
  их выполняет (PR — B, бинарники — B, форки — B).
- [x] Каждая названная в Verification регрессия продемонстрирована один раз (поломка → красный → откат).

## Design Notes

`workflow_run` срабатывает от файла `release.yml` ветки по умолчанию, поэтому OIDC trusted publishing
видит тот же workflow, что настроен в npm. Повтор неудачной публикации — «Re-run» прогона `release`
(тот же `head_sha`), а не `workflow_dispatch`, иначе ручной запуск обходил бы CI. Несколько merge подряд:
каждый зелёный CI запускает свой релиз, concurrency выстраивает их по очереди, `release.ts` пропускает
версии, которые npm уже знает.

## Verification

**Commands:**
- `pnpm check` -- expected: зелёный, включая новые гейты.
- `pnpm build` -- expected: зелёный.
- `pnpm vitest run scripts/` -- expected: зелёный.

**Регрессии и положительные контроли (демонстрируются при реализации):**
- A: вернуть исключение `repoFrom === repoTo` → тест «ядро вне истории» красный; контроль — тест видит
  непустой список изменённых поставляемых файлов. Вернуть `push` в `release.yml` → `release.test.ts`
  красный. Удалить `timeout-minutes` у одной задачи → `ci-workflows.test.ts` красный.
- B: убрать распаковку `zTXt` → тест PNG красный; контроль — фикстура действительно содержит чанк
  `zTXt` (парсер возвращает его). Убрать сверку отпечатка → тест «локальный устарел» красный.
- C: сменить статус ключа в фикстуре → гейт красный; убрать `(deferred-work: …)` из фикстуры `epics.md` →
  `check:deferred-work` красный; контроль — гейт на реальном дереве разобрал ≥1 спеку и ≥1 запись.

## Implementation Notes

**Пакет C закрыт 2026-12-02:** реализован, ревью Codex (цикл 1, 9 патчей, журнал ниже), D1 отложена
(`target: triage`), затем по решению владельца исправлена в этой истории и закрыта. После патчей `pnpm check` (2779 passed, 4 skipped) и `pnpm build`
зелёные; история закрыта (спека и ключ `done`).

**Пакет C — сделано (2026-12-02).**

- `check:sprint-status` (`scripts/lib/sprint-status.ts`): соответствие спека→ключ по таблице задачи,
  спека без ключа и неизвестный статус спеки — ошибка; статус ключа проверяется по его виду (эпик,
  история, ретро), ключ иного вида — ошибка. Родитель — ключ `^\d+-\d+-` без `[a-z]\d` после дефиса и без
  своей спеки, у которого есть дети (`<e>-<s>[a-z][a-z0-9]*-` и `<e>-<s>-[a-z]\d[a-z0-9]*-`); ключ без
  спеки и без детей (`6-17-…`) родителем не считается. `epic-N: done` при истории `N-…` не `done` —
  ошибка. На дереве: 77 ключей, 52 спеки, зелёный.
- `check:deferred-work` (`scripts/lib/deferred-work.ts`): записи — блоки `- source_spec:` с полями
  `  <name>:`; в открытом файле ровно один `target:`, нет `closed_by`, `wontfix` — ошибка, `epic <N>` и
  `triage` без сверки, `story <key>` — ключ есть в `sprint-status.yaml`, не `done`, раздел
  `### Story <e>.<s>:` в `epics.md` содержит `(deferred-work: <basename source_spec>)` (перенос строки
  внутри ссылки допустим, токены без `.md` — `none`, `<source_spec>` — не ссылки); в истории —
  `closed_by` или `target: wontfix: <причина>`. На дереве: 35 открытых, 95 закрытых записей, зелёный.
- Отклонение от Code Map: у записи про `footer.quote` (цель 6.18) `source_spec` был `none`, а правило
  требует ссылку именно на `source_spec`; поэтому, кроме ссылки в `epics.md`, `source_spec` записи
  заменён на `spec-6-5a-i18n-dictionaries.md` (она уже стояла в `partial_by`). Иначе гейт требовал бы
  `(deferred-work: none)`.
- `pnpm release:check` (`scripts/release-check.ts`, шаги в `scripts/lib/release-check.ts`): по порядку
  `check:api-breaking --base origin/main`, `check-commit-msg --range origin/main..HEAD`, версия ядра
  (если версия ядра в merge-base с `origin/main` отличается от рабочего дерева, она должна быть
  `0.<minor>.<patch>` версии репо), `check:upgrading`, `check:identity --require-list`; первый провал
  останавливает цепочку и называется. На этой ветке падает на `check:api-breaking` (README ядра без
  бампа до `0.6.16` — ожидаемо до коммита `build(core)`). После 9.3 (semver ядра от `1.0.0`) правило
  версии придётся сменить.
- Оба гейта в `CHECK_GROUPS` (последняя группа) и `ALL_CHECKS`; строки в AGENTS.md «Running and
  verifying». `pnpm check` (2773 passed, 4 skipped) и `pnpm build` зелёные.
- Регрессии (на реальном дереве, всё откачено):
  - `6-16-release-gates: backlog` в `sprint-status.yaml` → `pnpm check:sprint-status`: красный
    «spec-6-16-release-gates.md is "in-progress", key 6-16-release-gates is "backlog" (expected
    in-progress)». Контроль: зелёный прогон разобрал 77 ключей и 52 спеки.
  - удалена ссылка `(deferred-work: spec-6-5a-i18n-dictionaries.md)` из `epics.md` → `pnpm
    check:deferred-work`: красный «line 84 (spec-6-5a-i18n-dictionaries.md): story
    6-18-shell-and-gallery-ui-fixes in epics.md has no criterion with (deferred-work: …)». Контроль:
    зелёный прогон разобрал 35 открытых и 95 закрытых записей.
  - Те же поломки на фикстурах — тесты `check-sprint-status.test.ts` и `check-deferred-work.test.ts`
    (зелёный и красный прогон в одном тесте).

**Пакет B закрыт 2026-12-02:** реализован, ревью Codex в два цикла (журнал ниже): в цикле 1 B1/B2 —
intent_gap, решение владельца (текст PR из `GITHUB_EVENT_PATH`, Spec Change Log) и 9 патчей; в цикле 2
5 патчей; B6 отложена (`deferred-work.md`, `target: triage`). После патчей цикла 2 `pnpm check` (2722
passed, 4 skipped) и `pnpm build` зелёные.

**Пакет A закрыт 2026-12-01:** реализован, ревью Codex (цикл 1, 7 патчей, журнал ниже), после патчей
`pnpm check` (2665 passed, 4 skipped) и `pnpm build` зелёные.

**Пакет A — сделано (2026-12-01).**

- `release.yml`: `workflow_run` по `CI` (`completed`, `main`) вместо `push`; задача `release` пропущена
  при `workflow_run`, если CI не `push` или не `success`; публикация — только при `workflow_run` + `push` +
  `success`, dry-run — при любом другом событии; checkout `workflow_run.head_sha || github.sha`.
  Concurrency перенесена в задачу (`release-main` для `workflow_run`, `queue: max`,
  `cancel-in-progress: false`) — как `deploy` в `site.yml`: без `queue` GitHub держит один ожидающий
  прогон на группу и вытесняет промежуточный, и его версия ядра не попала бы в npm.
- `check:api-breaking`: «ядро изменилось» = изменён поставляемый файл (`isShippedBy`/`shippedFiles` в
  `scripts/lib/upgrading.ts`: `files` базы или головы, последний совпавший шаблон решает, `!` снимает,
  без `files` — всё; плюс `package.json`, `README.md`, `LICENSE`); `unreleasedCoreErrors(coreFrom,
  coreTo, changedShipped)` без версий репо, называет до 10 файлов. В фикстуре теста ядро получило
  `files`, как у настоящего (снимок поставляет только `tokens.json`), поэтому прежние тесты на
  `i18n.json` и др. не меняют поставляемых файлов; тест `tokens.json` получил бамп `0.3.2` и раздел
  `[0.3.2]`.
- `timeout-minutes` по прогонам 2026-11-29…30 (`gh run view`): `gates` 2.6–3.7 мин → 12, `demo-site`
  1.3–1.7 → 6, `e2e` 4.3–6.2 → 20, `commit-messages` <1 → 5, `release` 0.7 → 10; `site.yml` — 15 у
  каждой задачи (данные только от маленького демо, `live`/`deploy` в демо пропущены). Задача `demo`
  вызывает reusable workflow и ключа не принимает (GitHub), тест это и проверяет.
- Регрессии:
  - `check-api-breaking.ts`: `unreleasedCoreErrors` только при `fromRepoVersion !== toRepoVersion` →
    `pnpm vitest run scripts/check-api-breaking.test.ts -t "shipped file"`: 2 красных («fails a change
    to a shipped file … in a story or not», «sees a shipped file that the head drops from `files`»,
    `expected +0 to be 1`). Контроль: тот же тест требует в ошибке `(README.md, src/index.ts)`.
  - `push: branches: [main]` в `on` `release.yml` → `pnpm vitest run scripts/release.test.ts`: красный
    «runs after CI of a push to main, on pull requests and by hand, never on a push».
  - удалён `timeout-minutes: 6` у `demo-site` → `pnpm vitest run scripts/ci-workflows.test.ts`: красный
    «ci.yml sets timeout-minutes on every job that runs steps». Всё откачено.
- После ревью: `git diff --name-only --no-renames -z` (перенос в `__fixtures__` виден по исходному пути,
  не-ASCII пути не квотируются); случаи CLI с тестами/фикстурами коммитят изменения, добавлены случаи
  «новый поставляемый файл», «перенос в `__fixtures__`», «не-ASCII путь». Регрессии: без `--no-renames
  -z` (разделитель `\n`) → красные «fails a shipped file moved into a fixture directory …» и «names a
  non-ASCII shipped path as it is»; `isShippedBy` поставляет `/__fixtures__/` → красный «passes a
  change to the tests, fixtures and unshipped snapshots …» (`a core change without a core release`).
  Всё откачено. `release.test.ts`: условие задачи сверяется целиком (`toBe`), подписка
  `workflow_run.workflows` — с `name` из `ci.yml`.
- README ядра изменён, поэтому `check:api-breaking` на этой ветке падает до бампа ядра до `0.6.16`
  (коммит `build(core)` при выпуске истории, как решил владелец).

**Пакет B — сделано (2026-12-02).**

- `scripts/lib/png-text.ts`: `pngTextChunks` проходит чанки до `IEND`, читает `tEXt`, распаковывает
  `zTXt` и сжатый `iTXt` (`inflateSync`, `maxOutputLength` 1 МБ); битый, обрезанный, нераспаковываемый
  или превысивший лимит чанк — ошибка с типом чанка, без текста. `identity.ts`: `binaryTexts`
  (`textFragments` + тексты чанков PNG) и `findBinaryLeaks` — один `findLeaks` по строкам, склеенным
  `\n` (ни запись, ни шаблон его не пересекают; по фрагментам по отдельности гейт шёл 23 с вместо
  5 с). `check:identity` называет правило бинарника один раз на файл, ошибку чанка — с именем файла.
  На реальном дереве шаблоны нашли в XMP 32 JPEG демо `http://ns.adobe.com/…` — пространство имён XMP,
  добавлено в `PUBLIC_HOSTS`; у 90 PNG дерева текстовых чанков нет.
- Отпечаток: `denylistFingerprint` (sha256 записей, затем `!`-контекстов, в исходном порядке),
  `scripts/identity-denylist.sha256` (записан `pnpm identity:fingerprint` из локального списка
  владельца, 12 записей, 3 контекста), `fingerprintProblem`/`checkFingerprint` — в `check:identity`,
  `check-commit-msg` и `check-pr-text`; файл читается из cwd (корня репо), его отсутствие при заданном
  списке — ошибка. Сторона: в CI «IDENTITY_DENYLIST secret is stale», иначе «local list is stale
  (.identity-denylist or .env)».
- Форки: `IDENTITY_FORK_PR` (`listRequired` = CI и не форк); в `gates` выражение с
  `github.event_name == 'pull_request' &&` (на push в `main` `pull_request` пуст и сравнение дало бы
  `true`). `check:identity --require-list` падает без списка везде.
- `check-pr-text.ts` + `pnpm check:pr-text`; задача `pr-text` в `ci.yml`, значения PR только через
  `env`. `on.pull_request.types` = `opened, edited, synchronize, reopened`; `edited` перезапускает весь
  CI, а не только `pr-text`: задача, пропущенная на правке текста, отчиталась бы ruleset'у успехом за
  голову, которую не проверяла; отмена устаревших прогонов прежняя (группа по номеру PR).
- Тестам CLI (`check-identity`, `check-commit-msg`, `publication-tree`) дан отпечаток их списка;
  хук-тест копирует `png-text.ts`. Записи `deferred-work.md` пакета B (PR, бинарники, форки) перенесены в
  `deferred-work-history.md` с `closed_by`; критерии 6.16 о PR, бинарниках, форках и отпечатке
  отмечены `[x]`. `pnpm check` (2707 passed, 4 skipped) и `pnpm build` зелёные.
- Регрессии:
  - `zTXt` без распаковки (`texts: [name]`) → `pnpm vitest run scripts/lib/png-text.test.ts
    scripts/lib/identity.test.ts scripts/check-identity.test.ts`: 7 красных, в т.ч. «reads the text
    chunks of a PNG, compressed ones inflated» (`identity.test.ts:164`, `expected 0 to be greater than
    0`). Контроль: строкой выше `pngTextChunks(file)` той же фикстуры вернул один чанк — `zTXt` в ней есть.
  - `checkFingerprint` всегда `undefined` → `pnpm vitest run scripts/check-identity.test.ts -t "stale
    local list"`: красный «fails a stale local list, naming the side and never the list»
    (`expected +0 to be 1`). Всё откачено.
- Не сделано здесь: секрет `IDENTITY_DENYLIST` в GitHub должен совпасть с локальным списком, иначе CI
  ветки упадёт «secret is stale» — проверит первый прогон CI; ruleset получает `pr-text` после её
  первого отчёта (раздел 12).

**Пакет B, цикл 1 ревью — патчи (2026-12-02).**

- `check-pr-text`: `readPrText` в CI (`GITHUB_EVENT_PATH` задан) читает `pull_request.title`, `body`
  (`null` → пусто) и `head.ref` из события; без `pull_request` — ошибка; `PR_*` — только локально.
  Пустой заголовок или ветка — ошибка (тело может быть пустым). Задача `pr-text` передаёт в `env` только
  `IDENTITY_DENYLIST` и `IDENTITY_FORK_PR`; `ci-workflows.test.ts`: ни в одном `env` задачи или шага нет
  текста PR, `run` шага — ровно вызов скрипта.
- `release.yml`: `pull_request.types` как у CI (`opened, edited, synchronize, reopened`), чтобы
  перенацеливание PR на `main` запускало обязательную проверку `release`; в `release.test.ts` — только
  это ожидание.
- PNG: `pngChunks` (чанки и байты после `IEND`) и `textChunks` в `png-text.ts`; `binaryStrings` в
  `local-paths.ts` берёт сырые фрагменты по данным каждого чанка (длина, тип и CRC больше не продолжают
  строку) плюс декодированные тексты; `identity.binaryTexts` — их объединение. `check:local-paths`
  ищет пути и в декодированных текстах (полными шаблонами, `~/` тоже), битый чанк — ошибка с именем
  файла; `local-paths.ts` импортирует `png-text.ts` напрямую, цикла с `identity.ts` нет.
- `checkFingerprint` без списка не читает файл отпечатка.
- Тесты: `pngAfterIdat` — сжатый текстовый чанк после `IDAT` находится (`png-text`, `identity`,
  `local-paths`); URL из `PUBLIC_HOSTS` в конце `tEXt`, чей CRC начинается с буквы, проходит (контроль:
  поиск по всему файлу даёт `domain`); путь только в `zTXt`/`iTXt` находит `check:local-paths`;
  запись с `é` в Latin-1 `zTXt` роняет CLI с файлом и правилом.
- `docs/publication.md` §13: сначала просмотр `git diff origin/main...HEAD -- scripts package.json
  pnpm-lock.yaml pnpm-workspace.yaml .npmrc`, затем цепочка через `&&`, метаданные PR одним
  `gh pr view --json title,body,headRefName`.
- Строка триажа B (`https://example.com` + байт CRC) переписана без склеенного хоста: гейт identity
  читал её как чужой домен.
- Регрессии: в `readPrText` событие игнорируется (`if (false && env.GITHUB_EVENT_PATH)`) → `pnpm
  vitest run scripts/check-pr-text.test.ts`: 3 красных, в т.ч. «reads the pull request from the event
  file in CI, not from env»; `|| true` после вызова в `ci.yml` → `scripts/ci-workflows.test.ts`: красный
  «checks the title, body and branch of a PR from the event file, failing the job on a leak». Откачено.
  Тесты затронутых файлов (11 файлов, 213 passed, 4 skipped) зелёные; полный `pnpm check` не
  перезапускался.

**Пакет B, цикл 2 ревью — патчи (2026-12-02).**

- `docs/publication.md` §13: голова PR скачивается без checkout (`git fetch origin
  "+pull/$n/head:pr-$n"`), сначала просмотр `git diff origin/main...pr-$n -- scripts package.json
  pnpm-lock.yaml pnpm-workspace.yaml .npmrc .husky`, затем `git -c core.hooksPath=/dev/null checkout`
  (хуки Husky форка не запускаются); проверенный `sha` (`git rev-parse HEAD`) сверяется с `headRefOid`
  того же `gh pr view --json`, merge — `gh pr merge "$n" --merge --match-head-commit "$sha"`.
- Тесты: тело PR из файла события с записью на строке 3 → `PR body: line 3` без текста
  (`check-pr-text.test.ts`); у задачи и шага `pr-text` нет `continue-on-error` (`ci-workflows.test.ts`);
  находка в байтах после `IEND` PNG роняет `check:identity` и `check:local-paths` с именем файла.
- Регрессии: `body: ''` в событии → красный «checks the body read from the event file, naming its line
  only»; `binaryStrings` без `trailing` → красные «scans the bytes after the IEND of a PNG» в
  `check-identity.test.ts` и `check-local-paths.test.ts`; `continue-on-error: true` у шага `pr-text` →
  красный «checks the title, body and branch of a PR from the event file, failing the job on a leak».
  Всё откачено; тесты затронутых файлов (4 файла, 81 passed) зелёные, полный `pnpm check` не
  перезапускался.

## Spec Change Log

- 2026-12-02, пакет B, цикл 1, находки B1/B2 (intent_gap): runner печатает `env:` шага в лог, поэтому
  текст PR с утечкой оставался в логе CI, а длинное тело могло не влезть в переменную окружения.
  Владелец решил: в CI `check-pr-text` читает заголовок, тело и ветку из события `GITHUB_EVENT_PATH`,
  задача `pr-text` не передаёт их в `env`; `PR_*` остаются для локальной проверки форка. Изменены
  замороженный пункт «Always» и задача `check-pr-text`. Избегаемое состояние: текст PR в `env` любого
  шага. KEEP: остальной пакет B (PNG, отпечаток, форки, документация) не откатывается и не переделывается.

## Review Triage Log

### Пакет A, цикл 1 (Codex: blind, edge, verification-gap)

| # | Находка | Вердикт | Основание | Маршрут |
|---|---|---|---|---|
| A1 | `git diff --name-only` с переименованиями: файл, перенесённый из `src` в `__fixtures__`, виден только как исключённый (blind, edge, vgap) | low | `check-api-breaking.ts:144` без `--no-renames`; правка — один флаг | patch |
| A2 | Кавычки Git в не-ASCII путях ломают срез префикса (blind, edge, vgap) | low | `core.quotePath` по умолчанию, срез `CORE_DIR.length + 1`; правка — `-z` | patch |
| A3 | Тест фикстур пишет неотслеживаемые файлы, `git diff` их не видит; нет случая с добавленным поставляемым файлом (blind, edge, vgap) | medium | `check-api-breaking.test.ts:439` — `write` без коммита, тест зелёный при любой классификации | patch |
| A4 | Тест условия задачи `release` проверяет две подстроки (blind, vgap) | medium | `release.test.ts:329` `toContain`; `&& false` не ломает тест | patch |
| A5 | `workflows: ['CI']` в тесте — литерал, переименование CI молча остановит релизы (vgap) | medium | `release.test.ts:318`, связи с `name` в `ci.yml` нет | patch |
| A6 | Ruleset требует `pr-text` до появления задачи (blind, edge) | low | `docs/publication.md` §12; GitHub даёт требовать проверку только после её отчёта | patch |
| A7 | §9 `docs/publication.md` и ADR-0016 описывают релиз по push (blind, edge) | low | ADR-0016:294 «запускается push в `main`»; AGENTS.md требует править ADR в том же изменении | patch |
| A8 | Старшая версия опубликована раньше младшей — npm отказывает младшей в теге `latest`, «Re-run» не поможет (blind, edge, vgap) | low | Ruleset §12 требует актуальную ветку: второй merge возможен только после повторного CI своего PR (≈ длительности CI `main`), а релиз первого стартует сразу по окончании его CI; владелец сливает истории по одной. Правка — логика dist-tag в `release.ts` | reject |
| A9 | Provenance npm записывает `GITHUB_SHA` (голова `main` на момент запуска), а сборка — из `head_sha` (blind, edge, vgap) | low | Расхождение только если второй merge попал в окно между merge и стартом релиза; то же основание, что A8. Правка — отдельная архитектура публикации | reject |
| A10 | Dry-run на PR идёт в задаче с `id-token: write` (blind) | low | Было так до истории (`release.yml` базы); PR из форков `id-token` не получают, ветки репо — только владельца | reject |
| A11 | `check:api-breaking` не идёт на push в `main` (blind) | low | Ruleset §12 разрешает в `main` только PR, где гейт обязателен | reject |
| A12 | README ядра изменён, версия `0.6.15` — гейт падает (blind, edge) | false | Решение владельца в Intent: `0.6.16` ставит коммит `build(core)` цепочки `/ver` (AGENTS.md «Commits») | reject |
| A13 | Матчер расходится с упаковщиком: другие имена README/LICENSE, `COPYING`, `.npmignore`, `bin` (blind, edge) | false | В `packages/core` есть только `README.md`, `LICENSE`, нет `.npmignore`; `bin` входит в `files` | reject |
| A14 | Тесты в скрытых каталогах `src` (семантика dotfiles) (edge) | false | В `packages/core/src` нет каталогов с точкой (`find -name '.*' -type d` пусто) | reject |
| A15 | Смена `tsconfig.build.json` меняет `dist` без бампа (blind) | low | `dist` строится `tsc` из `src`; изменение одной конфигурации без `src` редко, а покрытие требует и корневого `tsconfig.base.json`, вне решения владельца о составе поставляемого | reject |
| A16 | `queue: max` держит 100 ожидающих, следующие отменяются (edge) | low | Нужно больше 100 релизов в очереди одновременно; у владельца — одна история за раз | reject |
| A17 | Спека `in-review`, ключ `in-progress` — будущий `check:sprint-status` красный (blind) | — | Правка — текст спеки (пакет C), не код; учтено при планировании пакета C | reject |
| A18 | `identityViolations` по умолчанию срезает `#`-строки (blind) | — | Правка — текст спеки (пакет B); учтено при планировании пакета B | reject |
| A19 | Локальная проверка форка без списка и без текста PR (blind) | — | Правка — текст спеки (пакет B); учтено при планировании пакета B | reject |
| A20 | Отпечаток сортирует `!`-контексты, а маскирование зависит от порядка (blind) | — | Правка — текст спеки (пакет B); учтено при планировании пакета B | reject |
| A21 | Распаковка PNG без лимита (blind) | — | Правка — текст спеки (пакет B); учтено при планировании пакета B | reject |
| A22 | `wontfix` в открытом файле: эпик разрешает, спека запрещает (blind) | false | Правило deferred-targets (`bmad-build.user.toml`): запись `wontfix` сразу уходит в `deferred-work-history.md`; критерий эпика перечисляет значения поля для обоих файлов | reject |

### Пакет B, цикл 1 (Codex: blind, edge, verification-gap)

| # | Находка | Вердикт | Основание | Маршрут |
|---|---|---|---|---|
| B1 | Runner печатает `env:` шага в лог до запуска скрипта: заголовок, тело и ветка PR с утечкой остаются в логе CI (blind, edge) | medium | `ci.yml` задача `pr-text`: `PR_TITLE`/`PR_BODY`/`PR_BRANCH` в `env` шага; GitHub показывает `env` в шапке шага. Противоречит замороженному «вывод гейтов identity никогда не печатает совпавший текст», а замороженное «значения PR только через `env`» требует именно этого | intent_gap |
| B2 | Тело PR больше лимита одной переменной окружения (`MAX_ARG_STRLEN` 128 КБ) — шаг не стартует (edge) | low | Тело до 65536 символов, в UTF-8 до ~196 КБ; уходит вместе с B1, если поля читаются из `GITHUB_EVENT_PATH` | intent_gap (с B1) |
| B3 | Перенацеливание PR на `main` (`edited`) запускает CI, но не `release`: обязательная `release` висит (blind) | low | `release.yml` `pull_request` без `types`; правка — одна строка | patch |
| B4 | Регламент форка запускает код форка (скрипты, `package.json`) со списком владельца (blind, edge) | medium | `docs/publication.md` §13: `gh pr checkout` → `pnpm check:identity` на ветке форка; правка — шаг «сначала прочитать дифф `scripts/`, `package.json`, `pnpm-lock.yaml`» | patch |
| B5 | Регламент не падает сразу; упавший `gh pr view` даёт пустые поля, CLI принимает пустые заголовок и ветку (blind, edge) | low | `docs/publication.md` §13 — отдельные команды; `check-pr-text.ts:42` проверяет только `undefined` | patch |
| B6 | Файл, добавленный и удалённый внутри PR, попадает в историю `main` merge-коммитом (blind) | medium | Гейт дерева видит только итоговое дерево; так было до истории для любого PR | defer |
| B7 | Текст merge-коммита не проверяется (blind) | low | Текст GitHub по умолчанию — «Merge pull request #N from <репо>/<ветка>» и заголовок PR, которые проверяет `pr-text`; ручная правка текста при merge — у владельца | reject |
| B8 | Пустой `--range` проходит в CI без списка (blind) | low | В PR всегда ≥1 коммит в диапазоне, а `gates` без списка падает независимо (`check-identity.ts`, `listRequired`) | reject |
| B9 | Ротация списка: секрет обновлён раньше, чем отпечаток попал в `main` — перезапуск старого прогона красный (blind) | low | Окно — от смены секрета до merge PR с отпечатком; ruleset требует актуальную ветку, владелец сливает по одной истории | reject |
| B10 | Локальный путь только в сжатых метаданных PNG проходит оба гейта (blind) | low | `check-local-paths.ts:29` сканирует сырые байты; `binaryTexts` в `check:local-paths` не применяется; правка — распакованные чанки в `findBinaryLocalPaths` | patch |
| B11 | Байты CRC после URL в конце `tEXt` удлиняют хост — ложный `domain` у чистого PNG (blind, edge, vgap) | medium | vgap: `https://example.com` в `tEXt` дал фрагмент из URL и байта CRC `f` (хост `example.comf`); `binaryTexts` склеивает сырые фрагменты через границы чанков | patch |
| B12 | PNG без `IEND` на границе чанка принимается (blind, edge) | false | Отсутствующих байтов нет в файле — в них нечему утечь; всё, что есть, прочитано | reject |
| B13 | Не проверяются метод сжатия `zTXt` и флаг `iTXt` (blind, edge) | false | Неверный заголовок с успешной распаковкой даёт тот же текст, и он сканируется; нераспаковываемый — ошибка (`png-text.ts` `inflate`) | reject |
| B14 | Лимит 1 МБ на чанк, не на файл: много чанков исчерпают память (blind, edge) | low | В дереве 90 PNG, ни у одного нет текстовых чанков; гигабайты требуют >1000 сжатых чанков в файле владельца; правка добавляет учёт | reject |
| B15 | Фикстуры кладут текстовые чанки только до `IDAT` (blind) | low | `png-fixture.ts` `png()`; регрессия «стоп на `IDAT`» тестами не ловится | patch |
| B16 | Без списка нечитаемый файл отпечатка роняет гейт до шаблонов (edge) | low | `checkFingerprint` читает файл до проверки `entries.length === 0` (`identity.ts`) | patch |
| B17 | Перенос `!`-строки через запись не меняет отпечаток (edge) | false | `parseDenylist` (`identity.ts:106-116`) отдаёт тот же `Denylist`, поэтому и поведение всех гейтов то же | reject |
| B18 | Тест не видит код выхода шага `pr-text` (хвост «или true» проходит) (vgap) | low | vgap: шаг с хвостом «или true» зелёный при отказе скрипта, `ci-workflows.test.ts` сверяет только команду | patch |
| B19 | Нет теста на акцентированную запись списка в `zTXt` (Latin-1) (vgap) | low | vgap: декодер `zTXt` в UTF-8 теряет `René`, тесты зелёные | patch |

### Пакет B, цикл 2 (Codex: blind, edge, verification-gap)

Перед циклом: `pnpm check` (2719 passed, 4 skipped) и `pnpm build` зелёные на дереве после патчей цикла 1.
Пропуск цикла 1: находка edge «голова форка меняется между локальной проверкой и merge» не попала в
журнал; она повторена здесь как C5.

| # | Находка | Вердикт | Основание | Маршрут |
|---|---|---|---|---|
| C1 | Тест таймаутов падает: в диффе нет `site.yml` (blind) | false | `site.yml` изменён пакетом A (`git status`: `M .github/workflows/site.yml`); в дифф ревью B не включён | reject |
| C2 | Гейт API оставляет условие версии репо (blind) | false | Исключение удалено в пакете A (`check-api-breaking.ts`, `unreleasedCoreErrors` без версий репо); файл вне диффа B | reject |
| C3 | ADR-0016 описывает релиз по push (blind) | false | ADR-0016 изменён в пакете A (патч A7); вне диффа B | reject |
| C4 | `gh pr checkout` форка запускает его хуки до проверки (blind, edge) | medium | `.husky/_/h` выполняет `.husky/<hook>` из рабочего дерева; `post-checkout` форка сработает при checkout | patch |
| C5 | Владелец проверяет локальный `HEAD`, а мержит, возможно, новую голову форка (blind, edge, цикл 1 edge) | low | §13 не связывает проверенный SHA с merge; правка — `headRefOid` и `gh pr merge --match-head-commit` | patch |
| C6 | `check:local-paths` печатает найденный путь, теперь и из сжатых чанков (blind) | low | Печать совпадения — поведение гейта до истории (`check-local-paths.ts`, ветка текста); правило «не печатать совпадение» в Boundaries касается гейтов identity, а имя владельца в пути ловит его список | reject |
| C7 | `body` отсутствует или не строка — считается пустым (blind, edge) | false | В событии `pull_request` GitHub `body` всегда строка или `null`; иное событие без `pull_request` падает (`readPrText`) | reject |
| C8 | `&amp;` в XMP обходит буквальную запись списка (blind) | low | Записи — имена, домены, ID; нужна запись с `&`, `<` или `"`; правка — разбор XML | reject |
| C9 | Пустой или битый файл отпечатка винит список (edge) | low | Сообщение называет `FINGERPRINT_FILE` и `pnpm identity:fingerprint`, который чинит и битый файл | reject |
| C10 | Тест события не ловит потерю тела PR (`body: ''`) (vgap) | low | vgap: тест события кладёт утечку только в ветку | patch |
| C11 | `continue-on-error: true` у шага `pr-text` проходит тесты (vgap) | low | vgap: `ci-workflows.test.ts` сверяет команду и env, не обработку отказа | patch |
| C12 | Данные после `IEND` не проверены ни одним гейтом (vgap) | low | vgap: без `trailing` в `binaryStrings` тесты зелёные | patch |
| C13 | Release по `workflow_run`: provenance с `GITHUB_SHA` (blind, edge, vgap) | low | carried — A9 | reject |
| C14 | Старшая версия раньше младшей: `latest` (blind, edge, vgap) | low | carried — A8 | reject |
| C15 | `id-token: write` у dry-run (blind, edge) | low | carried — A10 | reject |
| C16 | `queue: max` — 100 ожидающих (edge) | low | carried — A16 | reject |
| C17 | Текст merge-коммита не проверяется (blind) | low | carried — B7 | reject |
| C18 | Файл, добавленный и удалённый внутри PR, остаётся в истории (blind) | medium | carried — B6 (defer, уже записан) | defer |
| C19 | Ротация списка: окно секрета (blind) | low | carried — B9 | reject |
| C20 | Метод сжатия и флаг `iTXt` не проверяются (blind, edge) | false | carried — B13 | reject |
| C21 | PNG без `IEND` принимается (blind, edge) | false | carried — B12 | reject |
| C22 | Лимит распаковки на чанк, не на файл (blind, edge) | low | carried — B14 | reject |
| C23 | Порядок записей и `!`-строк в отпечатке (edge) | false | carried — B17 | reject |

### Пакет C, цикл 1 (Codex: blind, edge, verification-gap)

Дифф ревью — изменения пакета C относительно `HEAD` (`0117b06`), неотслеживаемые файлы включены.

| # | Находка | Вердикт | Основание | Маршрут |
|---|---|---|---|---|
| D1 | Цепочка после Build (`on_complete`) пушит `ver` до `release:check` и не содержит коммита `build(core)` с бампом ядра и разделом `UPGRADING.md` (blind) | medium | `_bmad/custom/bmad-build.user.toml` `on_complete`: шаг 2 `ver` с push, шаг 3 `release:check`; бампа ядра в цепочке нет. Правка — файл агентской настройки; по решению владельца исправлено в этой истории (`on_complete`: `build(core)`, `release:check` до пуша) | defer → закрыто |
| D2 | `release:check` берёт версии из рабочего дерева, а сообщения коммитов из `HEAD` (blind) | low | Цепочка запускает его после коммитов `ver`/`build(core)`, дерево чистое; правка — новая проверка грязного дерева | reject |
| D3 | Пара версия репо ↔ версия ядра проверяется только локально, не в CI (blind) | low | Задача пакета C и критерий 6.16 помещают сверку в `release:check` («локально повторяет»); CI-проверка пары — новое правило вне критерия | reject |
| D4 | Фикстуры `release:check` держат `origin/main` == `HEAD`: чтение базы из `HEAD` вместо merge-base проходит (blind, vgap) | medium | vgap: бамп только в рабочем дереве (`release-check.test.ts`), коммита на ветке нет | patch |
| D5 | Свободная спека Build `spec-<slug>.md` без ключа роняет `pnpm check` (blind) | medium | `check-sprint-status.ts` берёт каждый `spec-*.md`; step-01 Build пишет свободные спеки в тот же каталог | patch |
| D6 | `development_status: []` и статус `[done]` проходят разбор (blind, edge) | low | Файл пишут скрипты BMAD картой строк; правка — новые проверки типов | reject |
| D7 | `STORY_KEY` проверяет только числовой префикс: `6-16typo` проходит (blind, edge) | low | Ключи создаёт sprint-planning из `epics.md` по шаблону `<e>-<s>-<slug>`; правка — полная грамматика ключа | reject |
| D8 | Статус спеки `constructor` берёт унаследованное свойство и роняет гейт (blind, edge) | low | `KEY_STATUSES_OF_SPEC[status]` на объекте-литерале; правка — `Object.hasOwn`, одна строка | patch |
| D9 | CRLF в `deferred-work*.md` — ноль записей, гейт молча зелёный (blind, edge) | low | `parseEntries` делит по `\n`, `ENTRY_START` с `$` не совпадает со строкой с `\r`; правка — `/\r?\n/` | patch |
| D10 | Запись без `source_spec` прячется или отдаёт поля предыдущей (blind, edge ×2) | low | Записи пишет Build по одному шаблону с `- source_spec:`; правка — разбор границ элементов списка | reject |
| D11 | Ссылка `(deferred-work: …)` засчитывается в любом месте раздела истории, не только в критерии (blind, edge, vgap) | low | В разделах `epics.md` ссылки стоят только в критериях; перенос ссылки в прозу или комментарий — ручная порча; правка — разбор пунктов списка с переносами | reject |
| D12 | Одно имя спеки закрывает несколько записей одной истории (blind) | false | Критерий 6.16 определяет ссылку как `(deferred-work: <source_spec>)` — по имени спеки, а не записи | reject |
| D13 | Запись Build `source_spec: none` с целью-историей не может пройти: `none` не ссылка (blind) | medium | step-01 Build пишет split-записи с `source_spec: none`; `deferredLinks` отбрасывает токены без `.md` | patch |
| D14 | Пустой `closed_by:` проходит гейт истории (blind, edge) | low | `historyEntryErrors` проверяет только наличие поля; правка — непустое значение | patch |
| D15 | Критерий 6.16 перечисляет `wontfix` как цель открытой записи, гейт её отвергает (blind, edge) | false | carried — A22 | reject |
| D16 | Дочерний ключ `6-2-a2-…` сверяется по разделу родителя `Story 6.2` (edge) | false | В `epics.md` у дочерних ключей вида `<e>-<s>-<буква><цифра>` нет своих заголовков (только `### Story 6.2:`), их критерии живут в разделе родителя | reject |
| D17 | Цель с опечаткой в статусе принимается как открытая (edge) | false | Тот же `pnpm check` запускает `check:sprint-status`, `statusErrors` отвергает статус вне списка вида ключа | reject |
| D18 | Ошибка `git show` базы считается отсутствием ядра (edge) | low | При `coreFrom` undefined `coreVersionErrors` всё равно требует `0.<e>.<s>` — гейт не пропускает чужую версию, а падает | reject |
| D19 | Версия репо со старшей ≠ 1 или огромными числами (edge) | low | Версия репо — `1.<epic>.<story>` по AGENTS.md «Commits»; правка — новые проверки | reject |
| D20 | Фикстура git `release-check.test.ts` наследует хуки и подпись разработчика (edge) | low | `check-api-breaking.test.ts:25` отключает `core.hooksPath`; правка — те же флаги `-c` | patch |
| D21 | Алиас `release:check` в корневом `package.json` не проверяется тестом (vgap) | low | vgap: удаление `scripts["release:check"]` оставляет тесты зелёными, а цепочка Build ищет именно его | patch |
| D22 | CLI `check:sprint-status` проверен только на первой спеке (vgap) | low | vgap: фикстура с одной спекой; `break` после первой спеки проходит | patch |
