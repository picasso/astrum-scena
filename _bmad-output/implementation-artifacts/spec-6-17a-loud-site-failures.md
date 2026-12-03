---
title: 'Сайт падает громко'
type: 'feature'
created: '2026-12-02'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: 'b3cf84f2085b7654b83849acf35d2e11466b2f56'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** интеграция молча перезаписывает `site`, `i18n` и `vite.build.assetsInlineLimit` из
`astro.config` сайта. Запрет inline-модульных скриптов проверяет только сборка упакованного демо, а не
сборка сайта: `<script type="module" is:inline>` в точке замены или MDX ломает CSP после навигации
ClientRouter при зелёной сборке. Обёртки `functions/api/` контактного обработчика сайт копирует из README;
без них сайт собирается, но форма отвечает ошибкой.

**Approach:** ядро проверяет всё это само. `astro:config:setup` падает на `site`/`i18n` из `astro.config`
и не теряет `assetsInlineLimit` сайта. `astro:build:done` ядра падает на inline-модульном скрипте и
называет страницу. `astrum-scena install` пишет обёртки так же, как конфиги пресетов. Каждую проверку
подтверждает негативный сценарий упакованного демо. Это часть 6.17a истории 6.17 (критерии 1, 2, 10, 11).

## Boundaries & Constraints

**Always:**
- Сообщение об `site` называет поле `origin` в `site.yaml`, а сообщение об `i18n` — `content.locales`
  (первая локаль — локаль по умолчанию). Оба сообщения говорят, что поле надо убрать из `astro.config`.
  Если заданы оба поля, ошибка одна и называет оба.
- `assetsInlineLimit` сайта (число или функция) управляет всеми ассетами, кроме скриптов
  (`.js`/`.mjs`) и шрифтов (`.woff2`, `.woff`, `.ttf`, `.otf`, `.eot`): они остаются файлами всегда,
  потому что CSP запрещает встроенные (`script-src`, `font-src 'self'`). Решение владельца 2026-12-02
  после ревью (находка B8). Без значения сайта поведение прежнее (`keepScriptsExternal`).
- Хук сборки проверяет каждую собранную `.html` в `dir` той же `inlineModuleScriptCount`. Ошибка
  перечисляет все такие страницы путями относительно `dir`, отсортированными, и объясняет причину (CSP
  после ClientRouter).
- Обёртки — две новые записи `PRESET_CONFIGS` (`functions/api/contact.ts`, `functions/api/_middleware.ts`),
  у которых `entry` — `contact`. Отсутствующую обёртку `install` пишет. Существующую не трогает и
  предупреждает, если она не импортирует `<pkg>/contact`. Это та же модель, что у конфигов. Второй запуск
  ничего не пишет.
- README «Contact form», файлы демо `demo/functions/api/*.ts` и тексты `PRESET_CONFIGS` совпадают
  побайтно; это проверяет тест.
- Запись `UPGRADING.md` под `[Unreleased]` в формате файла: `site` или `i18n` удаляются из
  `astro.config`, потому что сборка и раньше брала значения из `site.yaml` (поля `origin`,
  `content.locales`); с примером до/после и проверкой `astro build`. Решение владельца 2026-12-02
  после ревью (находка B2).

**Never:**
- Не поднимать версии ядра и репо и не открывать секцию `[0.6.17]`: это делает выпуск ветки после 6.17d.
- Не трогать критерии 6.17b–d (CSP e2e, unlisted, тема, `color-literals`, `code-comments`, digest).
- Не проверять скрипты в `astro dev`: только в сборке.
- Не менять исходный сайт.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Конфиг чист | `astro.config` без `site`/`i18n` | `site` и `i18n` из `site.yaml`, как сейчас | N/A |
| `site` задан | `defineConfig({ site: 'https://x' })` | падение до компиляции | сообщение называет `origin` в `site.yaml` |
| `i18n` задан | `i18n: { locales, defaultLocale }` | падение | сообщение называет `content.locales` |
| Лимит-число | `vite.build.assetsInlineLimit: 8192` | ассет < 8192 инлайнится, `.js` и шрифт — нет | N/A |
| Лимит-функция | функция сайта | её ответ для прочих; `false` для скриптов и шрифтов | N/A |
| Inline-модуль | точка замены с `<script type="module" is:inline>` | сборка падает, все страницы перечислены | путь относительно `dist` |
| Обёрток нет | `functions/api/` пуст | `install` пишет обе, второй запуск — `0 written` | N/A |
| Своя обёртка | `contact.ts` без `<pkg>/contact` | файл сохранён | `install WARN`, код выхода 0 |

</frozen-after-approval>

## Code Map

- `packages/core/src/index.ts:180-291` -- хук `astro:config:setup`: `updateConfig` с `site: origin`
  (стр. 212), `i18n` (219-228), `vite.build.assetsInlineLimit: keepScriptsExternal` (282). Значения
  сайта лежат в аргументе `config` (`config.site`, `config.i18n`, `config.vite?.build?.assetsInlineLimit`).
  Проверку `site`/`i18n` поставить первой, до чтения `site.yaml`.
- `packages/core/src/lib/site-files.ts` -- `keepScriptsExternal` (36-37) и `siteFiles` с
  `astro:build:done` (69-90). `builtScriptHashes` уже читает каждую страницу: проверку inline-модулей
  встроить в тот же обход и запускать до `writeHeaders`.
- `packages/core/src/lib/security-headers.ts:100` -- `inlineModuleScriptCount`; использовать как есть.
- `packages/core/src/index.test.ts:60-71` -- `setUp(root)` передаёт хуку `config: { root }`. Расширить
  его необязательными полями конфига для тестов.
- `packages/core/src/lib/site-files.test.ts` -- тесты `siteFiles` (хук на `astro:build:done`, стр. 55);
  здесь тесты хука сборки и составного лимита.
- `packages/core/src/cli/install/configs.ts` -- `PresetConfig`, `PRESET_CONFIGS`, `planConfigs`. Файл
  `foreign`: текст без `${packageName}/${entry}`. Комментарий в начале файла обобщить на обёртки.
- `packages/core/src/cli/install/commands/install.ts` -- пишет `plan.action === 'write'`. Каталог
  `functions/api` может отсутствовать: нужен `mkdirSync(..., { recursive: true })`. Сообщение
  `install WARN` сейчас говорит про «preset»; для обёрток нужна верная формулировка.
- `packages/core/src/cli/install/install-commands.test.ts` -- тесты `install`. Подсчёт `unchanged`
  (стр. 52-53 `install.ts`) учитывает `configs.length` и вырастет сам.
- `packages/core/README.md:500-535` -- раздел «Contact form» с двумя блоками кода обёрток; текст «The demo
  carries both wrappers» заменить на то, что их пишет `install`.
- `scripts/contact-readme.test.ts` -- сейчас проверяет только текст README; сюда добавить сверку
  README ↔ `PRESET_CONFIGS` ↔ `demo/functions/api`.
- `scripts/build-demo-from-pack.ts` -- `assertNoInlineModuleScripts` (558-570) и её вызов (1193)
  удалить вместе с тестом (`build-demo-from-pack.test.ts:113-135`). Образец негативного сценария —
  `assertBuildRejectsUnknownPoint` (414-438) с `buildInto` (1156). В демо есть `src/overrides/logo.astro`.
  `assertInstall` (951-970) и `INSTALLED_CONFIGS` (947). `prepareSite` копирует `functions/` демо.
- `UPGRADING.md` -- формат записи (стр. 13-31); раздел `## [Unreleased]` пуст (стр. 39).
- `_bmad-output/implementation-artifacts/deferred-work.md` -- записи ретро о `assetsInlineLimit` (стр. ~166)
  и обёртках (стр. ~170) закрываются `closed_by` этой спеки.

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/src/index.ts` -- падение на `config.site`/`config.i18n` с сообщением из Always;
  составной `assetsInlineLimit` из значения сайта -- AD-6 буквально, без молчаливой перезаписи.
- [x] `packages/core/src/lib/site-files.ts` -- функция, строящая лимит из значения сайта (рядом с
  `keepScriptsExternal`); проверка inline-модулей в `astro:build:done` -- одна точка для любого сайта.
- [x] `packages/core/src/index.test.ts`, `packages/core/src/lib/site-files.test.ts` -- юнит-тесты всех
  строк матрицы для `site`/`i18n`, лимита и хука сборки.
- [x] `packages/core/src/cli/install/configs.ts`, `commands/install.ts` (+ тест) -- записи обёрток,
  создание каталога, верный текст предупреждения, повторный запуск ничего не пишет.
- [x] `packages/core/README.md`, `scripts/contact-readme.test.ts` -- README описывает `install`; тест
  сверяет README, `PRESET_CONFIGS` и файлы демо.
- [x] `scripts/build-demo-from-pack.ts` (+ тест) -- удалить `assertNoInlineModuleScripts`. Добавить
  негативные сценарии: (1) `astro.config.mjs` с `site` и `i18n` — сборка падает с сообщением ядра;
  (2) `logo.astro` с inline-модульным скриптом — сборка падает и называет страницы; (3) удалить обе
  обёртки и запустить `install` — он пишет их байт-в-байт с исходниками демо, после чего `install` и
  сборка идут как раньше. Каждый сценарий восстанавливает файлы в `finally`.
- [x] `UPGRADING.md` -- запись под `[Unreleased]` (Always).
- [x] `deferred-work.md` → `deferred-work-history.md` -- закрыть две записи ретро; `epics.md` 6.17 --
  отметить `[x]` критерии 1, 2, 10, 11.

**Acceptance Criteria:**
- [x] Сборка с `site` или `i18n` в `astro.config` падает в `astro:config:setup` с сообщением,
      которое называет поле `site.yaml`; это проверяют юнит-тест и негативный сценарий упакованного демо.
- [x] Сборка любого сайта падает на inline-модульном скрипте и называет страницу; проверка в
      `build-demo-from-pack.ts` удалена; есть негативный сценарий упакованного демо.
- [x] `assetsInlineLimit` сайта действует на ассеты, кроме скриптов и шрифтов, которые остаются
      файлами; юнит-тест.
- [x] `install` пишет отсутствующие обёртки и не трогает существующие; README, демо и пресет совпадают
      (тест); есть негативный сценарий упакованного демо.
- [x] `pnpm check`, `pnpm build` и `pnpm demo:packed` зелёные; `pnpm test:e2e --project pages` зелёный
      на обёртках, которые записал `install`.

## Design Notes

Лимит составной, а не «падать при любом значении сайта»: сайту законно нужен свой порог для картинок и
стилей, а для скриптов и шрифтов значение ядра обязательно из-за CSP. Шрифты остаются файлами и без
значения сайта: порог Vite по умолчанию (4 КБ) встроил бы маленький шрифт так же. Если бы ядро уважало значение сайта
целиком, маленький скрипт ушёл бы inline, и сайт получил бы ошибку хука сборки с непонятной причиной.
Vite для числа сравнивает `content.length < limit`; функция сайта, вернувшая `undefined`, отдаёт
решение порогу Vite по умолчанию, как и без ядра.

Обёртки идут через `PRESET_CONFIGS`, а не через штампованные элементы skills: это код сайта, который сайт
может расширить (логирование, другой путь), и штамп с `check skills` запретил бы правку.

## Verification

**Commands:**
- `pnpm check`, `pnpm build` -- зелёные.
- `pnpm demo:packed` -- три новых негативных сценария проходят, `assertInstall` зелёный.
- `pnpm test:e2e --project pages` -- контактная форма отвечает на обёртках, записанных `install`.

**Регрессии для демонстрации (поломка → красный → откат):**
- Убрать проверку `config.site` → юнит-тест `site` и сценарий (1) красные. Позитивный контроль: сценарий
  (1) видит ненулевой код выхода и текст ядра, а не другую ошибку.
- Убрать проверку в `astro:build:done` → юнит-тест хука и сценарий (2) красные. Позитивный контроль:
  в тесте хука есть страница без скрипта, которая не попадает в список.
- Вернуть `assetsInlineLimit: keepScriptsExternal` без значения сайта → юнит-тест лимита красный.
  Позитивный контроль: тот же тест видит `false` для `.js`.
- Убрать записи обёрток из `PRESET_CONFIGS` → тест `install` и сценарий (3) красные. Позитивный контроль:
  сценарий (3) сначала проверяет, что файлов нет.

**Демонстрация (2026-12-02, `pnpm vitest run <файлы>`, каждая правка откатана):**
- `config.site === undefined` → `true`: красные «fails on the site's own site…» и «names both fields
  in one error» (2 из 41, `index.test.ts`).
- Удалён вызов `assertNoInlineModuleScripts(pages)` в `astro:build:done`: красный «fails on an inline
  module script…» (`site-files.test.ts`).
- `withScriptsExternal(undefined)` вместо значения сайта: красный «applies the site's
  assetsInlineLimit…» (`index.test.ts`).
- Удалены обе записи обёрток из `PRESET_CONFIGS`: красные тест README и два теста `install` (3 из 24).
- Сценарии упакованного демо целиком не ломались: каждая поломка — отдельная полная сборка из tarball
  (минуты). Вместо этого красную ветку каждого сценария проверяют его юнит-тесты с подставной сборкой
  (`build-demo-from-pack.test.ts`). Реальный прогон упакованного демо внутри
  `pnpm test:e2e --project pages` (20 passed) показал, что все три сценария получили от настоящей сборки
  ожидаемые ошибки ядра. После откатов пять затронутых тестовых файлов зелёные (162 passed).

## Implementation Notes

- Обёртки: в `PresetConfig` добавлено поле `kind: 'preset' | 'wrapper'`, чтобы предупреждение
  `install` называло обёртку верно. Кандидаты — `.ts` и `.js`, расширения, из которых Pages берёт
  Function.
- Сценарий (2) берёт ожидаемые страницы из чистой сборки по метке логотипа демо (`class="demo-mark`):
  две главные страницы логотип не рендерят. Первый прогон, требовавший все страницы, упал.
- Изменение поставляемых файлов ядра без новой версии: `check:api-breaking` и `release:check` на ветке
  красные до выпуска после 6.17d, как задумано.
- Путь страницы в ошибке хука сборки — с разделителем ОС.
- Проверки: `pnpm check` зелёный (2800 тестов), `pnpm build` зелёный (не перезапускался после правок в
  `scripts/` и комментарии `install.ts`), `pnpm test:e2e --project pages` — 20 passed.

## Spec Change Log

- 2026-12-02, цикл 1, находка B8 (intent_gap): лимит сайта мог встроить шрифт как `data:`, а CSP
  разрешает `font-src 'self'`. Владелец решил держать шрифты файлами, как скрипты; изменены пункт
  Always о лимите и две строки матрицы. Избегаемое состояние: шрифт, встроенный в CSS и
  заблокированный CSP. KEEP: весь остальной код 6.17a; переделывается только `withScriptsExternal`
  и его тесты.
- 2026-12-02, цикл 1, находка B2: владелец заменил в Always «переносятся в `site.yaml`» на
  «удаляются из `astro.config`», как уже сказано в записи `UPGRADING.md`.

## Review Triage Log

Цикл 1 (Codex: blind — B, edge — E, verification-gap — V).

| # | Находка | Вердикт | Обоснование | Маршрут |
|---|---------|---------|-------------|---------|
| B8 | Лимит сайта может встроить шрифт как `data:`, а CSP разрешает `font-src 'self'` | medium | `security-headers.ts:143` — `font-src` только `'self'`; тест `site-files.test.ts:71` ожидает встраивания `.woff2`; правило «все ассеты, кроме `.js`/`.mjs`» стоит в замороженном Always | intent_gap |
| B10, E5 | Хук сборки читает все страницы через `Promise.all` и держит весь HTML в памяти | medium | `site-files.ts:64-68`: раньше чтение шло по одной странице без хранения; тысячи страниц одновременно открывают тысячи файлов (EMFILE) и держат весь HTML | patch |
| B1 | `UPGRADING.md` молчит о новом падении на inline-модульных скриптах | medium | сайт с таким скриптом раньше собирался, теперь падает; в `[Unreleased]` только запись о `site`/`i18n` | patch |
| B2 | `UPGRADING.md` советует переносить значения из `astro.config` в `site.yaml` и не перезапускать конвейер | medium | интеграция уже перезаписывала оба поля значениями `site.yaml` (`index.ts`, `updateConfig`), значит перенос меняет то, что сборка использовала; верный шаг — просто удалить поля | patch |
| E11 | `i18n` из `astro.config` объединялся с полями ядра, поля `fallback`/`domains` сохранялись | low | `updateConfig` Astro сливает объекты; у ядра нет полей `site.yaml` для них, запись `UPGRADING.md` должна это сказать | patch |
| B3, E1, E10, V-o1 | Кандидаты обёрток — только `.ts`/`.js`; Pages берёт и `.mjs`/`.tsx`/`.jsx`, а `contact/index.*` — тот же маршрут | low | `configs.ts:26`; исправление — расширить список кандидатов, без новых веток | patch |
| V1 | Нет теста, где одна обёртка есть, а другой нет | low | тесты `install-commands.test.ts:211,230` начинают с обеих отсутствующих или обеих присутствующих | patch |
| V2 | Тест функции лимита не проверяет, что сайт получает байты ассета | low | обе функции в тестах решают по имени файла (`site-files.test.ts:76`, `index.test.ts:429`) | patch |
| V3 | Хук не проверен на странице вне `index.html` (`build.format: 'file'`) | low | обе страницы теста — `index.html` (`site-files.test.ts:157`) | patch |
| B12, E8 | Второй `install` в сценарии (3) проверяется только по сводке `0 written` | low | `build-demo-from-pack.ts:1212-1221` сверяет байты только после первого запуска; сверка после второго — прямая правка | patch |
| E7 | Сценарий (2) ищет страницу как префикс строки вывода | low | `build-demo-from-pack.ts:1010` — `includes('\n  ' + page)`; разбор списка в множество — прямая правка | patch |
| B4, E4 | Упоминание `<pkg>/contact` в комментарии гасит предупреждение | low | отклонено: модель та же, что у конфигов (`planConfigs`, `text.includes`); исправление требует разбора импортов, а случай — комментарий с этим путём в собственной обёртке единственного автора | reject |
| B5, E3 | `functions` или `functions/api` — обычный файл: `install` падает после записи других файлов | low | отклонено: исправление — новая предварительная проверка путей; такой файл в корне сайта на Pages не встречается (каталог `functions/` зарезервирован Pages) | reject |
| B6, E2 | Обёртку создали между планом и записью, или путь — висячая ссылка | low | отклонено: план и запись идут в одном синхронном процессе `install` (`install.ts:47-52`) без ожиданий между ними; исправление добавляет обработку `EEXIST` | reject |
| B7, V-o2 | Числовой лимит в функции обходит проверку Git LFS указателей Vite | low | отклонено: в репозитории нет `.gitattributes`, ассеты сайта не хранятся в LFS; исправление добавляет копию внутренней проверки Vite | reject |
| B9 | Astro хеширует числовой лимит для инкрементальной сборки, функцию — нет | maybe-false | отклонено: если верно — low; ядро и раньше передавало функцию (`keepScriptsExternal`), так что хеш уже не видел лимит; проверить — прогнать две сборки с разными числами при включённом кеше Astro | reject |
| B11 | Тест лимита проверяет колбэк из подставного `updateConfig`, а не реальную сборку | low | отклонено: тот же путь `updateConfig` уже нёс `keepScriptsExternal`, и реальная сборка упакованного демо держала скрипты файлами (хук сборки зелёный на 114 страницах) | reject |
| E6 | Интеграция, чей `astro:build:done` идёт позже, может изменить HTML после проверки | low | отклонено: тонкий сайт подключает одну интеграцию (`demo/astro.config.mjs`), хеши CSP уже строились в этом же хуке до 6.17a; исправление — перестройка порядка хуков | reject |
