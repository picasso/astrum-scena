---
title: 'Проверка commit-сообщений сайта: хук от install и джоб в site.yml'
type: 'feature'
created: '2026-12-18'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'e8a2d0d6e6fb08cc193824f1cbe87d0c5b1f44e5'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Монолит проверял commit-сообщения хуком `commit-msg` (husky) и джобом CI на каждом коммите
PR; правило (формат Conventional Commits, типы и области из раздела «Commits» `AGENTS.md`, запрет
AI-атрибуции) живёт только в `scripts/check-commit-msg.ts` репо ядра. Сайт на ядре не получает ни хука,
ни джоба: в его `AGENTS.md` нет списков, а `site.yml` коммиты не смотрит.

**Approach:** Правило переезжает в ядро (чистый модуль + команда bin `astrum-scena commit-msg`), `install`
ставит сайту хук, который зовёт эту команду, `site.yml` на PR проверяет `base..head` той же командой.
Скрипт репо ядра зовёт то же правило из ядра и сохраняет поверх свою проверку identity.

Критерий 4 истории 6.20 (`epics.md`); критерии 9–10 — в части commit-сообщений.

Решения владельца (2026-12-18):

1. Типы и области сайт держит в разделе «Commits» своего `AGENTS.md` вне блока ядра, в формате репо
   ядра и монолита (`types:` … `—`, `scopes:` … `—`, токены в обратных кавычках, kebab-case). `init`
   дописывает раздел, если его нет: типы Conventional Commits и пример области; существующий раздел не
   трогается.
2. Хук ставится через husky: `install` пишет `.husky/commit-msg` со штампом версии, который зовёт
   `pnpm exec astrum-scena commit-msg --file "$1"`; `init` добавляет сайту `husky` в devDependencies и
   скрипт `"prepare": "husky"`; `install` предупреждает (WARN), если у сайта нет `husky` или `prepare`.

## Boundaries & Constraints

**Always:** Одно правило для хука и CI (одна функция ядра); списки читаются только из файла сайта,
неразборчивый или пустой список — ошибка с именем файла (fail closed, как сейчас); merge/revert/fixup,
которые пишет git, проходят. Команда собирает все нарушения всех коммитов и падает одним сообщением.
Git вызывается только из команды CLI (адаптер), модуль правила — без IO.

**Never:** Не переносить в ядро проверку identity и denylist — она про репо ядра (AD-22), у сайта её
нет. Не трогать эталонный сайт. Не добавлять проверку в `GATES` (`astrum-scena check` не знает
сообщения). Не менять правило для репо ядра (те же типы/области из его `AGENTS.md`, тот же вывод).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Хук, верное сообщение | `feat(ui): add x`, тип и область в списках | выход 0 | — |
| Чужой тип/область | `feet(ui): …` / `feat(foo): …` | выход 1 | тип/область и допустимый список |
| AI-атрибуция | трейлер `Co-authored-by: … Claude` / `Generated with …` | выход 1 | строка |
| Нет списков | в файле сайта нет раздела или списка | выход 1 | файл и ожидаемый формат |
| PR | `--range base..head`, один плохой коммит из трёх | выход 1 | короткий sha + заголовок + нарушение |
| Merge из main в ветку | `Merge branch 'main' …` в диапазоне | проходит | — |
| Демо в CI | `site-artifact` задан, git-истории нет | джоб пропущен | причина в логе (notice) |

</frozen-after-approval>

## Code Map

- `scripts/check-commit-msg.ts` -- источник правила: `HEADER`, `GIT_GENERATED`, `AI_TOOL`, трейлеры,
  `madeWithTool`, `parseList`/`parseTypes`/`parseScopes`, `checkCommitMessage`, `messageLines` (cleanup
  для файла хука, целиком для `--range`), `rangeMessages`. Остаётся в репо: `identityViolations`,
  `messageViolations`, denylist, `main`; правило импортирует из `packages/core/src` (так уже делают
  `scripts/ci-workflows.test.ts`, `build-demo-from-pack.ts`).
- `scripts/check-commit-msg.test.ts` (497 строк) -- тесты правила переезжают к модулю ядра, тесты
  identity и `--range` скрипта остаются.
- `.husky/commit-msg`, `.github/workflows/ci.yml:190-211` (джоб `commit-messages`) -- репо ядра; вызов не
  меняется.
- `packages/core/src/cli/registry.ts` -- `COMMANDS`: новая `commit-msg` (`--root`, `--file <path>`,
  `--range <range>`); `GATES` не трогать. Контракт `skills` расширить на хук (его сверяет `check
  skills`). API-снапшот (`pnpm api:snapshot`) и CLI-справочник (`check:api-docs`).
- `packages/core/src/cli/run.ts` -- `RUNNERS`: связать команду.
- `packages/core/src/cli/commands/dist-check.ts` -- образец команды (сбор нарушений, одно сообщение).
- `packages/core/src/cli/install/commands/install.ts:27`, `bundle.ts:45-57` (штамп), `configs.ts:28`
  (файлы, которые пишутся только при отсутствии), `site-items.ts:34-87`, `check-skills.ts:12` -- куда
  встраивается хук: штампованный файл, идемпотентный повтор, drift в `check skills`.
- `packages/core/src/cli/commands/init.ts:59` (скрипты `package.json`), `:276-282` (`install()` в конце)
  -- `prepare` и devDependency `husky` (диапазон как у монолита, `^9.1.7`); раздел «Commits» в
  `AGENTS.md` до вызова `install()`, чтобы блок ядра встал после него.
- `packages/core/src/cli/install/agents-md.ts:8` -- блок ядра; раздел «Commits» живёт вне маркеров, и
  `install` его не переписывает.
- `packages/core/presets/agents-block.md:10-14` -- блок уже запрещает AI-атрибуцию; добавить строку, что
  хук и CI проверяют сообщения по спискам сайта.
- `.github/workflows/site.yml` -- новый джоб `commits`: `if: github.event_name == 'pull_request' &&
  inputs.site-artifact == ''`, checkout `fetch-depth: 0`, pnpm, `pnpm exec astrum-scena commit-msg
  --range "$BASE_SHA..$HEAD_SHA"`; в шаге «Skipped jobs» `gates` — notice для `site-artifact`.
  Пины `uses` как у соседних джобов.
- `scripts/ci-workflows.test.ts` -- закрепить джоб, условие и команду.
- `packages/core/docs/tooling.md` («## CI» `:144`, «## Skills and presets» `:281`), `UPGRADING.md`
  `[Unreleased]` `:39`, `CHANGELOG.md` `[Unreleased]`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/src/lib/commit-message.ts` (+ тест) -- правило из скрипта репо: разбор списков из
  текста файла, `checkCommitMessage(message, rules, { cleanup })`; тесты правила переносятся сюда.
- [x] `scripts/check-commit-msg.ts` (+ тест) -- импорт правила из ядра, своя копия удаляется; identity и
  вывод без изменений.
- [x] `packages/core/src/cli/commands/commit-msg.ts` (+ тест), `registry.ts`, `run.ts` -- команда:
  `--file` (хук), `--range` (git `rev-list`/`log` в команде), списки из `<root>/AGENTS.md` (решение 1).
- [x] `packages/core/src/cli/install/**` (+ тесты) -- `.husky/commit-msg` со штампом (решение 2); повтор
  идемпотентен; WARN без `husky`/`prepare`; `check skills` сообщает об отсутствующем или устаревшем хуке.
- [x] `packages/core/src/cli/commands/init.ts` (+ `init.test.ts`) -- `husky`, `prepare`, раздел
  «Commits» в `AGENTS.md` (решения 1 и 2); существующий раздел не трогается.
- [x] `packages/core/presets/agents-block.md` -- строка о проверке сообщений.
- [x] `.github/workflows/site.yml`, `scripts/ci-workflows.test.ts` -- джоб `commits` и notice пропуска.
- [x] `packages/core/docs/tooling.md`, `UPGRADING.md` `[Unreleased]`, `CHANGELOG.md`, `epics.md`
  (критерий 4 отмечен) -- что сайт добавляет: списки, хук, `contents: read` для нового джоба.

**Acceptance Criteria:**
- [x] `astrum-scena commit-msg --file` и `--range` дают выход 1 на каждой строке матрицы с нарушением и 0
  на остальных (тесты команды на временном git-репо).
- [x] `install` на сайте без хука ставит `.husky/commit-msg`, повтор ничего не меняет, `check skills`
  падает на удалённом или изменённом хуке; без `husky` в devDependencies `install` пишет WARN.
- [x] `init` на пустом сайте даёт `prepare: husky`, devDependency `husky` и раздел «Commits», который
  `commit-msg` разбирает; на сайте со своим разделом «Commits» его текст не меняется.
- [x] `site.yml` на PR запускает `commit-msg --range`; `ci-workflows.test.ts` падает без джоба или с
  другим условием; на демо (`site-artifact`) джоб пропущен с notice.
- [x] Скрипт репо ядра даёт прежний результат на своих тестах; правило в репо одно (копии в
  `scripts/` нет — `rg` в верификации плюс тест, что скрипт импортирует модуль ядра).
- [x] `pnpm check`, `pnpm build`, `pnpm demo:packed` зелёные; `check:api-snapshot`, `check:api-docs`,
  `check:upgrading` приняли команду.

## Design Notes

**Демо не проверяет коммиты:** в CI его сайт приходит артефактом без `.git`, а коммиты демо — коммиты
репо ядра, которые уже проверяет джоб `commit-messages` в `ci.yml`. Джоб `commits` в `site.yml` на демо
пропускается с причиной, как `live` без секретов.

**Почему не в `GATES`:** гейт проверяет файлы сайта в рабочем дереве, а сообщение есть только у хука и у
диапазона коммитов.

## Verification

**Commands:**
- `pnpm check` -- зелёный.
- `pnpm build` -- зелёный.
- `pnpm demo:packed` -- зелёный; `install` в temp-сайте ставит хук.

Для каждого нового теста после реализации назвать регрессию и положительный контроль; каждую регрессию
показать один раз (сломать → красный → откатить).

## Implementation Notes

- Правило — `packages/core/src/lib/commit-message.ts` (в `COMPUTATIONS` eslint: без IO); скрипт репо
  импортирует его относительным путём и сам ничего не тянет, поэтому джоб `commit-messages` в `ci.yml`
  по-прежнему работает без `pnpm install`.
- Хук — обычный элемент `install` (`.husky/commit-msg`, штамп в строке-комментарии): имя
  зарезервировано, свой файл сайта с этим именем останавливает `install` и роняет `check skills`.
- `commit-msg` — команда сайта (корень с `site.yaml`), `--file` разрешается от cwd, `--range` читает
  коммиты целиком (`cleanup: false`); сообщение FAIL — по строке на проблему, с коротким хешем и
  заголовком коммита.
- Демо не получает `husky`: `install` в собранном из тарбола демо печатает WARN, джоб `commits` на
  демо пропущен с notice.
- Регрессии (сломать → красный → откатить), положительный контроль — тот же тест на исходном коде:
  без проверки scope (6 тестов правила, команды и скрипта); `--range` с очисткой (scissors);
  `--range` только по последнему коммиту (4); хук не в бандле (6 тестов install/init/check skills);
  `huskyGaps` без пробелов (2); `init` перезаписывает свой «Commits» (2); `init` без `prepare` (4);
  условие джоба `commits` без `site-artifact` (1); notice с другим именем (1); копия `HEADER` в
  скрипте (1); `demo:packed` не проверяет хук (1).

## Spec Change Log

- 2026-12-19, после закрытия: первый прогон CI ветки (PR #23) уронил `demo-site` на сайте из `init`.
  `init` добавляет `husky` в devDependencies после `pnpm add`, а `pnpm install` под `CI` по умолчанию
  ставит с frozen-lockfile и падает на `ERR_PNPM_OUTDATED_LOCKFILE`; локально без `CI` шаг проходил.
  `assertInitSite` ставит сайт с `--no-frozen-lockfile`, как владелец на своей машине; ядро и критерии
  не меняются.

## Review Triage Log

Итерация 1. Слои Codex не запустились (лимит); по решению владельца ревью вели субагенты Grok 4.7 High:
blind, edge-case, verification-gap (последний: пробелов нет).

| # | Находка | Вердикт | Маршрут | Основание |
|---|---------|---------|---------|-----------|
| 1 | `install` не проверяет раздел «Commits», хук ставится, а каждый коммит падает (blind) | low | reject | Падение закрытое и понятное: `commit-msg.ts` называет `AGENTS.md` и ожидаемый формат (`parseList`, тест `fails without the lists`); `UPGRADING.md` велит добавить раздел до `install`; WARN — новая ветка ради одного раза при обновлении |
| 2 | `install` не дописывает раздел, это делает только `init` (blind) | false | reject | Так решено владельцем (решение 1 в Intent): раздел пишет `init`, существующий сайт вносит свои списки по `UPGRADING.md` |
| 3 | `init` дописывает раздел после уже стоящего блока ядра (blind) | low | reject | Блок в `AGENTS.md` ставит `install`, а любая команда, кроме `init`, падает на корне без `site.yaml` (`--root` в `reference/cli.md`); `init` работает только на таком корне, так что блок до него мог появиться лишь ручным копированием |
| 4 | `parseList` берёт первый `## Commits` во всём файле, включая блок ядра (blind + edge) | false | reject | В `presets/agents-block.md` нет заголовка `## Commits` (только `## Astrum Scena` и `###`), а `install` переписывает блок целиком; раздел сайта до блока обрывается на `## Astrum Scena` (`(?=^## )`) |
| 5 | Упакованное демо не проверяет husky, `prepare` и раздел после `init` (blind) | low | reject | `init.test.ts` проверяет `prepare`, `husky`, раздел и хук на собранном ядре (`builtCore`); `demo:packed` проверяет штампованный хук от `install` |
| 6 | Отсутствующий `--file` даёт сырой ENOENT (blind) | low | reject | `run.ts:277` печатает `commit-msg FAIL: <message>` для любой ошибки, путь в тексте ENOENT есть; git всегда передаёт существующий файл |
| 7 | Строки OK у `install`/`check skills` не называют хук (blind) | low | reject | Косметика; при записи `install` печатает `wrote .husky/commit-msg`, при ошибке `check skills` называет путь хука |
| 8 | Notice о пропуске `commits` печатается и на push в `main` (blind) | false | reject | Текст notice («сайт из артефакта, без git-истории») верен при любом событии; джоб на демо не запускается никогда |
| 9 | Битый `package.json` роняет `install`; WARN советует добавить оба пункта при одном пробеле (blind) | low | reject | С битым `package.json` не работает и `pnpm install`; WARN перечисляет именно найденные пробелы (`gaps.join`), совет — полный рецепт |
| 10 | В `getting-started.md` шаг 4 без текста раздела (blind) | false | reject | Шаг ссылается на `tooling.md#commit-messages`, где текст раздела приведён целиком |
| 11 | Итоговое сообщение `init` не говорит, что `pnpm install` включит husky (blind) | low | reject | Косметика; `tooling.md` («Commit messages») описывает `prepare` и `core.hooksPath` |
| 12 | Пример областей в `UPGRADING.md` (`content` · `ui`) отличается от `init` (`content`) (blind) | false | reject | Это пример, который сайт правит под себя; формат одинаков, `commit-msg` разбирает оба |
| 13 | Доки говорят «merges, reverts, fixups», а пропускаются и `squash!`/`amend!` (blind) | low | reject | Это те же автосквош-маркеры git, что и `fixup!`; поведение перенесено без изменений из скрипта репо |
| 14 | Тест `withCommitsSection` назван «оставляет раздел», а проверяет `## Commits and more` (blind) | false | reject | Второе утверждение проверяет, что другой заголовок не считается разделом — это часть того же контракта |
| 15 | Комментарий `site.yml:68` «each job gets 15», а у `commits` 10 (blind) | false | reject | Комментарий про джобы со сборкой и бакетом; у `reuse` уже 5 (`site.yml:78`); тест требует лишь 1–45 минут |
| 16 | Первый тест `install` не проверяет хук (blind) | low | reject | Хук проверяет отдельный тест `writes the stamped commit-msg hook` (запись, штамп, идемпотентность) |
| 17 | Пустой `--range` выходит с 0 (edge) | low | reject | У PR на GitHub в `base..head` всегда есть коммит; вывод называет число проверенных коммитов (`0 commits of …`) |
| 18 | Корень сайта внутри родительского git-репо — проверяются коммиты родителя (edge) | false | reject | Коммиты репо, где лежит сайт, и есть коммиты сайта; `rev-list` из подпапки читает именно их, как и джоб CI на checkout |
| 19 | `prepare` запускает husky по пути (`node …/husky/bin.js`) — ложный WARN (edge) | low | reject | Только предупреждение, установка не блокируется; `init` пишет `"prepare": "husky"`, нестандартная запись редка |
| 20 | husky только в `optionalDependencies` — дубль и ложный WARN (edge) | low | reject | Dev-инструмент в `optionalDependencies` на практике не встречается; последствие — лишний WARN и одна строка в `package.json` |
| 21 | `## Commits` внутри блока ядра теряется при `install` (edge) | false | reject | Блок ядра не содержит `## Commits` (см. №4), а правка внутри маркеров запрещена блоком и переписывается `install` по замыслу |
