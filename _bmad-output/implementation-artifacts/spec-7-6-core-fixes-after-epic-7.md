---
title: 'Исправления ядра после эпика 7'
type: 'bugfix'
created: '2026-12-13'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'd1818d3fe7ef19df48528cf0da9099e0692cf0fa'
context:
  - '{project-root}/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

Objective (история 7.6; решение владельца 2026-12-13 — одна история без деления, работа партиями с
ревью после каждой; ядро выпускается как `0.7.6` веткой истории):

- Delivery context: владелец любого сайта на ядре.
- Primary outcome: цель 7.5 выполнена для всех поверхностей с фото, а находки ретро эпика 7 (R1–R7) и
  записи эпика 7 в `deferred-work.md` закрыты.
- Why it matters: ретро нашло три поверхности, которые обещают браузеру меньше, чем рисуют, и пробелы
  проверок, которые ни одна история не видела.

**Problem:** карточки индексов берут литерал `documentCard`; клетки rect/square и Wrap Around не
учитывают полосу прокрутки и дробный вьюпорт; обложка `object-fit: cover` в рамке шире `sizes`; индекс
`grid` рисует `--card-grid-columns:undefined`; неудачный setup не пишет lock; проверка сайта из `init`
не требует 404 и не идёт на нижней границе pnpm; skill, гайд и правило стиля разошлись с ядром.

**Approach:** три партии с ревью после каждой. A — `sizes` и колонки индексов, rect/square, Wrap Around,
кадрирование обложек, e2e. B — порядок lock в setup, 404 и pnpm 11.28 в проверке сайта из `init`. C —
`front-audit`, гайд, черновик без локали, правило default export.

**Решения владельца (2026-12-13):**

- Индекс `kind: grid` берёт `columns` и `gap` из `portfolio.grid`, как `masonry` берёт `portfolio.masonry`;
  новых полей в `surfaces.*` нет.
- Черновик без файла одной из локалей собирается: `/status/` показывает его с пустой ячейкой недостающей
  локали; `check content` по-прежнему пропускает непереведённый черновик.

## Boundaries & Constraints

**Always:** `sizes` ≥ нарисованной ширины на любом вьюпорте, с полосой прокрутки и дробным вьюпортом
(`SCROLLBAR_ALLOWANCE_PX`); новая геометрия — чистые функции в `sizes.ts` с юнит-тестами; изменения
поставляемых файлов — в `[Unreleased]` `CHANGELOG.md`; закрытые записи `deferred-work.md` — по правилу
`closed_by`.

**Never:** не менять вид (CSS раскладок, клиентский упаковщик) — кроме передачи `columns` индексу `grid`;
не трогать `SURFACE_MEDIA`; не ставить версию ядра (её ставит `build(core)` цепочки выпуска); не править
сайт-эталон.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Индекс masonry | `standard` 1200, minColumnWidth 300, gap 24, вьюпорт 641 | ≥ 609px (одна колонка) | — |
| rect с полосой | prose 680, gap 16, вьюпорт 535, полоса 15 | ≥ ширины одной колонки (~488px), не ~240 | — |
| Wrap Around | вьюпорт 520, полоса 15 (блок уже в стопке) | ≥ `100vw − 32px` | — |
| Обложка в рамке | рамка `portrait` 2:3, фото 3:2, карточка 300px | ≥ 675px | — |
| Индекс `grid` | `kind: grid` | `--card-grid-columns` — число из конфига | — |
| Setup падает | `site` в `astro.config` + lock сменился | lock записан, повтор не крутится 30 с | исходная ошибка AD-6 |

</frozen-after-approval>

## Code Map

- `packages/core/src/lib/portfolio/sizes.ts` -- `SURFACE_SIZES.documentCard` (литерал индексов),
  `fluidColumnSizes`, `narrowestColumns`, `masonryColumns`, `cardGridColumns` (7.5a) — переиспользовать
  для индексов; `gallerySizes` (`allowance` только у justified, :265); `wrapAroundSizes` (порог стопки
  `WRAP_STACK_VIEWPORT_WIDTH_PX` без допуска); `contactsAsideSizes` — образец множителя `cropScale`.
- `packages/core/src/lib/blocks/gallery/geometry.ts:32` -- `galleryCropScale` — образец масштаба обрезки.
- `packages/core/src/pages/[locale]/articles/index.astro`, `modules/courses/pages/[locale]/courses/index.astro`
  -- зовут `resolveDocumentCards` без `sizes` и `CardCollection` без `columns`.
- `packages/core/src/lib/cards/build-data.ts:110` -- `sizes: options.sizes ?? SURFACE_SIZES[surface]`;
  здесь известен аспект обложки и `ratio` карточки.
- `packages/core/src/components/card-collection.astro:33` (`columns!`), `card-grid.astro:27`,
  `card-grid.css` (auto-fit 220px ниже 720px контейнера), `card-masonry.astro` (умолчания из
  `site.portfolio.masonry`), `card.css` (`object-fit: cover` в рамке не-`original`), `layouts/base.css`
  (`.content--<width>`: `max-width` = `layout.<width>`, padding 16).
- `packages/core/src/lib/content/more-docs/resolve.ts:91` -- `moreDocumentsSizes`; кадрирование
  относится и к его grid/list.
- `packages/core/src/config/document-schemas.ts:132` -- `documentSurfaceSchema` (`width`, `kind`, `ratio`).
- `packages/core/src/styles/blocks/wrap-around.css:100` -- `@container prose (max-width: 480px)`.
- `packages/core/src/components/blocks/gallery.astro:174-190` -- rect/square: `auto-fill` с минимальной
  плиткой.
- `e2e/image-sizes.spec.ts`, `e2e/helpers.ts:299` (`imageSizesChecks`) -- добавить поверхности.
- `packages/core/src/index.ts:284-287` -- `assertNoCoreOwnedConfig` до `recordSetupLock`;
  `index.test.ts:64-92` (`setUp`), `:342-370` (образец теста повтора lock).
- `scripts/build-demo-from-pack.ts:1481-1546` (`assertInitSite`: только `SERVICE_PAGES` и шрифты),
  `:114` (`expectedCorePages`), `:1658` (`SUPPORTED_PNPM.floor` 11.28.0), `:1679` (`--init-pnpm`);
  `.github/workflows/ci.yml:92` (`--init-pnpm 11.29.1`); тест `scripts/build-demo-from-pack.test.ts:2825`.
- Документы о `pnpm exec` до `approve-builds`: `packages/core/README.md:22`,
  `packages/core/docs/getting-started.md:58`, `packages/core/docs/troubleshooting.md:10-13`.
- `packages/core/skills/front-audit/SKILL.md:61-62` (голые `check …`), `packages/core/docs/skills.md:321-328`
  (список `/front-audit`), гейт `scripts/skills-guide.test.ts:46-79`.
- `packages/core/src/lib/status/build-data.ts:119-190`, `lib/content/translation-marker.ts:84-118`.
- `.cursor/rules/code-style.mdc:67`, `packages/core/src/eslint.ts:233`, `scripts/eslint-config.test.ts:32`.

## Tasks & Acceptance

**Execution — партия A (`sizes` и колонки):**

- [x] `sizes.ts` -- `documentIndexSizes` (контейнер `min(V, layout.<width>) − 32`, `fluidColumnSizes` с
  колонками `masonryColumns`/`cardGridColumns`, list — как сейчас); допуск полосы для rect/square в
  `gallerySizes`; порог стопки Wrap Around + `SCROLLBAR_ALLOWANCE_PX`; множитель обрезки обложки
  (Design Notes). Удалить `SURFACE_SIZES.documentCard`, если без читателей.
- [x] индексы статей и курсов, `card-collection.astro`, `cards/build-data.ts`, `more-docs/resolve.ts` --
  `sizes` из раскладки и с обрезкой; `columns`/`gap` индекса `grid` из `portfolio.grid`.
- [x] `e2e/image-sizes.spec.ts` -- индексы статей и курсов, rect/square галерея, Wrap Around; при
  необходимости демо получает недостающую поверхность.

**Execution — партия B (setup и сайт из `init`):**

- [x] `index.ts` -- `recordSetupLock` первым в `astro:config:setup`; тест в `index.test.ts`.
- [x] `build-demo-from-pack.ts` -- `assertInitSite` требует `404.html` и `<locale>/404.html` локалей
  сайта; тест.
- [x] `ci.yml` -- шаг `init` на `--init-pnpm 11.28.0` вместо 11.29.1 (Design Notes); замер `pnpm exec
  astrum-scena --help` в TTY (`script -q`) на 11.28.0 до `approve-builds`; если падает — документы и
  `CHANGELOG` говорят правду, иначе результат в Implementation Notes.

**Execution — партия C (skills, черновики, стиль):**

- [x] `front-audit/SKILL.md` -- `astrum-scena check pages` (и остальные голые `check …` с префиксом);
  `packages/core/docs/skills.md` -- строка `astrum-scena check pages`.
- [x] `lib/status/build-data.ts` -- черновик без локали даёт строку с пустой ячейкой (пара и строка терпят
  отсутствующую локаль, проверка устаревшего перевода её пропускает); тест; опубликованный документ без
  локали по-прежнему роняет сборку.
- [x] `.cursor/rules/code-style.mdc` -- default export разрешён и в `src/drafts/<id>/draft.ts`;
  `scripts/eslint-config.test.ts` -- случай `draft.ts`.
- [x] `CHANGELOG.md`, `deferred-work.md` (пять записей эпика 7 → `closed_by`), `epics.md` (галочки 7.6).

**Acceptance Criteria:**

- [x] `sizes` карточек индексов статей и курсов следует их раскладке (`masonry`, `grid`, `list`).
- [x] rect/square и Wrap Around учитывают полосу и дробный вьюпорт; Wrap Around переключается со
  стопкой.
- [x] Обложка в рамке `ratio` получает `sizes` ≥ нарисованной ширины фото (индексы и MoreDocuments).
- [x] `e2e/image-sizes.spec.ts` проверяет индексы, rect/square и Wrap Around и краснеет на старых `sizes`.
- [x] Индекс `grid` рисует число колонок из конфига.
- [x] Неудачный `astro:config:setup` записывает увиденный lock.
- [x] Проверка сайта из `init` падает без страниц 404 ядра.
- [x] CI проверяет сайт из `init` на pnpm 11.28.0; вопрос `pnpm exec` в TTY решён замером.
- [x] Гейт гайда по skills видит `check pages` у `/front-audit`; черновик без локали не даёт зелёный
  `check content` при падающей сборке.
- [x] Правило стиля про default export совпадает с пресетом.

## Implementation Notes

- Партия A. Список (`kind: list`) сохраняет оценку `documentListItem`, но обрезка обложки (`ratio` списка — тоже
  `object-fit: cover`) умножает её `vw`: `documentListItemSizes(cropScale)`. Множитель считается по аспекту
  мастера из манифеста (`cardCropScale`, общий допуск округления с `galleryCropScale` через `coverCropScale`).
- `card-collection.astro`: сетка без своих `columns`/`gap` берёт `portfolio.grid` (как masonry — `portfolio.masonry`),
  индексы ничего не передают; `sizes` индексов считается из тех же значений. Демо не рисует индекс `grid`, отрисовка
  демо не менялась, поэтому `test:e2e:docker` не нужен; `columns` индекса `grid` проверяет `cards.test.ts`.
- e2e: headless Chromium Playwright запускается с `--hide-scrollbars`, поэтому спек снимает флаг на уровне файла
  (`launchOptions` нельзя задать группе) и рисует стилизованную полосу 15px; группа «beside a scrollbar» проверяет,
  что ширина раскладки = вьюпорт − 15, и обходит 500–560px шагом 2 и контрольные ширины. Остальные тесты файла
  идут с тем же флагом: полосы появляются только при переполнении страницы, все зелёные.
- Контроль «старые `sizes` в сборке»: литерал `documentCard`, допуск только у justified и порог 512 — e2e краснеет
  на индексе статей (1100px, без полосы; 641px с полосой), rect/square (516px с полосой) и Wrap Around (514px с
  полосой). Индекс курсов — список, его `sizes` не менялся, он на старом коде не краснеет.
- После ревью партии A. Обрезку обложки карточки проверяет `lib/cards/build-data.test.ts`: статья демо с
  ландшафтной обложкой в рамке `portrait` получает `sizes(cardCropScale(...))`; контроль — резолвер передаёт `1`,
  тест падает (`crop 1` вместо `crop 2.2514…`).
- `imageSizesChecks` (`e2e/helpers.ts`) считает нарисованную ширину картинки `object-fit: cover` как ширина
  бокса × max(1, аспект фото / аспект бокса); аспект фото — из атрибутов `width`/`height` (их имеет и ленивая,
  ещё не загруженная картинка). Контроль: сборка с резолвером, передающим `1`, — e2e карточек не краснеет, в
  демо нет обложки шире своей рамки на проверяемых поверхностях (список курсов — `vista`, MoreDocuments статьи —
  `original`); эту регрессию держит юнит-тест выше. Зато новое измерение нашло дефект галереи: square Gallery
  блоков на 375px рисует 609.8px при обещании ~607px — множитель обрезки брал аспект самого мелкого
  деривата (`200×113`, 1.770), а браузер рисует `800×450` (1.778). Исправлено в `gallery/build-data.ts`:
  обрезка берёт самый широкий аспект среди деривативов фото (то же — `widestAspect` у карточек); e2e зелёный.
- Rect и square — две поверхности e2e со своими селекторами, исчезновение одной раскладки валит контроль
  «> 0 картинок».
- Оценка списка: `(max-width: 1023.98px)` вместо `1023px` — `card-list.css` раскладывает строку с `min-width:
  1024px`, вьюпорт 1023.5 ещё в стопке; тест `documentListItemSizes` на 1023 / 1023.5 / 1023.98, контроль с
  `1023px` падает на 1023.5.
- Партия B. `recordSetupLock` стоит первым в `astro:config:setup`, до `assertNoCoreOwnedConfig`; тест `index.test.ts`
  меняет lock и запускает setup с `site` в `astro.config` — повтора нет. Контроль: со старым порядком тест видит
  10 эмиссий за 5 с.
- `assertInitSite` берёт локали из `content.locales` в `site.yaml` сайта из `init` (после сборки, до правок
  `assertInitSiteEdits`) и требует `dist/404.html` и `dist/<locale>/404.html` (общий `notFoundPages` с
  `expectedCorePages`); `site.yaml` без локалей — ошибка. Контроль: без проверки тест «not-found page» не видит
  исключения.
- Замер pnpm 11.28.0 (corepack, тарбол ядра 0.7.5, пиры по диапазонам демо, без `pnpm_config_verify_deps_before_run`):
  `pnpm add` выходит с 1 и `ERR_PNPM_IGNORED_BUILDS` для esbuild; до `approve-builds` (нет `pnpm-workspace.yaml`)
  `pnpm exec astrum-scena --help` под `script -q` (stdin и stdout — TTY) и без TTY выходит с 0 и печатает справку.
  Документы («`pnpm exec` already works») говорят правду, правок не требуется.
- После ревью партии B. `ci-workflows.test.ts` требует, чтобы версия pnpm 11 в `--init-pnpm` шага CI равнялась
  `SUPPORTED_PNPM.floor`; контроль: `11.29.1` в `ci.yml` — тест падает (`[ '11.29.1' ]` вместо `[ '11.28.0' ]`).
- `assertInitSite` запускает `pnpm exec astrum-scena --help` (без TTY) между `pnpm add` и `approve-builds` и падает,
  если тот выходит не с 0, — так CI проверяет обещание гайдов на нижней границе pnpm; юнит-тест с падающим `exec`.
  Контроль: `bogus-command` вместо `--help` — `pnpm demo:packed --init-site-only --init-pnpm 11.28.0` падает с
  «pnpm exec … before pnpm approve-builds esbuild, which the guides say works»; с `--help` — зелёный на 11.28.0.
- Партия C. `front-audit/SKILL.md` зовёт все четыре гейта с `pnpm exec astrum-scena`, гайд перечисляет
  `astrum-scena check pages`. Контроль: без строки в гайде `skills-guide.test.ts` падает («the guide lists […] but
  the skill calls […, check pages, …]»).
- `/status/`: пара документа терпит отсутствующую локаль, если ни одна из его локалей не опубликована; строка берёт
  заголовок локали показа, иначе первой имеющейся по порядку `content.locales`, без `routeHref`, `status` и
  `translation` (пустая ячейка, вне счётчиков current/needs-review); опубликованный документ без локали по-прежнему
  роняет сборку. Тесты `build-data.test.ts` (черновик без перевода и без эталона; опубликованный в одной локали без
  третьей) и `site-status.test.ts` (пустая ячейка). Контроль: со старым `build-data.ts` тест черновика падает.
  Сборка демо с черновиком статьи только в `en`: `check content` зелёный, `pnpm build` зелёный, `/status/` рисует
  строку с пустой ячейкой; черновик удалён.
- После ревью партии C. Тест `build-data.test.ts` «titles a draft without its display locale…»: локали `de, ru, en`,
  нет `de`, у `en` и `ru` разные заголовки, записи поданы как `en, ru` — строка берёт заголовок `ru`. Контроль:
  `entryOr` с первой поданной записью (`Object.keys(pair.byLocale)[0]`) — тест падает. Раздел гайда о статусе
  перевода (`docs/skills.md`) говорит о пустой ячейке непереведённого черновика и о падении сборки опубликованного
  документа без локали.
- Правило стиля: default export разрешён в конфигах, `src/drafts/<id>/draft.ts` и входе интеграции;
  `eslint-config.test.ts` проверяет `demo/src/drafts/probe/draft.ts` (разрешён) и соседний `helper.ts` (запрещён).
- Пять записей `deferred-work.md` с целью 7.6 перенесены в `deferred-work-history.md` с
  `closed_by: spec-7-6-core-fixes-after-epic-7.md`; критерии 7.6 в `epics.md` отмечены.

## Spec Change Log

## Review Triage Log

Ревью 1, партия A (Codex: blind, edge-case, verification-gap).

| # | Находка | Вердикт | Маршрут | Основание |
|---|---------|---------|---------|-----------|
| 1 | e2e мерит рамку `<img>`, а не кадрированное фото; резолвер карточки, передающий масштаб 1, прошёл бы все проверки (blind 5, vgap 1) | medium | patch | `e2e/helpers.ts:303` берёт `getBoundingClientRect().width` — при `object-fit: cover` это ширина рамки; `more-docs/resolve.test.ts:28` мокает резолвер, тестов `resolveDocumentCard` с обложкой шире рамки нет |
| 2 | Список на дробном вьюпорте 1023–1024 ещё в колонку, а `sizes` уже обещает 45vw (edge 1) | medium | patch | `card-list.css:45` складывает по `@media (min-width: 1024px)`, условие `(max-width: 1023px)` у `documentListItemSizes` и `SURFACE_SIZES.documentListItem` не покрывает 1023.x; правка — `1023.98px`, как `galleryAsideColumnSizes` |
| 3 | rect и square в e2e делят один селектор: пропажа одной раскладки не замечена (blind 6) | low | patch | `e2e/image-sizes.spec.ts:28` — `:is(rect, square) img` с общим условием > 0 картинок; прямая правка — две поверхности |
| 4 | Обрезка шире 800px упирается в потолок `SURFACE_MEDIA` (blind 1) | low | reject | Never спека: «не трогать `SURFACE_MEDIA`»; потолок карточек 800px — решение ADR-0008 |
| 5 | Допуск 0.5% считает обрезку на 0.4% отсутствующей (blind 2, edge 2) | low | reject | `geometry.ts:27` — допуск снимает шум округления размеров манифеста; ступени srcset (400/800) грубее 0.5%, файл не меняется; общий допуск с `galleryCropScale` намеренный |
| 6 | Полоса шире 18px (кастомная) ломает допуск (blind 3) | low | reject | `sizes.ts:45-51` фиксирует допустимые 15–17px классической полосы; оверлейные полосы — 0; поддержка произвольной полосы — новый параметр, не прямая правка |
| 7 | Обход вьюпортов повторяется для каждой карточки (blind 4) | low | reject | обход ~1250 вьюпортов × дешёвый `masonryColumns` раз на карточку при сборке; индексы — десятки карточек; кэш — новая сложность |
| 8 | e2e индексов проверяет только раскладку демо, не grid/list (blind 7) | low | reject | раскладки grid/list и колонки по умолчанию охраняют юнит-тесты `sizes.test.ts:761,768` и `cards.test.ts`; e2e других раскладок требует второго конфига демо |
| 9 | Плотный обход с полосой только 500–560px (blind 8) | low | reject | `sizes.test.ts:785` обходит все вьюпорты индекса с полосой 0/15/17 и дробью; e2e — выборочная охрана по замыслу 7.5a |

Ревью 2, партия B (Cursor `gpt-5.6-sol-medium`: blind, edge-case, verification-gap — у Codex все три слоя
вышли с кодом 1, лимит; перезапуск на Cursor — решение агента по поручению владельца).

| # | Находка | Вердикт | Маршрут | Основание |
|---|---------|---------|---------|-----------|
| 1 | Тест CI проверяет только мажоры pnpm, возврат на 11.29.1 остаётся зелёным (vgap 1, blind 2) | medium | patch | `scripts/ci-workflows.test.ts:364-380` не сравнивает версию с `SUPPORTED_PNPM.floor`; критерий «CI проверяет на 11.28.0» — инвариант без охраны |
| 2 | Документы и CHANGELOG обещают `pnpm exec` до `approve-builds`, а проверка сайта из `init` этого не делает (blind 1, edge 3) | low | patch | `assertInitSite` идёт от установки сразу к `approve-builds`; замер был разовым; вызов `--help` между ними — прямая добавка |
| 3 | `existsSync` пропустит каталог или пустой файл с именем `404.html` (blind 3, edge 2) | low | reject | Astro пишет страницу 404 файлом `dist/404.html`; ни один путь сборки не создаёт там каталог, а пустую страницу ловит `assertDemoPages` для демо тем же билдом ядра |
| 4 | Фикстура проверяет только локаль `en` (blind 4) | low | reject | `notFoundPages` перебирает локали так же, как `expectedCorePages`, который тестирован на всех локалях демо (`build-demo-from-pack.test.ts:501`); сайт из `init` одноязычный |
| 5 | Нет теста для падения setup на `i18n` (blind 5) | false | reject | порядок не зависит от поля: `recordSetupLock` стоит до `assertNoCoreOwnedConfig` целиком (`index.ts:284-287`), какое бы поле тот ни отверг |
| 6 | Lock может смениться между записью и чтением конфига (edge 1) | low | reject | разрыв между `recordSetupLock` и `loadSiteConfig` был и до перестановки; повтор в таком случае — лишний перезапуск dev, не потеря; правка требует нового API снимка |

Ревью 3, партия C (Cursor `gpt-5.6-sol-medium`: blind, edge-case, verification-gap — Codex всё ещё
упирается в лимит).

| # | Находка | Вердикт | Маршрут | Основание |
|---|---------|---------|---------|-----------|
| 1 | Тест черновика без локали не проверяет порядок запасной локали: одинаковые заголовки и одна доступная локаль (vgap 1, blind 2) | low | patch | `build-data.test.ts:392-408`; замена поиска по `content.locales` на первую вставленную запись не роняет ни один тест |
| 2 | Гайд по skills обещает одно значение перевода на документ, а черновик без локали теперь даёт пустую ячейку (blind 6) | low | patch | `packages/core/docs/skills.md:89-91`; прямая правка одной фразой |
| 3 | Заголовок из запасной локали получает `lang` локали показа (blind 1, edge 1) | low | reject | запасная локаль нужна только черновику без файла локали показа, а это обычно эталонная локаль — черновик без эталонного файла редок; правка — новое поле строки и атрибут в шаблоне |
| 4 | Пропавшая локаль скрывает устаревший перевод в другой локали черновика (blind 3) | low | reject | решение владельца в замороженном блоке: черновик без файла одной из локалей показывается с пустой ячейкой; свежесть сравнима только у полной пары |
| 5 | Пустая ячейка ничего не объясняет (blind 4) | false | reject | пустая ячейка — решение владельца 2026-12-13 (замороженный блок, вариант «а») |
| 6 | Неполный черновик входит в `totalPairs` (blind 5) | low | reject | `build-data.ts:288` считает строки; непереведённый черновик и правда не «актуален», и итог показывает несделанную работу; разделение счётчиков — новая семантика сводки |
| 7 | Нет интеграционного теста сборки `/status/` (blind 7) | low | reject | сборка зовёт тот же `pairDocuments`, что покрывают тесты модели; реальная сборка демо с черновиком без `ru` прошла и показала пустую ячейку (Implementation Notes) |
| 8 | Не проверены неполные страницы и курсы (blind 8) | low | reject | `pairDocuments` и `buildRow` не различают коллекции для неполной пары; `documentRouteHref` для неполной пары возвращает `undefined` до любой ветки коллекции |
| 9 | Сборка статуса принимает локали вне `content.locales` (blind 9) | low | reject | поведение старше 7.6 (`pairDocuments` до изменения так же группировал записи); `check content` отвергает неактивную локаль раньше (`translation-marker.ts:101-107`) |

## Design Notes

- **Обрезка обложки.** Рамка с аспектом `r` и фото с аспектом `a > r`: `<img>` рисуется шире карточки в
  `a / r` раз (как `galleryCropScale`). `sizes` карточки — ширина карточки × этот множитель; масштаб
  применяется к каждой части `sizes` (как `contactsAsideSizes`). Без фото или при `a ≤ r` — 1.
- **Индексы.** Ширина `.content--<width>`: `100vw − 32px` до `layout.<width>`, затем `layout.<width> −
  32`. Masonry: `masonryColumns(portfolio.masonry)`; grid: `cardGridColumns` с `portfolio.grid` и числом карточек; list:
  `documentListItem`.
- **Wrap Around.** Стопка по контейнеру ≤ 480px, а media query видит вьюпорт с полосой: условие стопки
  `(max-width: 512 + SCROLLBAR_ALLOWANCE_PX)`.
- **pnpm.** Проверять нижнюю границу полезнее, чем промежуточную 11.29.1: pnpm 12 репозитория уже
  покрывает верх; шаг заменяется, не добавляется (время CI то же).
- **Правило стиля.** Отдельного гейта на текст правила нет (гейты — только для ядра); поведение пресета
  охраняет `eslint-config.test.ts`.

## Verification

**Commands:**

- `pnpm --filter @picasso-ai/astrum-scena test -- sizes` и тесты затронутых модулей -- зелёные.
- `pnpm test:e2e -- image-sizes`, `pnpm check`, `pnpm build` -- зелёные; `pnpm test:e2e:docker`, если
  менялась отрисовка индекса `grid`.

**Регрессии и положительные контроли (демонстрируются в реализации):**

- Юнит-тесты по строкам матрицы: вернуть литерал `documentCard` — падает 609px; убрать допуск у rect —
  падает ~488px; вернуть порог 512 — падает Wrap Around на 520; убрать множитель обрезки — падает 675px.
- e2e: каждая новая поверхность находит > 0 картинок; старые `sizes` в сборке — e2e краснеет на ней.
- Setup: без перестановки тест видит незаписанный lock (повтор не эмитится).
- `assertInitSite`: удалить `404.html` из фикстуры — тест падает с именем страницы.
- Гейт skills: голый `check pages` — `skills-guide.test.ts` не видит команду (контроль: с префиксом и без
  строки в гайде — падает).
