---
title: 'Страница 404 ядра в оболочке сайта'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: '69114b026eb7244325d2734293aeba6c253e6147'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** У ядра нет страницы 404: неизвестный путь сайта получает голый ответ хостинга (Cloudflare
Pages), без шапки, навигации и языка сайта (deferred-work: spec-6-17b-csp-and-packed-demo-checks.md).

**Approach:** Ядро поставляет страницу 404, которая рисуется в обычной оболочке сайта (`Base`: шапка,
меню, подвал) на языке посетителя, со статусом ответа 404, вне sitemap и с `noindex`. Ссылка ведёт на
главную того же языка.

**Решение (владелец, 2026-12-11):** страница на каждую локаль — `/{locale}/404.html` плюс корневой
`/404.html` на локали по умолчанию (`content.locales[0]`). Cloudflare Pages отдаёт ближайший по дереву
`404.html`, поэтому `/ru/…` получает русскую страницу; `404` становится зарезервированным сегментом
ядра, и гейт коллизий запрещает сайту свой сегмент `404`.

**Решение (владелец, 2026-12-11, после ревью):** `astro dev` на неизвестный путь показывает страницу
404 ядра (Astro сам выбирает маршрут `/404`), статус 404 тот же. Корневая страница берёт язык из
префикса локали в пути, иначе — локаль по умолчанию: в dev `/ru/…` целиком русская, в сборке
`/404.html` остаётся на локали по умолчанию. Код не откатывается.

## Boundaries & Constraints

**Always:** статус ответа на неизвестный путь остаётся 404, заголовки общего правила `_headers`
(включая CSP) на нём те же; тексты страницы — ключи словарей ядра в каждой его локали (`en.json`,
`ru.json`), сайт может переопределить их как любой ключ; страница не попадает в sitemap и не даёт
`hreflang`; страница подключается тем же `coreRoutes`, что и остальные, без особого случая в
интеграции.

**Never:** не делать SPA-фолбэк и не отдавать 200 на неизвестный путь; не добавлять Pages Function
или `_redirects`-правило ради 404; не показывать переключатель языка на 404 (его ссылка вела бы на
такую же несуществующую страницу).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Путь в локали | `GET /ru/no-such-page` | 404, страница ядра, `<html lang>` и тексты этой локали, шапка и подвал сайта, ссылка на `/ru/` | N/A |
| Путь без локали | `GET /no-such-page` | 404, страница ядра на локали по умолчанию (`content.locales[0]`) | N/A |
| Один язык | сайт с одной локалью | та же страница, переключателя нет и так | N/A |
| Sitemap | сборка | ни один URL страницы 404 не в `sitemap-*.xml` | гейт `assertSiteFiles` падает, если есть |

</frozen-after-approval>

## Code Map

- `packages/core/src/integration-parts.ts:33-53` -- `coreRoutes` берёт каждый `.astro` из `pages/`, `coreSegments` — второй сегмент шаблона; новая страница подключится сама.
- `packages/core/src/pages/status.astro` -- образец корневой страницы вне меню: `localeNeutral`, `robots="noindex,follow"`, `heading`, `footerPromo`.
- `packages/core/src/pages/[locale]/contacts.astro` -- образец страницы локали: `getStaticPaths` через `localizedStaticPaths` (`lib/content/routes.ts:18`), `useTranslations(locale)`.
- `packages/core/src/layouts/base.astro` -- оболочка; `lang = Astro.currentLocale ?? defaultLocale(site)`; `localeNeutral` прячет переключатель (`site-header.astro:118,182`, `site-footer.astro:60-68`); `footerPromo` обязателен (`lib/portfolio/footer-promo-build.ts:17`, ключ вида `surface:not-found`).
- `packages/core/src/i18n/en.json`, `ru.json` -- новые ключи `notFound.*` (одинаковый набор в обеих); затем `pnpm` регенерация `packages/core/api-snapshot/i18n.json` и `packages/core/docs/reference/i18n.md` (`scripts/docs-reference.ts`).
- `packages/core/src/lib/sitemap.ts` (`createSitemapFilter`) + `lib/sitemap.test.ts` -- исключить URL 404 явно, не полагаясь на поведение `@astrojs/sitemap`.
- `scripts/build-demo-from-pack.ts` `assertSiteFiles` (~436-500) -- sitemap не содержит URL 404.
- `e2e/security-headers.spec.ts:45-141` -- комментарий «the demo has no 404 page» и тест неизвестного пути; список `candidates` должен покрыть новый шаблон, иначе падает «every route … has a sample page».
- `e2e/inner.spec.ts:116-123` -- 404 на неизвестные slug в каждой локали; статус не меняется.
- `packages/core/src/index.test.ts:143-148,~851`, `modules/collisions.test.ts:58`, `modules/registry.test.ts:110` -- ожидания по списку маршрутов и сегментов ядра.
- `packages/core/docs/` -- где перечислены страницы и зарезервированные сегменты ядра (`content.md`, `customization.md`) — добавить 404; `CHANGELOG.md` `[Unreleased]`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/src/pages/[locale]/404.astro` и `packages/core/src/pages/404.astro` -- общая разметка в одном компоненте, страницы только задают локаль: `Base` с `heading`, одной фразой и ссылкой на главную локали, `localeNeutral`, `robots="noindex,follow"`, без `canonical`/`alternates` -- AC 1–2.
- [x] `packages/core/src/i18n/{en,ru}.json` + снимок и справочник i18n -- заголовок, текст, подпись ссылки, заголовок вкладки.
- [x] `packages/core/src/lib/sitemap.ts` + тест -- исключение URL 404.
- [x] `scripts/build-demo-from-pack.ts` -- проверка, что sitemap без 404, и что `dist` содержит ожидаемые `404.html`.
- [x] `e2e/security-headers.spec.ts` -- пример для шаблона 404; тест неизвестного пути: статус 404, заголовки правила, плюс страница ядра (шапка сайта, `lang` и заголовок из словаря локали пути).
- [x] тесты ядра на маршруты и сегменты -- обновить ожидания под новый маршрут.
- [x] `packages/core/docs/…`, `CHANGELOG.md` -- описать страницу и как переопределить её тексты.

**Acceptance Criteria:**
- [x] На `wrangler pages dev` упакованного демо `GET /{locale}/no-such-page` отвечает 404 с заголовками общего правила и телом страницы ядра на языке `{locale}`; `GET /no-such-page` — на локали по умолчанию.
- [x] Страница 404 рисует шапку, меню и подвал сайта и не рисует переключатель языка.
- [x] Ни один URL страницы 404 не попадает в sitemap; гейт упакованного демо это проверяет.
- [x] `404` входит в `coreSegments()`, и гейт коллизий отвергает модуль или черновик с сегментом `404`.
- [x] Ключи 404 есть в каждом словаре ядра, в снимке `i18n.json` и в справочнике; `pnpm check` зелёный.

## Implementation Notes

- Astro (7.4) пишет корневой `/404` как `404.html`, а `/{locale}/404` при `build.format: 'directory'` — как
  `{locale}/404/index.html`, где Cloudflare Pages его не ищет. Маршрут подключается обычным `coreRoutes`, а
  `siteFiles` (`astro:build:done`) переносит `{locale}/404/index.html` в `{locale}/404.html` до скана
  страниц (`placeLocaleNotFoundPages`, ему нужен новый `locales` в конфиге `siteFiles`); при
  `build.format: 'file'` файл уже на месте и перенос пропускается.
- Общая разметка — `components/not-found/not-found-page.astro`; `localeNeutral` прячет переключатель, но
  в подвале двуязычного сайта оставляет ссылки на политику конфиденциальности каждой локали (с атрибутом
  `hreflang` на `<a>`, как на `/rights/`); `alternates` в `<head>` нет.
- `404` попадает в `coreSegments()` сам, поэтому он и в списке известных сегментов меню
  (`assertMenuSegments`); отдельно это не запрещено.
- `eslint.config.mjs`: `packages/core/src/pages/404.astro` исключён из `check-file/filename-naming-convention`
  (имя с цифры не KEBAB_CASE; прежний комментарий утверждал обратное).
- `astro dev`: при наличии маршрута `/404` Astro сам рисует его на неизвестный путь вместо своей
  страницы-заглушки (статус 404 тот же); обойти это без особого случая в интеграции нельзя.
- Проверка шага 3: строку матрицы «Один язык» не покрывал ни один тест. `expectedCorePages`
  (`scripts/build-demo-from-pack.ts`) теперь ждёт `404.html` и `{locale}/404.html`, поэтому и основная, и
  одноязычная сборка упакованного демо (`assertDemoPages`, `assertOneLocaleBuild`) падают без них.

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind B1–B10, edge E1–E8, verification-gap V1–V4 и «Other»):

| # | Находка | Вердикт | Обоснование | Маршрут |
|---|---------|---------|-------------|---------|
| 1 | B1: новые ключи `notFound.*` обязательны для локали сайта без словаря ядра, а slug `404` теперь отвергается — нужна запись в `UPGRADING.md` | medium (ключи) / low (slug) | `dictionaries.ts:20-22`: ключ, которого не даёт ни один источник, роняет сборку, поэтому сайт с локалью из `catalog` без словаря ядра обязан добавить ключи; а `check:api-breaking` помечает их `[compatible]` (прогон 2026-12-11). Так же гейт оценивал прежние ключи (`note.title`, `links.title`) — это поведение гейта, не этой истории. Slug `404` — тот же механизм, что у каждого сегмента ядра (`collisions.ts`, `slugCollisions`), а страница с таким slug на сайте маловероятна | defer → story 7-4b (гейт) |
| 2 | B2, E4: `404` проходит как сегмент меню | medium | `index.ts:204` строит `known` из `coreSegments()`, теперь с `404`; `index.test.ts:875` это и показывает | patch |
| 3 | B3, E2: `public/{locale}/404.html` и сборка `file` — разный приоритет | low | правка добавляет ветки по `build.format`; у демо и шаблона `init` нет `public/**/404*`, сегмент `404` теперь зарезервирован ядром | rejected |
| 4 | B4, E3: `rmdir` падает с `ENOTEMPTY`, если в `public/{locale}/404/` есть файлы | low | для этого сайт должен положить ассеты под зарезервированный сегмент `404`; правка — новый перехват ошибки | rejected |
| 5 | B5, E1: нет ни исходной, ни целевой страницы — сборка молча проходит | low | на сборке ядра маршрут `[locale]/404` есть всегда; если Astro поменяет раскладку, `expectedCorePages` и `assertSiteFiles` (`build-demo-from-pack.ts`) роняют упакованное демо в CI на «dist lacks … 404.html» — показано в Verification | rejected |
| 6 | B6, E5, V-other: в `astro dev` неизвестный путь теперь рисует корневую страницу `/404`; для `/ru/…` оболочка `ru`, а тексты и ссылка на локали по умолчанию | medium | Astro сам выбирает маршрут `/404` (`astro/dist/core/routing/dev.js:88`), а `404.astro:6` берёт `defaultLocale(site)`. Это противоречит пункту Never «не менять поведение `astro dev`» замороженного блока | intent_gap → решено владельцем (см. Intent), без отката; корневая страница берёт язык из пути — patch |
| 7 | B7: `og:url` страницы 404 — `/ru/404/` | low | подтверждено в `dist/ru/404.html`; страница `noindex`, а убрать `og:url` — новый проп оболочки (`html-shell.astro:136`) | rejected |
| 8 | B8, V1: в e2e не проверены `robots`, отсутствие `canonical` и `hreflang` в `<head>` | medium | e2e неизвестного пути (`security-headers.spec.ts:155-172`) смотрит только тело | patch |
| 9 | B9, V2: не проверены заголовок вкладки, фраза и подпись ссылки | low | e2e проверяет только `h1` и `href` ссылки; правка — три утверждения в том же тесте | patch |
| 10 | B10, V3: корневая страница проверена только там, где локаль по умолчанию и опорная совпадают (`en`) | low | утверждение верно (`site-schema.ts:814` требует только `includes`); страница вызывает `defaultLocale(site)`, ту же функцию, что и фолбэк `lang` в `base.astro`; для проверки нужна вторая конфигурация демо | rejected |
| 11 | E6: селектор `nav[aria-label="…"]` ломается на кавычках в подписи | low | правка прямая: `getByRole('navigation', { name })` | patch |
| 12 | E7: регэксп sitemap выкинет `/docs/404/` вне локалей | false | все маршруты ядра, модулей и черновиков лежат под `/{locale}/` (`coreRoutes`, `draftRoutes`), поэтому `404` с одним сегментом перед ним — это только `/{locale}/404/`; `sitemap.test.ts` проверяет, что `/en/portfolio/404/` остаётся | rejected |
| 13 | E8: с `base: '/photos/'` sitemap перечислит `/photos/en/404/` | false | ядро не задаёт и не читает `base` Astro (в `index.ts` и `config/` его нет), а исключение `STATUS_PATH` (`sitemap.ts:16`) с тем же допущением о корне было и до этой истории | rejected |
| 14 | V4: e2e пройдёт и с пустым меню на десктопе | low | тест считает только `header.site-header`; правка — проверить видимую ссылку меню | patch |

## Verification

**Commands:**
- `pnpm check` -- expected: зелёный, включая снимок и справочник i18n.
- `pnpm build` -- expected: `demo/dist` содержит `404.html` и `{locale}/404.html` для каждой локали демо.
- `pnpm test:e2e` -- expected: тест неизвестного пути в `security-headers.spec.ts` и `inner.spec.ts` зелёные.

**Результаты (2026-12-11):** `pnpm check` — зелёный; `pnpm build` — `demo/dist/404.html`,
`demo/dist/en/404.html`, `demo/dist/ru/404.html`, каталогов `*/404/` нет, в `sitemap-0.xml` нет `404`;
`pnpm test:e2e` — 793 passed, 160 skipped, тесты неизвестного пути в `security-headers.spec.ts` и
`inner.spec.ts` зелёные.

**Регрессии, которые нужно показать (команда и наблюдаемый провал записать сюда):**
- Удалить страницу 404 локали → e2e неизвестного пути падает на `lang`/заголовке; позитивный контроль — тест видит шапку сайта в теле ответа.
  - Показано: из собранного упакованного демо удалены `dist/{en,ru}/404.html` (иначе сборку раньше
    остановил бы `assertSiteFiles`: «dist lacks the not-found page …»), затем
    `pnpm test:e2e --no-build e2e/security-headers.spec.ts -g "answers 404"` → `/ru/no-such-page/`
    падает на `toHaveAttribute('lang', 'ru')`: Received `"en"` (Pages отдал корневой `404.html`);
    проверки `header.site-header` и `footer.site-footer` перед ней прошли. `/en/…` и `/no-such-page/`
    зелёные, так как локаль по умолчанию — `en`.
- Убрать исключение из `createSitemapFilter` → `assertSiteFiles` и `sitemap.test.ts` падают на URL 404.
  - Показано: `sitemap.test.ts` — «drops the not-found pages, root and per locale» падает
    (`expected true to be false`); `pnpm demo:packed` падает: «the sitemap lists the not-found page
    /en/404/», «… /ru/404/» (корневой `/404` `@astrojs/sitemap` исключает сам). Исключение
    восстановлено, `pnpm demo:packed` и `pnpm check` после этого зелёные.
- Страница 404 одноязычной сборки (матрица «Один язык») → `expectedCorePages` ждёт `404.html` и
  `{locale}/404.html`; позитивный контроль — тест `expectedCorePages` перечисляет эти файлы.
  - Показано: `pages/[locale]/404.astro` временно удалён, `pnpm demo:packed` → exit 1, «dist lacks demo
    pages: en/404.html, ru/404.html» (основная сборка; одноязычная проверяет тот же список); файл
    восстановлен, `pnpm check` после этого зелёный (241 файл, 3160 тестов).

**После исправлений ревью (2026-12-11):** `pnpm check` — зелёный (241 файл, 3161 тест); `pnpm build` —
`demo/dist/404.html`, `en/404.html`, `ru/404.html`; `pnpm test:e2e` — 793 passed, 160 skipped. Первый
прогон e2e у исполнителя упал в `assertDevReloadsLock` (Vite «transport was disconnected») до
Playwright; отмечено `seen_again` у записи 7.2a2 в `deferred-work.md` (цель — 7.4d).
