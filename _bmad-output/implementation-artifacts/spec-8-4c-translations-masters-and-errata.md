---
title: '8.4c — переводы, мастера и errata'
type: 'bugfix'
created: '2026-12-17'
status: 'done'
baseline_commit: '6697ac7179c4e3ce86d745c63ee03a3f04d7985e'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/.cursor/rules/code-style.mdc'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-8-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** пять последних находок ретро эпика 8 и импортёра 8.1c. `masters:match --tracked-output`
перезапишет любой путь, включая реестр мастеров, — инвариант «живые данные не зависят от migrate-wp»
держится на комментарии (S5). `masters:match` ставит `auto-matched` по совпадению имени, даже когда
имя совпало у двух мастеров. `translations:review` отказывается рендерить пакет при протухшем
`sourceDigest`, поэтому после RU-правки владелец не видит старый EN рядом с новым RU. ADR-0011
отправляет errata-петлю в `/translate` и `/fixcontent`, а они правят `src/content` и не знают ни
`errata.yaml`, ни `import-translations.yaml`. Комментарий ESLint говорит, что код migrate-wp называет
локали, а `site-literals.test.ts` это уже запрещает (A4).

**Approach:** `masters:match` отказывается до любой записи, если `--tracked-output` — реестр мастеров
сайта (путь — константа ядра). Совпадение имени у двух и более мастеров снимает правило имени и даёт
`review`. Протухший digest в отчёте сверки переводов отделён от остальных ошибок: `translations:review`
рендерит пакет с меткой `stale` и предупреждением, а `translations:check` и `import` падают на нём
как раньше. Errata-петля — процедура скилла `import-wp` (фаза 4): ADR-0011 и документация называют
его, а скиллы ядра остаются про `src/content`. В ESLint для кода migrate-wp включаются запреты
локалей ядра — с теми же исключениями, что у `site-literals.test.ts`, — и комментарий говорит это.

**Решение владельца (2026-12-17):** в errata-петле EN-перевод переделывает владелец (или агент по его
просьбе) прямо в `import-translations.yaml`; скилл `import-wp` только ведёт петлю: правка RU в
корпусе с согласия владельца, запись в `errata.yaml` и `errata:check`, протухшие ключи и пакет
`translations:review`, после исправленного EN — `translations:refresh-digest --key`, затем
`translations:check` и `import --check`. Агентов перевода скилл не запускает.

## Boundaries & Constraints

**Always:**

- Ядро меняется только экспортом `MASTERS_REGISTRY_PATH` из `@picasso-ai/astrum-scena/migration`
  (снимок API ядра обновляется); migrate-wp берёт путь оттуда, литерала пути в коде пакета нет.
- Отказ `--tracked-output` срабатывает до записи чего-либо (каталог `master-matching` тоже не
  пишется), называет реестр и опцию; путь сравнивается после `path.resolve`, а при существующих
  файлах — по `dev`+`ino` (симлинк, регистр букв на macOS).
- Ожидаемые значения в тестах — из фикстур и констант, не литералами.
- Сообщения CLI — по-английски; документация в `docs/` — по-русски.
- Скиллы ядра `/translate` и `/fixcontent` не упоминают migrate-wp, JSONL и `errata.yaml`: ядро не
  знает пакет миграции (AD-9).
- Выпуск ядра и migrate-wp `0.8.4` — после закрытия 8.4c, отдельно (`/ver` + `build(core)`); версии
  здесь не меняются.

**Never:**

- Не трогать R9–R12 и записи `deferred-work.md` с `target: triage`/`epic 9`.
- Не добавлять гейт в `scripts/`: охрана — тесты migrate-wp и правило ESLint в `pnpm check`.
- Не ослаблять `translations:check` и `import`: протухший digest по-прежнему их роняет.
- Не включать запреты локалей для тестов и `__fixtures__` migrate-wp.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Трек в реестр | `--tracked-output data/images/masters.jsonl` (или `./data/../data/images/…`, симлинк на него) | ненулевой выход, реестр байт-в-байт прежний, `master-matching/` не создан | сообщение называет реестр и `--tracked-output` |
| Трек в другой файл | `--tracked-output tmp/proposal.jsonl` | файл записан, как раньше | — |
| Два имени | два мастера с `nameScore === 1` для одного фото (`IMG_1.jpg`, `img-1.JPEG`) | `review`, не `auto-matched` | — |
| Одно имя | один мастер с `nameScore === 1` | `auto-matched`, как раньше | — |
| Протухший digest | RU-тело изменено после перевода | `translations:review` пишет пакет с `⚠️ stale` и предупреждением в выводе; `translations:check` и `import` падают, называя ключ | — |
| Другая ошибка сверки | лишний ключ, без owner provenance | `translations:review` отказывается, как раньше | текст прежний |

</frozen-after-approval>

## Code Map

Пути migrate-wp — от `packages/migrate-wp/src`.

- `cli/commands/masters.ts:17-27` `mastersMatch` — место отказа (в контексте есть `root` с 8.4b);
  `masters/match.ts:491-494` пишет трек; комментарий `:8-11` («Neither writes the master registry»)
  станет правдой кода. `cli/registry.ts:127` `OPTION_DESCRIPTIONS['--tracked-output']` — текст уже
  говорит «never the master registry», сделать его «refused»; снимок `api-snapshot/cli.json` и
  `packages/core/docs/reference/migrate-wp-cli.md` пересобираются.
- Ядро: `packages/core/src/lib/images/masters-registry.ts:16` `MASTERS_REGISTRY_PATH`; экспорт рядом
  с `loadMastersRegistry` в `packages/core/src/migration.ts:39-44`; `pnpm api:snapshot` обновляет
  `packages/core/api-snapshot/exports.json`.
- `masters/match.ts:117-131` `classifyCandidates`, `:139-151` `matchPhoto` (кандидаты срезаются до
  трёх после сортировки — считать совпадения имени по всем мастерам до среза и передать признак в
  `classifyCandidates`); `wordpress/image-match.ts:21-57` `normalizeImageStem`/`filenameSimilarity`.
  Тесты — `masters/match.test.ts:20-40`.
- `translations.ts:434-437` `TranslationReport` (+ поле `stale`), `:498-502` сообщение о протухшем
  digest; потребители `errors`: `cli/commands/translations.ts:57-62` (review), `:73-77` (check),
  `import-modes.ts:254-266`. Метка в пакете уже есть: `translation-review.ts:47-51`. Тесты —
  `translations.test.ts`, `cli/commands/translations.test.ts`.
- Errata-петля: `docs/adr/0011-legacy-corpus-errata.md` шаг 3 и абзац «Вся петля инкапсулирована в
  скилле `/fixcontent`» (`:75-78`), последствия `:114`; `skills/import-wp/SKILL.md` фаза 4 (`:113-125`);
  `docs/08-content-model.md:278-313` — устаревшие пути и команды эталона (`migration/lib/errata.ts`,
  `pnpm content:*`) заменить на `<migration.dataDir>` и команды `astrum-scena-migrate-wp`;
  `packages/core/docs/migration.md:123-128` шаг «Translate and correct»; README migrate-wp,
  разделы `import-translations.yaml` и `errata.yaml`. Скиллы ядра не меняются.
- `eslint.config.mjs:312-320` блок migrate-wp; `localeLiterals` `:52-67`; `site-literals.test.ts:6-17`
  (исключает `*.test.ts` и `__fixtures__`). Единственное нарушение в коде — ключ `ru:` таблицы
  письменностей `language.ts:55-74`, общее знание языков: исключить файл, как `LOCALE_DECLARATIONS`
  ядра.

## Tasks & Acceptance

**Execution:**

- [x] `packages/core/src/migration.ts`, `packages/core/api-snapshot/exports.json` -- экспорт
  `MASTERS_REGISTRY_PATH` -- один источник пути реестра.
- [x] `cli/commands/masters.ts`, `cli/registry.ts`, снимок CLI и справочник + `cli/commands/masters.test.ts`
  -- отказ `--tracked-output` в реестр (прямой путь, путь с `..`, симлинк) -- S5.
- [x] `masters/match.ts` + `masters/match.test.ts` -- совпадение имени у двух мастеров даёт `review`
  (юнит `classifyCandidates` и `matchPhoto` с двумя мастерами) -- deferred 8.1c.
- [x] `translations.ts`, `cli/commands/translations.ts`, `import-modes.ts` + тесты -- `stale` отдельно
  от `errors`; review рендерит и предупреждает; check и import падают -- deferred 8.1c.
- [x] `eslint.config.mjs` -- запреты локалей для кода migrate-wp кроме тестов, фикстур и
  `language.ts`; комментарий повторяет правило `site-literals.test.ts` -- A4.
- [x] ADR-0011, `skills/import-wp/SKILL.md`, `docs/08-content-model.md`, `packages/core/docs/migration.md`,
  README migrate-wp -- errata-петля в `import-wp`, перевод пишет владелец -- deferred 8.1c.
- [x] `CHANGELOG.md` `[Unreleased]` (одна запись `Fixed`), `epics.md` (галочки 8.4), `deferred-work.md`
  (три записи 8.1c с `target: story 8-4` → `closed_by`) -- учёт.

**Acceptance Criteria:**

- [x] `masters:match` с `--tracked-output`, указывающим на реестр мастеров сайта любым путём,
  завершается ошибкой до записи, реестр не меняется; тест это проверяет.
- [x] `masters:match` не ставит `auto-matched`, если имя совпало у двух мастеров; тест это проверяет.
- [x] `translations:review` рендерит пакет при протухшем `sourceDigest` с меткой `stale`, а
  `translations:check` и `import` на нём падают; тесты это проверяют.
- [x] ADR-0011, скилл `import-wp` и документация описывают одну errata-петлю с `errata.yaml` и
  `import-translations.yaml`; ни один текст не отправляет её в `/translate` или `/fixcontent`.
- [x] ESLint запрещает литералы локалей в коде migrate-wp там же, где `site-literals.test.ts`, и
  комментарий это говорит.
- [x] `pnpm check`, `pnpm build` и `pnpm demo:packed` зелёные.

## Implementation Notes

- Отказ `--tracked-output` сравнивает путь после `path.resolve` с `<root>/MASTERS_REGISTRY_PATH`, а при
  существующих файлах — `dev`+`ino` через `stat` (симлинк, регистр букв). Если реестра ещё нет,
  отказ срабатывает только на совпадение путей.
- Неоднозначное имя (`nameScore === 1` у двух и более мастеров среди всех, до среза до трёх) даёт
  `review` безусловно, даже если визуальное правило дало бы `auto-matched`.
- `TranslationReport.stale` отдельно от `errors`; `translationFailures(report)` — объединение для
  `translations:check` и `import`. Предупреждение review идёт в stderr (`WARN`), код выхода 0.
- В `docs/08-content-model.md` и ADR-0011 оговорка о digest приведена к ADR: sha256 RU-тела без
  `title` и `excerpt`. `packages/core/docs/skills.md` (раздел `/import-wp`) тоже называет петлю.
- Регрессии для демонстрации прогнаны (каждая — красный тест, затем откат): отказ, имя, review, import,
  ESLint (`'ru'` в `paths.ts` — ошибка, `language.ts` проходит).

## Spec Change Log

## Review Triage Log

Ревью Codex, итерация 0: blind, edge-case, verification-gap.

| Находка | Слои | Вердикт | Доказательство | Маршрут |
|---|---|---|---|---|
| Реестра ещё нет, `--tracked-output` через симлинк на родительский каталог: оба `stat` падают, строки путей разные, `matchMasters` создаёт реестр | blind, edge, vgap | medium | `masters.ts:32-36` сравнивает `path.resolve` и `dev`+`ino`, оба промахиваются; критерий и README обещают отказ «by any path or symlink» | patch |
| Фаза 4 `import-wp`: digest обновляется до просмотра исправленного перевода, правка агента в записи со статусом `approved` проходит гейт без просмотра | blind | medium | `SKILL.md:130-136`: шаг 5 запускает `refresh-digest` раньше `translations:review`; `review.status` правкой текста не сбрасывается | patch |
| Правка `title`/`excerpt` не даёт протухшего ключа, и петля не называет перевод к переделке | blind | low | `sanitizedSourceDigest` хеширует только RU-тело (ADR-0011, оговорка); шаг 3 скилла ищет переводы только по протухшим ключам | patch (одна фраза в скилле) |
| Комментарий «picks none of them» неверен: для `review` предлагается первый кандидат | blind | low | `acceptedCandidate` (`match.ts`) возвращает `candidates[0]` для `review`; он попадает в предложенную карту и трек | patch (комментарий) |

## Verification

**Commands:**

- `pnpm --filter @picasso-ai/astrum-scena-migrate-wp test` -- новые тесты зелёные.
- `pnpm check` -- зелёный, включая ESLint, снимки API и `check:sprint-status`/`check:deferred-work`.
- `pnpm build`, `pnpm demo:packed` -- зелёные.

**Регрессии для демонстрации (сломать → красный → откатить):**

- убрать отказ в `mastersMatch` → тест реестра красный (реестр перезаписан); позитивный контроль —
  трек в другой файл записан.
- вернуть `first.nameScore === 1` без признака неоднозначности → тест двух имён красный
  (`auto-matched`); контроль — одно имя даёт `auto-matched`.
- вернуть отказ review на `stale` → тест review красный; контроль — пакет содержит метку `stale` для
  ключа фикстуры.
- вернуть в `errors` только `errors` в `import-modes` (без `stale`) → тест импорта на протухшем
  digest красный.
- добавить `'ru'` в код migrate-wp вне `language.ts` → `pnpm lint` красный; контроль — `language.ts`
  проходит.

**Прогоны:**

- `pnpm check` после патчей ревью — exit 0, 288 файлов, 3751 тест (до патчей — exit 0, 3750; у
  исполнителя два прогона падали на таймаутах ядра под нагрузкой машины, отдельно файлы зелёные).
- `pnpm build`, `pnpm demo:packed` — зелёные у исполнителя до патчей ревью; после патчей (только
  `masters.ts` и тексты) не перезапускались.
- Регрессия патча симлинка: со старым сравнением путей новый тест красный, затем откат.
