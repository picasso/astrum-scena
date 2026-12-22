---
title: '0.10.1 — проверка живого сайта, правила ADR в документации пакета, живые ссылки'
type: 'feature'
created: '2026-12-22'
status: 'done'
route: 'dispatch'
baseline_commit: '6edba25e0ff79cd35aacc9b285f3d0be5b14fac8'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/packages/core/docs/versions.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Часть действующих правил ядра записана только в русских ADR, а в трёх местах документация пакета им и коду противоречит. Документы ядра ссылаются на пути кода прежнего репо, и ничто это не ловит. Проверка живого сайта есть только в клоне прежнего репо, который скоро архивируется (история сайта 9.4b).

**Approach:** Патч-выпуск ядра `0.10.1`: недостающие правила в `packages/core/docs`, карта ADR, гейт относительных ссылок и команда `astrum-scena live check`.

## Boundaries & Constraints

**Always:**
- Решения владельца (2026-12-22): этот выпуск закрывает историю сайта 9.4a; ADR остаются на русском как история, в пакете правило написано целиком, а ссылка на ADR — только «почему так»; smoke — команда ядра.
- Работа идёт в новой ветке от `origin/main`: `feat/0-10-0` уже слита.
- Правило документации сверяется с кодом. Если ADR и код расходятся, верен код, а ADR в карте помечен устаревшим в этой части. Поведение сайта не меняется.
- `live check` только читает: GET, HEAD и один пустой POST на `/api/contact`, который обязан быть отклонён валидацией: на своём домене ровно 400, как отвечает обработчик ядра (решение владельца 2026-12-22). Ожидания берутся из конфига сайта и `public/_redirects`. То, чего ядро о хостинге не знает, включается флагами.
- Проверка, которой нечего проверить (ноль URL в sitemap, нет картинки при заданном `images.publicOrigin`), — ошибка, а не успех.
- Выпуск не ломающий: новый гейт — скрипт репо ядра, в `astrum-scena check` ничего не добавляется.
- Идентичность (AD-22): ни прежний репо, ни сайт, ни владелец не названы в файлах, коммитах и PR ядра.
- Запись про `name: CI` в `deferred-work.md` входит в выпуск (решение владельца 2026-12-22): шаблон workflow сайта и оба примера документации получают `name: CI`, запись закрывается этой спекой.

**Never:**
- Перевод ADR и `docs/` ядра; переписывание решений в ADR (правятся только ссылки).
- Правки сайта, обновление его ядра и архивация прежнего репо (9.4b, репо сайта); правки в `$REFERENCE_SITE_ROOT`.
- Запуск `live check` в CI или в джобе `deploy` (BK26); BK27, BK28; версия `1.0.0`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Всё в порядке | живой `origin` из конфига | строка `ok` на проверку, `live check OK`, код 0 | — |
| Другой deployment | `--origin https://<hash>.<project>.pages.dev` | origin в URL sitemap подменён; `/api/contact` — ровно 403 | иной код — FAIL |
| Пустой sitemap | индекс без `<loc>` или без страниц | FAIL, код 1 | «no URLs» |
| Страница | URL отвечает не 200 | FAIL с кодом и URL | остальные проверки идут дальше |
| Редирект | точное правило 301 ведёт не туда или не 301 | FAIL: ожидаемое и полученное | — |
| Нет `public/_redirects` | сайт без файла | проверяется только `/` → `/<default>/` | — |
| Форма | пустой POST на своём домене | ровно 400 | любой другой код (403, 404, 405, 429, 2xx, 5xx) — FAIL с кодом |
| Медиа | `publicOrigin` не задан | проверка пропущена с сообщением | — |
| `--www` | `www.<host>/<path>?q` | один 301 на origin с путём и query | с чужим `--origin` — ошибка аргументов |
| `--analytics` | главная каждой локали | ровно один `beacon.min.js` | 0 или 2 — FAIL |
| Сеть | `fetch` бросил ошибку | FAIL этой проверки | остальные идут дальше |

</frozen-after-approval>

## Code Map

`core/` = `packages/core/`, остальные пути — от корня репо.

- `core/src/cli/registry.ts` — `COMMANDS` (рядом с `dist check`), `OPTION_DESCRIPTIONS`; `core/src/cli/run.ts` — `RUNNERS`. Затем `pnpm api:snapshot` и `pnpm docs:reference`.
- `core/src/cli/context.ts` — `CliContext.fetch` типа `FetchLike` (только HEAD, `images/public-domain-check.ts`): для GET и POST нужен более широкий тип, не ломающий `images check-live`. Тесты передают поддельный `fetch`.
- Переиспользовать: `loadSiteConfig`/`loadSiteSection` (`core/src/config/loader.ts`), `withRootRedirect` (`core/src/lib/site-files.ts:32`), `isPagesDevHost` (`core/src/lib/contact/host.ts`). Страница формы — `/<locale>/contacts/` (`core/src/pages/[locale]/contacts.astro`), остров `component-export="ContactForm"`.
- `core/src/lib/contact/handle.ts` — без заголовка `Origin`, равного origin запроса, ответ 400 раньше схемы: `live check` шлёт `Origin` и JSON `{}`, чтобы дойти до валидации.
- `AD-16` (`ARCHITECTURE-SPINE.md:294`) классифицирует ADR 0001–0014; статус 0015 и 0016 вывести из кода и `tooling.md`.
- Образец поведения (читать, не копировать дословно): `$REFERENCE_SITE_ROOT/scripts/smoke-production.ts`, `scripts/lib/smoke-contact.ts`. Его дефект — пустой sitemap печатает `ok`.
- Неверные описания: `core/src/lib/content/schemas.ts:257` (alt: на деле явный, иначе заголовок и первое предложение описания, `lib/portfolio/locale.ts:26`), `:420` (`slug` и `status` равны во всех локалях, `lib/content/integrity.ts:165`), `core/src/config/site-schema.ts:797` (общие поля — `TIER1_FIELDS`, `integrity.ts:88`: `coverId`, `publishedAt`, `legacyId`, `courseStatus`, `unlisted`). `docs/reference/*` генерируются, руками не править. `core/docs/content.md:30` тоже называет «the source of a document».
- `core/src/lib/portfolio/surface.ts` — потолки поверхностей; `lib/images/build/ladder.ts:20` — без увеличения; `lib/content/integrity.ts:280` — занятые id альбомов; `lib/redirects/contract.ts:80` — `unlisted` альбома переходит на фото.
- Гейты репо: `scripts/check.ts` (`CHECK_GROUPS`), образец `scripts/check-code-comments.ts` с `repositoryFiles()` и `isMain` из `scripts/lib/cli.ts`.
- Битые ссылки (2026-12-22): `docs/adr/0009`, `0010`, `docs/blocks/{README,links,note}.md`, `docs/design/photo-text-model.md`, `docs/more-documents.md`. Чаще всего `../../src/…` → `../../packages/core/src/…`, часть файлов переименована. Скиллы ссылаются на `../../../AGENTS.md`: это путь после установки в сайт, не ошибка.
- `docs/README.md` — статус и «Отложенные решения» устарели (миграция, монорепо).

## Tasks & Acceptance

**Execution:**
- [x] `core/src/cli/commands/live-check.ts` (+ тест), `registry.ts`, `run.ts`, `context.ts` -- команда `live check [--origin <url>] [--www] [--analytics]` по матрице -- smoke без клона
- [x] `core/src/lib/content/schemas.ts`, `core/src/config/site-schema.ts` -- исправить три описания -- документация не противоречит коду
- [x] `core/docs/content.md` -- `slug`/`status` в локалях, одно фото на много альбомов, занятые id `recent-works` и `favorites`; что нужно для публикации; полная семантика `unlisted`; тексты фото (alt, caption); без увеличения, малый мастер, потолки поверхностей -- правила 0007, 0009, 0010, 0013, 0014
- [x] `core/docs/customization.md` -- почему проза 680, а 1200 только для списков; без jQuery: CSS, нативный API, затем малый остров -- 0006, 0008
- [x] `core/docs/getting-started.md`, `core/docs/contact-form.md` -- TypeScript `^6` и почему; сообщения остаются в чате Telegram, срок хранения задаёт и публикует сайт -- 0005, 0002
- [x] `packages/migrate-wp/docs/reference.md` -- digest errata не видит правок заголовка и excerpt -- 0011
- [x] `core/docs/infrastructure.md`, `core/docs/tooling.md` -- когда запускать `live check` и что он не доказывает (какая сборка открыта)
- [x] `core/templates/site/.github/workflows/ci.yml`, примеры в `core/docs/tooling.md:178` и `core/docs/infrastructure.md:209` -- `name: CI` первой строкой после комментария; ожидания в `core/src/cli/commands/init.test.ts:257` и `scripts/infrastructure-guide.test.ts` -- на PR нового сайта проверки подписаны `CI`, а не путём файла
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- закрыть запись про `name: CI` (`closed_by`) и перенести в `deferred-work-history.md`
- [x] `docs/adr/README.md` -- для каждого из 16 ADR: статус по AD-16, где правило в пакете, что устарело; `docs/README.md` -- убрать устаревший статус
- [x] `scripts/check-doc-links.ts`, `scripts/lib/doc-links.ts` (+ тесты), `package.json`, `scripts/check.ts` -- гейт `check:doc-links`: относительные ссылки Markdown ведут на существующие tracked-файлы; вне кода и code span; без `_bmad*` и скиллов -- инвариант ссылок
- [x] Документы из списка битых ссылок -- направить на нынешние файлы; если файла больше нет, назвать его текстом без ссылки
- [x] `AGENTS.md`, `.env.example`, `scripts/check-local-paths.ts`, `scripts/lib/local-paths.ts` (+ тест) -- убрать прежний репо и `REFERENCE_SITE_ROOT`; в примерах — `SITE_REPO_ROOT`; назвать `check:doc-links`
- [x] `CHANGELOG.md` -- записи под `[Unreleased]`

Вне реализации: `/ver` 0.10.1 и `build(core)` по просьбе владельца; PR, слияние и публикация в npm.

**Acceptance Criteria:**
- [x] `live check` на живом первом сайте (`--root "$SITE_REPO_ROOT" --www --analytics`, ядро из рабочей копии) заканчивается `live check OK`.
- [x] Каждая строка матрицы покрыта тестом с поддельным `fetch`.
- [x] Карта в `docs/adr/README.md` содержит все 16 ADR, и у каждого действующего правила есть место в документации пакета.
- [x] `pnpm check` красный на битой относительной ссылке в `docs/` и `packages/core/docs`, зелёный на итоговом дереве.
- [x] `git grep REFERENCE_SITE_ROOT` вне `_bmad-output` ядра пуст.
- [x] У шаблона `ci.yml` сайта и обоих примеров документации `name` равно `CI`, и тест это проверяет.
- [x] Снимок API только пополнился: `check:api-breaking` не находит ломающих изменений.

## Implementation Notes

- `fetch` команд CLI получил общий тип `packages/core/src/cli/http.ts` (`HttpFetch`): `live check` нужны тело, метод и `redirect: 'manual'`; поддельные `fetch` прежних тестов приведены к нему.
- Регрессии из Verification проверены по одной, каждая дала красный тест или FAIL гейта; код после них возвращён.
- `check:api-breaking` ломающих изменений не находит, но до `build(core)` красный: файлы пакетов изменены, а версия ещё `0.10.0`.
- `pnpm dev:local-images` из 0014 в ядре нет, это отмечено в карте ADR. Honeypot формы (0002) не проверялся.
- E2e не запускались: вид страниц не менялся.
- Ревью: гейт ссылок перешёл с регулярных выражений на `mdast-util-from-markdown`; пять пакетов разбора, которые уже ставит ядро, добавлены в корневые `devDependencies`.
- Коммита нет (оставлен владельцу).

## Spec Change Log

## Review Triage Log

### Проход 1 (2026-12-22)

Все три слоя — Cursor `gpt-6.2-sol-medium`: у Codex закончились кредиты. BH — Blind Hunter, EC — Edge Case Hunter, VG — Verification Gap.

| Находка | Суть | Вердикт | Основание |
|---|---|---|---|
| BH1 | индекс sitemap, который ссылается сам на себя, проходит | low, отклонено | Индекс пишет `@astrojs/sitemap`, самоссылка в нём не возникает; разбор структуры XML — новая ветвь ради недемонстрированного случая. |
| BH2 | явный порт в URL sitemap ломает адрес на preview | low, patch | `live-check.ts:78-87`: origin сравнивается по разобранному URL, а срезается по длине строки; исправление прямое. |
| BH3 | 301 на несуществующую страницу проходит | false | `astrum-scena dist check` (`lib/built-site/seo.ts:286`) отклоняет в сборке правило, цель которого не построена; матрица требует от `live check` сверять код и `location`. |
| BH4 | любой 400, даже от прокси, — успех | low, отклонено | Критерий «ровно 400» — решение владельца в замороженной части; 400 от прокси на свой JSON POST не показан. |
| BH5 | `beacon.min.js` считается и вне `<script>` | low, отклонено | Матрица задаёт счёт вхождений `beacon.min.js`; комментарий с этим именем на главной нужно написать нарочно. |
| BH6 | картинка берётся из метаданных страницы | low, отклонено | Проверяется, что `publicOrigin` отдаёт файл сайта; `og:image` на том же хосте доказывает то же. |
| BH7 | тела ответов не читаются и держат соединения | low, patch | `page()` при не-200, редиректы и POST не читают тело; лечится чтением тела в одном месте, `request`. |
| BH8 | незакрытый fence в цитате глотает ссылки после неё | medium, patch | `doc-links.ts:17-33`: fence живёт вне контейнера, гейт зелёный на битой ссылке; регулярки заменяются разбором `mdast-util-from-markdown`. |
| BH9 | код с отступом 4 пробела читается как ссылки | medium, patch | Та же причина, что BH8: своя грамматика вместо парсера. |
| BH10 | не видны definition с URL на следующей строке и title в скобках | medium, patch | Та же причина, что BH8. |
| BH11 | `](x.md)` без открывающей скобки и `\[a](b.md)` считаются ссылкой | medium, patch | Та же причина, что BH8. |
| BH12 | в чек-листе публикации нет `courseStatus` | medium, patch | `integrity.ts:200-208` требует его у курса на опорной локали; документация 0.10.1 обещает полный список. |
| BH13 | «A larger master is the only remedy» неверно для `no-watermarked-file` | medium, patch | `ladder.ts:27-37`: предупреждение дают и `widths`, `native`, `maxLongSide`, `watermark.aboveWidth`. |
| BH14 | WCAG 1.4.8 не запрещает строки длиннее 80 | low, patch | Критерий уровня AAA о наличии способа получить такую вёрстку; формулировка «allows» неточна. |
| EC1 | нормализация URL sitemap | low, patch | То же, что BH2. |
| EC2 | один чужой URL останавливает проверку остальных из того же файла | low, отклонено | Проверка всё равно FAIL и называет URL; остальные проверки идут, как требует матрица. |
| EC3 | `<loc>` в HTML или комментарии | low, отклонено | Чужой HTML с `<loc>` на своём origin не показан; то же, что BH1. |
| EC4 | медленное тело страницы даёт FAIL | false | Страница, которая не отдаётся за 30 с, сломана для посетителя; FAIL верен. |
| EC5 | непрочитанные тела | low, patch | То же, что BH7. |
| EC6 | неразбираемый URL в правиле останавливает остальные | low, отклонено | `new URL(путь, origin)` бросает только на адресах вроде `//[`; проверка тогда FAIL с причиной, а не ложный успех. |
| EC7 | beacon в тексте | low, отклонено | То же, что BH5. |
| EC8 | картинка вне `<img>` или с query | low, отклонено | То же, что BH6; ключи деривативов query не имеют. |
| EC9 | маркер ContactForm вне острова | low, отклонено | Кавычки в тексте Astro экранирует, `component-export="ContactForm"` в сыром виде пишет только `astro-island`. |
| EC10 | `fetch` отклоняется не-Error | false | Глобальный `fetch` отклоняется `TypeError` или `DOMException`; иной клиент передают только тесты. |
| EC11 | fence в цитате | medium, patch | То же, что BH8. |
| EC12 | код с отступом, экранирование | medium, patch | То же, что BH8. |
| EC13 | вложенные скобки, title в скобках | medium, patch | То же, что BH8. |
| EC14 | экранирование и character references в пути | medium, patch | То же, что BH8: парсер отдаёт раскодированный адрес. |
| EC15 | гейт принимает неотслеживаемые файлы | false | CI проверяет чистый checkout, где таких файлов нет, и там ссылка красная; локально это даёт проверить дерево до `git add`, который здесь делает владелец. |
| EC16 | alt: у фото может не быть описания | low, patch | `resolvePhotoAlt` тогда берёт один заголовок; описание поля уточняется прямо. |
| EC17 | условие `# owner-approved-unlisted` описано неточно | medium, patch | Хуже, чем заявлено: `validateRedirects` вызывают только его тесты, на сайте правило не проверяет ничто. Пункт убирается из `content.md`; неиспользуемый валидатор — в `deferred-work.md`. |
| VG1 | нет теста на второй дочерний sitemap | medium, patch | Принято по поданным доказательствам слоя. |
| VG2 | нет теста на сайт, где первая локаль не `en` | medium, patch | Принято по поданным доказательствам слоя. |
| VG3 | тест гейта обходит скрипт из `package.json` | medium, patch | Принято по поданным доказательствам слоя. |
| VG4 | прочее: разбор Markdown | medium, patch | То же, что BH8. |
| VG5 | прочее: beacon и ContactForm в комментарии | low, отклонено | То же, что BH5 и EC9. |

## Design Notes

Разведка проведена 2026-12-22 на `0.10.0`. ADR 0001–0015 сверены с документацией пакета и кодом; 0016 не сверялся. Не проверено: honeypot формы (0002) и `pnpm dev:local-images` (0014). Motion One из 0006 в зависимостях ядра нет.

`--www` и `--analytics` — флаги, а не умолчания: ядро не знает, настроен ли у сайта `www` и включена ли Web Analytics. Сайт запишет их в свой скрипт `package.json` в 9.4b.

Гейт ссылок не входит в `astrum-scena check`: он сделал бы красным уже работающий сайт, то есть потребовал бы ломающего выпуска. Как проверять ссылки сайта, решит история сайта 9.4b.

## Verification

**Commands:**
- `pnpm check`, `pnpm build` -- зелёные.
- Тест `live check`, пустой sitemap. Регрессия: убрать проверку на ноль URL → тест красный. Контроль: поддельный `fetch` записал запрос индекса.
- Тест `live check`, форма. Регрессия: принимать любой 4xx → красный на 403, 404 и 405. Контроль: записан POST на `/api/contact`.
- Тест `live check`, редирект. Регрессия: не сравнивать `location` → красный. Контроль: запрошен адрес из `_redirects`.
- Тесты `name: CI`. Регрессия: убрать `name` из шаблона или примера → красный. Контроль: тот же тест читает `jobs` разобранного файла.
- `pnpm check:doc-links`. Регрессия: испортить ссылку в `docs/adr/0009-*.md` → FAIL с файлом и строкой. Контроль: гейт печатает число проверенных ссылок и падает при нуле.
- `live check` на production первого сайта -- `live check OK`, число URL больше нуля; с `--origin` на несуществующий deployment -- FAIL.

**Результаты (2026-12-22, после правок ревью):**
- `pnpm check` — код 0, 4055 тестов в 306 файлах; `check:doc-links OK (518 relative links in 130 files)`. `pnpm build` — код 0, 129 страниц.
- `live check --www --analytics` на production первого сайта — `live check OK`: 87 URL, 15 редиректов. `--origin` на несуществующий deployment — `live check FAILED: 20`, код 1.
- Регрессии применены к коду по одной и возвращены, тест или гейт каждый раз красный: нет проверки на ноль URL; принят любой 4xx; `location` не сравнивается; `name` убран из шаблона и примеров; битая ссылка в `docs/adr/0009` и в `content.md`; адрес sitemap режется по длине строки; читается только первый sitemap; локаль `en` вписана в код; тело ответа не читается; `check:doc-links` в `package.json` указывает на другой скрипт.
- `check:api-breaking` красный только из-за версии `0.10.0`: ломающих изменений нет, версию поднимает `build(core)` этого же PR.
