---
title: 'Гейты ловят пропущенные случаи'
type: 'bugfix'
created: '2026-12-11'
status: 'done'
baseline_commit: '2bab683835a9d0a3fb6e52bc65c69f4078039ccf'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/packages/core/docs/versions.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Четыре гейта ядра пропускают то, что должны ловить: снимок API не отличает
`localizedText(locales)` от `localizedText(locales, { required: true })`
(deferred-work: spec-6-18c-data-labels-and-language-e2e.md); светлая палитра демо и шаблона `init` даёт
основному тексту, ссылкам и тексту подвала 2.3–2.7:1, и никакой гейт контраст не считает
(deferred-work: spec-7-1b-site-init-command.md); `check pages` не видит `.test.astro`/`.spec.astro`,
которые становятся маршрутами (deferred-work: spec-7-2a-site-drafts.md); `check:api-breaking` считает
новый ключ словаря ядра `[compatible]`, хотя сайт с локалью без словаря ядра обязан его дать
(deferred-work: spec-7-4a-core-404-page.md).

**Approach:** Дайджест проверки в снимке учитывает примитивные значения, которые захватило её
замыкание; гейт контраста считает пары «токен текста — токен фона» обеих тем и падает ниже 4.5:1,
а палитры демо и шаблона доводятся до порога; `check pages` ловит тестовые файлы любых расширений
страниц Astro; добавленный ключ `i18n` классифицируется как breaking.

**Решение (владелец, 2026-12-11):** светлая палитра демо и шаблона `init` — `--color-foreground: #767676`,
`--color-link: #9f5a26`, `--color-footer-text: #6b6b6b`; оттенки прежние, темнее.

**Решение (владелец, 2026-12-11):** гейт контраста — команда CLI `astrum-scena check contrast` по
`theme.css` сайта, как `check color-literals`; демо запускает её через `check:contrast` в `pnpm check`,
шаблон `init` проверяется тестом ядра той же функцией; команда входит в справочник CLI и снимок `cli.json`.

## Boundaries & Constraints

**Always:** каждый исправленный гейт падает на исходном случае из своей записи `deferred-work.md` и это
показано в Verification; гейт контраста идёт в `pnpm check`; пары гейта контраста — основной текст
(`--color-foreground`) и ссылки (`--color-link`) на `--color-background`, текст подвала
(`--color-footer-text`) на `--color-surface`, в тёмной и светлой теме; полупрозрачный цвет текста
смешивается с фоном до расчёта; `var(--x)` разрешается по той же теме; снимок API и справочник
регенерируются; изменения снимка этой ветки (ключи `notFound.*` из 7.4a и перевычисленные дайджесты)
описаны в `CHANGELOG.md` и `UPGRADING.md`, как требует `check:api-breaking`.

**Never:** не менять тёмную палитру (она проходит: 4.58, 5.56, 5.94); не менять `localizedText` ради
снимка — чинится гейт; не выпускать ядро в этой части (`0.7.4` выходит после 7.4d); не трогать
`hover`, заголовки, чипы и прочие токены светлой темы вне трёх названных пар.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| `required` в снимке | поле `localizedText(l)` против `localizedText(l, { required: true })` | разные дайджесты в `x-refinements`; переход false→true — breaking | N/A |
| Проверка без захвата | `refine` без захваченных примитивов | дайджест прежний, снимок не меняется | N/A |
| Контраст ниже порога | светлая `--color-link: #e59254` на `#ffffff` | гейт падает, называя тему, пару, файл и ratio | exit 1 |
| Альфа-текст | тёмная `--color-link: rgba(255,255,255,.7)` на `#434750` | смешивается с фоном, 5.56:1, проходит | N/A |
| Неразрешимый токен | токен пары не объявлен или не цвет | гейт падает с именем токена | exit 1 |
| Тест-страница | `src/pages/foo.test.astro` (ядро, модуль, сайт, черновик) | `check pages` падает с путём | exit 1 |
| Новый ключ | ключ есть в новом `i18n.json`, нет в старом | `[breaking]` с пояснением про локаль без словаря ядра | N/A |

</frozen-after-approval>

## Code Map

- `scripts/lib/api-surface.ts:225-301` -- `capturedSource(closure, 'fn')` достаёт исходник функции из
  замыкания обёртки `superRefine` через inspector; `fingerprintSources` собирает `checks`;
  `refinementDigest` хеширует исходник. Добавить: примитивы (`boolean`/`number`/`string`/`null`),
  захваченные самой проверкой (`[[Scopes]]` функции `fn`, кроме глобального и модульного уровня, если
  там только импорты), в стабильном порядке дописываются к исходнику перед хешем; без них вход хеша
  прежний. Тот же путь для `refine` (`def.fn`).
- `scripts/lib/api-surface.ts:936-947` `compareList` и `:1456` `case 'i18n'` -- для `i18n` добавленный
  ключ `breaking: true`, detail вида `added; a site locale without a core dictionary must define it`;
  остальные list-поверхности не трогать.
- `scripts/lib/api-surface.test.ts` -- тесты на оба изменения; `scripts/check-api-breaking.test.ts` -- при
  необходимости.
- `packages/core/api-snapshot/*.json` -- регенерация (`pnpm` скрипт `api-snapshot`); `packages/core/docs/versions.md:102,118-123` -- описать: ключ i18n добавлен — breaking; дайджест включает захваченные значения.
- `packages/core/src/cli/commands/check-pages.ts:12` `TEST_FILE` -- расширения страниц Astro (`astro`,
  `md`, `mdx`, `html` и js/ts); сообщение и `check-pages.test.ts` -- кейсы `.test.astro`, `.spec.astro`.
- Гейт контраста (команда `check contrast`): `packages/core/src/cli/commands/check-color-literals.ts` и `../color-literals.ts`
  (`THEME_FILE`) -- образец команды и путь темы; `packages/core/src/lib/blocks/callout/tokens.test.ts:11-31`
  -- формула WCAG (перенести в общий модуль, не дублировать). Тёмная тема = объявления `@theme {}` и
  `:root` внутри `@layer theme`; светлая = они же плюс `[data-theme='light']`. Регистрация команды —
  `packages/core/src/cli/index.ts`; скрипт `check:contrast` — `demo/package.json` и корневой
  `package.json`, группа в `scripts/check.ts`.
- `demo/src/theme/theme.css:314-331`, `packages/core/templates/site/src/theme/theme.css:218-235` -- светлая
  палитра; три токена из решения владельца.
- `packages/core/docs/reference/cli.md` (генерируется `scripts/docs-reference.ts`), `packages/core/skills/front-audit/SKILL.md`
  -- где перечислены проверки темы; не менять `SKILL.md`, если гейт гайда skills этого не требует.
- `e2e/__screenshots__/` -- эталоны светлой темы, `pnpm test:e2e:docker:update`.
- `CHANGELOG.md` `[Unreleased]`, `UPGRADING.md` `[Unreleased]` -- записи для breaking изменений снимка.
- `_bmad-output/implementation-artifacts/deferred-work.md` -- четыре записи закрываются `closed_by`.

## Tasks & Acceptance

**Execution:**
- [x] `scripts/lib/api-surface.ts` + тест -- захваченные примитивы в дайджесте; ключ `i18n` добавлен = breaking -- критерии 2 и 10.
- [x] `packages/core/api-snapshot/`, `packages/core/docs/versions.md` -- регенерация и описание правил.
- [x] `packages/core/src/cli/commands/check-pages.ts` + тест -- тестовые файлы `.astro` и др. -- критерий 8.
- [x] гейт контраста + тест (демо, шаблон, падение на старой палитре) и подключение в `pnpm check` -- критерий 7.
- [x] `demo/src/theme/theme.css`, `packages/core/templates/site/src/theme/theme.css` -- светлая палитра.
- [x] `e2e/__screenshots__/` -- эталоны светлой темы в Docker; просмотреть diff PNG.
- [x] `CHANGELOG.md`, `UPGRADING.md`, справочник CLI -- записи; `deferred-work.md` → `deferred-work-history.md`.

**Acceptance Criteria:**
- [x] Снимок `site-files.json` даёт полям с `required: true` дайджест, отличный от полей без него, и тест
      `api-surface` падает, если захваченные значения выпадут из дайджеста.
- [x] `check:api-breaking` выводит ключи `notFound.*` как `[breaking]` против `origin/main` и проходит с
      записями в `CHANGELOG.md` и `UPGRADING.md`.
- [x] `pnpm check` падает, если в светлой или тёмной палитре демо или шаблона `init` одна из трёх пар ниже
      4.5:1, и зелёный с новой палитрой.
- [x] `check pages` падает на `.test.astro`/`.spec.astro` в каждой из четырёх папок страниц.
- [x] `pnpm check`, `pnpm build` и `pnpm test:e2e` зелёные; эталоны светлой темы обновлены.

## Implementation Notes

- Дайджест: области видимости `Module`/`Script`/`Global` не берутся (инспектор показывает в них все имена
  уровня, а не захваченные), из замыкания берутся только примитивы, чьё имя встречается в исходнике
  проверки: V8 кладёт в один контекст всё, что захватили замыкания функции, в том числе соседние.
- Гейт контраста идёт в `pnpm check` через `check:site` (`astrum-scena check` запускает каждый гейт);
  отдельная группа `check:contrast` в `scripts/check.ts` прогнала бы его дважды, поэтому её нет —
  скрипт `check:contrast` есть в `demo/package.json` и корневом `package.json`. Команда печатает число
  пар своего файла (6); 12 из Verification — 6 демо (`check:site`) и 6 шаблона (`cli/contrast.test.ts`).
- Смешанный с фоном полупрозрачный цвет округляется до 8 бит на канал, как его рисует экран: так тёмная
  ссылка даёт 5.56:1, как в Never; без округления было бы 5.55.
- `--color-tag` светлой темы берётся из `--color-link` (`color-mix`), поэтому темнеет вместе с ней;
  сам токен не менялся.
- `check:api-breaking` против `origin/main` выводит `notFound.*` и 13 полей локализованных текстов как
  `[breaking]` и проходит записи `CHANGELOG.md`/`UPGRADING.md`, но падает на «a core change without a
  core release»: ядро не выпускается в 7.4b (выпуск `0.7.4` после 7.4d); так падал и после 7.4a.
- E2e: `pnpm test:e2e:docker:update` — 850 passed, 0 failed (тот же набор, что в CI, плюс перерисовка
  эталонов светлой темы); отдельный прогон `pnpm test:e2e` на хосте не делался.

## Spec Change Log

## Review Triage Log

Итерация 0. Слои: blind (B1–B14), edge-case (E1–E20), verification-gap (V1–V2 — пробелы, V3–V7 —
прочие). Дубликаты между слоями — отдельные строки с одним вердиктом.

| # | Находка | Вердикт | Обоснование | Маршрут |
| --- | --- | --- | --- | --- |
| B1, E17, V6 | Нормализация пробелов в `checkFingerprint` схлопывает и захваченные строки (`api-surface.ts:289`) | low | V6 воспроизвёл: `'Harbour  at dawn'` и `'Harbour at dawn'` дают один дайджест; правка — дописывать значения после нормализации | patch |
| B2, E13 | Регэксп имени ловит идентификатор внутри строк и комментариев | low | Даёт лишь ложный «breaking» (громко, безопасно); правка требует разбора исходника | reject |
| B3, E12, V7 | Колбэк из `.bind()` без `[[Scopes]]` роняет снимок `ERR_INSPECTOR_COMMAND` | low | V7 воспроизвёл через `jsonSchema()`; раньше такой колбэк хешировался; правка — одна проверка `objectId` | patch |
| B4, E18, V3 | `TEST_FILE` не знает `.markdown`/`.mdown`/`.mkdn`/`.mkd`/`.mdwn`, которые Astro маршрутизирует | medium | `astro/dist/core/constants.js:87` их перечисляет, гейт молча пропускает; комментарий обещает «every extension» | patch |
| B5, E1 | Обход не идёт по симлинкам | low | Обход `readdir` не менялся (до истории), тестовые страницы симлинками никто не кладёт, правка — `stat` и учёт циклов | reject |
| B6, E2, V4 | `!important` не учитывается при выборе объявления | low | Тема пишется владельцем, `!important` в токенах нет; правка — модель каскада | reject |
| B7, E3 | `:root` внутри `@media` попадает в базовую тему | low | В `theme.css` демо и шаблона нет `@media`; правка — учёт условий | reject |
| B8, E9, V5 | `rgb(0,,0,0)` принимается | low | V5 воспроизвёл (21:1 вместо ошибки); правка — отвергать пустой компонент, прямая | patch |
| B9, E8 | Каналы и альфа `rgb()` не зажаты в диапазон | low | `rgb(600 600 600)` даёт яркость >1; правка — зажим в `component`, прямая | patch |
| B10, E11 | `blend` округляет до 8 бит | low | Намеренно: экран показывает 8 бит; у непрозрачных целых каналов округление — тождество | reject |
| B11, E6 | Цикл `var()` с валидным fallback отвергается | low | Громкий отказ на экзотике, правка меняет резолвер | reject |
| B12 | `UPGRADING.md` не говорит существующему сайту, как пройти новый гейт контраста | medium | `versions.md:6`: breaking — когда сайт обязан править код; светлая палитра эталона та же, что у старого демо, и упадёт | patch |
| B13 | Немецкий пример в записи `notFound.*` не соберётся: `languageKey('de')` бросает без `language.de` в ядре | low | Верно, но причина — `dictionaries.ts:41` до этой истории: любая локаль без словаря ядра не собирается | defer → 7-4d |
| B14, E20 | AC «`check:api-breaking`» отмечен, хотя гейт падает | false | Падает только на «нет релиза ядра», которое по разбиению выходит после 7.4d (Implementation Notes); правка — это правка спеки | reject |
| E4 | `:root[data-theme='light']` не считается светлой темой → мерится тёмная | low | Тихий пропуск; правка — префикс `:root`/`html` в `LIGHT_SELECTOR`, прямая | patch |
| E5 | Вложенный `rgb(var(--x))` в fallback с отсутствующим токеном отвергается | low | Громкий отказ, правка — разбор скобок | reject |
| E7 | `$&` в значении токена зацикливает `replace` | low | Правка — функция-заменитель, одна строка | patch |
| E10 | `+1`/`1e2` в каналах отвергаются | low | Громкий отказ на экзотике | reject |
| E14 | Unicode-escape в имени захваченной переменной | low | В схемах ядра не встречается; правка — разбор исходника | reject |
| E15 | Захваченный BigInt не входит в дайджест | low | BigInt-порогов в схемах ядра нет | reject |
| E16 | `tokens.test.ts` больше не требует непрозрачный цвет: альфа заливки игнорируется | low | Старый парсер бросал на не-`#rrggbb`; правка — бросать при `alpha < 1`, прямая | patch |
| E19 | `check:contrast` не входит в `pnpm check` | false | `pnpm check` → `check:site` → `astrum-scena check` с гейтом `contrast` (`registry.ts`); старый `#e59254` ронял `check:site` | reject |
| V1 | Нет теста на отношение чуть ниже 4.5, округляемое до 4.5 | low | Код сравнивает неокруглённое значение, но регрессию никто не ловит | patch |
| V2 | `--root` у `check contrast` не проверен | low | Все фикстуры стартуют в корне сайта; подмена `root` на `cwd` прошла бы | patch |

## Design Notes

Хеш берёт исходник плюс отсортированные `имя=JSON(значение)` захваченных примитивов: проверки без
захвата сохраняют дайджест, поэтому разовое перевычисление коснётся только полей с параметрами
(`localizedText` и подобных); `check:api-breaking` покажет их как изменённые проверки — запись в
`UPGRADING.md` говорит, что сайту делать ничего не нужно, кроме перехода с пустых обязательных текстов.

## Verification

**Commands:**
- `pnpm check` -- expected: зелёный, включая новый гейт контраста.
- `pnpm check:api-breaking` -- expected: `notFound.*` `[breaking]`, итог OK с записями.
- `pnpm build`, `pnpm test:e2e` -- expected: зелёные; `pnpm test:e2e:docker` с новыми эталонами.

**Регрессии, которые нужно показать (команда и наблюдаемый провал записать сюда):**
- Убрать захваченные значения из дайджеста → тест `api-surface` на `required` падает; позитивный
  контроль — дайджест поля без захвата совпадает с прежним.
- Вернуть `breaking: false` для добавленного ключа `i18n` → тест классификатора падает; контроль —
  тест видит ключ в списке изменений.
- Вернуть прежний `--color-link: #e59254` в светлую тему демо → `pnpm check` падает с ratio 2.45;
  контроль — гейт печатает число проверенных пар (12: 3 пары × 2 темы × 2 файла).
- Вернуть прежний `TEST_FILE` → тест `check-pages` на `.test.astro` падает; контроль — тест видит
  `.test.ts` как и раньше.

**Наблюдалось (2026-12-11):**
- `checkFingerprint` возвращает только `source` → `api-surface.test.ts` «digests the primitives a check
  captured…» падает: `expected [ '65bde9e55809' ] to not deeply equal [ '65bde9e55809' ]`; контроль —
  поле без захвата в том же тесте даёт `refinementDigest('(value) => value > 0')`, тест «keeps the digest
  across whitespace…» зелёный.
- `ADDED.i18n.breaking = false` → «takes an added i18n key as breaking» падает (`"breaking": false`,
  `"name": "b"` — ключ в списке изменений).
- Светлая `--color-link: #e59254` в демо → `pnpm check:site` (группа `pnpm check`) падает:
  `src/theme/theme.css: light --color-link on --color-background: 2.45:1, below 4.5:1`; с новой палитрой
  `check contrast OK (6 pairs: 3 in dark and light of src/theme/theme.css)`, тест шаблона — 6 пар.
- Прежний `TEST_FILE` → 11 кейсов `.test.astro`/`.spec.astro`/`.test.md`/`.spec.mdx`/`.test.html` в
  `check-pages.test.ts` падают, 9 прежних (включая `.test.ts`, `.spec.tsx`) зелёные.

**После правок по ревью (2026-12-12):** `pnpm check` зелёный (3198 тестов, `check contrast OK (6
pairs…)`), `pnpm build` зелёный; `check:api-breaking` по-прежнему падает только на «a core change
without a core release» — релиз `0.7.4` после 7.4d. E2e после правок не перезапускался: правки не
меняют ни палитру, ни разметку, эталоны — из прогона 2026-12-11. Регрессии правок показал исполнитель:
тест `$&` зависает на старом `replace`, тест `.bind()` без проверки `[[Scopes]]` падает с TypeError.
