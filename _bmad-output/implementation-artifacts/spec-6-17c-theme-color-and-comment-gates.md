---
title: 'Токены утилит в @theme, цвета во inline-стилях TSX и номера историй в комментариях'
type: 'feature'
created: '2026-12-03'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '65cdf461d991fe6703c77c42ec1fae9efba95133'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** три гейта пропускают то, что должны ловить. Проверка темы смотрит только имена: токен, на
котором строится утилита ядра (`text-menulink` в `theme-toggle.astro`), объявленный сайтом только в
`:root`, проходит, а Tailwind не генерирует утилиту, и элемент молча теряет цвет. `color-literals` не
читает `.tsx`, так что литерал цвета во inline-стиле TSX-компонента сайта проходит. Гейт комментариев
не знает номеров историй, и в тестах ядра уже есть «story 6.12» и «(6.4, part D)».

**Approach:** снапшот `tokens.json` получает третье значение `theme` — обязательный токен, на котором
Tailwind строит утилиту из исходников ядра (определяется компиляцией Tailwind, не списком руками);
проверка темы требует объявить такой токен внутри блока `@theme`. `color-literals` сканирует `.tsx` и
`.jsx`. Гейт комментариев получает правило номеров историй, найденные комментарии переписаны. Часть
6.17c истории 6.17 (критерии 6, 7, 9).

## Boundaries & Constraints

**Always:**
- Значение `theme` в `tokens.json` присваивается токену, который сейчас `required` и на который
  ссылается (`var(--…)`) CSS утилит, сгенерированных Tailwind из кандидатов исходников ядра при теме
  из всех токенов контракта. Токен, который определяет сама тема Tailwind, остаётся `optional`: его
  утилита существует и без сайта. Ожидаемый набор сейчас: `--color-background`, `--color-foreground`,
  `--color-menulink`, `--color-menulink-hover`.
- `theme` — обязательный: отсутствие токена в теме даёт прежнюю ошибку `missing required tokens`;
  токен `theme`, объявленный в теме, но ни разу внутри `@theme { … }` (любая форма `@theme`, включая
  `@theme inline`/`static`), даёт отдельную ошибку, называющую файл и токены. Переопределения вне
  `@theme` (`[data-theme='light']`, `:root`) разрешены, если объявление в `@theme` есть.
- `compareTokens`: ужесточение `optional` → `required` → `theme` ломающее, ослабление — нет.
  `parseTokenList` принимает три значения.
- `color-literals` для `.tsx`/`.jsx`: hex и цветовые функции в любом месте файла (как в разметке
  `.astro`), именованные цвета — только в значениях `style` (`style={{ color: 'red' }}`,
  `style="color: red"`); каждая находка с файлом и строкой. Ядро и демо после изменения гейт проходят.
- Правило гейта комментариев `planning reference in a comment`: слово `story`/`stories`/`epic` с
  номером (`story 6.12`, `stories 6.4-6.5`, `epic 9`) и форма `(6.4, part D)`. Не срабатывает на
  версиях (`0.6.17`, `ES2022`, `TS 6`), длительностях (`1.5s`) и на прежних допустимых строках теста.
  Строки, тестовые имена и данные не читаются, как и сейчас.
- Каждая часть 6.17 пишет свои записи `UPGRADING.md` под `[Unreleased]`: здесь — токены `theme` вне
  `@theme` и литералы цвета в TSX (обе ломают сборку или проверку сайта).

**Never:**
- Не поднимать версию ядра и не открывать секцию `0.6.17` (критерий 4 — выпуск после последней части).
- Не трогать критерий 8 (6.17d) и исходный сайт.
- Не добавлять `typescript` в зависимости ядра: CLI сайта работает без него.
- Не перечислять токены `theme` литералами в коде: набор выводится из исходников ядра.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Токен утилиты в `@theme` | `--color-menulink` в `@theme`, свет в `[data-theme]` | проверка темы проходит | N/A |
| Токен утилиты только в `:root` | `--color-menulink` только в `:root` | сборка падает | файл и токен названы |
| Токен утилиты в комментарии `@theme` | объявление закомментировано | считается необъявленным | `missing required tokens` |
| `var()`-токен в `:root` | `--color-link` только в `:root` | проходит | N/A |
| Новая утилита ядра | `bg-card` в компоненте ядра | `check:api-snapshot` красный, `--color-card` → `theme` | изменение ломающее |
| TSX hex | `style={{ color: '#fff' }}` | `color-literals` падает | `file:line: #fff` |
| TSX имя цвета | `style={{ color: 'red' }}` | падает | `file:line: red` |
| TSX не-стиль | `<p>red</p>`, `const tone = 'red'` | проходит | N/A |
| Номер истории | `// story 6.12`, `/* (6.4, part D) */` | гейт падает | файл, строка, правило |
| Версии | `// ES2022, 0.6.17, 1.5s` | проходит | N/A |

</frozen-after-approval>

## Code Map

- `packages/core/src/theme/tokens.ts` -- `TokenUse`, `themeTokenProblems`, `parseTokenList`,
  `declaredTokens` (вырезает комментарии и строки `NOT_DECLARATIONS`). Сюда — `theme` и поиск
  объявлений внутри `@theme { … }` с балансом скобок после вырезания комментариев/строк.
- `packages/core/src/theme/tokens-plugin.ts` -- текст ошибки сборки (упоминает `@theme`).
- `packages/core/src/theme/tokens.test.ts` -- юнит-тесты; строки матрицы о теме.
- `scripts/lib/api-surface.ts:504-563` -- `contractTokens`, `extractTokens`, `tailwindThemeTokens`
  (`createRequire` от `package.json` ядра); сюда — классификация `theme`. `compareTokens` (886).
- Пробный прогон (scratchpad) подтвердил: `compile` из `tailwindcss` (CJS: `tw.compile ??
  tw.default.compile`), вход `@theme { <токены контракта>: probe; } @tailwind utilities;`, кандидаты —
  все подстроки `[^\s"'\`{}<>;,()=\\]+` из `.astro/.ts/.tsx/.css` ядра без тестов; `var(--…)` в
  выходе даёт ровно четыре `required` токена выше плюс `optional` `--ease-out`, `--radius`.
- `scripts/check-api-snapshot.ts`, `pnpm api:snapshot` -- перегенерация `api-snapshot/tokens.json`;
  тесты `scripts/check-api-breaking.test.ts` (сравнение токенов).
- `packages/core/src/modules/collisions.ts:38` -- читает только ключи `tokens.json`; не менять.
- `packages/core/src/cli/color-literals.ts` -- `findAstroColorLiterals` (логика «вне `<style>`»),
  `literalsInValue`, `findColorLiteralViolations` (выбор по расширению). Сюда — `findTsxColorLiterals`.
- `packages/core/src/cli/commands/check-color-literals.ts:9` -- `SCANNED` → добавить `tsx|jsx`.
  Тесты: `check-color-literals.test.ts`, юнит-тесты `color-literals` рядом.
- `packages/core/src/ui/hero-slider.tsx:201` -- `style={{ backgroundColor: slide.dominantColor }}`
  (не литерал, проходит).
- `scripts/lib/code-comments.ts:40` -- `STAGE_REFERENCE`, `COMMENT_RULES`; тесты
  `scripts/lib/code-comments.test.ts:120`.
- `packages/core/src/config/loader.test.ts:322`, `packages/core/src/config/lock.test.ts:364` --
  комментарии с номерами историй; переписать по смыслу без номера.
- `demo/src/theme/theme.css` -- четыре токена уже в `@theme` (210-219); проходит без правки.
- `UPGRADING.md` `[Unreleased]` -- образец записи: `site` and `i18n` of `astro.config` (строка 41).
- `deferred-work.md:88,96,153` -- записи 6.5b, 6.7a (color-literals), ретро A8; закрываются этой спекой.

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/src/theme/tokens.ts` (+ тест) -- `TokenUse` с `theme`; `themeTokenProblems`
  с ошибкой «declared outside @theme»; `parseTokenList` принимает `theme`.
- [x] `packages/core/src/theme/tokens-plugin.ts` -- текст ошибки называет правило `@theme`.
- [x] `scripts/lib/api-surface.ts` (+ тест) -- классификация `theme` через компиляцию Tailwind;
  `compareTokens` по рангу; `pnpm api:snapshot` обновляет `tokens.json`.
- [x] `packages/core/src/cli/color-literals.ts`, `commands/check-color-literals.ts` (+ тесты) --
  сканирование `.tsx`/`.jsx` по матрице.
- [x] `scripts/lib/code-comments.ts` (+ тест) -- правило номеров историй; правка двух комментариев
  и любых других, что найдёт гейт.
- [x] `UPGRADING.md` -- две записи под `[Unreleased]`.
- [x] `deferred-work.md` → `deferred-work-history.md` -- закрыть три записи; `epics.md` 6.17 --
  отметить `[x]` критерии 6, 7, 9.

**Acceptance Criteria:**
- [x] Тема, объявляющая токен `theme` только вне `@theme`, валит сборку с именем файла и токена;
      `tokens.json` помечает токены утилит ядра как `theme`, и это выводится из исходников ядра.
- [x] `color-literals` падает на литерале цвета во inline-стиле `.tsx` сайта и ядра с `file:line`.
- [x] `check:code-comments` падает на «story 6.12» и «(6.4, part D)» в комментарии; в репозитории
      таких комментариев не осталось.
- [x] `pnpm check`, `pnpm build` и `pnpm demo:packed` зелёные.

## Implementation Notes

- `themeUtilityTokens` компилирует кандидатов ядра дважды — с пустым `@theme` и со всеми токенами
  контракта — и берёт только `var(--…)`, появившиеся во второй сборке: произвольное значение
  (`duration-[var(--duration-base)]` в `theme-toggle.astro`) читает токен и без темы и не делает его
  `theme`. Кандидаты — целые прогоны и прогоны, разрезанные по `(),=`, чтобы варианты вида
  `[&:is(:hover,:focus)]:bg-card` не терялись.
- `theme` получает любой токен контракта, несущий утилиту, кроме определённых темой Tailwind (они
  остаются `optional`); снапшот: ровно `--color-background`, `--color-foreground`, `--color-menulink`,
  `--color-menulink-hover`.
- Tailwind `compile` асинхронный, поэтому `extractTokens`, `extractSnapshot` и `main` скриптов снапшота
  стали асинхронными.
- `contact-form.tsx` ядра упал на новом гейте (`#444` в комментарии): hex ищется во всём TSX, как в
  разметке `.astro`; комментарий переписан без цвета.
- README ядра (установка, публичный API) и `UPGRADING.md` описывают `theme`; `@theme inline` для
  токена, который сайт переопределяет, не годится — Tailwind вшивает значение в утилиту.

## Spec Change Log

## Review Triage Log

Цикл 1 (Codex: blind — B, edge — E, verification-gap — V).

| # | Находка | Вердикт | Обоснование | Маршрут |
|---|---------|---------|-------------|---------|
| B1, E1 | `@theme\b` принимает `@theme-reference` и подобные | low | `\b` срабатывает на дефисе (`tokens.ts:30`); правка — `(?![\w-])` | patch |
| B2 (фикстура) | позитивный тест кладёт правило `.x { }` внутрь `@theme`, недопустимое для Tailwind | low | `tokens.test.ts:130`; прямая замена фикстуры | patch |
| B5, E3, V4 | кандидаты режутся на `(`, `)`, `,`, `=`: `[&:is(:hover,:focus)]:bg-card` и `bg-card/(--x)` теряются | low | `CANDIDATE` исключает эти символы (`api-surface.ts:560`); пробный прогон V4 вернул пустое множество; правка — добавлять и неразрезанные прогоны | patch |
| E5 | `.jsx` ядра не участвует в поиске утилит | low | фильтр `/\.(?:css\|astro\|tsx?)$/` (`api-surface.ts:590`); правка — `[jt]sx?` | patch |
| B7 | токен, читаемый только с фолбэком (`optional`), но несущий утилиту ядра, остаётся `optional`, хотя Tailwind его не определяет | low | условие `use === 'required'` (`api-surface.ts:595`); сейчас таких нет, правка — повышать до `theme` любой токен не из темы Tailwind | patch |
| B8, E9 (функции) | `palette.color(x)` в TSX считается цветовой функцией | low | lookbehind `COLOR_FUNCTION` не исключает `.`; правка — добавить `.` | patch |
| B11, E8 (url) | имя цвета в `url(/img/red.svg)` значения style ловится | low | `namedColors` идёт по всей строке; правка — пропускать `url(…)` | patch |
| E13 | `(6.4, part of the interval)` ловится как ссылка на историю | low | шаблон требует только слово `part`; правка — `part [A-Z\d]+\)` | patch |
| B13 | `UPGRADING.md` допускает `@theme inline` рядом с переопределением, а inline-значение вшивается в утилиту и переопределение не действует | low | поведение `@theme inline` в Tailwind 4; правка текста | patch |
| B14 | README ядра (установка, публичный API) описывает только `required`/`optional` | medium | `packages/core/README.md:83,641-649`; сайт по README не узнает о `@theme` | patch |
| V1 | ни одна проверка не проходит через плагин сборки с токеном `theme` в `:root` | medium | тест плагина (`tokens.test.ts:190`) проверяет только валидные, неизвестные и пропущенные токены; правка — тест плагина на реальном `tokens.json` с `--color-menulink` только в `:root` | patch |
| V2 | исключение `.tsx` из источников утилит не ловит ни один тест | low | тест `themeUtilityTokens` обходит выбор источников; правка — тест `extractTokens` на временном ядре с `var(--color-card)` в CSS и `bg-card` только в `.tsx` | patch |
| V3 | ветку `epic` проверяет только строка, где и `Stories` срабатывает | low | `code-comments.test.ts:134`; правка — отдельное утверждение для `// epic 9` | patch |
| B6, E15 | утилита без `var()`-чтения в ядре не попадает в контракт | low | отклонено: Design Notes спеки фиксирует этот пробел, сейчас таких токенов нет (проба); строка матрицы про `bg-card` верна, т.к. `--color-card` уже в контракте (`tokens.json`, `required`) | reject |
| B2, E14 | токен, объявленный только в `@keyframes` внутри `@theme`, засчитывается | low | отклонено: `@keyframes` внутри `@theme` — для анимаций, объявление цвета только там не встречается; правка — учёт глубины вложенности | reject |
| B3, E2 | `--color-*: initial` после объявления снимает регистрацию, проверка проходит | low | отклонено: тема сайта сброса не пишет, а сброс — сознательное действие; правка — моделирование каскада `@theme` | reject |
| B4 | `@theme prefix(tw)` и `@theme` в `@media print` проходят | low | отклонено: префикс меняет все утилиты ядра сразу и виден в первой же сборке; правка — разбор опций `@theme` | reject |
| E4 | Tailwind вшивает токены брейкпоинтов в `@media` | maybe-false | отклонено: в контракте нет `--breakpoint-*` (`tokens.json`), а layout-токены генерирует ядро; проверить — появление такого токена в контракте | reject |
| B8, E9 (`#fade`) | приватное поле `#fade` в TSX считается hex | low | отклонено: hex-шаблон требует 3/4/6/8 hex-символов, такие имена полей редки, а единственный автор переименует; правка — разбор JS | reject |
| B9, E6, V5 | текст `style="color: red"` в строке считается атрибутом | low | отклонено: показ кода стилей в компоненте сайта маловероятен; правка — JSX-парсер, а `typescript` в зависимости ядра не добавляется (Never) | reject |
| B10, E7, V6 | `}` внутри строки обрывает поиск в `style={…}` | low | отклонено: ложноотрицательный случай со скобкой в строке значения стиля маловероятен; правка — лексер выражений | reject |
| B11, E8 (прочее) | `animationName: 'red'`, ключ `'red'`, экранирование `'red'` | low | отклонено: имя анимации или ключ, совпадающие с цветом, редки, а экранирование — намеренный обход единственным автором; правка — разбор по свойствам | reject |
| E10 | одиночный `\r` и ` ` сбивают номер строки | low | отклонено: все сканеры гейтов считают `\n`, файлы форматирует Prettier с LF | reject |
| E11, B12 | `story \`6.12\`` и перенос номера на следующую строку блок-комментария не ловятся | low | отклонено: правило ловит обычную форму, найденные в репозитории случаи пойманы; правка — нормализация блоков с картой строк | reject |
| B15 | нет записи `**Breaking:**` в `CHANGELOG.md` | false | `[Unreleased]` `CHANGELOG.md:8` пуст и у частей 6.17a–b: записи пишет выпуск (критерий 4) вместе с `/ver`, а `check:api-breaking` его требует | reject |

## Design Notes

Токен, используемый только утилитой (без `var()` в CSS ядра), сейчас не попадает в контракт вовсе:
проба темы строится из токенов контракта, а угадывать имена из кандидатов дало бы ложные обязательные
токены. Сейчас таких токенов нет (проба: все четыре токена утилит читаются и через `var()`); пробел
фиксируется в Design Notes, не в `deferred-work.md`, пока не появится пример.

Ранг для `compareTokens`: `optional` 0, `required` 1, `theme` 2; рост ранга — ломающее изменение,
`detail: now <use>`.

## Verification

**Commands:**
- `pnpm check`, `pnpm build`, `pnpm demo:packed` -- зелёные.

**Регрессии для демонстрации (поломка → красный → откат):**
- Убрать ветку `@theme` из `themeTokenProblems` → юнит-тест «только `:root`» красный. Позитивный
  контроль: тот же тест с объявлением в `@theme` зелёный.
- Классификация без компиляции Tailwind (всё `required`) → `check:api-snapshot` красный на четырёх
  токенах. Позитивный контроль: набор `theme` непуст и содержит `--color-menulink`.
- Убрать `tsx` из `SCANNED` → CLI-тест TSX красный. Позитивный контроль: тот же тест видит литерал в
  `.astro`.
- Убрать правило номеров историй → юнит-тест гейта красный. Позитивный контроль: тест версий зелёный.

**Результат (2026-12-03):** все четыре поломки выше показаны исполнителем: соответствующий тест или
`check:api-snapshot` (на четырёх токенах) красный, файлы возвращены. После правок ревью `pnpm check`
(2834 теста), `pnpm build` и `pnpm demo:packed` — код 0.
