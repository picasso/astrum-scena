---
title: '0.10.2 — Web Analytics в CSP и адрес production в GitHub Deployment'
type: 'bugfix'
created: '2026-12-23'
status: 'done'
route: 'dispatch'
baseline_commit: '63ad261348a8e5fab6296ff319b6142c1ad198f4'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/packages/core/docs/versions.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** CSP ядра блокирует скрипт Cloudflare Web Analytics, поэтому посещаемость сайта не измеряется, а `live check --analytics` пишет `ok`. Запись GitHub Deployment `production` не получает адрес сборки, хотя у `preview` он есть.

**Approach:** Патч-выпуск ядра `0.10.2` по записям BK30 и BK31: настройка `site.yaml`, которая открывает CSP для Web Analytics, проверка CSP в `live check --analytics` и исправленный поиск адреса в джобе `deploy`. Тем же выпуском тексты пакета перестают связывать `1.0.0` с переходом первого сайта и ссылаться на удалённый `docs/backlog/`.

## Boundaries & Constraints

**Always:**
- Состав решён владельцем 2026-12-23: только BK30 и BK31.
- Настройка — `analytics.cloudflare: true` в корне `site.yaml`. Секция необязательная, без значения по умолчанию: без неё ни `site.lock.yaml`, ни CSP сайта не меняются, поэтому выпуск не ломающий.
- Включённая настройка добавляет ровно два источника: `https://static.cloudflareinsights.com` в `script-src` и `https://cloudflareinsights.com` в `connect-src`.
- Сборка и `dist check` получают источники CSP из одной функции.
- `live check --analytics` судит по заголовку ответа, а не по конфигу. Проверка по-прежнему включается только флагом: на preview Cloudflare может не вставлять скрипт.
- Идентичность (AD-22): сайт, его домен, владелец и токен аналитики не названы нигде.

**Never:**
- Ручной сниппет, другие системы аналитики, ослабление `FORBIDDEN_PAYLOAD`, `'unsafe-inline'` в `script-src`.
- BK09, BK18, BK19, BK26, `validateRedirects`, контраст цветов измерений; выпуск `1.0.0`.
- Правки репо сайта; включение настройки в демо; новые гейты.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Настройки нет или `false` | `site.yaml` | CSP байт в байт прежняя | — |
| Настройка включена | `analytics.cloudflare: true` | два источника в `_headers`, `dist check` проходит | — |
| Конфиг и сборка расходятся | настройка включена, `_headers` без источников, или наоборот | `dist check` FAIL | расхождение названо |
| Неверная секция | `analytics: {}` или лишний ключ | ошибка схемы с путём ключа | — |
| CSP пускает | один скрипт на главной, оба источника в заголовке | `ok analytics` | — |
| CSP блокирует | нет источника в `script-src` или `connect-src` | FAIL: локаль, директива, источник, имя настройки | остальные проверки идут дальше |
| Несколько политик | значения заголовка соединены запятой | источник обязан быть в каждой | FAIL |
| Нет CSP | ответ без заголовка | FAIL: проверять нечего | — |
| Адрес production | вывод Wrangler с `https://<hash>.<project>.pages.dev` | `environment_url` равен этому адресу | без адреса поле не передаётся |

</frozen-after-approval>

## Code Map

`core/` = `packages/core/`.

- `core/src/config/site-schema.ts` — `siteSchema` (:990). Образец необязательной секции — `migrationSchema` (:946) и `draftsSchema`: у ключа с default лок каждого сайта потребовал бы `config resolve`. Комментарий со ссылкой на `docs/backlog` (:148).
- `core/src/lib/security-headers.ts` — `HeaderSources`, `cspDirectives`: добавить туда признак аналитики и константы двух источников; `parseCsp` переиспользовать в `live check`.
- `core/src/index.ts:296,375` (`siteFiles({...})`) и `core/src/cli/commands/dist-check.ts:144,169` — оба сами собирают `imagesOrigin` и `turnstileOrigin`; свести в общую функцию. `imagesOrigin` в `dist-check` нужен ещё и `imageViolations`.
- `core/src/lib/site-files.ts` — передаёт `HeaderSources` дальше целиком, менять не нужно. `core/src/lib/built-site/headers.ts` — сверяет с `headersFile`, менять не нужно.
- `core/src/cli/commands/live-check.ts` — `Answer` (без CSP), `page()` отдаёт только тело, `checkAnalytics`. Тесты: `live-check.test.ts`, ответы `sound()` пока без заголовка CSP.
- `core/src/cli/registry.ts:365` — описание `--analytics`.
- `.github/workflows/site.yml:626` — выражение без точки; верное — `:754` (джоб `preview`). Тест `preview` — `scripts/ci-workflows.test.ts:1155`, `runGithubScript`.
- Тексты: `core/docs/versions.md:18-26,34`, `core/README.md:75`; `core/docs/tooling.md:79-101`, `core/docs/infrastructure.md:152,308-312`; `core/src/components/top-section.astro:23`, `top-section.css:34`.
- Генерируются, руками не править: `core/api-snapshot/*` (`pnpm api:snapshot`), `core/docs/reference/*` (`pnpm docs:reference`).

## Tasks & Acceptance

**Execution:**
- [x] `scripts/lib/identity.ts` -- `cloudflareinsights.com` в `PUBLIC_HOSTS`: общий хост Cloudflare, никого не называет; без него `check:identity` отвергает код и эту спеку
- [x] `core/src/config/site-schema.ts` (+ тест) -- необязательная строгая секция `analytics` с обязательным булевым `cloudflare`; убрать ссылку на `docs/backlog`
- [x] `core/src/lib/security-headers.ts` (+ тесты, в том числе `built-site/headers.test.ts`) -- два источника по признаку
- [x] `core/src/index.ts`, `core/src/cli/commands/dist-check.ts` -- общая функция источников CSP (+ тест)
- [x] `core/src/cli/commands/live-check.ts`, `registry.ts` (+ тесты) -- `--analytics` читает CSP по матрице
- [x] `.github/workflows/site.yml`, `scripts/ci-workflows.test.ts` -- точка в выражении джоба `deploy` и тест `environment_url`
- [x] `core/docs/infrastructure.md`, `core/docs/tooling.md` -- как включить Web Analytics на сайте, что проверяет флаг
- [x] `core/docs/versions.md`, `core/README.md` -- `0.y.z` действует, пока владелец не выпустит `1.0.0` отдельным решением без даты
- [x] `core/src/components/top-section.astro`, `top-section.css` -- комментарии без ссылок на `docs/backlog`
- [x] `core/api-snapshot/`, `core/docs/reference/` -- перегенерировать
- [x] `CHANGELOG.md` -- записи под `[Unreleased]`
- [x] `deferred-work.md`, `deferred-work-history.md` -- закрыть BK30 и BK31 (`closed_by`)

Вне реализации: `/ver` 0.10.2 и `build(core)` по просьбе владельца; PR, публикация, включение настройки на сайте.

**Acceptance Criteria:**
- [x] Каждая строка матрицы покрыта тестом в `pnpm check`.
- [x] Сборка демо с временно включённой настройкой проходит `dist check`, а в её `_headers` есть оба источника; после проверки `demo/` не изменена.
- [x] `demo/site.lock.yaml` не изменился, и `check config-lock` проходит.
- [x] `check:api-breaking` не находит ломающих изменений; до `build(core)` он красный только из-за версии.
- [x] `versions.md` и README пакета не связывают `1.0.0` с первым сайтом.
- [x] `pnpm check` (кроме названного выше) и `pnpm build` зелёные.

## Implementation Notes

- `core/src/lib/header-sources.ts` — общая функция источников CSP; `core/src/config/lock.test.ts` перечисляет необязательные секции поимённо, туда добавлена `analytics`.
- Включённые источники при выключенной настройке `dist check` ловит общим сообщением «_headers differs from the file the build generates…», лишний источник в нём не назван.
- Каждая поломка из Verification внесена один раз и дала красный названный тест, код возвращён.
- Демо с включённой настройкой собрано и прошло `dist check`; та же сборка при выключенной настройке его не прошла. `demo/` возвращено.
- E2e и `demo:packed` не запускались: без настройки страницы и CSP не меняются.
- Коммита нет (оставлен владельцу).

## Spec Change Log

## Review Triage Log

### Проход 1 (2026-12-23)

Все три слоя — Cursor `gpt-6.2-sol-medium`: слои Codex завершились с кодом 1 без находок (признак исчерпанного лимита). Дифф ревью не включал саму спеку. BH — Blind Hunter, EC — Edge Case Hunter, VG — Verification Gap.

| Находка | Суть | Вердикт | Основание |
|---|---|---|---|
| BH1 | `beacon.min.js` считается в любом месте HTML | false | В сборке этой строки быть не может: `FORBIDDEN_PAYLOAD` (`lib/built-site/seo.ts:46`) валит `dist check` на `beacon.min.js` в любом текстовом файле, поэтому на живой странице её добавляет только хостинг |
| BH2 | `script-src-elem` не учитывается | low, отклонена | `cspDirectives` такую директиву не пишет, а `headersViolations` отвергает лишнюю; нужна вторая политика извне ядра. Исправление добавляет разбор действующей директивы |
| BH3 | `'strict-dynamic'` отменяет список хостов | low, отклонена | То же основание: в исходниках ядра `strict-dynamic` нет, `_headers` с ним не проходит `dist check` |
| BH4 | политика без директив скриптов считается блокирующей | false | Строка матрицы «Несколько политик»: источник обязан быть в каждой |
| BH5 | CSP в `<meta>` не читается | false | В исходниках ядра и демо единственный `http-equiv` — `refresh` (`lib/built-site/seo.ts:120`), CSP в `<meta>` ядро не пишет |
| BH6 | зелёный прогон не доказывает доставку данных, а документация об этом молчит | low, patch | В списке «What a green run does not prove» (`docs/infrastructure.md:341`) этого пункта не было |
| BH7 | берётся первый адрес `.pages.dev` из вывода | low, отклонена | Джоб `preview` (`site.yml:754`) берёт адрес так же, BK31 просит то же выражение; случая с посторонним адресом раньше адреса сборки находка не показала |
| BH8 | нет теста от `site.yaml` до сборки и `dist check` | medium, patch | Вместе с VG1 и VG2 |
| BH9 | спеки нет в диффе | false | Спека исключена из диффа ревью намеренно и лежит в рабочем дереве |
| EC1 | `script-src-elem` | low, отклонена | Как BH2 |
| EC2 | `strict-dynamic` | low, отклонена | Как BH3 |
| EC3 | посторонняя политика валит проверку | false | Как BH4 |
| EC4 | `beacon.min.js` в тексте или у другого провайдера | false | Как BH1 |
| EC5 | хост продолжается после `.pages.dev` | low, отклонена | Wrangler печатает адреса своего проекта, они кончаются на `.pages.dev`; исправление добавляет разбор URL |
| VG1 | `index.ts` может потерять признак при зелёных тестах | medium, patch | Интеграционный тест сверял только `img-src` |
| VG2 | `dist-check.ts` может потерять признак при зелёных тестах | medium, patch | Тест команды проверял только отсутствие `_headers` |
| VG3 | блокирующая политика проверена только последней | low, patch | Разбор, хранящий лишь последнюю политику, прошёл бы все случаи |
| VG4 | `script-src-elem` | low, отклонена | Как BH2 |

## Design Notes

`connect-src 'self'` недостаточно. Сниппет, который Cloudflare Pages вставил на живой странице, содержит только токен, без `version`; в таком случае `beacon.min.js` шлёт данные на `https://cloudflareinsights.com/cdn-cgi/rum`. Это прочитано в разметке и коде скрипта 2026-12-23; сама отправка не наблюдалась, её блокирует нынешняя CSP. При автоматической вставке на проксируемом домене данные идут на свой домен, второй источник тогда лишний, но безвредный.

## Verification

**Commands:**
- `pnpm check`, `pnpm build` -- зелёные с оговоркой из критериев.

**Регрессии (каждую показать один раз: сломать, увидеть красное, вернуть):**

| Поломка | Краснеет | Положительный контроль |
|---|---|---|
| `cspDirectives` не добавляет источник в `script-src` или `connect-src` | тест `security-headers` | точный список директивы с настройкой и без неё |
| общая функция не читает `analytics.cloudflare` | её тест | для включённой настройки признак есть, для выключенной нет |
| `checkAnalytics` не смотрит CSP | тест `live-check` на блокирующий заголовок | тот же ответ с верной CSP даёт `ok` |
| точка убрана из выражения `deploy` | тест `ci-workflows` | перехваченный вызов несёт точный `environment_url` |

**После выпуска (владелец):** включить настройку на сайте, выполнить `config resolve`, задеплоить, затем `live check --analytics` и посмотреть в сети браузера успешный запрос к `cloudflareinsights.com/cdn-cgi/rum`.

**Итог (2026-12-23, после правок ревью):** `pnpm check` — код 0, 4076 тестов; `pnpm build` и `check:config-lock` зелёные; `check:api-breaking` красный только из-за версии `0.10.1`, оба изменения помечены `[compatible]`. Кроме таблицы выше, показаны ещё две поломки: признак, потерянный в `index.ts` и в `dist-check.ts`, роняет новый тест каждого файла.
