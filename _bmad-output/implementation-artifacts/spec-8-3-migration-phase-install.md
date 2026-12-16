---
title: '8.3 — установка migrate-wp и import-wp только на фазу миграции'
type: 'feature'
created: '2026-12-16'
status: 'done'
baseline_commit: 'd77cac1c06c9c3107b3e38f6f5aafe20a2bccbe7'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/.cursor/rules/code-style.mdc'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-8-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** migrate-wp ставится в сайт как обычная зависимость, но ни версия пакета, ни конец фазы
миграции ничем не проверяются: skill для агента нет, `astrum-scena install` ставит только skills
ядра, в `site.yaml` нет флага закрытия, а импортёр после переезда может перезаписать правленый
`src/content` (AD-11). Миграционный код и его проверки так остаются в сайте навсегда.

**Approach:** migrate-wp поставляет skill `import-wp`, а `astrum-scena install` ставит skills не
только ядра, но и пакета расширения из зависимостей сайта — со штампом версии и проверкой
`check skills`. Флаг `migration.closed: true` в `site.yaml` превращает присутствие migrate-wp или
`import-wp` в ошибку гейта и запрещает командам migrate-wp работать. Демо проверяется в обоих
режимах.

**Решения владельца (2026-12-16):**

1. Ядро узнаёт пакет миграции по полю в его `package.json`, а не по имени: например
   `"astrum-scena": { "skills": "skills", "phase": "migration" }`. `install` обходит зависимости
   сайта и ставит skills каждого пакета с таким полем; при закрытой фазе гейт валит любой пакет с
   `phase: migration`. Имени migrate-wp в коде ядра нет, boundary-тест не ослабляется.
2. Демо проверяется в двух местах. Упакованное демо из реальных тарболов (`assertMigrateWpPacked`,
   CI `demo-site`): `install` ставит `import-wp`, гейты зелёные; после `closed: true` гейты красные,
   команда migrate-wp отказывает; после удаления пакета и skill гейты зелёные. Импорт на
   синтетическом дампе и отказ при `closed` — в тестах migrate-wp на сайте `writeMigrationSite`
   (собран из демо).
3. Спека остаётся целой (около 3000 токенов), без деления на 8.3a/8.3b; выпуск `0.8.3` — в этой
   ветке.

## Boundaries & Constraints

**Always:**

- Ядро не импортирует migrate-wp; `scripts/migrate-wp-boundary.test.ts` остаётся зелёным.
- Одна версия на сайт: версия migrate-wp в сайте равна версии ядра, штамп `import-wp` — этой же
  версии; расхождение валит гейт с понятным текстом.
- `migration.closed` — необязательное булево поле строгой `migrationSchema`, по умолчанию `false`;
  `dataDir` и `reportsDir` при закрытии остаются (данные миграции живут в репо сайта, AD-9).
- После закрытия каждая команда migrate-wp (кроме `--help`) падает до любой записи, с текстом:
  фаза закрыта, удалите пакет и `import-wp`.
- Живые данные (реестр мастеров, factcheck-ledger) читаются только кодом ядра; это сторожит
  существующий boundary-тест, в `docs/migration.md` закрытие описано по шагам.
- Текст skill и документация — по-английски (скиллы и README), `packages/core/docs/` — как сейчас.
- История меняет ядро и migrate-wp: выпуск `0.8.3` в PR истории (цепочка выпуска после ревью).

**Never:**

- Не удалять данные миграции и не трогать `src/content` при закрытии.
- Не ослаблять гейт штампа для skills ядра.
- Не добавлять новый отдельный гейт, если проверку можно встроить в `check skills` или
  `check core-version`.

## I/O & Edge-Case Matrix

| Сценарий | Вход / состояние | Ожидаемо | Ошибка |
|----------|------------------|----------|--------|
| Открытая фаза | migrate-wp в зависимостях, `closed` не задан | `install` ставит `import-wp` в оба корня skills со штампом; `check skills` зелёный | — |
| Версии разошлись | migrate-wp 0.8.2 при ядре 0.8.3 | гейт красный, называет обе версии | — |
| Закрыто, пакет стоит | `closed: true`, migrate-wp в зависимостях | гейт красный: удалить пакет | — |
| Закрыто, skill остался | `closed: true`, пакета нет, `.claude/skills/import-wp` со штампом | `check skills` красный, называет папку | — |
| Закрыто, всё убрано | пакета и skill нет | гейты зелёные | — |
| Команда после закрытия | `closed: true`, `astrum-scena-migrate-wp import` | exit 1, ни одного файла не записано | понятный текст |

</frozen-after-approval>

## Code Map

- `packages/core/src/cli/install/bundle.ts:92-133` `readCoreBundle`, `stampText`/`stamped`/
  `stampVersion` -- один бандл ядра; расширить до бандлов пакетов расширения (skills из их
  каталога, штамп их версии). Агентов и блока AGENTS.md у расширения нет.
- `packages/core/src/cli/install/site-items.ts` `siteItems`/`inspect`; `commands/install.ts`;
  `commands/check-skills.ts` -- состояния `missing/foreign/stale/current`; добавить штампованные
  папки skills, которых нет ни в одном бандле (осиротевшие после удаления пакета), и отказ при
  закрытой фазе.
- `packages/core/src/cli/commands/check-core-version.ts` `checkCoreVersion` -- место для «версия
  пакета расширения = версия ядра» и «закрыто, а пакет миграции в зависимостях».
- `packages/core/src/config/site-schema.ts:944-972` `migrationSchema` -- поле `closed`;
  `packages/core/src/migration.ts` `loadSiteSection` -- migrate-wp читает секцию через него.
- `packages/migrate-wp/src/cli/run.ts` `runCli` (~125, вокруг `spec.run`) -- одна проверка
  закрытой фазы до запуска любой команды; `src/paths.ts` `migrationPaths` уже грузит секцию.
- `packages/migrate-wp/package.json` -- `files` + `skills`, поле расширения; новый
  `packages/migrate-wp/skills/import-wp/SKILL.md` -- порядок фазы: `normalize` →
  `decisions:review/check` → `import` → переводы и errata → закрытие; только реальные команды
  `astrum-scena-migrate-wp`.
- `scripts/skills-guide.test.ts:82` `guideProblems`, `shippedSkills`, `calledCommands` (по
  `COMMANDS` ядра) -- добавить skills migrate-wp и его реестр `cli/registry.ts` `COMMANDS`;
  `packages/core/docs/skills.md` -- раздел `## /import-wp`.
- `packages/core/src/cli/install/skills-text.test.ts` -- текст `import-wp` называет только реальные
  команды и опции.
- `scripts/build-demo-from-pack.ts:209-267` `assertMigrateWpPacked`, `migrationManifest` -- сайт фазы
  миграции из тарболов; сюда открытый и закрытый режимы (решение 2).
- `packages/migrate-wp/src/__fixtures__/migration/site.ts:141` `writeMigrationSite` -- сайт из демо
  на синтетическом дампе для тестов.
- Документация: `packages/core/docs/migration.md` (закрытие фазы), `packages/migrate-wp/README.md`,
  справочник схемы `site.yaml` и CLI в `packages/core/docs/reference/`; снапшоты API
  (`pnpm api:snapshot`) — добавление поля совместимое.
- `_bmad-output/planning-artifacts/epics.md:1200-1223` -- критерии 8.3 отметить по итогу.

## Tasks & Acceptance

**Execution:**

- [x] `packages/core/src/config/site-schema.ts` -- `migration.closed` + тест схемы.
- [x] `packages/core/src/cli/install/*` -- бандлы расширений, штамп их версии, осиротевшие
  штампованные skills, отказ при закрытой фазе; тесты в `install-commands.test.ts`.
- [x] `packages/core/src/cli/commands/check-core-version.ts` -- версия пакета расширения и закрытая
  фаза; тесты.
- [x] `packages/migrate-wp/skills/import-wp/SKILL.md`, `package.json` -- skill и поле расширения.
- [x] `packages/migrate-wp/src/cli/run.ts` -- отказ при закрытой фазе; тест: `import` на сайте
  `writeMigrationSite` с `closed: true` не пишет ни одного файла.
- [x] `scripts/skills-guide.test.ts`, `skills-text.test.ts`, `packages/core/docs/skills.md` --
  `import-wp` в гайде и гейтах.
- [x] `scripts/build-demo-from-pack.ts` -- два режима (решение 2) + тест хелперов.
- [x] Документация и снапшоты по Code Map.
- [x] `epics.md`, `sprint-status.yaml` -- критерии 8.3.

**Acceptance Criteria:**

- [x] `astrum-scena install` в сайте с migrate-wp ставит `import-wp` со штампом версии;
  `check skills` и `check core-version` проверяют его и версию пакета.
- [x] При `migration.closed: true` гейт красный, пока стоит migrate-wp или `import-wp`; без них —
  зелёный, проверка версии migrate-wp не выполняется.
- [x] После закрытия команды migrate-wp падают с понятной ошибкой, `src/content` не меняется.
- [x] Живые данные не зависят от migrate-wp (boundary-тест зелёный), данные миграции остаются в
  репо, закрытие описано в `docs/migration.md`.
- [x] Демо проверено в открытом и закрытом режимах.
- [x] `import-wp` описан в `docs/skills.md`, гейт гайда его учитывает.
- [x] `pnpm check`, `pnpm build` и `pnpm demo:packed` зелёные.

## Implementation Notes

- `migration.closed` — `z.boolean().optional()`, без `.default(false)`: умолчание добавило бы
  `closed: false` в лок каждого сайта с секцией `migration:`, и `check config-lock` падал бы после
  обновления до `config resolve`. Поле не задано — фаза открыта.
- Фазу читает `isMigrationClosed(root)` (загрузчик конфига, экспорт `./migration` для migrate-wp).
  Корень без лока считается открытым: на нём и так падает `config-lock`, а команды `masters:*`,
  которые лок не читают, продолжают работать.
- Расширение — зависимость из `package.json` сайта, у установленного `package.json` которой есть
  `"astrum-scena": { "skills": "<dir>", "phase"?: "<phase>" }`; его skills штампуются его версией
  (тем же текстом штампа, что у ядра). Имя skill, занятое ядром или другим расширением, валит
  `install` и гейты. Осиротевший штампованный skill `install` только предупреждает и не удаляет,
  `check skills` на нём падает.
- Сайт фазы миграции в упакованном демо — теперь полная копия упакованного демо (а не только его
  манифест), поэтому `astrum-scena check` идёт на нём в открытой фазе, после `closed: true`, с
  удалённым пакетом и оставшимся skill и без обоих.
- Остаточные риски: `closed: true` в `site.yaml` без `config resolve` migrate-wp не видит, пока лок
  не пересобран (до тех пор падает `check config-lock`); расширение находится только среди пакетов,
  которые и объявлены в `package.json`, и лежат в `node_modules`.

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind, edge, verification-gap — у последнего находок нет).

| # | Слой | Находка | Вердикт | Обоснование | Маршрут |
|---|------|---------|---------|-------------|---------|
| 1 | blind, edge | `isMigrationClosed` при отсутствии лока считает фазу открытой — `masters:*` пишут после закрытия | low, отклонено | у сайта без лока красный `check config-lock`, а `masters:*` пишут только в каталог сверки, не в `src/content`; правка «читать `site.yaml`» нарушает инвариант «`site.yaml` читает только resolve» (`scripts/site-yaml-readers.test.ts`) — патч прохода 1 уронил этот гейт и откачен по решению владельца | reject |
| 2 | blind | `closed: true` в `site.yaml` до `config resolve` не действует — `import` ещё пишет | low, отклонено | шаг закрытия (`docs/migration.md`, `import-wp`) сразу делает `config resolve`, до него `check config-lock` в CI красный; правленые файлы импорт и так не перезаписывает (`import.ts:40`, ownership sidecar); чтение `site.yaml` в загрузчике запрещено гейтом `site-yaml-readers` — откачено по решению владельца 2026-12-16 | reject |
| 3 | blind | объявленное, но не установленное расширение пропускается (`bundle.ts`), гейты зелёные | low, отклонено | гейты сайта в CI идут после `pnpm install --frozen-lockfile` (`site.yml:102,112`), там пакет из зависимостей всегда в `node_modules`; правка добавляет ветку | reject |
| 4 | blind | `readExtensions` не смотрит `optionalDependencies` | low | `bundle.ts` берёт только `dependencies`/`devDependencies`; правка — одно поле в списке | patch |
| 5 | blind | осиротевший skill без штампа не ловится | low, отклонено | папка без штампа по контракту — собственный skill сайта (`bundle.ts`, комментарий к `stampVersion`; состояние `foreign`), снять штамп — ручная правка владельца; правка требует хранить владельца отдельно | reject |
| 6 | blind | чужой пакет с тем же именем skill «присвоит» старый `import-wp` | false | тогда папка — элемент того пакета, `inspect` сравнивает байты с его копией и даёт `stale`, `check skills` красный (`check-skills.ts`, ветка `stale`) | reject |
| 7 | blind | skill велит `import --check` до первого `import`, а без sidecar `--check` падает | medium | `import.ts:792` бросает «The import ownership sidecar is missing; run … import» | patch |
| 8 | blind | описание skill: «останавливается перед каждой записью», а `*:review` пишут пакеты ревью без вопроса | low | расхождение текста описания и `docs/skills.md` (там перечислены записи, требующие «да») — правка формулировки | patch |
| 9 | blind | skill читает `dataDir`/`reportsDir` из `site.yaml`, где их может не быть (умолчания) | low | умолчания только в `site.lock.yaml`; правка — читать резолвленный лок | patch |
| 10 | blind | `masters:map --reconciliation <dir>` без `pnpm exec astrum-scena-migrate-wp` | low | `SKILL.md:93`; заодно гайд не видит команду (`calledCommands` ищет её после имени bin) | patch |
| 11 | blind | закрытие: пока пакет стоит, `check skills` зелёный, а skill обещает «называет каждый» | false | при стоящем пакете `check core-version` называет пакет и его skills (`check-core-version.ts:109`), после удаления `check skills` — каждую папку; в сумме `astrum-scena check` называет оба | reject |

Патчи 4, 7–10 применены; патч 1–2 (чтение `site.yaml` в `isMigrationClosed`) уронил `scripts/site-yaml-readers.test.ts` и откачен по решению владельца: фаза читается только из лока.

## Verification

**Commands:**

- `pnpm check`, `pnpm build`, `pnpm demo:packed` -- expected: зелёные.

Регрессии (продемонстрировать по разу и откатить), с позитивным контролем:

- убрать отказ закрытой фазы в `runCli` → тест «import при closed» красный (файл записан);
  контроль — тот же сайт без `closed` импортирует.
- убрать поиск осиротевших skills → тест «закрыто, skill остался» зелёный вместо красного;
  контроль — в сайте теста папка `import-wp` со штампом есть.
- убрать сравнение версий расширения → тест «версии разошлись» красный; контроль — бандл
  расширения прочитан (skill установлен).
- убрать раздел `## /import-wp` → гейт гайда красный, называет skill; контроль — skills migrate-wp
  перечислены.

Наблюдалось (по разу, правка откачена): без отказа закрытой фазы в `runCli` тест «import при
closed» красный — `import` вышел с 0 и записал файлы, вторая половина того же теста (фаза снова
открыта) импортирует; без поиска осиротевших skills тест «закрыто, skill остался» красный, контроль
— тест сначала ставит штампованный `import-wp`; без сравнения версий тест «версии разошлись»
красный, контроль — тест закрытой фазы читает расширение и называет его skill; до раздела
`## /import-wp` гейт гайда красный: «import-wp: the guide has no section ## /import-wp», тест
«skills migrate-wp перечислены» зелёный. `pnpm check`, `pnpm build` и `pnpm demo:packed` — exit 0;
упакованный прогон: в открытой фазе `install` ставит `import-wp` со штампом и `check` зелёный, после
`closed: true` и `config resolve` падают `check`, `install` и `astrum-scena-migrate-wp errata:check`,
после `pnpm remove` `check` называет обе папки `import-wp`, без обоих — зелёный. После прогона
правились только формулировка `docs/migration.md` и заметки спеки (prettier и markdownlint на них
зелёные), полный прогон с тех пор не повторялся.

После ревью (проход 1): патчи 4, 7–10 и откат патча 1–2. `pnpm check` (итоговый) — красный только тайм-аутами 12 тестов в 7 файлах, которых история не касалась (load average 18 от стороннего процесса, трансформация 107 с против 28 с); эти 7 файлов отдельным прогоном — 187 тестов зелёные; остальные группы `check` зелёные. `pnpm build` — exit 0. `pnpm demo:packed` — exit 0 на коде до патчей ревью; после патчей (текст `import-wp`, `optionalDependencies`, откат загрузчика к прежнему) не перезапускался.

