---
title: 'Skills фактчека: служебные записи леджера, зеркало на повторе и снятие устаревших end notes'
type: 'bugfix'
created: '2026-12-04'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'ebe97f4f26bb932b4f7c8dac9eec371f0cc7cf4b'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Skill `factcheck` первым шагом запускает пишущий `content factcheck extract`, хотя
`astrum-scena-shared/safety.md` требует явного «да» владельца перед любой записью в рабочее дерево.
Skill `factcheck-apply` при повторном запуске пропускает находку, уже применённую в эталонной
локали, целиком — и переводы так и остаются без исправления, если прошлый прогон остановился между
эталоном и зеркалом. Он же выбирает только документы с принятыми находками, поэтому end note,
чьё решение сменилось на `rejected`/`deferred`, остаётся в контенте документа, где принятых end
notes больше нет.

**Approach:** Правила skills и `safety.md` согласуются со способом записи леджера (решение 1).
`factcheck-apply` получает состояние «что ещё не сделано» по каждой находке и каждой локали — и
по зеркалу перевода, и по региону end notes любого документа, где этот регион есть (решение 2), —
а не выводит его из факта правки эталона. 6.19a — последняя часть 6.19 и выпускает ядро `0.6.19`.

**Решение 1 (владелец, 2026-12-04), критерий 1:** записи в `data/factcheck/` командами ядра
(`content factcheck extract`, `merge`, `researched`, `review`) — служебные: они не трогают
`src/content` и не решают за владельца, поэтому идут без отдельного «да». `safety.md` и
`factcheck/SKILL.md` говорят это явно; чекпоинт перед записью не добавляется.

**Решение 2 (владелец, 2026-12-04), критерии 2 и 3:** состояние «что не сделано» считает новая
читающая команда ядра `astrum-scena content factcheck apply-plan [--key <k>]`: по каждому документу
и локали — фиксы в эталоне (`pending`/`applied`/`stop`), зеркало в переводах и разница региона end
notes (`add`/`replace`/`drop`/`keep`), включая документы с регионом без принятых находок.
`factcheck-apply` идёт по её выводу. Команда добавляется в снапшот CLI, она не ломающая.

**Решение 3 (владелец, 2026-12-04, после ревью):** дефект автоссылки, найденный ревью (Triage Log
№ 4), исправляется в этой истории до выпуска `0.6.19`, в отступление от Never ниже:
`editMarkdownLinkDestination` оставляет автоссылку `<raw>` только для абсолютной замены со схемой,
а путь сайта или `#` пишет как `[replacement](replacement)`.

## Boundaries & Constraints

**Always:** логика, которую можно проверить, живёт в ядре и покрыта юнит-тестами; skill — тонкий
оркестратор (`safety.md`, «Run the core's commands»). Идемпотентность по содержимому файла
сохраняется: маркеров «применено» нет. Решение владельца (`decision.status`, `reviewedByOwner`)
skills не меняют. Тексты skills — на английском.

**Never:** не менять схему леджера и формат региона end notes (`claim="<id>:<digest8>"`); не
переписывать `errata-edit.ts` сверх нужного новой команде; не добавлять пишущих команд для
`src/content`; не добавлять зависимостей.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Повтор после остановки | эталон: `raw` заменён; перевод: `raw` на месте | находка не применяется к эталону повторно; перевод отмечен «нужно зеркало» | — |
| Перевод уже исправлен | эталон и перевод с заменой | находка «применена» во всех локалях, правок нет | — |
| Ни `raw`, ни замены в эталоне | ручная правка вне skill | стоп по документу (как сейчас) | сообщение с ключом и id |
| Решение сменилось | регион с note `F1`, `F1` теперь `rejected`, других принятых нет | документ попадает в работу; note `F1` снимается во всех локалях | — |
| Note изменилась | `digest8` в регионе не совпадает с текущей рекомендацией | note заменяется | — |
| Сломанный регион | незакрытый `:::note{claim}` | стоп по документу | `detail` из `errata-edit` |

</frozen-after-approval>

## Code Map

- `packages/core/skills/factcheck/SKILL.md:33-36,80-91` — Фаза 0 и абзац о `extract`; `:55-58` —
  протокол записи леджера.
- `packages/core/skills/astrum-scena-shared/safety.md:14-17` — «Plan → confirm → implement».
- `packages/core/skills/factcheck-apply/SKILL.md:96-118` — Фаза 0 (отбор только принятых) и Фаза A
  (шаг 1 пропускает находку целиком, шаг 5 — зеркало); `:120-142` — Фазы B–D регион.
- `packages/core/src/lib/content/errata-edit.ts` — переиспользовать: `editMarkdownLinkDestination`
  (`:70`), `replaceProseLiteral` (`:148`), `parseErrataNotes` (`:500`), `managedNoteIds` (`:490`).
  Не менять форматы.
- `packages/core/src/lib/content/factcheck.ts` — `recommendationDigest` (`:215`, первые 8 hex —
  `digest8`), схема действий `fix-in-place`/`self-link-rewrite`/`end-note`/`none` (`:104-125`).
- `packages/core/src/cli/content/commands/factcheck.ts` — образец команды (`factcheckExtract`,
  `:85`); `factcheck-io.ts:29-58` — `loadFactcheckLedger`, загрузка файлов `loadDocumentFiles(root)`
  (все локали).
- `packages/core/src/cli/registry.ts:176-201` — описание подкоманд `content factcheck`;
  `packages/core/api-snapshot/cli.json:33-50` — снапшот (`pnpm api:snapshot`).
- `packages/core/src/cli/content/commands/factcheck-commands.test.ts` — образец тестов на
  временном сайте (`extracted()`, `:120`).
- `packages/core/package.json:3` — версия `0.6.18` → `0.6.19`; `UPGRADING.md:39` — `[Unreleased]`
  пуст (6.19b не ломающая), секция `0.6.19` не нужна, если 6.19a тоже не ломающая.
- `_bmad-output/planning-artifacts/epics.md:851-868` — критерии 6.19 (1–3 этой части; 4–6 закрыты
  6.19b, но не отмечены).

## Tasks & Acceptance

**Execution:**

- [x] `packages/core/src/lib/content/factcheck-apply-plan.ts` (+ test) — чистая функция: ледджер +
  тела файлов документа по локалям → план: для каждой принятой фикс-находки состояние в эталоне
  (`pending`/`applied`/`stop`) и в каждом переводе (`mirror`/`applied`/`not-reached`/`ask-form`);
  для каждого документа с принятыми end notes **или** с регионом — ожидаемый набор
  `(findingId, digest8)` и разница с регионом каждой локали (`add`/`replace`/`drop`/`keep`).
- [x] `packages/core/src/cli/content/commands/factcheck.ts`, `registry.ts` (+ test) — подкоманда
  `content factcheck apply-plan [--key <k>]`, только чтение, печать плана построчно; ненулевой
  выход только на сломанном леджере.
- [x] `packages/core/skills/factcheck-apply/SKILL.md` — Фаза 0 и Фаза A опираются на `apply-plan`;
  зеркало выполняется для каждой находки с `mirror`, даже если эталон уже исправлен; Фазы B–D
  снимают ноты `drop` во всех локалях, в том числе когда принятых не осталось (регион удаляется).
- [x] `packages/core/skills/factcheck/SKILL.md`, `astrum-scena-shared/safety.md` — правило о
  служебных записях `data/factcheck/` (решение 1).
- [x] `pnpm api:snapshot`; `CHANGELOG.md` `[Unreleased]` (`Added` команда, `Fixed` skills);
  `packages/core/package.json` → `0.6.19`; `epics.md` — отметить критерии 1–6 6.19; записи
  `deferred-work.md` трёх находок 6.7D — `closed_by` и перенос в историю; sprint-status.

**Acceptance Criteria:**

- [x] `factcheck` и `safety.md` не противоречат друг другу: запись леджера до чекпоинта либо
  разрешена правилом явно, либо не происходит.
- [x] Юнит-тест: эталон исправлен, перевод нет → `apply-plan` даёт `mirror` для перевода и не даёт
  повторной правки эталона.
- [x] Юнит-тест: регион с note, решение которой `rejected`, и ни одной принятой → документ в плане,
  note `drop` в каждой локали.
- [x] `factcheck-apply/SKILL.md` выполняет зеркало и снятие нот по плану команды, а не по факту
  правки эталона.
- [x] `pnpm check` и `pnpm build` зелёные; `packages/core/package.json` — `0.6.19`.
- [x] Юнит-тест: автоссылка, переносимая на путь сайта, становится ссылкой `[path](path)`, которая
  разбирается в тот же путь; абсолютная замена оставляет автоссылку (решение 3).

## Implementation Notes

- Чистая функция — `planFactcheckApply` (имя `factcheckApplyPlan` занято обработчиком команды, как
  `factcheckExtract`); формат строк — `formatApplyPlan` там же, чтобы его проверял юнит-тест.
- Сверх перечисленных в задаче состояний перевода два: `stop` (правка ссылки в переводе не
  размещается — несколько ссылок на `raw`) и `missing` (нет файла локали); у нот — `none` (ноты нет
  в локали и она не нужна), `missing` и `stop`. Остановка документа считается в ядре (`stops`):
  нерасставляемая правка, сломанный регион, нет файла локали при принятой end note, регион в
  документе вне леджера (без записи в леджере `drop` снял бы все ноты молча).
- Переименование, чья замена содержит `raw` (`Acme` → `Acme Corp`): `raw` ищется вне вхождений
  замены, иначе после правки находка вечно `pending`.
- Ненулевой выход команды — сломанный или отсутствующий леджер, нечитаемый документ и неизвестный
  `--key` (ни в леджере, ни в `src/content`); остановки плана — строки вывода, выход 0.
- `UPGRADING.md`: `[Unreleased]` не пуст, как предполагала карта кода, — там запись 6.19b о
  `@picasso-ai/astrum-scena/mdx`. При бампе `0.6.18` → `0.6.19` `versionBumpErrors` требует секцию
  `## [0.6.19]` и перенос в неё записей `[Unreleased]` (проверено вызовом функции против
  `origin/main`), поэтому секция открыта, как в `0.6.18`; новых записей 6.19a не добавляет.
- `packages/core/README.md` — строка о новой команде в списке команд CLI.
- Корневая версия (`/ver`, `1.6.19`) не тронута: `pnpm release:check` падает на шаге «core version»
  (`0.6.19` против `1.6.18`), пока `/ver` её не поднимет.
- Первый прогон `pnpm check`: тайм-аут 5 с теста `eslint.test.ts > astrumScenaStyle` (8 с под
  нагрузкой параллельных шагов `pnpm check`; загрузка конфига typescript-eslint), отдельно и на
  повторном полном прогоне зелёный; код теста и ESLint история не трогала.
- Флейк `packages/core/src/eslint.test.ts` («bans JSDoc, enum, interface, any and default exports
  outside tool configs»): тайм-аут 5 с дважды за сессию под нагрузкой полного `pnpm check` (8 и
  9,2 с; отдельно ~1,6 с) — холодная загрузка конфигов typescript-eslint. По решению владельца
  (2026-12-04) тесту дан тайм-аут `30_000`, как у других медленных тестов ядра.
- Решение 3: `errata-edit.ts` — константа `AUTOLINK_URI` (схема CommonMark), ветка автоссылки
  пишет инлайн-ссылку для замены без схемы и сообщает смену подписи в `labelChanges`;
  `factcheck-apply/SKILL.md` (раздел Edits) — то же правило словами; запись `deferred-work.md`
  закрыта этим спеком.
- Флейк `packages/core/src/components/content/mdx-authoring.test.ts` (тайм-аут 5 с, 14,5 с под
  нагрузкой полного `pnpm check`): каждый из четырёх тестов строит language service TypeScript по
  `tsconfig` ядра. По решению владельца (2026-12-04) им дан общий тайм-аут
  `LANGUAGE_SERVICE_TIMEOUT_MS = 30_000`; Prettier переформатировал тела тестов, логика не менялась.

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind B, edge-case E, verification-gap V; B и E перезапущены после исчерпания
лимита Codex).

| # | Находка | Вердикт | Обоснование | Маршрут |
|---|---------|---------|-------------|---------|
| 1 | B1/E6/V-other1: файлы одного ключа из разных коллекций или два файла одной локали (`.md` и `.mdx`) склеиваются | maybe-false | `loadDocumentFiles` читает их без проверки уникальности; ловит ли дубль `check content`/сборка Astro (id записи из имени) — не проверено; если правда, оценка low | отклонено (low, не проверено) |
| 2 | B2: план не печатает путь вложенного документа | low | `documents.ts:44` читает рекурсивно, но skill берёт путь `src/content/<collection>/<key>.<locale>.md(x)` — правило 6.7D; несуществующий путь даёт громкий стоп агента, а не тихую правку | отклонено (low, давнее правило пути) |
| 3 | B3: ссылка `ftp://` получает `pending` | false | `factcheck.ts:510` `isUnsafeReplacement` даёт blocking `unsafe-replacement`, а Фаза 2 `/factcheck` требует зелёный `check factcheck`, так что принятой такой находки в леджере нет | отклонено |
| 4 | B4/E1: автоссылка `<https://…>` с заменой на относительный путь превращается в `</path>` | medium | `errata-edit.ts:97-101` оборачивает любую замену в `<…>`; дефект хелпера 6.7D, а Never спеки запрещает переписывать `errata-edit.ts` сверх нужного команде | defer |
| 5 | B5/E2: замена ссылки, равная `raw`, вечно `pending` | low | реально, но исследователь не рекомендует пустую правку; исправление — новая ветка | отклонено (low) |
| 6 | B6/E3: `Acme` → `Acme Corp` в тексте с обоими вариантами удвоит `Acme Corp`; планер и правка считают по-разному | low | `replaceProseLiteral` (`errata-edit.ts:148`) заменяет все вхождения — поведение 6.7D; случай редкий, исправление — общий сопоставитель для плана и правки | отклонено (low) |
| 7 | B7/E5: цепочка правок `A→B`, `B→C` в одном прогоне | low | редкий случай; исправление — общий предпросмотр всех правок | отклонено (low) |
| 8 | B8/E12/V-other2: после ответа владельца о форме имени `ask-form` остаётся работой, а Фаза D требует `done` | medium | `factcheck-apply-plan.ts:137` видит только `raw` и замену; skill не может завершиться | patch: Фаза D принимает `ask-form`, решённый владельцем в этом прогоне |
| 9 | B9/E7: две ноты с одним `findingId` дают `keep` | low | возможна только ручная правка региона; исправление — новый guard | отклонено (low) |
| 10 | B10/E11: при разных устаревших `digest8` в локалях строка `drop` печатает один digest | low | `noteLines` (`:288`) дедуплицирует по `findingId` | patch: строки по `id:digest8` |
| 11 | B11: снятие первой ноты при копировании остальных «байт в байт» оставляет `notitle` у новой первой — заголовка нет | medium | Фазы B и D говорят хранить `keep` байт в байт, а `notitle` позиционный (`serializeNoteRegion`) | patch: текст ноты хранится, `notitle` по позиции |
| 12 | B12/E9: план предлагает ноту с многострочным `noteRu` или HTML | false | раздел Edits `factcheck-apply/SKILL.md` велит остановиться на тексте ноты с переносом, `:::` или HTML; `regenerateNoteRegion` проверяет id и digest — громкий стоп | отклонено |
| 13 | B13: документ только с нотами пропадает из плана после снятия последней, а Фаза D ждёт `done` | low | фильтр `:282` убирает документ без нот и фиксов | patch: «`done` или больше не в плане» |
| 14 | B14: пакет из одних снятий всё равно зовёт переводчика | low | Фаза C не говорит пропустить пустой пакет | patch |
| 15 | B15/E17: `.cache/factcheck/<key>-findings.json` пишется до «да», а исключение `safety.md` его не называет | medium | критерий 1 требует, чтобы правила не противоречили: Фаза 1 `factcheck` пишет этот файл | patch: исключение покрывает черновик в `.cache/factcheck/` |
| 16 | B16: `merge` сам возвращает решение в `open`, а `safety.md` говорит «decide nothing» | low | `factcheck.ts:415`: изменённая рекомендация сбрасывает решение | patch: текст называет сброс в `open` (никогда в `accepted`) |
| 17 | B17/V5: тест «writing nothing» не сверяет эталонный файл и пакет `review.md` | medium | в фикстуре эталон уже исправлен, правка эталона прошла бы тест | patch: эталон в `pending`, сверка байтов обеих локалей и отсутствия пакета |
| 18 | B18: спек не входит в дифф | false | дифф содержит `spec-6-19a-factcheck-skills.md` (новый файл) | отклонено |
| 19 | E4: переименование внутри кода или адреса ссылки | low | `replaceProseLiteral` пропускает только теги — поведение 6.7D | отклонено (low) |
| 20 | E8: те же ноты в другом порядке дают `done` | low | порядок меняет только ручная правка; skill пишет регион в порядке леджера | отклонено (low) |
| 21 | E10: регион в документе вне леджера при одном переводе — совет `extract` не поможет | low | редкий случай, документ всё равно остановлен с причиной | отклонено (low) |
| 22 | E13: skill пишет регион в отсутствующий эталон | false | без эталона `extract` не заводит документ, и план останавливает его (`not in the ledger`, `:235`) | отклонено |
| 23 | E14: ненулевой выход не только на сломанном леджере | false | расширение записано в Implementation Notes и `README.md` («fails only on a broken ledger or document and an unknown key») | отклонено |
| 24 | E15/E16: стоп по одной находке исключает весь документ, зеркало и снятие ждут | false | строка матрицы «Ни `raw`, ни замены → стоп по документу»; Фаза 0 называет ключ, id и причину | отклонено |
| 25 | V1: нет теста «эталон уже без ноты, перевод с нотой» | medium | ограничение `hasRegion` эталоном прошло бы оба теста | patch: тест CLI |
| 26 | V2: формат строк `add`/`replace`/`keep` не проверен | medium | печать `keep` вместо `replace` прошла бы тесты | patch: `formatApplyPlan` в смешанном тесте |
| 27 | V3: неразмещаемая правка в переводе не проверена как стоп документа | medium | цикл стопов переводов можно удалить без падения | patch: тест CLI |
| 4a | пересмотр № 4 по решению владельца 2026-12-04 | medium | см. № 4; владелец решил чинить до выпуска (решение 3) | patch: `errata-edit.ts` + тест; запись deferred-work закрыта |
| 28 | V4: `self-link-rewrite` не покрыт | medium | удаление из `isFix` прошло бы тесты | patch: тест CLI |

## Verification

**Commands:**

- `pnpm check` — зелёный.
- `pnpm build` — зелёный.
- `npx vitest run src/lib/content/factcheck-apply-plan.test.ts src/cli/content/commands/factcheck-commands.test.ts`
  (из `packages/core`) — зелёный.

**Доказательство проверок** (каждую поломку применить к коду продукта один раз, увидеть падение по
названной причине, откатить ровно эту правку; команду и вывод записать сюда):

- зеркало на повторе: в плане перевод проверяется только когда эталон в состоянии `pending` →
  тест «эталон исправлен, перевод нет» падает; контроль — тот же тест видит для эталона `applied`.
- снятие нот: отбор документов только по принятым end notes (без документов с регионом) → тест
  «note `rejected`, принятых нет» падает; контроль — регион в фикстуре разобран и note найдена в
  каждой локали.
- CLI: подкоманда не зарегистрирована в `registry.ts` → тест команды падает; контроль — вывод
  содержит строку плана для документа фикстуры.

**Записанные доказательства** (из `packages/core`; каждая правка откатывалась копией файла):

- Зеркало: в `planFix` перевод при эталоне не `pending` получал `applied`.
  `npx vitest run src/lib/content/factcheck-apply-plan.test.ts -t "mirror when only"` →
  `× marks the translation for the mirror when only the reference file is fixed`,
  `- "state": "mirror", + "state": "applied"`; диф — только состояние перевода, эталон в ожидании
  `applied` совпал (контроль).
- Снятие нот: `const notes = expectedNotes.length > 0 ? localeNotes : []`.
  `npx vitest run src/lib/content/factcheck-apply-plan.test.ts -t "decision became rejected"` →
  `× drops a note whose decision became rejected …`, `AssertionError: expected [] to deeply equal
  [ 'alpha' ]`; без поломки тот же тест видит `drop` в обеих локалях (регион разобран — контроль).
- CLI: запись `content factcheck apply-plan` удалена из `CONTENT_COMMANDS`. Первая попытка тест не
  уронила: диспетчер `run.ts` запускает команду по `RUNNERS`, а `--key` известен по другим командам.
  В тест добавлены проверки, зависящие от реестра (`--help` с `--key <key>`, отказ `--check` с
  выходом 2); повтор `npx vitest run src/cli/content/commands/factcheck-commands.test.ts -t "mirror
  of a fix"` → `× prints the mirror of a fix …`, `AssertionError: expected 'usage: astrum-scena …' to
  match /^ {2}content factcheck apply-plan +-…/m`; строки плана до этой проверки прошли (контроль).
- `pnpm check` — зелёный (2919 тестов; повторный прогон, см. Implementation Notes); `pnpm build` —
  зелёный; `check:api-breaking` — три строки CLI и `./mdx` `[compatible]`.

**Доказательства после ревью** (из `packages/core`; каждая поломка — одна правка, откат копией файла,
после отката оба файла тестов зелёные, 54 теста):

- Строки нот по `findingId` без `digest8` (дедупликация и поиск ячейки в `noteLines`).
  `npx vitest run src/lib/content/factcheck-apply-plan.test.ts -t "row per stale claim"` →
  `× prints a row per stale claim when locales hold different digests of a dropped note`,
  `AssertionError: expected [ 'alpha (articles): work', …(1) ] to deeply equal [ …, …(2) ]`.
- Ячейка `replace` печатается как `keep` в `noteLines`.
  `npx vitest run src/lib/content/factcheck-apply-plan.test.ts -t "adds, keeps and replaces"` →
  `× adds, keeps and replaces notes against the current recommendations`, `AssertionError` на
  строках `formatApplyPlan`.
- Регион учитывается только в эталоне (`hasRegion(localeNotes[0]!)`).
  `npx vitest run src/cli/content/commands/factcheck-commands.test.ts -t "stale note left only"` →
  `× drops a stale note left only in the translation`, `expected 'content factcheck apply-plan OK
  (0 do…' to contain 'alpha (articles): work\n  note url-go…'`.
- `stop` перевода превращён в `mirror` (`translationState`).
  `npx vitest run src/cli/content/commands/factcheck-commands.test.ts -t "holds twice"` →
  `× stops, exiting 0, on a link the translation holds twice`, `expected 'alpha (articles): work\n
  fix url-6e6…' to contain 'alpha (articles): stop\n'`.
- `self-link-rewrite` исключён из `isFix`.
  `npx vitest run src/cli/content/commands/factcheck-commands.test.ts -t "self-link rewrite"` →
  `× plans an accepted self-link rewrite onto a site path as a link fix`, `expected 'content
  factcheck apply-plan OK (0 do…' to contain '  fix url-cf84366e link en=pending ru…'`.
- Команда пишет пакет ревью (`await writeFactcheckReview(context.root, '')` после печати плана).
  `npx vitest run src/cli/content/commands/factcheck-commands.test.ts -t "pending fix and its
  mirror"` → `× prints a pending fix and its mirror, writing nothing`, `AssertionError: expected
  true to be false` (появился `data/factcheck/review.md`).

**Итоговый прогон** (после патчей ревью и тайм-аута `eslint.test.ts`): `pnpm check` — зелёный
(2924 теста, 226 файлов, все гейты; вне песочницы — тесты с временными git-репозиториями пишут в
`.git/hooks/`); `pnpm build` — зелёный (запущен до правки тайм-аута, которая трогает только тест).

**Решение 3 (автоссылка):** `npx vitest run src/lib/content/errata-edit.test.ts
src/lib/content/factcheck-apply-plan.test.ts` (из `packages/core`) — 66 passed. Регрессия: условие
`AUTOLINK_URI.test(replacement)` заменено на `true` (старое поведение) → `-t "site path"` падает:
`× turns an autolink rewritten to a site path into an inline link that still resolves`,
`AssertionError: expected { ok: true, …(2) } to deeply equal { ok: true, …(2) }`; файл восстановлен
копией (`cmp` совпал). Контроль — тот же тест разбирает результат `extractLegacyLinks` и находит
ровно `/about_us/`.

**Итоговый прогон после решения 3 и тайм-аута `mdx-authoring.test.ts`:** `pnpm check` — зелёный
(2926 тестов, 226 файлов, все гейты); `pnpm build` — зелёный после правки `errata-edit.ts`, не
перезапускался после правки тайм-аута (меняет только тест).
