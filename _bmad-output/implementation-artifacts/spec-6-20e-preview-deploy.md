---
title: 'Preview-деплой сборки PR в site.yml'
type: 'feature'
created: '2026-12-19'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '41a3e8d73eb89866947c5391b39416f1b9ecb9cb'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md'
  - '{project-root}/docs/adr/0004-split-deploy-images-r2.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `site.yml` деплоит только production: push в `main` с `deploy: true`. На PR сборка из
`gates` никуда не уходит, поэтому сайт на ядре не видит живой preview, а первый сайт (9.2) как раз
проверяет сборку preview-деплоем при выключенном production. ADR-0004 прямо исключает per-PR preview.

**Approach:** Новый джоб `preview` в `site.yml` на PR из того же репо деплоит `dist` из `gates`
командой `wrangler pages deploy --branch=<ветка PR>` в проект из `wrangler.toml` сайта. Без секретов
Cloudflare (форк, демо ядра) джоб пропускается с причиной в логе. Production не меняется.

Критерий 8 истории 6.20 (`epics.md`); критерии 9–10 — в части preview.

Решения владельца (2026-12-19):

1. Preview не зависит от входа `deploy`: он про production на `main`. Иначе сайт с `deploy: false`
   (как 9.2) preview не получит.
2. Тот же секрет-гейт, что у `deploy`: пустой `CLOUDFLARE_API_TOKEN` или `CLOUDFLARE_ACCOUNT_ID` —
   `::notice::preview: skipped — <имя> is not available`, выход 0. Отдельной проверки «тот же репо»
   нет: GitHub не отдаёт секреты форку.
3. Wrangler из lockfile сайта, тот же пин `cloudflare/wrangler-action`, `dist` — артефакт `gates`.
   `--branch` = `github.head_ref`. Production по-прежнему `--branch=main`.
4. Нового файла конфига сайта нет: проект и каталог уже в `wrangler.toml`, который сайт пишет, когда
   включает деплой. `init` не меняется. Новых секретов нет.
5. Адрес preview виден в PR через GitHub Deployments, как у production: окружение `preview`,
   `transient_environment: true`, URL из вывода Wrangler. Право `deployments: write` у вызывающего
   уже есть; комментарий в PR и `pull-requests: write` не добавляются.
6. Preview ждёт те же условия, что production: успешный `gates`, `live` успешен или skipped, и
   `lighthouse` успешен. На PR `reuse` не подтверждает дерево, поэтому skipped `lighthouse` preview
   не пускает.
7. 6.20e пишет `UPGRADING.md` и `CHANGELOG.md` только под `[Unreleased]` и версию не поднимает.
   Выпуск `0.9.0` открывает 6.20f.

## Boundaries & Constraints

**Always:** Preview только на `pull_request`, никогда на push в `main`. Production-джоб `deploy`
(условие, очередь `production-deploy`, freshness, `--branch=main`) не трогать. Секреты только в шагах,
которым они нужны. Действия запинены по SHA. `${{ }}` в `run:` не попадают — только через `env`.
Запись в R2 из CI по-прежнему запрещена. ADR-0004 описывает preview рядом с production.

**Never:** Не трогать эталонный сайт и не переносить его имена, проект Pages и домены (AD-22). Не
включать нативную Git-интеграцию Cloudflare. Не ставить `secrets: inherit`. Не деплоить preview с
форка. Не менять условие production-деплоя. Не писать `wrangler.toml` в демо и в шаблон `init`. Не
поднимать версию ядра и не открывать секцию `0.9.0` в `UPGRADING.md`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| PR того же репо | секреты Cloudflare заданы, `gates` и `lighthouse` зелёные, `live` зелёный или skipped | `preview` деплоит `dist` с `--branch=<ветка PR>`; в PR GitHub Deployment `preview` с URL | — |
| Форк / нет секрета | пустой `CLOUDFLARE_*` | джоб зелёный, работа пропущена | `::notice::preview: skipped — <имя> is not available` |
| Демо ядра | `site-artifact`, секретов нет | preview пропущен с той же причиной | как выше |
| Push в `main` | любой `deploy` | `preview` не запускается | `gates` пишет notice, что preview только на PR |
| Production | push в `main`, `deploy: true` | как сейчас: `--branch=main` после freshness | без изменений |
| `deploy: false` | PR с секретами | preview всё равно идёт | — |
| Красный `gates` | сборка упала | preview не деплоит | джоб не стартует |
| Красный `lighthouse` или `live` | проверки после `gates` упали | preview не деплоит | джоб не стартует |

</frozen-after-approval>

## Code Map

- `.github/workflows/site.yml` — джоба `preview` нет. Образец: `deploy` `:443-586` (секрет-гейт
  `:465-478`, lockfile Wrangler `:501-505`, скачать `dist` `:507-512`, `wrangler-action`
  `pages deploy --branch=main` `:551-560`, GitHub Deployments `:531-585`). У preview:
  `needs: [gates, live, lighthouse]`; `if` — `pull_request`, `gates` success, `live` success или
  skipped, `lighthouse` success; `--branch=${{ github.head_ref }}`; Deployments с
  `environment: 'preview'`, `production_environment: false`, `transient_environment: true`. Секреты
  workflow уже объявлены `:51-54`. `gates` «Skipped jobs» `:220-230` сейчас говорит, что deploy
  только на push в `main`; добавить notice, что preview только на PR. Production `if` `:445-453` не
  менять. Джоб `preview` просит `deployments: write`.
- `packages/core/templates/site/.github/workflows/ci.yml` и `.github/workflows/ci.yml` джоб `demo`
  `:112-125` — уже `deployments: write`; демо без секретов и с `deploy: false`. Не менять.
- `scripts/ci-workflows.test.ts` — секреты `:50`, skip без секрета `:585-602`, условие deploy
  `:772-782`, lighthouse блокирует deploy `:753-761`, freshness/wrangler `:793-868`, демо
  `:873-888`. Добавить зеркальные проверки `preview`.
- `docs/adr/0004-split-deploy-images-r2.md:59-66` — сейчас «Per-PR preview-деплои сюда не входят».
- `packages/core/docs/tooling.md` `:245-258`, `infrastructure.md` `:235-237` и таблица `:293-302` —
  описать preview; `scripts/infrastructure-guide.test.ts` держит список секретов.
- `UPGRADING.md` `[Unreleased]` `:39`, `CHANGELOG.md` `[Unreleased]`, `epics.md` критерий 8.
  Версия остаётся `0.8.5`. Не трогать эталонный сайт. `wrangler.toml` в демо и шаблоне нет и не будет.

## Tasks & Acceptance

**Execution:**
- [x] `.github/workflows/site.yml` — джоб `preview` (решения 5–6); notice в `gates`.
- [x] `scripts/ci-workflows.test.ts` — условие, skip без секрета, `--branch` из `head_ref`,
  Deployments `preview`, production не сдвинут.
- [x] `docs/adr/0004-split-deploy-images-r2.md` — preview описан.
- [x] `packages/core/docs/tooling.md`, `infrastructure.md` — preview в CI и в таблице секретов.
- [x] `UPGRADING.md`, `CHANGELOG.md`, `epics.md` — запись preview под `[Unreleased]`; версию не
  поднимать.

**Acceptance Criteria:**
- [x] На каждую строку матрицы есть проверка в `ci-workflows.test.ts`, которая краснеет при поломке
      названного условия, skip, `--branch` или регистрации Deployments.
- [x] `preview` не входит в `needs` production `deploy` и не меняет его `if`.
- [x] ADR-0004 описывает preview: тот же проект Pages, `--branch` ветки PR, skip без секретов,
      GitHub Deployment `preview` с URL в PR.
- [x] `pnpm check` и `pnpm build` зелёные; версия пакетов не менялась.

## Implementation Notes

- Джоб `preview` стоит после production `deploy` и не входит в его `needs`. `--branch` берётся из
  `github.head_ref` в `with.command` wrangler-action, не из `run:`. Очередь
  `preview-${{ github.head_ref }}` с `cancel-in-progress` не даёт старому прогону перезаписать alias.
- После ревью: тест условия моделирует неявный `success()` GitHub; секрет-гейт проверяет каждое
  имя отдельно; скачивание `dist` сверяет `path`; финализатор сверяет `command-output` и статусы
  failure/cancelled. ADR-0004 говорит pending после `createDeployment`, не `in_progress`.
- URL preview ловится шаблоном `https://[a-z0-9.-]+.pages.dev`, чтобы alias ветки с точкой
  (`feature.project.pages.dev`) попал в GitHub Deployment. Production по-прежнему ждёт
  `[a-z0-9-]+`.
- Сайт с секретами Cloudflare и `deploy: false` теперь нуждается в `wrangler` и `wrangler.toml` уже
  на PR: это записано в `UPGRADING.md` и в `**Breaking:**` `CHANGELOG.md`.
- Живой preview на Cloudflare не гонялся: у демо нет секретов, джоб пропускается.

## Spec Change Log

## Review Triage Log

Итерация 1. Слои Blind Hunter, Edge Case Hunter и Verification Gap — Cursor-агенты
`gpt-6.2-sol-high` (у Codex мало лимита; процессы `codex exec` не запускались).

| # | Слой | Место | Находка | Вердикт | Обоснование | Маршрут |
|---|------|-------|---------|---------|-------------|---------|
| 1 | B, E | `site.yml:594-622` | форк получит секреты и задеплоит preview | false | GitHub не передаёт секреты workflow с форка (`pull_request`); решение 2 спеки опирается на это. Настройка private-репо «Send secrets» по умолчанию выключена | reject |
| 2 | B, E, V | `site.yml:687` | `--branch` ветки `main` обновит production | false | шаблон и CI ядра зовут `site.yml` только на PR в `main` (`templates/site/.github/workflows/ci.yml:6-7`, `.github/workflows/ci.yml:10-12`); PR того же репо из `main` в `main` GitHub не открывает; форк без секретов останавливается на `:609-622` | reject |
| 3 | B | `site.yml:645-687` | lockfile PR исполняется с токеном Pages: Edit | false | решение 3: Wrangler из lockfile сайта; preview только с PR того же репо, тот же токен, что у production после merge | reject |
| 4 | B, E | `site.yml:592-687` | старый прогон перезапишет alias ветки | medium | у шаблона сайта нет `concurrency` (`templates/site/.github/workflows/ci.yml`); два `synchronize` одного PR идут параллельно, поздний старый upload сдвигает alias назад | patch |
| 5 | B, E | `site.yml:651-687` | Wrangler возьмёт каталог из `wrangler.toml` PR, не `dist` | low | документация требует `pages_build_output_dir = "dist"` (`infrastructure.md:51-59`); расхождение — смена конфига в PR того же репо, в обычной работе не встречается; фикс — новая проверка toml | reject |
| 6 | B | `site.yml:697-712` | успех без URL в GitHub Deployment | false | ADR-0004: при неудаче извлечения статус ставится без URL; успешный `wrangler pages deploy` печатает `https://….pages.dev` | reject |
| 7 | B, E, V | `adr/0004:63`, `site.yml:658-676` | ADR обещает `in_progress`, шаг только создаёт deployment | low | `createDeployment` оставляет статус pending, не `in_progress`; так же у production до этой истории; панель всё равно показывает запись | patch |
| 8 | B | `UPGRADING.md`, `infrastructure.md` | preview Pages публичны, старые URL живут после закрытия PR | medium | Cloudflare: preview URL публичны по умолчанию; hash-URL доступен, пока деплой не удалён (до 30 дней / 100 последних) | patch |
| 9 | B, E, V | `ci-workflows.test.ts:585-603` | секрет-гейт проверяет только оба пустые / оба заданы | medium | предпроверено слоем V: без `CLOUDFLARE_ACCOUNT_ID` в цикле тест остаётся зелёным | patch |
| 10 | B | спека, `ci-workflows.test.ts:991-1036` | нет живой проверки ссылки на PR | false | раздел Verification: живой Cloudflare не гоняется, у демо нет секретов; критерий приёмки — проверки в `ci-workflows.test.ts` | reject |
| 11 | E | `site.yml:678-687` | `wrangler.json` перекроет `wrangler.toml` | low | Wrangler ищет json → jsonc → toml; сайт по документации держит только `wrangler.toml`; фикс — pin `-c` | reject |
| 12 | E | `site.yml:687` | кавычка в имени ветки сломает `--branch` | low | Git допускает `"`; `@actions/exec` `argStringToArray` снимает кавычки; такие имена веток в обычной работе не встречаются; фикс — отдельный `run` с env | reject |
| 13 | E | `site.yml:697-712` | GitHub success до финального статуса Cloudflare | false | `wrangler pages deploy` опрашивает stage `deploy` и при failure выходит с кодом 1 (workers-sdk #5862) | reject |
| 14 | E | `site.yml:690-712` | нет retries у финального github-script | low | тот же шаг production без retries; транзиентный сбой API редок; фикс — новый параметр | reject |
| 15 | V | `site.yml:592-600`, `ci-workflows.test.ts:88-97` | тест не моделирует неявный `success()` GitHub | medium | предпроверено слоем V: без `!cancelled()` JS-тест зелёный, GitHub пропустит preview при skipped `live` | patch |
| 16 | V | `ci-workflows.test.ts:974-988` | тест не проверяет `path: dist` | medium | предпроверено слоем V: смена каталога на `preview-dist` не валит тест | patch |
| 17 | V | `ci-workflows.test.ts:1013-1036` | тест не проверяет привязку `command-output` | medium | предпроверено слоем V: опечатка `command_output` оставит скрипт зелёным | patch |
| 18 | V | `ci-workflows.test.ts:1026-1036` | финализатор preview не проверен на failure | medium | предпроверено слоем V: без `always() &&` тест успеха проходит, GitHub пропустит шаг | patch |

## Design Notes

Preview берёт тот же `dist`, что прошёл `dist check` в `gates`, и тот же Wrangler, что production:
иначе preview проверял бы другую сборку. Отдельный джоб, а не ветка внутри `deploy`, чтобы условие
production (`push` + `main` + `deploy: true`) осталось узким и его тесты не смешались с PR.

## Verification

**Commands:**
- `pnpm check` — зелёный (300 файлов, 3916 тестов), повторно после правок ревью.
- `pnpm build` — зелёный.
- `pnpm exec vitest run scripts/ci-workflows.test.ts` — 85/85, повторно после правок ревью.

Покрытие матрицы (`scripts/ci-workflows.test.ts`, все прошли):
- PR того же репо: `runs only on a pull request…`, `ships the dist…`, `registers a GitHub Deployment…`.
  Регрессия условия: убрать `github.event_name == 'pull_request'` → красный `evaluate(... push ...)`.
  Положительный контроль: тот же тест на целом `if` даёт `true` для PR.
- Форк / нет секрета: `preview skips its work with a notice without a secret`. Регрессия: текст
  notice без имени секрета → красный. Положительный контроль: пустое окружение печатает
  `CLOUDFLARE_API_TOKEN is not available`, с секретами — `available=true`.
- Демо ядра: `demo` без `secrets` плюс тот же skip-тест.
- Push в `main`: `evaluate(... push ...)` ложно и `is named in a notice of gates…`.
- Production: `does not change the production deploy condition, queue or branch`.
- `deploy: false`: тот же тест условия с `deployInput = false`.
- Красный `gates` / `lighthouse` / `live`: цикл `results` в тесте условия.

Регрессия `--branch`: заменить на `--branch=main` → красный `ships the dist…`. После каждой поломки
правка откатывалась, полный файл снова 85/85.

Живой preview на Cloudflare в этом репо не гоняется: у демо нет секретов, джоб пропускается.
