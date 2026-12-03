---
title: 'Непустые подписи таксономии, нейтральные подписи курсов и e2e смены языка по menu.lang'
type: 'bugfix'
created: '2026-12-03'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '147934d77bef61031be14c014f7137a0f56a9346'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `categories[].label`, `places[].name`, `tags[].label` и `copy.description` слайда
`featured` принимают пустую строку в активной локали, и сборка выводит пустой чип, имя места или
описание слайда. Подписи модуля курсов `courses.moreDocuments.{heading,label}` («More Tours» /
«Другие туры») расходятся с `courses.title` («Courses» / «Курсы») и несут формулировку исходного
сайта. E2e смены языка на desktop всегда ищет переключатель в шапке и падает на допустимом
`menu.lang: off`.

**Approach:** эти поля схем контента получают `localizedText(locales, { required: true })`, как
заголовки; подписи курсов становятся «More Courses» / «Другие курсы»; хелпер e2e выбирает
переключатель по конфигу демо (оверлей ниже lg, иначе шапка при `menu.lang` ≠ `off`, иначе футер при
`footer.lang` ≠ `off`, иначе тест пропускается с причиной). Последняя часть 6.18 (критерии 6, 7, 8)
и выпуск ядра `0.6.18` ветки.

**Decision (владелец, 2026-12-03):** запрет пустых подписей не считается breaking: строка
`Changed` в `CHANGELOG.md` без `**Breaking:**` и без записи `UPGRADING.md` — ни демо, ни исходный
сайт пустых подписей не имеют, а сборка с пустой подписью падает с путём поля.

## Boundaries & Constraints

**Always:**
- Пустой считается строка из одних пробелов, как у `required` сейчас; сообщение называет поле и
  локаль.
- Выбор переключателя в e2e — из `demoConfig` (`menu.lang`, `footer.lang`), без литералов; локатор
  по `aria-label` полного имени языка работает и в режиме `code`.
- Подписи курсов в обеих локалях содержат `courses.title` своей локали (без учёта регистра).
- Выпуск: `packages/core/package.json` → `0.6.18`; записи `[Unreleased]` в `UPGRADING.md`
  переходят в секцию `## [0.6.18]`, `[Unreleased]` остаётся пустым.

**Never:**
- Не менять `localizedText` и `required` для других полей (`description` альбома и документа может
  быть пустой).
- Не трогать разметку и поведение переключателей языка, только e2e.
- Не запускать `/ver`, не править `package.json` репозитория и раздел `[1.6.18]` `CHANGELOG.md` —
  это делает `/ver` владельца.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Пустая подпись категории | `label: { en: '', ru: 'Места' }` | схема отклоняет | ошибка с путём `label.en`, «must not be empty» |
| Пробелы в имени места | `name: { ru: '  ' }` | схема отклоняет | путь `name.ru` |
| Пустое описание inline-слайда | `copy.description.en: ''` | схема отклоняет | путь `copy.description.en` |
| Непустые данные демо | текущие YAML демо | сборка как сейчас | N/A |
| Compact-вьюпорт | любой `menu.lang` | клик в оверлее | N/A |
| Desktop, `menu.lang: full`/`code` | демо | клик в шапке (`banner`) | N/A |
| Desktop, `menu.lang: off`, `footer.lang: code` | конфиг с `off` | клик в футере (`contentinfo`) | N/A |
| Desktop, оба `off` | конфиг | тест пропущен с причиной | N/A |

</frozen-after-approval>

## Code Map

- `packages/core/src/config/localized-text.ts:34` -- `localizedText(locales, { required })`:
  `required` отклоняет `trim() === ''` в активной локали; переиспользовать как есть.
- `packages/core/src/lib/content/schemas.ts:343-370` -- `categorySchemaFor` (`label`),
  `placeSchemaFor` (`name`), `tagSchemaFor` (`label`): `localizedText(locales)` → `required: true`;
  `:441` `dimensionValueSchemaFor` (`label`) -- то же (значения измерения выводятся теми же чипами,
  что категории); `:470` `featuredInlineCopySchemaFor` (`description`) → `required: true`.
- `packages/core/src/lib/content/schemas.test.ts` -- юнит-тесты схем: строки матрицы.
- `packages/core/src/modules/courses/{en,ru}.json` -- `courses.moreDocuments.heading`/`label`
  → «More Courses» / «Другие курсы».
- `packages/core/src/i18n/dictionaries.test.ts` или `src/modules/courses/` (рядом с тестами модуля)
  -- тест: в каждой локали словаря модуля `heading` и `label` содержат `courses.title` без учёта
  регистра.
- `packages/core/src/lib/content/more-docs/registry.ts:31` -- ключи курсов; не менять.
- `e2e/more-documents.spec.ts:63` -- берёт заголовок через `t(lang)`; правок не требует.
- `e2e/helpers.ts:168-183` -- `switchLanguageVia`; вынести выбор места в чистую функцию
  (`languageSwitchPlace(config, compact)` → `'overlay' | 'header' | 'footer' | undefined`) и
  использовать её; при `undefined` — `test.skip` с причиной. Футер: `getByRole('contentinfo')` +
  `navigation` с `nav.language.label`.
- `e2e/helpers.test.ts` -- юнит выбора места на `demoConfig` с подменёнными `menu.lang`/`footer.lang`
  (запускается в `pnpm check`, проект vitest `e2e`).
- `packages/core/src/components/site-header.astro:182`, `site-footer.astro:149`,
  `menu-overlay.astro:89` -- источник правды: шапка рисует переключатель только при `menu.lang` ≠
  `off`, футер — по `switcherDisplay(footer.lang)`, оверлей — всегда при ≥ 2 локалях; не менять.
- `packages/core/src/config/language-switcher.ts` -- `switcherDisplay`; переиспользовать в хелпере.
- `UPGRADING.md:38` -- `## [Unreleased]` с записью `site.theme.favicon.file` (6.18a) → секция
  `## [0.6.18]` над `## [0.6.17]`.
- `packages/core/package.json:3` -- `0.6.17` → `0.6.18`.
- `CHANGELOG.md` `[Unreleased]` -- строки `Fixed`/`Changed` этой части.

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/src/lib/content/schemas.ts` -- `required: true` у пяти полей Code Map -- критерий 7.
- [x] `packages/core/src/lib/content/schemas.test.ts` -- строки матрицы для каждого поля: пустая и
  из пробелов отклоняются с путём локали, непустая принимается -- критерий 7.
- [x] `packages/core/src/modules/courses/{en,ru}.json` -- новые подписи; тест согласованности с
  `courses.title` -- критерий 8.
- [x] `e2e/helpers.ts`, `e2e/helpers.test.ts` -- выбор места переключателя по конфигу и его юнит;
  `switchLanguageVia` ведёт к футеру при `menu.lang: off` и сообщает о пропуске, когда переключателя
  нет -- критерий 6.
- [x] `e2e/navigation.spec.ts`, `e2e/inner.spec.ts` -- пропуск теста, когда переключатель на этом
  вьюпорте недоступен (через хелпер), без своей логики -- критерий 6.
- [x] `CHANGELOG.md` -- строки `[Unreleased]`: `Changed` (подписи без `**Breaking:**`), `Fixed` (подписи курсов).
- [x] `packages/core/package.json`, `UPGRADING.md` -- выпуск `0.6.18`.

**Acceptance Criteria:**
- [x] Схемы `categories`, `places`, `tags`, значений измерений и inline-копии слайда `featured`
  отклоняют пустую подпись в активной локали; демо собирается.
- [x] `courses.moreDocuments.heading`/`label` в обеих локалях содержат `courses.title`, без «tour»/«тур»;
  юнит-тест это стережёт.
- [x] `switchLanguageVia` выбирает шапку, футер или оверлей по `menu.lang`/`footer.lang` демо;
  юнит в `e2e/helpers.test.ts` покрывает все четыре ветки, e2e смены языка зелёные на демо.
- [x] `packages/core/package.json` — `0.6.18`, `UPGRADING.md` содержит `## [0.6.18]`, `pnpm
  release:check` доходит до проверок, требующих коммита (или проходит).
- [x] `pnpm check`, `pnpm build` и `pnpm test:e2e:docker` проходят.

## Implementation Notes

- `e2e/helpers.ts`: `languageSwitchPlace(config, compact)` — чистая функция по `menu.lang` и
  `switcherDisplay(footer.lang)`; `languageSwitchPlaceOrSkip()` вызывается в начале трёх тестов смены
  языка (`navigation.spec.ts`, `inner.spec.ts`) до навигации и ещё раз внутри `switchLanguageVia` как
  страховка для будущих вызовов.
- Две фикстуры с пустым `copy.description` inline-слайда (`schemas.test.ts`, `featured.test.ts`)
  получили непустой текст: новое правило их отклоняло.
- `docs/more-documents.md`: таблица подписей — «Другие курсы» / «More Courses»; строка про
  «More Tours» исходного сайта в истории оставлена.
- Тест подписей курсов (`modules/courses/dictionaries.test.ts`) проверяет и вхождение
  `courses.title`, и отсутствие «tour»/«тур» (добавлено основной сессией после сверки diff).
- `pnpm release:check` проходит `check:api-breaking` и сообщения коммитов и останавливается на
  версии ядра: она ждёт версию репозитория `1.6.18`, которую ставит `/ver` владельца.

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind — B, edge-case — E, verification-gap — V).

| # | Находка | Вердикт | Обоснование | Маршрут |
|---|---------|---------|-------------|---------|
| B4, V1 | ветка футера `switchLanguageVia` в браузере не кликается: замена `contentinfo` на `banner` оставляет всё зелёным | medium | юнит проверяет только выбор места; у демо в замке `footer.lang: code` (`demo/site.lock.yaml:155`), так что футерный переключатель есть на desktop и проверяется без второй сборки | patch |
| E2 | пустой `courses.title` делает проверку вхождения тривиальной | low | `''` входит в любую строку; исправление — одно утверждение | patch |
| B9 | `docs/more-documents.md:44` относит `course` к коллекции `pages` с `kind: course` | low | `more-docs/registry.ts:26-32` грузит коллекцию модуля `COURSES_COLLECTION` с конфигом `modules.courses.moreDocs`; прямая правка строки | patch |
| B3 | снимок API не отличает `required: true` от `false` | medium | `capturedSource` в `scripts/lib/api-surface.ts` хеширует исходник замыкания, один дайджест `d6b7290780a4` у всех полей `localizedText`; механизм был до 6.18c | defer (target triage) |
| B1, E4 | `<br>` или `[x]` в описании слайда проходит проверку, а `cleanText` (`featured.ts:263`) делает его пустым | low | критерий — пустая строка; разметка вместо текста в YAML слайда в обиходе не встречается, а исправление — проверка очищенного текста в схеме, новая ветка | rejected |
| B2 | нет записи `UPGRADING.md` для сайтов с пустыми подписями | false | решение владельца 2026-12-03 в Intent: не breaking, без записи `UPGRADING.md`; ни демо, ни исходный сайт пустых подписей не имеют | rejected |
| B5, V2 | пропуск `languageSwitchPlaceOrSkip` при обоих `off` не проверен в Playwright | low | ветка `undefined` стережётся юнитом `finds no switcher … both are off`; конфиг с обоими `off` у демо недостижим (`demo/site.lock.yaml:90,155` — `code`), а проверка пропуска требует второй сборки демо | rejected |
| B6 | оверлей ищет ссылку по частичному имени, «Learn Russian» совпало бы | low | локатор оверлея не изменён (`overlayPanel(page).getByRole('link', …)` был в baseline `helpers.ts`), пункты меню демо — Portfolio/Articles/Courses | rejected |
| B7 | нет тестов загрузчика YAML с пустой подписью и именем файла в ошибке | low | путь ошибки — общий `localizedText` с `required`, который уже даёт `path.locale` у заголовков; новые юниты проверяют путь `<поле>.<локаль>` и текст | rejected |
| B8, V3 | доступное имя блока курсов без заголовка не проверено | low | диф меняет только значения словаря, которые стережёт `dictionaries.test.ts`; привязка `labelKey: 'courses.moreDocuments.label'` (`registry.ts:32`) не тронута | rejected |
| E1 | при трёх локалях футер показывает только первую другую | false | та же `language-switcher.astro` (`other = locales.find(...)`) рисует и шапку, поведение футера не отличается от уже проверяемого пути; у демо две локали | rejected |
| E3 | версия ядра 0.6.18 при репозитории 1.6.17 | false | `AGENTS.md`: `build(core)` идёт рядом с коммитом `/ver`, который ставит 1.6.18; спецификация запрещает запускать `/ver` (Never) | rejected |

## Design Notes

- Значения измерений (`dimensionValueSchemaFor`) в критерии не названы, но выводятся тем же чипом,
  что категории, и пустая подпись даёт тот же дефект; включены ради единого правила.
- Выбор места переключателя — чистая функция, чтобы ветку `off` можно было проверить без второй
  сборки демо: e2e демо проходит только ветку шапки (и оверлея), ветку футера стережёт юнит.

## Verification

**Commands:**
- `pnpm check` -- зелёный (2885 юнит-тестов, `check:upgrading` видит ядро 0.6.18).
- `pnpm build` -- зелёный (124 страницы; в YAML демо пустых подписей нет).
- `pnpm test:e2e:docker` -- зелёный (819 passed, 101 skipped); смена языка на desktop-1440 и wide-1920
  идёт через шапку.
- `pnpm release:check` -- `check:api-breaking` и сообщения коммитов проходят, стоп на версии ядра
  (ждёт `1.6.18` от `/ver`).
- После добавления проверки «tour/тур»: `npx vitest run src/modules/courses/dictionaries.test.ts` из
  `packages/core` -- 3 passed; полные прогоны после этой правки не перезапускались.

Регрессии и позитивные контроли (каждая поломка показывается один раз):
- схемы: вернуть `localizedText(locales)` у `label` категорий → падает тест пустой подписи
  категории;
  контроль — непустая подпись принимается тем же тестом.
- подписи курсов: вернуть «More Tours» → падает тест согласованности для `en`; «More Tours Courses»
  → падает `expected 'more tours courses' not to match /tour|тур/`; контроль — тест прошёл по обеим
  локалям модуля (их ≥ 2).
- e2e футера (после ревью): в `switchLanguageVia` `'contentinfo'` заменён на `'banner'` → `pnpm test:e2e
  --no-build -g "footer switcher"` падает на desktop-1440 и wide-1920 с `locator.click: Test timeout
  of 30000ms exceeded`; контроль — перед кликом тест удаляет переключатель шапки, а без мутации
  проходит через футер (2 passed, 2 skipped на compact).
- хелпер: выбор всегда возвращает `'header'` → падают юниты ветки футера и «оба off»; контроль —
  e2e смены языка на desktop-1440 кликает в `banner` (ветка шапки демо).

**Финальный прогон после патчей ревью (основная сессия):** `pnpm check` (2885 юнит-тестов, 225 файлов),
`pnpm build` (124 страницы) и `pnpm test:e2e:docker` (821 passed, 103 skipped) — зелёные.
