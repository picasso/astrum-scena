---
title: '0.9.1 — шаблон init отдаёт все начертания Ubuntu, которые рисует ядро'
type: 'bugfix'
created: '2026-12-20'
status: 'done'
baseline_commit: '36d145853778ad746b3bb418b5f043e658c0cc45'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/packages/core/docs/versions.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** CSS ядра рисует italic и `font-weight: 500`, `fonts.ts` пишет «italic and 500 load on demand», демо объявляет пять начертаний Ubuntu. Шаблон `astrum-scena init` кладёт только regular и 700, поэтому новый сайт подделывает italic и 500. Тест `fonts.test.ts` смотрит только демо и эту дыру не ловит.

**Approach:** Шаблон `templates/site/` получает те же пять начертаний и файлы, что демо. Появляется автоматическая сверка шаблона с этим набором. Выпуск — патч `0.9.1`: существующий сайт без этих файлов продолжает собираться, новый сайт после `init` получает настоящие начертания. Команда `upgrade` в эту задачу не входит.

## Boundaries & Constraints

**Always:**
- Решение владельца (2026-12-20): сначала эта правка ядра, затем сайт подтягивает новую версию. Эпик сайта важнее закрыть правильно, чем быстро.
- Пять начертаний на семейство: regular, italic, 500, 500italic, 700; два семейства — latin subset и полный cyrillic_latin. Предзагрузка остаётся только regular и 700.
- Файлы шаблона — те же байты, что у демо. Лицензия Ubuntu Font Licence, запись в `THIRD_PARTY_NOTICES.md`.
- Существующий сайт после `0.9.1` ничего не обязан менять, чтобы собраться: раздел в `UPGRADING.md` не добавляется, иначе выпуск стал бы ломающим `0.10.0`.
- Тексты пакета на английском; спека на русском. Идентичность: не называть исходный сайт, его домены и локальные пути.
- Версию пакета поднимает владелец на выпуске; реализация версию не бампает.

**Never:**
- Команда `astrum-scena upgrade` и любая перезапись темы уже созданного сайта.
- Смена предзагрузки, состава CSS ядра, токенов темы, кроме объявлений `@font-face` шаблона.
- Правка сайта из этого репо.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| `init` после `0.9.1` | пустой корень сайта | шаблон кладёт 10 файлов woff2 и 10 `@font-face` | — |
| Шаблон без italic или 500 | файл или `@font-face` убран | новый гейт/тест красный и называет недостающее начертание | — |
| Демо | как сейчас | `fonts.test.ts` зелёный, пять начертаний на месте | — |
| Сайт на `0.9.0` без italic/500 | обновление до `0.9.1` без правки темы | сборка проходит; настоящие начертания появятся только после ручной подтяжки файлов | — |

</frozen-after-approval>

## Code Map

- `packages/core/templates/site/src/theme/theme.css` — сейчас только regular и 700; комментарий секции говорит «Regular and bold faces». Взять `@font-face` italic/500/500italic из `demo/src/theme/theme.css`. Остальные отличия демо (комментарии, `--color-dimension-*`) не копировать: у скелета нет dimensions.
- `packages/core/templates/site/public/fonts/ubuntu/` — сейчас 4 woff2 + `UFL.txt`. Добавить 6 файлов из `demo/public/fonts/ubuntu/`: `*-italic`, `*-500`, `*-500italic` для latin и cyrillic_latin.
- `packages/core/src/theme/fonts.ts` — `PRELOADED_FACES = ['regular', '700']`, комментарий «italic and 500 load on demand». Не менять предзагрузку.
- `packages/core/src/theme/fonts.test.ts` — уже требует пять начертаний, ровно объявленные woff2 и предзагрузку двух файлов, но читает только `siteRoot` (демо) на уровне модуля. Шаблон этим тестом не покрыт. Образец параметризации по двум корням — `packages/core/src/cli/contrast.test.ts` (ключ `'init template'`, путь `path.join(CORE_ROOT, 'templates/site', THEME_FILE)`, `CORE_ROOT` из `src/core-root.ts`).
- `packages/core/src/cli/commands/init.ts` — копирует `templates/site/` целиком; отдельной логики шрифтов нет.
- `packages/core/THIRD_PARTY_NOTICES.md` раздел Site skeleton — перечисляет только 4 woff2; `pnpm check:notices` падает на неучтённый файл шаблона.
- `packages/core/docs/customization.md` § Fonts — говорит, что тема объявляет faces и ядро предзагружает regular и bold; не говорит, что скелет обязан нести все пять.
- CSS ядра, которому нужны недостающие грани: `src/styles/pages/photo.css` (italic, medium), `src/styles/blocks/wrap-around.css` и `callout.css` (italic), `card.css`, `album-list.css`, `prose.css`, `site-footer.css`, `contact-form.css` (500).

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/templates/site/src/theme/theme.css` — объявить italic, 500 и 500italic обоих семейств по образцу демо — скелет совпадает с тем, что рисует CSS ядра.
- [x] `packages/core/templates/site/public/fonts/ubuntu/` — положить шесть недостающих woff2 из демо — файлы есть там, куда смотрят `@font-face`.
- [x] `packages/core/THIRD_PARTY_NOTICES.md` — внести новые файлы шаблона — `check:notices`.
- [x] `packages/core/src/theme/fonts.test.ts` — вынести разбор `theme.css` и `public/` в функцию от корня и прогнать все существующие проверки через `describe.each` по двум корням: `demo` (`siteRoot`) и `init template` (`CORE_ROOT/templates/site`); добавить проверку, что каждый woff2 шаблона побайтно равен одноимённому файлу демо — тест уже в `pnpm check` (unit), отдельный гейт не нужен.
- [x] `packages/core/templates/site/src/theme/theme.css` комментарий секции — «Regular and bold faces» заменить на пять начертаний, как у демо.
- [x] `packages/core/docs/customization.md` — скелет несёт пять начертаний, предзагружаются regular и 700 — документация совпадает с шаблоном.
- [x] `CHANGELOG.md` `[Unreleased]` `### Fixed` — патч: шаблон `init` кладёт italic и 500 — запись выпуска без раздела `UPGRADING.md`.

**Acceptance Criteria:**
- [x] После `init` в сайте есть 10 woff2 Ubuntu и `@font-face` на regular, italic, 500, 500italic, 700 обоих семейств.
- [x] Предзагрузка по-прежнему два файла на письменность: regular и 700.
- [x] Проверка в `pnpm check` краснеет, если у шаблона нет любого из пяти начертаний или лишний/недостающий woff2.
- [x] `fonts.test.ts` демо остаётся зелёным.
- [x] `UPGRADING.md` без раздела `0.9.1`.
- [x] В спеке, коде и changelog нет имён исходного сайта, его доменов и локальных путей.

## Implementation Notes

- `fonts.test.ts`: разбор вынесен в `readFonts(root)`, все проверки идут через `describe.each` по `demo` и `init template`; добавлены «ten faces, five per family» на корень и побайтное сравнение woff2 шаблона с демо. Проверка «all five faces» называет семейство в сообщении.
- Шаблон: шесть woff2 скопированы из демо, `@font-face` italic/500/500italic обоих семейств взяты из темы демо без `--color-dimension-*`.
- Гейт `check:sprint-status` читает имя файла спеки `0-9-1-…` как ключ истории эпика 0 и падает: решение за владельцем (см. сводку шага 3).


## Spec Change Log

## Review Triage Log

Ревью: три слоя Codex (blind-hunter, edge-case-hunter, verification-gap) по diff от `36d1458`; edge-case-hunter находок не дал.

| # | Слой | Находка | Вердикт | Основание | Маршрут |
|---|------|---------|---------|-----------|---------|
| 1 | blind | `CHANGELOG.md`: «takes the files from the template by hand» — одних файлов мало, нужны и `@font-face` | low | без объявлений в `theme.css` сайта браузер новые файлы не запросит | patch: запись называет файлы и объявления |
| 2 | blind | версия `packages/core/package.json` осталась `0.9.0` | false | Boundaries, Always: «реализация версию не бампает», версию поднимает владелец на выпуске | отклонено |
| 3 | blind | в патче нет бинарных woff2 | false | шесть woff2 лежат в рабочем дереве (`git status`), тест «carries the demo woff2 files byte for byte» читает их и зелёный; патч ревью перечислял их комментарием | отклонено |
| 4 | verification-gap | шаблонные начертания не проверены в браузере | low | все 10 блоков `@font-face` шаблона дословно равны блокам демо (сравнение блоков), а демо грузит их в браузере в `e2e/fonts.spec.ts`; поломка требует намеренной правки обёртки, а проверка требует новой сборки сайта из `init` — не прямая правка | отклонено (low) |

## Design Notes

Почему патч, а не `0.10.0`: сайт без italic и 500 уже собирается, браузер подделывает начертание. `0.9.1` чинит скелет новых сайтов и не заставляет существующий сайт править тему. Подтянуть файлы в уже созданный сайт можно отдельно, когда владелец обновляет ядро.

Почему не копировать тему демо целиком: у демо есть `--color-dimension-*` и свои комментарии. Скелет без `content.taxonomy.dimensions` эти токены объявлять не должен.

Почему не `upgrade`: владелец отложил команду подтяжки. Сначала шаблон перестаёт врать.

## Verification

**Commands:**
- `pnpm check` — зелёный, включая блок `init template` в `fonts.test.ts` и `check:notices`; также `pnpm build`.
- Блок `init template` в `fonts.test.ts`:
  - регрессия 1: удалить `templates/site/public/fonts/ubuntu/ubuntu-v9-latin-italic.woff2` → красный «serves exactly the declared woff2 files»; вернуть файл;
  - регрессия 2: удалить `@font-face` 500italic семейства `Ubuntu Full` из шаблона → красный «all five faces» с именем семейства; вернуть;
  - регрессия 3: подменить один woff2 шаблона другим файлом → красный байтового сравнения; вернуть;
  - положительный контроль: в выводе vitest есть имя блока `init template`, а `faces.length` шаблона равен 10 (проверка `toBeGreaterThan(0)` и пятёрка на семейство).
- `pnpm check:notices` — регрессия: убрать строку нового файла из `THIRD_PARTY_NOTICES.md` → красный; вернуть.
- `pnpm exec astrum-scena init` во временном корне после `pnpm pack` / локальной установки — в корне 10 woff2 и 10 `@font-face`.

**Результаты (2026-12-20):**
- `pnpm check` — зелёный после переименования спеки: 301 файл, 3954 теста, все гейты, включая `check:notices` и `check:sprint-status`. `pnpm build` — зелёный (прогон субагента, 129 страниц); после правки сообщения теста и записи `CHANGELOG.md` не перезапускался.
- Регрессия 1 (удалён `ubuntu-v9-latin-italic.woff2` шаблона) → красные «serves exactly the declared woff2 files» и побайтное сравнение; файл возвращён.
- Регрессия 2 (удалён `@font-face` 500italic `Ubuntu Full` шаблона) → красные «all five faces» (теперь с именем семейства), «serves exactly…», «ten faces»; файл возвращён.
- Регрессия 3 (`latin-500` подменён файлом 700) → красное побайтное сравнение; файл возвращён.
- `check:notices`: удалена строка `latin-italic` → красный; возвращена.
- Положительный контроль: блоки `init template …` есть в выводе vitest, шаблон даёт 10 начертаний.
- Не сделано: `init` во временном корне и ручная проверка курсива на странице фото — содержимое, которое кладёт `init`, проверено тестом шаблона.

**Manual checks:**
- Страница фото собранного сайта из нового `init`: подпись курсивом берёт `ubuntu-v9-*-italic.woff2`, не синтетический наклон.
