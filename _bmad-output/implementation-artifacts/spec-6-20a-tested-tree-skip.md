---
title: 'Пропуск проверок на main по дереву, проверенному прогоном PR'
type: 'feature'
created: '2026-12-18'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'a0d3aba88cd5243bfc523a2266fd1608cb7dafc3'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md'
  - '{project-root}/docs/adr/0015-ci-reuse-policy.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `site.yml` ядра на каждый push в `main` заново гоняет lint, typecheck, gates и проверку
леджера, хотя прогон PR уже проверил ровно это дерево; в CI монолита это пропускал джоб `reuse`
(ADR-0015), а сайт на ядре его теряет. Собственные джобы сайта (будущие e2e) тоже не могут узнать, что
дерево уже проверено.

**Approach:** Перенести политику ADR-0015 в `site.yml`: `gates` прогона PR записывает артефакт
`tested-tree-<sha дерева>`, новый джоб `reuse` на push в `main` ищет его у успешного прогона PR для
второго родителя merge-коммита и отдаёт `verified`; проверки `gates` пропускаются только при
`verified == 'true'`, а workflow отдаёт `verified` наружу. Демо ядра выключает это новым входом.

Решения (выведены из критерия 1, ADR-0015 и истории; владелец может переиграть на чекпоинте):

1. При `verified` пропускаются Lint, Typecheck, `astrum-scena check` и проверка леджера. Сборка,
   `dist check` (проверяет именно тот `dist`, что уйдёт в деплой), загрузка `dist`, `live` и `deploy`
   идут всегда.
2. Логика — тело `actions/github-script` в джобе `reuse`, без checkout и `pnpm install`, по образцу
   шага freshness; ищутся прогоны того же workflow сайта (файл из `GITHUB_WORKFLOW_REF`).
3. Предпроверки «дерево head == дерево merge» нет: она лишала reuse отстающие PR, чей прогон записал
   ровно попавшее в `main` дерево (запись 5.8 в `deferred-work-history.md`); решает только артефакт.
4. Вход `reuse` (boolean, по умолчанию `true`); `ci.yml` ядра передаёт демо `reuse: false` — демо на
   `main` проверяется целиком, как требует ADR-0015 для репо ядра.
5. Джоб `reuse` просит `actions: read`, поэтому вызывающий workflow сайта обязан её выдать (GitHub
   проверяет права всех джобов вызванного workflow) — ломающее изменение, запись в `UPGRADING.md`
   под `[Unreleased]`.

## Boundaries & Constraints

**Always:** Любая неопределённость (не два родителя, нет успешного прогона PR из того же репо, артефакт
истёк или не найден, ошибка API) оставляет `verified` пустым и запускает всё; причина — в notice и в
summary шага. Выражения `${{ }}` в `run:` не попадают — только через `env`. Все действия запинены по SHA.

**Never:** Не трогать эталонный сайт и не переносить его имена (AD-22); не добавлять reuse в `ci.yml`
ядра; не пропускать сборку, `dist check`, `live`, `deploy`; не добавлять команду в bin (снапшот API не
меняется); не поднимать версию (ветку выпускает последняя часть 6.20).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Доказано | merge с двумя родителями, успешный прогон PR того же workflow и репо с живым `tested-tree-<дерево merge>` | `verified=true`, notice со ссылкой на прогон; проверки `gates` пропущены | — |
| Squash | у коммита один родитель | `verified` пуст | notice «not a two-parent merge» |
| Нет прогона | успешных прогонов для head нет или все из форка | `verified` пуст | notice с head |
| База сдвинулась | артефакт прогона назван другим деревом или истёк | `verified` пуст | notice с деревом |
| Ошибка API | любой вызов бросает | `verified` пуст, джоб зелёный | notice с текстом ошибки |
| PR | `pull_request` | `reuse` пропущен, всё идёт, в конце `gates` — артефакт дерева | — |
| Демо | `reuse: false` | ни `reuse`, ни записи дерева | — |

</frozen-after-approval>

## Code Map

- `.github/workflows/site.yml` -- `on.workflow_call`: вход `reuse`, `outputs.verified` из
  `jobs.reuse.outputs.verified`. Новый джоб `reuse` (`if: inputs.reuse && push && main`,
  `permissions: {contents: read, actions: read}`, timeout 5, один шаг github-script `id: check`).
  `gates`: `needs: reuse`, `if: ${{ !cancelled() }}`, `if: needs.reuse.outputs.verified != 'true'` на
  Lint/Typecheck/Gates/Fact-check ledger; в конце шаги записи дерева (`git rev-parse 'HEAD^{tree}'`,
  `upload-artifact` `tested-tree-<sha>`, `retention-days: 30`) при `inputs.reuse && pull_request`.
  `live`: `if` дополнить `!cancelled() && needs.gates.result == 'success'` (неявный `success()` падает
  на пропущенном предке). `deploy` уже явный. Шаг «Skipped jobs» — без изменений.
- Монолит (чтение): `scripts/lib/ci-reuse.ts` (`decideReuse`, `hasLiveArtifact` — имя точно и
  `!expired`, т.к. фильтр API — префикс), `scripts/ci-reuse.ts` (фильтр `conclusion === 'success'` и
  `head_repository.full_name === repository`). Через octokit: `github.rest.git.getCommit`,
  `actions.listWorkflowRuns({workflow_id: <файл>, event: 'pull_request', head_sha, status: 'success'})`,
  `actions.listWorkflowRunArtifacts({run_id, name})`.
- `.github/workflows/ci.yml:111-120` -- джоб `demo`: `reuse: false`, `permissions` + `actions: read`.
- `scripts/ci-workflows.test.ts` -- входы (`:130`), `runGithubScript` (`:276`, вынести из `deploy` на
  уровень файла), проверки `ci.yml` (`:360`).
- `packages/core/templates/site/.github/workflows/ci.yml` + `packages/core/src/cli/commands/init.test.ts:158`
  -- `actions: read` в правах вызова.
- `packages/core/docs/tooling.md:146-209`, `packages/core/docs/infrastructure.md:195-242` -- пример
  вызова с `actions: read`, джоб `reuse`, вход, выход и как джоб сайта его читает.
- `docs/adr/0015-ci-reuse-policy.md` -- переписать «Применимость» и «Решение» под реализацию в ядре.
- `UPGRADING.md`, `CHANGELOG.md` `[Unreleased]`; `_bmad-output/planning-artifacts/epics.md:899` -- критерий 1.

## Tasks & Acceptance

**Execution:**
- [x] `.github/workflows/site.yml` -- вход, выход, джоб `reuse`, условия `gates`/`live`, запись дерева -- решения 1–5.
- [x] `.github/workflows/ci.yml` -- `reuse: false` и `actions: read` у `demo` -- решение 4.
- [x] `scripts/ci-workflows.test.ts` -- тест скрипта `reuse` на каждую строку матрицы (фейковый `github.rest`), тесты разводки: какие шаги `gates` под условием, а какие без; запись дерева только на PR; выход workflow; права и `if` джоба `reuse`; `live` с `!cancelled()`; демо с `reuse: false`.
- [x] `packages/core/templates/site/.github/workflows/ci.yml`, `init.test.ts` -- `actions: read`.
- [x] `packages/core/docs/tooling.md`, `infrastructure.md`, `docs/adr/0015-ci-reuse-policy.md` -- описание.
- [x] `UPGRADING.md`, `CHANGELOG.md` под `[Unreleased]` (`**Breaking:**` — права вызова); критерий 1 в `epics.md` отмечен.

**Acceptance Criteria:**
- [x] Скрипт `reuse` из `site.yml`, запущенный в тесте на фейковом API, даёт `verified=true` только в строке «Доказано» матрицы и пустой выход в каждой другой.
- [x] `ci-workflows.test.ts` падает, если любой из четырёх пропускаемых шагов `gates` теряет условие на `verified`, если сборка, `dist check` или загрузка `dist` его получают, или если артефакт дерева пишется не на PR.
- [x] `site.yml` отдаёт выход `verified`, а `tooling.md` показывает джоб сайта, который по нему пропускается.
- [x] Демо в `ci.yml` вызывает `site.yml` с `reuse: false`, и тест это закрепляет.
- [x] `astrum-scena init` пишет вызов с `actions: read`; `UPGRADING.md` `[Unreleased]` называет это право.
- [x] `pnpm check` и `pnpm build` зелёные.

## Design Notes

Выход вызванного workflow доступен джобам вызывающего только после конца всего `site.yml`: джоб сайта
пишет `needs: site` и `if: needs.site.outputs.verified != 'true'`. Это соответствует e2e на `dist` из
`gates` и не тормозит production: деплой сайта не ждёт его джобов.

Подделать пропуск PR не может: дерево включает workflow сайта с пином `site.yml` по SHA и lockfile с
версией ядра, так что логика reuse в проверенном дереве та же, что на `main`.

Первое живое исполнение `reuse` будет в сайте (9.2): в репо ядра демо его выключает, а артефакт дерева
демо записать не может (сайт приходит артефактом без `.git`).

## Verification

**Commands:**
- `pnpm vitest run scripts/ci-workflows.test.ts packages/core/src/cli/commands/init.test.ts` -- зелёные.
- `pnpm check` -- зелёный (в том числе `check:upgrading`, `check:identity`, markdown lint).
- `pnpm build` -- зелёный.

Для каждого нового теста `## Verification` после реализации называет регрессию и положительный
контроль (фейк API получил ожидаемые вызовы); каждая регрессия показана один раз (сломать → красный →
откатить).

## Implementation Notes

- Скрипт `reuse` пишет вердикт и в notice, и в `core.summary`; `verified=true` ставится только в
  строке «Доказано». Файл workflow берётся из `GITHUB_WORKFLOW_REF` (у вызванного workflow это
  workflow вызывающего); пустой ref — ошибка внутри `try`, т.е. «всё запускается».
- Шаги записи дерева стоят последними в `gates` (после «Skipped jobs»), их условие — ровно
  `inputs.reuse && github.event_name == 'pull_request'`; описание входа `reuse` говорит, что вызов с
  `site-artifact` передаёт `reuse: false` (дерева нет).
- `runGithubScript` вынесен на уровень файла и получил фейковый `core.summary`; `runScript` получил
  необязательный `cwd` для теста шага записи дерева в настоящем временном git-репо.
- Ссылка на ADR-0015 из `packages/core/docs/tooling.md` — абсолютный URL репо (доки уходят в npm).
- `actionlint` ругается только на `concurrency.queue` у `deploy` — это было до изменения.

Тесты и их регрессии (каждая показана один раз: сломать → красный → откатить; положительный контроль —
тест «Доказано» сверяет точные вызовы фейка `getCommit`, `listWorkflowRuns` с `workflow_id: 'ci.yml'`,
`event`, `head_sha`, `status`, и `listWorkflowRunArtifacts` с `run_id` и именем артефакта):

| Тест | Регрессия, на которой он краснеет |
|------|-----------------------------------|
| skips only the checks a pull request run proved… | у Lint снято `if`; Build или Upload dist получили условие на `verified` |
| records the tested tree only on a pull request… | у загрузки дерева условие `inputs.reuse` без события PR |
| the script: artifact expired / only prefixed / squash / fork / failure | снят `!artifact.expired`; снято `artifact.name === name`; снята проверка двух родителей; снят фильтр успеха и репо (2 теста) |
| the script: %s throws | `catch` пробрасывает ошибку (4 теста) |
| runs live only after gates passed… | у `live` снят `!cancelled()` |
| builds the demo through site.yml… (ci.yml) | у демо убран `reuse: false` |
| runs only on a push to main with reuse on… | выход `verified` workflow отвязан от `jobs.reuse.outputs.verified` |
| records the tree of the checked-out commit | (поведенческий: `sha=` в `GITHUB_OUTPUT` равен `git rev-parse HEAD^{tree}` временного репо) |
| the script: when only a fork run recorded the tree | цикл по `runs.workflow_runs` вместо отфильтрованных прогонов |
| the script: after a commit with three parents | `merge.parents.length < 2` вместо `!== 2` |
| the script: verifies through the runs of the caller workflow the ref names | `workflow_id: 'ci.yml'` вместо файла из `GITHUB_WORKFLOW_REF` |
| the script: все 19 тестов скрипта (фейк `summary` публикует текст только в `write()`) | снят `.write()` у `core.summary` |
| runs live only after gates passed… (точная строка `if`) | `!inputs.live-checks` в `if` джоба `live` |
| records the tree of the checked-out commit where the upload reads it | путь загрузки дерева сменён на `${{ runner.temp }}/tree-marker/` |
| the script: artifact without an expired field | `!artifact.expired` вместо `artifact.expired === false` |

## Spec Change Log

## Review Triage Log

Итерация 1 (Codex: blind — B, edge-case — E, verification-gap — V).

| # | Находка | Вердикт | Маршрут | Основание |
|---|---------|---------|---------|-----------|
| B1 | Артефакт `tested-tree-*` мог выложить любой джоб прогона, не обязательно `gates` | false | reject | Скрипт берёт только прогоны с `conclusion === 'success'`, а успех прогона требует успеха каждого джоба; `gates` на PR не может быть пропущен (`if: ${{ !cancelled() }}`, `reuse` на PR пропущен), значит в засчитанном прогоне `gates` прошёл целиком |
| B2, E3 | `!artifact.expired` засчитывает артефакт без поля `expired` | low | patch | Прямая правка на `artifact.expired === false`: отсутствующее поле — неопределённость, которая по Always запускает всё |
| B3, E2, V-other | Смотрится только первая страница прогонов и артефактов | low | reject | Запрос фильтрует по `head_sha`, `event` и `status: success` — больше 30 успешных прогонов одного head не бывает без 30 перезапусков, артефакт фильтруется по имени; последствие промаха — безопасный полный прогон; пагинация добавляет ветки кода |
| B4 | Запись summary вне `try` может уронить джоб `reuse` | low | reject | `GITHUB_STEP_SUMMARY` раннер выдаёт каждому шагу; сбой его записи — сбой раннера, который уронил бы любой шаг; даже тогда `gates` идёт (`!cancelled()`) с пустым `verified`, то есть всё запускается; исправление — ещё один `try` |
| B5, E1, E5 | Вызов с `site-artifact` без `reuse: false`: на PR шаг записи падает без `.git`, на `main` дерево репо разрешает пропуск для скачанного сайта | low | patch | Достижимо для любого вызова с публичным входом `site-artifact`; прямая правка — `inputs.site-artifact == ''` в условиях джоба `reuse` и шагов записи дерева, описание входа обновить |
| B6, E6 | Дерево берётся из `HEAD` после скриптов сайта, скрипт мог сдвинуть `HEAD` | low | reject | Скрипты — код того же проверяемого дерева, его автор и так управляет workflow и lockfile; шаг записи идёт только после успеха всех шагов в том же checkout; сдвиг `HEAD` сборкой в обычной работе не встречается, а исправление — новая проверка `HEAD == GITHUB_SHA` |
| B7 | Пример в `tooling.md` не говорит, что джоб сайта можно пропускать, только если он идёт в каждом прогоне PR | low | patch | Пропущенный на PR джоб не мешает успеху прогона, и `verified` тогда пропустит его и на `main`; правка — одна фраза в `tooling.md` |
| B8 | Одинаковое дерево не гарантирует одинаковых проверок: `public-env` может смениться | false | reject | `public-env` пишется в `GITHUB_ENV` для сборки, а сборка и `dist check` идут всегда (решение 1); пропускаемые lint, typecheck, `astrum-scena check` и леджер читают только дерево |
| B9, V3 | Тест записи дерева не сверяет путь загрузки с путём записи, `if-no-files-found` и порядок после загрузки `dist` | low | patch | V3 показал: смена пути загрузки оставляет тесты зелёными; правка — тест читает маркер по пути из `with.path` и проверяет `if-no-files-found: error` и место после загрузки `dist` |
| B10, E7, E8 | Временный git-репо теста наследует `GIT_*` из окружения, подпись коммитов, хуки и формат объектов, а статусы команд не проверяются | low | patch | `GIT_DIR` из окружения хука направил бы `git add`/`commit` в настоящий репо; правка по образцу `scripts/release-check.test.ts` (`core.hooksPath=/dev/null`, `commit.gpgsign=false`), окружение без `GIT_*`, проверка статуса, хэш 40 или 64 символа |
| B11 | `Verify` в `UPGRADING.md` не говорит, что увидит сайт со squash/rebase-merge | low | patch | Сайт со squash-merge увидит «not a two-parent merge» и решит, что сломано; правка — одна фраза |
| B12 | `infrastructure.md`: «`live` и деплой идут на каждый push» противоречит `live-checks: false`, `deploy: false` и пропуску без секретов | low | patch | Прямая правка формулировки: эти джобы сохраняют свои условия независимо от reuse; то же в `CHANGELOG.md` |
| E4 | = B4 | low | reject | Основание B4 |
| E9 | Тест «нет `tested-tree` в других шагах» смотрит только `gates`; лишняя загрузка дерева в другом джобе пройдёт | low | patch | Прямая правка: проверять шаги всех джобов `site.yml` |
| V1 | Нет теста со смесью: прогон из того же репо с другим деревом и прогон из форка с нужным деревом | medium | patch | Цикл по `runs.workflow_runs` вместо `passed` проходит все тесты (показано слоем); добавить фикстуру |
| V2 | Требование ровно двух родителей проверено только на одном родителе | low | patch | `< 2` вместо `!== 2` проходит тесты; параметризовать 0, 1 и 3 родителя |
| V4 | Тест условия `live` проверяет подстроки, инверсия `!inputs.live-checks` проходит | medium | patch | Сайт задеплоил бы без запрошенной проверки бакета; сверять условие целиком |
| V5 | Файл workflow вызывающего проверен только на `ci.yml`, фейк отвечает одинаково на любой `workflow_id` | low | patch | Захардкоженный `'ci.yml'` проходит тесты; второй файл (`checks.yaml`) и фейк, отвечающий по `workflow_id` |
| V6 | Фейк summary засчитывает текст до `write()` | low | patch | Удаление `.write()` оставляет тесты зелёными; фейк публикует текст только в `write()` |
