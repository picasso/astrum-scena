---
title: '0.10.0 — строгие проверки сайта: live на main, формат и Markdown, пакет S3, лишние ключи site.yaml'
type: 'feature'
created: '2026-12-21'
status: 'done'
baseline_commit: '06efecfcd9bdbd00b68d1f4c8dd3be0a5abbf099'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/packages/core/docs/versions.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Тонкий сайт на ядре проверяется слабее, чем до перехода. Production выходит без живой проверки бакета, когда на `main` нет секретов R2 (BK24). Формат и Markdown сайта никто не проверяет (BK25). Сайт с бакетом узнаёт об отсутствии `@aws-sdk/client-s3` только из красного CI (BK20). `site.yaml` может держать ключи, равные умолчаниям ядра, и они молча закрепляют старое значение (BK29). Кроме того, `pnpm check` ядра падает по таймауту vitest на нагруженной машине.

**Approach:** Ломающий выпуск `0.10.0` с разделом `UPGRADING.md`. Джоб `live` на push в `main` при `deploy: true` падает без секрета. `gates` проверяет формат и Markdown сайта. Новые гейты `astrum-scena check` ловят сайт с бакетом без пакета S3 и ключи `site.yaml`, совпадающие с умолчанием. Проект vitest `core` получает свой `testTimeout`.

## Boundaries & Constraints

**Always:**
- Решение владельца (2026-12-21): состав — BK24, BK25, гейт S3 из BK20, BK29 и таймауты vitest. Выпуск ломающий: после обновления сайт может покраснеть, пока не выполнит шаги `UPGRADING.md`.
- BK24: условие ошибки то же, что у шага «Skipped jobs» (`inputs.deploy && github.event_name == 'push' && github.ref == 'refs/heads/main'`), значения передаются через `env:`, не выражением внутри `run:`. Сообщение — `::error::live: <NAME> is required to deploy` (или близкое) с именем переменной. На PR, на push в другие ветки и при `deploy: false` — notice и `available=false`, как сейчас.
- BK20: признак бакета у сайта — заданный `images.publicOrigin` (так уже считает `bucketOrigin()` в `bucket.ts`). Сайт без `publicOrigin` гейт проходит без пакета. Пакет проверяется через `loadS3Module`/`S3_PACKAGE` из `s3-client.ts`; другие модули имя пакета не называют (`optional-peer.test.ts`).
- BK29: ключ избыточен, если после его удаления из `site.yaml` эффективный конфиг (то, что пишется в `site.lock.yaml`) не меняется. Удаление, после которого схема не проходит, — не избыточность. Массив и скаляр — лист. Гейт называет путь каждого избыточного ключа и падает; демо и сайт по `init` его проходят.
- BK25: проверяются все файлы сайта, которые понимают Prettier и markdownlint, кроме `src/content`, `node_modules`, `dist` и файлов, которые пишет ядро. Конфиги — пресеты ядра (`@picasso-ai/astrum-scena/prettier`, `/markdownlint.json`). Сайт по `init` проходит без ручной настройки.
- Решение владельца (2026-12-21) по BK25, вариант A: `gates` запускает скрипты сайта `pnpm run format:check` и `pnpm run lint:md` без `--if-present`. `init` кладёт эти скрипты (и `format`), devDependencies `prettier`, `prettier-plugin-astro`, `markdownlint-cli2` и конфиги, расширяющие пресеты ядра, с игнором `src/content`. Диапазоны берутся из манифеста ядра без дублирования литералов: `prettier` и плагин — из пиров; `markdownlint-cli2` пиром ещё не объявлен и становится необязательным пиром ядра, как `@aws-sdk/client-s3`. Уже созданный сайт добавляет то же по `UPGRADING.md`. Гейта формата в `astrum-scena check` нет.
- Решение владельца (2026-12-21): спека одна, без разбиения, несмотря на размер выше 3000 токенов.
- Каждая ломающая правка — запись в `UPGRADING.md` по шаблону из пяти частей, под `[Unreleased]`; раздел `[0.10.0]` открывает выпуск (`/ver` и `build(core)`). Записи `CHANGELOG.md` — под `[Unreleased]`. Версию реализация не поднимает.
- `testTimeout` проекта `core` — 30 с, как у `scripts`.
- Тексты пакета на английском, спека и `docs/` на русском. Идентичность (AD-22) соблюдается.

**Never:**
- Запись в R2 из CI; проверка production-деплоя (BK26).
- Проверка `src/content` форматом или Markdown-линтом.
- Автоматическое удаление ключей из `site.yaml`; перевод `@aws-sdk/client-s3` в обязательные пиры или `dependencies`.
- Свои копии джобов CI в сайте; BK26–BK28.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| live, main | push в `main`, `deploy: true`, нет `R2_IMAGES_BUCKET` | красный шаг | `::error::` с `R2_IMAGES_BUCKET` |
| live, PR | `pull_request`, `deploy: true`, нет секрета | зелёный, `available=false` | `::notice::live: skipped — …` |
| live, без деплоя | push в `main`, `deploy: false`, нет секрета | зелёный, `available=false` | notice |
| live, все секреты | любое событие | `available=true` | — |
| Формат | неотформатированный `src/theme/theme.css` | красный `gates` | вывод Prettier с путём |
| Markdown | битый `README.md` сайта | красный `gates` | вывод markdownlint |
| Контент | неотформатированный `src/content/**/*.md` | зелёный | — |
| S3, бакет | `images.publicOrigin` задан, пакета нет | `check` FAIL | сообщение с `pnpm add -D @aws-sdk/client-s3` |
| S3, без бакета | `publicOrigin` не задан, пакета нет | OK | — |
| site.yaml | лист равен умолчанию (`publicPath: /media` без `publicOrigin`) | `check` FAIL | путь `images.publicPath` |
| site.yaml | лист, чьё удаление меняет lock или ломает схему | OK | — |

</frozen-after-approval>

## Code Map

- `.github/workflows/site.yml:291-344` — джоб `live`; шаг `secrets` 298-313 (цикл 306-312 с `exit 0`). `gates` 136-257: Lint (188) и Typecheck (192) с `--if-present` и `if: needs.reuse.outputs.verified != 'true'`; новые шаги формата и Markdown — рядом с ними. Выражение деплоя — шаг «Skipped jobs» (229).
- `scripts/ci-workflows.test.ts` — `runScript` (64) гоняет `run:` в `bash -e`; `it.each` секретов 612-649 (ключи env на 618) — разделить для `live`; порядок шагов `gates` 212-230; тест 199 запрещает выражения в `run:`.
- `packages/core/src/cli/registry.ts:10-28` — `GATES`; `CONTRACTS` (35+) — запись на гейт; `check` (143), `check <gate>` (184). `packages/core/src/cli/run.ts:72-108` — `GATE_RUNNERS`, `checkAll`. Образец гейта — `commands/check-config-lock.ts` (`context.err('check X FAIL: …')`, `context.out('check X OK')`). После новых гейтов — `pnpm api:snapshot`.
- `packages/core/src/cli/images/s3-client.ts` — `S3_PACKAGE` (18), `isMissingPackage` (97), `loadS3Module` (101), текст ошибки 109-112. `images/bucket.ts:55-62` — `bucketOrigin()`. Конфиг изображений — `loadImageConfig(context.root)` (`lib/images/build/config.ts`, как в `check-images-public-config.ts:21`). Тест с отсутствующим пакетом — через `importModule`, образец `images-bucket.test.ts:143`.
- `packages/core/src/config/lock.ts` — единственный читатель `site.yaml`; `resolveSiteLock(root, drafts)` (~275), `divergence()` (~120) — обход с путями, `siteConfigError` (~38). Для BK29 нужен вариант резолва от объекта в памяти, без записи файла. Умолчания — `.default()` в `site-schema.ts`; зависимые ключи (`publicPath`, `masonry` gap, `rights`, локали) правило «удалить и сравнить» покрывает само.
- `packages/core/src/cli/commands/init.ts` — `SITE_SCRIPTS` (66-73), `siteDevDependencies` (123-127, диапазон из пиров ядра), `mergeManifest` (181-215); тесты `init.test.ts`, `scripts/install-commands.test.ts`. `packages/core/templates/site/` — нет конфигов Prettier и markdownlint.
- `packages/core/presets/prettier.mjs`, `markdownlint.json`; экспорты `packages/core/package.json:45-47`; пиры 99-111 (`prettier` optional, `markdownlint-cli2` не пир). Корень репо: `prettier.config.mjs`, `.markdownlint.json`, `.prettierignore`, скрипты `format:check` (22), `lint:md` (59).
- `demo/package.json` — скрипты 8-31; CI собирает демо через `site.yml`, значит демо получает те же скрипты, что и шаблон.
- `packages/core/vitest.config.ts:16-23` — блок `test` без таймаутов; корневой `vitest.config.ts:7-8` — `scripts` с 30 с.
- `UPGRADING.md` — шаблон записей 1-37, `[Unreleased]` (39); `scripts/lib/upgrading.ts` проверяет записи.
- Тесты гейтов: `config-lock.test.ts` (временный корень, `writeSiteConfig`, `runAstrumScena(cwd, ['check', …])`).

## Tasks & Acceptance

**Execution:**
- [x] `.github/workflows/site.yml` — шаг `secrets` джоба `live` получает `DEPLOY` через `env:`; при `DEPLOY == 'true'` отсутствие переменной — `::error::` и `exit 1` — BK24.
- [x] `.github/workflows/site.yml` — шаги `Format` и `Markdown` в `gates` (`pnpm run format:check`, `pnpm run lint:md`, то же `if`, что у Lint) — BK25.
- [x] `scripts/ci-workflows.test.ts` — кейсы матрицы `live`; новые шаги `gates` в тестах порядка.
- [x] `packages/core/src/cli/commands/check-images-bucket-peer.ts` (+ тест, `registry.ts`, `run.ts`) — гейт BK20.
- [x] `packages/core/src/config/lock.ts` — резолв из объекта; `packages/core/src/cli/commands/check-config-defaults.ts` (+ тест, регистрация) — гейт BK29.
- [x] `packages/core/src/cli/commands/init.ts`, `templates/site/` — скрипты `format`, `format:check`, `lint:md`, devDependencies Prettier и markdownlint-cli2, конфиги `prettier.config.mjs`, `.markdownlint-cli2.*` / ignore-файлы с исключением `src/content`; тесты `init`.
- [x] `demo/` — проходит новые гейты и шаги (избыточные ключи `demo/site.yaml` убрать, lock не меняется).
- [x] `packages/core/vitest.config.ts` — `testTimeout: 30_000`.
- [x] `UPGRADING.md`, `CHANGELOG.md`, `packages/core/docs/` (getting-started, infrastructure, справочник CLI), `packages/core/api-snapshot` — записи и документация.
- [x] `docs/backlog/` — BK20, BK24, BK25, BK29 «в работе» со ссылкой на спеку; BK21–BK23 в «Сделано» (0.9.2, PR #25). `deferred-work.md` — `closed_by` у записей BK20/BK24/BK25 и перенос в историю.

**Acceptance Criteria:**
- [x] Строки матрицы `live` проверены тестами `scripts/ci-workflows.test.ts`.
- [x] `astrum-scena check` по умолчанию запускает оба новых гейта; `check images-bucket-peer` и `check config-defaults` доступны по отдельности и есть в API-снимке.
- [x] Сайт, созданный `init` в пустом корне, проходит `astrum-scena check`, формат и Markdown без ручной настройки (тест `init` или `scripts/install-commands.test.ts`).
- [x] Демо проходит `pnpm check`, `pnpm build`, `pnpm demo:packed`; `demo/site.lock.yaml` не изменился.
- [x] `pnpm check:upgrading` проходит; в `[Unreleased]` `UPGRADING.md` по записи на каждую ломающую правку.

## Implementation Notes

- BK29: `lock.ts` выделяет `resolveSiteConfig(root, raw, drafts)` (резолв дерева в памяти) и экспортирует `redundantSiteKeys`: лист — скаляр, массив или пустое отображение; удаление листа убирает и опустевших родителей, как удалил бы владелец; сравнивается текст lock целиком, ошибка резолва — не избыточность. У `demo/site.yaml` избыточных ключей нет — гейт проходит без правок, lock не менялся.
- BK20: гейт `images-bucket-peer` зовёт `loadS3Module(context.importS3)`; `importS3` — новая точка подмены в `CliContext` и фикстуре `runAstrumScena`, как `importPrettier`.
- BK25: игнор Prettier — шаблон `.prettierignore` (`src/content/` и `pnpm-workspace.yaml`, который пишет pnpm в своём стиле — без него сайт из `init` на упакованном ядре падал в `format:check`; `dist`, `.astro`, `.cache` уже в `.gitignore`, который Prettier 3 читает; файлы ядра — `requirePragma` пресета). Игнор markdownlint — отрицательные глобы в скрипте `lint:md` (`MARKDOWN_IGNORED` в `init.ts`): только `data/factcheck/review.md` из файлов ядра: скиллы и агенты, которые пишет `install`, проходят пресет (тест `init` линтует их вместе с остальным), поэтому `.agents/` и `.claude/` не исключены и свои скиллы сайта линтуются — свой `SKILL.md` с ошибкой валит `lint:md`. Конфиги — те, что уже пишет `install` (`prettier.config.mjs`, `.markdownlint.json`). `SITE_OPTIONAL_PEERS` в `init.ts` — диапазоны из пиров ядра; `markdownlint-cli2` `^0.23.1` — новый необязательный пир.
- Демо: скрипты `format`, `format:check`, `lint:md` и `check:<gate>` новых гейтов; `demo/.prettierignore` и `demo/.markdownlint.json` (тот же текст, что пишет `install`, чтобы `lint:md` в рабочем пространстве читал пресет). Упакованное демо и сайт из `init` в `build-demo-from-pack.ts` гоняют оба скрипта (`assertSiteFormatScripts`), `SITE_LINT_PACKAGES` получил `prettier-plugin-astro`.
- `demo/page-budget.yaml`: `article` js gzip 18861 → 18862. С `prettier-plugin-astro` среди devDependencies упакованного демо (паритет с сайтом из `init`) свежий резолв зависимостей даёт статье на 1 байт больше; проверка «один байт сверх бюджета при `tolerance: 0`» в `pnpm demo:packed` падала на этом байте (воспроизведено дважды; без плагина — легче записи). Бюджет — максимум сборок, поэтому записан новый максимум.
- Шаблон `ci.yml`: комментарий о том, что `deploy: true` без `live-checks: false` требует секреты R2.
- `packages/core/vitest.config.ts`: кроме `testTimeout` — `hookTimeout: 30_000`: при нагрузке `pnpm check` падал на хуках `afterAll`/`beforeEach` (10 с) в `index.test.ts`, `activate.test.ts`, `content-commands.test.ts`.
- Тесты: `demo-manifest.test.ts` принимает скрипты демо, равные `SITE_SCRIPTS` init; гейт BK29 получает путь `site.yaml` из `redundantSiteKeys` (`site-yaml-readers.test.ts` не пускает новые модули, называющие файл).
- `deferred-work.md`: в историю с `closed_by` ушли записи BK24, BK25, BK20 (гейт) и запись о таймаутах vitest (её закрывает `testTimeout` этой спеки).

## Spec Change Log

## Review Triage Log

Слои: Blind Hunter, Edge Case Hunter, Verification Gap — Cursor `gpt-5.6-sol-medium` (у Codex на исходе лимит, решение владельца 2026-12-21). Проход 1.

| # | Слой | Находка | Вердикт | Основание / маршрут |
|---|------|---------|---------|---------------------|
| 1 | blind | `data/factcheck/review.md` исключён из markdownlint, но не из Prettier | false | Пакет рендерится через Prettier (`packages/core/src/lib/content/factcheck-review.ts:11`), `format:check` на нём проходит. |
| 2 | blind | `lint:md` пропускает весь `.agents/**` и `.claude/**`, включая файлы сайта | medium | patch: глобы убраны, файлы `install` проходят пресет; тест `init` на собственный скилл сайта с ошибкой. |
| 3 | blind | команда `pnpm add -D …` в `UPGRADING.md` ставит последние версии, а не диапазоны пиров | low | patch: команда с диапазонами из `packages/core/package.json`. |
| 4 | blind | правка пиров без обновления `pnpm-lock.yaml` | false | `pnpm-lock.yaml` обновлён в дереве (+3 строки); из диффа ревью его исключил оркестратор. |
| 5 | blind | `redundantSiteKeys` глушит любое исключение резолва как «не избыточен» | low | reject: дефект резолвера, проявляющийся только при удалении ключа, в обычной работе не встречается; исправление добавляет разбор типов ошибок. |
| 6 | blind | избыточность считается по одному ключу; удаление всех названных вместе не проверено | maybe-false | reject: если верно, то low — нужна пара ключей, чьи умолчания зависят друг от друга так, что каждый избыточен лишь при другом; в схеме такой не найдено; решит пример такой пары. |
| 7 | blind + vgap | нет тестов на массив и пустой mapping как лист | medium | patch: `images.formats: [avif, webp]` и `viewer: {}` падают с путём; регрессия (массивы без листа) показана. |
| 8 | blind | выражение `DEPLOY` не вычисляется в тестах, только сравнивается с «Skipped jobs» | medium | patch: `it.each` вычисляет его через `evaluate` для push в main, PR, другой ветки и `deploy: false`. |
| 9 | blind | у `demo/package.json` скрипты формата без своих devDependencies | false | В рабочем пространстве пакеты объявлены в корневом `package.json`, упакованное демо ставит их через `SITE_LINT_PACKAGES` (`scripts/build-demo-from-pack.ts`). |
| 10 | blind | бюджет статьи +1 байт из-за девзависимости | medium | defer: `seen_again` у записи о дрейфе зависимостей упакованного демо в `deferred-work.md` (сборка без lockfile). |
| 11 | blind | `CHANGELOG.md` не упоминает `hookTimeout` | low | patch: запись называет оба таймаута. |
| 12 | edge | ключ с умолчанием внутри элемента массива не находится | false | Спека: «Массив и скаляр — лист» (замороженный блок, Boundaries). |
| 13 | edge | YAML-алиасы: удаление по одному пути меняет другой | low | reject: алиасов в `site.yaml` нет ни в демо, ни в шаблоне `init`; защита добавляет обход графа. |
| 14 | edge | `site.lock.yaml` меняется во время проверки | low | reject: параллельная запись lock во время `check` в обычной работе не происходит; исправление — снимок lock, новая ветка кода. |
| 15 | edge | манифесты всё ещё 0.9.2 при ломающем выпуске | false | Спека: «Версию реализация не поднимает» (Boundaries); версию ставит `/ver` и `build(core)` на выпуске. |

## Design Notes

BK29 через «удалить и сравнить», а не через дерево умолчаний: умолчаний как отдельного дерева нет (они в `.default()` схем), а часть зависит от соседних ключей. Удаление листа и повторный резолв дают ровно тот же ответ, что ручная проверка из BK29, и не требуют списка исключений. Цена — один резолв на лист; `site.yaml` — десятки листов.

## Verification

**Commands:**
- `pnpm check` -- зелёный, включая новые тесты гейтов и `ci-workflows`.
- `pnpm build` и `pnpm demo:packed` -- зелёные.
- Регрессии по правилу проекта: убрать `exit 1` из ветки `DEPLOY` — красный кейс main; гейт S3 всегда OK — красный тест с `publicOrigin`; гейт BK29 без сравнения — красный тест с `publicPath: /media`; шаг формата удалён — красный тест порядка `gates`. Команда и наблюдённый провал — в этот раздел.

**Регрессии (наблюдено 2026-12-21):**
- `exit 1` убран из ветки `DEPLOY` в `site.yml` → `pnpm exec vitest run --project scripts scripts/ci-workflows.test.ts`: 4 провала `live without a secret > fails a deploying run without <R2_*>`.
- Шаг `Format` удалён из `gates` → тот же прогон: 2 провала (порядок шагов `gates` и список пропускаемых `reuse`).
- Гейт S3 всегда OK (`publicOrigin === undefined || true`) → `check-images-bucket-peer.test.ts`: 2 провала (FAIL без пакета, `bucket: <origin>` с пакетом).
- `redundantSiteKeys` без сравнения (фильтр всегда `false`) → `check-config-defaults.test.ts`: 2 провала (`images.publicPath`, `viewer.counter`/`theme.default`).
- `leafPaths` без массивов (`Array.isArray(value) ? [] : …`) → `check-config-defaults.test.ts`: 1 провал (`names an array that repeats its default as one leaf…`, `images.formats`).
