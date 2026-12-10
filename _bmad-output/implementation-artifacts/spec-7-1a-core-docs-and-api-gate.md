---
title: 'Документация ядра и справочник API, генерируемый из схем'
type: 'feature'
created: '2026-12-09'
status: 'done'
route: 'dispatch'
baseline_commit: '61b414c30187804503e3c9da6a0723c128e6d9e4'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Вся документация ядра — один `packages/core/README.md` на 770 строк, одновременно
витрина npm и справочник; большая часть публичного API (поля `site.yaml`, токены, пропсы MDX,
опции команд) не описана нигде, и ничто не ловит новое имя API без описания. Три ловушки (Prettier,
`jitless`, кэш контента в dev) сайт узнаёт только по сбою (story 7.1, критерии 1, 2, 3, 4, 8).

**Approach:** Описание каждого имени API живёт рядом с кодом, который его объявляет; скрипт
`pnpm docs:reference` генерирует из этих описаний md-справочник (имя, тип, умолчание, значения,
описание). Руками пишутся только руководства, README становится короткой витриной. Гейт
`check:api-docs` в `pnpm check` падает на имени без описания и на устаревшем справочнике (решение
владельца 2026-12-09, вариант 3; сайт документации на Starlight отложен в deferred-work).

## Boundaries & Constraints

**Always:**
- Документация лежит в `packages/core/docs/` и входит в `files` пакета; README и документы
  ссылаются на неё относительно, так что у сайта в `node_modules` лежит документация его версии
  (решение владельца 2026-12-09, вариант A).
- Текст — на английском (решение владельца 2026-12-09); ничего не называет эталонный сайт (AD-22),
  примеры — из демо.
- Источник описания — одно место на поверхность: zod-схемы (`.meta({ description })`) для файлов
  сайта, пропсов MDX и конфига модулей; объявления атрибутов директив, точек замены, модулей;
  `summary` команды и одно описание на имя опции в реестре CLI; `CONSUMER_ENV` (описание вместо
  комментария); JSDoc экспорта; карта описаний токенов (точное имя или префикс `--callout-*`, каждый
  токен покрыт ровно одной записью); для ключей словаря описание — английское значение ядра.
- Обязательность описания (решение владельца 2026-12-09, вариант A): в файлах, которые пишет автор
  (`site.yaml`, frontmatter коллекций, таксономия, `featured/home.yaml`, зоны мест, словари), —
  каждое поле на любой глубине; в файлах, которые пишет ядро (lock, `src/generated/*`, `data/**`), —
  поля верхнего уровня; на остальных поверхностях — каждое имя снапшота.
- Справочник — сгенерированные файлы `packages/core/docs/reference/*.md`, закоммиченные, у каждого
  имени якорь для ссылок из руководств; гейт сравнивает их с выводом генератора.
- Руководства: что такое ядро; подключение (через `astrum-scena init` и вручную); кастомизация по
  лестнице AD-3/AD-24 (конфиг → токены → контент и словари → точки замены → черновики `site-*`);
  обновление по `UPGRADING.md` с применением цепочки пропущенных переходов по одному, с проверкой
  каждого (AD-7); политика версий; ESLint, Prettier, skills и пресеты; форма контакта; ловушки
  критерия 8.
- README: что такое ядро, установка, минимальный пример, ссылки на документацию, `UPGRADING.md` и
  политику версий; справочных разделов в нём нет.
- Правка описания не меняет классификацию API: `check:api-breaking` её не считает изменением.

**Never:**
- Не меняет поведение ядра: только описания, их поля в объявлениях и снапшоты, которые от этого
  получают `description`.
- Мелочи критерия 9 — 7.1e, инфраструктура сайта — 7.1c, проверка «с нуля» — 7.1d, сайт
  документации — deferred-work.
- Не выпускает ядро: `0.7.1` — после последней части 7.1 (`check:api-breaking` красный до него).
- Не документирует внутренние переменные `consumer-env.ts` и внутренности ядра.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Всё описано | текущий код и справочник | `check:api-docs OK` с числом имён по поверхностям | N/A |
| Новое имя без описания | поле `site.yaml`, токен или опция без описания | код 1, имя и поверхность | все недостающие разом |
| Устаревший справочник | описание изменено, `docs:reference` не запущен | код 1, файл и подсказка команды | N/A |
| Вложенное поле файла ядра | поле глубже верхнего уровня в lock | без описания проходит | N/A |
| Токен без записи карты | новый `--foo-bar` | код 1; запись, покрывающая два раза, — тоже | имя |
| Новая поверхность | в `SURFACES` добавлена поверхность без страницы | код 1 | имя поверхности |
| Справочник в README | вернулся раздел `## Commands` | код 1 | разрешённые заголовки |
| Битая ссылка | относительная ссылка или якорь `docs/` не разрешается | код 1 | файл и ссылка |

</frozen-after-approval>

## Code Map

- `scripts/lib/api-surface.ts` -- `SURFACES`, `extractSnapshot` и `extract*` дают имена; генератор и
  гейт берут имена отсюда же, не из закоммиченного json. `jsonSchema()` (308) сохраняет
  `description` из zod; `DOC_KEYWORDS` (992) уже исключает её из сравнения схем.
  `extractExports` (394) строит TS-программу — JSDoc брать `symbol.getDocumentationComment`.
- Схемы файлов сайта: карта `SITE_FILE_SCHEMAS` (найти её объявление), `src/config/*schema*.ts`,
  схемы коллекций, таксономии, словарей; `src/components/content/mdx-component-props.ts`
  (`MDX_COMPONENT_PROPS`); `module.config` в реестре модулей.
- `src/lib/blocks/directives.ts:16` `DirectiveAttribute` -- поле `description`; `extractDirectives`
  его в снапшот не берёт (снапшот директив не меняется).
- `src/cli/registry.ts` -- `CommandSpec.summary`; опции — строки-константы (`ARCHIVE_OPTION`…), одна
  форма на имя: карта описаний по имени опции; `extractCliCommands` не меняется.
- `src/consumer-env.ts` -- значения `'public'|'internal'` становятся `{ scope, description }`;
  поправить `publicEnv`, `undeclaredEnv` и `contact-readme.test.ts`.
- `src/overrides/points.ts:37` `POINTS` -- `true` → описание; токены — `extractTokens` (624),
  карта описаний рядом с ядром (`src/styles/`).
- `src/i18n/en.json` и словари модулей -- описание ключа.
- `packages/core/README.md` -- источник руководств (Installation, Site config, The lock, Modules, UI
  texts, Replacement points, ESLint, Contact form, Skills and presets, Public API, Versions, Build):
  текст переносится в `docs/`, не пишется заново.
- `scripts/contact-readme.test.ts` -- раздел `## Contact form` README → `docs/contact-form.md`.
- `scripts/check-api-breaking.ts:135,160`, `UPGRADING.md` (якорь `README.md#versions`), `AGENTS.md`
  (раздел Commits) -- ссылки на политику версий.
- `scripts/lib/upgrading.ts:242`, `packages/core/package.json` `files` -- поставка `docs`.
- Ловушки: `presets/prettier.mjs`, `src/cli/install/configs.ts`; `src/config/zod-jitless.ts:7`;
  dev-перезапуск в `src/index.ts`.
- Уже есть с остановленного прогона: `check:api-docs` в корневом `package.json`, `scripts/check.ts`,
  `scripts/check.test.ts` -- оставить, скрипт написать заново.

## Tasks & Acceptance

**Execution:**
- [x] объявления ядра (см. Code Map) -- поля описаний и сами описания по правилу обязательности.
- [x] `scripts/lib/api-docs.ts`, `scripts/docs-reference.ts` -- сбор имён с описаниями по
  поверхностям и запись `packages/core/docs/reference/*.md` (отформатированных Prettier ядра);
  корневой `package.json` -- `docs:reference`.
- [x] `scripts/check-api-docs.ts` -- описания, свежесть справочника, страница на поверхность,
  заголовки README, относительные ссылки и якоря `packages/core/docs/` и README.
- [x] `scripts/check-api-docs.test.ts` -- матрица I/O на подменённых входах.
- [x] `packages/core/docs/*.md` -- руководства (`README.md` как оглавление, `getting-started`,
  `customization`, `content`, `modules`, `tooling`, `contact-form`, `upgrading`, `versions`,
  `troubleshooting`) со ссылками на якоря справочника.
- [x] `packages/core/README.md` -- витрина.
- [x] `pnpm api:snapshot` -- снапшоты с `description`; `check:api-breaking` локально не показывает
  ни одного изменения схем из-за описаний.
- [x] `scripts/contact-readme.test.ts`, `UPGRADING.md`, `AGENTS.md`, `scripts/check-api-breaking.ts`,
  `scripts/lib/upgrading.ts`, `packages/core/package.json` -- переезд ссылок и поставка.
- [x] `CHANGELOG.md` (`[Unreleased]`) -- документация, справочник, гейт.
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- четыре записи критерия 8
  (Prettier ×2, `jitless`, заголовки `:::note`) получают `closed_by` и уходят в history.

**Acceptance Criteria:**
- [x] `check:api-docs` в `pnpm check` зелёный; удаление любого одного описания или правка без
  `docs:reference` делают его красным с этим именем или файлом.
- [x] Справочник называет каждое имя всех десяти снапшотов с описанием; в тарболе `pnpm pack` есть
  `docs/`.
- [x] Документация называет: пресет Prettier подключается только через `prettier.config.mjs`;
  `useTabs`/`endOfLine` сайта переписывают файлы, которые пишет ядро, и роняют `images-policy` и
  `layout-tokens`; `z.config({ jitless: true })` глобален для zod сайта; после правки словаря
  заголовки `:::note`/`:::links` в `.md` dev обновляет только сбросом кэша контента — подтверждено
  dev-пробой до записи (или описано так, как проба показала; пробные файлы удалены).
- [x] `pnpm check`, `pnpm build`, `pnpm lint:md` зелёные; `check:identity` не находит утечек.

## Implementation Notes

- Отклонение от Code Map: экспорты описаны блоком `//`-комментария над объявлением, а не JSDoc —
  линт репо запрещает JSDoc (`no-jsdoc`); их читает `extractExportDocs` в `scripts/lib/api-surface.ts`.
- Новые карты: `src/styles/token-descriptions.ts` (точное имя или `prefix*`), `src/entry-points.ts`
  (описание точек входа); `englishTexts()` в `i18n/dictionaries.ts` — генератор не читает локаль
  напрямую (правило линта). Описания gate-команд берутся из `CONTRACTS`.
- Справочник: 11 страниц на 10 поверхностей (`site.yaml` — своя страница).
- Пробы ловушек: пресет Prettier строкой — `Ignored unknown option`, действуют умолчания Prettier;
  `:::links` в `.md` после правки словаря остаётся старым и после полного перезапуска `astro dev`,
  обновляет его правка документа или удаление `.astro/data-store.json` (`.mdx` — сразу). Ловушка
  `useTabs`/`endOfLine` описана по свидетельству deferred-work, не пробовалась.
- Попутно: `skills/front-audit/SKILL.md` называет документацию ядра; формулировки описаний обходят
  `check:taxonomy-readers`; один якорь руководства переименован из-за denylist identity.

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind B, edge-case E, verification-gap V). Маршруты: P — patch, R — отклонено.

| # | Находка | Вердикт | Обоснование | Маршрут |
|---|---------|---------|-------------|---------|
| B1/E4/V-o3 | README ссылается на `../../UPGRADING.md` — вне пакета | medium | `packages/core/README.md:65`; `files` не может включить корень репо, а `linkProblems` разрешает ссылку по checkout | P |
| B2 | ручная настройка не создаёт `images-public.json` и дескриптор релиза | medium | `getting-started.md` «by hand» без `images public-init`; `index.ts:219` и `catalog.ts:17` читают оба файла | P |
| B3 | обновление: `check` на промежуточной версии до перезакрепления CI | medium | `upgrading.md` шаг 4 запускает `check`, а `ci.yml` перезакрепляется только в «After every upgrade»; `check-core-version.ts:67` сверяет закрепление с установленной версией | P |
| B4 | `astrum-scena layout-tokens` описан как гейт | medium | `reference/cli.md:13`; генератор срезает `check ` и находит имя в `GATES` (`api-docs.ts:392`) | P |
| B5/E3 | `--release` обещает умолчание командам, где он обязателен | medium | `images-sync.ts:19`, `images-ladder-report.ts:113` бросают без `--release`; `registry.ts:258` | P |
| B6 | `Gallery.images` — тип `object[]`, хотя есть сокращение строками | low | входная схема после preprocess; описание поля сокращения не называет; правка — текст описания | P |
| B7/E1/V-o1 | обход схем берёт первую ветку союза, поля поздних веток не проверяются | high | `api-docs.ts:221-226`: `known` → `continue` до `walk`; `action.type` показывает только `"album"` | P |
| B8/E2 | `prefixItems` не обходятся | false | все `prefixItems` снапшота — строки (`content.locales`, `menu.items[].icon`), объектов с полями в них нет | R |
| B9/V-o2 | справочник словаря меняет цитируемый текст (`Loading….`) | low | `sentence()` в `api-docs.ts:748` дописывает точку значению `en.json` | P |
| B10 | layout-токены помечены `required`, хотя тема их не объявляет | low | `reference/tokens.md:70` при вступлении «the theme defines every required»; правка — пометка в странице | P |
| B11 | новый `--cf-*` покрыт семейным описанием автоматически | false | замороженный блок разрешает запись-префикс (`--callout-*`) явно | R |
| B12/E12 | `missingPages` не сверяется с выводом генератора | low | `api-docs.ts:87` проверяет `PAGES`, не `generateReference` | P |
| B13 | отсутствующий README проходит гейт | low | `check-api-docs.ts:58` читает `?? ''` | P |
| B14/E13/V-o4 | ссылки reference-style не проверяются | low | в `packages/core/docs` и README нет определений `[x]: …` (grep пуст); правка — разбор Markdown | R |
| B15/E5 | `docs:reference` удаляет любые файлы в `reference/` | low | `docs-reference.ts:13-15` `rmSync` без проверки маркера | P |
| B16 | правка только описания классифицируется как breaking (`{}` → `{description}`, ветка `oneOf`) | medium | `acceptsAll` и `compareVariants` (`api-surface.ts`) сравнивают сырые узлы с `description`; нарушает замороженное «правка описания не меняет классификацию» | P |
| E6 | `bin` строкой ломает генератор | false | `packages/core/package.json:41` — `bin` объектом; строковой формы пакет не использует | R |
| E7 | Setext-заголовок или таб обходит проверку README | low | README пишется ATX-заголовками, Prettier их сохраняет; правка — парсер Markdown | R |
| E8 | разные маркеры ограждений кода | false | в `packages/core/docs` нет ограждений из четырёх кавычек или `~~~` (grep пуст) | R |
| E9 | некорректный `%`-escape в ссылке роняет гейт | low | громкий отказ на не встреченном вводе; правка — новые ветки | R |
| E10 | серия обратных кавычек в декларации ломает code span | false | в `reference/exports.md` нет двойных обратных кавычек (grep: 0) | R |
| E11 | описание `*` (catchall) не собирается | medium | `api-docs.ts:237-238` обходит `additionalProperties` без `fields.set` для `*`; удаление описания набора изображений гейт не замечает | P |
| E14 | умолчание обрезается до 48 символов | low | обрезка помечена `…`, полное значение пишет `config resolve` в `site.lock.yaml` сайта | R |
| V1 | код выхода гейта не проверен тестом | medium | подтверждено слоем V: без `process.exitCode = 1` гейт печатает отказ и выходит 0 | P |
| V2 | запись `docs:reference` не проверена | medium | ни один тест не запускает генератор и не читает записанные файлы | P |
| V3 | отображение умолчаний не проверено | low | удаление колонки Default проходит гейт после регенерации | P |
| V4 | упакованное демо не проверяет `docs/` в тарболе | medium | `build-demo-from-pack.ts:337` проверяет экспорты и лицензии, не документацию | P |

Правки прохода 1 (маршрут P) внесены реализатором; сверх находки B3 `config resolve` перенесён в шаг
каждого релиза (иначе `check config-lock` красный после новых умолчаний). Union-ветки и `*` записей
потребовали новых описаний `content.catalog.*` и `content.taxonomy.dimensions.*`.

## Design Notes

Страница справочника на поверхность; файлы сайта — раздел на файл (`site.yaml` можно вынести в свою
страницу). Строка таблицы — точечный путь поля (без `items` и вариантов `anyOf`), тип, умолчание,
значения enum, описание; якорь — slug пути. Пример источника и вывода:

```ts
ladder: z.array(width).meta({ description: 'Widths of the derivatives, ascending' })
```

```md
| `images.ladder` | number[] | `[480, 960, …]` | Widths of the derivatives, ascending |
```

Описания пишутся по смыслу поля, а не пересказом имени; текст README переносится туда, где поле
описано.

## Verification

**Commands:**
- `pnpm check` -- зелёный, включая `check:api-docs`.
- `pnpm build`, `pnpm lint:md` -- зелёные.

Для каждого теста гейта в итоговой Verification — регрессия (убрать описание, изменить описание без
`docs:reference`, вернуть `## Commands` в README, сломать якорь) и положительный контроль (число
проверенных имён > 0 по каждой поверхности).

**Регрессии гейта** (продемонстрированы реализатором, правки откатаны): удаление одного описания —
гейт называет поле; правка описания без `docs:reference` — называет устаревшую страницу; `## Commands`
в README — падает со списком разрешённых заголовков; битый якорь — файл и ссылка. Положительный
контроль: тест «finds every name described» требует ненулевое число имён по каждой поверхности.

**Прогон после правок ревью** (2026-12-10): `pnpm check` — зелёный, 228 файлов, 2990 тестов,
`check:api-docs OK` (exports 32, cli 55, site-files 566, mdx-components 59, directives 19, tokens 95,
i18n 60, env 12, replacement-points 2, modules 21); `pnpm build` — зелёный (124 страницы).
