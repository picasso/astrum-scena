---
title: 'CSP на каждом типе маршрута и файлы сайта в упакованном демо'
type: 'feature'
created: '2026-12-02'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '1bfcfe84da532a9c682a1d9cb52ef81658b3aa42'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** e2e заголовков ловит нарушения CSP только на главной, альбоме с просмотрщиком и контактах:
скрипт, который CSP режет на странице статьи, фото или `/status/`, пройдёт зелёным. Упакованное демо не
проверяет `robots.txt`, `_redirects` и исключение unlisted-страниц из sitemap, а в контенте демо нет ни
одной unlisted-записи, поэтому ветка `!document.unlisted` в e2e sitemap пуста.

**Approach:** спека `pages` открывает по одной странице на каждый маршрут ядра и включённых модулей и
требует ноль нарушений; список маршрутов берётся из `coreRoutes`, образец страницы — из контента демо,
и тест падает на маршруте без образца. Упакованное демо сверяет `robots.txt`, корневое правило
`_redirects` и sitemap с конфигом и разбиением маршрутов ядра. Часть 6.17b истории 6.17 (критерии 3, 5).

## Boundaries & Constraints

**Always:**
- Каждая страница загружается напрямую (`page.goto`) с тем же записывателем нарушений и `guardNetwork`,
  что у существующих тестов; для проверки ждать загрузки страницы и её островов.
- Ожидаемое — из конфига демо, контента и функций ядра (`coreRoutes`, `enabledModules`,
  `buildRedirectRouteSets`), не литералами путей.
- Sitemap упакованного демо: каждый путь `published` кроме `/status/` есть, ни одного пути `unlisted`
  нет. `robots.txt` называет `<origin>/sitemap-index.xml` из `site.yaml`, а этот файл есть в `dist`.
  В `_redirects` ровно одно правило для `/`, на первую локаль, с кодом 301.
- Ошибка проверки упакованного демо перечисляет все расхождения сразу.
- 404 (решение владельца 2026-12-02): страницы 404 нет ни в ядре, ни в демо, поэтому тест проверяет, что
  неизвестный путь под `wrangler pages dev` отвечает 404 с заголовками общего правила `_headers`.
  Страница 404 ядра уходит в `deferred-work.md` с `target: triage`.
- Unlisted (решение владельца 2026-12-02): в демо добавляются новая простая статья (обе локали, только
  текст, без компонентов и директив) и новый альбом из двух-трёх уже существующих снимков (снимок может
  быть в нескольких альбомах), оба `unlisted: true`. Проверки unlisted опираются именно на них. Альбом
  делает unlisted и страницы своих фото в нём. Контент проходит проверки контента демо (`pnpm check`).
- Новые записи не меняют, что выбирают другие спеки: `albums[0]`, `firstDocument('article', …)` и
  набор эталонных снимков остаются прежними (эталоны берут только listed-альбомы); существующие PNG не
  переснимаются.

**Never:**
- Не менять код ядра (`packages/core/src` кроме тестов): история не поднимает версию ради этой части.
- Не трогать критерии 6.17c–d и выпуск `0.6.17`.
- Не менять исходный сайт.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Все маршруты покрыты | маршруты ядра и `courses` | по тесту на маршрут, ноль нарушений | N/A |
| Новый маршрут ядра | в `src/pages` появился файл без образца | тест покрытия падает и называет шаблон | N/A |
| Unlisted в sitemap | путь из `unlisted` в sitemap | сборка упакованного демо падает | путь в списке ошибок |
| Пропал published | путь из `published` нет в sitemap | падение | путь в списке |
| `robots.txt` | иной origin или нет `sitemap-index.xml` | падение | обе причины |
| `_redirects` | нет правила `/` или два правила | падение | правила в тексте ошибки |

</frozen-after-approval>

## Code Map

- `e2e/security-headers.spec.ts` -- записыватель нарушений (`beforeEach`, `expectNoViolations`),
  тесты главной, альбома с просмотрщиком, контактов. Сюда — тесты по маршрутам и тест покрытия.
- `packages/core/src/integration-parts.ts:33` -- `coreRoutes(pagesDir)`: шаблоны вида
  `/[locale]/portfolio/[album]/[photo]`, `/rights`, `/status`. Модули: `enabledModules(demoConfig)`
  (`modules/registry.ts`), у манифеста `pagesDir`.
- `e2e/content.ts` -- `albums`, `documents`, `firstDocument`; `e2e/helpers.ts` -- `href`, `navRoutes`,
  `referenceLocale`, `demoConfig`. Образцы шаблонов строить из них.
- `packages/core/src/lib/redirects/contract.ts:30` -- `buildRedirectRouteSets(snapshot, content,
  modules)` → `published`/`unlisted`; используется в `index.ts:221` для фильтра sitemap.
- `packages/core/src/lib/sitemap.ts` -- фильтр: `/status/` и unlisted вне sitemap.
- `scripts/build-demo-from-pack.ts` -- `assertBuiltFromTarball` (300) — место новой проверки
  `assertSiteFiles(dist, site)`; образец сбора ошибок — `assertDemoImages`; чтение sitemap —
  `assertNoCourses` (637). Юнит-тесты — `scripts/build-demo-from-pack.test.ts`.
- `packages/core/src/lib/site-files.ts` -- `robotsTxt`, `rootRedirectRule`: не импортировать в
  проверку как ожидаемое, сверять с конфигом независимо.
- `e2e/navigation.spec.ts:347` -- тест sitemap с веткой `!document.unlisted`.
- `deferred-work.md:70` -- запись spec-6-2-a2 (unlisted/`_redirects`/robots/CSP) закрывается этой спекой.

## Tasks & Acceptance

**Execution:**
- [x] `e2e/security-headers.spec.ts` -- карта «шаблон маршрута → образец пути» из контента; тест на
  каждый шаблон (ноль нарушений) и тест, что каждый шаблон `coreRoutes` ядра и модулей имеет образец.
- [x] `scripts/build-demo-from-pack.ts` (+ тест) -- `assertSiteFiles`: sitemap против
  `buildRedirectRouteSets`, `robots.txt`, `_redirects`; юнит-тесты на каждую строку матрицы.
- [x] `demo/src/content/articles/`, `demo/src/content/albums/` -- новая unlisted-статья (en, ru) и
  unlisted-альбом из 2-3 существующих снимков; `e2e/visual.spec.ts` -- эталоны только listed-альбомов.
- [x] `deferred-work.md` -- новая запись о странице 404 ядра с `target: triage`.
- [x] `deferred-work.md` → `deferred-work-history.md` -- закрыть запись spec-6-2-a2; `epics.md` 6.17 --
  отметить `[x]` критерии 3 и 5.

**Acceptance Criteria:**
- [x] Каждый маршрут ядра и модулей демо загружается в проекте `pages` без нарушений CSP; маршрут без
      образца валит тест покрытия.
- [x] Упакованное демо падает, если sitemap содержит unlisted-путь или теряет published, если
      `robots.txt` или корневое правило `_redirects` расходятся с конфигом; есть unlisted-запись,
      на которой это проверяется.
- [x] `pnpm check`, `pnpm build`, `pnpm demo:packed` и `pnpm test:e2e --project pages` зелёные.

## Implementation Notes

- Образец шаблона выбирается из кандидатов контента демо (главная, сегменты `coreSegments` и модулей,
  документы, альбомы, фото, `RIGHTS_PATH`, `STATUS_PATH`): шаблон пути — совпадающий шаблон
  `coreRoutes` с наибольшим числом статических сегментов, как ранжирует Astro; первый кандидат
  шаблона — его образец. Остров считается загруженным, когда на странице нет `astro-island[ssr]`.
- Unlisted-контент: статья `written-for-a-friend` (`.md`, en/ru, маркер перевода записан
  `translation-marker confirm --write`) и альбом `shared-by-link` из трёх снимков других альбомов.
  Имена сортируются последними, поэтому `albums[0]` и `firstDocument` не меняются.
- Две спеки выбирали всё и падали на новых записях; они сужены до listed, как требует граница
  «новые записи не меняют, что выбирают другие спеки»: `e2e/gallery.spec.ts` (все статьи несут
  галереи — теперь все listed) и `scripts/lib/demo-images.test.ts` (альбом без своих промптов —
  только `panoramas`; теперь ещё unlisted-альбом из снимков других).
- `assertSiteFiles` получает разбиение маршрутов из `loadContentSnapshot`, который асинхронный,
  поэтому `buildPackedDemo` и `main` в `build-demo-from-pack.ts` и `run-e2e.ts` стали асинхронными.
- После ревью: тест маршрута требует CSP общего правила в ответе и ответ без редиректа на сам образец;
  `assertSiteFiles` требует unlisted-статью, -альбом и -фото в каждой локали (из контента), собранную
  страницу каждого unlisted-пути, sitemap-файлы только на `origin`, отсутствие `/status/` в sitemap и
  сравнивает исключения по пути с одним завершающим слэшем.
- `wrangler pages dev` отвечает на неизвестный путь 404 (страницы 404 нет, SPA-фолбэка нет).

## Spec Change Log

## Review Triage Log

Цикл 1 (Codex: blind — B, edge — E, verification-gap — V).

| # | Находка | Вердикт | Обоснование | Маршрут |
|---|---------|---------|-------------|---------|
| B1, E1, V1 | Страница-образец без заголовка CSP проходит с нулём нарушений | medium | цикл по маршрутам (`security-headers.spec.ts:225`) проверяет только статус и нарушения; заголовок сверяется лишь на главной и контактах | patch |
| B2, E8 | `page.goto` идёт по редиректам, образец засчитывается чужой странице | low | проверяется только итоговый статус 200; исправление — прямая проверка ответа | patch |
| B3, E6 | Индекс sitemap на чужом origin читается по локальному пути и проходит | low | `assertSiteFiles` берёт только `pathname` записи индекса | patch |
| B6, E9 | Unlisted-путь без завершающего слеша проходит точное сравнение | low | сравнение абсолютных строк; ядро нормализует слеш (`canonicalSitemapUrl`), исправление — та же нормализация в исключениях | patch |
| B7, E7 | Наличие `/status/` в sitemap не проверяется | low | путь пропускается в цикле обязательных и нигде не исключается | patch |
| B8, V2 | Проверка не замечает, что unlisted-альбом или статья стали listed | medium | охрана — только непустое множество; без альбома остаются пути статьи (пробный запуск V2) | patch |
| B9 | Отсутствие unlisted-страницы в sitemap проходит и когда страница не собрана | low | список страниц `expectedDemoPages` не включает новую статью | patch |
| B10 | Текст статьи утверждает, что её не называет ни один список, а `/status/` её показывает | low | страница статуса перечисляет unlisted-документы; правка текста прямая | patch |
| B11 | Отмеченный критерий 3 в `epics.md` всё ещё называет 404 страницей с проверкой CSP | low | решение владельца сузило проверку 404 до статуса и заголовков; AGENTS.md требует переписать критерий; исправлено в `epics.md` | patch |
| B4, E5 | Некорректный URL в индексе sitemap обрывает сбор остальных ошибок | low | отклонено: `new URL` бросает `Invalid URL`, сборка падает громко с указанием причины; индекс пишет `@astrojs/sitemap`, исправление добавляет ветку | reject |
| B5, E4 | Регулярка `<loc>` принимает битый XML и записи в комментариях | low | отклонено: файлы пишет `@astrojs/sitemap`, комментариев в них нет; исправление — разбор XML новой зависимостью | reject |
| B12 | Записи `deferred-work` ссылаются на спеку вне диффа | false | спека `spec-6-17b-csp-and-packed-demo-checks.md` лежит в рабочем дереве и войдёт в коммит; из диффа её исключили намеренно | reject |
| E2 | Ранжирование шаблонов по числу статических сегментов расходится с Astro при сегментах в разных позициях | low | отклонено: у шаблонов одной длины ядра и модуля (`/[locale]/portfolio/[album]`, `/[locale]/articles/[slug]`, `/[locale]/courses/[slug]`) статические сегменты в одной позиции и различны, конфликта нет; исправление — перенос правил Astro | reject |
| E3 | Страница со слагом `no-such-page` в демо сломает тест 404 | low | отклонено: в контенте демо такого слага нет, а при его появлении тест упадёт громко и назовёт путь | reject |
| V3 | Удаление вызова `assertSiteFiles` из `assertBuiltFromTarball` не ловит ни один тест | low | отклонено: так же вызываются `assertDemoImages` и `assertCoreOnlyClass`; исправление — отдельная негативная полная сборка (минуты), а случайное удаление вызова маловероятно для единственного автора | reject |

## Verification

**Commands:**
- `pnpm check`, `pnpm build`, `pnpm demo:packed` -- зелёные.
- `pnpm test:e2e --project pages` -- тесты по маршрутам и покрытия проходят.

**Регрессии для демонстрации (поломка → красный → откат):**
- Inline-скрипт без хеша на странице фото (правка шаблона фото в ядре) → тест маршрута фото красный.
  Позитивный контроль: тест записывателя уже доказывает, что нарушение доходит.
- Убрать образец одного шаблона из карты → тест покрытия красный и называет шаблон.
- Фильтр sitemap без `unlistedPaths` → `assertSiteFiles` красный. Позитивный контроль: множество
  `unlisted` непусто (проверка требует этого явно).
- `rootRedirectRule` на вторую локаль → проверка `_redirects` красная.
