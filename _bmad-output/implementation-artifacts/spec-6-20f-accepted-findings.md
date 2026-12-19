---
title: 'Реестр намеренных решений, светлая тема в Lighthouse и две правки вида'
type: 'feature'
created: '2026-12-19'
status: 'ready-for-dev'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Проверки и агенты спотыкаются о намеренные решения дизайна: бледный копирайт футера, подпись
`wrap-around`, приглушённые теги фото роняют accessibility Lighthouse (color-contrast), и каждый агент
снова предлагает их «починить». Записать «это решение владельца» негде. Светлую тему Lighthouse не
измеряет вовсе. Ссылка в подзаголовке формы отличается от текста только цветом (link-in-text-block), а
разделитель места съёмки `○` сидит на базовой линии, ниже центра заглавных букв.

**Approach:** Реестр принятых находок — один формат для любой проверки (поле `check` плюс ключи
совпадения этой проверки) на двух уровнях: список ядра для его компонентов и файл сайта. Подключены
Lighthouse и `check contrast`; остальные гейты — при первом настоящем случае. Lighthouse дополнительно
меряет accessibility в каждой теме. Две правки CSS ядра.

Решения владельца (2026-12-19):

1. Находка без записи валит проверку; запись, которой ничего не совпало, только предупреждает. Запись
   без URL: Lighthouse — аудит и селектор, contrast — тема и пара токенов.
2. Уровни: список ядра (поставляется с пакетом, решения о его компонентах) плюс файл сайта
   `accepted-findings.yaml`; файла нет — реестр сайта пуст.
3. Правило агентам в управляемом блоке `AGENTS.md`: находка из реестра — решение владельца, не чинить и
   не докладывать; новую — докладывать, а в реестр записывает только владелец.
4. Начальные записи. Ядро: копирайт футера, подпись `wrap-around` (`opacity: 0.5` ядра), приглушённые
   теги фото. Демо: текст подзаголовка формы на её фоне, кнопка отправки, тег измерения events.
5. Ссылка в подзаголовке формы — пунктирное подчёркивание только в `.contact-form__subheading-copy`, не
   глобальный стиль ссылок.
6. Разделитель места — вариант B: то же кольцо, нарисованное CSS и стоящее по центру заглавных букв.

## Boundaries & Constraints

**Always:** Каждая запись несёт `reason` — почему это решение. Схема строгая (`astro/zod`), ошибка
называет файл и поле. Селектор записи — последовательность простых составных (`tag`, `.class`, `#id`)
через пробел; совпадает, когда все они встречаются по порядку в пути узла Lighthouse (`node.selector`).
Запись может сузиться полем `theme` (`dark`/`light`). Новой находкой Lighthouse считается элемент
провалившегося аудита категории accessibility с весом > 0; аудит без элементов совпадает с записью без
селектора. Принятые элементы исключаются из оценки: аудит, у которого все элементы приняты, считается
пройденным, оценка категории пересчитывается по весам до `lhci assert`; исходные отчёты сохраняются
рядом в артефакте. Устаревшая запись Lighthouse считается по всем шардам сразу.

**Never:** Не трогать эталонный сайт (AD-22). Сайт не снимает записи ядра. Не исключать находки по URL и
не глушить аудит целиком без селектора, когда у него есть элементы. Не менять глобальный стиль ссылок.
Тема светлого прогона не меняет поведение сайта для посетителей (никаких query-параметров темы).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Принятая находка | color-contrast на `.site-footer__copyright span` | аудит пройден, шард зелёный | — |
| Новая находка | color-contrast на элементе без записи | шард красный | `lighthouse: <theme> <url> <audit> <selector> is not in the accepted findings` |
| Частично принятый аудит | 2 элемента, принят 1 | шард красный, называет второй | как выше |
| Аудит с весом 0 | label-content-name-mismatch | не находка | — |
| Устаревшая запись | запись не совпала ни в одном шарде | итоговый `lighthouse` зелёный | `::warning::` с записью и файлом |
| Contrast принят | пара ниже 4.5 с записью сайта | `check contrast OK`, пара названа принятой | — |
| Contrast новая | пара ниже 4.5 без записи | выход 1, как сейчас | — |
| Contrast устаревшая | запись на пару, которая проходит | OK с предупреждением | запись и файл |
| Неверный реестр | лишний ключ, нет `reason`, плохой селектор | гейт `accepted-findings` — выход 1 | файл и поле |
| Светлый прогон | шард | accessibility в `light` и `dark`, один прогон каждый | новая находка валит шард |

</frozen-after-approval>

## Code Map

- `packages/core/src/lib/accepted-findings.ts` (новый) -- схема (`schemaVersion: 1`, `findings`: union по
  `check`: `lighthouse` {`audit`, `selector?`, `theme?`, `reason`}, `contrast` {`theme`, `text`,
  `background`, `reason`}), разбор селектора, совпадение с путём узла, слияние ядра и сайта. Без IO.
- `packages/core/src/accepted-findings.yaml` (новый) -- список ядра (решение 4); `src` уже в `files`.
  Читается от `CORE_ROOT`, файл сайта — от корня сайта (`readOptionalYaml`, как `lighthouse.ts:27`).
- `packages/core/src/lib/lighthouse.ts` -- `lhciConfig` получает проход: основной (как сейчас) и
  тематический (`onlyCategories: ['accessibility']`, `numberOfRuns: 1`, `disableStorageReset`,
  `puppeteerScript`, который пишет `localStorage.theme`). Новая чистая функция фильтра LHR: находки,
  принятые элементы, пересчёт оценки (`categories.accessibility.auditRefs[].weight`).
- `packages/core/src/cli/commands/lighthouse.ts:79-97` -- `autorun` разбить на `collect` → фильтр LHR в
  `.lighthouseci` (исходники в `.lighthouseci/original/`) → `assert` → `upload`; затем по прогону на
  тему. Записать `.lighthouseci/accepted-findings.json` (какие записи совпали). Новая команда
  `lighthouse stale --reports <dir>` читает эти файлы всех шардов и печатает `::warning::`.
  `puppeteer-core` уже стоит рядом с lhci (`node_modules/.pnpm/puppeteer-core@24.43.1`), но lhci ищет
  его из своей папки или `cwd/node_modules`: проверить разрешение из упакованного ядра; путь к Chrome —
  через `chrome-launcher` (зависимость lhci).
- `.github/workflows/site.yml:428-438` -- итоговый `lighthouse` скачивает артефакты `lighthouse-*` и
  зовёт `lighthouse stale` (ставит зависимости как шард); `scripts/ci-workflows.test.ts` закрепляет.
- `packages/core/src/cli/contrast.ts`, `commands/check-contrast.ts` -- принятые пары не в `problems`,
  а в отдельной строке OK; устаревшие — предупреждение.
- Гейт `accepted-findings` (`cli/commands/check-accepted-findings.ts` по образцу
  `check-lighthouse-config.ts`), `registry.ts` `GATES`/`CONTRACTS` (writer — `owner`).
- `scripts/lib/api-surface.ts:205` -- файл сайта в схемах; `pnpm api:snapshot`, `docs/reference/site-files.md`.
- `packages/core/presets/agents-block.md` -- правило (решение 3); то же для этого репо в
  `.cursor/rules/code-style.mdc` («What the gates check»).
- `demo/accepted-findings.yaml` (новый) -- записи демо (решение 4); селекторы — по LHR из CI.
- `packages/core/src/ui/contact-form.css:4-9` -- `text-decoration: underline dotted` и отступ линии
  только в `.contact-form__subheading-copy a`.
- `packages/core/src/styles/pages/photo.css` `.photo__place-part + .photo__place-part::before` -- кольцо:
  `content: ''`, `inline-block`, рамка `currentColor` акцента, `border-radius: 50%`, центр по
  `vertical-align: calc(0.5cap - <половина высоты>)`.
- Не трогать: `site-footer.css`, `wrap-around.css`, цвета `.photo__tag` — это и есть принятые решения.
- Документация: `packages/core/docs/tooling.md` (реестр), `CHANGELOG.md` `[Unreleased]` Added,
  `epics.md` (критерий 6.20 и разбиение — 6.20f), `sprint-status.yaml` (`6-20f-accepted-findings`).

## Tasks & Acceptance

**Execution:**
- [ ] `lib/accepted-findings.ts` (+ тест) -- схема, селектор, совпадение, слияние уровней.
- [ ] `src/accepted-findings.yaml`, `demo/accepted-findings.yaml` -- начальные записи.
- [ ] `lib/lighthouse.ts`, `cli/commands/lighthouse.ts` (+ тесты) -- проходы по темам, фильтр LHR, `stale`.
- [ ] `site.yml`, `ci-workflows.test.ts` -- `lighthouse stale` в итоговом джобе.
- [ ] `contrast.ts`, `check-contrast.ts` (+ тесты) -- реестр в `check contrast`.
- [ ] гейт `accepted-findings` (+ тест), `registry.ts`, api snapshot, справочник файлов сайта.
- [ ] `agents-block.md`, `code-style.mdc` -- правило агентам.
- [ ] `contact-form.css`, `photo.css` -- две правки; визуальные эталоны `pnpm test:e2e:docker:update`.
- [ ] Документация, `CHANGELOG.md`, `epics.md`, `sprint-status.yaml`.

**Acceptance Criteria:**
- [ ] На каждую строку матрицы с ошибкой или предупреждением есть тест, который его выдаёт.
- [ ] Фильтр LHR на синтетическом отчёте: принятый аудит даёт оценку 1 и пересчитанную категорию,
      частично принятый — находку с селектором; исходный отчёт сохранён.
- [ ] Джобы Lighthouse демо в CI зелёные в обеих темах без понижения порогов `demo/lighthouse.yaml`.
- [ ] `install` ставит сайту блок `AGENTS.md` с правилом реестра.
- [ ] `pnpm check`, `pnpm build`, `pnpm demo:packed`, `pnpm test:e2e:docker` зелёные.

## Design Notes

**Пересчёт оценки, а не второй порог:** lhci не умеет исключать элементы. Переписать LHR до `assert` — единственный
способ, при котором порог accessibility, медиана и уровни ядра остаются как есть. Исходник хранится
рядом, чтобы отчёт можно было сверить.

**Тема через сохранённый выбор:** ядро уже читает `localStorage.theme` раньше настройки сайта. Пишет
его `puppeteerScript`, поэтому сайт не меняется. `disableStorageReset` оставляет кэш тёплым, поэтому
в тематическом прогоне производительность не меряется, только accessibility. Она детерминирована, так
что хватает одного прогона.

**Центр по `cap`:** `vertical-align: middle` центрирует по x-height (строчные) и для заглавных снова
низко; единица `cap` берёт высоту заглавных текущего шрифта, поэтому центр не зависит от шрифта сайта.

## Verification

**Commands:**
- `pnpm check`, `pnpm build`, `pnpm demo:packed` -- зелёные.
- `pnpm test:e2e:docker` -- эталоны фото и контактов перерисованы осознанно (дифф PNG показан владельцу).
- CI PR -- шарды Lighthouse и итоговый джоб зелёные; в логе нет `::warning::` устаревших записей демо.

Регрессии: убрать запись копирайта из списка ядра → шард красный с её селектором; убрать пунктир у
ссылки подзаголовка → link-in-text-block на `/en/contacts/` становится новой находкой (видно только в
CI). Центр разделителя проверяет только визуальный эталон: псевдоэлемент не измерить из DOM.

## Implementation Notes

## Spec Change Log

## Review Triage Log
