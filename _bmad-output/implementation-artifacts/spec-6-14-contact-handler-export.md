---
title: 'Экспорт обработчика контактной формы'
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'c8d7ac860cf46ea3ee76668cc07de576d530325d'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** ядро рендерит контактную форму и держит её серверную логику в `src/lib/contact/`, но не
экспортирует её; обёртка Pages Function сайта (`functions/api/contact.ts`, `functions/api/_middleware.ts`,
AD-15) может взять обработчик и охрану хоста только глубоким импортом, который запрещает AD-3 (находка
пробной сборки 6.8).

**Approach:** новая точка входа пакета `@picasso-ai/astrum-scena/contact` (собранный `dist/contact.js` с
`.d.ts`) экспортирует `handleContact`, `guardApiHost` и тип окружения; README показывает обе обёртки на
ней; упакованное демо разрешает экспорт из tarball и проверяет обёртки `tsc`. Добавление экспорта
совместимо: раздела `UPGRADING.md` нет, запись `Added` в `CHANGELOG.md`.

**Decisions (владелец, 2026-11-30):** обёртки — настоящие файлы демо `demo/functions/api/contact.ts` и
`demo/functions/api/_middleware.ts`: их проверяют `astro check` и ESLint демо, упакованное демо гоняет по ним
`tsc`, README цитирует их, тест сверяет цитату с файлами; деплоя формы у демо по-прежнему нет. Спека не
делится, несмотря на размер. Публичный API узкий: `handleContact(request, env)` без `deps` (подмена `fetch` и
таймауты остаются внутренними для тестов ядра), `guardApiHost(request, next)` и тип `ContactEnv` только из
публичных контактных имён `consumer-env` (`TURNSTILE_*`, `TELEGRAM_*`); внутренние мок-переменные в тип не
входят, но обработчик по-прежнему читает их из окружения.

## Boundaries & Constraints

**Always:** граф точки входа не тянет интеграцию, Node-модули и виртуальные модули Astro (он исполняется в
рантайме Workers); имена переменных окружения выводятся из `src/consumer-env.ts`; снапшот `exports.json`
обновлён в том же изменении; логика и тесты `src/lib/contact/` не меняются.

**Never:** не экспортировать из корня `.` (он грузит интеграцию с `node:path`); не добавлять
`@cloudflare/workers-types` в зависимости; не закрывать запись 6.8 в `deferred-work.md` про e2e формы
(`wrangler pages dev`, мок-upstream) — она ждёт деплоя сайта; не поставлять `functions/` из ядра.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Обёртка формы | `handleContact(context.request, context.env)` | ответ обработчика ядра | N/A |
| Хост `*.pages.dev` | `guardApiHost(request, next)` | 403 без вызова `next` | N/A |
| Неверный вызов | `handleContact(request)` без окружения | ошибка `tsc` в упакованном демо | шаг падает |
| Нет файла экспорта в pack | `dist/contact.js` не собран | `assertPackageExports` падает | шаг падает |

</frozen-after-approval>

## Code Map

- `packages/core/src/lib/contact/handle.ts` (`handleContact`, `ContactDeps`), `host.ts` (`guardApiHost`),
  `env.ts` (`ContactRawEnv`) -- логика, не менять. Граф: `env`, `schema` (`astro/zod`, `config/locale-schema.ts`),
  `telegram`, `turnstile`; Node и `astro:*` нет. `astro/zod` в бандле Function работал у исходного сайта.
- `packages/core/src/consumer-env.ts` -- `CONSUMER_ENV` (`public`/`internal`), `ConsumerEnvName`.
- `packages/core/package.json` `exports` -- образец `./collections` (`types` + `default` в `dist/`).
- `packages/core/tsconfig.build.json` `files` -- явный список входов `tsc`; проверить
  `scripts/core-tsconfig.test.ts` перед правкой.
- `scripts/lib/api-surface.ts` `extractExports` (:386) -- читает `exports`, `types` `./dist/x.d.ts` → `src/x.ts`;
  новая точка входа — совместимое изменение (:831-834). Обновление: `pnpm api:snapshot`.
- `packages/core/src/core-imports.ts` `declaredSpecifiers`, `src/eslint.ts` `deepImportRules` -- берут
  `exports` из `package.json`, правок не нужно.
- `scripts/build-demo-from-pack.ts` -- `buildPackedDemo` (:1087); `assertPackageExports` (:284) уже проверяет,
  что каждая цель `exports` есть в pack и разрешается; образец шага — `assertSiteFormatters` (:1015,
  `ToolRunner`, `withProbe` :1001, `runSiteTool`); тесты — `scripts/build-demo-from-pack.test.ts`
  (`describe('assertSiteFormatters')` :1200, поддельный раннер). `typescript` есть в devDependencies демо.
- `demo/tsconfig.json` -- `include: ["**/*"]`, покрывает `functions/`.
- `packages/core/README.md` -- список точек входа :470-472, пункт `exports.json` в Public API :573-574; про
  форму и Pages Functions текста нет.

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/src/contact.ts` -- точка входа: `handleContact`, `guardApiHost`, `ContactEnv` (узкий API из решений);
  тип выводится из `CONSUMER_ENV` фильтром по `public`, без перечисления имён руками.
- [x] `packages/core/package.json`, `tsconfig.build.json` -- `./contact` в `exports`, `src/contact.ts` в `files`.
- [x] `packages/core/api-snapshot/exports.json` -- `pnpm api:snapshot`.
- [x] `demo/functions/api/contact.ts`, `demo/functions/api/_middleware.ts` -- обёртки с локальным
  минимальным типом контекста.
- [x] `scripts/build-demo-from-pack.ts` -- `assertContactExport(site, runTool)` после `assertSiteFormatters`:
  `tsc --noEmit` по пробному `tsconfig` (`lib` ES2022+DOM, `types: []`, `moduleResolution: bundler`) над
  обёртками и пробой с `// @ts-expect-error` на неверном вызове — доказывает, что типы пришли из tarball, а
  не `any`; тест на поддельном раннере.
- [x] `packages/core/README.md` -- раздел «Contact form»: обе обёртки, имена секретов и переменных со ссылкой на
  `consumer-env` и `env.json`; точка входа в списке :470 и в пункте `exports.json`; тест сверяет блоки кода
  README с файлами демо.
- [x] `CHANGELOG.md` -- `Added` в `[Unreleased]`.

**Acceptance Criteria:**
- [x] `@picasso-ai/astrum-scena/contact` экспортирует обработчик, охрану хоста и тип окружения; снапшот
  `exports.json` их перечисляет, `pnpm check:api-snapshot` зелёный и называет изменение совместимым.
- [x] README показывает `functions/api/contact.ts` и `functions/api/_middleware.ts` на этом экспорте; имена
  секретов совпадают с публичными контактными именами `consumer-env`.
- [x] `pnpm demo:packed` разрешает `./contact` из tarball и проходит шаг `tsc`; удаление `./contact` из
  `exports` или ослабление типа до `any` роняет шаг.
- [x] Запись 6.8 про e2e формы в `deferred-work.md` остаётся открытой.
- [x] `pnpm check`, `pnpm build`, `pnpm demo:packed` зелёные.

## Implementation Notes

## Spec Change Log

## Review Triage Log

Цикл 1, 2026-11-30: Blind Hunter, Edge Case Hunter и Verification Gap — Cursor `gpt-5.6-sol-medium` (у Codex
исчерпан лимит).

| # | Находка | Вердикт | Обоснование | Маршрут |
|---|---|---|---|---|
| B1 | `demo/functions/api/contact.ts` противоречит политике демо «у формы нет endpoint» (`privacy.en.mdx:19-20`) | false | демо не деплоится (решение в Intent: «деплоя формы у демо по-прежнему нет»), `astro build`/`preview` не исполняют `functions/`; без секретов обработчик отвечает 500 — ничего не доставляется и не хранится | reject |
| B2 | `packages/core/package.json` остаётся `0.6.13` | false | `AGENTS.md` (Commits): `build(core)`-коммит с `0.<epic>.<story>` идёт рядом с `/ver` в PR истории, не в изменении сборки | reject |
| B3 | все поля `ContactEnv` необязательны, хотя три секрета обязательны | false | `context.env` типизирует сам сайт в обёртке, Cloudflare отдаёт привязки без типов: обязательное поле не поймало бы пропущенный секрет; обработчик отвечает 500 и логирует имя (`handle.ts` `readContactEnv`) | reject |
| B4, V1 | граф `dist/contact.js` под рантайм Workers не проверяется: `tsc` видит только декларации, `import 'node:fs'` проходит | medium | инвариант из Always без гейта; проверено: шаг упакованного демо не бандлит код | patch |
| B5 | пробный `tsconfig` берёт `lib: DOM` для цели Workers | low | браузерные типы проходят в декларациях; правка — замена на `WebWorker` | patch |
| B6 | негативная проба проверяет только второй аргумент `handleContact` | false | цель пробы — отличить типы из tarball от `any` (AC 3): при `any` неиспользованный `@ts-expect-error` даёт TS2578, при пропаже экспорта — TS2307 | reject |
| B7 | README не требует настроить rate limit зоны | false | раздел «Инфраструктура сайта» (WAF, секреты формы, Turnstile) — критерий истории 7.1 в `epics.md` | reject |
| B8 | README: `ContactEnv` «называет всё, что читает обработчик», но тот читает и мок-переменные | low | неверная фраза, правка — формулировка | patch |
| E1 | дубль блока одного файла в README прячется за `Map` | low | `new Map` оставляет первый ключ и последнее значение — устаревший блок проходит; правка прямая | patch |

## Design Notes

Отдельная точка входа, а не корень: корень — интеграция Astro с `node:path`, `@astrojs/*`, `tailwindcss`;
бандлер Pages Function потащил бы её в Worker. Пример обёртки:

```ts
import { type ContactEnv, handleContact } from '@picasso-ai/astrum-scena/contact'

type PagesContext = { request: Request; env: ContactEnv }

export const onRequestPost = ({ request, env }: PagesContext) => handleContact(request, env)
```

## Verification

**Commands:**
- `pnpm check` -- expected: зелёный, включая снапшот и тест шага.
- `pnpm build` -- expected: `dist/contact.js` и `dist/contact.d.ts` собраны.
- `pnpm demo:packed` -- expected: шаг `assertContactExport` проходит.
