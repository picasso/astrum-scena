---
title: 'Команда astrum-scena init: скелет нового сайта'
type: 'feature'
created: '2026-12-09'
status: 'done'
route: 'dispatch'
baseline_commit: '6f8d9514e60406ea1e204c7ca649d80b9147cb04'
review_loop_iteration: 1
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Нового сайта на ядре нельзя поднять без раскопок: README перечисляет шесть ручных шагов, а
минимальный собираемый сайт требует ещё десяток файлов, о которых README молчит (пустой дескриптор
релиза, файлы таксономии, правовой текст, 72 токена темы, водяной знак, шрифты, `version` в
`package.json`). Команды, которая создала бы скелет, нет (story 7.1, критерий 5).

**Approach:** Новая команда `astrum-scena init` пишет в корень сайта, где ещё нет `site.yaml`,
скелет из шаблонов, которые поставляет пакет, затем сама запускает генерирующие шаги (lock, токены
раскладки, публичный конфиг изображений, пустой дескриптор релиза, `install`), так что сразу после
неё `astrum-scena check` и `astro build` проходят.

## Boundaries & Constraints

**Always:**
- Скелет — одна локаль `en`, без модулей и без контента; значения `site.yaml` — явные примеры
  (`https://example.com`, имя «Example»), которые владелец правит. Опций, кроме `--root`, у команды
  нет.
- Все проверки до первой записи: если в корне уже есть `site.yaml` или любой файл скелета, команда
  падает с кодом 1, называет каждый такой файл и ничего не пишет. Существующий `package.json` не
  перезаписывается: команда добавляет только отсутствующие `"type": "module"`, `"version"`,
  `"packageManager"` (версия pnpm, которым запущен `init`, из `npm_config_user_agent`; без неё —
  `init WARN`, поле не пишется), скрипты `dev`/`build`/`check:site`/`config:resolve`/`layout:tokens`
  и сообщает, что добавила (решение владельца 2026-12-09).
- Существующий `pnpm-workspace.yaml` не останавливает `init`: его создаёт обязательный `pnpm add`
  с нерешёнными сборками (`ERR_PNPM_IGNORED_BUILDS`), поэтому `init` дописывает недостающие или
  нерешённые `allowBuilds` шаблона и сохраняет решённые владельцем (решение владельца 2026-12-09).
- Неактивный дескриптор релиза без фото не закрепляет производных, поэтому гейт `images-policy` не
  сверяет его `configDigest` с конфигом: правка `origin` или секции `images` сайта из `init` не
  делает `check` красным (решение владельца 2026-12-09, вариант a).
- `init` — единственная команда, которой не нужен `site.yaml` в корне; корень должен существовать.
- Генерирующие шаги вызываются через те же функции, что команды `config resolve`, `layout-tokens`,
  `images public-init` и `install`; пустой дескриптор пишется `serializeReleaseDescriptor` с
  `configDigest` секции `images`. Ничего из этого не дублируется в шаблонах.
- Шаблоны лежат в `packages/core/templates/site/` и попадают в `files` пакета; шрифты Ubuntu
  (regular и 700 для `latin` и `cyrillic_latin`, с `UFL.txt`) и водяной знак берутся из демо.
- Ссылка на workflow ядра (решение владельца 2026-12-09, вариант A): сборка ядра записывает SHA
  коммита, из которого собрана, в файл, который пакет поставляет (один механизм для релиза и для
  упаковки демо; отслеживаемые файлы не меняются), и `init` пишет в `ci.yml` готовую строку
  `uses: <repo>/.github/workflows/site.yml@<SHA> # v<version>`. Пакет без записанного SHA (сборка
  вне git) даёт заглушку `<sha>` и предупреждение `init WARN` с подсказкой, где взять коммит.
- Тексты шаблонов и сообщения — на английском; ничего в них не называет эталонный сайт (AD-22).

**Never:**
- Не спрашивает ничего интерактивно и не ходит в сеть.
- Не создаёт `package.json` с нуля и не ставит зависимости: владелец ставит ядро и его peers до
  `init` (`pnpm add --save-exact …`), потому что CLI импортирует `astro/zod`.
- Не трогает документацию ядра (7.1a) и README, кроме строки о команде в разделе Commands.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Чистый корень | папка с `package.json` и установленным ядром | скелет записан, `wrote <file>` на каждый файл, подсказка о следующих шагах; затем `check` и `astro build` зелёные | N/A |
| Уже сайт | в корне есть `site.yaml` | код 1, `init FAIL: … already exists`, ничего не записано | список файлов |
| Конфликт файла | есть `src/theme/theme.css`, `site.yaml` нет | код 1, файл назван, ничего не записано | список файлов |
| Нет package.json | пустая папка | код 1: сначала `pnpm add` ядра и peers | подсказка с командой |
| Нет корня | `--root` на несуществующую папку | код 2, как у других команд | N/A |
| Правка конфига | после `init` замена `origin` и `config resolve` | `check` (включая `images-policy`) зелёный | N/A |

</frozen-after-approval>

## Code Map

- `packages/core/src/cli/run.ts` -- диспетчер; `runCli` требует `site.yaml` до запуска команды: для `init` проверка корня — только «папка существует».
- `packages/core/src/cli/registry.ts` -- `COMMANDS`, `usage()`, `cliSurface()`; новая запись `init` (опции `SITE_OPTIONS`). Снапшот `api-snapshot/cli.json` обновляется `pnpm api:snapshot` (добавление, не breaking).
- `packages/core/src/cli/commands/config-resolve.ts`, `layout-tokens.ts`, `images/commands/images-public-init.ts`, `install/commands/install.ts` -- переиспользовать их функции, не копировать.
- `packages/core/src/lib/images/release.ts` -- `serializeReleaseDescriptor`, `RELEASE_DESCRIPTOR_RELATIVE_PATH`; digest — как у `images activate --redigest` (найти функцию дайджеста секции `images` там же или в `cli/images`).
- `packages/core/src/cli/commands/check-core-version.ts` -- формат строки `uses` и `coreRepository()` (репозиторий из `package.json` ядра) — переиспользовать для `ci.yml`.
- `packages/core/src/consumer-env.ts` -- полный список переменных; в `.env.example`: `PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `TURNSTILE_EXPECTED_ACTION`, `TURNSTILE_EXPECTED_HOSTNAME`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `IMAGES_MASTERS_ROOT`, `IMAGES_ARCHIVE_ROOT`, `R2_IMAGES_*` с комментариями; внутренние (`SITE_LOCK_PATH`, `CONTACT_E2E_*`, `IMAGES_LOCAL_*`) — нет.
- `demo/src/theme/theme.css` -- источник шаблона темы без строк `--color-dimension-*` (без измерений сборка их отвергает).
- `demo/public/fonts/ubuntu/`, `demo/src/assets/images/watermarks/astrum-scena-mark.png` -- источник шрифтов и водяного знака.
- `packages/core/README.md` (раздел Commands, Installation) -- строка о `init`; остальная переработка README — 7.1a.
- `packages/core/package.json` -- `files` += `templates` и файл с SHA сборки; скрипт `build` ядра пишет этот файл (`git rev-parse HEAD`), файл в `.gitignore`.
- `.github/workflows/release.yml` -- шаг «Build the packages» до «Pack» уже есть: checkout на `head_sha`, поэтому записанный SHA — коммит, который прошёл CI; проверить, что файл попадает в тарбол.
- `scripts/build-demo-from-pack.ts` -- сценарии упакованного демо (`withOneLocale`, `assertInstall` — образцы); новый сценарий: пустая папка + тарбол → `init` → `check` → `astro build`.
- `lib/status/build-data.ts:288` -- читает `version` из `package.json` сайта при рендере `/status/`; поэтому `init` добавляет `"version"`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/templates/site/**` -- шаблоны: `site.yaml` (обязательные поля, `en`, `menu.items: [contacts]`, `social: []`), `astro.config.mjs`, `src/content.config.ts`, `src/content/config/{categories,places,tags}.yaml`, `src/content/legal/rights.en.md`, `src/theme/theme.css`, водяной знак, шрифты, `.github/workflows/ci.yml` (по образцу README CI), `.env.example`, `.nvmrc`, `.gitignore`, `pnpm-workspace.yaml` с `allowBuilds` -- скелет из одного источника.
- [x] `packages/core/package.json` (`build`, `files`), `packages/core/.gitignore` или корневой -- запись SHA сборки в поставляемый файл; тест: в тарболе `pnpm pack` файл есть и содержит 40-hex SHA текущего HEAD.
- [x] `packages/core/src/cli/commands/init.ts` -- проверка конфликтов, копирование шаблонов, слияние `package.json`, генерирующие шаги, итоговая подсказка.
- [x] `packages/core/src/cli/registry.ts`, `run.ts` -- регистрация `init`, исключение из проверки `site.yaml`.
- [x] `packages/core/src/cli/commands/init.test.ts` -- матрица I/O; после `init` во временной папке все гейты `check` проходят через `runCli`.
- [x] `scripts/build-demo-from-pack.ts` (+ тест) -- сценарий сайта из `init` на тарболе: `check` и `astro build` зелёные.
- [x] `packages/core/package.json`, `api-snapshot/cli.json`, `packages/core/README.md`, `CHANGELOG.md` (`[Unreleased]`) -- поставка, снапшот, строка о команде.

**Acceptance Criteria:**
- [x] В папке с установленным из тарбола ядром `astrum-scena init`, затем `astrum-scena check` и `astro build` проходят без ручных правок (сценарий упакованного демо в CI).
- [x] Повторный `init` в том же корне падает и ничего не меняет (тест сравнивает дерево до и после).
- [x] Шаблон темы определяет каждый `required` и `theme` токен `tokens.json`: тест падает, если токен добавлен в снапшот, а в шаблон — нет.
- [x] `ci.yml` скелета, созданного из тарбола, ссылается на SHA сборки и проходит гейт `core-version`; без файла SHA `init` пишет заглушку и предупреждает (юнит-тест).
- [x] `--help` и снапшот CLI называют `init`; `check:api-breaking` видит добавление.

## Implementation Notes

- Отклонение от замороженного блока, принятое владельцем 2026-12-09: существующий `pnpm-workspace.yaml` не
  останавливает `init`, а дополняется недостающими или нерешёнными `allowBuilds` шаблона; решённое
  владельцем значение сохраняется. Причина: обязательный до `init` шаг `pnpm add` сам создаёт этот
  файл (`allowBuilds: { esbuild: "set this to true or false" }`, выход 1 `ERR_PNPM_IGNORED_BUILDS`),
  и при отказе `init` не запустился бы ни на одном настоящем корне.
- SHA сборки: скрипт `build` ядра пишет `git rev-parse HEAD` в `dist/build-commit` (`dist` уже в
  `files` и в `.gitignore`); вне git файла нет, и `init` пишет `<sha>` с `init WARN`.
- Шаблон `gitignore` хранится без точки и переименовывается при копировании: иначе `pnpm pack`
  прочёл бы его как ignore-файл пакета.
- Сценарий упакованного демо `assertInitSite` работает во временной папке вне репо (внутри pnpm
  счёл бы её частью workspace) и терпит у `pnpm add` только `ERR_PNPM_IGNORED_BUILDS`.
- Скелет не пишет `packageManager` — его ждёт workflow ядра; `pnpm init` обычно его ставит
  (документация 7.1a). `check:api-breaking` красный до выпуска `0.7.1` в конце истории 7.1.

## Spec Change Log

- Ревью, проход 1 (intent_gap B11, B10/E3, слияние workspace): владелец решил 2026-12-09 — слияние
  `pnpm-workspace.yaml` принято, гейт `images-policy` не сверяет дайджест неактивного дескриптора
  без фото, `init` дописывает `packageManager`. Замороженный блок дополнен этими решениями и строкой
  матрицы «Правка конфига». Код по решению владельца не откатывался: исправления идут правками
  поверх. KEEP: шаблоны, порядок шагов `init`, `dist/build-commit`, сценарий `assertInitSite`.

## Review Triage Log

Проход 1 (Codex: blind B, edge-case E, verification-gap V). Маршруты: IG — intent_gap, P — patch, D — defer, R — отклонено.

| # | Находка | Вердикт | Обоснование | Маршрут |
|---|---------|---------|-------------|---------|
| B11/E— | после замены `origin` (подсказка `site.yaml`) пустой дескриптор устаревает | high | воспроизведено: `init` → `origin: https://photos.example.org` → `config resolve` → `check images-policy FAIL: descriptor configDigest does not match`; `images activate --redigest` отвечает `neither the current digest nor the version 1 digest`; пути через команды нет (`images build` без фото отказывает) | IG |
| B10/E3 | у `package.json` без `packageManager` сгенерированный CI падает на `pnpm/action-setup` | medium | `init.ts` `mergeManifest` не добавляет `packageManager`; README раздел CI требует его; сценарий упакованного демо подставляет свой | IG |
| B13/E20 | README и CHANGELOG обещают зелёные `check`/build «сразу», а нужен `pnpm install` после `init`; слияние `pnpm-workspace.yaml` не описано | low | сценарий `assertInitSite` запускает `pnpm install` до `check`; README строка 103 этого не говорит; отклонение от замороженного блока (слияние workspace) ждёт решения владельца | IG (слияние) + P (текст) |
| B12/E14 | без SHA итоговая подсказка обещает зелёный `check`, а `core-version` падает на `<sha>` | low | `init.ts:245-249` печатает строку без условия; `check-core-version.ts` требует 40-hex | P |
| E15 | при `--root` в другую папку подсказка не говорит, где запускать `pnpm install` | low | `init.ts:245` печатает команды без корня | P |
| V1/B14 | тест не проверяет права `deployments: write` и входы вызова `site.yml` | medium | без `deployments: write` GitHub отклонит вызов; `init.test.ts:105` проверяет только ссылку | P |
| V2 | нет теста `init` с чужим skill под зарезервированным именем | low | проверка `init.ts:185` есть, но её удаление ни один тест `init` не ловит | P |
| V3 | копия водяного знака в сайте не сверяется с sha256 | low | `init.test.ts:222` хэширует шаблон, не копию | P |
| V4 | `check:site` сайта не запускается; ожидание берётся из той же `SITE_SCRIPTS` | low | `init.test.ts:100` сравнивает с самой константой | P |
| V5 | отказ гейта notices на ассет скелета без записи не проверен | low | негативные случаи `check-notices.test.ts:53-67` только для ядра и демо | P |
| B15 | упакованный сценарий не проверяет шрифты и обёртки `functions/api/*` | low | `build-demo-from-pack.ts:1274` проверяет только страницы | P |
| E16 | сценарий проверяет `uses` подстрокой SHA, а не полным значением | low | `build-demo-from-pack.ts:1264-1272` | P |
| E17 | ошибка запуска процесса теряется (`undefinedundefined`) | low | `build-demo-from-pack.ts:1282-1289` склеивает stdout/stderr без `result.error` | P |
| B4/E9/V6 | файл на месте родительской папки (`src`, `.github`) — частичная запись | low | реально (`existsSync` проверяет лист), но в новой папке не встречается, а исправление — новые проверки предков | R |
| B5/E8/E10 | символические ссылки в путях назначения | low | реально, но в новой папке сайта не встречается; исправление — защита путей | R |
| E11 | гонка двух одновременных `init` | low | один владелец запускает `init` один раз; исправление — блокировка | R |
| B7/E12 | чужие `.tmp` рядом с генерируемыми файлами перезаписываются | low | поведение `layout-tokens`/`images public-init` до этой истории, `init` только вызывает их | R |
| B6/E13 | падение шага после записи скелета оставляет частичный сайт | low | шаги проверены тестом на шаблонах; кривые маркеры `AGENTS.md` в новой папке не встречаются; исправление — откат | R |
| B8 | чужой изменённый skill с печатью версии заменяется `install` | low | в новой папке skills ядра нет; это поведение `install` (`site-items.ts:60`), не `init` | R |
| B9/E4/E5 | YAML-алиасы и версионные правила в `allowBuilds` | low | `pnpm add` пишет плоскую карту `allowBuilds`; исправление — разбор алиасов и правил | R |
| E2 | `scripts` не объект | low | `pnpm init` пишет объект; исправление — новая проверка | R |
| B2/E6 | ядро и peers не установлены в целевой папке | low | при `pnpm exec` в той же папке они есть; исправление — разрешение модулей | R |
| E7 | без `package.json` конфликты скелета не перечисляются | low | сообщение всё равно отказывает и называет причину; косметика | R |
| E1 | недоступный предок `--root` даёт необработанную ошибку | false | `isDirectory` (`run.ts`) вызывает `statSync(..., { throwIfNoEntry: false })` так же, как для всех команд до этой истории; EACCES — тот же путь, не изменённый `init` | R |
| B1 | SHA охватывающего репо при сборке из экспорта | false | ядро собирают только `release.yml` и `packCore` в checkout этого репо (`release.yml:47`, `build-demo-from-pack.ts:148`) | R |
| B3 | `astro.config.js/.ts` рядом не считается конфликтом | low | в новой папке их нет; исправление — список имён Astro | R |
| E18 | упакованное демо без git падает до `init` | false | CI и `demo:packed` работают в checkout репо (`ci.yml` checkout), HEAD есть всегда | R |
| B14b | `with`/`secrets` вызова не сверены с входами `site.yml`; нет `--frozen-lockfile` в чистом checkout | low | входы сверяются в V1; frozen install — поведение workflow ядра, сценарий ставит из того же lockfile | P (в V1) |
| B15b/E19 | тёмный текст светлой темы шаблона ниже 4.5:1 | medium | палитра скопирована из темы демо (`demo/src/theme/theme.css`), до этой истории | D |

Правки прохода 1 (маршрут P) внесены реализатором; строки P и IG выше закрыты этими правками и решениями владельца. `images check-live` по решению владельца 2026-12-09 получил то же исключение (`live-gate.ts`: дайджест сверяется, только когда дескриптор закрепляет производные); регрессия продемонстрирована: без условия краснеют «ignores the digest of an inactive empty manifest» и «passes an inactive empty descriptor with a stale configDigest».

## Design Notes

Порядок шагов внутри `init`: шаблоны → слияние `package.json` → `config resolve` → `layout-tokens`
→ `images public-init` → пустой дескриптор → `install`. Форма формы контакта выключить нельзя,
поэтому обёртки `functions/api/*` из `install` обязательны, а не опциональны. Водяной знак и его
sha256 сборка без фото не читает — ошибка всплыла бы только в `images build`, поэтому шаблон
`site.yaml` ссылается на файл шаблона с верным sha256, а тест это сверяет.

## Verification

**Commands** (после правок ревью, прогон 2026-12-09 23:07):
- `pnpm check` -- зелёный: 227 файлов, 2960 тестов, все группы.
- `pnpm build` -- зелёный.
- `pnpm demo:packed` -- зелёный, включая «building a site from astrum-scena init on the packed core»: `pnpm exec astrum-scena init`, `packageManager`, полный `uses`, обёртки формы, `pnpm run check:site` с `CI=true`, `astro build` со шрифтами.

**Проверки, их регрессии и положительные контроли** (регрессии продемонстрированы `npx vitest run src/cli/commands/init.test.ts` в `packages/core`, правка откатана):
- «define every required and theme token» -- регрессия: из шаблона темы удалён `--color-menulink` → тест красный; контроль: тест перебирает непустой список токенов `tokens.json`.
- «fails on a root that is a site already» / «fails on a file of the skeleton» -- регрессия: проверка конфликтов отключена (`existing.length > 0 && false`) → оба красные; контроль: дерево до и после сравнивается, и `stderr` называет файлы.
- «asks for the core and its peers» -- регрессия: проверка `package.json` отключена → красный (`ENOENT` вместо `package.json: missing`).
- «writes the skeleton, on which every gate passes» -- регрессия: `readBuildCommit` не принимает SHA → красный (`ci.yml` не закреплён на коммите); регрессия: пустой дескриптор не пишется → красный; контроль: все гейты `check` выполняются через `runCli` и сообщают OK.
- `assertInitSite` (scripts) -- регрессия на реальном тарболе (сборка без `dist/build-commit`) не демонстрировалась: прогон `demo:packed` стоит минут; вместо неё тест на подменах «fails when init warns or the workflow runs another commit» краснеет на другом коммите и на `init WARN`.
