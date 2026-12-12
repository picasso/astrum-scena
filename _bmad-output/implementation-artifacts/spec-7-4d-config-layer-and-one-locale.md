---
title: 'Слой конфига без fs, одно соглашение фикстур, сайт на одном языке не-en'
type: 'refactor'
created: '2026-12-12'
status: 'done'
baseline_commit: '22b3446393232bb0489d1308da73e126a203e191'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

Objective (история 7.4, часть d — критерий 3; критерии 9 и 11 отделены в 7.4e, ядро `0.7.4` выпускает 7.4e):

- Delivery context: владелец ядра перед переводом первого сайта (9.3).
- Primary outcome: записи `deferred-work.md` о слое конфига, фикстурах и одноязычной сборке закрыты.

**Problem:** импорт `siteSchema` тянет `node:fs` через `modules/registry.ts` и `modules/courses/manifest.ts`;
у фикстур тестов ядра четыре соглашения, и `files` исключает каждое отдельно; сборка из тарбола проверяет
одну локаль только для `en`, а сайт с локалью без словаря ядра (`de`) не собирается вовсе — `languageKey`
бросает на `language.de`, которого нет у ядра и которое сайт не может дать.

**Approach:** чистые части модулей отделить от чтения ФС; фикстуры свести к `__fixtures__/`; имя языка
без ключа ядра сайт пишет в своём словаре; одноязычный вариант сборки из тарбола — `de`, собранный из
`ru`-контента демо.

**Решения владельца (2026-12-12):**
1. Имя языка, для которого у ядра нет ключа, сайт даёт ключом `language.<код>` в словаре каждой своей
   локали (не `Intl.DisplayNames`); схема словаря сайта допускает `language.<код>` только для кодов
   `content.locales`; не хватает — ошибка называет ключ и локаль.
2. Одноязычный вариант `demo:packed` — `de` из `ru`-контента вместо нынешнего `en`; отдельной сборки `en`
   не добавлять.

## Boundaries & Constraints

**Always:** CLI, `collections.ts`, гейты и `scripts/` читают конфиг с диска как прежде. Каждый инвариант
охраняется проверкой в `pnpm check` или CI. Изменения поставляемых файлов идут в `[Unreleased]`
`CHANGELOG.md`; версию ядра не менять — её ставит 7.4e.

**Never:** не трогать dev-перезапуск, виртуальные модули конфига и `startSiteDev` (это 7.4e); не менять
исходный сайт; не подавлять ошибки lint/типов; не оставлять в `files` больше одного правила для фикстур.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Сайт только на `de` | `locales: [de]`, `catalog.de`, `de.yaml` со всеми ключами ядра и `language.de` | сборка проходит; шапка, полноэкранный режим и `rights` пишут имя языка из словаря сайта | — |
| Нет имени языка | `de.yaml` без `language.de` | — | `i18n (de): missing keys: language.de` |
| Сайт `ru`+`de` | `ru.yaml` без `language.de` | — | `i18n (ru): missing keys: language.de` |
| Чужой код | `language.fr` в словаре сайта без `fr` в `content.locales` | — | ошибка схемы словаря с путём файла |
| Ключ ядра | `language.en` в словаре сайта | переопределяет текст ядра, как сегодня | — |
| Импорт схемы без Node | бандл `config/site-schema.ts`, платформа `neutral` | собирается без node-встроенных модулей | `node:*` в цепочке валит тест |

</frozen-after-approval>

## Code Map

- `packages/core/src/modules/registry.ts:1-2,125-145` -- `hasFiles`, `disabledModuleContentErrors` читают ФС;
  вынести в отдельный файл модулей (например `modules/content-files.ts`), переписать их вызовы
  (`index.ts`, CLI). Чистые экспорты (`MODULES`, `MODULE_IDS`, `enabledModules`, `dependencyIssues`,
  `disabledMenuSegmentIssues`, …) остаются в registry.
- `packages/core/src/modules/courses/manifest.ts:1,4,26` -- `pagesDir: path.join(CORE_SRC, …)` тянет
  `node:path` и `integration-parts.ts` (у него `node:fs`); манифест хранит путь без node, абсолютный
  достраивает интеграция (`integration-parts.ts`/`index.ts`, где `pagesDir` читается).
- `packages/core/src/config/site-schema.ts:3-9` -- импортёр registry; `config/lock.ts` читает ФС законно и
  остаётся как есть.
- Гард: тест рядом со схемой бандлит `config/site-schema.ts` esbuild с `platform: 'neutral'` (esbuild
  уже в зависимостях через Vite) и падает на любом node-встроенном модуле. Позитивный контроль: тот же
  бандл `config/lock.ts` падает.
- Фикстуры в `packages/core/src`: `config/__fixtures__/`, `config/fixtures/` (`site-files.ts`
  импортирует ещё `scripts/build-demo-from-pack.ts:33`), `lib/images/__fixtures__/`,
  `lib/content/__fixtures__/`, `components/test-fixtures/`, `components/content/test-fixtures/`, файлы
  `test-fixtures.ts` в `cli/`, `modules/`, `cli/images/`, `lib/blocks/wrap-around/`, `lib/blocks/gallery/`
  -- всё в `__fixtures__/` своей папки (`test-fixtures.ts` → `__fixtures__/index.ts`); импорты переписать
  (`git mv`, чтобы история файлов сохранилась). `packages/core/.astro/fixture-sites` — генерируемое, не
  трогать.
- `packages/core/package.json` `files` -- вместо `__fixtures__`, `test-fixtures`, `test-fixtures.ts`,
  `config/fixtures` одно `!src/**/__fixtures__`; копия глобов `scripts/check-api-breaking.test.ts:74-75` —
  синхронно. Гард: тест в `scripts/` — ни один путь `packages/core/src` с `fixture` в имени не лежит вне
  `__fixtures__/`, и в `files` ровно одно правило с `fixture`.
- `packages/core/src/i18n/dictionaries.ts:37-49` `isCoreUIKey`/`languageKey`, `:93-109`
  `siteDictionarySchemaFor` (strictObject по `uiKeys`), `:159-174` `mergeDictionaries` (ошибка missing
  keys), `:200+` `loadDictionaries` -- ключ `language.<код>` для каждого кода `content.locales` входит в
  обязательные ключи локали (у кодов с ключом ядра — как сегодня); схема словаря принимает
  `language.<код>` для локалей сайта. `languageKey` отдаёт ключ для любой локали сайта.
- `packages/core/src/i18n/ui.ts:37-39` `languageName`; вызовы `components/site-header.astro:123`,
  `layouts/fullscreen.astro:36`, `pages/rights.astro:45`, `components/language-switcher.astro:22`.
- Снимок API (`i18n`-поверхность, `pnpm api:snapshot` или как его пишет `scripts/`), генерируемая
  документация словаря (`packages/core/docs/reference/`), страница docs о словарях сайта -- новое правило
  `language.<код>`; `check:api-breaking` должен считать это совместимым для сайтов на `en`/`ru`.
- `scripts/build-demo-from-pack.ts:981-1048` `withOneLocale`/`assertOneLocaleBuild`, `:2268-2273` шаг
  `one-locale-dist`; тесты `scripts/build-demo-from-pack.test.ts:1163-1297`. Вариант `de`: `*.ru.md(x)` →
  `*.de.md(x)`, остальные локализованные файлы удаляются; ключ `ru` в локализованных YAML и в конфиге →
  `de`; `content: { locales: [de], referenceLocale: de, catalog: { de: <как ru> } }`; `src/i18n/de.yaml` =
  словарь ядра `ru` + модули + `ru.yaml` демо + `language.de` (ключи черновиков `site-*` берутся из
  `ru.yaml` демо). Восстановление в `finally` как сейчас. `assertOneLocaleBuild` проверяет страницы `de`,
  отсутствие `en/`/`ru/` и `hreflang`, текст `language.de` на странице `rights`.
- `_bmad-output/implementation-artifacts/deferred-work.md:51-62` (две записи ретро эпика 6: fs и
  фикстуры; запись об одноязычном варианте) и `:112-115` (запись 7.4b про `de`) -- `closed_by`, перенос в
  `deferred-work-history.md`.
- `_bmad-output/planning-artifacts/epics.md` история 7.4 -- отметить критерий 3 и закрытые 7.4a/7.4b
  критерии 1, 2, 7, 8, 10.

## Tasks & Acceptance

**Execution:**
- [x] `modules/registry.ts`, новый файл ФС-проверок, `modules/courses/manifest.ts`, их вызовы + тест-гард бандла -- `siteSchema` без node.
- [x] Фикстуры → `__fixtures__/`, импорты, `package.json` `files`, `scripts/check-api-breaking.test.ts`, тест-гард -- одно соглашение.
- [x] `i18n/dictionaries.ts`, `i18n/ui.ts` + `dictionaries.test.ts`, `ui.test.ts`, рендер-тест `rights`/шапки для сайта на `de` -- строки матрицы.
- [x] Снимок API, генерируемая документация, страница docs о словарях -- правило `language.<код>`.
- [x] `scripts/build-demo-from-pack.ts` + тест -- одноязычный вариант `de` из `ru`.
- [x] `CHANGELOG.md` `[Unreleased]`, `epics.md`, `deferred-work.md` → `deferred-work-history.md`.

**Acceptance Criteria:**
- [x] Бандл `config/site-schema.ts` для платформы `neutral` не содержит node-встроенных модулей; тест в `pnpm check` падает при их появлении.
- [x] Все фикстуры тестов ядра лежат в `__fixtures__/`, `files` исключает их одним правилом, и тарбол ядра (`pnpm pack`) не содержит фикстур; тест падает на фикстуре вне `__fixtures__/` или втором правиле.
- [x] `pnpm demo:packed` собирает демо из тарбола на одной локали `de`, у которой нет словаря ядра, и проверяет её страницы, имя языка из словаря сайта, отсутствие других локалей и `hreflang`.
- [x] `check:api-breaking` проходит на этом изменении для сайтов на `en`/`ru` без нового раздела `UPGRADING.md`.
- [x] `pnpm check`, `pnpm build`, `pnpm demo:packed` зелёные.

## Implementation Notes

- Слой конфига: `disabledModuleContentErrors` и `hasFiles` — в `modules/content-files.ts` (вызовы в `index.ts`
  и `check-content.ts`); `pagesDir` модуля ядра — `'modules/courses/pages'` относительно `src/` ядра,
  абсолютный путь даёт `modulePagesDir` (`integration-parts.ts`, `path.resolve`, поэтому абсолютный путь
  черновика проходит как есть). Бандл выявил третий импорт `node:path` — `config/images-schema.ts`
  (`path.isAbsolute` пути водяного знака); он заменён `config/posix-path.ts` с тем же текстом проверки
  `(value) => !path.isAbsolute(value)`, поэтому дайджест в снимке API не изменился (иначе
  `check:api-breaking` счёл бы это breaking). Семантика — POSIX, как у `node:path` на macOS/Linux.
- Фикстуры: восемь мест перенесены `git mv`; `test-fixtures.ts` → `__fixtures__/index.ts` с поправкой
  относительных импортов. Кроме `files` и `check-api-breaking.test.ts`, единое правило записано в
  `@source not` (`styles/global.css`) и его тест, `TAXONOMY_EXEMPT` (`eslint.config.mjs`),
  `UNSHIPPED` (`scripts/lib/api-surface.ts`), `FIXTURE_DIR` (`check-taxonomy-readers.ts`) и тесты
  `eslint-config`, `upgrading`, `build-demo-from-pack`. Папки `__fixtures__` с `.ts` потребовали
  `ignoreWords: ['__fixtures__']` у `check-file/folder-naming-convention`.
- Словари: `LanguageKey` вне `UIKey`; `Dictionary` гарантирует `UIKey`, а `language.<код>` — частично, поэтому
  `languageName` бросает на коде вне `content.locales`. Обязательность `language.<код>` добавляется в
  `loadDictionaries`, не в `mergeDictionaries`: `draftTranslations` использует `mergeDictionaries` для
  ключей одного черновика. Снимок API описывает правило свойством `language.<code>` схемы словаря
  (плейсхолдер, как `<dimension>`); в список `i18n` оно не входит, поэтому `check:api-breaking`
  считает изменение `[compatible]`. Тест черновика с локалью `fr` (`drafts.test.ts`) получил
  `language.fr` по новому правилу.
- `demo:packed`: ключей `site-*` в `ru.yaml` демо нет — они в словаре `ru` манифеста черновика, поэтому
  `de.yaml` строится из `coreDictionaries` включённых модулей и черновиков (`ru`) под `ru.yaml` демо;
  черновики `withOneLocale` получает аргументом (загрузка асинхронная). Русские документы становятся
  опорными немецкими: к их frontmatter добавляются поля английского опорного (`publishedAt`, `coverId`
  — Tier-1), снимается `translatedFromDigest`. Исходная локаль берётся из конфига демо
  (`translationLocale`): литерал `ru` в скриптах запрещён lint-правилом локалей. Тарбол дополнительно
  проверяется на тесты и фикстуры (`packedFixtures` в `assertPackageExports`).

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind, edge, verification-gap), 2026-12-12.

| # | Слой | Находка | Вердикт | Основание | Маршрут |
|---|------|---------|---------|-----------|---------|
| 1 | blind, vgap | `e2e/security-headers.spec.ts:59` передаёт относительный `module.pagesDir` в `coreRoutes` — ENOENT при сборе спеков | high | строка 59 читает `coreRoutes(module.pagesDir)`, а манифест теперь хранит `'modules/courses/pages'` (`courses/manifest.ts:23`); `coreRoutes` делает `readdirSync` от cwd | patch |
| 2 | blind, edge | в diff нет регенерированных `i18n.md` и `site-files.md` | false | исключены из diff ревью намеренно; в дереве `M packages/core/docs/reference/i18n.md` и `site-files.md` (`git status`), `check:api-docs` в `pnpm check` зелёный | reject |
| 3 | blind, edge | словарь сайта на одном `de` принимает `language.en`/`language.ru`, а `customization.md` пишет, что `language.<code>` вне `content.locales` — неизвестный ключ | low | `siteDictionarySchemaFor` включает все `UI_KEYS` ядра (`dictionaries.ts:~103`), поэтому ключи ядра принимаются всегда; правка — уточнить фразу документации | patch |
| 4 | blind | снимок API пишет буквальное свойство `language.<code>` вместо шаблона | false | плейсхолдер в имени свойства — принятое соглашение снимка: `src/content/config/<dimension>.yaml` и `<dimension>` в `api-snapshot/site-files.json:6202-6206`; снимок описывает поверхность, а не валидирует словари | reject |
| 5 | blind | пример `de` в `UPGRADING.md` (раздел `notFound.*`) после правки не даёт `language.de`, и сборка по нему упадёт | medium | `UPGRADING.md:89-100` «After» перечисляет только `notFound.*`; `loadDictionaries` требует `language.de` для `de` | patch |
| 6 | blind | `asReferenceDocument` переносит в немецкий документ весь frontmatter английского, включая `excerpt` | low | верно для `after-the-shoot` (у `.en` есть `excerpt`); затрагивает только текст проверочной сборки, ни одна проверка `assertOneLocaleBuild` не читает выдержку; правка — список опорных полей | reject |
| 7 | blind, edge | регулярка frontmatter не принимает CRLF | low | файлы демо форматирует Prettier (`pnpm check`, `format`) с умолчанием `endOfLine: lf`; правка — второй парсер | reject |
| 8 | blind, vgap | одноязычная сборка не проверяет страницу черновика `/de/site-gear/` | medium | `expectedDemoPages` не включает маршрутов черновиков (`build-demo-from-pack.ts:130`); `assertDraftPages` зовётся только для обычного демо | patch |
| 9 | blind | `/status/` одноязычной сборки не проверяется на языковые метки | low | языковые метки `/status/` на одном языке проверяют `site-status.test.ts` (одноязычные кейсы); это изменение `/status/` не трогает; правка — новая проверка вне изменения | reject |
| 10 | blind, edge | `.spec.ts` не исключается из `files` и `packedFixtures` | low | в `packages/core/src` нет ни одного `*.spec.*` (`find`), соглашение тестов ядра — `.test.ts`; правка расширяет `files` | reject |
| 11 | blind, edge | `posix-path.isAbsolute` пропускает пути Windows (`C:\`, UNC) | low | ядро работает на macOS владельца и Linux CI, где `node:path` давал то же; изменение текста проверки меняет её отпечаток в снимке API и делает правку ломающей (Implementation Notes) | reject |
| 12 | edge | перевод и опорный документ с разными расширениями `.md`/`.mdx` | low | в демо пары документов делят расширение (`demo/src/content/articles`); правка — поиск по двум расширениям | reject |
| 13 | edge | у демо без `src/i18n` запись словаря падает ENOENT | false | `withOneLocale` вызывается только для демо, где есть `demo/src/i18n/en.yaml` и `ru.yaml` | reject |
| 14 | edge | существующий `.de.md` будет удалён при очистке | false | в демо нет ни одного файла `de` (исследование 7.4d); `withOneLocale` зовётся только для демо | reject |
| 15 | edge | `HREFLANG` в верхнем регистре или с пробелом пропускается | low | регулярка старше 7.4d; Astro пишет атрибуты строчными без пробелов; правка — защита от гипотетического вывода | reject |
| 16 | edge | `Deutsch` в другом месте страницы `rights` маскирует неверный заголовок | low | на странице `rights` одноязычной сборки `Deutsch` выводит только заголовок языка (`rights.astro:45`); правка — разбор HTML | reject |
| 17 | edge | неожиданный каталог `fr/` не ловится | low | сборка идёт с `content.locales: [de]`, маршруты другой локали ядро не создаёт; правка — проверка невозможного состояния | reject |
| 18 | edge | `check:api-breaking` падает на этом изменении | false | падает только «core change without a core release», `language.<code>` — `[compatible]` (Verification); версию ставит 7.4e по Boundaries спека | reject |
| 19 | vgap | рендер-тест `ru`+`de` находит `Немецкий` в меню-оверлее и не видит, что пишет сам `.lang-switch` | medium | `shell.test.ts` ищет текст по всему HTML; `menu-overlay.astro:89` даёт его независимо от `language-switcher.astro:22` | patch |

## Verification

**Commands:**
- `pnpm check` -- expected: зелёный, включая оба новых гарда.
- `pnpm build` -- expected: зелёный.
- `pnpm demo:packed` -- expected: зелёный, шаг `one-locale-dist` собирает `de`.

Для каждой новой проверки здесь при реализации записываются регрессия, которую она ловит, её позитивный
контроль и одна демонстрация падения на сломанном коде.

- `config/site-schema-bundle.test.ts` — ловит node-встроенный модуль в графе `site-schema.ts`; позитивный
  контроль — бандл `lock.ts` содержит `node:fs <- lock.ts`; демонстрация — `import 'node:fs'` в
  `modules/registry.ts` дал `expected [ 'node:fs <- ../modules/registry.ts' ] to deeply equal []`.
- `scripts/core-fixtures.test.ts` — ловит фикстуру вне `__fixtures__/` и второе правило `files` с
  `fixture`; позитивный контроль — кейсы `strayFixtures`/`fixtureRules` на старых соглашениях и проверка,
  что реальные фикстуры не отгружаются по `isShippedBy`; демонстрация — `src/lib/foo-fixture.ts` дал
  `expected [ 'src/lib/foo-fixture.ts' ] to deeply equal []`.
- `packedFixtures` (`demo:packed`) — ловит тест или `__fixtures__` в установленном тарболе; позитивный
  контроль и демонстрация — тест `packedFixtures` на каталоге с `b.test.ts` и `__fixtures__/`.
- `assertOneLocaleBuild` для `de` — ловит недостающую страницу `de`, каталог `en/`/`ru/`, `hreflang`,
  метрику переводов и отсутствие `Deutsch` на `/rights/`; позитивный контроль — пустые страницы с
  `<h2>Deutsch</h2>` проходят; демонстрация — `<h2>language.de</h2>` дал
  `rights/index.html does not name the language "Deutsch"`.
- Строки матрицы словарей — `dictionaries.test.ts` (`a site locale without a core dictionary`),
  `shell.test.ts` (`a site with a locale the core has no text for`).

Прогоны 2026-12-12: `pnpm check` — зелёный (3227 тестов); `pnpm build` — зелёный; `pnpm demo:packed` —
зелёный, шаг `one-locale-dist` собрал `de`. `pnpm check:api-breaking` — `language.<code>` `[compatible]`,
новых breaking нет; гейт падает только на прежнем «core change without a core release» (версию `0.7.4`
ставит 7.4e).

После правок ревью (проход 1), 2026-12-12: `pnpm check` — зелёный (3228 тестов); `pnpm build` — зелёный;
`pnpm test:e2e` — зелёный (793), его сборка упакованного демо прошла все шаги `demo:packed`, включая
`one-locale-dist` на `de` со страницей черновика `/de/site-gear/`.
