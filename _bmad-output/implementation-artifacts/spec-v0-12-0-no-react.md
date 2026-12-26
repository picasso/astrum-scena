---
title: '0.12.0: ядро без React и live check после отката'
type: 'refactor'
created: '2026-12-26'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
context: []
baseline_commit: '09816dfe3b9df1ce69b7840ccc2812d0a82519ca'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** React нужен только слайдеру главной и форме контактов, но из-за них страницы грузят `react-dom` (главная demo — 354 КБ JS, контакты — 340 КБ), а сайт держит три React-зависимости. Отдельно: `live check` на копии прежнего релиза падает на строгом разборе `site.lock.yaml`, если новое ядро убрало ключ.

**Approach:** Переписать слайдер (тот же Swiper) и форму на `.astro` + обычный скрипт, убрать React из ядра, demo и шаблонов целиком; `live check` читает из lock только то, что использует. Релиз 0.12.0 (несовместимый: сайт убирает зависимости).

## Boundaries & Constraints

**Always:**
- Вид и поведение слайдера и формы не меняются: те же DOM-классы, ARIA, тексты, состояния; визуальные базы проходят без перегенерации.
- Оба работают после View Transitions: инициализация на `astro:page-load`, снятие таймеров и слушателей `window` на `astro:before-swap`.
- Строгий разбор lock для сборки, `check config-lock` и остальных команд не меняется.
- `live check` принимает страницу контактов как прежнего (React), так и нового ядра.

**Never:** Preact или другой фреймворк; новые runtime-зависимости; изменения сервера формы (`contact.ts`, Pages Functions) и схемы `site.yaml`; правки в репо сайта; коммиты и `/ver`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Откат | lock с ключом, которого нет в схеме | `live check` выполняет все проверки | N/A |
| Нужное поле плохое | нет `site.origin` или `content.locales` | отказ до запросов | сообщение с путём ключа |
| Меню открыто до инициализации слайдера | `data-menu-open="true"` | автопрокрутка стоит, после закрытия идёт | N/A |
| Reduced motion | media query | нет автопрокрутки и кнопки паузы, скорость 0 | N/A |
| Отправка без фокуса полей | автозаполнение | Turnstile стартует с submit, повторная отправка проходит | N/A |
| Turnstile не загрузился | ошибка скрипта | кнопка разблокирована | отправку отклоняет проверка токена |
| Сервер ответил не 2xx / сеть | fetch | баннер `mailFailed`, значения сохранены | Turnstile reset |

</frozen-after-approval>

## Code Map

- `packages/core/src/ui/hero-slider.tsx` -- эталон поведения слайдера (паузы `user`/`menu`, `data-autoplay-running`, `data-active-align`, кроссфейд пагинации 950 мс, `hero-navigated`, `window.__heroSwiper`); удалить.
- `packages/core/src/components/hero-slider.astro` -- готовит `slides`; сюда переезжает разметка. `client:idle`.
- `packages/core/src/ui/contact-form.tsx` (+ `.test.tsx`, `.css`) -- эталон формы; `lib/contact/schema.ts`, `turnstile-script.ts` переиспользовать.
- `packages/core/src/pages/[locale]/contacts.astro:139` -- место формы, `client:load`.
- `packages/core/src/components/menu-overlay.astro:204-299` -- образец скрипта под ClientRouter.
- `packages/core/src/cli/commands/live-check.ts` -- `CONTACT_ISLAND` (стр. 38, 295), `loadSiteConfig` в `liveCheck`; использует `origin`, `content.locales`, `images.publicOrigin`.
- `packages/core/src/config/loader.ts`, `lock.ts` -- единственные читатели lock; `assertNoRetiredFiles` сохранить.
- React-следы: `src/index.ts` (`react()`), `package.json` core и `demo/`, `cli/commands/init.ts` (`SITE_PEERS`), `templates/site`, `presets/tsconfig.json`, `tsconfig.json` core, `README.md`, `packages/core/README.md`, `packages/core/docs/`, `AGENTS.md`, `.cursor/rules/code-style.mdc`, `docs/02-conventions-and-toolchain.md`, `docs/adr/0001`.
- `e2e/pages.ts:108` (`waitForHydratedForm`, `fillHoneypot`), `e2e/security-headers.spec.ts:298-321` (ждёт `astro-island`), `e2e/home.spec.ts`.
- `scripts/build-demo-from-pack.ts:1070` -- считает `class="swiper-slide"` в HTML.
- `demo/page-budget.yaml` -- веса JS.
- Сайт (только чтение, проверено 2026-12-26): своих `.tsx`/`client:` нет; держит три React-зависимости; его e2e ждёт `astro-island[ssr]` = 0, что останется верным.

## Tasks & Acceptance

**Execution** (по порядку):
- [x] `config/loader.ts`, `cli/commands/live-check.ts`, `live-check.test.ts` -- узкое чтение lock (неизвестные ключи игнорируются) и поиск `<form class="contact-form…">` вместо React-острова; фикстура с `site.album.justified.tolerance` и обе разметки формы.
- [x] `components/hero-slider.astro`, новый `lib/hero/slider-client.ts` + тест -- разметка на сервере (включая кнопки и пагинацию Swiper), ядро `swiper` + модули; удалить `hero-slider.tsx`.
- [x] новый `components/contact-form.astro`, `lib/contact/form-client.ts` + тест, `pages/[locale]/contacts.astro` -- те же сценарии, что в `.test.tsx`; затем удалить `.tsx` и тест; CSS переезжает к компоненту.
- [x] `e2e/pages.ts`, `e2e/security-headers.spec.ts`, `e2e/home.spec.ts` -- признак готовности скрипта вместо гидратации острова, с положительным контролем.
- [x] React-следы из Code Map, `pnpm-lock.yaml`, `demo/page-budget.yaml` -- удалить зависимости и интеграцию, записать новые веса.
- [x] `scripts/build-demo-from-pack.ts` (+ тест), `packages/core/src/index.test.ts` -- гейты «без React».
- [x] `UPGRADING.md` (раздел в переходах `[Unreleased]`: удалить три зависимости и JSX-настройки, проверка после отката), `CHANGELOG.md` `[Unreleased]`, `packages/core/docs/` -- что меняет сайт.
- [x] `deferred-work.md` → `deferred-work-history.md` -- закрыть BK28 и запись о `live check`.

**Acceptance Criteria:**
- [x] Ни один `package.json` core и demo не объявляет `react`, `react-dom`, `@astrojs/react`, а `packages/core/src` их не импортирует (unit-тест).
- [x] В собранном из tarball demo нет `astro-island`, а слайды и форма на месте (проверка в `build-demo-from-pack`).
- [x] e2e главной, контактов и CSP и визуальные базы проходят в Docker без новых PNG.
- [x] JS главной и контактов в `page-budget.yaml` уменьшен минимум на вес клиента `react-dom` (~200 КБ raw).
- [x] Пробная сборка сайта с этим ядром без React-зависимостей проходит; в его репо ничего не остаётся изменённым.

## Implementation Notes

- Общая жизнь скрипта страницы (старт на `astro:page-load`, снятие на `astro:before-swap`) вынесена в `lib/page-lifecycle.ts`; признак готовности — `data-ready` на `.hero-shell` и `.contact-form`.
- Тесты слайдера и формы лежат рядом с компонентами (`components/*.test.ts`): правило импортов не даёт `lib` импортировать компоненты.
- Отличие от прежнего поведения: после выключения reduced motion слайдер остаётся на паузе до кнопки; раньше его запускало закрытие меню.
- Сырой CSS главной и контактов вырос примерно на 100 байт (видимость иконок кнопки по `aria-pressed`); бюджет сайта с `tolerance: 0` надо перезаписать, это сказано в `UPGRADING.md`.

## Spec Change Log

## Review Triage Log

Проход 1 (2026-12-26, Codex: blind B, edge-case E, verification-gap V).

| Находка | Вердикт | Основание |
|---|---|---|
| B1 отправка до запуска скрипта уходит на статическую страницу | low, reject | окно — только до исполнения module-скрипта; прежняя SSR-форма без method теряла черновик так же (contact-form.tsx@09816df:341-346); method=post задан спекой |
| B2/E4 виджет Turnstile не снимается при уходе | low, reject | в contact-form.tsx@09816df эффекта очистки виджета тоже не было; callbacks после ухода пишут только в отсоединённую форму |
| B3/E2 сбой загрузки Turnstile кешируется на window | medium, defer | так же в contact-form.tsx@09816df:130-145, изменение это не вносило |
| E3 Turnstile не вызывает ни одного callback | low, reject | прежнее поведение (contact-form.tsx@09816df:185-208), случай редкий, правка требует таймера |
| E5 fetch без таймаута | low, reject | прежнее поведение (contact-form.tsx@09816df:300-305); браузер обрывает запрос сам |
| B4 после reset Send не блокируется | low, reject | прежний resetTurnstile делал то же (contact-form.tsx@09816df:226-230) |
| B5 кнопка паузы видна до запуска скрипта | low, reject | прежний SSR острова рисовал ту же кнопку до гидратации с client:idle |
| B6/E6 reduced motion во время смены стороны пагинации | false | отложенный таймер выставляет сторону активного слайда (slider-client.ts, reflectActiveAlign: next берётся из realIndex), устаревшей стороны не остаётся |
| B7 клавиатура после ClientRouter не проверяется | low, reject | кнопки и пагинацию обслуживает модуль A11y Swiper на том же пути инициализации; e2e проверяет его подписи, прежние тесты клавиатуру тоже не проверяли |
| B8/E1/E8/V-other regex формы и проверка сборки принимают комментарий или иной порядок классов | low, reject | разметку выводит только ядро (contact-form.astro: class="contact-form" первым, replacement points форму не заменяют); закомментированной формы ядро не выводит |
| B9 гейт импортов читает только одинарные кавычки | low, patch | регулярка в index.test.ts принимает только апостроф |
| B10/E7 UPGRADING удаляет пакеты безусловно | low, patch | абзацы Order и Verify противоречат оговорке о собственных компонентах в After |
| B11 команда отката в infrastructure.md | false | абзац под командой говорит, что запускается установленное (возможно более новое) ядро; <copy of that release> — плейсхолдер в том же стиле, что и в остальной странице |
| V1 ключ Turnstile не проверяется на собранной странице | medium, patch | предпроверено слоем verification-gap |
| V2 локаль письма не проверяется | medium, patch | предпроверено слоем verification-gap |
| V3 отмена fallback-таймера слайдера не проверяется | low, patch | предпроверено слоем verification-gap |
| V4 повторная смена стороны не проверяется | low, patch | предпроверено слоем verification-gap |
| V5 плохой publicOrigin в узком чтении lock не проверяется | low, patch | предпроверено слоем verification-gap |

## Design Notes

- Скрипт слайдера инициализируется в `requestIdleCallback` (с fallback на `setTimeout`), как прежний `client:idle`; серверный H1 остаётся LCP и не анимируется до первой смены слайда.
- Локализованные строки и параметры передаются скрипту через `data-*` разметки (CSP запрещает inline-скрипты). Динамические куски формы (ошибки, иконки баннера, спиннер) берутся из `<template>` или скрытой серверной разметки, чтобы SVG и классы не дублировались в TS.
- Форма получает `method="post"`: Enter до загрузки скрипта не должен уносить личные данные в URL.
- Признак готовности формы и слайдера — атрибут `data-ready` на корне.

## Verification

**Commands:**
- `pnpm check`, `pnpm build`, `pnpm demo:packed` -- зелёные.
- `pnpm test:e2e:docker` -- зелёный без изменений в `e2e/__screenshots__/`.

**Регрессии, которые проверки обязаны ловить** (каждую один раз воспроизвести):
- вернуть `loadSiteConfig` в `live check` → тест с `tolerance` красный; контроль: stub fetch получил запросы.
- не снимать паузу `menu` → тест слайдера красный; контроль: `data-autoplay-running="true"` до открытия меню.
- не проверять схему перед fetch → тест формы красный; контроль: на валидных данных fetch вызван.
- вернуть `react()` и одну `client:`-директиву → проверка `astro-island` красная; контроль: те же страницы содержат форму и слайды.
