---
title: 'Файлы, которые пишет ядро, и форматтер сайта'
type: 'bugfix'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'dd1becf1d55caec620f39a4ae5c0ae07209c7e4b'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `prettier --write .` сайта на пресете ядра переписывает `site.lock.yaml` (кавычки),
`src/generated/images-public.json` (массивы) и установленные skills и агентов (пустая строка после
штампа), после чего падают гейты `config-lock`, `images-public-config` и `skills`; репо ядра прячет это
корневым `.prettierignore`, которого у сайта нет (находка пробной сборки 6.8).

**Approach:** решение владельца (2026-11-30): защита — в пресете Prettier ядра. `astrumScenaPrettier`
получает `overrides`: `requirePragma: true` для `site.lock.yaml`, `pnpm-lock.yaml` и путей skills и агентов
ядра (по именам из пакета), парсер `json-stringify` для `src/generated/images-public.json` (печатает файл
ровно как писатель). Байты файлов, писатели, гейты и `install` не меняются; не ломающее, раздела
`UPGRADING.md` нет. Доказательство — шаг упакованного демо в CI.

## Boundaries & Constraints

**Always:** `prettier --write .` сайта на пресете не меняет байтов файлов, которые пишут команды ядра;
доказательство идёт в CI (`pnpm demo:packed`); файлы, которые писатель уже выдаёт в форме пресета (отчёт
factcheck, токены раскладки, дескриптор релиза, блок `AGENTS.md`), остаются под Prettier сайта; свои skills
сайта Prettier форматирует.

**Never:** не менять писателей, гейты и `install`; не вызывать Prettier из писателей (`prettier` —
необязательный peer); переписчик маркера перевода и многострочный JSX `.mdx` (заметка 6.12) — вне истории.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Чистый сайт | после `install`, `config resolve`, `images public-init`, `content factcheck review` | `prettier --check .` проходит, `--write .` ничего не меняет, `astrum-scena check` OK | N/A |
| Свой skill сайта | `.claude/skills/my-skill/SKILL.md` неотформатирован | Prettier его форматирует | N/A |
| Сайт без пресета | свой `prettier.config.*` без пресета | защиты нет, `install` уже предупреждает | N/A |

</frozen-after-approval>

## Code Map

- `packages/core/presets/prettier.mjs` -- пресет; `.mjs` без сборки, `src/*.ts` импортировать не может:
  корни `.agents/skills`, `.claude/skills`, `.claude/agents` дублируются, имена читаются из `../skills` и
  `../agents/claude` пакета (`import.meta.url`).
- `packages/core/src/cli/install/bundle.ts` -- `SKILL_ROOTS`, `AGENT_ROOTS`, `readCoreBundle`, `stamped`;
  `.codex/agents/*.toml` Prettier не форматирует.
- `packages/core/src/config/lock.ts` `resolveSiteLock`, `src/lib/images/public-config.ts`
  `serializeImagePublicConfig` -- писатели, не менять.
- `.prettierignore` -- строки `**/src/generated/images-public.json`, `**/site.lock.yaml` и `pnpm-lock.yaml`
  удаляются: репо форматируется как сайт.
- `scripts/build-demo-from-pack.ts` -- `buildPackedDemo` (:982); образец — `assertSiteFormatters` (:917,
  `runTool`, `withProbe`), `assertFactcheckCommands`; тесты — `scripts/build-demo-from-pack.test.ts`
  (поддельные раннеры); CI — `.github/workflows/ci.yml:72`.
- Упакованное демо — копия `demo/`; Prettier читает `.gitignore` из корня сайта, у демо его нет.
- `packages/core/README.md:540` -- описание пресета; `CHANGELOG.md` `[Unreleased]`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/presets/prettier.mjs` -- overrides выше.
- [x] `packages/core/src/cli/install/prettier-preset.test.ts` -- во временном сайте с конфигом пресета
  `prettier.check` истинен для вывода `resolveSiteLock` демо, `serializeImagePublicConfig` и всех файлов
  `readCoreBundle` по их путям; свой skill сайта форматируется; корни пресета равны
  `SKILL_ROOTS`/`AGENT_ROOTS`.
- [x] `.prettierignore` -- удалить три строки.
- [x] `demo/.gitignore` -- `node_modules/`, `dist/`, `.astro/`, `.cache/`: сборочные каталоги вне Prettier
  сайта.
- [x] `scripts/build-demo-from-pack.ts` -- `assertCoreFilesSurviveFormatter`: `config resolve`,
  `images public-init`, `content factcheck review`, `prettier --check .`, хеши файлов ядра,
  `prettier --write .`, сравнение, `astrum-scena check`; вызов после `assertFactcheckCommands`; тест на
  поддельных раннерах.
- [x] `packages/core/README.md`, `CHANGELOG.md` -- пресет и запись `Fixed`.

**Acceptance Criteria:**
- [ ] Каждый файл, который пишет команда ядра и побайтно сверяет гейт, либо выходит из писателя в форме
  пресета, либо исключён пресетом; таблица «файл → способ» — в Design Notes.
- [x] `pnpm demo:packed` проходит шаг `--check` → `--write` без изменений файлов ядра → `astrum-scena check`.
- [ ] Байты файлов, видимых сайту, не меняются — `UPGRADING.md` не трогается.
- [x] `pnpm check`, `pnpm build`, `pnpm demo:packed` зелёные.

## Implementation Notes

## Spec Change Log

## Review Triage Log

Цикл 1 (Codex: blind, edge, verification-gap), 2026-11-30.

| # | Находка | Вердикт | Обоснование | Маршрут |
|---|---|---|---|---|
| B1 | `site.lock.yaml`/`pnpm-lock.yaml` совпадают по базовому имени в любой глубине | low | прежний корневой `.prettierignore` исключал `**/site.lock.yaml` той же широты, а `SITE_LOCK_PATH` — единственный писатель файла с этим именем; правка ничего не защищает | reject |
| B2 | конфиг Prettier выше корня сайта (workspace) — globs skills/агентов от каталога конфига не совпадают | low | probe Codex: штампованный skill под `demo/` переформатирован; правка — префикс `**/` | patch |
| B3, E5 | корень skills — symlink в произвольный каталог (`team/skills`) | low | `site-items.ts:16-17` описывает только ссылку корня на корень (`.agents/skills` → `.claude/skills`) или skill на близнеца — их реальные пути лежат под защищёнными корнями; произвольная цель — не поддержанная раскладка, защита потребовала бы разрешать ссылки при загрузке пресета | reject |
| B4, E1 | вложенный агент Claude не попадёт в список пресета | false | `prettier-preset.test.ts:416-425` сравнивает список пресета с файлами `readCoreBundle` под `.claude/agents` (рекурсивный `filesUnder`): вложенный агент роняет тест | reject |
| B5 | строковая ссылка на пресет (`.prettierrc.json`, `package.json`) не применяет overrides | medium | у `presets/prettier.mjs` нет и не было default-экспорта (только `astrumScenaPrettier`), а `configs.ts` принимает такую ссылку — существовало до истории | defer |
| B6, E2 | сайт расширяет пресет и задаёт `useTabs: false`/`endOfLine: 'crlf'` — байты `images-public.json`, дескриптора релиза и CSS токенов меняются | low / pre-existing | для `images-public.json` (override этой истории) — правка в override; дескриптор и CSS токенов никогда не были защищены | patch (`images-public.json`) + defer (остальное) |
| B7 | сравнение байтов в упакованном демо не включает `pnpm-lock.yaml` | low | пресет теперь защищает файл, а `coreWrittenFiles` его не хеширует | patch |
| B8, V2 | тест порядка берёт ожидание из того же `CORE_WRITER_RUNS`; сайт начинает с готовой копии `images-public.json` | medium | удаление `images public-init` из массива проходит тест и шаг (проверено Codex в памяти) | patch |
| E3 | файл, отсутствующий до и после, проходит сравнение (`'missing' === 'missing'`) | low | `fileHash` даёт `'missing'` с обеих сторон; отсутствующий `AGENTS.md` не уронит шаг | patch |
| E4 | апостроф в пути checkout ломает сгенерированный конфиг теста | low | интерполяция в одинарные кавычки; правка — `JSON.stringify` | patch |
| E6 | файлы TOML Codex никогда не сравниваются | false | у Prettier нет парсера TOML (`getFileInfo` → `inferredParser: null`), файл не может измениться — тест это и утверждает | reject |
| E7 | проверка корней не проверяет корень агентов Codex | false | агенты Codex — TOML, пресет их намеренно не перечисляет (см. E6); проверять нечего | reject |
| V1 | тест своего skill принимает испорченный Markdown (только `check === false`) | medium | verification-gap: `parser: 'html'` даёт тот же `false`, схлопывая заголовок и список | patch |
| V3 | исключение `dist/` из `demo/.gitignore` нигде не проверяется | low | verification-gap: шаг форматтера идёт до сборки, удаление строки ничего не роняет | patch |

## Design Notes

| Файл (писатель → гейт) | Способ |
|---|---|
| `site.lock.yaml` (`config resolve` → `config-lock`) | пресет: `requirePragma` |
| `src/generated/images-public.json` (`images public-init` → `images-public-config`) | пресет: парсер `json-stringify` |
| skills и агенты ядра (`install` → `skills`) | пресет: `requirePragma` по именам ядра |
| отчёт factcheck, токены раскладки, дескриптор и файл релиза, блок `AGENTS.md` | писатель уже в форме пресета |

## Verification

**Commands:**
- `pnpm check` -- expected: зелёный, включая тест пресета.
- `pnpm build` -- expected: зелёный.
- `pnpm demo:packed` -- expected: шаг форматтера сайта проходит.
