---
title: 'Проверка «с нуля» по документации ядра'
type: 'chore'
created: '2026-12-10'
status: 'done'
route: 'dispatch'
baseline_commit: '78ba671e5a6e169078af23aed064ae0a961180a9'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Документация ядра (7.1a–c) написана авторами ядра, которые знают код; никто ещё не
проверил, что по ней одной, без исходников, можно поднять сайт, настроить его и собрать. Сценарий
`init` упакованного демо (7.1b) доказывает только, что скелет собирается без правок, а не что
документация доводит до правок конфига, темы и визуальной части (story 7.1, критерий 7).

**Approach:** Агент без доступа к репозиторию в пустой временной папке получает тарбол ядра и
задание; по документации, поставленной в пакете, он ставит ядро, запускает `init`, меняет значение
`site.yaml`, токен темы и одну точку замены, собирает сайт и ведёт лог. Найденные пробелы
документации чинятся в этой истории; лог сохраняется в репозитории. Тот же путь правок закрепляется
в сценарии сайта из `init` упакованного демо, чтобы CI ловил его поломку.

## Boundaries & Constraints

**Always:**
- Папка проверки — вне репозитория (`mkdtemp` в системном temp), в ней только `package.json` с
  `name`/`private` и тарбол `pnpm pack` текущего ядра. Источник знаний агента — только
  `node_modules/@picasso-ai/astrum-scena/docs/**` и `README.md` пакета, `--help` CLI и сообщения
  команд; исходники ядра в `node_modules` и репозиторий он не читает.
- Задание агенту — цель, а не шаги: «создай сайт, поменяй имя/ссылку сайта в конфиге, цвет темы и
  одну визуальную часть, которую ядро разрешает заменять, собери и проверь, что правки видны в
  `dist/`». Какие файлы трогать, агент находит в документации сам.
- Лог: каждая команда с кодом выхода и сокращённым выводом, каждый прочитанный файл документации,
  каждое место, где документация не помогла (что искал, что нашёл, как вышел из положения). Пути
  временной папки заменены на `<site>`; лог проходит `check:local-paths` и `check:identity`.
- Каждый пробел из лога — правка документации ядра в этой истории или запись в `deferred-work.md` с
  `target:`; после правок — второй прогон свежим агентом в новой папке, оба прогона в логе.
- Сценарий упакованного демо после `init` делает те же три правки детерминированно и проверяет
  `dist/`: новое значение конфига в странице, новый цвет в CSS, разметка точки замены в футере.

**Never:**
- Не меняет поведение ядра, CLI и шаблоны `init`, кроме правки, без которой документированный путь
  невозможен (тогда — с решением владельца).
- Не выпускает ядро: `0.7.1` — после последней части 7.1.
- Агент не коммитит и не трогает репозиторий; ничего не публикует.

**Решения владельца (2026-12-10):**
- Проверку проходит субагент Claude Sonnet (слабее автора документации — пробелы заметнее); оба
  прогона — свежими субагентами.
- Сценарий CI с тремя правками входит в историю: сайт из `init` в `demo:packed` делает их и
  проверяет `dist/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Прогон агента | пустая папка + тарбол + задание | `astro build` зелёный, три правки видны в `dist/`, лог записан | пробел документации — в лог, агент обходит его, не читая код, или останавливается с описанием |
| Тупик | документация не даёт пути | агент останавливается, лог называет шаг | правка документации, повторный прогон |
| Сценарий CI | сайт из `init` + три правки | `check:site` и `astro build` зелёные, правки в `dist/` | падение называет правку, не дошедшую до `dist/` |

</frozen-after-approval>

## Code Map

- `packages/core/docs/README.md`, `getting-started.md`, `customization.md`,
  `reference/{site-yaml,tokens,replacement-points,cli}.md` -- путь агента; правки по пробелам —
  здесь (reference генерируется `pnpm docs:reference` из исходников: пробел в нём чинится в
  источнике описания, не в md).
- `packages/core/README.md` -- витрина npm, точка входа агента.
- `scripts/build-demo-from-pack.ts:1225-1366` -- `assertInitSite`, `buildInitSite`, `runPnpm`,
  `buildSite`; три правки — новая экспортируемая функция после `step('astro build')` с повторной
  сборкой, по образцу `assertBuildRejectsUnknownPoint` (612) и `assertBuildRejectsBadTheme` (587).
- `scripts/build-demo-from-pack.test.ts` -- юнит-тест новой функции на фейковых раннерах.
- `demo/src/overrides/logo.astro` -- пример точки замены; в CI-сценарии — `footer-copyright`
  (фразовый контент, проще проверить текстом в `dist/`).
- `scripts/check-local-paths.ts`, `scripts/check-identity.ts` -- сканируют `_bmad-output/`: лог
  должен их проходить.
- `CHANGELOG.md` (`[Unreleased]`) -- правки документации, если будут.

## Tasks & Acceptance

**Execution:**
- [x] Временная папка: `pnpm --filter @picasso-ai/astrum-scena build`, `pnpm pack` ядра, тарбол и
  `package.json` в `mkdtemp` -- окружение без репозитория.
- [x] Прогон 1 агентом по заданию из Boundaries -- лог в
  `_bmad-output/implementation-artifacts/7-1d-from-scratch-log.md`.
- [x] `packages/core/docs/**` (или источники reference) -- правка каждого пробела из лога либо
  запись в `deferred-work.md` с `target:`.
- [x] Прогон 2 свежим агентом в новой папке на новом тарболе -- в тот же лог (делает оркестратор после реализатора; реализатор его не запускает).
- [x] `scripts/build-demo-from-pack.ts` (+ тест) -- три правки и проверка `dist/` в сценарии сайта
  из `init`.
- [x] `CHANGELOG.md` -- запись о правках документации.

- [x] Лог содержит прогон, в котором агент, читая только документацию пакета, дошёл от пустой папки
  до зелёного `astro build` с тремя правками, видимыми в `dist/`.
- [x] Каждый пробел, отмеченный в логе, закрыт правкой документации или записью в
  `deferred-work.md`, и лог ссылается на это.
- [x] Лог проходит `check:local-paths` и `check:identity`.
- [x] Удаление любой из трёх правок или поломка её пути в ядре роняет
  `demo:packed` с именем правки.
- [x] `pnpm check` и `pnpm build` зелёные.


**Прогон 1 выполнен** (оркестратор, 2026-12-10): лог —
[7-1d-from-scratch-log.md](7-1d-from-scratch-log.md), раздел «Прогон 1»; сборка зелёная, три правки
в `dist/`. Пробелы (номера — из раздела Gaps лога) и что с ними делать реализатору:

- G1 пиры без версий: `pnpm add … @astrojs/react` без версии ставит 7.x при peer `^6.0.1` — команды
  установки в `packages/core/README.md` и `docs/getting-started.md` дают диапазоны пиров; тест
  держит их равными `peerDependencies` ядра (`astro`, `react`, `react-dom`, `@astrojs/react`).
- G2 `ERR_PNPM_IGNORED_BUILDS`: после `pnpm add` pnpm 11 сам пишет `pnpm-workspace.yaml` с
  `esbuild: set this to true or false`, и каждый `pnpm exec` (даже `--help`, `init`) падает.
  Сначала выяснить, почему `assertInitSite` (`scripts/build-demo-from-pack.ts:1272-1280`) этого не
  видит (окружение `runPnpm`, `CI`, версия pnpm), и записать причину сюда. Затем документация даёт
  шаг до `init` (разрешить сборки — проверенной командой/правкой `allowBuilds`), а сценарий CI
  проходит тот же путь, что документация, и падал бы без этого шага. Если документированный путь
  невозможен без правки `init`/CLI — остановиться и спросить владельца (Never).
- G3 `"type": "module"`: формулировка «A site is an Astro project (`"type": "module"` …)» в
  `getting-started.md` читается как предусловие, хотя `init` добавляет поле — уточнить.
- G4 `file:` тарбола в `package.json`: не пробел — документация ставит ядро из npm по версии,
  тарбол — подмена только этой проверки (задание агенту). Ничего не делать.
- G5 `astrum-scena init --help` печатает общий usage без опций команды: поведение CLI (Never) —
  запись в `deferred-work.md`, `target: story 7-4-core-debt-after-epic-6`, критерий в `epics.md`.
- G6 цвет бренда: `customization.md` называет, какие токены задают акцент (`--color-accent-fixed`
  и светлый `--color-accent`; тёмный `--color-accent` ссылается на fixed), какие ещё токены несут
  акцент (`--callout-accent-fill`, `--note-outdated-fill` — сверить с `tokens.md`) и откуда цвет
  favicon (сверить с кодом: если он не темизуется — сказать это и записать в `deferred-work.md` с
  `target: story 7-4-…`).
- G7 логотип не выводится на главной: описание точки `logo` (источник `reference/replacement-points.md`
  — в исходниках ядра; затем `pnpm docs:reference`) говорит, на каких страницах слот есть.
- G8 имя сайта в нескольких полях: `customization.md` или `getting-started.md` перечисляет поля
  `site.yaml` скелета, которые несут имя/владельца (`identity.title`, `photoAlt`, правообладатель,
  `privacy.controller.name`, `seo.description`, `images.rights.*` — сверить с шаблоном
  `templates/site/site.yaml`).
- G9 `[WARN] The collection … does not exist or is empty` на пустом сайте: `troubleshooting.md` (или
  `getting-started.md` после `init`) говорит, что это ожидаемо до первого контента.

После правок лог получает под прогоном 1 раздел «Разбор» (пробел → правка/запись), прогон 2 делает
оркестратор.

## Spec Change Log

## Review Triage Log

Ревью 1 (2026-12-10), три слоя Codex: blind (B), edge-case (E), verification-gap (V; слой упал с
exit 1 и пустым stderr, перезапущен по решению владельца). Маршруты: P — patch, D — defer,
R — отклонено.

| # | Находка | Вердикт | Обоснование | Маршрут |
|---|---------|---------|-------------|---------|
| B1 | Версия pnpm не названа; `approve-builds esbuild` по имени и `allowBuilds` — pnpm 11 | medium | README и getting started называют только Node 24; `engines` ядра — только `node`; скелет пишет `allowBuilds`, который читает pnpm 11 (AGENTS.md), на pnpm 10 первый шаг уже расходится с документацией | P |
| B2 | Блок установки начинается с команды, ожидаемо выходящей с ошибкой, — ломает `set -e` | low | Реально только в скрипте с `set -e`; владелец вставляет команды в интерактивный shell, а текст прямо говорит, что `pnpm add` выйдет с `ERR_PNPM_IGNORED_BUILDS`; правка — разбить блок и перестроить разбор блока в `install-commands.test.ts` | R |
| B3 | Голые `astrum-scena config resolve` / `images public-init` в getting started:74–77 | low | Ядро ставится в сайт локально, глобального бина нет; соседний блок установки пишет `pnpm exec`, а этот абзац — нет | P |
| B4 | «`check images-public-config` fails» для любой правки `images` — слишком широко | low | `buildImagePublicConfig` (`public-config.ts:70`) проецирует `copyright`, `credit`, источник и лестницу; правка `licensor` или `imageId` её не меняет | P |
| B5 | Тест команд установки сверяет диапазоны ядра, а упакованное демо ставит диапазоны демо | low | `initSiteAddArgs` берёт `demo.dependencies`, `install-commands.test.ts` — `peerDependencies` ядра; ни одна проверка не связывает их, CI может разойтись с документацией при зелёном тесте | P |
| B6 | Сценарий CI не правит `images.rights` и не запускает `public-init` | low | Критерий 7 называет конфиг, тему и одну визуальную часть, сценарий их проверяет; шаг `public-init` — проза getting started, которую CI не исполняет; правка — четвёртая правка сценария с новым шагом и проверкой JSON, не прямая коррекция, а регресс прозы маловероятен | R |
| B7 | Проверка акцента — подстрока (`#2ec4b600` проходит) | low | `text.includes('--color-accent-fixed:#2ec4b6')` в `build-demo-from-pack.ts:1394` совпадает с префиксом другого цвета | P |
| B8 | Строковые проверки HTML ломаются от смены порядка атрибутов | false | Сериализатор — Astro из сборки того же коммита; смена формата даёт громкий красный с именем правки, а не ложный зелёный, — это корректное поведение проверки | R |
| B9 | Описание `logo`: при `sectionIconSwap` логотип рендерится; баннер требует заголовок и `menu.topLogoSize` | low | `site-header.astro:99` — режим `swap` показывает и иконку, и замену; `base.astro:91` — `showBannerLogo` требует `heading` и `topLogoSize !== 'off'`; описание говорит «the slot shows the icon instead» | P |
| B10 | `footer-copyright` «на каждой странице, кроме главной» игнорирует свои layout сайта | false | Описание — о строке футера ядра; страница сайта со своим layout не рендерит футер ядра вовсе, заменять нечего; свои страницы описаны отдельно (`customization.md`, раздел страниц сайта) | R |
| B11 | Разбор прогона 2 нумерует пробелы не по списку агента | low | Лог: устаревший конфиг — пункт 2 в Gaps, а в разборе — G1; пункты 4 и 5 слиты | P |
| B12 | Прогон 1 пишет `astro build` exit 0, хотя код потерян в `\| tail` | low | Строка 12 лога: «exit 0» и тут же «Exit code shown as blank … `\| tail`» | P |
| E1 | = B3 (голые команды) | low | См. B3 | P |
| E2 | = B1 (pnpm 10 открывает выбор вместо одобрения по имени) | medium | См. B1 | P |
| E3 | = B9 (`customization.md:185–187`, `sectionIconSwap`) | low | Таблица точек: «unless a section icon takes it» — не верно в режиме `swap` | P |
| E4 | = B5 | low | См. B5 | P |
| E5 | Закомментированный пример `--color-accent-fixed` сорвёт счётчик | false | Шаблон темы объявляет токен один раз (`theme.css:97`); строка 122 — `var(--color-accent-fixed)`, её регэксп `--color-accent-fixed:\s*#hex;` не ловит; при появлении такого примера проверка падает громко с именем правки | R |
| E6 | Акцент принимается как префикс в любом CSS, даже не загружаемом страницей | low | Префикс — как B7; «не загружаемый» — нет: `theme.css` сайта импортирует базовый layout ядра на каждой странице, отдельного CSS без страницы нет | P |
| E7 | Маркер точки ищется в классе по подстроке `site-footer__copyright` | low | Регэксп `class="[^"]*site-footer__copyright[^"]*"` совпадёт с `site-footer__copyright-x`; правка — граница токена | P |
| E8 | Favicon не следует теме, а записи в deferred-work нет | false | Не дефект: favicon настраивается `theme.favicon.*` в `site.yaml`, customization (абзац «Accent») это называет; отслеживать нечего | R |
| V1 | Снятие `pnpm_config_verify_deps_before_run` не проверено реальным запуском | medium | Пред-проверено слоем: тест `ownerEnv` проверяет только функцию, фейковый раннер — порядок; реальный прогон одобряет esbuild раньше, чем мог бы увидеть обход | P |
| V2 | Негативные фикстуры теряют title и canonical вместе | low | Пред-проверено: `lost: 'config'` откатывает оба значения; снятие любой одной проверки HTML тест не заметит | P |
| V3 | = B7, фикстура `#2ec4b600` | low | Пред-проверено | P |
| V4 | Подсказка `init` без `package.json` печатает пиры без диапазонов и без `approve-builds` | medium | Пред-проверено: `init.ts:185` — `SITE_PEERS.join(' ')`, тест `init.test.ts:240` ждёт старую команду; поведение CLI спека меняет только для блокеров документированного пути (Never), а этот путь им не является | D |
| V5 | (Other) = B11 | low | См. B11 | P |

## Verification

**Commands:**
- `pnpm demo:packed` -- зелёный; регрессия: убрать из сценария запись `src/overrides/footer-copyright.astro`
  (или его маркер в ожидании) — красный с именем точки; положительный контроль: сценарий находит
  маркер точки замены и новый цвет в `dist/`.
- `pnpm check:local-paths`, `pnpm check:identity` -- лог зелёный.
- `pnpm check`, `pnpm build` -- зелёные.

**Прогон реализации** (2026-12-10, реализатор): `pnpm check`, `pnpm build`, `pnpm demo:packed` — exit 0.
Регрессия: убрана запись `src/overrides/footer-copyright.astro` в `assertInitSiteEdits` —
`demo:packed` exit 1 с `edits of the site from init that did not reach dist: "footer-copyright" (no
data-init-edit="footer-copyright" in the footer copyright of dist/en/contacts/index.html)`, правка
откатана. Положительный контроль: сценарий находит canonical/title, `--color-accent-fixed:#2ec4b6` и
маркер точки в `dist/` (юнит-тесты `assertInitSiteEdits` на каждое из трёх). Регрессия G2: без шага
`approve-builds` и с `ownerEnv` вложенный `pnpm exec` падает с `ERR_PNPM_IGNORED_BUILDS`
(воспроизведено на pnpm 11.14.0). `install-commands.test.ts`: регрессия — пир без диапазона в
команде README/getting started; контроль — тест находит ровно один блок с `pnpm add`.

**Прогон 2** (оркестратор): свежий субагент Sonnet, новый тарбол — зелёная сборка, три правки в
`dist/`; единственный новый пробел (`images public-init` после правки `images.rights`) закрыт
правкой getting started, разбор — в логе. После неё `pnpm check` (230 файлов, 3008 тестов),
`pnpm build` (124 страницы), `check:local-paths`, `check:identity` — зелёные; `demo:packed` не
перезапускался после правки getting started (только текст документации).

**После ревью 1** (оркестратор, 2026-12-10): правки P из Review Triage Log внесены реализатором;
`pnpm check` (230 файлов, 3010 тестов), `pnpm build` (124 страницы), `pnpm demo:packed` — exit 0.
Новая проба в `demo:packed`: до `approve-builds` реальный `pnpm exec astrum-scena --help` обязан
упасть с `ERR_PNPM_IGNORED_BUILDS` — регрессия: вернуть в `runPnpm` унаследованное окружение
(с `pnpm_config_verify_deps_before_run`) — проба проходит и сценарий падает с её именем;
положительный контроль — реализатор воспроизвёл exit 1 с `[ERR_PNPM_IGNORED_BUILDS]` в чистой папке.
Фикстуры `assertInitSiteEdits`: `title`, `canonical`, `alpha` (`#2ec4b600`), `class`
(`site-footer__copyright-x`) — каждая красная со своим именем правки.
