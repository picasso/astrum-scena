---
title: 'CLI --help и путь установки'
type: 'bugfix'
created: '2026-12-12'
status: 'done'
baseline_commit: 'e9a99ed1975116f6990fc07903b882119bc8dcf2'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Новый владелец сайта получает неверные подсказки на первых шагах: `astrum-scena <command> --help`
печатает общий usage, а не опции команды; `init` без `package.json` подсказывает `pnpm add` с пирами без
диапазонов и без `pnpm approve-builds esbuild`, хотя README даёт другое; README и getting started обещают
«pnpm 11 or later» и падение каждого `pnpm exec` до одобрения esbuild, а pnpm 12 (сейчас `latest`)
только предупреждает — и проверка сайта из `init` (`assertInitSite`) у владельца с pnpm 12 падает
(deferred-work: spec-7-1d-from-scratch-check.md, три записи).

**Approach:** `--help` после слов команды печатает её usage, назначение и опции с описаниями из
`OPTION_DESCRIPTIONS`, после слов группы — команды группы; подсказка `init` строится из того же источника,
что и проверка блока установки README; поддерживаемые версии pnpm называются явно, и документация с
проверкой сайта из `init` описывают поведение каждой.

**Решение (владелец, 2026-12-12):** репо переходит на pnpm 12 (`packageManager` корня, docker-скрипты e2e,
CI через `pnpm/action-setup`, который берёт `packageManager`), а ядро поддерживает pnpm 11 и 12.

**Решение (владелец, 2026-12-12, после замеров):** замер на настоящем pnpm показал, что поведение
меняется на 11.28.0, а не между мажорами: до 11.27 `pnpm exec` до одобрения падает, с 11.28 и на 12.x
работает, а `pnpm add` до одобрения падает с `ERR_PNPM_IGNORED_BUILDS` на всех. Поэтому: (1) ядро
называет поддерживаемыми «pnpm 11.28 or later, or 12»; README, getting started и troubleshooting
описывают одно поведение — `pnpm add` останавливается с `ERR_PNPM_IGNORED_BUILDS`, `pnpm exec`
работает, вторым шагом `pnpm approve-builds esbuild`; `assertInitSite` ждёт его на обеих версиях; CI
проверяет сайт из `init` на pnpm репо (12) и на 11.29.1; версия pnpm ниже 11.28.0 — ошибка с её номером.
(2) Проба `pnpm exec astrum-scena --help` до одобрения убирается; проверяется только падение
`pnpm add` с `ERR_PNPM_IGNORED_BUILDS`. (3) troubleshooting коротко говорит, что сообщение pnpm 12
«Packages awaiting approval: @picasso-ai/astrum-scena … Run "pnpm approve"» (ядро поставляет skills)
безвредно и ничего не требует.

## Boundaries & Constraints

**Always:** голый `astrum-scena --help` печатает общий usage, как сейчас; `--help` ничего не запускает и
выходит с 0; слова, не называющие ни команду, ни группу, с `--help` — exit 2 и общий usage; подсказка
`init` и блок `sh` README/getting started проверяются одним тестом на равенство (диапазоны пиров —
`peerDependencies` ядра, затем `pnpm approve-builds esbuild`, затем `pnpm exec astrum-scena init`);
справочник CLI (`docs/reference/cli.md`) регенерируется; описание `--help` в `OPTION_DESCRIPTIONS`
говорит про помощь команды.

**Never:** не менять разбор опций, коды выхода и команды, кроме ветки `--help`; не выпускать ядро
(`0.7.4` выходит после 7.4d); не менять pnpm репозитория сверх решений выше и `packageManager`, который `init`
пишет из запущенного pnpm; не трогать исторические ADR (`docs/adr/0016`), где pnpm 11.14 — версия проверки.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Помощь команды | `init --help`, `check pages --help`, `images build --help` | `usage: astrum-scena <command> [--root <dir>] …`, назначение, каждая опция с описанием | exit 0 |
| Команда и группа | `check --help` | помощь `check` и список `check <gate>` | exit 0 |
| Группа | `images --help`, `content factcheck --help` | команды группы с их опциями | exit 0 |
| Голый | `--help` | общий usage | exit 0 |
| Неизвестное | `nope --help` | `unknown command: nope` и общий usage | exit 2 |
| Без `package.json` | `init` в пустом каталоге | три строки README с версией ядра вместо `0.y.z` | exit 1 |

</frozen-after-approval>

## Code Map

- `packages/core/src/cli/run.ts:247-250` -- ветка `args.help` печатает `usage()`; заменить: по `args.command`
  — точная команда (`commandOf` без «самой длинной по префиксу»), группа (команды, начинающиеся с
  `"<words> "`), пусто — общий usage, иначе exit 2.
- `packages/core/src/cli/registry.ts` -- `usage()`, `COMMANDS`, `OPTION_DESCRIPTIONS`, `ownOptions`,
  `COLUMN`: добавить `commandHelp(spec)` и `groupHelp(prefix)`; описание `--help` обновить. Снимок
  `cliSurface()` и `api-snapshot/cli.json` не меняются (строки `--help` нет у команд и не нужно).
- `packages/core/src/cli/run.test.ts:127-147` -- тесты `images --help`/`content --help`/`check --help`;
  дополнить по матрице, тест «каждая команда из `COMMANDS` печатает свои опции на `--help`».
- `packages/core/src/cli/commands/init.ts:68,180-187` -- `SITE_PEERS`, подсказка; вынести построение
  строк установки (`'name@range'` из `core.peerDependencies`, `APPROVE_BUILDS` и `init`) в экспорт,
  который используют подсказка и `scripts/install-commands.test.ts`.
- `packages/core/src/cli/commands/init.test.ts:240-249` -- ждёт пиры без диапазонов; переписать.
- `scripts/install-commands.test.ts` -- сравнивает блок README/getting started; добавить сравнение с
  подсказкой `init` (версия ядра вместо `0.y.z`).
- `scripts/build-demo-from-pack.ts:1338-1400` -- `IGNORED_BUILDS`, `APPROVE_BUILDS_ARGS`,
  `UNAPPROVED_PROBE_ARGS`, `assertInitSite`; `scripts/build-demo-from-pack.test.ts`. Пробу
  `UNAPPROVED_PROBE_ARGS` убрать; `pnpm add` обязан выйти не с 0 и вывести `ERR_PNPM_IGNORED_BUILDS`
  (pnpm 12 пишет `Error: ERR_PNPM_IGNORED_BUILDS` — искать код, не формат). Поддерживаемое — одна
  константа (мажоры и нижняя граница 11.28.0), её читают `initPnpmVersion`, тест документации и CI.
- `scripts/build-demo-from-pack.ts:1546` `runPnpm`, `:1562` `buildInitSite` -- сайт из `init` сейчас
  запускает `pnpm` из PATH; добавить выбор версии pnpm для шагов сайта из `init` (например, опция
  `--init-pnpm <version>` и запуск через `corepack pnpm@<version>`), по умолчанию — pnpm репо.
- `packages/core/README.md:16-28`, `packages/core/docs/getting-started.md:45-61`,
  `packages/core/docs/troubleshooting.md:5-13` -- версии pnpm и поведение до одобрения.
- `packages/core/docs/reference/cli.md` -- генерируется `scripts/lib/api-docs.ts:460` (`--help` — «the bin
  alone»; станет «every command»).
- `package.json:7` `packageManager: pnpm@11.14.0` -> последний `12.x` (сейчас `12.29.0`); `:16-17`
  docker-скрипты `corepack install -g pnpm@11.14.0` -> та же версия; `pnpm-lock.yaml` переписывается
  `pnpm install` под 12 (проверить, что `--frozen-lockfile` проходит); `AGENTS.md:117` -- «pnpm 11» ->
  «pnpm 11 and 12 read».
- `.github/workflows/ci.yml:69-100` (джоб `demo-site`, `pnpm demo:packed`) -- сайт из `init` на pnpm 12
  (pnpm репо); проверка на pnpm 11 (закреплённый `11.x`, сейчас `11.29.1`) — второй прогон той же
  проверки сайта из `init` в этом джобе или матрица; выбрать дешевле по времени, не дублируя сборку демо.
- `.github/workflows/site.yml` -- `pnpm/action-setup` берёт `packageManager` сайта; не менять.
- `_bmad-output/implementation-artifacts/deferred-work.md:71-82` -- три записи 7.1d закрываются `closed_by`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/src/cli/registry.ts`, `run.ts` + `run.test.ts` -- помощь команды и группы -- критерий 4.
- [x] `packages/core/src/cli/commands/init.ts` + `init.test.ts`, `scripts/install-commands.test.ts` -- подсказка из общего источника -- критерий 5.
- [x] `package.json`, `pnpm-lock.yaml`, `AGENTS.md` -- репо на pnpm 12; `pnpm install`, `pnpm check` зелёные.
- [x] `scripts/build-demo-from-pack.ts` + тест, `.github/workflows/ci.yml` -- без пробы `exec`, `pnpm add` падает с `IGNORED_BUILDS`; проверка сайта из `init` на 12 и 11.29.1 -- критерий 6.
- [x] README, getting started, troubleshooting -- «pnpm 11.28 or later, or 12», одно поведение, заметка о `pnpm approve`; тест документации сверяет названные версии с константой.
- [x] `packages/core/docs/reference/cli.md` (регенерация), `CHANGELOG.md` `[Unreleased]`, `epics.md` (критерии 4–6 отмечены), `deferred-work.md` → `deferred-work-history.md`.

**Acceptance Criteria:**
- [x] `astrum-scena <command> --help` для каждой команды из `COMMANDS` печатает её опции и их описания, а не общий usage; тест падает, если ветка `--help` вернётся к `usage()`.
- [x] Подсказка `init` без `package.json` совпадает с блоком установки README и getting started (кроме версии ядра); тест падает при расхождении любой строки.
- [x] Репо работает на pnpm 12: `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm build` зелёные под `packageManager` 12.x.
- [x] README, getting started, troubleshooting и `assertInitSite` верны для pnpm 11.28+ и 12; проверка сайта из `init` проходит на 12 и 11.29.1 локально и в CI; тест `assertInitSite` падает, если `pnpm add` до одобрения вышел с 0 или без `ERR_PNPM_IGNORED_BUILDS`; версия ниже 11.28.0 отклоняется с номером.
- [x] `pnpm check`, `pnpm build` и `pnpm demo:packed` зелёные.

## Implementation Notes

- Замер pnpm (corepack, `pnpm add esbuild` и с тарболом 0.7.3 с пирами): 11.14–11.27.1 — `pnpm add` exit 1 с
  `ERR_PNPM_IGNORED_BUILDS`, `pnpm exec` до одобрения падает, `pnpm-workspace.yaml` с заглушкой; 11.28.0–11.29.1 и
  12.28.0/12.29.0 (и с `CI=true`) — `pnpm add` exit 1 (12: `Error: ERR_PNPM_IGNORED_BUILDS`), `exec` работает,
  заглушки нет. pnpm 12 печатает `Packages awaiting approval: @picasso-ai/astrum-scena (tarball)  skills`.
- `SUPPORTED_PNPM` и `supportedPnpmText()` — в `scripts/build-demo-from-pack.ts`; `--init-site-only` с `--out`
  перезапускает только сайт из `init` на тарболе прежней сборки (так CI проверяет 11.29.1 без второй сборки демо).
  `buildInitSite` сверяет `packageManager`, который записал `init`, с заданной версией pnpm.

- Сверх критериев (решение владельца 2026-12-12): `startSiteDev` запускает `astro dev` с
  `ASTRO_DISABLE_UPDATE_CHECK=true`. Причина красного `assertDevReloadsLock` при сборке внутри репо: первый
  `astro dev` свежего сайта пишет проверку обновлений в `.astro/settings.json`, Dropbox через ~100 мс ставит на
  файл свой xattr, FSEvents сообщает второе событие, и Astro перезапускает dev посреди синхронизации контента
  (пустая коллекция или упавший сервер). С pnpm 12 не связано; в CI Astro обновления не проверяет.

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind, edge, verification-gap), 2026-12-12.

| # | Слой | Находка | Вердикт | Основание | Маршрут |
|---|------|---------|---------|-----------|---------|
| 1 | blind, edge | в diff нет `pnpm-lock.yaml` | false | файл исключён из diff ревью намеренно; в дереве он изменён (`git status`: `M pnpm-lock.yaml`), `--frozen-lockfile` под 12 проходит (Verification) | reject |
| 2 | blind, edge, vgap | в diff нет регенерированного `cli.md` | false | исключён из diff намеренно; в дереве `M packages/core/docs/reference/cli.md`, `pnpm check` (`check:api-docs`) зелёный | reject |
| 3 | blind | интерактивный pnpm 11.28 может переустановить при `exec` и упасть | maybe-false | замер шёл неинтерактивно; решит `pnpm exec` в TTY на 11.28.0 после `pnpm add` до одобрения; medium, если верно | defer (triage) |
| 4 | blind, edge | заметка `Packages awaiting approval` обещает его всему pnpm 12, а одобрение skills, по словам ревью, появилось в 12.11 | low | замер видел сообщение на 12.28/12.29, на 12.0.0 не фиксировался; правка — формулировка «can» | patch |
| 5 | blind, edge | подсказка `init` без `package.json` при `--root` в другой каталог ведёт команды в текущий | low | путь уже назван в строке `…/package.json: missing` (`init.ts:200`); `init --root` в чужой каталог без манифеста редок для единственного владельца, правка — новая ветка вывода | reject |
| 6 | blind, edge | usage команды берёт каждую опцию в скобки: обязательные `--key`/`--findings` выглядят необязательными | medium | `registry.ts:314` `options.map((option) => \`[${option}]\`)`; ведёт к неверному запуску `content factcheck merge` | patch |
| 7 | blind | помощь гейта говорит только «run the pages gate» | low | это прежний `summary` гейта из `COMMANDS` (`registry.ts`); критерий требует опции с описаниями, правка — ветка для гейтов | reject |
| 8 | blind | `pnpm add` проходит на `ERR_PNPM_IGNORED_BUILDS` о любом пакете | low | `build-demo-from-pack.ts:1386` проверяет только код ошибки; правка — одно условие на `esbuild` | patch |
| 9 | blind, edge | сборка требует `corepack` в PATH | low | Node 24 из `.nvmrc` поставляет corepack, docker-скрипты e2e делают `corepack enable`, CI ставит Node 24 через `setup-node`; правка — запасной путь | reject |
| 10 | blind | `--init-site-only` на сборке другого коммита падает на сверке коммита | low | единственный вызов — шаг CI сразу после сборки в том же checkout (`ci.yml`); громкое падение на чужом тарболе — верное поведение | reject |
| 11 | blind | CI проверяет 11.29.1, а не нижнюю границу 11.28.0 | low | граница поведения замерена на 11.28.0 (Implementation Notes); CI проверяет последний 11, который ставит владелец; регрессия только в 11.28.x — предположение | reject |
| 12 | blind | `epic-7-context.md` называет 7.4c backlog | low | строка 39 контекста; правка — одна строка | patch |
| 13 | blind | в Verification «56 команд», а в `COMMANDS` их 37 | low | правка — это правка спека этой сборки | reject |
| 14 | edge | `pnpm add`, убитый сигналом (`status === null`), с `IGNORED_BUILDS` в выводе принимается | low | убитый сигналом pnpm, успевший вывести код, в обычной работе не встречается; правка — дополнительная защита | reject |
| 15 | edge | `--init-pnpm 11.028.0` с ведущими нулями проходит | low | версию пишет владелец или CI-шаг (`11.29.1`); правка — защита в регулярке | reject |
| 16 | edge | `packageManager` с суффиксом `+sha` отклоняется | false | корневой пин `pnpm@12.29.0` без суффикса (`package.json:7`); с суффиксом `initPnpmVersion` падает громко, называя версию — верное поведение | reject |
| 17 | edge | `COREPACK_ENABLE_AUTO_PIN=1` у вызывающего ломает сверку `packageManager` | low | `init` пишет `packageManager` сам до сверки; оба живых прогона прошли; правка — защита | reject |
| 18 | edge | несколько тарболов в каталоге — берётся первый | low | `.find` по `.tgz` был и до 7.4c; сборка кладёт один тарбол | reject |
| 19 | edge | программный вызов `buildPackedDemo` с неподдерживаемой версией удаляет сайт до проверки | low | вызовы — `main` (проверяет до вызова) и `run-e2e.ts` (без `initPnpm`, по умолчанию проверено); правка — защита | reject |
| 20 | edge | тест CI не видит `if:` у шага | low | у шагов `demo-site` нет `if:` (`ci.yml:69-100`); правка — расширение теста под гипотетическое условие | reject |
| 21 | edge | README не говорит, что `pnpm exec` работает до одобрения | medium | решение (1) в замороженном блоке требует описать это во всех трёх документах; README:18-22 молчит | patch |
| 22 | edge | тест версий не смотрит troubleshooting | low | troubleshooting не повторяет диапазон, а называет только нижнюю границу; правка — переписать текст под тест | reject |
| 23 | vgap | удаление `buildInitSite(site, initPnpm)` из полной сборки не ловится | low | вызов был безусловным и неохраняемым и до 7.4c; удаление — видимая в ревью правка; охрана требует разбора вывода в CI | reject |
| 24 | vgap | `--init-site-only`, провалившийся в полную сборку, не ловится | low | цена — вторая сборка демо, не неверный результат; охрана — маркер в артефакте CI | reject |
| 25 | vgap | `init --help` не проверен на корне с манифестом | low | `help()` возвращает до поиска раннера (`run.ts:243`), тест сверяет stdout с помощью; регрессия требует нарочно запустить раннер до помощи | reject |
| 26 | vgap | `ASTRO_DISABLE_UPDATE_CHECK` в `startSiteDev` ничем не охраняется | medium | без него локальная сборка на Dropbox падает 2 из 3; CI его не ловит (Astro не проверяет обновления в CI); охрана — живой dev с локальным реестром | defer (story 7-4, критерий 11 → 7.4d) |

## Verification

**Commands:**
- `pnpm check` -- expected: зелёный, включая новые тесты `run.test.ts`, `init.test.ts`, `install-commands.test.ts`.
- `pnpm build` -- expected: зелёный.
- `pnpm demo:packed` -- expected: сайт из `init` проходит `assertInitSite` на pnpm 12 (репо).
- `pnpm demo:packed --init-pnpm 11.29.1` (или выбранный механизм) -- expected: то же на pnpm 11.

**Каждая новая или изменённая проверка** называет в этом разделе регрессию, которую ловит (конкретную
поломку кода продукта), и положительный контроль (наблюдение, что проверка действительно смотрела).
Каждую регрессию показать один раз: внести поломку, запустить проверку, увидеть падение по названной
причине, откатить ровно эту правку; записать команду и наблюдаемое падение. Где поломка непрактична —
сказать почему и что её заменяет. Скачать pnpm 11/12 через corepack для локальных прогонов разрешено
владельцем (решение о переходе на pnpm 12).

**Регрессии и положительные контроли (2026-12-12):**
- `run.test.ts` «prints the own help of every command…» и соседние: регрессия — ветка `--help` снова печатает
  `usage()`; показано: `pnpm vitest run packages/core/src/cli/run.test.ts` — 4 теста × (помощь команды, `check`,
  группы, неизвестные слова). Контроль: тест сверяет `commandHelp(spec)` и строку каждой опции с описанием для всех
  56 команд.
- `init.test.ts` «asks for the core and its peers…» и `install-commands.test.ts` «are the commands init gives…»:
  регрессия — строка одобрения в `installCommands` заменена на `pnpm approve-builds`; показано: 3 теста × (init и обе
  инструкции). Расхождение README: диапазон `react@^19.2.8` в README — 2 теста × по README.
- `install-commands.test.ts` «name the pnpm the site from init is checked on»: регрессия — README снова «pnpm 11 or
  later»; показано: тест × по README.
- `assertInitSite` «fails when pnpm add exits with 0…»: регрессия — проверка `added.status === 0` отключена;
  показано: `pnpm vitest run scripts/build-demo-from-pack.test.ts -t assertInitSite` — 1 ×. Контроль: фейковый
  `pnpm add` по умолчанию выходит с 1 и `Error: ERR_PNPM_IGNORED_BUILDS`, как настоящий pnpm 12; «another failure of
  pnpm add» ловит другой код.
- `assertInitSite` «fails when the ignored build scripts of pnpm add do not name esbuild»: регрессия — снято
  требование `esbuild` в выводе `pnpm add`; показано: 1 ×. Контроль: настоящий вывод pnpm 12.29.0
  (`Ignored build scripts: esbuild@0.28.2` под `Error: ERR_PNPM_IGNORED_BUILDS`) и 11.29.1
  (`[ERR_PNPM_IGNORED_BUILDS] Ignored build scripts: esbuild@0.28.2`) называет esbuild; фейк повторяет формат 12.
- `initPnpmVersion` «fails on a version the core does not support»: регрессия — убрано сравнение с нижней границей
  11.28.0; показано: 1 × (11.27.1 и 11.14.0 приняты).
- `ci-workflows.test.ts` «checks the site from init on each supported major…»: регрессия — из шага CI убран
  `--init-pnpm 11.29.1`; показано: 1 × (мажоры {12} вместо {11, 12}).
- Сверка `packageManager` в `buildInitSite`: в юнит-тестах не прогоняется (нужен настоящий pnpm); контроль — живые
  прогоны печатают «the site from init passed on pnpm 12.29.0» и «… on pnpm 11.29.1» только после совпадения.

- `ASTRO_DISABLE_UPDATE_CHECK` в `startSiteDev`: регрессия — без него `pnpm demo:packed --out .cache/…` на томе
  Dropbox падал на `assertDevReloadsLock` 2 из 3 (диагностика: `astro dev` на том же сайте без `settings.json`
  перезапускается 3 из 3, с переменной — 0 из 2). Юнит-теста нет: зависит от FSEvents и Dropbox; контроль —
  прогон ниже печатает «checking that astro dev … reloads an edit of the lock» и завершается с 0.

**Прогоны:**
- `pnpm check` под pnpm 12.29.0 — зелёный (3210 тестов), после всех правок.
- `pnpm build` — зелёный.
- `pnpm demo:packed` (временный каталог, pnpm 12.29.0) — зелёный, «the site from init passed on pnpm 12.29.0».
- `pnpm demo:packed --out .cache/demo-site-7-4c --init-site-only --init-pnpm 11.29.1` — зелёный, «… on pnpm 11.29.1».
- `pnpm demo:packed --out .cache/demo-site-7-4c` (каталог внутри репо) — дважды красный на `assertDevReloadsLock`
  («astro dev did not serve …/en/ … Featured album "coastal-light" not found; found 0») после того, как сайт из
  `init` прошёл; во временном каталоге тот же шаг зелёный, ручной `astro dev --ignore-lock` на том же сайте после
  прогона отдаёт страницу. Причина найдена (Implementation Notes), исправлено.
- `pnpm demo:packed --out .cache/demo-site-7-4c` после исправления — зелёный (exit 0, 1 прогон), «the site from
  init passed on pnpm 12.29.0», шаг dev пройден.
- После правок ревью (2026-12-12): `pnpm build` — зелёный; `pnpm demo:packed --out .cache/demo-site-7-4c` — зелёный,
  «the site from init passed on pnpm 12.29.0», шаг dev пройден; `--init-site-only --init-pnpm 11.29.1` — зелёный;
  `pnpm check` — 3210 из 3211, упал `check:deferred-work` на `target` дочерней истории 7-4d (у неё нет раздела в
  `epics.md`); target исправлен на `story 7-4-core-debt-after-epic-6`, `pnpm check:deferred-work` и
  `check-deferred-work.test.ts` зелёные; полный `pnpm check` после этой правки не перезапускался.
