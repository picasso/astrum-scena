---
title: 'Типы MDX-компонентов на сайте и перезапуск dev по правке конфига'
type: 'bugfix'
created: '2026-12-03'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '676a566deae3936952c8d3f648bc2d6fe4ce04f2'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Глобальный тип `MDXProvidedComponents` из `src/components/content/mdx-authoring.d.ts`
не доходит до сайта: на него не ссылаются ни `exports`, ни `dist/index.d.ts`, а tsconfig сайта
включает только свои файлы. Поэтому в `.mdx` сайта нет ни подсказок, ни ошибок пропсов. Интеграция
читает `site.lock.yaml`, `images.public.yaml` и словари в `astro:config:setup` без `addWatchFile`.
Правка этих файлов в запущенном `astro dev` не перезапускает настройку: `origin`, `content.locales`,
проверка favicon и заголовки блоков `note`/`links` остаются старыми, пока автор не перезапустит
сервер вручную. Перезагрузку конфига в dev ничто не проверяет.

**Approach:** Ядро объявляет типы через публичную точку пакета (`exports["./mdx"]`) и подключает их
сайту через `injectTypes` в `astro:config:done`. Так ссылка попадает в `.astro/types.d.ts`, который
tsconfig сайта уже включает. Каждый файл, который читает `astro:config:setup`, регистрируется через
`addWatchFile`, и его правка перезапускает настройку Astro. Сборка упакованного демо получает две
проверки: пробу типов через `astro check` и dev-сервер, у которого правка лока меняет ответ без
ручного перезапуска. 6.19b — первая часть 6.19: запись в `UPGRADING.md` идёт под `[Unreleased]`,
релиз `0.6.19` делает 6.19a.

**Decision (владелец, 2026-12-03), критерий 4:** `astro check` (language-server 2.17) в `.mdx`
проверяет только frontmatter, тело с JSX он не проверяет. Поэтому типы проверяются пробой `.ts` в
упакованном демо: она обращается к `MDXProvidedComponents['WrapAround']` по шаблону `_components`
MDX language server. `astro check` падает на неверном пропсе и проходит на верном. Критерий 4 в
`epics.md` переписан соответственно. Неверный пропс в настоящем `.mdx` ловят сборка (`safeParse`
схем блоков) и редактор. Отдельный гейт для тела `.mdx` не делается.

**Decision (владелец, 2026-12-03), `site.yaml` в dev:** перезапуск следит за локом и прочими файлами,
прочитанными в setup. При правке `site.yaml` запущенный dev-сервер пишет в лог
`site.yaml changed; run astrum-scena config resolve` и сам ничего не перезапускает. Лок пишет только
явная команда автора.

## Boundaries & Constraints

**Always:** файлы сайта находятся от `config.root`, файлы ядра — от `CORE_ROOT`, и никогда от
`process.cwd()`. Пропсы в типах выводятся из Zod-схем блоков, а не копируются. Новое имя в `exports`
попадает в снапшот API (`pnpm api:snapshot`) и в `UPGRADING.md` под `[Unreleased]`.

**Never:** не трогать ту часть `variantCssPlugin`, которая перечитывает лок для CSS. Не добавлять
зависимостей. Не менять общие правила
`config resolve`/drift-гейта.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Правка лока в dev | `astro dev`, меняется строка в `site.lock.yaml` | Astro перезапускает настройку, следующий ответ страницы несёт новое значение | — |
| Невалидный лок в dev | правка ломает схему | перезапуск падает с ошибкой схемы в логе, сервер ждёт следующей правки | ошибка схемы как при старте |
| Правка словаря | `src/i18n/<locale>.yaml` | перезапуск, новый заголовок `note` | — |
| Правка `site.yaml` | `astro dev`, меняется `site.yaml` без resolve | в логе подсказка запустить `config resolve`, перезапуска нет | — |
| Неверный пропс | проба `WrapAround position="wrong"` в упакованном демо | `astro check` падает (TS2322) | — |

</frozen-after-approval>

## Code Map

- `packages/core/src/index.ts:111-128` — `configYamlDependency`: HMR модулей конфига по локу и
  словарям. После `addWatchFile` в setup каждая такая правка и так перезапускает сервер, поэтому
  плагин удаляется, а его комментарий переезжает к новому коду.
- `packages/core/src/index.ts:211-325` — `astro:config:setup`: здесь читаются лок
  (`loadSiteConfig`, путь `siteLockPath()` от `siteRoot`, учитывает `SITE_LOCK_PATH`),
  `loadImagePublicConfig` (`IMAGES_PUBLIC_RELATIVE_PATH`) и `loadDictionaries` (файлы
  `siteDictionaryPath(locale)`). В параметрах хука есть `addWatchFile`; хук `astro:config:done` и
  `injectTypes` добавляются сюда же.
- `packages/core/src/components/content/mdx-authoring.d.ts` — источник типа. Импортирует `.ts`-схемы
  (`lib/blocks/*/schema.ts`), которые лежат в пакете (`files: src`).
- `packages/core/package.json` `exports` — добавить `"./mdx": { "types": "./src/components/content/mdx-authoring.d.ts" }`.
- `packages/core/src/index.test.ts:586` — образец вызова хука `astro:config:done` в тесте.
- `scripts/build-demo-from-pack.ts` — проверки упакованного сайта: `withProbe` (1228), `runSiteTool`
  (1385), `main` (1521). Сюда добавляются проба типов и dev-проверка.
- `scripts/build-demo-from-pack.test.ts` — юнит-тесты этих проверок.
- `api-snapshot/` и `pnpm api:snapshot` — снапшот экспортов.
- `.github/workflows/site.yml:108` — `typecheck` упакованного демо в CI (job `demo`).

## Tasks & Acceptance

**Execution:**

- [x] `packages/core/package.json` — добавить `exports["./mdx"]` (только `types`), чтобы у типа была
  публичная точка.
- [x] `packages/core/src/index.ts` — в `astro:config:setup` вызывать `addWatchFile` для лока,
  `images.public.yaml` и словаря каждой локали (абсолютные пути от `siteRoot`). Удалить
  `configYamlDependency`. Добавить хук `astro:config:done`:
  `injectTypes({ filename: 'mdx.d.ts', content: '/// <reference types="@picasso-ai/astrum-scena/mdx" />' })`.
- [x] `packages/core/src/index.test.ts` — тест: setup регистрирует ровно эти пути (с
  `SITE_LOCK_PATH` тоже), а `config:done` вводит ссылку на `./mdx`.
- [x] `scripts/build-demo-from-pack.ts` (+ test) — проба типов: `withProbe` пишет `src/mdx-probe.ts`
  с верным и неверным вызовом, `astro check` должен упасть на неверном с TS2322, а с одним верным
  пройти. Dev-проверка: `astro dev` упакованного сайта на свободном порту; страница содержит строку
  из лока; правка этой строки в локе; опрос до появления нового значения (тайм-аут); сервер
  останавливается, лок восстанавливается.
- [x] `packages/core/src/index.ts` (+ test) — хук `astro:server:setup`: `server.watcher.add(<site.yaml>)`;
  на `change` этого файла `logger.warn('site.yaml changed; run astrum-scena config resolve')`.
- [x] `pnpm api:snapshot`, `packages/core/UPGRADING.md` и `CHANGELOG.md` под `[Unreleased]`;
  `epics.md`: критерий 4 уже переписан при планировании. Записи deferred-work о MDX-типах, `addWatchFile` и
  dev-проверке закрываются (`closed_by`).

**Acceptance Criteria:**

- [x] В упакованном демо `.astro/types.d.ts` ссылается на типы `@picasso-ai/astrum-scena/mdx`, и
  проба с неверным пропсом `WrapAround` даёт ошибку `astro check`, а с верным — нет.
- [x] Правка `site.lock.yaml` в запущенном `astro dev` упакованного демо меняет ответ страницы без
  ручного перезапуска; проверка идёт в `pnpm demo:packed` (CI, job `demo-site`).
- [x] Подмена пути в `addWatchFile` (например, на `site.yaml`) роняет dev-проверку.
- [x] Ровно один механизм перезагрузки конфига в dev: `configYamlDependency` удалён.

## Implementation Notes

- Отслеживаемые файлы — `setupWatchFiles` в `index.ts`: лок (`siteLockPath()`, с `SITE_LOCK_PATH`),
  `IMAGES_PUBLIC_RELATIVE_PATH` (фактически `src/generated/images-public.json`, а не
  `images.public.yaml` из Intent) и `siteDictionaryPath(locale)` каждой локали `content.locales`.
- `mdx-authoring.d.ts` получил `export {}`: в файле объявлений верхнеуровневый `MdxComponent`
  экспортируется неявно и попал бы в снапшот `./mdx`; теперь снапшот — `{}`, контракт — только
  глобальный тип.
- `scripts/lib/api-surface.ts`: `.d.ts` вне `dist/` (`./mdx`) читается как есть, а не как `.ts`.
- `packageExportProblems`: точка только с `types` не разрешается Node
  (`ERR_PACKAGE_PATH_NOT_EXPORTED`), поэтому рантайм-резолв для неё пропускается, файл `types`
  проверяется как цель `exports`.
- Dev-проверка запускает `astro dev --ignore-lock`: Astro 7.4, запущенный AI-агентом, сам уводит
  сервер в фон (отдельный процесс, который скрипт не остановит); `--ignore-lock` держит его на
  переднем плане. Без него фоновый сервер переживал проверку, дописывал `.astro/` и
  `node_modules/.vite` в `site/`, и `rmSync` временного каталога падал с `ENOTEMPTY`, скрывая
  настоящую ошибку. `stop` ждёт, пока опустеет вся группа процессов.
- `astro:server:setup` добавляет в наблюдатель Vite все файлы `setupWatchFiles` и `site.yaml`:
  Astro перезапускает настройку только по событию наблюдателя Vite, а тот видит лишь корень сайта,
  так что лок вне его (`SITE_LOCK_PATH`) иначе не перезапускал бы ничего. Подсказка о `site.yaml`
  слушает `change` и `add` (сохранение с заменой файла).
- Снапшот `./mdx` содержит члены `declare global` поставляемого `.d.ts` (`MDXProvidedComponents` с
  текстом объявления), так что переименование глобала или компонента видно `check:api-breaking`.
- Dev-проверка таймаутами укладывается в джоб CI (старт 60 с, каждое ожидание 30 с, запрос 10 с);
  `stop` шлёт SIGTERM группе, через 10 с SIGKILL и ждёт исчезновения группы ограниченно; восстановление
  лока и словаря не мешает остановке сервера; ошибка `spawn` роняет старт.
- `scripts/site-yaml-readers.test.ts`: `index.ts` и его тест добавлены в разрешённые — они
  называют `site.yaml` только для подсказки в dev, не читают его.

## Spec Change Log

## Review Triage Log

Проход 1 (Codex: blind B, edge-case E, verification-gap V).

| # | Находка | Вердикт | Обоснование | Маршрут |
|---|---------|---------|-------------|---------|
| 1 | B1/E1: лок вне корня сайта (`SITE_LOCK_PATH`) не попадает в watcher Vite | medium | `astro/dist/core/dev/restart.js:33` только сравнивает событие watcher с `watchFiles` и сам ничего не добавляет в watcher; Vite следит лишь за корнем | patch: `server.watcher.add` списка в `astro:server:setup` |
| 2 | B2/E2: правка во время перезапуска теряется | low | `restart.js:20`: при `restartInFlight` событие отбрасывается, но это поведение Astro: две правки конфига за 1–2 с перезапуска редки, а исправление — очередь перезапусков в обход Astro | отклонено (low, сложное исправление) |
| 3 | B3/E3: неудачный перезапуск оставляет прежний список слежения (словарь новой локали, favicon) | low | `restart.js:107-124`: при ошибке `container.settings` не меняется; выход — повторная правка лока, который в старом списке есть; хранение кандидатов требует обходить контейнер Astro | отклонено (low, сложное исправление) |
| 4 | B4/E4: подсказка `site.yaml` не срабатывает на `add` (пересоздание файла) | low | слушался только `change` | patch: `add` тоже |
| 5 | B5: проба правит лок напрямую, а не через `config resolve`, и не проверяет `origin` | false | критерий 2 спеки — правка `site.lock.yaml`; заголовок читает модуль конфига, который без перезапуска остаётся в кэше Vite, и подмена пути пробу роняет (Verification) | отклонено |
| 6 | B6/E11/V2: между невалидным и исправленным локом страница не запрашивается | medium | `CHANGELOG.md` обещал «сервер держит прежний конфиг», а проверка этого не видела | patch: запрос страницы со старым заголовком |
| 7 | B7/E9/V3: проба MDX принимает путь пробы и `ts(2322)` из разных строк | medium | матчер проверял два `includes` по всему выводу | patch: одна строка с обоими |
| 8 | B8: правка в `.mdx` подсвечивается редактором только с `mdx.checkMdx` | low | текст `UPGRADING.md` обещал ошибку в редакторе без условия | patch: текст |
| 9 | B9: снапшот `./mdx` — `{}`, переименование глобала проходит `check:api-breaking` | medium | `exports.json` фиксировал пустой объект | patch: члены `declare global` в снапшоте |
| 10 | B10/E13: порт может занять другой процесс | low | без `strictPort` Vite уйдёт на другой порт, проба не дождётся старта и упадёт громко по `startMs`, ложного прохода нет | отклонено |
| 11 | B11/E15/V-other: `stop()` ждёт выхода до таймера SIGKILL | medium | `await exited` стоял до дедлайна | patch |
| 12 | B12/E16: сбой восстановления лока пропускает `stop()`; SIGINT родителя | low | вложенный `try/finally` тривиален — patch; обработка SIGINT отклонена: прерывание вручную, `detached` группа видна в `ps` | patch (частично) |
| 13 | B13/E12: у fetch нет тайм-аута; бюджеты близки к лимиту job (6 мин) | low | `fetch` без `signal`; 180+90+90 с | patch: `AbortSignal.timeout`, 60/30 с |
| 14 | E5: сайт уже объявляет `MDXProvidedComponents` | false | ни демо, ни ядро второго объявления не имеют (`rg MDXProvidedComponents demo` пусто), первый сайт появится в 9.3 из ядра; при конфликте ошибка громкая | отклонено |
| 15 | E6/E7: заглушки тестов возвращают не те типы | false | `index.ts` хуков не использует возвращаемых значений `injectTypes`, `watcher.add`, `watcher.on` | отклонено |
| 16 | E8: types-only export с пустой целью пропускает проверку | low | `exports` — манифест ядра под снапшотом API; цель-строка проверяется `exportTargets` | отклонено |
| 17 | E10: проба правит `SITE_LOCK_PATH` по умолчанию, а сервер читает `siteLockPath()` | low | `join(site, SITE_LOCK_PATH)` | patch: `siteLockPath()` |
| 18 | E14: у `spawn` нет обработчика `error` | low | необработанное событие роняет раннер | patch |
| 19 | E17: заголовки `note`/`links` в `.md` не обновятся после перезапуска — glob-лоадер кэширует отрендеренный HTML, замыкания плагинов не входят в дайджест | maybe-false | демо держит `:::note` только в `.mdx` (рендер на лету — проба словаря это показала); для `.md` нужно проверить правкой словаря при `:::note` в `.md` | defer (medium, не проверено) |
| 20 | E18: нет записи о других файлах, читаемых setup (контент) | false | критерии и Intent говорят о конфиге; контент Astro и так перечитывает своим watcher | отклонено |
| 21 | E19: спека называет `images.public.yaml`, код следит за `src/generated/images-public.json` | false | `IMAGES_PUBLIC_RELATIVE_PATH` — то, что читает setup; расхождение только в тексте Intent, отмечено в Implementation Notes | отклонено (правка спеки) |
| 22 | V1: создание первого словаря локали в dev не проверено | false | `restart.js:235-238`: Astro вешает тот же обработчик перезапуска на `add`, а путь каждого словаря в списке слежения проверен юнит-тестом | отклонено |
| 23 | V4: `./mdx` не закреплён как types-only | low | `typesOnlySpecifiers` пропускает только записи с единственным ключом `types`: добавление `default` вернёт его в рантайм-проверку резолвинга, где Node его разрешит, и это ещё не ошибка; вероятность и вред малы | отклонено |

## Verification

**Commands:**

- `pnpm check` — зелёный (2895 тестов, 225 файлов).
- `pnpm build` — зелёный (124 страницы).
- `pnpm demo:packed` — зелёный на итоговом дереве (после правок ревью), в логе `checking the MDX
  component types of the packed demo` и `checking that astro dev of the packed demo reloads an edit
  of the lock`; живых dev-серверов после прогона нет.
- `npx vitest run scripts/build-demo-from-pack.test.ts` — 111 passed;
  `scripts/lib/api-surface.test.ts` — 54 passed; `src/index.test.ts` (из `packages/core`) — 45 passed.
- `pnpm check` и `pnpm build` после правок ревью не перезапускались (последний прогон зелёный).

**Доказательство проверок:**

- юнит setup: в `setupWatchFiles` `siteLockPath()` заменён на `SITE_CONFIG_PATH` →
  `npx vitest run src/index.test.ts` (из `packages/core`) падает на двух тестах (набор путей и путь
  из `SITE_LOCK_PATH`); контроль — без поломки 44 passed, ожидаемый список строится из конфига демо.
- проба типов: принимается только строка диагностики, где вместе `src/mdx-probe.ts` и `ts(2322)`
  (юнит: TS2304 в пробе плюс TS2322 в другом файле — падение). Регрессия: вызов `injectTypes` в
  `astro:config:done` убран → `pnpm demo:packed` падает с
  `astro check failed on a valid MDX component probe`, в выводе
  `src/mdx-probe.ts:1:28 - error ts(2304): Cannot find name 'MDXProvidedComponents'`; контроль —
  проба с верным пропсом проходит `astro check` до пробы с неверным, а неверная падает с `ts(2322)`
  на `position: 'wrong'` (проверено и вручную в демо воркспейса).
- dev-проверка (критерий 3): в `setupWatchFiles` путь лока заменён на `SITE_CONFIG_PATH` →
  `pnpm demo:packed` падал с `astro dev still serves http://127.0.0.1:<port>/en/ without "Dev Reload
  Probe" 90000 ms after the lock changed` (прогон до шага невалидного лока; теперь та же поломка
  падает раньше, см. ниже); контроль — до правки лока страница содержит заголовок из лока и не
  содержит маркер (иначе `astro dev did not serve …`).
- невалидный лок в dev (строка матрицы): после первой страницы проверка дописывает в лок ключ
  `devReloadProbe`, ждёт в новом выводе сервера ошибку загрузчика для этого лока
  (`site.lock.yaml: devReloadProbe: unrecognized key`), затем пишет лок с маркером и требует его на
  странице — так видно, что сервер пережил неудачный перезапуск. Регрессия: та же подмена пути лока
  на `SITE_CONFIG_PATH` → `pnpm demo:packed` падает уже на этом шаге: `astro dev did not report
  "site.lock.yaml: devReloadProbe: unrecognized key" 90000 ms after the lock became invalid`.
  Контроль — учитывается только вывод после правки: юнит-тест с ошибкой, уже стоящей в логе до
  правки, падает; ожидаемый текст берётся из загрузчика, а не литералом.
- правка словаря (строка матрицы): после лока проверка открывает статью, чей `:::note` берёт
  заголовок из словаря (`/en/articles/reading-the-light/`, находится по контенту), требует там
  текущий `note.title` (из словарей ядра и сайта), ставит `note.title: Dev Reload Note` в
  `src/i18n/en.yaml` (ключа в демо нет — добавляется) и ждёт новый заголовок; словарь
  восстанавливается. Регрессия: словари убраны из `setupWatchFiles` → `pnpm demo:packed` прошёл
  шаги лока и упал: `astro dev still serves http://127.0.0.1:<port>/en/articles/reading-the-light/
  without the note title "Dev Reload Note" 30000 ms after src/i18n/en.yaml changed`. Контроль — до
  правки страница содержит прежний заголовок заметки и не содержит маркер.
