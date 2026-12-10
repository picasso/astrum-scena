---
title: 'Мелочи ядра, отложенные до выпуска 7.1'
type: 'bugfix'
created: '2026-12-10'
status: 'done'
route: 'dispatch'
baseline_commit: 'b94fdd0a6ef5a797e781909f913b61dc9979ffa9'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Эпик 6 оставил до выпуска 7.1 семь мелочей ядра (story 7.1, критерий 9): `sizes`
галереи, Wrap Around, мозаики альбома и `moreDocuments` расходятся с тем, что рисует CSS (картинка
может прийти мельче ячейки или с жёсткими 680 px); `astro dev` не перезапускается при новой точке
замены, контенте модулей и файле favicon; необязательный файл сайта читается руками в обход
`readYaml`, а ошибки схемы выходят в трёх форматах.

**Approach:** `sizes` считаются от тех же величин, что и CSS (промежуток сетки, `mobileFirstOnly`,
минимум Wrap Around, `layout.*` сайта); перезапуск dev следит за папками и файлами, которые читает
`astro:config:setup`; один помощник необязательного YAML и `validate()` для всех ошибок схемы.

## Boundaries & Constraints

**Always:**
- `sizes` никогда не обещает меньше, чем рисует CSS на любом вьюпорте (картинка не мутнеет);
  щедрость допустима только там, где точная величина недоступна при сборке.
- Ширины контейнеров — из `site.layout` (`prose`, `medium`, `standard`, `gallery`), не литералы
  680/960/1200/1440/1024.
- Каждое закрытое поведение держит юнит-тест, падающий при откате правки (Verification).
- Ошибки необязательного файла и схемы называют путь файла; формат — тот, что даёт `validate()`.
- Семь записей `deferred-work.md` с `target: story 7-1-core-documentation`, относящихся к критерию 9,
  получают `closed_by` и уходят в историю.

**Never:**
- Не меняет вид галереи, Wrap Around, мозаики и карточек — только `sizes`/выбор мозаики.
- Не перезапускает dev на правку существующего файла контента.
- Не выпускает ядро и не меняет `packages/core/package.json`.
- Не трогает задачи 7.4 (`--help`, 404, снимок API, фикстуры).

**Решения владельца (2026-12-10):**
- Промежуток сетки: ядро читает px-значения `--content-gap-*` из `src/theme/theme.css` сайта при
  сборке; значение не в px (или токен не найден) — ошибка сборки с именем токена и файлом. Новое
  требование к теме — в документации ядра и в `UPGRADING.md` (раздел `[Unreleased]`-переходов).
- Перезапуск dev: только при добавлении/удалении файла в `src/overrides/`, каталогах контента
  (ядра и включённых модулей) и файла `theme.favicon.file`; правка существующего файла контента dev
  не перезапускает.
- Выпуск `0.7.1` — отдельным шагом после закрытия 7.1e; эта история версию ядра не меняет.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Порог колонок | gap 16, ширина галереи 490 | `sizes` даёт одну колонку, как `resolveActualColumns` | — |
| mobileFirstOnly | prose-контейнер ≤480 | первая ячейка — во всю ширину, независимо от `columns` | — |
| Узкий Wrap Around | `width: 20`, prose 680 | `sizes` ≥ 160px | — |
| Широкая галерея | `layout.gallery: 1920` | мозаика подобрана по шапке этой ширины, `sizes` сетки альбома тоже | — |
| Нет файла | `featured/home.yaml` отсутствует | `undefined`, сайт без слайдера | — |
| Битый YAML/схема | ошибка в необязательном файле | `<файл>: <путь>: <сообщение>` | сборка падает |
| Промежуток не в px | `--content-gap-small: 0.5rem` | — | сборка падает: токен, файл, «нужны px» |
| Новая точка замены в dev | добавлен `src/overrides/logo.astro` | dev перезапускается и подхватывает её | неизвестная точка — ошибка настройки, как при старте |

</frozen-after-approval>

## Code Map

- `packages/core/src/lib/portfolio/sizes.ts` -- `gallerySizes` (142): пороги `240·(n+1)+32` → по
  `resolveActualColumns` (`(W + gap)/(240 + gap)`), опция `gap` (px) и `mobileFirstOnly`;
  `wrapAroundSizes` (60): нижняя граница 160px (`--wrap-min-media`, с учётом `outside`);
  `moreDocumentsSizes` (187): `680/960/1200` → `layout.prose/medium/standard`; `ALBUM_GALLERY_MAX_PX`
  и `galleryAsideContainerWidth` → `layout.gallery` (пробрасывается в `albumGridSizes`).
- `packages/core/src/lib/blocks/gallery/geometry.ts` -- `resolveActualColumns`, `GALLERY_MIN_TILE_PX`,
  `GALLERY_MOBILE_MAX_PX` — переиспользовать, не дублировать формулу.
- `packages/core/src/lib/blocks/gallery/build-data.ts:220`, `components/blocks/gallery.astro:46,70,88`
  -- передать gap и `mobileFirstOnly` в `gallerySizes`; CSS мобильного режима — `gallery.astro:325-355`.
- `packages/core/src/styles/blocks/wrap-around.css:21,29` -- минимум `max(20%, 160px − outside)`.
- `packages/core/src/lib/blocks/wrap-around/view-model.ts:150` -- вызов `wrapAroundSizes`.
- `packages/core/src/lib/portfolio/album-intro.ts:25-31,90,160` -- `HEADER_WIDTH_PX = 1024` →
  `galleryAsideContainerWidth(layout.gallery)`; вызывает `components/portfolio/album-intro.astro:42`.
- `packages/core/src/lib/content/more-docs/resolve.ts:95` -- вызов `moreDocumentsSizes` с
  `siteConfig.layout` (сверить, какой контейнер рисует `wide`).
- `packages/core/src/index.ts:116-126` (`setupWatchFiles`), `:337-347` (`astro:server:setup`) -- к
  watcher добавить `src/overrides/`, каталоги контента (ядра и включённых модулей), файл
  `theme.favicon.file`; `add`/`unlink` в них → `server.restart()` (у `addWatchFile` нет папок). Комментарий
  к `setupWatchFiles` перечисляет, что под наблюдением.
- `packages/core/src/overrides/points.ts:65` (`OVERRIDES_DIR`), `lib/content/files.ts:249`
  (`COLLECTION_SOURCES`, `moduleCollections`) -- источники путей для наблюдения.
- `packages/core/src/config/yaml-file.ts` -- `readYaml`, `validate`; добавить `readOptionalYaml`
  (`undefined` при `ENOENT`, иначе ошибка с путём файла).
- Ручные чтения: `lib/featured.ts:38-48`, `lib/blocks/gallery/image-sets.ts` (загрузчик файла рядом
  с `parseImageSetsConfig`), `cli/images/place-gps-bounds.ts` (чтение файла, 80-91), четвёртое — то,
  что ретро называло `lib/content/factcheck-io.ts:40` (найти по `ENOENT` в `src/`).
- Форматы ошибок: `cli/images/place-gps-bounds.ts:84-90` и `lib/variant-css.ts:75-76` → `validate()`.
- `_bmad-output/implementation-artifacts/deferred-work.md` (записи на строках ~55, 59, 74, 78, 82, 94,
  98) → `deferred-work-history.md`; `epics.md` — критерий 9 истории 7.1 отмечен.
- `CHANGELOG.md` (`[Unreleased]`), `packages/core/UPGRADING.md` (`[Unreleased]`), `packages/core/docs/customization.md` и описание токена `--content-gap-*` в `styles/token-descriptions.ts:64` (→ `pnpm docs:reference`) -- требование px к промежуткам.

## Tasks & Acceptance

**Execution:**
- [x] `sizes.ts` + `sizes.test.ts` -- пороги галереи с gap и `mobileFirstOnly`, минимум Wrap Around,
  `moreDocumentsSizes` и ширины aside из `layout` -- тесты на строках матрицы.
- [x] `gallery/build-data.ts`, `gallery.astro`, `wrap-around/view-model.ts`, `more-docs/resolve.ts`,
  `album-intro.ts` + `album-intro.astro` -- проброс gap/`mobileFirstOnly`/`layout`.
- [x] Чтение px-значений `--content-gap-*` из темы сайта при сборке (рядом с `theme/tokens.ts`) + тест; ошибка не-px; `packages/core/docs/**` и `UPGRADING.md` называют требование.
- [x] `index.ts` (+ `index.test.ts`) -- наблюдение и перезапуск на `add`/`unlink` (решение владельца).
- [x] `yaml-file.ts` (+ тест) -- `readOptionalYaml`; четыре ручных чтения и два формата ошибок
  переведены.
- [x] `deferred-work.md` → `deferred-work-history.md`, `epics.md`, `CHANGELOG.md`.

**Acceptance Criteria:**
- [x] Для каждой ширины галереи 320–2560 px число колонок, которое предполагает `sizes`, равно
  `resolveActualColumns` при заданном gap (и 1 при `mobileFirstOnly` в мобильном контейнере).
- [x] `wrapAroundSizes` ни на одном вьюпорте не даёт меньше 160px − outside.
- [x] В `sizes.ts` и `album-intro.ts` нет литералов ширин контейнеров 680/960/1200/1440/1024; при
  `layout.gallery: 1920` мозаика и сетка альбома считаются от шапки этой ширины.
- [x] В `astro dev` добавление/удаление точки замены, файла favicon и файла контента модуля
  перезапускает настройку (юнит на обработчике watcher).
- [x] В `src/` нет ручного `ENOENT`-чтения YAML сайта и ручного форматирования `ZodError`; гейт или
  тест это держит.
- [x] `pnpm check` и `pnpm build` зелёные.

## Implementation Notes

- `sizes` округляет долю и фиксированный px вверх (`ceil`), а не к ближайшему: иначе `0.33` от трёх
  колонок обещает меньше, чем рисует CSS (Always); строки тестов `0.33→0.34`, `518→519px` и т.п.
  поменялись поэтому.
- Галерея строит `sizes` обходом вьюпортов (как `galleryAsideColumnSizes`), число колонок — из
  `resolveActualColumns`; ширина ячейки вычитает промежутки (`(W − (n−1)·gap)·доля`), у justified на
  потолке доли 1 — вся ширина. Prose ≤480 px — всегда телефон: без `outside`, с `mobileFirstOnly` одна
  колонка.
- Px промежутков читает `theme/content-gaps.ts` (`tokenValues` из `theme/tokens.ts`); два разных
  значения одного токена (например, в media-запросе) — тоже ошибка: ни меньшее, ни большее не даёт
  «не меньше CSS» для всех ширин.
- Ширина контейнера альбома и Portfolio — `site.layout[site.surfaces.album|portfolioIndex.width]`
  (по умолчанию `gallery`), а не только `layout.gallery`: страница рисует именно его. Контейнер уже
  1024 обработан (фиксированная ширина ниже брейкпойнта aside). `1024` в `sizes.ts` остался как
  media-брейкпойнт `.gallery-aside`, не ширина контейнера.
- `contactsAsideSizes` тоже брал 960/888 литералами — переведён на `layout.medium` с промежутком
  `clamp(24px, 4vw, 40px)`.
- `more-documents.css`: `wide` = `var(--container-standard)` вместо `1200px` (по умолчанию то же),
  чтобы `sizes` и CSS читали одну величину.
- Перезапуск dev: Astro перезапускает настройку только на событие файла из `addWatchFile`, а нового
  файла там ещё нет, и `server.restart()` Vite настройку не повторяет; поэтому `add`/`unlink` под
  путями `dev-restart.ts` эмитят `change` лок-файла, который слушает сам Astro.
- `ZodError` вручную форматировали ещё `lib/content/factcheck.ts`, `parseDataEntry` в
  `lib/content/files.ts`, `cli/images/ledger.ts` и `masters.ts` — переведены на `validate()`; гейт —
  `config/yaml-file.test.ts` (YAML-парсер рядом с `ENOENT`; сообщение из `.error.message` или
  `.error.issues.map`/`.error.issues[` результата `safeParse`). Props блоков MDX тоже идут через
  `validate()` с меткой `Gallery props` / `WrapAround props`.
- После ревью: px промежутков проверяет и проверка темы (`tokens-plugin.ts`), так что сайт без Gallery
  тоже падает на не-px; Wrap Around при prose ≤ 480 всегда в стопке; шапка мозаики — наибольшая из
  стопочной (ниже 1024) и боковой колонки; конец fluid-диапазона галереи — `Math.floor` ширины;
  `src/content/config/` среди путей перезапуска.

## Spec Change Log

## Review Triage Log

Ревью 1 (2026-12-10), три слоя Codex: blind (B), edge-case (E), verification-gap (V; находки слоя —
проверенные пробелы, принимаются как поданы).

| ID | Находка | Вердикт | Обоснование | Маршрут |
|----|---------|---------|-------------|---------|
| B1, E-c2, V1 | px промежутков проверяются только при рендере Gallery; сайт без галерей с `rem` собирается | medium | `loadContentGaps` вызывает только `gallery.astro:48`; `tokens-plugin.ts` проверяет имена; матрица «Промежуток не в px → сборка падает» | patch |
| B2 | токен только в скоупе/media принят как общий | low | значение одно и то же для каждого вхождения, два разных — ошибка (`content-gaps.ts:20`); токен в одном скоупе — редкая авторская ошибка, фикс — новый разбор скоупов | reject |
| B3 | `@container style(--content-gap-…: 8px)` читается как декларация | low | style-запросы на токенах промежутка в теме не встречаются; фикс — CSS-парсер вместо regex | reject |
| B4, E1, E4 | границы `max-width: N-1px` на дробных вьюпортах | low | окно меньше 1px между N−1 и N; та же конвенция у всех диапазонов `sizes.ts` до изменения (`galleryAsideColumnSizes`, HEAD); фикс — новый синтаксис диапазонов во всех функциях | reject |
| B5 | паддинг 32px при нестандартном размере шрифта браузера | low | `PROSE_INLINE_PADDING_PX` — допущение до изменения (HEAD `sizes.ts:37`); касается только изменённого корневого шрифта; фикс — единицы rem во всей геометрии | reject |
| B6 | случайная justified-галерея: `sizes` по среднему аспекту всего пула | medium | `averageAspect` пула был до изменения (HEAD `build-data.ts`); не вызвано 7.1e | defer (triage) |
| B7 | justified без JS (flex) может быть шире подсказки | medium | раскладка без JS и её `sizes` — до изменения; 7.1e меняла только пороги колонок | defer (triage) |
| B8, E2, V-o1 | Wrap Around при `layout.prose` ≤ 512 всегда в стопке, а `sizes` обещает float/160px | medium | контейнерный запрос `wrap-around.css:98` держит стопку при inner ≤480; `wrapAroundSizes` ветку не учитывает, пол 160 усилил разрыв; фикс — одна ветка | patch |
| B9, E5, V-o2 | сетка MoreDocuments: деление на `columns` при `auto-fit` ниже 720px контейнера | medium | формула `/ maximum` была до изменения (HEAD `sizes.ts:194`); 7.1e заменила только литералы контейнеров | defer (triage) |
| B10 | masonry MoreDocuments игнорирует width и columns | medium | ветка masonry не тронута (HEAD `sizes.ts:191-192`) | defer (triage) |
| B11 | карточки Portfolio: `auto-fit` схлопывает пустые треки при малом числе альбомов | medium | `cardGridColumns` не знает числа карточек — до изменения | defer (triage) |
| B12 | justified-альбомы: фиксированные 400px при высокой строке | medium | `SURFACE_SIZES.albumGrid` — до изменения; ширина плитки justified = высота строки × аспект, от контейнера не зависит | defer (triage) |
| E-c3 | justified `albumGridSizes` не зависит от `layout.gallery` | false | ширина плитки justified определяется высотой строки и аспектом, не шириной контейнера (`photo-item.astro:52`); критерий матрицы касается мозаики и сеток с колонками | reject |
| B13, E3 | `galleryAsideMaxWidth` для контейнера <1024 берёт aside, а шапка в стопке ниже 1024 шире | medium | контейнер 960: aside 664, в стопке до 928 (`sizes.ts:325`); мозаика подобрана по узкой шапке | patch |
| B14, E-c4 | событие во время перезапуска теряется (`restartInFlight`) | low | подтверждено: Astro 7.4 `dev/restart.js:20` отбрасывает событие во время перезапуска; dev-only, лечится следующим сохранением; фикс — очередь событий | reject |
| B15 | `src/content/config/` (таксономия) не в путях перезапуска | low | `loadTaxonomyConfig` читается в настройке (`files.ts:209`); добавить каталог — прямая правка одного списка | patch |
| B16, E8, V-o4 | `existsSync` перед `readdir`: гонка и недоступный путь как пустой | low | окно между двумя соседними вызовами в настройке; недоступный каталог контента — неподдерживаемое состояние; фикс требует сузить гейт | reject |
| B17 | `docs/more-documents.md` всё ещё называет 680/960 пределами | low | строки 120-121 — прямая правка | patch |
| E6 | пустой подкаталог в `src/overrides` не перезапускает dev | low | сборка его отвергает (`points.ts:57-62`); пустой каталог — не повседневное действие | reject |
| E7 | относительные пути событий watcher | false | watcher Vite отдаёт абсолютные пути; тот же `path.resolve(file)` у подсказки `site.yaml` (`index.ts:383`) работает с 6.19b | reject |
| E9, V-o3 | строка в кавычках в значении промежутка проходит | low | `8px "junk"` — авторская ошибка, браузер отбросит декларацию; фикс — разбор строк в `tokenValues` | reject |
| E10 | переполнение числа px | low | значения вида `1e309px` regex не пропускает (`\d+(\.\d+)?`), длинные цифры — не реальная тема | reject |
| E-c1 | `fluidUntil` округляет 751.92 вверх: на 784px `sizes` обещает 3 колонки при 2 | low | подтверждено для prose 514 + outside 28 + gap 16; фикс прямой (`Math.floor`) | patch |
| E-c5 | гейт пропускает `issues[0]`: `parseGalleryProps`, `parseWrapAroundProps` форматируют сами | medium | `gallery/schema.ts:173`, `wrap-around/schema.ts:141`; критерий «нет ручного форматирования ZodError» | patch |
| V2 | контейнер карточек Portfolio не проверен | — | пробел проверки | patch |
| V3 | равенство `sizes` мозаики и сетки на нестандартной ширине не проверено | — | пробел проверки | patch |
| V4 | ширина `wide` MoreDocuments (`--container-standard`) не проверена | — | пробел проверки; проверка по CSS ядра без e2e | patch |
| V5 | ветка контактов после 1000px без числовых проверок | — | пробел проверки | patch |
| V6 | перезапуск по favicon при перенесённом `publicDir` не проверен | — | пробел проверки; юнит с `publicDir: 'static'` | patch |
| V7 | синтаксическая ошибка необязательного файла у потребителей без пути | — | пробел проверки | patch |
| V8 | путь поля в ошибках реестра и леджера не проверен | — | пробел проверки | patch |

## Verification

**Commands:**
- `pnpm --filter @picasso-ai/astrum-scena test -- sizes album-intro yaml-file index` -- зелёные;
  откат каждой правки роняет свой тест (регрессия и позитивный контроль — в этом разделе по каждому).
- `pnpm check` -- зелёный.
- `pnpm build` -- зелёный.

**Регрессия и позитивный контроль:**
- Гейт `yaml-file.test.ts` прогнан по версиям HEAD: ловит `featured.ts`, `image-sets.ts`,
  `place-gps-bounds.ts`, `factcheck-io.ts` (ENOENT рядом с YAML) и `variant-css.ts`,
  `place-gps-bounds.ts`, `factcheck.ts`, `masters.ts` (сообщение из ошибки `safeParse`); на текущем
  дереве пуст.
- `sizes.test.ts`: старая формула порогов даёт 245px на ширине 490 при gap 16 (тест ждёт 490), старый
  Wrap Around — 130px при `width: 20` и prose 680 (тест ждёт ≥160); `album-intro.test.ts` показывает, что мозаика
  шапки 1024 выше текста шапки 1384. Откат кода целиком не прогонялся: тесты импортируют новые
  экспорты (`galleryAsideMaxWidth`, опции `gap`/`mobileFirstOnly`).
- `index.test.ts`: без слушателя `add`/`unlink` `emitted` пуст, тест падает; правка существующего
  файла и путь вне наблюдения перезапуска не дают.
- `pnpm check` (3030 тестов) и `pnpm build` зелёные на итоговом дереве; в `demo/dist` `sizes` галерей
  учитывают gap (`calc((100vw - 40px) * 0.5)` при `small` 8px).

**Проводка в компонентах (после проверки оркестратора):** каждый аргумент убран один раз, тест упал,
правка возвращена. Команда — `npx vitest run <тест>` из `packages/core`.
- `gallery.astro` без `contentGaps: loadContentGaps(siteRoot)` → `components/blocks/gallery.render.test.ts`
  «counts the columns with the theme's px of the gap»: `expected '(max-width: 512px) calc(100vw - 32px)…'
  to contain '(100vw - 48px)'`.
- `album-grid.astro` с `albumGridSizes(resolved)` → `components/portfolio/components.test.ts` «sizes the
  cells from the album page's container in the site's layout»: html без `sizes="(max-width: 775px) …"`
  контейнера 1920.
- `album-intro.astro` с `mosaicLayout(…)` без `headerWidth` → тот же файл, «fits the mosaic to the
  header of the album page's container…»: `expected '<div class="album-intro" …' to contain
  '--mosaic-tile:88px'`.
- `contacts.astro` без `site.layout.medium` → `components/contacts-page.test.ts` (рендер страницы с
  `layout.medium: 1200`): html без `sizes="(max-width: 767px) calc(100vw …"` от 1200.
- `more-docs/resolve.ts` без `siteConfig.layout` → `lib/content/more-docs/resolve.test.ts`:
  `expected '(max-width: 640px) 100vw, 400px' to be '(max-width: 640px) 100vw, 534px'`.

**Поломки продуктового кода (оркестратор, 2026-12-10):** каждая правка сломана в одном месте
(`perl -0pi` по копии файла), `pnpm vitest run <тест>`, файл возвращён из копии; дерево после прогонов
совпало с исходным (`git diff --stat` 42 файла, 739/336 до и после).
- R1 `gallerySizes`: `resolveActualColumns(columns, width, 0)` → `sizes.test.ts` 2 падения («assumes the
  grid's own column count…320 to 2560px», «keeps one column up to the threshold the gap moves»).
- R2 `mobileFirstOnly` выключен (`false && isMobileContainer`) → «gives the first cell the whole width…».
- R3 пол Wrap Around 0 вместо 160 → «never asks for less than the 160px…».
- R4 ширина текста рядом с мозаикой от `DEFAULT_HEADER_WIDTH_PX` → `album-intro.test.ts` «fits the
  mosaic beside the text of the header of the site's gallery width». (Поломка одного предела ширины
  мозаики тест не роняет: при широкой шапке предел не связывает — проверено.)
- R5 `moreDocumentsSizes` `wide` → 1200 → «takes the containers from the site's layout…».
- R6 `galleryAsideContainerWidth` с 1440 → 2 падения (`album-intro.test.ts`, `sizes.test.ts` «follows the
  site's container…»).
- R7 `build-data.ts` `gap: undefined` → `build-data.test.ts` «counts the columns with the theme's px…».
- R8 `content-gaps.ts` принимает не-px → 2 падения `content-gaps.test.ts`.
- R9 без `server.watcher.on('add', restart)` → `index.test.ts` «restarts the setup when…».
- R10 `readOptionalYaml` без ветки `ENOENT` → `yaml-file.test.ts` «reads a file the site has and gives
  undefined…».
- W1–W5 (проводка в компонентах, выше) повторены оркестратором на итоговых тестах: каждая роняет свой тест.

**После ревью (одна поломка продукта на проверку, тест упал, правка возвращена; `npx vitest run <тест>`
из `packages/core`):**
- `tokens-plugin.ts` без вызова `parseContentGaps` → `theme/tokens.test.ts` «fails on a content gap that is not in px, with no Gallery on the site».
- `wrapAroundSizes` без возврата стопки при prose ≤ 480 → `sizes.test.ts` «stays stacked at every viewport in a prose of 480px or less».
- `galleryAsideMaxWidth` только по боковой колонке → `sizes.test.ts` «follows the site's container…» (`galleryAsideMaxWidth(960)` 664 вместо 928).
- `fluidUntil` снова `Math.round` → `sizes.test.ts` «never samples a width above the breakout cap» (и две строки с `1068px`).
- `dev-restart.ts` без `src/content/config` → `index.test.ts` «restarts the setup when a replacement point, a content file or the favicon file comes or goes».
- `parseGalleryProps` / `parseWrapAroundProps` со старым форматом `issues[0]` → `gallery/schema.test.ts`, `wrap-around/schema.test.ts` (формат `… props: <path>: `) и гейт `yaml-file.test.ts` «finds no message built from a safeParse error»; гейт отмечает и HEAD-версии обоих файлов.
- `album-cards.astro` без `container` → `components.test.ts` «sizes the cards from the Portfolio index's container…» (masonry и grid, контейнер `medium: 1000`).
- `album-intro.astro` с `albumGridSizes(…)` без контейнера → `components.test.ts` «fits the mosaic to the header…»: `sizes` мозаики и сетки при 1920 расходятся.
- `more-documents.css` снова `1200px` → `content-surfaces.test.ts` «caps the wide block with the layout.standard token, not a px literal».
- `contactsAsideSizes` без участка выше 1000px → `sizes.test.ts` «follows the site's layout.medium past the 1000px…» (литерал для `medium: 1200`, 257px на 1100).
- favicon из `public/` вместо `config.publicDir` → `index.test.ts` «restarts on the favicon file in the site's own publicDir».
- `readOptionalYaml` без пути файла в ошибке разбора → «names the file of broken YAML» в `featured-home.test.ts`, `image-sets.test.ts`, `place-gps-bounds.test.ts`, `factcheck-io.test.ts` (все четыре).
- `ledger.ts` / `masters.ts` через `schema.parse` вместо `validate()` → `sync.test.ts` «names the line and the field of an invalid ledger entry» (`…:2: invalid publication ledger entry: publicOrigin: `) и `jsonl.test.ts` (`…:2: invalid registry row: masterSha256: `).
