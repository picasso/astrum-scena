---
title: '0.13.0: значок и чип версий в футере, метка сборки, просмотр набора фото, повтор Turnstile'
type: 'feature'
created: '2026-12-27'
status: 'done'
route: 'dispatch'
baseline_commit: '6f3da6b3f01dbaab678d9bdf629253bbc56323ea'
review_loop_iteration: 0
context:
    - '{project-root}/_bmad-output/implementation-artifacts/brief-v0-12-1-footer-badge-and-debts.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Сайт не показывает, на чём он сделан и какой выпуск выкачен; джоб `preview` не проверяет, что опубликовано; новый набор фото не увидеть до загрузки в R2; форма контактов не переживает один сбой загрузки Turnstile.

**Approach:** Четыре части одним выпуском ядра по заданию из `context` (решения там приняты): значок и чип по настройке `footer.badge` / `footer.version`; `<meta>` с коммитом сборки и сверка с ней в `preview`; команда `astrum-scena images preview`; повтор загрузки Turnstile по действию посетителя.

## Boundaries & Constraints

**Always:**
- Без новых настроек видимая разметка и вид сайта не меняются; невидимая метка сборки есть всегда, когда известен коммит.
- Геометрия и цвета значка — по `docs/design/astrum-scena/footer-badge.html`; гора, солнце и звезда не упрощаются; ASTRUM SCENA — контуры.
- Значок и чип не пропадают из-за другой настройки: нет элемента — конец его колонки, нет колонки — строка под колонками. В одном месте значок идёт первым.
- Предпросмотр фото не пишет в отслеживаемые файлы сайта; сервер файлов слушает только `127.0.0.1` и отдаёт только файлы набора.
- Публичный репо: сайт, владелец и домены не названы.

**Решения владельца (2026-12-27):**
- Версия — `0.13.0`: новые ключи словаря и новые поля lock ломающие по `versions.md`; нужен раздел в `UPGRADING.md`.
- Умолчания: значок `variant: logo`, `color: theme`, `background: 'off'`, `place: privacy`; чип `place: copyrightInline`, `color: muted`, `size: small`, `radius: full`.
- `images preview` без `--release` берёт самый новый готовый набор и печатает его id.
- В demo значок (`variant: card`) и чип включены постоянно; на визуальных снимках чип под маской.
- Цвета `brand` — константы `.ts`-модуля ядра, которые компонент передаёт как custom properties; токенов темы не добавлять.
- Спека одна, не делится.

**Never:** правка `theme.css` шаблона и новые токены темы; подавление гейтов; запись в accepted-findings без текста, одобренного владельцем; клиентский JS для футера; проверка production-деплоя; загрузка в R2, активация набора; правки в репо сайта; коммиты, push, PR и `/ver` без команды.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Сбой Turnstile | `error` скрипта или `load` без `window.turnstile` | `<script>` убран, кнопка доступна, поля целы | следующий фокус или отправка грузят заново; сама форма не повторяет |
| Два события при загрузке | фокус и отправка подряд | один `<script>` | N/A |
| `card` + `background` | любое значение | N/A | ошибка схемы: у `card` подложка есть всегда |
| Чип без версии сайта | нет `version` в `package.json` сайта | N/A | setup падает, называя файл и настройку |
| Коммит неизвестен | нет `GITHUB_SHA` и git | метки нет, сборка проходит | N/A |
| Превью ещё не готово | сеть, 404/5xx или чужая метка, затем верная | повторы, джоб зелёный | N/A |
| Превью неверно до конца срока | чужая метка, нет метки, 3xx на другой хост, нет ответа | джоб красный, Deployment `failure` | сообщение называет последнюю причину |
| Метки нет в `dist` / URL нет в ответе Wrangler | — | джоб красный сразу | сообщение называет причину |
| Наборов нет / id не найден | `.cache/images/releases` | код 1 | подсказка про `images build` |
| Набор не покрывает фото сайта | собран с `--photos` | dev запускается | предупреждение с числом недостающих фото |

</frozen-after-approval>

## Code Map

- `packages/core/src/lib/contact/form-client.ts` -- `loadTurnstile` (`__turnstileLoading`), `startTurnstile` (`turnstileStarted`), ветка `!turnstileStarted` в `onSubmit`. Тесты: `components/contact-form.test.ts`; e2e-заглушка — `e2e/pages.ts`.
- `packages/core/src/config/site-schema.ts:1085` -- `footer`; образец `'off' | {…}` — `footerCurveSchema`. `config/lock.ts` повторно разбирает lock и требует неподвижной точки: у `card` в lock не должно быть `background`. Предпочесть структуру `superRefine` (digest проверок входит в API snapshot).
- `packages/core/src/components/site-footer.{astro,css}` -- колонки `showFirst` / ссылки / `showRecent`, `hidePrivacyLinks`; внешние ссылки как в `social-icons.astro` (`target`, `rel`).
- `packages/core/src/i18n/{en,ru}.json` -- `footer.*`.
- `packages/core/src/index.ts`, `integration-parts.ts`, `env.d.ts` -- виртуальные модули; версии и коммит идти новым модулем: `CORE_ROOT` и чтение с диска в бандле страниц ненадёжны (образец `lucideIconsModule`).
- `packages/core/src/consumer-env.ts` -- объявить `GITHUB_SHA` (`internal`).
- `packages/core/src/layouts/html-shell.astro` -- `<meta>`; общая для всех страниц.
- `.github/workflows/site.yml` -- `preview`: шаг между `Deploy to Cloudflare Pages` и `Finish GitHub deployment`; URL — та же регулярка `pages.dev`. `scripts/ci-workflows.test.ts` — `runGithubScript`.
- `packages/core/src/lib/images/catalog.ts` -- локальный режим уже есть: `IMAGES_LOCAL_MANIFEST` + `IMAGES_LOCAL_ORIGIN` (только dev, `127.0.0.1`); переиспользовать. `/status/` читает дескриптор напрямую (`lib/status/build-data.ts:338`) — перевести на набор в этом режиме.
- `packages/core/src/cli/registry.ts`, `run.ts`, `images/commands/{image-command,images-check-derivatives}.ts` -- образцы команды. `context.spawn` синхронный (`spawnSync`) и заблокирует сервер файлов: нужен асинхронный запуск `astro dev` из зависимостей сайта.
- `packages/core/src/lib/status/build-data.ts` -- `/status/` уже читает версию сайта из `package.json` (ошибка `missing a string "version"`): использовать то же чтение, не второе.
- Контуры: `fontkitten` в `node_modules/.pnpm` читает woff2; разовый скрипт вне репо, результат — в компонент. Контуры `logo` — из `demo/src/overrides/logo.astro`.
- Побайтного сравнения HTML двух сборок в `scripts/`, `reuse` и `live check` не найдено; `page-budget` считает только CSS и JS.

## Tasks & Acceptance

**Execution** (по порядку):
- [x] `form-client.ts`, `contact-form.test.ts` -- повтор после сбоя.
- [x] `lib/build-info.ts` (+ тест), `index.ts`, `consumer-env.ts`, `html-shell.astro` -- версии, коммит, метка.
- [x] `site.yml`, `ci-workflows.test.ts` -- проверка превью: страница `/<locale>/` из `dist`, `redirect: 'manual'`, предел на запрос и общий.
- [x] `site-schema.ts`, `i18n/*.json`, `components/footer-badge.astro`, `footer-version.astro`, `site-footer.{astro,css}` + тесты -- значок, чип, места.
- [x] `cli/images/commands/images-preview.ts` (+ тест), `registry.ts`, `run.ts`, `lib/status/build-data.ts` -- команда.
- [x] `demo/site.yaml`, lock, `e2e/visual.spec.ts` -- включить значок `card` и чип, маска чипа на снимках.
- [x] `packages/core/docs/{customization,tooling,infrastructure}.md`, `docs/reference/` и `api-snapshot/` (генераторы), `docs/design/astrum-scena/README.md`, `docs/adr/0014`, `THIRD_PARTY_NOTICES.md`, `CHANGELOG.md`, `UPGRADING.md` (переходы `[Unreleased]`) -- документы; сказать, что превью за Access теперь красное.
- [x] `deferred-work.md` → `deferred-work-history.md` -- BK26, BK32, Turnstile, «какой выпуск выкачен».

**Acceptance Criteria:**
- [x] Тест формы проходит путь «сбой загрузки → повтор → токен → письмо отправлено», введённые значения те же.
- [x] Тесты футера проходят по всем местам значка и чипа, отсутствующим элементам и колонкам, обеим локалям и замене `footer-copyright`; без настроек разметка футера прежняя.
- [x] У каждого варианта значка есть доступное имя; у половин чипа — подсказка и тот же текст для программ чтения с экрана.
- [x] Значок не шире колонки на 320 px (e2e или замер в браузере, записан в Verification).
- [x] Тесты превью ловят чужую сборку, пустой ответ, перенаправление на вход и медленную публикацию.
- [x] `images preview` показывает на страницах demo набор, которого нет в `public/media`; после SIGINT и SIGKILL `git status` не изменился.
- [x] `check:api-breaking` называет ломающими только новые ключи `i18n` и поля lock, и каждое есть в `UPGRADING.md`.
- [x] Снимки demo (обе темы, телефон) и каждое отличие PNG показаны владельцу до обновления эталонов.

## Implementation Notes

- CSS значка и чипа идёт семейством вариантов `footer-mark` (`lib/variant-css.ts`): сайт без них не получает ни байта, иначе бюджет страниц вырос бы у всех. На demo это +3,9 КБ CSS на страницу (+0,7 КБ gzip); `demo/page-budget.yaml` обновлён по большей из двух сборок.
- `images preview` запускает `astro dev --ignore-lock`: иначе Astro 7 уводит сервер в фон, когда команду запускает агент. `SIGKILL` самой команды оставляет `astro dev` работать (отслеживаемые файлы не меняются); это сказано в `tooling.md`.
- Справочник: генератор (`scripts/lib/api-docs.ts`) пропускает поле, которое ветка схемы запрещает (`background` у `card`).


## Spec Change Log

## Review Triage Log

Проход 1 (2026-12-27, Codex: blind B, edge-case E, verification-gap V).

| Находка | Вердикт | Основание |
|---|---|---|
| B1/E1 старая публикация с тем же коммитом проходит проверку | low, reject | метка-коммит задана заданием; Wrangler печатает адрес отдельной публикации, а исходники у одного коммита одни |
| B2 любой 3xx назван возможным входом | low, reject | проверяется `/<locale>/` с `index.html` в `dist`, Pages отдаёт её без перенаправления; сообщение называет узел назначения |
| B3/E2/V-other запрос перед сроком получает полные 15 с | low, patch | `site.yml`: `AbortSignal.timeout(REQUEST_MS)` не зависит от `deadline`, итог может прийти позже предела до 15 с |
| B4/E7 зависшая загрузка Turnstile без `load` и `error` | low, reject | так же было до изменения; браузер сам обрывает запрос и даёт `error`, после чего работает новый повтор |
| B5 бледный чип | medium, решение владельца | `muted` ниже 4,5:1 задан заданием; запись в accepted-findings ждёт владельца |
| B6/E9 длинные версии шире футера | low, reject | для 288 px нужны две версии примерно по 18 знаков; релизы обоих пакетов — `x.y.z` |
| B7/E10 длинная подпись на `plate` и `card` | low, reject | обе локали ядра помещаются; подпись своей локали сайт пишет сам и видит результат |
| B8 эталоны не обновлены | medium, решение владельца | критерий спеки: сначала показать владельцу |
| B9/E3/V-other `images preview` рядом с другим dev-сервером падает | medium, patch | `index.ts` ставит `strictPort` в локальном режиме, а комментарий команды обещает работу рядом |
| B10/E6 битый новейший манифест закрывает рабочий набор | low, reject | `images build` кладёт набор атомарной заменой после проверки манифеста; ошибка называет файл, есть `--release` |
| B11/E4/E5 пересборка открытого набора под тем же id | low, reject | id по умолчанию — время, поэтому новая сборка даёт новый набор; перезапуск команды исправляет |
| B12/V1 настоящий запуск процесса не проверяется | medium, patch | предпроверено слоем verification-gap: потеря `env` в `spawn` не краснит тест |
| B13 «no file of the site changes» неточно | low, patch | `astro dev` пишет в `.astro/`; гарантия — отслеживаемые файлы |
| E8 непустой неверный `GITHUB_SHA` | low, reject | переменную задаёт GitHub Actions; без метки `preview` падает с причиной |
| V2 `/status/` в локальном режиме не проверяется | medium, patch | предпроверено слоем verification-gap |
| V3 коммит в содержимом виртуального модуля не проверяется | medium, patch | предпроверено слоем verification-gap |
| V4 предел времени превью не измеряется | medium, patch | предпроверено слоем verification-gap |
| V5 место чипа рядом с копирайтом не проверяется в браузере | medium, patch | предпроверено слоем verification-gap |
| V-other `/status/` в предпросмотре пишет «tracked descriptor» | low, reject | виден только в `astro dev` этой команды; правка требует ветки в компоненте |
| Снимки (оркестратор): на 375 px копирайт с чипом переносится на третью строку | low, patch | `version.css`: отступ `0.75rem` сужает строку с 343 до 331 px и там, где чип стоит под ней |

## Design Notes

- Промежуточные цвета макета (подложка `card`, линия, `strong`) получаются через `color-mix` из `--color-surface`, `--color-footer-text`, `--color-shade`, `--color-paper`, `--color-contrast`; отличие от макета — единицы на канал.
- `muted` ниже 4,5:1 намеренно. Прогнать `astrum-scena lighthouse run` на demo; если он пожалуется, остановиться и принести владельцу готовый текст записи.
- Самый новый набор — по времени записи его манифеста: id может быть любым.

## Verification

**Commands:**
- `pnpm check`, `pnpm build`, `pnpm demo:packed`, `pnpm test:e2e:docker` -- зелёные.

**Регрессии, каждую один раз воспроизвести:**
- вернуть кеш отклонённого promise → тест формы красный; контроль: второй `<script>` добавлен, `fetch` вызван.
- убрать запасное место → тест отсутствующей колонки красный; контроль: при включённой колонке значок в ней.
- сравнивать метку превью с `context.sha` или не сравнивать → тест чужой сборки красный; контроль: подставной `fetch` получил запрос к URL Wrangler.
- отдавать манифест из дескриптора → тест `images preview` красный; контроль: сервер отдал файл набора.

**Замеры:** значок `card` 230×80 px; колонка 288 px на 320, 343 на 375, 350 на 1440; горизонтальной прокрутки нет. На 375 и шире то же держит `e2e/footer-marks.spec.ts`.

**Lighthouse на demo:** единственная жалоба — `color-contrast` чипа `muted` (1,81:1 в тёмной теме) на каждой странице с футером. Владелец одобрил запись в accepted-findings ядра; с ней все три части `lighthouse run` зелёные.

**Прогон после правок ревью (2026-12-27):** `pnpm check` (4197 тестов), `pnpm build`, `pnpm demo:packed` зелёные. `pnpm test:e2e:docker`: 849 прошли, 54 красных — все снимки страниц с новым футером. Владелец принял отличия; после `pnpm test:e2e:docker:update` 903 прошли, 54 новых эталона побайтно равны снимкам предыдущего прогона. `images preview` при занятом 4321 открыл demo на 4322, 50 адресов фото на странице ведут на локальный сервер, запрошенный файл отдан; отслеживаемые файлы не изменились.

**Не проверяется здесь:** настоящий деплой превью (CI ядра не получает секретов Cloudflare) — первый PR сайта на новом ядре.
