---
title: 'Dev на конфиге последнего успешного setup и проверка dev без перезапуска от проверки обновлений'
type: 'bugfix'
created: '2026-12-12'
status: 'done'
baseline_commit: 'd4bf1b80e91e8155372652110c1e8b58127ca4f6'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

Objective (история 7.4, часть e — критерии 9 и 11; последняя часть, после неё ядро выпускается как `0.7.4`):

- Delivery context: владелец ядра перед переводом первого сайта (9.3).
- Primary outcome: записи `deferred-work.md` о невалидном lock в `astro dev` и о незащищённом
  `ASTRO_DISABLE_UPDATE_CHECK` закрыты.

**Problem:** страницы ядра читают `site.lock.yaml` с диска при загрузке модуля (`config/site.ts`,
`config/seo.ts`, плагин variant CSS), поэтому невалидный lock, записанный, пока идёт перезапуск setup
(Astro тогда отбрасывает событие, `restartInFlight`), даёт 500 на каждой странице и не показывает ошибку
lock. Проверка `astro dev` сборки из тарбола держится на `ASTRO_DISABLE_UPDATE_CHECK=true`, и ничто не
ловит её удаление: на томе Dropbox Astro снова перезапускается посреди синхронизации контента.

**Approach:** конфиг, который разобрал `astro:config:setup`, отдаётся рантайму виртуальным модулем, и
страницы lock не читают; изменение lock, которое Astro отбросил во время перезапуска, интеграция
повторяет, пока его не прочтёт попытка setup. Проверка dev сборки из тарбола воспроизводит гонку и падает
на перезапуске Astro, которого не вызвала она сама.

## Boundaries & Constraints

**Always:** CLI, гейты, `collections.ts` и `scripts/` читают lock с диска, как прежде; `astro build` и
первый старт `astro dev` с невалидным lock падают, как сегодня. Каждый инвариант охраняется проверкой в
`pnpm check` или CI. Изменения поставляемых файлов — в `[Unreleased]` `CHANGELOG.md`.

**Never:** не менять исходный сайт; не подавлять ошибки lint/типов; не менять поведение Astro патчем
`node_modules`; не ставить версию ядра в этом спеке — `0.7.4`, раздел `UPGRADING.md` (если понадобится)
и бейджи ставит коммит `build(core)` цепочки выпуска рядом с `/ver`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Невалидный lock в покое | `astro dev` работает, в lock записан неизвестный ключ | страницы отдают прежний конфиг | ошибка lock и «Continuing with previous valid configuration» в логе |
| Гонка | тронут `src/drafts/<id>/draft.ts`, через ~150 мс записан невалидный lock | страницы отдают конфиг последнего успешного setup, не 500 | та же ошибка lock в логе после перезапуска |
| Валидный lock в гонке | как выше, но lock валиден и меняет заголовок | новый заголовок доходит до страницы без ручного перезапуска | — |
| Исправленный lock | после невалидного записан валидный | страницы на новом конфиге | — |
| Чужой перезапуск | `astro dev` перезапустился до первой правки проверки | — | проверка dev падает, называя строку перезапуска в логе |

</frozen-after-approval>

## Code Map

- `packages/core/src/config/site.ts` -- сейчас `loadSiteConfig(siteRoot)` при загрузке; станет
  `export { site } from 'virtual:astrum-scena/site-config'` (плюс `export * from './site-schema.ts'`).
  Тесты подменяют модуль `vi.mock('../config/site.ts')` (`shell.test.ts:42` и др.) — так и остаётся.
- `packages/core/src/config/seo.ts` -- `seo` из `site.seo` вместо `loadSeoConfig`; проверка
  `socialImage` в `public/` остаётся.
- `packages/core/src/integration-parts.ts:17-19` -- имена виртуальных модулей; добавить
  `SITE_CONFIG_MODULE`. `packages/core/src/env.d.ts:5-16` -- объявление модуля (`site: SiteConfig`).
- `packages/core/src/index.ts:81-92` -- образец `siteRootModule`; новый `siteConfigModule(site)` отдаёт
  `export const site = <JSON конфига setup>`. `:264` -- setup читает lock; текст lock, который прочла
  попытка setup, записывается до разбора (и при падении). `:360-369` `variantCssPlugin` получает конфиг
  setup (`loadSite: () => site`), lock больше не перечитывает и не наблюдает (`lib/variant-css.ts:92-118`:
  `siteConfigFile` и `addWatchFile` lock убрать; новый плагин даёт перезапуск setup). `:400-425`
  `astro:server:setup` -- место повтора отброшенного изменения.
- Новый `packages/core/src/dev-lock.ts` (рядом с `dev-restart.ts`, тот же стиль) -- реестр «текст lock
  последней попытки setup» по пути lock на `globalThis` через `Symbol.for` (каждый перезапуск создаёт
  новый экземпляр интеграции, состояние замыкания не переживает его) и слушатель: на `change`/`add`
  lock и один раз в `astro:server:setup`, пока текст на диске отличается от текста последней попытки,
  `server.watcher.emit('change', lock)` раз в интервал, с пределом попыток; останавливается, как только
  попытка setup прочла этот текст. Тест рядом: фейковые watcher и часы — повтор идёт, пока попытка не
  прочла текст; не идёт при совпадении; предел соблюдается.
- `scripts/build-demo-from-pack.ts:2093-2188` `assertDevReloadsLock` -- (1) перед первой правкой: в логе
  нет строки перезапуска Astro (`Restarting...`, `restart.js:190`), иначе ошибка называет строку и
  возможную причину (`.astro/settings.json`, проверка обновлений); позитивный контроль — после правки
  lock проверкой строка перезапуска в логе есть. (2) Новый шаг гонки после восстановления lock: тронуть
  `draft.ts` черновика демо (`demo/src/drafts/site-gear/draft.ts`, путь — из списка черновиков сайта, не
  литерал), через ~150 мс записать невалидный lock; ждать ошибку в логе, затем несколько запросов
  страницы — все с прежним заголовком; восстановить файлы в `finally`. `:2207-2245` `startSiteDev` --
  окружение вынести в экспортируемую функцию (`siteDevEnv`) с `ASTRO_DISABLE_UPDATE_CHECK: 'true'`.
- `scripts/build-demo-from-pack.test.ts:2374+` -- кейсы: лог с перезапуском до первой правки — ошибка;
  без строки перезапуска после правки — ошибка позитивного контроля; шаг гонки (фейковый сервер отдаёт
  500 / не пишет ошибку — падение); `siteDevEnv` содержит переменную.
- `packages/core/docs/troubleshooting.md:69-79` -- абзац: невалидный lock в `astro dev` — страницы на
  конфиге последнего успешного setup, ошибка в логе, правка lock применяет его.
- `CHANGELOG.md` `[Unreleased]` `### Fixed`; `_bmad-output/planning-artifacts/epics.md` история 7.4 —
  критерии 9 и 11; `deferred-work.md` записи 7.2a2 (невалидный lock) и 7.4c (`ASTRO_DISABLE_UPDATE_CHECK`)
  → `closed_by`, перенос в `deferred-work-history.md`.

## Tasks & Acceptance

**Execution:**
- [x] `integration-parts.ts`, `env.d.ts`, `index.ts`, `config/site.ts`, `config/seo.ts`, `lib/variant-css.ts` + тесты -- рантайм на конфиге setup.
- [x] `dev-lock.ts` + тест, вызовы в `index.ts` -- повтор отброшенного изменения lock.
- [x] `scripts/build-demo-from-pack.ts` + тест -- шаг гонки, охрана от чужого перезапуска, `siteDevEnv`.
- [x] `troubleshooting.md`, `CHANGELOG.md`, `epics.md`, `deferred-work.md` → `deferred-work-history.md`.

**Acceptance Criteria:**
- [x] Рантайм страниц не читает lock с диска: правило `no-restricted-imports` в `eslint.config.mjs` (запускается в `pnpm check`) для `packages/core/src/{pages,components,layouts,i18n}/**`, `config/site.ts`, `config/seo.ts`, `lib/featured.ts` запрещает импорт `config/loader.ts` и `lockedLocales`/`lockedTaxonomy`/`lockedModules`; у `loadFeaturedHome` нет значения по умолчанию из lock (единственный вызов, `pages/[locale]/index.astro:18`, передаёт `site.content.locales`). Значения по умолчанию из lock внутри `lib/content/files.ts` остаются для CLI — это правило их не видит, его граница записана в комментарии правила.
- [x] Значение виртуального модуля совпадает с конфигом демо после JSON-круга (тест на демо).
- [x] `pnpm demo:packed` проходит шаг гонки и падает, если страницы `config/site.ts` снова читают lock с диска (демонстрация в Verification).
- [x] `assertDevReloadsLock` падает на перезапуске Astro до первой правки проверки, с позитивным контролем строки перезапуска после её правки.
- [x] `pnpm check`, `pnpm build`, `pnpm demo:packed`, `pnpm test:e2e` зелёные.

## Implementation Notes

- Рантайм: `siteConfigModule` (`index.ts`) отдаёт `JSON.stringify(site)` setup; `config/site.ts`
  реэкспортирует его, `seo.ts` берёт `site.seo`, `variantCssPlugin` — `loadSite: () => site` без
  наблюдения lock; `draft/index.test.ts` теперь подменяет `config/site.ts` конфигом своего корня.
- `dev-lock.ts`: каждая попытка setup до разбора пишет текст lock в реестр на `globalThis`
  (`Symbol.for`, ключ — абсолютный путь); `astro:server:setup` один раз и на `change`/`add` lock
  запускает повтор `change` раз в 500 мс, пока текст на диске отличается от прочитанного, не больше 60
  раз, затем предупреждение в логе. Повтор не различает валидный и невалидный lock: строка матрицы
  «валидный lock в гонке» покрыта механизмом (`dev-lock.test.ts`, `index.test.ts`) и шагом проверки, в
  котором правка заголовка в lock доходит до страницы; отдельного шага гонки с валидным lock нет.
- Отступление от Code Map: шаг гонки пишет lock через `raceMs` (10 мс) после строки `Restarting...` в
  логе, а не через ~150 мс после правки `draft.ts` — с фиксированной задержкой отключённый повтор
  ловился 1 раз из 2, с привязкой к строке — 6 из 6 при 0–15 мс (30 мс уже вне окна). Шаг требует
  ошибку схемы вместе с `Continuing with previous valid configuration`: одну ошибку схемы печатает и
  слой контента (ниже).
- Находка: в гонке, когда перезапуск от `draft.ts` прочёл прежний lock и прошёл, Astro перезапускает
  слой контента, и `collections.ts` читает невалидный lock с диска: в логе лишнее
  `Error loading content config. Skipping sync. site.lock.yaml: devReloadProbe: unrecognized key`.
  Страницы целы, повтор затем даёт ошибку setup. Решение — за владельцем (Boundaries оставляют
  `collections.ts` на диске).
- Риск: окно гонки (~30 мс после строки перезапуска) измерено на этом Mac; на другом раннере шаг может
  не попасть в окно — тогда он проходит, не поймав регрессию повтора, но ложно не падает.

## Review Triage Log

Проход 1 (Codex: blind, edge, verification-gap), 2026-12-12.

| # | Слой | Находка | Вердикт | Основание | Маршрут |
|---|------|---------|---------|-----------|---------|
| 1 | blind | гард не охватывает страницы модулей `src/modules/*/pages` | medium | правило — `['pages','components','layouts','i18n']` (`eslint.config.mjs:378`), а `modules/courses/pages/[locale]` — страницы рантайма, внедряемые `coreRoutes(modulePagesDir)` | patch |
| 2 | blind | значения по умолчанию из lock у загрузчиков `files.ts` (`loadPlacesConfig(siteRoot)`) проходят lint | false | граница записана в критерии спека и в комментарии правила; все вызовы рантайма передают значения `site` (`gallery.astro:34`, `wrap-around.astro:31`, `photo-page.ts:95`, `index.astro:18`) | reject |
| 3 | blind | `seo.socialImage` на несуществующий файл проходит setup и роняет страницу | low | поведение до изменения то же: `seo.ts` бросал при загрузке и раньше; ошибка громкая; правка — новая проверка в setup | reject |
| 4 | blind, edge | JSON в виртуальном модуле: `__proto__` как литерал объекта меняет прототип, `.inf` становится `null` | low | `__proto__`: верно для литерала (`index.ts:111`), правка прямая — `JSON.parse` строки; `.inf`: схемы конфига на zod `number()` отвергают бесконечность, ключ `__proto__` в lock не встречается, но правка — одна строка | patch |
| 5 | blind, edge, vgap | setup записывает текст lock одним чтением и разбирает другим (TOCTOU) | low | окно — микросекунды между `recordSetupLock` и `loadSiteConfig` (`index.ts:285-288`), и lock должен вернуться к первому тексту до конца перезапуска; правка требует передать текст в загрузчик (новый параметр API) | reject |
| 6 | blind, edge | слушатель повтора не подписан на `unlink` lock | low | `index.ts:461-463` — только `change`/`add`; `readLock` уже даёт `null` для удалённого, правка — одна строка | patch |
| 7 | blind, edge | реестр на `globalThis` переживает закрытый сервер; два сервера с одним абсолютным `SITE_LOCK_PATH` делят его | low | таймер `unref` и сам останавливается, когда текст совпал (`dev-lock.ts:64`); два dev одного lock в одном процессе — не сценарий владельца; правка — жизненный цикл | reject |
| 8 | blind, edge, vgap | `EACCES`/`EISDIR` при чтении lock в слушателе роняет dev | low | lock, который нельзя прочесть, роняет и setup; в повседневной работе не встречается; правка — новый guard | reject |
| 9 | blind | новая правка во время повтора наследует израсходованный бюджет | low | бюджет 30 с на одну серию (`dev-lock.ts:57`), исчерпание даёт предупреждение «restart astro dev»; правка — новая ветка | reject |
| 10 | blind, edge, vgap | шаг гонки может пройти без повтора: запись попадает в чтение setup или после перезапуска | medium | шаг ждёт строку `Restarting...` и 10 мс (`build-demo-from-pack.ts:2216-2234`), ничто не доказывает, что изменение отброшено и испущено повтором; окно измерено только на этом Mac | patch |
| 11 | blind | нет шага гонки с валидным lock (строка матрицы) | medium | строка матрицы «валидный lock в гонке» покрыта только механизмом (Implementation Notes) | patch |
| 12 | blind | тест `siteDevEnv` не проверяет, что `spawn` его использует | low | единственный вызов передаёт `env: siteDevEnv()` (`build-demo-from-pack.ts:2295`); правка — подмена `spawn` | reject |
| 13 | edge | селекторы гарда не ловят деструктуризацию, вычисляемые члены и импорт в кавычках | low | в ядре нет ни одного такого обращения к `locked*` (`rg`); правка — новые селекторы | reject |
| 14 | edge | ошибка схемы и «Continuing…» могут прийти из разных перезапусков | false | в проверке lock — единственный невалидный файл, словарь и черновик восстановлены; «Continuing…» Astro пишет только после ошибки setup (`restart.js:113-122`), и её причина — этот lock | reject |
| 15 | edge | невалидный lock несёт тот же заголовок, поэтому страница с отвергнутым конфигом неотличима | low | `invalidLock = original + key` (`build-demo-from-pack.ts:2167`); правка прямая — другой заголовок в невалидном lock и проверка, что его нет | patch |
| 16 | edge | `loadSeoConfig` нужен только тестам | low | не экспортируется пакетом и не входит в снимок API (`rg`), единственный вызов рантайма удалён; правка — удаление | patch |
| 17 | edge | повтор останавливается после 60 попыток | false | по исчерпании `logger.warn` «restart astro dev» (`index.ts:374-377`); это граница, а не молчаливая потеря | reject |
| 18 | vgap | повтор при старте `astro:server:setup` (`retry()` без события) не проверен | medium | удаление финального `retry()` (`index.ts:463`) не валит ни один тест: `index.test.ts` испускает `change` сам | patch |
| 19 | vgap | variant CSS после перезапуска может остаться на первом конфиге | low | каждый setup создаёт новый плагин с конфигом своего замыкания (`index.ts:390`), а перезапуск Astro очищает граф модулей (`restart.js` `releasePreviousEnvironments`), так что `load` идёт снова; предложенный тест проверял бы только замыкание | reject |
| 20 | vgap | `socialImage` через `site.seo` не проверен рендером | low | `seo = site.seo` без проекции (`seo.ts:10`), регрессия «потерять поле» требует новой проекции; `seo.test.ts` проверяет значение демо | reject |

## Design Notes

Почему повтор, а не собственный лог ошибки: Astro уже печатает ошибку setup и «Continuing with previous
valid configuration» и держит прежний контейнер; повторное событие отдаёт ему отброшенное изменение, и
валидный lock из гонки тоже применяется. Сам по себе виртуальный модуль чинит 500, но не показ ошибки:
без повтора шаг гонки падает на ожидании ошибки в логе — так шаг ловит регрессию обеих частей.

`collections.ts` читает lock при загрузке конфига контента и остаётся как есть (Boundaries); если шаг
гонки покажет ошибку синхронизации контента, это находка реализации — описать и предложить варианты, не
чинить молча.

## Verification

**Commands:**
- `pnpm check` -- expected: зелёный, с новыми тестами и гардом.
- `pnpm build` -- expected: зелёный.
- `pnpm demo:packed` -- expected: зелёный, шаг гонки пройден.
- `pnpm test:e2e` -- expected: зелёный.

Для каждой новой проверки при реализации записываются регрессия, позитивный контроль и одна
демонстрация падения: `config/site.ts` снова читает lock — шаг гонки падает (500 или нет ошибки);
повтор в `dev-lock.ts` отключён — шаг гонки падает на ожидании ошибки; удалена переменная из
`siteDevEnv` — падает тест; гард рантайма — импорт `config/loader.ts` в компоненте валит `pnpm check`.

- Шаг гонки `assertDevReloadsLock` — ловит страницы, читающие lock сами (500 или прежний заголовок
  пропал), и отброшенное изменение lock (нет ошибки setup); позитивный контроль — строка
  `Restarting...` после правки `draft.ts` и ошибка схемы с `Continuing with previous valid
  configuration` в логе. Демонстрации на установленном ядре `.cache/demo-packed/site` (правка
  восстановлена): `config/site.ts` снова читает lock — «did not keep serving … of the last valid
  setup»; повтор в `dev-lock` отключён — «so no setup read it», 3 из 3 (с повтором 4 из 4 зелёные).
- Охрана от чужого перезапуска — ловит строку `Restarting...` до первой правки; позитивный контроль —
  такая строка после собственной правки lock (иначе «logged no "Restarting..."»); юнит-тесты на оба
  случая в `build-demo-from-pack.test.ts`.
- `siteDevEnv` — ловит снятую `ASTRO_DISABLE_UPDATE_CHECK`; демонстрация: строка переменной убрана —
  `expected { PATH: '/bin' } to deeply equal { PATH: '/bin', …(1) }`, правка возвращена.
- Гард рантайма (`eslint.config.mjs`) — ловит импорт загрузчика и `locked*` в страницах, компонентах,
  макетах, `i18n`, `config/site.ts`, `config/seo.ts`, `lib/featured.ts`; позитивный контроль —
  `allowed` для `config/probe.ts`, `collections.ts`, `lib/content/files.ts` в `eslint-config.test.ts`.
- `dev-lock.test.ts` — повтор до прочтения, тишина при совпадении и до первого setup, предел попыток,
  один таймер на lock; `index.test.ts` — значение виртуального модуля равно lock демо после JSON-круга,
  отброшенное изменение испускается снова.

Прогоны 2026-12-12 после последней правки кода (отчёт реализации): `pnpm check` — зелёный;
`pnpm build`, `pnpm demo:packed`, `pnpm test:e2e` (793) — зелёные одним финальным прогоном.

После правок ревью (проход 1), 2026-12-12: `pnpm check` — зелёный (3252 теста); `pnpm build` — зелёный;
`pnpm test:e2e` — зелёный (793), его сборка упакованного демо прошла все шаги `demo:packed`, включая
обе гонки (невалидный и валидный lock) с обязательной строкой повтора `LOCK_REPLAY_LOG`. Правки ревью:
строки 1, 4, 6, 10, 11, 15, 16, 18 журнала триажа.
