---
title: '`sizes` галерей и альбомов следует строкам раскладки'
type: 'bugfix'
created: '2026-12-13'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '45ced3b4c5daa9652fd6f75edecbbafebf70160d'
context:
  - '{project-root}/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

Objective (история 7.5, часть b — критерии 1, 2 и 6; последняя часть, после неё ядро выпускается как `0.7.5`):

- Delivery context: владелец любого сайта на ядре и его зрители на экранах 1x.
- Primary outcome: justified-галереи (случайные, статичные, без JS) и justified-альбомы не обещают
  браузеру меньше, чем рисуют.
- Why it matters: ревью 7.1e нашло, что ячейка получает файл вдвое мельче своей ширины.

**Problem:** случайная justified-галерея считает `sizes` по среднему аспекту всего пула, а клиент
раскладывает выборку; без JS галерея рисует flex-раскладку, а `sizes` описывает раскладку клиента;
justified-альбом обещает фиксированные 400px.

**Approach:** раскладки flex-wrap без JS и упаковщик клиента моделируются чистыми функциями при сборке,
`sizes` берёт наибольшую ширину ячейки по вьюпортам ступенями; случайная галерея считает с худшим средним
аспектом выборки (решение владельца 2026-12-13: запас при сборке, не `sizes` из клиента). e2e-охрана
`sizes`, заведённая в 7.5a, расширяется на галереи (с JS и без) и альбомы.

## Boundaries & Constraints

**Always:** `sizes` ячейки ≥ её нарисованной ширины на любом вьюпорте, с JS и без; сетка и мозаика
альбома для одной фотографии получают одинаковые `srcset` и `sizes`. Новая геометрия — чистые функции без
DOM. Изменения поставляемых файлов — в `[Unreleased]` `CHANGELOG.md`.

**Never:** не менять вид (CSS, клиентский упаковщик) — только `sizes`; не трогать `SURFACE_MEDIA`; не
ставить `sizes` из клиента; не ставить версию ядра (её ставит коммит `build(core)` цепочки выпуска).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Случайная выборка | пул: два квадрата и два 3:1, `randomCount: 2`, ширина 648, gap 16 | квадрат обещает ≥ 316px | — |
| Без JS | 800px, gap 16, четыре 3:2, `columns: 3`, статичная | первая строка (две по 392px) — ≥ 392px | — |
| Широкий кадр в альбоме | justified, строка 300, фото 2:1 | ≥ 600px, не 400 | — |
| mobileFirstOnly | prose ≤ 480 | первая ячейка — во всю ширину блока | — |

</frozen-after-approval>

## Code Map

- `packages/core/src/lib/portfolio/sizes.ts` -- `gallerySizes` (justified: `share = aspect / averageAspect /
  count`, потолок W) остаётся формулой раскладки клиента; `albumGridSizes` (justified →
  `SURFACE_SIZES.albumGrid` 400px), `galleryAsideContainerWidth`.
- `packages/core/src/lib/blocks/gallery/geometry.ts` -- `resolveGalleryJustified` (чистый упаковщик клиента),
  `resolveJustifiedTargetRowHeight`, `isMobileContainer`, `averageAspectRatio`.
- `packages/core/src/lib/blocks/gallery/build-data.ts:211-230,316-330` -- `resolveCandidate` считает `sizes` по
  `averageAspect` пула; `active` и `candidates` строятся из одних объектов.
- `packages/core/src/components/blocks/gallery.astro:258-300,327-350` -- flex без JS: basis
  `220 × aspect` (`--gallery-row-height` никто не ставит), grow ∝ aspect, `content-box` + рамка, спейсер
  `::after` (grow 1e6, basis 0); при prose ≤ 480 и `mobileFirstOnly` видна одна первая ячейка (grow 1).
- `packages/core/src/components/portfolio/album-grid.astro`, `photo-item.astro:43-54`,
  `album-layouts/justified.css` -- justified-альбом: flex-wrap, basis `targetRowHeight × aspect`, gap
  `--justified-gap`, спейсер, `min-width: 0`; аспект — роль `albumGrid`. `album-intro.astro:38,52-62` --
  мозаика берёт ту же `albumGridSizes`.
- `packages/core/src/ui/gallery-coordinator.ts:179-193` -- клиент пакует `resolveGalleryJustified` по
  реальной ширине, gap и рамке; ячейка ≤ `min(target·a, W − 2f)`, последняя строка — на `target`. Не
  менять.
- `sizes.ts`: `SCROLLBAR_ALLOWANCE_PX`, `narrowestColumns` (7.5a) -- переиспользовать для допуска полосы
  прокрутки; `galleryAsideContainerWidth` -- ширина ряда альбома `W(V)`.
- Тесты: `lib/portfolio/sizes.test.ts`, `lib/blocks/gallery/build-data.test.ts`,
  `lib/blocks/gallery/geometry.test.ts`; e2e-хелпер `imageSizesChecks` в `e2e/helpers.ts:299`.
- Демо: статичная justified (`reading-the-light`), случайная (`three-legs-and-a-head`), альбомы
  `coastal-light`, `panoramas`.

## Tasks & Acceptance

**Execution:**

- [x] `packages/core/src/lib/portfolio/flex-justified.ts` (+ тест) -- модель flex-wrap (Design Notes).
- [x] `packages/core/src/lib/portfolio/sizes.ts` -- ступенчатая огибающая; `sizes` justified-галереи без JS
  и статичной (наибольшая из модели flex и `resolveGalleryJustified`); `sizes` justified-альбома по
  фотографиям; удалить `SURFACE_SIZES.albumGrid`, если без читателей.
- [x] `packages/core/src/lib/blocks/gallery/build-data.ts` -- худшее среднее для шаблона случайной; огибающая
  для статичной; копии `<noscript>` случайной с огибающей flex по `active`.
- [x] `album-grid.astro`, `album-intro.astro` -- `sizes` каждой фотографии из одной функции.
- [x] `e2e/image-sizes.spec.ts` -- добавить галереи (с JS и без) и альбомы.
- [x] `CHANGELOG.md`, `deferred-work.md` (записи B6, B7, B12 7.1e закрыть).

**Acceptance Criteria:**

- [x] Случайная justified-галерея не обещает ячейке меньше, чем та рисует для любой выборки из пула.
- [x] Justified-галерея без JS получает `sizes` не меньше своей раскладки; статичная — не меньше и
  раскладки клиента.
- [x] Justified-альбомы берут `sizes` из геометрии строки; сетка и мозаика делят подсказку по фотографии.
- [x] e2e-охрана падает, если галерея или альбом демо обещает меньше нарисованного.

## Implementation Notes

- `flex-justified.ts` моделирует строку flex с рамкой вне content-box и спейсером как последним элементом
  (grow 1e6); ячейка шире контейнера сжимается до `W − 2f`.
- `sizes.ts`: `steppedCellSizes` — общая ступенчатая огибающая (ступени по 1.25, вьюпорты ниже 320 входят
  в первую ступень, ширина ячейки на V — наибольшая по раскладкам V−17…V); `justifiedGallerySizes`
  (модель flex, с `client` — и `resolveGalleryJustified` по тем же ячейкам; при `mobileFirstOnly` и prose
  ≤ 480 — `W − 2f`), `worstSampleAverageAspect`, `albumGridSizes(resolved, aspects, container)` теперь
  возвращает `sizes` по фотографиям; `SURFACE_SIZES.albumGrid` удалён (читали только тесты).
- `gallerySizes` для `justified` берёт меньшее число колонок по допуску полосы прокрутки
  (`narrowestColumns`) и продлевает fluid-диапазон на 17px; `rect`/`square` не тронуты.
- `build-data.ts`: `sizes` justified-ячеек ставятся после упорядочивания по аспектам `width/height`
  кандидата (тем же, что читают CSS и клиент); `<noscript>`-копии случайной — отдельные объекты.
- `GALLERY_FLEX_ROW_HEIGHT_PX = 220` в `geometry.ts`; тест сверяет его с `gallery.astro`.
- e2e ждёт `data-gallery-ready` (класс `--justified-ready` снимается в мобильном режиме);
  `evaluate` при `javaScriptEnabled: false` работает, второй контекст не понадобился.
- Регрессии показаны мутациями: среднее пула в `build-data` — падает юнит-тест случайной; без модели
  flex — падают три теста `justifiedGallerySizes` (392px); литерал 400px — падают два теста альбома
  (600px); старые `sizes` галереи и альбома в сборке — e2e краснеет на альбомах и галереях без JS
  (с JS демо-галереи покрывает и старая формула).

## Spec Change Log

## Review Triage Log

Ревью 1 (Codex: blind, edge-case, verification-gap).

| # | Находка | Вердикт | Маршрут | Основание |
|---|---------|---------|---------|-----------|
| 1 | Дробный вьюпорт между `until` и `until+1` попадает в следующую ступень, а раскладка у него как у `until`: альбом на 1023.5px ещё в колонку (800 при подсказке 568), строка галереи переносится внутри пикселя (edge 1–2, blind 1, vgap other) | medium | patch | `steppedCellSizes` (`sizes.ts`) считает max ступени только по её целым вьюпортам; дробные вьюпорты обычны при масштабе 125% |
| 2 | Подсказка случайной галереи переходит на две колонки на 536.25px, а клиент ещё пакует одну (полоса 17px + дробь) (blind 2, edge 3) | low | patch | допуск 17px не покрывает дробную часть вьюпорта, который берёт условие следующего целого; правка — константа `SCROLLBAR_ALLOWANCE_PX` 18 |
| 3 | Модель flex отдаёт всё свободное место строке, где сумма grow < 1 (одинокий портрет) (blind 5, edge 5) | low | patch | CSS распределяет только долю `Σgrow` свободного места; прямая правка `Math.max(1, grow)` в `flex-justified.ts:41` |
| 4 | При `mobileFirstOnly` и prose ≤ 480 скрытые ячейки получают ширину всего блока (blind 6) | low | patch | `justifiedGallerySizes` ставит `W − 2f` всем ячейкам, а CSS показывает только первую (`gallery.astro`, `:not(:first-child)` → `display:none`) |
| 5 | `album-intro` считает media и `sizes` всех фото, даже когда мозаика не помещается (blind 8) | low | patch | вычисление можно перенести под `layout ?`; прямое перемещение |
| 6 | Тесты justified-галереи не проверяют нестандартную `layout.prose` (vgap 1) | gap | patch | удаление `proseOuterWidth` из justified-ветки `build-data.ts` не роняет ни один тест |
| 7 | Тест паритета мозаики сравнивает только `<img sizes>`, не `<source>` (vgap 2) | gap | patch | расширить тест сравнением type/srcset/sizes источников |
| 8 | e2e читает `sizes` только `<img>`, не `<source>` (blind 9) | false | reject | `responsive-picture.astro:26,33` пишет один `model.sizes` и в каждый `<source>`, и в `<img>` |
| 9 | Модель альбома предполагает корневой шрифт 16px (blind 3, edge 6) | low | reject | та же px-модель у `galleryAsideContainerWidth` и всех режимов альбома до 7.5b; занижение только при корневом шрифте < 16px, а пользователи его увеличивают (что даёт запас); правка требует нового параметра |
| 10 | Ряд, где gap исчерпывает ширину, выпадает в ветку высоты `target` упаковщика (blind 4, edge 4, claim) | low | reject | ветка `available ≤ 0` в `geometry.ts:113` достижима только при gap порядка ширины галереи; `--content-gap-*` темы — 0…16px (`demo/src/theme/theme.css:259-263`); правка добавила бы ветку |
| 11 | Худшая выборка сортирует пул для каждого кандидата (blind 7, edge 8) | low | reject | пулы галерей — десятки фото, расчёт раз на сборку галереи; префиксные суммы — переписывание, не прямая правка |
| 12 | e2e случайной галереи с JS не доходит до выборки, где старая формула ошибалась (blind 10) | low | reject | свойство «любая выборка» охраняет юнит-тест `sizes.test.ts:313` (регрессия показана мутацией); детерминированная выборка в e2e требует подмены `Math.random` в демо |
| 13 | Команда проверки в спеке указывает пакет без скрипта `test` (blind 11) | low | reject | правка касается только спеки этой сборки (правило триажа) |
| 14 | Квадратная плитка мозаики кадрирует широкое фото шире подсказки ряда (edge 7) | maybe-false | reject | при подтверждении — `low`: расхождение ~4% (211 против 203px) в плитке мозаики; проверить: ширина плитки `mosaicLayout` против `targetRowHeight` альбома |
| 15 | e2e проверяет пять целых вьюпортов с допуском 1px (edge claim) | false | reject | выборочные вьюпорты — замысел охраны 7.5a (`VIEWPORTS`); полный диапазон проходят юнит-тесты `steppedCellSizes`, обходящие каждый вьюпорт |

## Design Notes

- **Худшая выборка.** Клиент кладёт ячейку не шире `target × aspect`, `target` обратно пропорционален
  среднему аспекту выборки. Худшее среднее для ячейки с аспектом `a` -- `(a + сумма k−1 наименьших
  аспектов остального пула) / k`, `k = randomCount`; идёт в `gallerySizes` как `averageAspect`.
- **Модель flex** (галерея: h = 220, рамка `framePx`; альбом: h = `targetRowHeight`). Внешняя ширина
  элемента `h·a + 2f`; строка берёт элементы, пока сумма с gap ≤ W (элемент шире W -- один, ширина
  `W − 2f`). Спейсер -- последний элемент ширины 0 со своим gap: не влез -- уходит на новую строку, и
  последняя строка фото растягивается. Полная строка: `a·(W − gaps − 2f·n) / S`; строка со спейсером: `h·a`.
- **Ширина контейнера.** Галерея: `W(V)` как в `gallerySizes` (prose ≤ 480 без выноса); альбом:
  `galleryAsideContainerWidth(V, container)`. Ширина ячейки на вьюпорте V -- наибольшая по ширинам
  контейнера от `W(V − 17)` до `W(V)` (`SCROLLBAR_ALLOWANCE_PX`, урок 7.5a): flex немонотонен по W.
- **Ступени.** Обход вьюпортов 1…L, ступень растёт, пока max/min ширин ≤ 1.25, и даёт
  `(max-width: Vpx) ⌈max⌉px`; последняя без условия. Точные `calc` по составу строк дали бы десятки
  отрезков на фото (×2 с мозаикой).

## Verification

**Commands:**

- `pnpm --filter @picasso-ai/astrum-scena test -- sizes flex-justified gallery` -- зелёные.
- `pnpm test:e2e -- image-sizes`, `pnpm check`, `pnpm build` -- зелёные.

**Регрессии и положительные контроли (демонстрируются в реализации):**

- Юнит-тесты по строкам матрицы I/O: вернуть `averageAspect` пула вместо худшего -- падает квадрат 316px;
  убрать модель flex из огибающей -- падает 392px; вернуть `SURFACE_SIZES.albumGrid` -- падает 600px.
- e2e: без JS (контекст `javaScriptEnabled: false`) проверка видит `<noscript>`-ячейки (число > 0);
  вернуть старую `sizes` галереи или альбома -- e2e краснеет на демо. Если `evaluate` при выключенном JS
  недоступен, ширины снимаются в нём через локатор, а обещание считается во втором контексте с JS.
