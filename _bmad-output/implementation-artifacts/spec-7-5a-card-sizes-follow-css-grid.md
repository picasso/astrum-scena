---
title: '`sizes` карточек следует сетке CSS'
type: 'bugfix'
created: '2026-12-13'
status: 'done'
baseline_commit: '1508074254e86d3a84d7cf031817be7fc2a600ee'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

Objective (история 7.5, часть a — критерии 3, 4 и 5; затем 7.5b, после неё ядро выпускается как `0.7.5`):

- Delivery context: владелец любого сайта на ядре и его зрители на экранах 1x.
- Primary outcome: карточки MoreDocuments (сетка и masonry) и Portfolio не обещают браузеру меньше,
  чем рисуют.
- Why it matters: ревью 7.1e нашло, что обложка приходит вдвое мельче своей ширины.

**Problem:** сетка MoreDocuments делит ширину на `columns`, хотя ниже 720px контейнера `card-grid.css`
раскладывает `auto-fit`; masonry MoreDocuments всегда обещает 25vw, без `width` и `columns` блока;
карточки Portfolio считают колонки без числа альбомов, а `auto-fit` схлопывает пустые треки.

**Approach:** `sizes` карточки считается от тех же величин, что и CSS: ширина контейнера блока по вьюпорту,
колонки по формуле `card-grid.css` (с числом карточек) или multicol `card-masonry.css`, промежуток; точная
ширина ячейки на каждом диапазоне вьюпортов, как уже делает `galleryAsideColumnSizes`. Новый e2e сравнивает
в браузере вычисленный `sizes` карточек с нарисованной шириной; 7.5b расширит его на галереи и альбомы.

## Boundaries & Constraints

**Always:** `sizes` карточки ≥ её нарисованной ширины на любом вьюпорте. Геометрия — чистые функции в
`sizes.ts`. Изменения поставляемых файлов — в `[Unreleased]` `CHANGELOG.md`.

**Never:** не менять вид карточек (CSS, разметку) — только `sizes`; не трогать `SURFACE_MEDIA` (потолок
файлов); не трогать галереи и альбомы (7.5b); не ставить версию ядра.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Сетка MD узкая | `width: prose` (680), 4 колонки, gap 16, 4 карточки, вьюпорт 680 | контейнер 648 < 720 → `auto-fit`: 2 трека по 316px, не 170 | — |
| Сетка MD, одна карточка | `auto-fit`, одна карточка, контейнер 700 | 700px | — |
| Сетка MD широкая | `width: medium` (960), 3 колонки, gap 16, вьюпорт 1400 | ровно 3 колонки: ⌈(960 − 32) / 3⌉ = 310px | — |
| Masonry MD | `width: wide`, `columns: 1`, вьюпорт 1000 | 968px, не 25vw | — |
| Masonry MD, 3 колонки | `width: medium` 960, minColumnWidth 300, gap 16 | 3 колонки по 309.33 → 310px при вьюпорте ≥ 992 | — |
| Portfolio, один альбом | grid, основная колонка 619px | ~619px, не ~302 | — |
| Portfolio, много альбомов | grid, 3 колонки, ≥ 720px колонки | как сейчас | — |

</frozen-after-approval>

## Code Map

- `packages/core/src/lib/portfolio/sizes.ts` -- `moreDocumentsSizes` (сетка `min(800, container / columns)`,
  masonry -- литерал `25vw`/`SURFACE_SIZES.documentCard`, list -- `documentListItem`, не трогать);
  `cardGridColumns(width, {columns, gap})` -- `auto-fit` 220px ниже 720 без числа карточек;
  `masonryColumns`; `galleryAsideColumnSizes` + `cellExpression` -- образец обхода вьюпортов со
  слиянием диапазонов и `calc` в текучих режимах, `px` в фиксированных; `linearSizeValue`.
- `packages/core/src/components/card-grid.css` -- `repeat(auto-fit, minmax(min(100%, 220px), 1fr))` ниже
  720px контейнера (`.card-grid-frame`), пустые треки схлопываются; ровно `columns` от 720px.
- `packages/core/src/components/card-masonry.{astro,css}` -- multicol: `column-width` = `minColumnWidth`
  (у MoreDocuments -- `site.portfolio.masonry.minColumnWidth`, config по умолчанию), `column-count` =
  `columns`, `column-gap` = gap; пустые колонки остаются.
- Контейнер MoreDocuments (`components/content/more-documents.css`, `layouts/base.css`, Tailwind
  `border-box`): `prose` -- внутри `.content--prose`: `min(100vw, layout.prose) − 32`; `medium`/`wide` --
  блок 100vw с паддингом 16 (`--container-pad`), внутренний `min(100vw − 32, layout.medium |
  layout.standard)` (без вычета паддинга из `layout.*`).
- `packages/core/src/lib/content/more-docs/resolve.ts:95` -- зовёт `moreDocumentsSizes`; знает
  `selected.length`, `siteConfig.layout`, `siteConfig.portfolio.masonry`.
- `packages/core/src/components/portfolio/album-cards.astro` -- Portfolio: `cardGridColumns` в
  `galleryAsideColumnSizes` без `albums.length`; masonry Portfolio верна (колонки не схлопываются).
- Тесты: `lib/portfolio/sizes.test.ts`, `components/portfolio/components.test.ts`,
  `components/content-surfaces.test.ts`, `lib/content/more-docs/*.test.ts`. e2e: `e2e/*.spec.ts`, пути и
  ожидания из `e2e/content.ts`, `e2e/helpers.ts` (не литералы). Демо: `moreDocs.article` -- masonry,
  `medium`, 3 колонки, gap 16; индекс Portfolio.

## Tasks & Acceptance

**Execution:**

- [x] `packages/core/src/lib/portfolio/sizes.ts` -- `cardGridColumns` принимает число карточек и ограничивает
  им `auto-fit`; `moreDocumentsSizes` для сетки и masonry обходит вьюпорты с шириной контейнера своего
  `width`, колонками `cardGridColumns`/`masonryColumns`, gap и числом карточек и даёт точную ширину ячейки
  на каждом диапазоне (без потолка 800: файлы ограничивает `SURFACE_MEDIA`); удалить записи
  `SURFACE_SIZES`, оставшиеся без читателей.
- [x] `packages/core/src/lib/content/more-docs/resolve.ts` -- передать число карточек, `layout` сайта, gap и
  `portfolio.masonry.minColumnWidth`.
- [x] `packages/core/src/components/portfolio/album-cards.astro` -- передать `albums.length`.
- [x] `sizes.test.ts` и тесты компонентов -- каждая строка матрицы.
- [x] `e2e/image-sizes.spec.ts` -- на странице статьи демо (masonry MoreDocuments) и индексе Portfolio при
  вьюпортах 375, 800, 1100, 1440: для каждой видимой картинки карточки значение её `sizes`, вычисленное в
  браузере (первое совпавшее медиаусловие через `matchMedia`, длина -- шириной пробного элемента), ≥
  нарисованной ширины − 1px. Позитивный контроль: на каждой поверхности проверена хотя бы одна картинка.
  Вычислитель -- в `e2e/helpers.ts`, чтобы 7.5b добавила поверхности.
- [x] `CHANGELOG.md` -- запись в `[Unreleased]`; `deferred-work.md` -- записи B9, B10, B11 7.1e закрыть.

**Acceptance Criteria:**

- [x] Сетка MoreDocuments считает колонки как `card-grid.css`: `auto-fit` ниже 720px контейнера,
  промежуток и число карточек.
- [x] Masonry MoreDocuments учитывает `width` и `columns` блока, как `card-masonry.astro`.
- [x] Карточки Portfolio учитывают число альбомов: `auto-fit` с одним альбомом не даёт обложке половину
  ширины.
- [x] `e2e/image-sizes.spec.ts` в CI падает, если карточка MoreDocuments или Portfolio демо обещает меньше
  нарисованного.
- [x] `pnpm check` и `pnpm build` зелёные; новый e2e зелёный.

## Implementation Notes

- `SURFACE_SIZES.portfolioCard` удалён (читателей нет); `documentCard` остаётся — его читает запасной
  `sizes` карточек индексов статей и курсов (`build-data.ts`), вне объёма 7.5a.
- Общий обход вьюпортов MoreDocuments — `fluidColumnSizes` в `sizes.ts`: контейнер `100vw − 32px` до
  своего потолка (`layout.prose − 32`, `layout.medium`, `layout.standard`), `px` выше.
- Полоса прокрутки и дробный вьюпорт: `fluidColumnSizes` и `galleryAsideColumnSizes` берут наименьшее
  число колонок по ширинам контейнера от вьюпорта до вьюпорта − `SCROLLBAR_ALLOWANCE_PX` (17px); текучий
  диапазон MoreDocuments длится на 17px дольше, а условие стопки `.gallery-aside` — `(max-width:
  1023.98px)`, чтобы дробный вьюпорт под брейкпоинтом 1024 не взял формулу колонки. Подсказка может
  превышать ячейку не больше чем на 17px / число колонок.

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind B, edge E, verification-gap V).

| Находка | Вердикт | Доказательство | Маршрут |
|---|---|---|---|
| B1, E3, E9, V-o2: классическая полоса прокрутки (15px) у порога колонок | medium | `fluidColumnSizes` считает колонки от `v − 32`, а контейнер с полосой уже на 15px: на 488px prose-сетка рисует одну дорожку 441px при `sizes` 220px; до изменения там было `100vw`, то есть окно внесено этим изменением | patch |
| B2, E1, E10, V-o1: дробный вьюпорт между `(max-width: Npx)` и настоящим порогом | medium | на 487.5px совпадает следующее условие (две колонки, ~220px), а CSS рисует одну дорожку 455.5px; тот же корень, что у полосы: колонки считаются ровно на целом вьюпорте; запас на полосу покрывает и дробь | patch (с предыдущей) |
| E2, E11: одинокий альбом Portfolio на 1034.5px | medium | с `count: 1` до 720px колонки одна дорожка, с 720 — три; `galleryAsideColumnSizes` переключается на целом вьюпорте, дробь и полоса дают ~229px при дорожке ~720px; скачок появился из-за числа карточек | patch (тот же запас в `galleryAsideColumnSizes`) |
| B3, E4: паддинг 32px при другом корневом размере шрифта | low | допущение `PROSE_INLINE_PADDING_PX` было до изменения (HEAD `sizes.ts:37`, триаж 7.1e B5); затрагивает только изменённый корневой шрифт; исправление — rem во всей геометрии `sizes.ts` | reject |
| B4: `object-fit: cover` в сетке карточек с `ratio` рисует фото шире рамки | medium | `card.css:58` кадрирует обложку, а `sizes` описывает рамку; так было и до изменения (литералы `SURFACE_SIZES`, HEAD), изменение его не вызвало | defer |
| B5: `<source>` с иным `sizes`, чем `<img>` | false | `responsive-picture.astro:26` ставит `sizes={model.sizes}` и на `<source>`, и на `<img>` (`:33`) — подсказка одна | reject |
| B6, E8, E12: картинка без `sizes` выпадает из e2e | low | селектор `img[sizes]` и пропуск пустого значения в `imageSizesChecks` молча убирают картинку; позитивный контроль требует только одну | patch |
| B7, V2: e2e не проходит ни одну сетку (обе поверхности демо — masonry) | medium | `site.lock.yaml:187` — masonry у статьи, Portfolio демо — masonry; сетка MoreDocuments есть на странице Blocks (`blocks.en.mdx`, frontmatter `moreDocs`) | patch (страница Blocks, вьюпорт 500) |
| V1: тест резолвера не ловит потерю числа карточек и gap | medium | пять статей демо и gap 16 дают ту же строку при `count = columns`; `resolve.test.ts:38` | patch |
| B8: спеков детей нет в диффе | false | `spec-7-5a-…md` и `spec-7-5b-…md` лежат в `_bmad-output/implementation-artifacts/`; из диффа ревью их исключил сценарий (спек идёт только edge-слою как claims) | reject |
| E5: сумма промежутков больше контейнера даёт отрицательный px | low | нужны ≥ 20 колонок с gap 64 в 1200px; схема допускает, но сайты так не настраивают; исправление — новая защита | reject |
| E6: `parseSizes` и условие с `and` | low | ядро не выпускает `and` (все функции `sizes.ts` дают одно `(max-width: N)`), а неверный разбор даёт пробу шириной 0 и громкое падение, не пропуск | reject |
| E7: процентная длина в `sizes` | low | ядро не выпускает процентов в `sizes`; хелпер проверяет только строки ядра | reject |

## Verification

**Commands:**

- `pnpm --filter @picasso-ai/astrum-scena test -- sizes components content-surfaces more-docs` -- зелёные.
- `pnpm test:e2e -- image-sizes` -- зелёный.
- `pnpm check`, `pnpm build` -- зелёные.

Для каждой новой проверки -- регрессия и позитивный контроль, демонстрация поломки записывается сюда.

- Unit: `sizes.test.ts` сверяет `sizes` с моделью CSS на вьюпортах 320–1920 и их +0.5, без полосы и с
  полосой 15px, для grid и masonry, трёх ширин, 1–4 колонок и 1/2/5 карточек, и так же — карточки Portfolio
  grid с 1/2/6 альбомами: подсказка не меньше нарисованного.
- e2e, поломка: masonry MoreDocuments временно возвращена к литералу `SURFACE_SIZES.documentCard` —
  `pnpm test:e2e image-sizes` упал: «MoreDocuments of an article at 1100px: … drawn at 307.33px» при
  `sizes` 275px. Портфолио демо — masonry (верна и до правки), поэтому поломку grid Portfolio e2e на демо
  не показывает; её ловят `sizes.test.ts` и `components.test.ts`.
- Unit, поломка: `cardGridColumns` без ограничения числом карточек (`Math.max(1, fit)`) — `vitest run
  sizes.test.ts components.test.ts` упал в 5 тестах (одна карточка auto-fit, обход 320–1920, схлопывание треков,
  одинокий альбом Portfolio в `sizes.test.ts` и `components.test.ts`); правка отменена.
- Позитивный контроль: на каждой поверхности и вьюпорте проверена хотя бы одна картинка (`toBeGreaterThan(0)`).
- Unit, поломка (ревью 1): в `fluidColumnSizes` колонки по голому вьюпорту (без вычета
  `SCROLLBAR_ALLOWANCE_PX`) — `vitest run sizes.test.ts -t "scrollbar or a fractional"` упал: «grid prose
  1x2 at 487.5 (scrollbar 0): 219.75 for 455.5»; правка отменена.
- Unit, поломка (ревью 2): в `galleryAsideColumnSizes` колонки по `galleryAsideContainerWidth(v)` без
  запаса — `vitest run sizes.test.ts -t "lone Portfolio album its whole track"` упал: 229.29 при треке
  719.875 на 1034.5px; правка отменена.
- e2e, поломка (ревью 3): `resolve.ts` отдаёт карточкам `sizes: ""` — `pnpm test:e2e --no-demo-checks
  image-sizes` упал: «MoreDocuments of an article at 375px: … has a sizes» и то же для сетки blocks;
  правка отменена.
- e2e, поломка (ревью 4): `cardGridColumns` всегда возвращает `columns` (сетка делит на колонки, как до
  7.5a) — `pnpm test:e2e --no-demo-checks image-sizes` упал только на сетке blocks: «at 375px: … drawn at
  341px» при `calc((100vw - 64px) / 3)`; правка отменена.
- Unit, поломка (ревью 5): `resolve.ts` передаёт `count: config.columns ?? selected.length` — `vitest run
  more-docs` упал в «counts the cards of a grid limited to one»; `gap` подменён на 16 — упал «passes the
  block's own gap»; обе правки отменены.
- Итоговое дерево (после правок ревью и правки типа в `resolve.test.ts`): `pnpm check` — зелёный (3274 теста),
  `pnpm build` — зелёный, `pnpm test:e2e image-sizes more-documents album-intro` — 29 passed, 15 skipped;
  в образе Playwright CI `pnpm test:e2e --no-demo-checks visual image-sizes` — 61 passed, 31 skipped, эталоны
  PNG не изменились.
