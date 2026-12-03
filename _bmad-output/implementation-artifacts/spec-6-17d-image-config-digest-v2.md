---
title: 'Хеш конфига изображений `digestVersion: 2` и перезапись дескриптора без перекодирования'
type: 'feature'
created: '2026-12-03'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'c0b41bef521521b0e4e7591f1e3790f2b42e8d73'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** проекция `digestVersion: 1` включает поля, которые не меняют ни одного байта деривативов:
`publicOrigin`, `publicPath`, `archive.ignoreDirs` и константу `version: 2` прежнего файла. Смена
домена медиа или каталогов архива меняет `configDigest`, и `check:images-policy`, `check:image-files`,
`images activate` и `images check-live` объявляют релиз устаревшим, требуя перекодировать все фото.

**Approach:** `IMAGE_DIGEST_VERSION = 2`: проекция только из полей, которые читает кодирование
(`formats`, `ladder`, `rights`, `privacy`, `watermark`); остальные поля схемы — в
`IMAGE_DIGEST_EXCLUDED_FIELDS`. Смена проекции меняет хеш у всех сайтов (ломающая по AD-7), поэтому
писатель дескриптора получает режим `astrum-scena images activate --redigest`, который переписывает
`configDigest` отслеживаемого дескриптора на текущий хеш без перекодирования; `UPGRADING.md`
`[Unreleased]` описывает переход. Часть 6.17d истории 6.17 (критерий 8).

**Decision (владелец, 2026-12-03):** вариант A — `--redigest` переписывает хеш, только если хеш
дескриптора равен хешу v1 от текущего конфига; иначе отказывает и велит пересобрать релиз. Проекция
v1 остаётся в коде замороженной константой `LEGACY_V1`, которую читает только `--redigest`; её
удаляют, когда переход больше не нужен.

## Boundaries & Constraints

**Always:**
- Проекция v2 берёт значения, не форму (как v1): порядок ключей и явно записанное умолчание хеш не
  меняют; тест инварианта (каждое поле схемы — в проекции или в исключениях, без пересечения)
  остаётся и проходит с новыми списками.
- `computeConfigDigest` — единственная функция хеша; потребители не меняются.
- `--redigest` пишет только `src/generated/images-release.json` (оба поля `configDigest` — верхнее и в
  `manifest`), атомарно, под той же блокировкой кеша, что и активация; деривативы, `images-public.json`,
  кеш-релизы и леджер публикаций не трогает. Дескриптор с `active: false` переписывается так же.
- Повторный `--redigest` на актуальном дескрипторе ничего не пишет и сообщает об этом.
- Демо переходит этим же режимом: его дескриптор получает новый хеш, файлы `demo/public/media` не
  меняются, `check:image-files` и `check:images-policy` проходят без `pnpm demo:images`.
- Golden-литерал в `byte-contract.test.ts` меняется вместе с `IMAGE_DIGEST_VERSION`; шапка теста
  уже требует запись `UPGRADING.md` — она есть.
- Запись `UPGRADING.md` под `[Unreleased]`: до/после хеша, команда перехода, проверка
  (`check:images-policy`/`check:image-files` зелёные, `git diff` — только дескриптор), и что
  кеш-релизы, собранные до перехода, `images activate --release` отвергнет — их собирают заново.

**Never:**
- Не поднимать версию ядра и не открывать секцию `0.6.17` (критерий 4 — выпуск ветки в step-05).
- Не хранить `digestVersion` в дескрипторе или манифесте и не менять их схемы (`site-files.json` не
  меняется).
- Не вычислять хеш v2 нигде, кроме `computeConfigDigest`; хеш v1 — только в `--redigest`, никакой
  гейт и команда, кроме него, не принимают v1 как актуальный. Не трогать исходный сайт.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Смена домена медиа | меняется `publicOrigin` или `publicPath` | хеш прежний | N/A |
| Каталоги архива | меняется `archive.ignoreDirs` | хеш прежний | N/A |
| Поле кодирования | меняется `ladder.widths`, `formats`, `rights.*`, `privacy.deniedFields`, `watermark.*` | хеш другой | N/A |
| Golden | `CONFIG` golden-теста | новый литерал, `IMAGE_DIGEST_VERSION === 2` | N/A |
| Переход | дескриптор с хешем v1, конфиг тот же | `--redigest` пишет новый хеш в оба поля, остальные байты дескриптора те же | N/A |
| Устаревший релиз | хеш дескриптора не равен ни v1, ни v2 текущего конфига (менялось поле кодирования) | ничего не пишет; сообщение называет оба хеша и велит пересобрать релиз | код ≠ 0 |
| Уже актуален | хеш дескриптора равен текущему | ничего не пишет, код 0, сообщение «already current» | N/A |
| Нет дескриптора | файла нет | ошибка с путём дескриптора, ничего не пишет | код ≠ 0 |
| Незавершённая активация | есть журнал `.activate-*` | отказ, как у `--release` | код ≠ 0 |

</frozen-after-approval>

## Code Map

- `packages/core/src/lib/images/build/config.ts:16-95` -- `IMAGE_DIGEST_VERSION`,
  `IMAGE_DIGEST_PROJECTION` (дерево; число — константа как есть), `IMAGE_DIGEST_EXCLUDED_FIELDS`,
  `project`, `computeConfigDigest`. Сюда v2: убрать `version: 2`, `publicOrigin`, `publicPath`,
  `archive`; исключения — пути схемы `publicOrigin`, `publicPath`, `archive.ignoreDirs`. Комментарий
  над версией переписать (v2: только поля кодирования). Нынешнее дерево v1 сохранить как
  неэкспортируемую из публичного API замороженную проекцию для `--redigest` (функция
  `computeLegacyV1Digest` рядом); golden v1 `80d0daa2…` переходит в тест этой функции.
- Что читает кодирование (основание проекции): `build/engine.ts:221-273` (`formats`, `rights`,
  `privacy.deniedFields`, `rights.imageId`), `build/ladder.ts`, `build/watermark-source.ts`.
  `archive.ignoreDirs` читает только `cli/images/source-resolver.ts:324`, `publicOrigin/publicPath` —
  URL и каталог (`bucket.ts:57`, `cli/image-files.ts:49`).
- `packages/core/src/lib/images/build/config.test.ts` -- матрица хеша, тест инварианта (`:191-216` и
  обход схемы), тест `:151` «keeps the configDigest of the old file» (дескриптор демо = хеш конфига;
  после перехода демо проходит как есть — переименовать по смыслу).
- `packages/core/src/lib/images/byte-contract.test.ts` -- golden-литерал хеша; утверждение версии.
- `packages/core/src/cli/images/activate.ts` -- `withLock`, `listActivationJournals`,
  `atomicReplaceFile`, `loadReleaseDescriptor`; сюда функция `redigestRelease(root)`: перестроить
  дескриптор через `buildReleaseDescriptor({ active, manifest: { ...manifest, configDigest } })` и
  `serializeReleaseDescriptor`. Тесты — `activate.test.ts` (фикстура сайта там есть, `:38-48`).
- `packages/core/src/cli/images/commands/images-activate.ts` -- разбор флагов (`--recover`,
  `--release`); добавить `--redigest`, взаимоисключающий с ними; вывод в стиле `${NAME} ... OK`.
- `packages/core/api-snapshot/cli.json:62` -- строка `images activate --recover`; `pnpm api:snapshot`
  добавит `--redigest` (не ломающее).
- `packages/core/src/lib/images/release.ts:79-101` -- `buildReleaseDescriptor`,
  `loadReleaseDescriptor`; не менять.
- `demo/src/generated/images-release.json:3,5` -- два поля хеша; переписываются только командой.
  Запуск на демо: CLI ядра с `--site demo` (как в `pnpm`-скриптах демо, см. `demo/package.json`).
- `packages/core/src/lib/images/__fixtures__/s9-ladder-manifest.json`, `s10-…` -- хеши в фикстурах;
  сверить, сравнивает ли их что-то с `computeConfigDigest` (если нет — не трогать).
- Документы хеша: `packages/core/README.md:162` (команда activate) и `:731-736` (байтовые контракты),
  `docs/` (найти описание `configDigest`/`digestVersion` через `rg`), `CHANGELOG.md` `[Unreleased]`
  (запись **Breaking**), `UPGRADING.md` `[Unreleased]` (образец — запись `site` and `i18n`, строка 41;
  прежние переходы хеша — строки ~610-680).
- `_bmad-output/implementation-artifacts/deferred-work.md:84-87` -- запись 6.4a; закрыть
  (`closed_by`) и перенести в `deferred-work-history.md`; `epics.md` 6.17 — отметить `[x]` критерий 8.

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/src/lib/images/build/config.ts` -- проекция и исключения v2, версия 2.
- [x] `packages/core/src/lib/images/build/config.test.ts`, `byte-contract.test.ts` -- строки матрицы
  о хеше, новый golden, инвариант.
- [x] `packages/core/src/cli/images/activate.ts`, `commands/images-activate.ts` (+ тесты) --
  `--redigest` по строкам матрицы о переходе.
- [x] `demo/src/generated/images-release.json` -- переписать запуском `--redigest`, не руками.
- [x] `packages/core/api-snapshot/cli.json` -- `pnpm api:snapshot`.
- [x] `UPGRADING.md`, `CHANGELOG.md`, `packages/core/README.md`, `docs/` -- переход и новая семантика.
- [x] `deferred-work.md` → `deferred-work-history.md`, `epics.md` -- закрыть запись 6.4a, отметить
  критерий 8.

**Acceptance Criteria:**
- [x] Смена `publicOrigin`, `publicPath` или `archive.ignoreDirs` не меняет `configDigest`; смена поля
      кодирования меняет; тест инварианта перечисляет три исключённых пути.
- [x] `images activate --redigest` переводит дескриптор с хешем v1 на v2, меняя только два поля
      `configDigest`; повторный запуск ничего не пишет; дескриптор, чей хеш не равен v1 текущего
      конфига, остаётся нетронутым, команда завершается ошибкой.
- [x] Дескриптор демо переписан командой; `git diff demo/public` пуст.
- [x] `UPGRADING.md` `[Unreleased]` описывает переход с командой и проверкой.
- [x] `pnpm check`, `pnpm build`, `pnpm demo:packed` зелёные.

## Implementation Notes

## Spec Change Log

## Review Triage Log

Ревью 1 (Codex: blind-hunter — B, edge-case-hunter — E, verification-gap — V).

| # | Слои | Находка | Вердикт | Обоснование | Маршрут |
|---|---|---|---|---|---|
| 1 | B1, E3, E8 | `--redigest` принимает неканонический дескриптор: переписывает его целиком или отвечает «already current», хотя `check images-policy` его отвергает | low | Реально (`activate.ts:283-301` не сверяет `raw`), но дескриптор пишут только писатели ядра (`activate`, генератор демо) канонически, а `check-images-policy.ts:45-50` уже отвергает правку руками с подсказкой; правка — новая ветка-guard | reject |
| 2 | B2, E1 | `listActivationJournals` читает любую ошибку `readdir` как «журналов нет» | low | Код до изменения (`activate.ts:107`, им же пользуется `activateRelease`); нужен каталог с правом записи без права чтения | reject |
| 3 | B3, E7 | После `rename` `fsyncDir` нестрогий: ошибка ввода-вывода не валит команду, отчёт «OK» без барьера | low | `activate.ts:302`; у активации тот же барьер строгий (`:193`); правка — аргумент `true` | patch |
| 4 | B4, E5, E6 | Фиксированный `.activate-tmp`, не удаляется при сбое; симлинк на месте tmp | low | `atomicReplaceFile` (`activate.ts:58-68`) существовал до изменения и общий с активацией; новая логика не вводит путь | reject |
| 5 | E4 | Каталог кеша или дескриптора через симлинк вне сайта | low | `activateRelease` пишет тот же дескриптор под той же блокировкой без `assertCacheWithinRoot` — свойство до изменения, `--redigest` его не расширяет | reject |
| 6 | B5 | С v2 смена `publicOrigin` переиспользует тот же релиз; леджер дедуплицирует по `releaseId:manifestDigest` и не записывает публикацию на новый домен | low | `ledger.ts:69-70`: при v1 смена домена давала новый манифест (иной хеш), теперь — тот же ключ, запись `publicOrigin` теряется; правка — сравнение ещё и `publicOrigin` | patch |
| 7 | B6 | `check images-policy` и `check image-files` при несовпадении хеша советуют пересобрать и перекодировать, не называя `--redigest` | low | `check-images-policy.ts:53-57`, `check-image-files.ts:21-27`; после установки 0.6.17 первая подсказка ведёт к перекодированию; правка — текст подсказки | patch |
| 8 | B7, V-other | После `--redigest` `images check-derivatives` не находит кеш-релиз активного дескриптора (сравнение манифеста байт в байт), а `--release` падает на хеше v1 | low | `images-check-derivatives.ts:17-23`, `check-derivatives.ts:87`; офлайн-проверку старого релиза даёт только пересборка; `UPGRADING.md` этого не говорит | patch (документ) |
| 9 | B8, E2 | `--redigest` хеширует `site.lock.yaml`, а `UPGRADING.md` говорит о неизменном `site.yaml`; нет пути для сайта, уже сменившего домен медиа | low | Отказ при устаревшем lock — неверен: все команды изображений читают lock, дрейф ловит `check:config-lock`; но формулировка порядка и путь восстановления (вернуть значение, перевести, сменить) отсутствуют | patch (документ) |
| 10 | B9, B10 | `UPGRADING.md` не уточняет, что `check image-files` проверяет только сайт со своими файлами (внешний — `images check-live`), и опускает публикацию при пересборке | low | `check-image-files.ts:8-11` пропускает внешний источник; шаг «пересобрать» без публикации деривативов оставит URL без объектов | patch (документ) |
| 11 | B11, V3 | Тест повторного запуска пройдёт, если команда перезапишет файл теми же байтами | low | `activate.test.ts:228-232,278-281` сравнивают только байты; проверка «ничего не пишет» не видит перезапись | patch |
| 12 | B12, V1 | Нет golden v1 для конфига с `publicOrigin`, полученного прежней реализацией; удаление `publicOrigin` из `LEGACY_V1` не заметят | low | Golden v1 (`byte-contract.test.ts:135`) с `publicPath`; тесты перехода считают v1 той же функцией | patch |
| 13 | V2 | Нет теста, что `--redigest` отказывает при занятой блокировке кеша | low | Тесты проверяют журнал, но не `withLock` (`activate.ts:270`) | patch |
| 14 | V4 | Взаимоисключение режимов проверено только для `--redigest --release` | low | `activate.test.ts:297-307`; пары с `--recover` не диспатчатся в тестах | patch |
| 15 | V5 | Нет проверки, что кеш-манифест с хешем v1 остаётся нетронутым | low | Фикстура (`activate.test.ts:51,88`) держит кеш-манифест уже с текущим хешем; инвариант спеки «кеш-релизы не трогает» не охраняется | patch |
| 16 | B13 | Спека называет запуск на демо `--site demo`, CLI принимает `--root` | low | Правка — редактирование спеки этой сборки | reject |
| 17 | B14 | Хвост спеки с лишними тегами | low | Правка — редактирование спеки; теги удалены как очистка артефакта записи | reject |
| 18 | E10 | Задача называет `docs/`, но изменений там нет | false | В `docs/` хеш упоминает только `adr/0004-split-deploy-images-r2.md:114` как поле дескриптора, без проекции — описывать нечего |  reject |

## Design Notes

`rights.webStatement` и `rights.source` по умолчанию выводятся из `origin` сайта (6.4d) и вшиваются в
метаданные деривативов, поэтому смена домена самого сайта по-прежнему меняет хеш — это правильно:
меняются байты. «Смена домена» критерия — домен медиа (`publicOrigin`/`publicPath`).

Только дескриптор: кеш-релизы игнорируются git и пересобираются, а их манифест связан с леджером
публикаций через `manifestDigest`; переписывать их ради старого релиза не стоит.

## Verification

**Commands:**
- `pnpm check`, `pnpm build`, `pnpm demo:packed` -- зелёные.
- `pnpm check:image-files`, `check:images-policy` на демо -- зелёные после `--redigest`, до него —
  красные с `configDigest`.

**Регрессии для демонстрации (поломка → красный → откат):**
- Вернуть `publicOrigin` в проекцию → тест «смена домена медиа» красный. Позитивный контроль: тест
  «поле кодирования» видит смену хеша.
- `--redigest` пишет хеш только в верхнее поле → тест перехода красный (поле в `manifest` старое).
  Позитивный контроль: дескриптор после команды разобран `loadReleaseDescriptor` и его хеш равен
  `computeConfigDigest`.
- Убрать сверку с хешем v1 в `--redigest` → тест «устаревший релиз» красный (файл переписан).
  Позитивный контроль: тест перехода с хешем v1 пишет файл.
- Убрать проверку «уже актуален» → тест повторного запуска красный (файл переписан, mtime/вывод).
  Позитивный контроль: первый запуск пишет файл.

**Результат (2026-12-03):** исполнитель показал поломки: `publicPath` в проекции → тест домена красный;
без сверки с v1 → оба теста «другой конфиг» красные; без проверки «уже актуален» → оба теста повтора
красные; без `publicOrigin` в `LEGACY_V1` → golden v1 внешнего источника красный; файлы возвращены.
Поломка «только верхнее поле» не показана: тест перехода сравнивает весь файл и поле в `manifest`.
На демо до `--redigest` `check images-policy` и `check image-files` красные с `configDigest`, после —
зелёные. После правок ревью: `pnpm check` (2851 тест), `pnpm build`, `pnpm demo:packed` — код 0.
