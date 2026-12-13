---
title: '`sizes` галерей и альбомов следует строкам раскладки'
type: 'bugfix'
created: '2026-12-13'
status: 'draft'
route: 'dispatch'
review_loop_iteration: 0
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
- Демо: статичная justified (`reading-the-light`), случайная (`three-legs-and-a-head`), альбомы
  `coastal-light`, `panoramas`.

## Tasks & Acceptance

**Execution:**

- [ ] `packages/core/src/lib/portfolio/flex-justified.ts` (+ тест) -- модель flex-wrap (Design Notes).
- [ ] `packages/core/src/lib/portfolio/sizes.ts` -- ступенчатая огибающая; `sizes` justified-галереи без JS
  и статичной (наибольшая из модели flex и `resolveGalleryJustified`); `sizes` justified-альбома по
  фотографиям; удалить `SURFACE_SIZES.albumGrid`, если без читателей.
- [ ] `packages/core/src/lib/blocks/gallery/build-data.ts` -- худшее среднее для шаблона случайной; огибающая
  для статичной; копии `<noscript>` случайной с огибающей flex по `active`.
- [ ] `album-grid.astro`, `album-intro.astro` -- `sizes` каждой фотографии из одной функции.
- [ ] `e2e/image-sizes.spec.ts` -- добавить галереи (с JS и без) и альбомы.
- [ ] `CHANGELOG.md`, `deferred-work.md` (записи B6, B7, B12 7.1e закрыть).

**Acceptance Criteria:**

- [ ] Случайная justified-галерея не обещает ячейке меньше, чем та рисует для любой выборки из пула.
- [ ] Justified-галерея без JS получает `sizes` не меньше своей раскладки; статичная — не меньше и
  раскладки клиента.
- [ ] Justified-альбомы берут `sizes` из геометрии строки; сетка и мозаика делят подсказку по фотографии.
- [ ] e2e-охрана падает, если галерея или альбом демо обещает меньше нарисованного.

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Design Notes

- **Худшая выборка.** Клиент кладёт ячейку не шире `target × aspect`, `target` обратно пропорционален
  среднему аспекту выборки. Худшее среднее для ячейки с аспектом `a` -- `(a + сумма k−1 наименьших
  аспектов остального пула) / k`, `k = randomCount`; идёт в `gallerySizes` как `averageAspect`.
- **Модель flex** (галерея: h = 220, рамка `framePx`; альбом: h = `targetRowHeight`). Внешняя ширина
  элемента `h·a + 2f`; строка берёт элементы, пока сумма с gap ≤ W (элемент шире W -- один, ширина
  `W − 2f`). Спейсер -- последний элемент ширины 0 со своим gap: не влез -- уходит на новую строку, и
  последняя строка фото растягивается. Полная строка: `a·(W − gaps − 2f·n) / S`; строка со спейсером: `h·a`.
- **Ступени.** Обход вьюпортов 1…L, ступень растёт, пока max/min ширин ≤ 1.25, и даёт
  `(max-width: Vpx) ⌈max⌉px`; последняя без условия. Точные `calc` по составу строк дали бы десятки
  отрезков на фото (×2 с мозаикой).

## Verification

**Commands:**

- `pnpm --filter @picasso-ai/astrum-scena test -- sizes flex-justified build-data components` -- зелёные.
- `pnpm test:e2e -- image-sizes`, `pnpm check`, `pnpm build` -- зелёные.
