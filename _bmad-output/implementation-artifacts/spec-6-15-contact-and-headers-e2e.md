---
title: 'E2e контактной формы и заголовков безопасности'
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '5b4c3148deab893469c1b1d10ebf792a8c6ef7a7'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** форму, её обработчик и `_headers` с CSP делает ядро, но их связку не проверяет ничто:
`astro preview` не исполняет `functions/` и не применяет `_headers`, поэтому сломанная форма или суженная
CSP всплыли бы только на первом сайте (отложенная запись 6.8 в `deferred-work.md`).

**Approach:** `pnpm test:e2e` дополнительно поднимает упакованное демо под `wrangler pages dev` (его
`functions/api/` из 6.14 и сгенерированный `_headers`) и локальный мок-upstream Turnstile и Telegram; новый
проект Playwright гоняет на нём спеки формы и заголовков, перенесённые с исходного сайта.

**Decisions (владелец, 2026-11-30):** найденные спеками нарушения CSP собранного демо исправляются в ядре в
этой истории, а не ожидаемо падающими тестами: `eval` из zod (jitless включается до построения любой схемы
клиентского графа) и `data:`-скрипт ClientRouter (модульный скрипт ядра не встраивается в страницу).
Политика `_headers` не ослабляется. Исправление совместимое: запись `Fixed` в `CHANGELOG.md`, без раздела
`UPGRADING.md`; выпуск ядра `0.6.15` — коммитом `build(core)` рядом с `/ver` в PR истории.

## Boundaries & Constraints

**Always:** ожидаемые тексты — из словарей демо (`t(lang)` в `e2e/helpers.ts`), заголовки — из модуля
`security-headers` ядра и сгенерированного `site/dist/_headers`, не литералы; мок включается только
внутренними переменными `consumer-env` (`CONTACT_E2E_MOCK_UPSTREAMS`, `TURNSTILE_VERIFY_URL`,
`TELEGRAM_API_BASE`); скрипт виджета подменяется в браузере `page.route`, внешние запросы страницы
обрываются и считаются ошибкой; `wrangler` закреплён точной версией в `devDependencies` демо.

**Never:** не менять код ядра сверх двух исправлений CSP из решений; не добавлять `data:`,
`'unsafe-eval'` или `'unsafe-inline'` в `script-src`; не менять сборку упакованного демо (ключ виджета при сборке не задаётся — заглушка его
не читает, визуальные эталоны не трогаются); не ходить в сеть к Cloudflare или Telegram; не проверять
реальный деплой (секреты, непустой ключ виджета, WAF, rate limit, 403 на `*.pages.dev` живого хоста) — эпик 9.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Валидация клиента | пустая форма, submit | нет POST, фокус на первом поле, `aria-invalid`, вызовов upstream 0/0 | N/A |
| Валидация сервера | POST `/api/contact` с невалидным телом | 400 `invalid_request`, вызовов 0/0 | N/A |
| Honeypot | заполнен `company` | сводка успеха, вызовов 0/0 | N/A |
| Отказ Turnstile | мок siteverify `success:false` | сводка ошибки `contact.mailFailed`, siteverify 1, telegram 0 | N/A |
| Сбой доставки | мок Telegram 500 | сводка ошибки, 1/1, без повтора | N/A |
| Успех (en, ru) | валидная форма | текст `contact.success` локали, сводка в фокусе, 1/1 | N/A |
| Заголовки | GET страницы и `/_astro/*.js` | заголовки правил `_headers`; ассет immutable | N/A |
| CSP | главная, вьюер, контакты напрямую и через ClientRouter, отправка формы | ни одного `securitypolicyviolation` | N/A |

</frozen-after-approval>

## Code Map

- `playwright.config.ts` -- один `webServer` (`astro preview`, порт 4322) и проекты-вьюпорты по всем
  `*.spec.ts`; `webServer` принимает массив.
- `scripts/run-e2e.ts` -- `missingBuild` проверяет бинарь astro и `dist`; тесты `scripts/run-e2e.test.ts`
  (там же сверка версии образа Playwright).
- `scripts/build-demo-from-pack.ts` -- `PACKED_DEMO_DIR`, `packedSite`, `siteAstroBin`; `prepareSite`
  копирует `demo/functions/` в `site/`, `portableManifest` сохраняет `devDependencies` демо,
  `allowBuildsSection` копирует `allowBuilds` из `pnpm-workspace.yaml` (сейчас `esbuild`, `sharp`).
- `packages/core/src/lib/contact/env.ts:35-47` -- мок-переменные, `telegram.ts:38` (`<base>/bot<token>/sendMessage`),
  `turnstile.ts:28-60` (успех только при `success`, `action`, `hostname` = ожидаемым), `handle.ts:70-125` (ответы).
- `packages/core/src/ui/contact-form.tsx` -- поля `name`, `email`, `message`, honeypot `company`;
  `.contact-form__summary.is-success|.is-error`, `.contact-form__turnstile`; скрипт виджета грузится на
  первом фокусе; любой не-ok ответ — `contact.mailFailed`. Маршрут `/{locale}/contacts/`.
- `packages/core/src/lib/security-headers.ts` -- `parseHeadersFile`, `parseCsp`, `STATIC_SECURITY_HEADERS`,
  `IMMUTABLE_CACHE_CONTROL`, `CSP_HEADER`; `lib/contact/turnstile-script.ts` `TURNSTILE_SRC`.
- `e2e/helpers.ts` -- `demoConfig`, `t(lang)`, `navRoute`, `href`; импорт модулей ядра по относительному пути.
- Образец (только читать): `$REFERENCE_SITE_ROOT/scripts/e2e/contact-upstream.mjs` (мок: `/health`,
  `/__calls`, `/__reset`, `/__control`, `/siteverify`, `*/sendMessage`), `e2e/contact.spec.ts`
  (`installNetworkGuards`, заглушка `window.turnstile`), `e2e/security-headers.spec.ts` (`watchCsp` через
  `exposeFunction`, iframe заглушки на `challenges.cloudflare.com`), `scripts/e2e/run-contact-e2e.ts` (привязки
  `--binding`, `WRANGLER_SEND_METRICS=false`).
- `.github/workflows/ci.yml:105-135` -- задача `e2e` в образе Playwright: `pnpm test:e2e`, правок не нужно.

## Tasks & Acceptance

**Execution:**
- [x] `demo/package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml` -- `wrangler` точной версией в
  `devDependencies`; `workerd` (и что ещё потребует `pnpm install`) в `allowBuilds`.
- [x] `e2e/contact-upstream.ts` -- мок по образцу на `node:http`, запуск `node --experimental-strip-types`;
  тела не логирует; `hostname` и `action` siteverify — из переменных, которые задаёт конфиг.
- [x] `playwright.config.ts` -- `webServer` массивом: мок и `wrangler pages dev dist` (cwd `site`,
  `--ip 127.0.0.1`, свои порты, `--compatibility-date`, привязки через `--binding`, метрики выключены);
  проект `pages` (Desktop Chrome, `baseURL` на `127.0.0.1`) с `testMatch` двух новых спек, вьюпорты и
  touch-проекты их исключают.
- [x] `scripts/run-e2e.ts` -- `missingBuild` требует и бинарь `wrangler` сайта; тест.
- [x] `e2e/pages.ts` -- общие сетевые охранники, заглушка виджета, клиент мока.
- [x] `e2e/contact.spec.ts` -- сценарии матрицы для формы; `describe.configure({ mode: 'serial' })` (общие
  счётчики мока), `beforeEach` — `/__reset`, `afterEach` — нет внешних запросов.
- [x] `e2e/security-headers.spec.ts` -- заголовки и CSP по матрице, маршруты и селекторы — демо; отправка
  формы — через honeypot, чтобы не трогать счётчики мока.
- [x] `AGENTS.md` (Running and verifying) -- `test:e2e` поднимает и `wrangler pages dev` с моком.
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- запись 6.8: `closed_by: spec-6-15-contact-and-headers-e2e.md`.
- [x] `packages/core/src/config/locale-schema.ts` (+ новый модуль с побочным эффектом, или ленивая схема) --
  `z.config({ jitless: true })` выполняется до первой схемы любого клиентского графа; вызов в
  `lib/contact/schema.ts` переносится туда же; юнит-тест порядка, если он выразим.
- [x] модульный скрипт липкой шапки ядра (найти по встроенному `<script type="module">` в `site/dist`) --
  не встраивается в HTML (свой файл или иной способ без смены поведения); проверить, что в собранных
  страницах демо не осталось встроенных модульных скриптов, и закрепить это гейтом в `pnpm check`, если
  юнит-тестом не выразимо.
- [x] `CHANGELOG.md` -- `Fixed` в `[Unreleased]`: CSP-нарушения формы и переходов ClientRouter.

**Acceptance Criteria:**
- [x] `pnpm test:e2e` и `pnpm test:e2e:docker` проходят все проекты, включая `pages`; `--no-build` работает.
- [x] Поломка связки роняет спеки: обёртка `contact.ts` без вызова обработчика, удалённая строка из
  правила `/*` в `site/dist/_headers`, отключённый мок (проверено вручную, записано в Implementation Notes).
- [x] Ни одна спека не ходит во внешнюю сеть: охранник страницы считает внешний запрос ошибкой.
- [x] `pnpm check` и `pnpm build` зелёные; визуальные эталоны не изменены.
- [x] CSP-тесты зелёные без ослабления политики; откат любого из двух исправлений ядра роняет свой тест
  (проверено вручную, записано в Implementation Notes).

## Design Notes

Проект `pages` нужен потому, что `astro preview` не исполняет Functions и не применяет `_headers`: обе спеки
идут только на wrangler. Хост `127.0.0.1` везде: Turnstile сверяет `hostname` с
`TURNSTILE_EXPECTED_HOSTNAME`, обработчик — `Origin` с хостом запроса. Playwright сам гасит группу
процессов `webServer`, отдельный оркестратор, как у исходного сайта, не нужен.

## Verification

**Commands:**
- `pnpm check` -- expected: зелёный.
- `pnpm build` -- expected: зелёный.
- `pnpm test:e2e` -- expected: все проекты зелёные.
- `pnpm test:e2e:docker` -- expected: зелёный в закреплённом образе.

## Implementation Notes

- `wrangler` 4.166.0 (точная версия, старше суточного окна `minimumReleaseAge` pnpm); `workerd` добавлен в
  `allowBuilds`. Порты: мок 4323, wrangler 4324, `--compatibility-date 2026-11-01`.
- Ручная проверка поломок (`pnpm test:e2e --no-build --project=pages`, всё возвращено после):
  - `site/functions/api/contact.ts` отвечает `{ ok: true }` без вызова обработчика — падает
    `the function rejects an invalid body…` (остальные спеки формы пропущены режимом `serial`).
  - из правила `/*` в `site/dist/_headers` удалена строка `X-Content-Type-Options` — падает
    `pages carry every header of the site-wide rule`; удалённая строка CSP — тоже.
  - мок отключён: привязки `TURNSTILE_VERIFY_URL`/`TELEGRAM_API_BASE` направлены на закрытый порт
    (не снят `CONTACT_E2E_MOCK_UPSTREAMS`, чтобы обработчик не пошёл к настоящему Cloudflare) — падает
    `a failed Turnstile check…`.
- Исправлено в ядре (CSP-спеки нашли оба нарушения на собранном демо):
  - `eval` zod: новый модуль с побочным эффектом `config/zod-jitless.ts` (`z.config({ jitless: true })`)
    импортируется первым в `config/locale-schema.ts` и `lib/contact/schema.ts` (вызов оттуда перенесён).
    Раньше `locale-schema.ts` строил `z.object` записи каталога до вызова в `schema.ts`, и конструктор
    пробовал `Function('')`. Юнит-тест `lib/contact/schema-jitless.test.ts` подменяет `Function` шпионом и
    импортирует схему формы: без импорта `zod-jitless` он падает (2 вызова).
  - `data:`-скрипт ClientRouter: интеграция задаёт Vite `build.assetsInlineLimit: keepScriptsExternal`
    (`lib/site-files.ts`; `.js`/`.mjs` → `false`, прочие ассеты — лимит по умолчанию), и скрипт липкой
    шапки (`components/site-header.astro`) собирается файлом. Гейт — в сборке упакованного демо, а не в
    сборке сайта (исправление совместимое): `assertNoInlineModuleScripts` в `buildPackedDemo` после
    `astro build` сканирует `site/dist` через `inlineModuleScriptCount` (`lib/security-headers.ts`) и
    падает, перечисляя все такие страницы; юнит-тесты — в `pnpm check`, сам шаг — в CI (`demo-site`,
    `e2e`) и `pnpm test:e2e`. В собранном демо встроенных модульных скриптов больше нет.
- Ручной откат исправлений:
  - убран импорт `zod-jitless` из обоих модулей — падают три CSP-теста формы (`blocked: eval`) и юнит-тест;
  - убран `assetsInlineLimit` — (проверено с прежним гейтом в `siteFiles`, перенесённым затем в сборку
    упакованного демо) сборка падает и перечисляет страницы со встроенным модульным скриптом; без гейта
    падает `a ClientRouter arrival…` (`script-src-elem`, `blocked: data`).
- Итог (после правок ревью цикла 1): `pnpm check` и `pnpm build` зелёные; свежий `pnpm test:e2e` — 701 passed
  (141 skipped — визуальные вне образа); `pnpm test:e2e:docker` — 758 passed, визуальные эталоны не изменены.

## Spec Change Log

- 2026-11-30, реализация: CSP-спеки нашли `eval` zod и `data:`-скрипт ClientRouter в собранном демо (код
  ядра). Владелец расширил границу: оба исправления — в ядре в этой истории (решение в Intent, пункт в
  Never, две задачи, `CHANGELOG.md`, критерий отката). Избегаемое состояние — ожидаемо падающие тесты в
  `main` и ядро с нарушениями CSP у первого сайта. KEEP: обвязка wrangler, мок и спеки формы уже зелёные.

## Review Triage Log

Цикл 1, 2026-11-30: Blind Hunter (B), Edge Case Hunter (E), Verification Gap (V) — Codex. Дифф для ревью
собран без `pnpm-lock.yaml` (шум).

| # | Находка | Вердикт | Обоснование | Маршрут |
|---|---|---|---|---|
| B1, E12, V4 | патч без `pnpm-lock.yaml` — frozen install в CI упадёт | false | lockfile исключён только из файла диффа ревью; в рабочем дереве `pnpm-lock.yaml` содержит `wrangler` демо (V4 это подтвердил) | reject |
| B2, E4, V2 | мок Telegram засчитывает любой `*/sendMessage`, успех не сверяет текст и чат | medium | `contact-upstream.ts:77` считает вызов без тела; обработчик с фиксированным `text` прошёл бы спеку успеха | patch |
| B3, E1 | обрыв клиента при чтении тела роняет мок | low | `readBody` в async-слушателе без `try` (`contact-upstream.ts:50`): отказ промиса — unhandledRejection и падение процесса; правка — прямой `try/catch` | patch |
| B4, E6 | серверная валидация проходит на одном отсутствии токена | medium | тело теста невалидно сразу по всем полям и без токена: регресс схемы полей маскируется проверкой токена | patch |
| B5 | тест honeypot не проверяет, что POST дошёл до Function | low | короткое замыкание на клиенте дало бы ту же сводку и 0/0; правка — прямое ожидание ответа 200 `{ok:true}` | patch |
| B6 | тесты отказа Turnstile и сбоя доставки не проверяют ответ API | low | UI показывает `mailFailed` на любой не-ok; правка — прямое ожидание 400 `invalid_request` и 502 `delivery_failed` | patch |
| B7 | заглушка виджета игнорирует `action`, siteverify всегда отвечает ожидаемым | low | расхождение `action` клиента и сервера возможно, но правка — кодирование `action` в токен заглушки, лишняя сложность; `action` по умолчанию `contact` в `contact-form.tsx` и `env.ts` | reject |
| B8, E7, E8 | охранник страницы пропускает редиректы, service worker, попапы | low | у демо нет service worker и внешних правил `_redirects` (корневой редирект ядра локальный); правка — охрана контекста и редиректов, лишняя сложность | reject |
| B9, E9 | без привязок мока Worker пойдёт к настоящим upstream | low | ограничить egress workerd сложно, но привязки — литералы `PAGES_BINDINGS`; прямая правка — тест конфига на `CONTACT_E2E_MOCK_UPSTREAMS=1` и loopback-URL | patch |
| B10 | проверка ассета — только кэш; `/fonts/*` не проверяется | low | правило `/fonts/*` в `_headers` без ответа-доказательства; правка — прямые утверждения | patch |
| B11 | пустой отчёт CSP пройдёт и при сломанном регистраторе | medium | ручной откат доказал регистратор однажды, постоянной положительной контрольной нет: сломанный `watchCsp` даст тихий зелёный | patch |
| B12 | тест вьюера проверяет CSP до загрузки фото | low | нарушение `img-src` фото может прийти после проверки; правка — ожидание загрузки изображения | patch |
| B13, E13 | гейт встроенных модульных скриптов в сборке сайта ломает сборки — противоречит решению «совместимо» | medium | `siteFiles` роняет сборку любого сайта с `<script type="module">` (`site-files.ts:46-60`); задача требовала гейт в `pnpm check`/CI, а не в сборке сайта — отклонение от спеки | patch |
| V3 | диагностика гейта на нескольких страницах не проверена | low | вместе с переносом гейта прямое расширение теста до двух страниц | patch |
| B14, E10 | `assetsInlineLimit` интеграции перекрывает настройку сайта | false | `astro.config` сайта — один вызов интеграции без `vite` (AGENTS.md: «one integration call»; AD-3/AD-24) — настройки сайта, которую можно перекрыть, нет | reject |
| B15, E11 | `.mjs`-чанк может встроиться | low | правка прямая: `/\.m?js$/` в `keepScriptsExternal` | patch |
| B16 | фильтр `--project` всё равно стартует все серверы | low | лишние секунды запуска; правка — условные `webServer`, лишняя сложность (риск в Implementation Notes) | reject |
| E2 | мок буферизует тело без лимита | low | тела шлют только обработчик ядра (лимит 10 кБ, `handle.ts`) и спеки, мок на loopback; правка — лишний guard | reject |
| E3 | `/__control` молча принимает не-boolean | low | вызывает только клиент мока из `e2e/pages.ts` с boolean; правка — лишняя валидация | reject |
| E5 | параллельные воркеры портят счётчики мока | false | единственная отправка вне `contact.spec.ts` — honeypot (`security-headers.spec.ts:168`), обработчик отвечает до чтения окружения и вызовов upstream (`handle.ts` honeypot) | reject |
| E14 | `APIRequestContext` следует внешним редиректам | false | запросы идут на страницу локали и `/_astro/*.js` напрямую; правил `_redirects` с внешними целями у демо нет | reject |
| V1 | CI может тихо пропустить спеки `pages` | low | тест конфига проверяет `testMatch`, но не отсутствие `testIgnore` у `pages`; прямая правка — утверждение | patch |
