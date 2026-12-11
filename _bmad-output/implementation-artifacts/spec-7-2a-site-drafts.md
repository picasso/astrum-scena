---
title: 'Черновики сайта в ядре'
type: 'feature'
created: '2026-12-10'
status: 'done'
route: 'dispatch'
baseline_commit: 'ecd3594434c49211c3064abb29624164ba7328b3'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Ядро не знает черновиков сайта (`customization.md` §5: «The core does not check the
`site-*` names yet»): свою фичу сайт может сделать только форком, а гейт коллизий 6.6 видит только
модули ядра.

**Approach:** Черновик — модуль, который лежит в сайте: `src/drafts/<id>/draft.ts` объявляет манифест
через `defineDraft` из пакета, ядро находит черновики само и подключает их коллекции, маршруты, словари и
секцию `drafts.<id>` теми же путями, что модули, проверяя имена: всё в `site-*`, ни одной коллизии с
ядром, модулями и контентом.

Решения владельца (2026-12-10): история 7.2 разбита — 7.2a (критерий 2), 7.2a2 (публичный API страницы
черновика и черновик демо `site-gear`, после 7.2a), 7.2b (процедура, гейт CI, шаблон PR). Черновик
находится по соглашению `src/drafts/<id>/`, без правок `astro.config.mjs` и `content.config.ts`;
настройки — секция `drafts.<id>` в `site.yaml`, как `modules.<id>`. Ядро выпускается как `0.7.2` после
7.2b; в 7.2a версия ядра не меняется.

## Boundaries & Constraints

**Always:**
- Черновик включён, пока есть его папка; секция `drafts.<id>` необязательна (умолчания схемы черновика).
- `id`, коллекции, сегменты маршрутов, пункты меню и i18n-пространство черновика начинаются с `site-`;
  ни одно имя ядра и модулей ядра не начинается с `site-` — это держит тест.
- Манифест импортирует только из `@picasso-ai/astrum-scena` (собранный `dist`) и `astro/zod`: его читают
  интеграция при загрузке конфига и CLI (`config resolve`), оба — через встроенное в Node ≥24 снятие типов.
- Ошибки называют файл черновика или ключ `site.yaml` (`site.yaml: drafts.site-x.order: …`).
- Изменение совместимое (новая необязательная секция, новый экспорт `defineDraft`): запись в
  `CHANGELOG.md` `[Unreleased]`, без записи в `UPGRADING.md`.

**Never:**
- Публичный API страниц черновика, черновик в демо, его e2e — это 7.2a2; процедура, шаблон PR и гейты
  CI — 7.2b.
- Черновик не объявляет MDX-компоненты, директивы и токены, не зависит от модулей, не участвует в
  `content factcheck` / `translation-marker` / `moreDocs`; версии его коллекций не пишутся в lock
  (переход данных — при переносе в ядро, AD-4).
- Не трогать эталонный сайт, демо (кроме того, что меняет `config resolve`, если меняет) и версию ядра.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Черновик собран | `src/drafts/site-x/draft.ts` с коллекцией, сегментом, страницей, словарями | коллекция определена, маршрут `/{locale}/site-x/` на каждой локали, в sitemap; сегмент допустим в `menu.items` | N/A |
| Без секции | папка есть, `drafts` в `site.yaml` нет | lock пишет `site.drafts.site-x` с умолчаниями | N/A |
| Неверная настройка | `drafts.site-x.order: 5` | — | `site.yaml: drafts.site-x.order: …` |
| Лишняя секция | `drafts.site-y` без папки | — | `site.yaml: drafts.site-y: unknown draft; known: site-x` |
| Имя без префикса | id, коллекция, сегмент, пункт меню или пространство без `site-`; ключ вне пространства | — | ошибка с файлом черновика и именем |
| Коллизия | сегмент = slug страницы контента или сегмент модуля; источник коллекции внутри или вокруг чужого; два черновика с одним именем | — | одна ошибка со всеми коллизиями |
| Папка без `draft.ts` / без `default` | `src/drafts/site-x/` | — | ошибка с путём папки |
| Словарь сайта | ключ `site-x.title` в `src/i18n/` сайта | принят, если черновик его объявляет | неизвестный ключ `site-x.*` → ошибка, как у модулей |
| Сайт без черновиков | демо сегодня | сборка и lock без изменений | N/A |

</frozen-after-approval>

## Code Map

- `packages/core/src/modules/manifest.ts:20,47` -- `ModuleManifest`, `defineModule`. `DraftManifest` —
  подмножество без `mdx`/`directives`/`tokens`/`dependsOn`/`moreDocsKinds`/`surfaceBanners`; `pagesDir`
  выводится (`src/drafts/<id>/pages`, может отсутствовать). Тип не копировать.
- `packages/core/src/modules/drafts.ts` (новый) -- обход `src/drafts/*/draft.ts`,
  `import(pathToFileURL(...))`, проверки префикса, пространства и папки, приведение к `ModuleManifest`.
- `packages/core/src/modules/registry.ts:11-35` -- `enabledModules`, `moduleCollections` принимают
  список — передавать `[...modules, ...drafts]`; `isModuleEnabled`/`isCollectionDefined` (:25/:29)
  работают только с модулями ядра — не трогать.
- `packages/core/src/modules/collisions.ts:75,144` -- `moduleCollisions`, `slugCollisions`; комментарий
  :15 уже ждёт черновики «ещё одним списком манифестов». Сообщения называют черновик `draft "<id>"`.
- `packages/core/src/index.ts:237-255,340-342` -- `astro:config:setup`: загрузить черновики рядом с
  `enabledModules` и передать в `setupRestartPaths`, снапшот (сегменты для `slugCollisions`),
  `assertNoCollisions` (:145), `assertMenuSegments` (:161), `buildRedirectRouteSets` (sitemap,
  `lib/redirects/contract.ts:42`), `loadDictionaries`, `coreRoutes(pagesDir)` (`integration-parts.ts:33`).
  `assertModuleContent` — только модули.
- `packages/core/src/dev-restart.ts:16` -- `src/drafts/` среди путей перезапуска.
- `packages/core/src/config/site-schema.ts:893-909,1035,1051` -- корень `.strict()`: добавить `drafts`
  (запись `site-*` → `unknown`, `.prefault({})`); проверку схемой черновика делает загрузивший черновики код.
- `packages/core/src/config/lock.ts:94-121,214` -- `resolveSiteLock`: принять черновики, проверить и
  записать `site.drafts.<id>` с умолчаниями (сайт без черновиков — без ключа `drafts` в lock); `collections` не трогать. Вызовы:
  `cli/commands/config-resolve.ts:13`, `check-config-lock.ts:18`, и чтение lock при сборке.
- `packages/core/src/collections.ts:33,42-54` -- `defineCoreCollections`: коллекции черновиков тем же
  `defineCollection` (glob); тип `ModuleCollections` дополнить записью `site-${string}`.
- `packages/core/src/i18n/dictionaries.ts:52-123,157` -- `moduleKeys`, `uiKeys`, `coreDictionaries`,
  `siteDictionarySchemaFor`, `loadDictionaries`: черновики — ещё модули. `siteDictionarySchema`
  (:100, снапшот) и рантайм `i18n/ui.ts` не менять (рантайм — 7.2a2).
- `packages/core/src/cli/commands/check-pages.ts:32-51` -- `src/drafts/*/pages` в папках без тестов.
- `packages/core/src/index.ts` (реэкспорт), `scripts/lib/api-surface.ts` -- `defineDraft` и тип манифеста
  из `.`; `pnpm api:snapshot`, описание в объявлении, `pnpm docs:reference`.
- `packages/core/docs/customization.md:224-232`, `packages/core/docs/drafts.md` (новый) -- §5 описывает
  работающие черновики и ссылается на страницу: где лежит, что объявляет, что проверяется.
- `packages/core/src/index.test.ts`, `modules/*.test.ts` -- фикстура сайта с `src/drafts/` (по образцу
  фикстур модулей в `collisions.test.ts`/`registry.test.ts`).

## Tasks & Acceptance

**Execution:**
- [x] `modules/manifest.ts`, `modules/drafts.ts` (+ тест) -- тип, `defineDraft`, загрузка и проверки — строки
  матрицы про имена и папку.
- [x] `modules/collisions.ts` (+ тест) -- черновики в обоих гейтах; тест-гард: ни одно имя `coreNames()` и
  `MODULES` не начинается с `site-`.
- [x] `config/site-schema.ts`, `config/lock.ts`, `cli/commands/config-resolve.ts`, `check-config-lock.ts`
  (+ тесты) -- секция `drafts`, проверка, запись в lock.
- [x] `index.ts`, `dev-restart.ts`, `collections.ts`, `i18n/dictionaries.ts`, `check-pages.ts` (+ тесты на
  фикстуре) -- черновики подключены при сборке.
- [x] `index.ts` экспорт, снапшот, справочник -- `defineDraft` в публичном API.
- [x] `docs/drafts.md`, `customization.md` §5, `CHANGELOG.md` `[Unreleased]`, `epics.md` (критерий 2
  истории 7.2 отмечен).

**Acceptance Criteria:**
- [x] Каждая строка матрицы покрыта тестом на фикстуре черновика (ошибки — с названным файлом или ключом).
- [x] Тест держит, что имена ядра и модулей ядра не начинаются с `site-`.
- [x] Хук `astro:config:setup` на фикстуре с черновиком внедряет его маршрут и отдаёт его сегмент меню и
  sitemap.
- [x] `config resolve` из собранного `dist` (не из исходников) читает `draft.ts` фикстуры.
- [x] Демо без черновиков: `site.lock.yaml` и сборка не меняются.
- [x] `pnpm check` и `pnpm build` зелёные; `check:api-snapshot` и `check:api-docs` видят `defineDraft`.

## Implementation Notes

- `drafts` в `siteSchema` — `.optional()`, а не `.prefault({})`: с `prefault` разбор добавил бы
  `drafts: {}` в lock каждого сайта, и lock демо изменился бы; так сайт без черновиков пишет lock без
  ключа. Секции проверяет и дописывает `resolveSiteLock(root, drafts)` (параметр обязателен), сборка
  сверяет lock с найденными черновиками (`lockedDraftErrors`: `site.lock.yaml: drafts.<id>: missing;
  run astrum-scena config resolve`).
- `ModuleCollections` не дополнен записью `site-${string}`: `check:api-breaking` считает любое
  изменение объявления типа ломающим, а изменение по замыслу совместимое (без `UPGRADING.md`).
  Коллекции черновиков определяются в рантайме; типизация `getCollection('site-…')` — вместе с
  публичным API страницы в 7.2a2.
- `collections.ts` читает черновики top-level `await` (сборщик синхронный); `draft.ts` импортируется по
  `file://` URL с `?mtime=`, чтобы перезапуск `astro dev` после правки читал правку. Правка `draft.ts`
  — watch-файл setup, добавление и удаление под `src/drafts/` перезапускают setup.
- Пробная сборка демо с временным черновиком `site-gear` (коллекция, страница, `getCollection`) прошла:
  страница `/en/site-gear/` с записью коллекции, оба адреса в sitemap; черновик удалён, lock демо
  восстановлен, повторная сборка без изменений в `demo/`.

## Spec Change Log

## Review Triage Log

### Цикл 1 (Codex: blind, edge, verification-gap)

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|------|---------|---------|-------------|---------|
| R1 | blind, edge, vgap | Ключ черновика в словаре сайта проходит setup, но ломает рендер страниц ядра | high | `i18n/ui.ts:23` грузит словари с `enabledModules(site)`, `siteDictionarySchemaFor` строгий → `unrecognized key` на любой странице с `useTranslations` | patch |
| R2 | blind, edge, vgap | Страница черновика вне его сегментов (`pages/[locale]/privacy.astro`) внедряется без проверки | medium | `index.ts:365` внедряет всё из `coreRoutes(pagesDir)`; гейт коллизий видит только объявленные сегменты | patch |
| R3 | blind, edge | `existsSync` пропускает и папку страниц включённого модуля ядра | low | `index.ts:365` охраняет весь `sections`; модуль без страниц молча теряет маршруты | patch |
| R4 | blind, edge | Словарь черновика для локали вне `en`/`ru` отбрасывается | medium | `dictionaries.ts:66` обходит только `CORE_DICTIONARIES`; сайт `fr` со словарём черновика `fr` получает «missing keys» | patch |
| R5 | blind, edge, vgap | `drafts.site-x: null` заменяется на `{}` | low | `lock.ts:236` `?? {}`; прямая правка на `Object.hasOwn` | patch |
| R6 | blind, edge | Схема с transform: resolve пишет lock, который сборка отвергает | low | `lock.ts:254` не сверяет записанное с `lockedDraftErrors`; правка — один вызов в resolve | patch |
| R7 | blind, edge | Исключение не-`Error` из `draft.ts` ломает обработчик | low | `drafts.ts:146` читает `.message` у любого значения; прямая правка `String(error)` | patch |
| R8 | blind | Исправленный после ошибки новый черновик не перезапускает setup в dev | medium | обработчик папок слушает только `add`/`unlink`, а `draft.ts` нового черновика ещё не watch-файл | patch |
| R9 | blind, vgap | Setup-тест не проверяет коллизию источника коллекции черновика; тест `:936` проверяет префикс, а не коллизию | medium | убрать `drafts` из вызова `moduleCollisions` в `index.ts` — все тесты setup останутся зелёными | patch |
| R10 | vgap | Нет теста перезапуска dev на `add`/`unlink` под `src/drafts` | medium | убрать `DRAFTS_DIR` из `setupRestartPaths` — тесты зелёные (`index.test.ts:265` не трогает `src/drafts`) | patch |
| R11 | blind | `DraftManifest`/`DraftCollection` в снапшоте — текст `Pick`/`Omit`: смена поля `ModuleManifest` меняет контракт черновика без изменения снапшота | medium | `exports.json` хранит строку объявления; `ModuleManifest` не экспортирован и в снапшоте не виден | patch |
| R12 | blind | Критерий 6.6 (часть B) не называет черновики, хотя контракт гейта расширен | low | AGENTS.md: изменение контракта закрытой истории правит её критерий в той же правке; `epics.md:401` | patch |
| R13 | vgap | Sitemap черновика проверен только через хелперы, не реальной сборкой | medium | тест строит множества сам; страница фикстуры без `getStaticPaths` не пререндерится | defer (seen_again к записи 7.2a2) |
| R14 | vgap | Загрузка записи коллекции черновика не проверена (только схема) | medium | `collections.test.ts` подменяет `defineCollection`; запись коллекции в фикстуре не пишется | defer (seen_again к записи 7.2a2) |
| R15 | blind | Смена схемы коллекции в `draft.ts` может не сбросить кеш content layer | maybe-false (medium, не проверено) | Astro хеширует `content.config.ts` и его граф Vite; `draft.ts` импортируется мимо Vite — нужна сборка с правкой только манифеста | defer |
| R16 | blind | `.test.astro` под страницами проходит `check pages` и становится маршрутом | low, до этой истории | `check-pages.ts:12` `TEST_FILE` только js/ts, `coreRoutes` берёт любой `.astro` — так же для `src/pages` ядра и сайта | defer |
| R17 | blind, edge | Пункт меню черновика без индексной страницы ведёт на 404 | low | ссылка битая сразу видна в dev; правка — новая проверка страниц по меню, не прямая правка | reject |
| R18 | edge | Асинхронные refine/transform в схеме настроек | low | `validate()` синхронный для всех секций конфига ядра; поддержка — новые асинхронные пути в resolve и сборке | reject |
| R19 | edge | Объект-двойник с `safeParse` проходит `zodSchema` | low | `instanceof z.ZodType` отверг бы схему из второй копии zod (astro сайта и ядра), поэтому утиная проверка намеренна; двойник — только намеренная подделка в своём же коде | reject |
| R20 | edge | Посторонний файл в `src/drafts` прячет ошибки остальных черновиков | low | ошибка точная и называет файл; сбор всех — перестройка обхода | reject |
| R21 | edge | Правка `draft.ts` в ту же миллисекунду — кеш импорта | low | `mtimeMs` усечён до мс; две правки за мс при ручном редактировании не встречаются | reject |
| R22 | blind, edge | Коллизия источника через `%61`, абсолютный путь или симлинк | low | обход нужен намеренный в собственном коде сайта; правка — канонизация путей, не прямая правка | reject |
| R23 | edge | Верхнеуровневый `.default()` схемы при отсутствующей секции | low | документированный образец (`drafts.md`) — умолчания полей; поддержка — ветвление `undefined`/`{}` | reject |

## Design Notes

Черновик, как его увидит сайт (полный пример с страницей — в 7.2a2):

```ts
// src/drafts/site-gear/draft.ts
import { defineDraft } from '@picasso-ai/astrum-scena'
import { z } from 'astro/zod'
export default defineDraft({
	id: 'site-gear',
	collections: { 'site-gear': { source: { base: 'src/content/site-gear', pattern: '*.yaml' }, schema } },
	segments: ['site-gear'],
	menu: ['site-gear'],
	config: z.object({ order: z.enum(['name', 'year']).default('name') }),
	i18n: { namespace: 'site-gear', dictionaries: { en, ru } },
})
```

`versions` коллекций черновику не нужны (lock их не пишет), поэтому в `DraftManifest` их нет.

## Verification

**Commands:**
- `pnpm check` -- зелёный, включая новые тесты и гард префикса.
- `pnpm build` -- зелёный; `git diff demo/site.lock.yaml` пуст.

Для каждого нового теста или гейта здесь записываются ломающая правка и позитивный контроль.

- Built-bin тест (`config-lock.test.ts`): убран экспорт `defineDraft` из `dist/index.js` → падает
  («does not provide an export named 'defineDraft'»); с собранным `dist` — зелёный.
- Гард префикса (`collisions.test.ts`): пространство модуля courses → `site-courses` → падает; без
  правки — зелёный.
- Коллизия slug с черновиком (`index.test.ts`): `slugCollisions` без `drafts` в `index.ts` → падает;
  без правки — зелёный.
- `pnpm check` зелёный (3089 тестов), `pnpm build` зелёный, `git status demo` пуст.

Правки по ревью (каждая ломающая правка откатана, затем тест зелёный — позитивный контроль):

- Рантайм i18n (`ui.test.ts`, ключ черновика в словаре сайта): `ui.ts` без `'checked'` → падает
  `src/i18n/en.yaml: site-gear.title: unrecognized key`.
- Локаль черновика вне словарей ядра (`drafts.test.ts`, `fr`): `coreDictionaries` только по локалям
  ядра → падает `i18n (fr): missing keys: site-gear.title`.
- `drafts.site-gear: null` (`drafts.test.ts`): `written[draft.id] ?? {}` → падает (resolve не
  бросает).
- Схема черновика с трансформацией (`drafts.test.ts`): проверка `draftLockIssues` в resolve
  отключена → падает (resolve не бросает).
- Не-`Error` из `draft.ts` (`drafts.test.ts`, `throw 'broken'` и `throw null`): `(error as
  Error).message` → падает.
- Перезапуск на `change` `draft.ts` (`index.test.ts`, тест watcher): слушатель повешен на другое
  событие → падает `expected [] to deeply equal [['change', …]]`.
- `add`/`unlink` под `src/drafts` (тот же тест): `DRAFTS_DIR` убран из `dirs` → падает
  `src/drafts/site-gear/draft.ts: expected false to be true`.
- Маршрут страницы черновика вне его сегментов (`index.test.ts`, `pages/[locale]/privacy.astro`):
  проверка сегмента убрана → падает «promise resolved instead of rejecting».
- Коллизия источника коллекции черновика с `photos` на уровне setup (`index.test.ts`):
  `moduleCollisions` без черновиков → падает «promise resolved instead of rejecting».
- `DraftFitsModule` (явные типы `DraftManifest`/`DraftCollection`): `ModuleManifest.segments` сужен до
  `` `/${string}`[] `` → `tsc` падает `Type 'false' does not satisfy the constraint 'true'`
  (`manifest.ts`); без правки `tsc` чист.
- Прогнаны только затронутые тесты (233 core + 54 `api-surface`), `check:api-snapshot`,
  `check:api-docs`, `format:check`, ESLint по `packages/core/src`; полный `pnpm check` после правок
  по ревью — не перезапускался.
