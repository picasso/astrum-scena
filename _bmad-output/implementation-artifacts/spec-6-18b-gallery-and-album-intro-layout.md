---
title: 'sizes галереи с учётом обрезки и ширины prose, раскладка мозаики описания альбома'
type: 'bugfix'
created: '2026-12-03'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '770e436aba5ce05bcf60bfde88d3d0e8e9fecce0'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `sizes` ячеек Gallery `rect`/`square` считает ширину ячейки, хотя `object-fit: cover`
растягивает широкий кадр шире ячейки (панорама 3:1 в квадрате показывает треть кадра, а браузер
берёт файл в три раза меньше нужного); `wrapAroundSizes` зашивает prose 680 px вместо `layout.prose`
сайта. Мозаика описания альбома (до 480 px) прячется только на контейнере <640 px, поэтому на
640–830 px тексту остаётся меньше 320 px; а когда минимальные плитки не помещаются даже рядом с
текстом, суженным до 320 px, мозаика остаётся выше текста (6 фото и 4 строки: 118 px против 96).

**Approach:** `gallerySizes` умножает долю ячейки на коэффициент обрезки
`max(1, аспект кадра / аспект рамки)` (рамка `rect` 3:2, `square` 1:1; `justified` не обрезает);
`wrapAroundSizes` получает `layout.prose` сайта так же, как Gallery. Мозаика описания альбома
уходит, когда контейнер не оставляет тексту 320 px рядом с ней, и не показывается, когда выше
суженного текста больше чем на ряд плиток. Часть 6.18b истории 6.18 (критерии 3, 4, 5 и
снимки своей части — 10).

**Decision (владелец, 2026-12-03):** узкий контейнер — мозаика прячется ниже порога своего альбома
`ширина мозаики + 2rem + 320` px, посчитанного при сборке (scoped `@container` у экземпляра), без
уменьшения плиток и без переноса над текстом (вариант 1A).

**Decision (владелец, 2026-12-03, пересмотр 2A после просмотра эталонов):** мозаика может быть выше
оценки текста рядом с ней не больше чем на один ряд плиток с зазором (`tile + gap` её раскладки);
только при большем перевесе она не показывается. 2A («ни пикселя выше») убрал мозаику у `monochrome`
и `panoramas` из-за 22 px — так нельзя. Шапка без мозаики (по высоте или потому, что текст короче
трёх строк) не растягивает текст в одну длинную строку: колонка текста — самая широкая, при которой
текст по оценке занимает не меньше трёх строк, но не уже 320 px и не шире шапки. Скрытие на узком
контейнере (1A) по-прежнему отдаёт тексту всю ширину.

## Boundaries & Constraints

**Always:**
- Новый `sizes` не меньше видимой ширины кадра ни на одном вьюпорте (без мыла); коэффициент
  обрезки — по геометрии производной из каталога, как сейчас берётся `aspect`.
- Wrap Around не обрезает кадр (`height: auto`) — для него меняется только ширина prose.
- Ширины prose — из `site.layout.prose`; ядровое значение по умолчанию остаётся для вызовов без
  контекста.
- Мозаика и плитки остаются в границах владельца: плитка 56–88 px, мозаика ≤ половины шапки,
  форма ≤ 2.5:1, насыщенность 15 %.
- Изменённые визуальные эталоны перерисованы только в образе (`pnpm test:e2e:docker:update`, при
  необходимости `--update-snapshots=all` с возвратом не связанных снимков к HEAD); diff PNG
  показывается владельцу до коммита.

**Never:**
- Не поднимать версию ядра и не открывать секцию `0.6.18` (выпуск — после 6.18c).
- Не менять раскладку самих галерей, Wrap Around, сетки альбома и их CSS-геометрию; не трогать
  `albumGridSizes` (мозаика делит с сеткой кэш файлов).
- Не уменьшать плитку мозаики ниже 56 px и не обрезать мозаику `overflow`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Панорама в квадрате | `square`, кадр 3:1 | доля ячейки в `sizes` ×3 (во всех диапазонах и в фикс. px) | N/A |
| Портрет в `rect` | кадр 2:3, рамка 3:2 | коэффициент 1, `sizes` как сейчас | N/A |
| Justified | любой кадр | `sizes` как сейчас | N/A |
| Prose сайта 960 | Wrap Around 45 % | ветки считаются от 960/928 px, а не 680/648 | N/A |
| Контейнер 700 px | мозаика 480 px | мозаика скрыта, текст во всю ширину | N/A |
| Контейнер ≥ ширины мозаики + 32 + 320 | любой альбом | как сейчас | N/A |
| Чуть выше текста | 8 фото, текст 4 строки при 320 px (мозаика 118 px, текст 96) | мозаика показана, текст сужен | N/A |
| Выше больше чем на ряд | 12 фото, текст 3 строки при 320 px (3 ряда, 180 px против 72) | мозаики нет, текст в колонке ≥ 3 строк, не уже 320 px | N/A |
| Короткий текст без мозаики | 136 символов, мозаика не показана | текст в несколько строк, а не в одну строку во всю шапку | N/A |

</frozen-after-approval>

## Code Map

- `packages/core/src/lib/portfolio/sizes.ts` -- `gallerySizes` (опции `aspect`, `averageAspect`,
  `proseOuterWidth`; доля `share`), `wrapAroundSizes` (константы `PROSE_OUTER_WIDTH_PX`,
  `PROSE_INNER_WIDTH_PX` зашиты), образец коэффициента — `contactsAsideSizes(width, cropScale)`.
- `packages/core/src/lib/contact/aside.ts:22` -- `contactsAsideCropScale`: та же формула
  `max(1, photo / frame)`; переиспользовать идею, не импорт из contact.
- `packages/core/src/lib/blocks/gallery/build-data.ts:203-226` -- `resolveCandidate` берёт `aspect`
  из `derivatives[0]` и зовёт `gallerySizes`; сюда — аспект рамки по `props.layout`.
- `packages/core/src/components/blocks/gallery.astro:241-262` -- рамки `rect` 3/2, `square` 1/1,
  `object-fit: cover`; источник аспектов рамки (вынести в константу рядом с `geometry.ts`).
- `packages/core/src/lib/blocks/wrap-around/view-model.ts:58,148` -- `WrapAroundContext` без prose;
  `wrapAroundSizes(width, props.outside)`.
- `packages/core/src/components/blocks/wrap-around.astro:35` -- контекст; добавить
  `proseOuterWidth: site.layout.prose`, как в `gallery.astro:46`.
- `packages/core/src/lib/portfolio/album-intro.ts` -- `mosaicLayout`, `pickLayout` (кандидат с
  `fits: false` на минимальной плитке), `TEXT_MIN_WIDTH_PX`, `COLUMN_GAP_PX`; `MosaicLayout` —
  сюда ширина мозаики/порог для CSS.
- `packages/core/src/components/portfolio/album-intro.astro`, `album-intro.css` -- inline-переменные
  мозаики; `@container (max-width: 639px)` прячет мозаику.
- `packages/core/src/lib/portfolio/album-intro.test.ts:47` -- тест «falls back to the minimum tile…
  when the text is too short» закрепляет нынешний перерост; меняется: такой случай даёт `undefined`.
- `packages/core/src/lib/portfolio/sizes.test.ts`, `lib/blocks/gallery/build-data.test.ts` --
  юнит-тесты `sizes`.
- `e2e/visual.spec.ts` -- полностраничные снимки всех листаемых альбомов в обеих темах; планшет 768
  (контейнер 736) и десктоп 1024 попадают в диапазон 640–830.
- `CHANGELOG.md` `[Unreleased]` -- строки `Fixed`; запись `UPGRADING.md` не нужна (сайт ничего не
  правит, API не меняется).

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/src/lib/portfolio/sizes.ts` -- `gallerySizes` принимает аспект рамки и множит
  долю на коэффициент обрезки для `rect`/`square`; `wrapAroundSizes` принимает `proseOuterWidth`
  -- критерий 3.
- [x] `packages/core/src/lib/blocks/gallery/build-data.ts`, `lib/blocks/gallery/geometry.ts`,
  `components/blocks/gallery.astro` -- аспекты рамок одной константой для CSS-переменной и `sizes`
  -- критерий 3.
- [x] `packages/core/src/lib/blocks/wrap-around/view-model.ts`, `components/blocks/wrap-around.astro`
  -- `proseOuterWidth` в контексте -- критерий 3.
- [x] `packages/core/src/lib/portfolio/album-intro.ts`, `album-intro.astro`, `album-intro.css` --
  порог скрытия по ширине и отказ от мозаики по высоте по решению владельца -- критерии 4, 5.
- [x] юнит-тесты `sizes.test.ts`, `build-data.test.ts`, `album-intro.test.ts` -- строки матрицы;
  плюс `geometry.test.ts`, `wrap-around/view-model.test.ts` и рендер-тест порога в
  `components/portfolio/components.test.ts`.
- [x] `e2e/album-intro.spec.ts` (новый) -- на страницах альбомов демо с мозаикой при вьюпортах,
  дающих контейнер 640–830 (768, 1024, 1180), ширина `.album-intro__text` ≥ 320 px или мозаика
  скрыта; контроль — хотя бы один альбом показывает мозаику на 1440 -- критерий 4.
- [x] `demo/src/content/pages/blocks.{en,ru}.mdx`, `demo/src/content/config/image-sets.yaml` -- блоки
  страницы `blocks` без общих фото: justified-набор `mono-and-wide` берёт `farmstead-fog-panorama`
  вместо `island-bay-panorama`, динамическая галерея — новый набор `highland-and-forest`, Wrap Around —
  `pine-valley-mist` и `larch-tarn`; маркер перевода `blocks.ru.mdx` обновлён
  `astrum-scena content translation-marker confirm --document pages/blocks --write` (правка в обеих
  локалях одна и та же); `e2e/gallery.spec.ts` ждёт аспект ячейки из
  `GALLERY_FRAME_ASPECT` -- критерий 10.
- [x] `e2e/__screenshots__/` -- перерисовка в образе; diff PNG — владельцу -- критерий 10.
- [x] `CHANGELOG.md` -- строки `Fixed`.

**Acceptance Criteria:**
- [x] `sizes` ячеек Gallery `rect`/`square` учитывает обрезку `cover`; Wrap Around и Gallery считают
  от `layout.prose` сайта.
- [x] На контейнере 640–830 px текст описания альбома не уже 320 px рядом с мозаикой. Страж регрессии —
  рендер-тест `hides the mosaic below its own header width threshold` (`components.test.ts`); e2e на
  демо — только позитивная проверка: самая широкая мозаика демо 284 px (порог 636 < 640), поэтому
  возврат к порогу 639 на контенте демо текст не сужает.
- [x] Мозаика выше оценки текста рядом с ней не больше чем на ряд плиток с зазором (`tile + gap`) ни
  в одной раскладке `mosaicLayout`, а шапка без мозаики держит текст в колонке не меньше трёх строк
  (не уже 320 px); юнит-тесты и рендер-тест.
- [x] Изменённые эталоны перерисованы в образе Playwright и просмотрены владельцем (2026-12-03).
- [x] `pnpm check`, `pnpm build` и `pnpm test:e2e:docker` проходят.

## Implementation Notes

- Пересмотр 2A: `mosaicLayout` выбирает раскладку как до 2A (подходящая — с наибольшей плиткой, иначе
  с наименьшим перевесом против текста, суженного до 320 px) и отказывается от мозаики, только когда
  перевес больше `MOSAIC_OVERSHOOT_ROWS` (1) ряда её плиток с зазором (`tile + gap`). Демо: мозаики
  `monochrome` (8 фото, 4×2 по 56 px) и `panoramas` (4 фото) вернулись с текстом в 320 px.
- Шапка без мозаики (`--text-only`) получает `--album-intro-text-max` из `textOnlyWidth`: самая широкая
  колонка до 1024 px, где оценка текста не ниже трёх строк (`textWidthFor` с высотой
  `MOSAIC_MIN_TEXT_LINES` строк), не уже 320 px. Общее правило `@container (max-width: 639px)`
  по-прежнему ставит `max-width: none`.
- Допуск обрезки 0.5 %: высоты производных округлены до пикселя, и кадр 3:2 (800×533) меряется как
  1.5009 против рамки 3:2; без допуска он «обрезается» на 0.06 % и `sizes` меняется без нужды
  (`galleryCropScale` в `geometry.ts`, `CROP_ROUNDING_TOLERANCE`).
- Округление вверх: при коэффициенте > 1 доля в `calc(...)` округляется до сотых вверх, фиксированный
  px — `Math.ceil`, чтобы `sizes` не был меньше видимой ширины; при коэффициенте 1 округление прежнее,
  и `sizes` без обрезки не меняется.
- Аспект рамки — одна константа `GALLERY_FRAME_ASPECT` (`rect` 3/2, `square` 1): `gallery.astro`
  кладёт её inline в `--gallery-cell-aspect`, CSS берёт `aspect-ratio` и резерв высоты из неё
  (`--gallery-cell-ratio` убран); геометрия прежняя, вычисленный `aspect-ratio` теперь `1.5 / 1`.
- Общее правило `@container (max-width: 639px)` оставлено: действующий порог — больший из 640 и
  порога альбома, раскладка телефона не меняется.
- Порог альбома — inline `<style>` у экземпляра: `@container (width < calc(<мозаика + 320>px +
  2rem))` с селектором `[data-mosaic-min="N"]`; container query не принимает custom properties, N
  считается при сборке (не контент), CSP сайта разрешает inline-стили. Зазор в запросе — тот же `2rem`,
  что у сетки шапки, а не 32 px: при корневом шрифте крупнее 16 px порог сдвигается вместе с зазором
  (`MosaicLayout.width` — ширина мозаики без зазора). Правило переопределяет и колонки ряда, и
  `max-width` текста, иначе скрытая мозаика оставляет текст в узкой дорожке.
- Пересылку `layout.prose` в `wrap-around.astro` стережёт рендер-тест
  `components/blocks/wrap-around.render.test.ts`: конфиг сайта подменяется (`vi.mock` модуля
  `config/site.ts` с `layout.prose: 960`), как в рендер-тестах портфолио; демо использует 680 по
  умолчанию, а юнит view-model сам передаёт 960, поэтому ни один из них пересылку не ловит.
- `e2e/album-intro.spec.ts` проверяет ответ каждой навигации и что `.album-intro` есть ровно у
  альбома с описанием (`DemoAlbum.description` в `e2e/content.ts` — проекция `projectAlbumText`).
- `docs/blocks/wrap-around.md`: фиксированный максимум Wrap Around описан как `layout.prose` минус
  2×16 px (648 px при 680).
- Демо-страница `blocks`: после исправления обрезки одно фото в разных блоках страницы просило разные
  размеры (например, `tide-pool-ripples` 302 px в `rect` и 488 px в другой ячейке), Chromium рисовал
  то один, то другой загруженный файл, и эталон `blocks galleries` падал в 10 из 16 прогонов (на HEAD
  16 из 16 зелёные). Блоки страницы получили непересекающиеся фото. Остаток: обложка курса
  `violet-tarn` в карточке «more documents» под полосой снимка совпадает с фото `square`-галереи
  (400 vs 488 px); вне клипа, и 16 из 16 прогонов зелёные.

## Spec Change Log

- 2026-12-03, просмотр эталонов владельцем: 2A («мозаика не выше текста») убрал мозаику у
  `monochrome` и `panoramas` (118 px против 96), а шапка стала одной длинной строкой. Владелец
  пересмотрел решение: допуск в один ряд плиток с зазором; шапка без мозаики держит текст не меньше
  чем в три строки (колонка не уже 320 px). Критерий 5 в `epics.md` переписан. KEEP: `sizes`
  галереи и Wrap Around, порог скрытия на узком контейнере (`calc(… + 2rem)`), правило и его
  рендер-тест, e2e мозаики, страница блоков демо и её эталоны, исправления ревью прохода 1.

## Review Triage Log

Проход 1 (Codex: blind — B, edge-case — E, verification-gap — V).

| # | Находка | Вердикт | Обоснование | Маршрут |
|---|---------|---------|-------------|---------|
| B6, E5 | порог скрытия мозаики считает зазор 32 px, а сетка — `2rem`; при крупном корневом шрифте мозаика видна, текст < 320 px | low | `album-intro.css` `.album-intro__row { gap: 2rem }` против `COLUMN_GAP_PX` в запросе; исправление — то же `2rem` в `calc()` запроса | patch |
| V1 | рендер-тест правила скрытия проверяет только `display: none`; без замены колонок ряда текст остаётся в узкой `auto`-колонке | medium | удаление замены `grid-template-columns` не роняло тест | patch |
| E6 | e2e мозаики молча пропускает альбом при 404 или пропавшей шапке | low | `if (!state …) continue` в `album-intro.spec.ts`; исправление — проверка ответа и наличия шапки | patch |
| B10, V2 | передача `site.layout.prose` в `wrap-around.astro` ничем не проверена | medium | демо — 680 (умолчание), юнит view-model передаёт 960 сам; удаление строки оставляло всё зелёным | patch (рендер-тест) |
| B11 | `docs/blocks/wrap-around.md:178` называет 648 px фиксированной шириной | low | строка документации не учитывает `layout.prose` | patch |
| B1, E4 | пороги колонок `gallerySizes` без промежутка сетки и `mobileFirstOnly` | medium | `resolveActualColumns` считает `(W + gap) / (240 + gap)`, `sizes.ts` — без `gap`; код порогов был до 6.18b, промежуток — CSS-токен без px при сборке | defer (target triage) |
| B5, E2 | `wrapAroundSizes` не учитывает минимум 160 px | low | `--wrap-min-media: 160px` в `wrap-around.css`, в `sizes.ts` минимума нет — и до 6.18b | defer (target triage) |
| B7, E8 | `mosaicLayout` считает по шапке 1024 px; при `layout.gallery` > 1440 мозаика выше текста | medium | `HEADER_WIDTH_PX = 1024` в `album-intro.ts` — допущение до 6.18b; демо 1440 не затронуто | defer (target triage) |
| B2, E3 | при `layout.prose` ≤ 512 разрыв галереи выключен CSS, а `sizes` его учитывает | low | prose ≤ 512 оставляет колонку текста ≤ 480 px, где Wrap Around всегда встаёт во всю ширину — нерабочая для статей настройка; ни демо (680), ни исходный сайт её не задают; исправление — новая ветка | rejected |
| B4, E1, V-other | Wrap Around при `layout.prose` ≤ 512 всегда во всю ширину, `sizes` обещает долю | low | то же основание, что B2: такой prose не задан ни одним сайтом, исправление — новая ветка `sizes` | rejected |
| B3, E7 | допуск 0,5 % отбрасывает настоящую обрезку (1.004:1 в квадрате); аспект с наименьшей производной неточен | low | обрезка 0,4 % даёт файл на 0,4 % уже — разницы на экране нет; пример «30×7» — не ступень лестницы производных демо или ядра, а без допуска 3:2 (1.5009) ложно считался обрезанным | rejected |
| B8 | e2e мозаики не падает без правила по альбому | false | решение владельца 2b (2026-12-03): защита — рендер-тест, e2e — позитивная проверка; записано в критерии и Verification | rejected |
| B9 | e2e галереи сравнивает `currentSrc` с шириной `<img>`, а не с шириной после `cover` | low | `build-data.test.ts` проверяет `sizes` с обрезкой на модели, которую `responsive-picture.astro` пишет в `<img>`/`<source>` дословно; выбор файла по `sizes` — поведение браузера, а не ядра | rejected |
| V3 | динамическая галерея может получить `sizes` без обрезки | false | один путь: и `active`, и `candidates` строит `resolveCandidate` (`build-data.ts:318`), которую проверяет юнит обрезки | rejected |
| V4 | резерв высоты пустой динамической сетки не проверен до инициализации | low | `x * 0.6667` → `x / 1.5` алгебраически то же; проверки резерва не было и до 6.18b, новая требует задержки координатора в Playwright | rejected |

## Verification

**Commands:**
- `pnpm check` -- зелёный (финальный прогон после всех правок; до обновления маркера перевода
  `blocks.ru.mdx` падали 5 тестов `content-commands.test.ts` с `1 need review`).
- `pnpm build` -- зелёный.
- `pnpm test:e2e:docker` -- зелёный (финальный прогон: 819 passed, 101 skipped).
- `pnpm test:e2e:docker:update` -- изменены 2 PNG: `blocks-galleries` на 1440 и 1920 (новые фото
  блоков и более крупные файлы кадров с обрезкой). Эталоны `album-monochrome` и `album-panoramas`,
  перерисованные под 2A, возвращены к HEAD; после пересмотра 2A прогон `pnpm test:e2e
  --update-snapshots=all e2e/visual.spec.ts -g 'album-'` в образе переписал все 36 снимков альбомов, и
  все 36 байт в байт совпали с HEAD (мозаика `monochrome` и `panoramas` вернулась; текст `quiet-forms` —
  27 символов, уже 320 px, поэтому колонка ≥ 3 строк его не меняет). `mobile-375-blocks-galleries` с `--update-snapshots=all` байт в байт
  прежний (в его клип justified-галерея не попадает).
- После правок ревью: `npx vitest run src/components/blocks/wrap-around.render.test.ts
  src/components/portfolio/components.test.ts src/lib/portfolio/album-intro.test.ts` из
  `packages/core` -- 32 passed; `pnpm test:e2e e2e/album-intro.spec.ts --project desktop-1440` -- 1
  passed. Полные `pnpm check`, `pnpm build` и `pnpm test:e2e:docker` после них не перезапускались.
- `pnpm test:e2e e2e/visual.spec.ts -g 'blocks galleries' --repeat-each 8 --project desktop-1440
  --project wide-1920` в образе -- 16 из 16 зелёные (до смены демо — 10 из 16 красные).

Регрессии и позитивные контроли (каждая поломка показана один раз):
- юнит обрезки: `galleryCropScale` возвращает 1 → падают 4 теста (`galleryCropScale` ×2, «widens a
  cover-cropped cell…» в `sizes.test.ts`, «widens a square cell by the crop of a landscape photo…» в
  `build-data.test.ts`); контроль — аспект `p-land` из фикстуры > 1.
- юнит prose Wrap Around: контекст не передаёт `proseOuterWidth` → падает «bounds the media by the
  site's prose width» (`view-model.test.ts`): `sizes` со ветками 680/292 px вместо 960/418; контроль —
  контекст передал 960.
- рендер порога: `.album-intro__mosaic { display: none; }` в правиле `album-intro.astro` заменено на
  `display: grid` → `npx vitest run src/components/portfolio/components.test.ts -t "hides the mosaic
  below its own header width threshold"` из `packages/core` падает: `AssertionError: expected '<div class="album-intro" …' to match
  /\[data-mosaic-min="607"\] \.album-int…/`.
- рендер порога, колонки ряда: строка `.album-intro__row { grid-template-columns: minmax(0, 1fr); }`
  удалена из правила `album-intro.astro` → тот же тест падает: `AssertionError: expected '<div
  class="album-intro" …' to contain '.album-intro[data-mosaic-min="607"] .…'`.
- пересылка prose Wrap Around: строка `proseOuterWidth: site.layout.prose,` удалена из
  `wrap-around.astro` → `npx vitest run src/components/blocks/wrap-around.render.test.ts` из
  `packages/core` падает: `AssertionError: expected '<div class="wrap-around wrap-around--…' to contain
  'sizes="(max-width: 512px) calc(100vw …'`; контроль — `sizes` при 960 отличается от `sizes` при 680.
- e2e ширины текста: на контенте демо упасть не может — самая широкая мозаика демо 284 px (пороги 636
  и 532 < 640), и при возврате к порогу 639 текст на 768/1024/1180 остаётся ≥ 420 px; e2e — только
  позитивная проверка (мозаика видна на 1440, проверок ширины ≥ 1), стражем служит рендер-тест выше.
- юнит допуска высоты: `MOSAIC_OVERSHOOT_ROWS = 0` → `npx vitest run src/lib/portfolio/album-intro.test.ts`
  из `packages/core` падает «keeps a mosaic one row taller than the narrowest text beside it» с `Error:
  expected a mosaic`; контроль — оценка текста при 320 px (96 px) меньше высоты 2 рядов по 56 px
  (118 px), а 12 фото / 3 строки (180 против 72 px) мозаику теряют.
- рендер колонки без мозаики: убран `--album-intro-text-max` у `--text-only` в `album-intro.astro` →
  `npx vitest run src/components/portfolio/components.test.ts -t "shows a text too short for a mosaic
  alone"` падает: `AssertionError: expected '<div class="album-intro album-intro--…' to contain
  '--album-intro-text-max:320px;'`.
- После пересмотра 2A: `npx vitest run src/components/portfolio/components.test.ts
  src/lib/portfolio/album-intro.test.ts` из `packages/core` -- 33 passed.

**Финальный прогон после патчей ревью (основная сессия):** `pnpm check` (2866 юнит-тестов, 224 файла),
`pnpm build` (124 страницы) и `pnpm test:e2e:docker` (819 passed, 101 skipped) — зелёные.
