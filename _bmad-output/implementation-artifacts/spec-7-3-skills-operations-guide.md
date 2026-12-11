---
title: 'Гайд по эксплуатационным skills в документации ядра'
type: 'feature'
created: '2026-12-11'
status: 'done'
route: 'dispatch'
baseline_commit: '7893982675d33e2aa83d8f719b99eeda70da0763'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Как пользоваться content-ops skills ядра, описано только в `docs/RUNBOOK.md` одного сайта,
по-русски и с его частностями (WordPress-импорт, `dev:local-images`). Второй сайт получит skills через
`astrum-scena install`, но без инструкции; в документации ядра есть лишь абзац-список в
`tooling.md#skills-and-presets`.

**Approach:** Новый гайд `packages/core/docs/skills.md` на английском, без привязки к сайту, с примерами
из демо. Он описывает повседневный порядок работы (правка вручную → `/validate`, перевод, завершение),
страницу статуса переводов и по разделу на каждый поставляемый skill: назначение, когда запускать, где
skill останавливается для владельца, какие команды CLI вызывает. Тест в `pnpm check` падает, если
поставляемый skill не описан или список его команд в гайде расходится с командами реестра CLI, которые
вызывает его `SKILL.md`. Гайд меняет поставляемые файлы, поэтому история выпускает ядро `0.7.3`.

Закрывает все пять критериев истории 7.3 (`epics.md`).

Решение владельца (2026-12-11): критерии 4–5 делаются в этом запуске. `docs/RUNBOOK.md` репо сайта
(`$SITE_REPO_ROOT`, приватный, сайт ещё не на ядре) переписывается в короткий русский документ: ссылка
на гайд ядра по тегу выпуска `0.7.3` и только частности сайта. Правки в репо сайта остаются
незакоммиченными; гейтов у него нет, «не повторяет гайд» проверяет ревью.

## Boundaries & Constraints

**Always:**
- Поставляемый skill — каталог `packages/core/skills/<name>/` с `SKILL.md`; `astrum-scena-shared` —
  общие правила, отдельного раздела не получает, но гайд называет его.
- Раздел skill — `## /<name>` с четырьмя частями в одном порядке: `**Purpose.**`, `**When to run.**`,
  `**Where it stops for the owner.**`, `**Commands.**`. Команды — список `astrum-scena <command>`.
- Список команд раздела равен множеству команд реестра CLI, вызванных в файлах каталога skill; источник
  имён — реестр (`packages/core/src/cli/registry.ts`), не литералы в тесте.
- Примеры — ключи и файлы демо (`demo/src/content`, например статья `reading-the-light`); ни сайта, ни
  владельца, ни доменов (`check:identity`, `check:local-paths`).
- `tooling.md` оставляет механику `install` и резервирование имён, а перечень skills заменяет ссылкой на
  гайд; описание одного skill живёт в одном месте.
- Гайд внесён в `packages/core/docs/README.md`; ссылки поставляемых docs не выходят за пакет
  (`check:api-docs` `linkProblems`).

**Never:**
- Не менять тексты `SKILL.md` и поведение skills; расхождение гайда и skill исправляется в гайде, а
  найденная ошибка skill — запись `deferred-work.md`.
- Не описывать частности сайта: WordPress-импорт, `dev:local-images`, медиахранилище конкретного сайта.
- Не трогать эталонный сайт (`$REFERENCE_SITE_ROOT`).
- Коммиты `/ver` и `build(core)` (`0.7.3`, бейджи, раздел `UPGRADING.md` не нужен — изменение не
  ломающее) — не часть реализации; их делает владелец.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Все описаны | у каждого каталога skill раздел с четырьмя частями и верными командами | тест зелёный | N/A |
| Новый skill без раздела | каталог `skills/<x>/SKILL.md`, раздела `## /x` нет | тест падает, называя `x` | — |
| Раздел без skill | `## /x` есть, каталога нет | тест падает, называя `x` | — |
| Нет части | в разделе нет `**When to run.**` | тест падает, называя skill и часть | — |
| Команды разошлись | `SKILL.md` вызывает `astrum-scena images sync`, в разделе её нет (или лишняя) | тест падает с обеими множествами | — |
| Пустой каталог skills | чтение каталога вернуло пусто | тест падает (позитивный контроль) | — |

</frozen-after-approval>

## Code Map

- `packages/core/skills/*/SKILL.md` -- источник фактов: frontmatter `description` (назначение, явный
  вызов), чекпойнты владельца, команды. Девять skills: `add-album`, `factcheck`, `factcheck-apply`,
  `fixcontent`, `front-audit`, `process-images`, `sync-mdx`, `translate`, `validate`.
- `packages/core/skills/*/agents`, `packages/core/agents/{claude,codex}` -- агенты `/factcheck`
  (`factcheck-researcher`, `factcheck-reviewer`), `/translate` и `/factcheck-apply` (`translator`,
  `translation-reviewer`); гайд называет их в разделе skill.
- `packages/core/src/cli/registry.ts` -- реестр команд (`check content`, `images build`,
  `content translation-marker`, …); тест берёт имена отсюда. Проверить, как зарегистрирован голый
  `astrum-scena check`, и учесть его так же.
- `packages/core/docs/tooling.md:216-250` -- `## Skills and presets`: перечень skills (`:222-233`)
  заменить одной фразой со ссылкой на `skills.md`; механика install и резервирование имён остаются.
- `packages/core/docs/content.md:79-80,88,114` -- ссылки на skills вести на `skills.md`.
- `packages/core/docs/README.md` -- пункт `[Content skills](skills.md)` в `## Guides`.
- `packages/core/src/components/status/site-status.astro`,
  `packages/core/src/lib/content/translation-freshness.ts` -- страница `/status/` ядра и значения
  `Up to date` / `Outdated` / `Unverified`; гайд описывает их по этим файлам.
- `scripts/infrastructure-guide.test.ts` -- образец теста документации (`section()`, чтение docs);
  новый `scripts/skills-guide.test.ts` по тому же образцу, попадает в `pnpm check` через `test`.
- `demo/src/content` -- примеры: статьи `reading-the-light`, альбомы и фото демо.
- `$REFERENCE_SITE_ROOT/docs/RUNBOOK.md` -- только чтение: порядок работы владельца, таблица «что
  вызвать», правила статуса перевода; перенести обобщённое, частности сайта оставить.
- `$SITE_REPO_ROOT/docs/RUNBOOK.md` -- копия RUNBOOK эталона; переписать по-русски: ссылка на
  `https://github.com/picasso/astrum-scena/blob/v1.7.3/packages/core/docs/skills.md`
  (тег `v1.7.3` — версия репо выпуска ядра `0.7.3`), затем только частности сайта:
  WordPress-дамп, миграционные JSONL и `/import-wp`, `pnpm dev:local-images` и `--release`, публикация в
  его медиахранилище, язык RU/EN. Остальное репо сайта не трогать.
- `CHANGELOG.md` `[Unreleased]` -- запись о гайде и гейте; `epics.md` история 7.3 -- отметить
  выполненные критерии.

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/docs/skills.md` -- гайд: главное правило, повседневные сценарии, статус переводов,
  раздел на каждый skill с четырьмя частями -- одна инструкция для любого сайта.
- [x] `scripts/skills-guide.test.ts` -- тест матрицы: множества skills и разделов равны, части на
  месте и по порядку, команды раздела равны командам реестра из файлов skill.
- [x] `packages/core/docs/tooling.md`, `content.md`, `README.md` -- ссылки на гайд вместо перечня.
- [x] `$SITE_REPO_ROOT/docs/RUNBOOK.md` -- русские уточнения сайта со ссылкой на гайд ядра по тегу,
  без пересказа гайда; без коммита.
- [x] `CHANGELOG.md`, `_bmad-output/planning-artifacts/epics.md` -- запись и отметки критериев.

**Acceptance Criteria:**
- [x] Каждая строка матрицы покрыта тестом в `pnpm check`.
- [x] Гайд описывает все девять skills и проходит `check:identity`, `check:local-paths`,
      `check:api-docs` и markdown lint.
- [x] `docs/RUNBOOK.md` репо сайта ссылается на гайд ядра по тегу выпуска и не повторяет ни одного
      раздела гайда; эталонный сайт не изменён (`git status` в обоих).
- [x] `pnpm check` и `pnpm build` зелёные; `check:api-breaking --base origin/main` падает только на
      версии ядра (`0.7.2`), которую поднимет релиз.

## Review Triage Log

### Цикл 1 (Codex: blind, edge, verification-gap)

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|------|---------|---------|-------------|---------|
| R1 | blind, edge, vgap | Вступление обещает запись файлов только после «да», а `/factcheck` пишет реестр без отдельного «да» | low | `skills.md:9` против `skills.md:203` и `factcheck/SKILL.md:88`; правка — оговорка во вступлении | patch |
| R2 | blind | «CI прогоняет гейты до деплоя» — живая проверка картинок пропускается без секретов бакета | low | обещание в `skills.md:63` шире реального; правка — смягчить и сослаться на `infrastructure.md` | patch |
| R3 | blind | Таблица: `/validate` «publish drafts» читается как публикация альбомов и фото | low | `validate/SKILL.md:3` — только документы; правка — «draft documents» | patch |
| R4 | blind, edge | Колонка перевода — одна отметка на документ: первая устаревшая по порядку локалей; гайд пишет «каждый перевод» | low | `build-data.ts:170-182` (`find` первой `needs-review`); правка — описать выбор и `content translation-marker check` по локалям | patch |
| R5 | blind | `/status/` доступна по прямому URL (`noindex`) и показывает заголовки черновиков | low | `status.astro:30`, `site-status.astro:65`; поведение ядра намеренное, гайд должен его назвать | patch |
| R6 | blind, edge | `/validate`: подтверждение охватывает все переводы документа; `publishedAt` ставится только без даты и только в файл reference-локали | low | `validate/SKILL.md:46-49,154`; в гайде «today's `publishedAt`» без оговорок (`skills.md:119-121`) | patch |
| R7 | blind, edge | `/translate`: не сказано о выборе целевой локали и о том, что маркер уходит в `/validate`, если другие переводы не актуальны | low | `translate/SKILL.md:88-92,158` | patch |
| R8 | blind, edge | `/fixcontent`: «перевод станет `Outdated`» неверно для правки только excerpt и для перевода без маркера | low | дайджест считается по телу (`skills.md:363`), без маркера — `Unverified` | patch |
| R9 | edge | `/factcheck`: не назван исход «reduced diversity», когда хост не выбирает другую модель | low | гайд говорит о нём у `/translate` (`skills.md:404`), у `/factcheck` нет | patch |
| R10 | blind, edge | `/add-album`: не сказано, что копия в архиве — побайтовая и все копии в одном году архива | low | условие остановки неполно (`skills.md:247-250`); правка — полфразы | patch |
| R11 | blind | `/process-images`: `images colormode` не перезаписывает существующий `colorMode` | low | `process-images/SKILL.md:106-107`; гайд советует запуск после смены мастера | patch |
| R12 | blind, edge | `--recover` может и откатить активацию, а не только завершить | low | `process-images/SKILL.md:149-154` | patch |
| R13 | blind, edge, vgap | Тест читает только `.md/.yaml/.toml`, `install` копирует все файлы; каталог с именем `*.md` уронит чтение | low | `bundle.ts:78,101` копирует всё; правка — все файлы через `withFileTypes`/`isFile` | patch |
| R14 | blind, edge, vgap | Повторный `## /<name>` перезаписывает первый раздел, неполный раздел проходит | low | `guideSections` (`skills-guide.test.ts:55-62`) пишет в `Map` без проверки; правка — ошибка на повтор | patch |
| R15 | vgap | Упакованная проверка не требует `docs/skills.md` в тарболе | medium | `docsFiles` (`build-demo-from-pack.ts:341`) — только `README.md` и `reference/`; правка — все `docs/*.md` верхнего уровня | patch |
| R16 | blind, vgap | `/front-audit` называет `check pages` без префикса бина — гейт её не видит; `install`, `layout-tokens` из каталога ловушек в списке | low | `front-audit/SKILL.md:62`; правка — префикс в `SKILL.md`, а спек запрещает менять `SKILL.md`; включение команд каталогов гайд объявляет (`skills.md:292`) | defer |
| R17 | blind | Черновик без файла локали проходит гейт контента, а сборка `/status/` требует все локали | maybe-false | не проверено; решит сборка демо с черновиком без перевода; если верно — medium, поведение ядра до этой истории | defer |
| R18 | blind, edge | Сканер не видит `astrum-scena --root … <cmd>` и продолжения строки `\` | low | ни один `SKILL.md` так не пишет (`grep -rnE 'astrum-scena (--\|-[a-z])' packages/core/skills` — пусто); правка — разбор `parseArgs`, новая сложность | reject |
| R19 | edge | `astrum-scena check bogus` засчитывается как `check` | low | в поставляемых skills такой строки нет, а CLI падает на ней: `unknown command: check everything` (`run.ts:234`, `run.test.ts:62`); правка — новая ветка | reject |
| R20 | edge | Бин и слова команды в разных абзацах или файлах склеиваются | low | склейка пробелов внутри одного текста; текущие множества совпали с гайдом, ложных команд нет; правка — разбор по блокам | reject |
| R21 | edge, blind | Раздел или часть внутри огороженного примера, пустая часть проходят | low | в гайде нет огороженных блоков; пустую часть видит ревью текста; правка — разбор Markdown, новая сложность | reject |
| R22 | edge | Команда в списке с `*` не учитывается | false | Prettier нормализует маркеры списков к `-` (`format:check` в `pnpm check`) | reject |
| R23 | edge | Дубль команды в списке гайда даёт расхождение | false | дубль в гайде — дефект, падение с обоими списками — нужное поведение | reject |
| R24 | edge | `/add-album winter-coast` — не альбом демо | false | `/add-album` создаёт новый альбом, его id не может быть альбомом демо; остальные примеры — ключи демо (`snow-oak`, `aspen-light`, `reading-the-light`) | reject |
| R25 | blind | RUNBOOK сайта убирает рабочие инструкции и ссылается на тег, которого ещё нет | false | решение владельца в замороженном блоке: ссылка по тегу выпуска `0.7.3`; рабочий RUNBOOK эталона не тронут и действует до 9.3 | reject |

## Design Notes

Команды skill берутся так: для каждого имени реестра `<cmd>` skill вызывает его, если в его файлах
встречается `astrum-scena <cmd>` и за ним не идёт продолжение более длинного имени реестра
(`check` против `check content`). Раздел гайда перечисляет их строками `- \`astrum-scena <cmd>\``.

## Verification

**Commands:**
- `pnpm check` -- зелёный.
- `pnpm build` -- зелёный.
- `pnpm check:api-breaking --base origin/main` -- единственная ошибка: версия ядра не поднята.

Ломающие правки (каждая отменена сразу после прогона
`pnpm exec vitest run scripts/skills-guide.test.ts`; позитивный контроль — тест «reads a non-empty set
of shipped skills» и 9 разделов, совпавших с 9 каталогами):
- Раздел удалён: `## /fixcontent` → `## Fixcontent` в `skills.md` → падает «describes every shipped
  skill…» с `fixcontent: the guide has no section ## /fixcontent`.
- Команда выпала: удалена строка `- astrum-scena images sync` → падает с обоими множествами команд
  `process-images`.
- Часть пропала: у `/add-album` снят `**When to run.**` → падает с `add-album: the section has no part
  **When to run.**`.
- После отмены — 13 из 13 зелёные.
- Прогон субагента реализации после всех правок: `pnpm check` зелёный (241 файл, 3154 теста),
  `pnpm build` зелёный (126 страниц), `check:api-breaking --base origin/main` — единственная ошибка:
  версия ядра `0.7.2` не поднята. После этого изменён только перенос строки в `content.md`
  (Prettier и markdownlint по файлу зелёные); полный `pnpm check` не перезапускался.

После правок по ревью (цикл 1), прогон оркестратора: `pnpm check` — зелёный (241 файл, 3156 тестов),
`pnpm build` — зелёный. Ломающие правки новых проверок (каждая отменена, файлы сверены `cmp`):
- Защита от повтора раздела: `duplicates.push` выключен → падает «names a skill whose section
  repeats».
- Чтение всех файлов skill: возвращён фильтр `.md/.yaml/.toml` → падает «reads the commands of every
  file of a skill, whatever its name».
- Гайды в упакованной проверке: `docsFiles` берёт только `README.md` → падает «lists the contents
  page, every guide and every reference page» (`build-demo-from-pack.test.ts`).
- `pnpm demo:packed` и `check:api-breaking --base origin/main` после правок не перезапускались.
