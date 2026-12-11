---
title: 'Публичный API страницы черновика и черновик демо'
type: 'feature'
created: '2026-12-10'
status: 'done'
route: 'dispatch'
baseline_commit: '492a1a8ce8aaeefcaa2fa0f4098a728325be76b3'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-7-2a-site-drafts.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Черновик (7.2a) подключается ядром, но нарисовать его страницу в оболочке сайта можно
только глубокими импортами (`layouts/base.astro`, `i18n/ui.ts`, `config/site.ts`), которые запрещает
ESLint-пресет сайта; в демо черновика нет, а правка только схемы коллекции в `draft.ts` может оставить
в кеше content layer записи, разобранные старой схемой.

**Approach:** Новая точка входа `@picasso-ai/astrum-scena/draft` (исходник, компилирует Vite) даёт
странице черновика оболочку с мета, пути по локалям, перевод ключей черновика, его настройку
`drafts.<id>` и типизированные записи его коллекций. Коллекции черновика читаются загрузчиком, который
сбрасывает свой кеш при изменении файлов черновика. Демо получает черновик `site-gear` только на
публичном API, с e2e и сборкой из `pnpm pack`.

Закрывает критерии 3, 6 и 7 истории 7.2 (deferred-work: spec-7-2a-site-drafts.md, обе записи).

Решение владельца (2026-12-10): черновик демо без пункта меню — страница открывается по адресу,
визуальные эталоны не меняются.

## Boundaries & Constraints

**Always:**
- Страница черновика импортирует только `@picasso-ai/astrum-scena/draft` и свой `draft.ts`; манифест —
  только `.` и `astro/zod` (как в 7.2a).
- Контракт `./draft` — рукописный `src/draft/index.d.ts` (`types`), реализация — `src/draft/index.ts`
  (`default`), как у `./mdx`: снапшот видит явные типы, а не текст внутренних объявлений.
- Типы выводятся из манифеста: ключи `t` — ключи словарей черновика, настройка — `z.output` его
  `config`, записи — `z.output` схемы коллекции. `ModuleCollections` и `siteDictionarySchema` не меняются.
- Ожидания e2e берутся из контента, `site.yaml` и словарей демо-черновика, не литералами.
- Изменение совместимое: `CHANGELOG.md` `[Unreleased]`, без `UPGRADING.md`; версия ядра не меняется
  (выпуск `0.7.2` — после 7.2b).

**Never:**
- Процедура расширения, шаблон PR, гейт CI на API — это 7.2b.
- Баннер-фото, карточки, MDX и `moreDocs` на странице черновика; страница — текстовый герой и слот.
- Не трогать эталонный сайт.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Страница в оболочке | `/{locale}/site-gear/` демо | шапка, меню, подвал, `<title>`, canonical и alternates как у страниц ядра; заголовок из словаря черновика | N/A |
| Записи в порядке настройки | `drafts.site-gear.order` в `site.yaml` демо | записи коллекции в собранном HTML в этом порядке | N/A |
| Перевод от сайта | ключ `site-gear.*` в `src/i18n/<locale>.yaml` сайта | текст сайта поверх словаря черновика | N/A |
| Чужой ключ | `t('courses.title')` из страницы черновика | ошибка типа (`astro check`) | — |
| Правка только схемы | `draft.ts` меняет схему (transform), контент и `content.config.ts` те же, кеш `.astro` есть | записи разобраны новой схемой | N/A |
| Без правок | повторная сборка | кеш коллекции черновика не сбрасывается | N/A |
| Sitemap | сборка демо | оба `/{locale}/site-gear/` в sitemap | N/A |

</frozen-after-approval>

## Code Map

- `packages/core/package.json` `exports` -- добавить `./draft`: `types` `./src/draft/index.d.ts`,
  `default` `./src/draft/index.ts`; `src` уже в `files`.
- `packages/core/src/entry-points.ts` -- описание `./draft` (`check:api-docs`).
- `scripts/lib/api-surface.ts:384,455` -- `sourceOfTypes` уже читает `.d.ts` как есть; `pnpm api:snapshot`,
  `pnpm docs:reference`.
- `packages/core/src/draft/` (новое) -- `index.d.ts`, `index.ts`, `draft-page.astro`:
  - `DraftPage` -- оборачивает `layouts/base.astro`: `title`, `heading`, `description?`, `width?`;
    canonical/alternates через `buildLocaleMeta` (`lib/portfolio/page-meta.ts:25`), `footerPromo` —
    `footerPromoContext('draft:<id>')` (`footer-promo-build.ts:17`). Образец —
    `modules/courses/pages/[locale]/courses/index.astro`.
  - `draftPaths()` -- `localizedStaticPaths(site.content.locales)` (`lib/content/routes.ts:18`).
  - `draftTranslations(draft, locale)` -- словарь черновика + ключи его пространства из словаря сайта.
    `i18n/ui.ts:23` грузит словари сайта в режиме `'checked'` (без `site-*`, `dictionaries.ts:129`):
    ключи черновика читать отдельно, проверять схемой этого черновика; чужие `site-*` ключи не трогать.
  - `draftConfig(draft)` -- `site.drafts?.[id]` из lock, разобранный `draft.config`.
  - `draftEntries(draft, collection)` -- `getCollection(name)` из `astro:content`, тип записи из схемы.
- `packages/core/src/collections.ts:51-60` -- коллекции черновиков (`drafts`, :39) — через новый
  загрузчик-обёртку над `glob`: digest файлов каталога черновика вне `pages/` в `context.meta`; при
  смене — `context.store.clear()` до вызова `glob(...).load(context)`. Причина: Astro хеширует только
  текст `content.config.ts` (`astro/dist/content/utils.js:315`), а `glob` пропускает файл с тем же
  digest содержимого (`loaders/glob.js:99`). Коллекции модулей ядра не трогать.
- `packages/core/src/modules/drafts.ts:47-60` -- `draftDir`/`draftPagesDir` для digest.
- `packages/core/eslint` пресет (`src/eslint.ts`) -- `./draft` — публичная точка, глубокие импорты
  остаются запрещены; убедиться, что демо-страница проходит lint.
- `demo/src/drafts/site-gear/` (новое) -- `draft.ts` (как в `docs/drafts.md`), `pages/[locale]/site-gear/index.astro`;
  `demo/src/content/site-gear/*.yaml` (3–4 синтетических записи); `demo/site.yaml` `drafts.site-gear.order`
  (не умолчание, чтобы порядок был виден), без пункта в `menu.items`; `demo/site.lock.yaml` через `config resolve`.
- `e2e/drafts.spec.ts` (новое) по образцу `e2e/inner.spec.ts`, хелперы `e2e/content.ts`, `e2e/pages.ts`.
- `packages/core/docs/drafts.md`, `customization.md` §5 -- раздел «Its pages» с примером страницы.

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/src/draft/*`, `package.json`, `entry-points.ts` -- точка входа `./draft` и тесты
  `draftTranslations`/`draftConfig` (локаль вне словарей ядра, ключ сайта поверх, чужой `site-*` ключ).
- [x] `packages/core/src/collections.ts` (+ тест) -- загрузчик черновика со сбросом кеша.
- [x] `demo/` -- черновик `site-gear`, контент, секция, lock.
- [x] `e2e/drafts.spec.ts` -- страница в оболочке на каждой локали, записи в порядке настройки, sitemap.
- [x] Снапшот API, справочник, `docs/drafts.md`, `customization.md`, `CHANGELOG.md` `[Unreleased]`,
  `epics.md` (критерии 3, 6, 7 истории 7.2), `deferred-work.md` (две записи 7.2a → history).

**Acceptance Criteria:**
- [x] Каждая строка матрицы покрыта тестом, e2e или `astro check` демо.
- [x] Страница демо-черновика не импортирует ничего, кроме `@picasso-ai/astrum-scena/draft` и своего
  `draft.ts`; это держит ESLint-пресет сайта в `pnpm check` (глубокий импорт в ней падает).
- [x] `pnpm demo:packed` собирает черновик из tarball: страница и её sitemap есть в выводе.
- [x] Тест загрузчика: смена digest файлов черновика сбрасывает store, неизменный — нет; реальная
  сборка демо с правкой только схемы записана в Verification.
- [x] `pnpm check`, `pnpm build`, `pnpm test:e2e` зелёные; `check:api-snapshot`/`check:api-docs` видят `./draft`.

## Implementation Notes

- Контракт `src/draft/index.d.ts` в программе ядра затеняется одноимённым `index.ts` (TS резолвит
  `./index.d.ts` в `index.ts`), поэтому реализация и тест берут типы контракта самоссылкой пакета
  `@picasso-ai/astrum-scena/draft` (условие `types`); `index.test.ts` держит `typeof api` ⊂ контракта.
- `defineDraft` стал `<const Manifest extends DraftManifest>(m: Manifest) => Manifest`: без литерального
  типа манифеста ключи словарей и схемы коллекций теряются. `DraftManifest` не менялся; лишнее поле
  манифеста теперь ловит только рантайм-проверка (`strictObject`). На `main` `defineDraft` ещё нет —
  `check:api-breaking` видит добавление.
- Отклонение от карты кода: страница импортирует `draft.ts`, а тот — корень пакета, чей `dist/index.js`
  — интеграция; Vite тянул её граф в бандл сайта (сборка падала на нативном бинаре Tailwind oxide).
  Плагин `astrum-scena:draft-root` (`index.ts`) резолвит `@picasso-ai/astrum-scena` в графе Vite сайта
  в `src/draft/root.ts` (только `defineDraft`); конфиг Astro грузится вне этого графа.
- ESLint: стиль-пресет ядра (`src/eslint.ts`, поставляется) разрешает default-экспорт
  `**/src/drafts/*/draft.ts`; в корневом `eslint.config.mjs` — исключение имён папок `[locale]` страниц
  черновика (`**/src/drafts/**/pages/**/[[]*]/**`: с `*` вместо `**` minimatch 10 не матчит путь, где
  каталог маршрута назван как черновик).
- `writeSiteFiles` (фикстура) без `drafts` сохраняет секции `drafts` конфига как записаны
  (`keptDrafts`): тесты и `build-demo-from-pack.ts` переписывают lock демо, у которого теперь черновик.
  `vitest.no-brand.config.ts` линкует `node_modules` демо в копию — `draft.ts` импортирует ядро.
- Строка матрицы «Перевод от сайта» покрыта юнит-тестом `draftTranslations`; демо не переопределяет
  ключ `site-gear.*` в своём `src/i18n` — такой ключ ломал бы все чтения словарей демо без черновиков
  (`dictionaries.test.ts`, `corpus.test.ts`, хелперы e2e).

## Spec Change Log

## Review Triage Log

### Цикл 1 (Codex: blind, edge, verification-gap)

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|------|---------|---------|-------------|---------|
| R1 | blind, edge, vgap | `drafts.md` обещает, что правка импортируемого схемой модуля обновит записи и в `astro dev` | medium | `dev-restart.ts:55` перезапускает setup только на `draft.ts`, `drafts.ts:155` версирует `?mtime=` только URL `draft.ts`, модули-помощники остаются в кеше ESM; в новой сборке (новый процесс) обещание верно | patch |
| R2 | blind, vgap | Сброс кеша проверен только моками store/loader, не реальной пересборкой | medium | `draft-loader.test.ts` подменяет store и loader; ручная сборка в Verification не держится гейтом; убрать `draftLoader` для локализованного загрузчика — юнит-тесты зелёные | patch |
| R3 | blind, edge, vgap | `DraftEntry.id` описан как имя файла без расширения | low | `draftEntries` отдаёт id загрузчика: `slug` из записи, вложенный путь, `localized-id.ts:6` для локализованного; правка — текст контракта | patch |
| R4 | blind | Альтернативы `DraftPage` подменяют префикс локали — вложенный маршрут с записью в одной локали даёт ссылку на 404 | low | `draft-page.astro:21` `buildLocaleMeta` по пути; правка — фраза в контракте и `drafts.md`, что каждая локаль служит тот же путь | patch |
| R5 | blind, vgap | e2e не ловит перестановку `title`/`heading`, потерю `description` и `width` | medium | демо передаёт один текст в `title` и `heading`, `description` не задан, ширина не проверяется; убрать `width`/`description` из `<Base>` в `draft-page.astro` — e2e зелёный | patch |
| R6 | vgap | id записей (`data-entry`) не сравниваются | low | `drafts.spec.ts:107` выбирает строки по `[data-entry]`, сравнивает текст; одинаковый неверный id у всех записей — зелёный | patch |
| R7 | blind, edge | `assertDraftPages` проходит при черновике без сегментов и принимает каталог `index.html` | low | `build-demo-from-pack.ts:523` пустой список ожидаемых страниц не падает, `existsSync` не различает файл и каталог; прямая правка | patch |
| R8 | edge | Тест загрузчика пройдёт, если обёртка перестанет ждать `loader.load` | low | `draft-loader.test.ts:49` мок синхронный; `await` в `draft-loader.ts:42` не наблюдается | patch |
| R9 | blind | `tooling.md` и `code-style.mdc` разрешают default export только в конфигах инструментов | low | пресет теперь разрешает его в `src/drafts/*/draft.ts` (`eslint.ts:233`); `tooling.md:255` — patch, `.cursor/rules/code-style.mdc` — файл правил агента | patch (`tooling.md`), defer (`code-style.mdc`) |
| R10 | blind | Правка схемы между импортом манифеста и загрузкой коллекции кеширует старые записи под новым digest | low | нужна правка файлов черновика во время идущей сборки; исправление — снимок и повтор, не прямая правка | reject |
| R11 | blind, edge | Симлинки в каталоге черновика не входят в digest | low | `readdirSync` с `withFileTypes` отбрасывает симлинки; симлинк в собственном коде черновика — намеренный обход, правка — разрешение ссылок | reject |
| R12 | blind, edge | `t` с ключом вне словаря во время выполнения вернёт `undefined` | low | ключ типизирован `DraftKey<Draft>` из манифеста (`index.d.ts:16`), расширить его можно только приведением типа; страж — для непоказанного состояния | reject |
| R13 | blind, edge | Новая сигнатура `defineDraft` ломает вызовы с двумя явными аргументами типа | false | `defineDraft` появился в `6f8b624` после выпуска `0.7.1` (`ecd3594:packages/core/src/index.ts` его не содержит); вызывающих с аргументами типа нет | reject |
| R14 | blind | Вариант без courses фильтрует `site-gear`, сборка с одной локалью не требует страницу черновика | low | страницу черновика держат `assertDraftPages` основной пакетной сборки и e2e на каждой локали; варианты проверяют удаление модуля и одну локаль | reject |
| R15 | edge | Пустой `heading` даёт страницу без видимого H1 | low | `heading: string` обязателен, как у страниц ядра через `Base`; пустой заголовок — опечатка автора, видна сразу; страж — новая ветка | reject |
| R16 | edge | `writeSiteFiles` с YAML-текстом и секцией `drafts` без явного списка | low | фикстура тестов; такая секция без черновика громко падает в resolve с ключом `site.yaml: drafts.<id>` (`lock.ts`), а не тихо | reject |
| R17 | edge | Равные ключи сортировки дают нестабильный порядок | false | у записей демо разные имена и годы (2012, 2016, 2019, 2021), страница и e2e сортируют одним сравнением | reject |
| R18 | edge | Тесты интеграции копируют демо без `node_modules`, обнаружение черновика упадёт | false | `pnpm vitest run packages/core/src/index.test.ts -t "modules in the integration"` — 14 passed, включая `index.test.ts:846` с маршрутом `site-gear` | reject |

## Design Notes

```astro
---
// demo/src/drafts/site-gear/pages/[locale]/site-gear/index.astro
import { DraftPage, draftConfig, draftEntries, draftPaths, draftTranslations } from '@picasso-ai/astrum-scena/draft'
import draft from '../../../draft.ts'
export const getStaticPaths = draftPaths
const t = draftTranslations(draft, Astro.props.locale)
const { order } = draftConfig(draft)
const gear = (await draftEntries(draft, 'site-gear')).toSorted(by(order))
---
<DraftPage draft={draft} title={t('site-gear.title')} heading={t('site-gear.title')}>…</DraftPage>
```

`.d.ts` вместо выведенных типов: компонент `.astro` в программе `api-surface` не читается, а явный
контракт меняется только правкой этого файла, и снапшот это видит.

## Verification

**Commands:**
- `pnpm check` -- зелёный.
- `pnpm build` -- зелёный.
- `pnpm test:e2e` -- зелёный, `drafts.spec.ts` прошёл.
- `pnpm demo:packed` -- зелёный, `/en/site-gear/` в выводе.

Для каждого нового теста, e2e или гейта здесь записываются ломающая правка и позитивный контроль.

- Правка только схемы, реальная сборка демо с кешем `.astro`: `name` с `.transform(toUpperCase)` →
  страница «RANGEFINDER 35»; загрузчик без сброса (`if (false && …)`), схема возвращена → страница
  осталась «RANGEFINDER 35» (баг R15 подтверждён); сброс возвращён → «Rangefinder 35».
- `draft-loader.test.ts`: тот же `if (false && …)` → падают оба теста сброса; без правки — зелёные.
- `collections.test.ts` (загрузчик черновика подключён): `loaderOf` вместо `draftLoader` для черновиков
  → падает `toMatchObject({ draft: … })`.
- Чужой ключ: `heading={t('courses.title')}` в странице демо → `astro check` демо: `ts(2345) … not
  assignable to parameter of type 'DraftKey<…>'`; без правки — 0 ошибок.
- Глубокий импорт `@picasso-ai/astrum-scena/src/config/site.ts` в странице демо → ESLint
  `no-restricted-imports`; без правки — чисто.
- Контракт (`draft/index.test.ts`): `draftTranslations` в `.d.ts` возвращает `=> number` → `astro check`
  ядра падает на `toExtend<typeof Contract>`; без правки — 0 ошибок.
- `pnpm check` зелёный (3116 тестов), `pnpm build` зелёный (`/en/site-gear/`, `/ru/site-gear/`).
- `pnpm test:e2e`: сборка из `pnpm pack` прошла все проверки `build-demo-from-pack.ts` (с
  `assertDraftPages` и sitemap черновика в `assertSiteFiles`, сборки без модуля и с одной локалью);
  785 прошли, 4 упали — `drafts.spec.ts` ждал видимую шапку на 375/768, где она скрыта за кнопкой
  меню. После правки спеки `pnpm test:e2e --no-build e2e/drafts.spec.ts` — 24 прошли; полный прогон
  после этой правки не повторялся. Отдельно `pnpm demo:packed` не запускался — `test:e2e` выполняет
  тот же `buildPackedDemo`.
- Ломающие правки для e2e-спеки и `assertDraftPages` в живой сборке не прогонялись; у
  `assertDraftPages` — юнит-тесты (нет страницы → ошибка со списком, сайт без черновиков → ошибка).
- Правки по ревью: в упакованной сборке `assertDraftSchemaRebuild` (scratch `draft-schema-dist`) —
  две сборки в один `outDir` с общим кешем, вторая после правки только схемы черновика демо
  (`name: z.string().transform(toUpperCase)`), страница `/<locale>/site-gear/` должна показать имена
  в верхнем регистре; черновик восстанавливается в `finally`. Прогон на `.cache/demo-packed/site`:
  со сбросом — проходит; `context.store.clear()` выключен в установленном
  `dist/modules/draft-loader.js` (хранилище перед этим заполнено чистой сборкой со старой схемой) →
  падает «keeps entries parsed by the old schema … Field camera 4x5, Portrait 85 mm, Rangefinder 35,
  Wide 24 mm»; правка снята, кеш очищен, повтор — проходит. Попутно найдено: прогон с выключенным
  сбросом оставляет в кеше старые данные при новом дайджесте, поэтому проверка сначала требует
  исходные имена после первой сборки.
- `draft-loader.test.ts`: обёрнутый `load` — отложенный промис; `await loader.load(context)` заменён
  на `void loader.load(context)` → падает «settles only when the loader it wraps does»; без правки —
  4 зелёных.
- `assertDraftPages`: юнит-тесты на пустой список ожидаемых страниц (без сегментов, без локалей) и на
  каталог с именем `index.html`; 7 тестов `assertDraft*` зелёные.
- E2e `drafts.spec.ts` (`<title>` против H1 с отдельным ключом `site-gear.heading`, meta description,
  класс ширины на `<main>` из пропа страницы, `data-entry` в настроенном порядке) после правок не
  прогонялся: кеш упакованной сборки собран со старым демо.
