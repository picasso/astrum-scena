# Deferred Work

Спеки эпиков 1–5 (`spec-1-*`…`spec-5-*`, `spec-epic-*`, `spec-pre-core-fixes`), их контексты и closeout, а также
документы сайта из `docs/` (бриф, аудит, архитектура, роадмап, RUNBOOK, `migration/`, `plans/`, `reference/`,
legacy-аудиты, авторский голос, CSS-бюджет и замеры CI) — в репо сайта.

- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-isolate-migration-zone.md`
  summary: `content:import:full --check` не проходит в рабочем режиме (ADR-0012): ожидаемая full-проекция расходится с отредактированным `src/content` (дрейф отчёта `docs/migration/s12-import-report.md` / `migration/data/s12-import-report.json`, `sunrises-for.yaml`, статей) и ссылается на отсутствующие документы (например `src/content/articles/anime.en.md`), а `content:decisions:check` — на расхождении `docs/migration/s12-content-review.md`; починить full `--check` под рабочий режим (или переопределить его роль в `import-wp`).
  evidence: на `baseline_commit` b76b5c4 и после переноса набор дрейфов/отсутствующих файлов full `--check` совпадает поэлементно (45 строк, отличается только путь отчёта), сгенерированные артефакты байт-идентичны; после переноса первой ошибкой стал `docs/migration/s12-import-report.md`, потому что новый путь `migration/data/…` сортируется после `docs/…`.
  target: story 8-1-migrate-wp-package
- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-isolate-migration-zone.md`
  summary: В errata-процедуре `docs/08-content-model.md` и ADR-0011 `content:import:full` стоит до починки `sourceDigest` перевода; если импортёр отвергает approved-перевод с протухшим digest, порядок шагов неверен (medium, не проверено).
  evidence: Codex-ревью 2.4 (blind); решит прогон `verifyTranslation` (`migration/lib/translations.ts`) на approved-переводе после правки RU-тела.
  target: story 8-1-migrate-wp-package
- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-isolate-migration-zone.md`
  summary: Генераторы review-пакетов и отчётов импорта пишут старые пути `data/migration/…` (`migration/lib/translation-review.ts:130`, `migration/lib/decisions-review.ts:50`, `migration/scripts/import-content.ts:285,442`); исправить при выносе migrate-wp вместе с регенерацией `docs/migration/*`.
  evidence: Codex-ревью 2.4 (edge); правка меняет вывод импортёра и tracked-доки, что история 2.4 запрещала.
  target: story 8-1-migrate-wp-package
- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-isolate-migration-zone.md`
  summary: `loadContentInventory` (`migration/lib/content-inventory.ts`) не покрыт тестом загрузки из перенесённых путей; откат путей ловится только ручным `content:decisions:check`.
  evidence: Codex-ревью 2.4 (verification-gap); тесты решений строят inventory вручную (`migration/lib/decisions.test.ts:12`).
  target: story 8-1-migrate-wp-package
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-4-deferred-fixes.md`
  summary: Тест смены языка в `e2e/navigation.spec.ts` ищет переключатель в шапке на desktop независимо от `menu.lang`; при допустимом `menu.lang: off` на двуязычном сайте e2e падает — учитывать режим из конфига или идти через переключатель в футере.
  evidence: Codex-ревью epic-4-deferred-fixes (blind #4); так было и до правки (`git show 4d1a779:e2e/navigation.spec.ts`, `switchLanguageVia` — `getByRole('banner')`), `site-header.astro:171` не рендерит переключатель при `menu.lang === 'off'`.
  target: story 6-18-shell-and-gallery-ui-fixes
- source_spec: `_bmad-output/implementation-artifacts/spec-5-4-split-css-shell-components.md`
  summary: Полноэкранное меню может не прокручиваться, когда пункты не помещаются в низкий или увеличенный вьюпорт (не проверено, предполагаемая серьёзность medium).
  evidence: Codex-ревью 5.4 (blind B3), не проверено: открыть меню на вьюпорте ~360px высотой или при зуме 200% и проверить доступность последних пунктов.
  previous_deferred_to: Story 5.12 (меню на нативном скрипте) -- подтверждено в spec-5-8-restore-broken-contracts-before-extraction.md: `.menu-overlay-panel` — `position: fixed; inset: 0` с центрированием и без `overflow-y`, содержимое 385px; при высоте 300px (телефон в альбомной ориентации, зум 200%) верх и низ меню обрезаны и недостижимы. Правка меняет вывод, а 5.12 переписывает это меню.
  deferred_to: BK15 — docs/backlog/bk15-menu-short-viewport.md; перенос меню 5.12 сохранил геометрию, исправление остаётся открытым.
  target: story 6-18-shell-and-gallery-ui-fixes
- source_spec: `_bmad-output/implementation-artifacts/spec-5-4-split-css-shell-components.md`
  summary: Гамбургер в светлой теме окрашен `--color-surface` (#ededed) и может теряться на белом фоне (не проверено, предполагаемая серьёзность medium).
  evidence: Codex-ревью 5.4 (blind B7), не проверено: замер контраста гамбургера на внутренней странице <1024px в светлой теме.
  previous_deferred_to: Story 5.12 (меню на нативном скрипте) -- подтверждено в spec-5-8-restore-broken-contracts-before-extraction.md: в светлой теме полоски `#fff` на белой странице (~1:1), а в легаси на светлом они `$darker-color` (`$mx-menu-bar-color-on-light`). Правка меняет светлый вид внутренних страниц <1024px — с подтверждением владельца вместе с переделкой меню.
  deferred_to: BK16 — docs/backlog/bk16-menu-light-contrast.md; нативный перенос 5.12 сохранил цвета, исправление остаётся открытым.
  target: story 6-18-shell-and-gallery-ui-fixes
- source_spec: `_bmad-output/implementation-artifacts/spec-5-10-translate-code-comments-to-english.md`
  summary: `content:import:fixture:check` и `content:decisions:check` не запускаются ни в `pnpm check`, ни в CI — по правилу `AGENTS.md` их нужно включить в джоб или удалить.
  evidence: найдено при переводе `migration/` в 5.10 (пакет 5); в цепочке `check` (`package.json:19`) и в `.github/workflows/ci.yml` этих скриптов нет.
  deferred_to: Story 8.1 — при упаковке migrate-wp подключить CLI-проверки в его CI или удалить; живой сайт миграцию не вызывает, команды здесь не запускались.
  target: story 8-1-migrate-wp-package
- source_spec: `_bmad-output/implementation-artifacts/spec-5-10-translate-code-comments-to-english.md`
  summary: Устаревшие ссылки на этапы и пути в строках `migration/` — сообщения ошибок «plan 7» и «S8 importer» в `decisions.ts` и `import-modes.ts`, «canonical RU source» в `normalize-wordpress.ts`, заголовок `S12/4` и путь `data/migration/…` в пакетах `translation-review.ts` и `decisions-review.ts` (под drift-проверкой).
  evidence: 5.10 переводит комментарии, имена тестов и русские сообщения CLI; английские строки и отчёты для владельца вне её объёма, гейт строки не проверяет.
  deferred_to: Story 8.1 — обновить вывод и регенерировать отчёты при упаковке migrate-wp; импорт и отчёты в закрытии эпика 5 не меняются.
  target: story 8-1-migrate-wp-package
- source_spec: `_bmad-output/implementation-artifacts/spec-5-10-translate-code-comments-to-english.md`
  summary: Возможный мёртвый код — `editHtmlAnchorHref` (`errata-edit.ts`, только тесты), `countRussianLetters`/`containsRussian` (`language.ts`, только `migration/`), повторные replace в `stripPresentation` (`importer.ts`), непрочитанный `translations` из `checkFullCandidate`, `DecisionInventory.masterExcluded`, скрипты `content:translations:draft` и `content:translations:refresh-digest` без вызывающих.
  evidence: исполнители пакетов 2 и 5 не нашли вызывающих при переписывании комментариев; код в 5.10 не менялся.
  deferred_to: Stories 6.2 / 8.1 — перепроверить фактических потребителей при переносе живого кода и migrate-wp; это гипотеза долга, автоматического удаления нет.
  partial_by: spec-6-2-c3-epic-5-debt.md -- в ядре подтверждено и удалено: `language.ts` (`containsRussian`, `countRussianLetters` — вызывающие только в `migration/` исходника) и `editHtmlAnchorHref` с `locateAnchorParts` (вызывающих нет ни в ядре, ни в исходнике, skill `factcheck-apply` его не называет); остальные экспорты `errata-edit.ts` живые (skill `factcheck-apply`, `translation-freshness.ts`) и покрыты перенесённым тестом. Осталось для 8.1: `stripPresentation` (`importer.ts`), `translations` из `checkFullCandidate`, `DecisionInventory.masterExcluded`, скрипты `content:translations:draft`/`refresh-digest` — код миграции в ядро не переносится.
  target: story 8-1-migrate-wp-package
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a3-core-source-gates.md`
  summary: `AGENTS.md` (блок `bmad:context`) описывает `pnpm check` как «typecheck, unit tests, format, markdown lint and both gates» и называет `code-style.mdc` «Style rules no linter enforces yet» — дописать `pnpm lint`, пять гейтов A3 и `pnpm layout:tokens` через `bmad-project-context`.
  evidence: ревью A3 (B1): после A3 в `pnpm check` идут `lint`, `check:{color-literals,css-layers,code-comments,pages,layout-tokens}`; правка — файл контекста агентов, вне diff истории.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a3-core-source-gates.md`
  summary: Списки `ADAPTERS`/`COMPUTATIONS` в `eslint.config.mjs` не связаны с файлами `packages/core/src/lib/` — тест, что каждая запись существует, иначе переименование модуля молча снимает его границу импортов.
  evidence: ревью A3 (B4, V3): все 31 модуль существуют сейчас; `scripts/eslint-config.test.ts` проверяет синтетические пути и копию списка; так же было в исходнике.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a2-port-core-code.md`
  summary: Типы MDX-компонентов (`MDXProvidedComponents` в `packages/core/src/components/content/mdx-authoring.d.ts`) не доходят до сайта — вывести их через публичную точку пакета (например, `/// <reference>` из типов `exports` или отдельный `./mdx` в `exports`) и проверить автодополнение и ошибки пропсов в `.mdx` сайта; естественное место — 6.3 (MDX-компоненты — публичный API).
  evidence: ревью A2 Codex (CB1): в исходнике `tsconfig.json` включал `**/*` вместе с `src/`, в пакете ни `exports`, ни `dist/index.d.ts` на файл не ссылаются, а `tsconfig` демо включает только свои файлы; тест `mdx-authoring.test.ts` подключает файл явно и разрыв не видит.
  target: story 6-19-content-skills-and-dev-loop
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a2-port-core-code.md`
  summary: Интеграция читает `site.yaml` в `astro:config:setup` без `addWatchFile`, поэтому правка `origin` или `content.locales` в dev не перезапускает настройку Astro — зарегистрировать файл конфига сайта через `addWatchFile`.
  evidence: ревью A2 Codex (CB2, CE2): `packages/core/src/index.ts:112-113`; так же было в исходнике (`astro.config.mjs` читал секции на верхнем уровне), поэтому не регрессия A2.
  target: story 6-19-content-skills-and-dev-loop
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a2-port-core-code.md`
  summary: Сборка демо из tarball идёт на пустом контенте — в части C проверить на синтетическом наполнении построитель коллекций (статьи, альбомы, фото), исключения unlisted в sitemap, `_redirects`/robots/CSP из `siteFiles`, слайдер главной и страницу фото при `astro build --root` с cwd ≠ корень сайта.
  evidence: ревью A2 Codex (CB9, CB10, CV2, CV3, первый запуск — featured и photo-page): `scripts/build-demo-from-pack.ts` проверяет только список страниц, а у демо нет фото, альбомов, статей и `featured` (`demo/README.md`); подмена `siteRoot` на `process.cwd()` в `photo-page.ts` или пустой набор unlisted в sitemap прошли бы.
  partial_by: spec-6-2-c1-demo-locales-and-text-content.md (статьи и страницы двух локалей собираются из tarball, проверка — страницы `privacy`, статьи и курса), spec-6-2-c2b-demo-images.md (страницы альбомов и фото обеих локалей, `<picture>` с AVIF/WebP `srcset` на `/media/`, файлы всех `/media/…` в `dist`, слайдер главной); unlisted в sitemap и `_redirects`/robots/CSP не проверены
  target: story 6-17-site-guards
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a2-port-core-code.md`
  summary: Перезагрузка `site.yaml`/`seo.yaml` в dev (`configYamlDependency` в `packages/core/src/index.ts:90`) ничем не проверена — в части D добавить проверку с запущенным dev-сервером: правка YAML меняет ответ без перезапуска.
  evidence: ревью A2 Codex (CB8, CV4): `rg configYamlDependency` находит только определение; подмена ключа модуля на путь сайта прошла бы все проверки.
  target: story 6-19-content-skills-and-dev-loop
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a3-core-source-gates.md`
  summary: Раздел «What the gates check» в `.cursor/rules/code-style.mdc` обещает больше, чем проверяет `eslint.config.mjs`: запрет литералов локалей не охватывает `demo/src`, а модули `ADAPTERS` могут импортировать синглтон конфига и загрузчик — уточнить формулировки (через `bmad-project-context`, вместе с записью про `AGENTS.md`).
  evidence: ревью A3 Codex (CE14): блоки `boundaries([...])` для `scripts/**`, `demo/astro.config.mjs`, ядра и список `ADAPTERS` в `eslint.config.mjs`; правка — файл правил агентов.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/spec-6-5a-i18n-dictionaries.md`
  summary: Story 6.5 — `footer.quote` и `contacts.intro` — содержимое сайта, а не ядра: с частичными словарями сайта их текст переезжает в словарь сайта (у ядра — нейтральное значение по умолчанию или ключ без него); `moreDocuments.course.*` («More Tours» / «Другие туры») расходится с `courses.title` («Courses») — сверить подписи курсов.
  evidence: 2026-10-28 в словарях ядра `packages/core/src/i18n/{en,ru}.json` найдены личная цитата автора (`footer.quote`) и обращение от первого лица (`contacts.intro`) — вывод демо выдавал голос владельца вопреки AD-22; тексты заменены нейтральными синтетическими, гейт идентичности их не ловил (фразы нет в списке владельца).
  partial_by: spec-6-5a-i18n-dictionaries.md -- словари сайта `src/i18n/<locale>.yaml` переопределяют ключи ядра, `footer.quote` и `contacts.intro` сохраняют в ядре нейтральное значение по умолчанию, демо задаёт свой текст в своём словаре; осталось: сверка подписей курсов (`moreDocuments.course.*` против `courses.title`) — 6.6, где ключи курсов уходят в словарь модуля.
  target: story 6-18-shell-and-gallery-ui-fixes
- source_spec: `_bmad-output/implementation-artifacts/spec-6-4a-image-config-digest-fields.md`
  summary: Проекция хеша конфига изображений `digestVersion: 2` без полей, не влияющих на деривативы (`publicOrigin`/`publicPath`, `archive.ignoreDirs`, версия файла), чтобы смена домена или каталогов архива не объявляла релиз устаревшим.
  evidence: решение владельца 2026-11-08 по 6.4a — версия 1 сохраняет нынешние байты хеша; смена проекции меняет хеш у всех сайтов, это ломающий выпуск с записью `UPGRADING.md` и перезаписью дескриптора писателем без перекодирования; ревью 1 спеки 6.4a, находка 1.
  target: story 6-17-site-guards
- source_spec: `_bmad-output/implementation-artifacts/spec-6-5b-theme-tokens.md`
  summary: Токен, на котором строится утилита ядра (`--color-menulink` для `text-menulink` в `theme-toggle.astro`), должен быть зарегистрирован в `@theme` темы; объявленный только в `:root`, он проходит проверку темы, а Tailwind не генерирует утилиту, и элемент ядра молча теряет цвет.
  evidence: Codex-ревью 6.5B (blind): `themeTokenProblems` проверяет только имена, `tokens.json` не различает токены утилит и `var()`-токены; исправление — отдельный вид записи в публичном списке (например `theme`) и проверка области `@theme`, то есть изменение снапшота API. До 6.5B проверки тоже не было; вероятное место — 6.5C (точки замены опираются на контракт токенов).
  target: story 6-17-site-guards
- source_spec: `_bmad-output/implementation-artifacts/spec-6-7a-core-cli-skeleton.md`
  summary: Гейт `css-layers` не распознаёт импорт порядка слоёв ядра из входного стиля тонкого сайта: спецификаторы пакета игнорируются, а путь через симлинк pnpm в `node_modules` может не совпасть с реальным путём ядра (`packages/core/src/cli/css-layers.ts:47`); не проверено, оценка — medium.
  evidence: Codex-ревью 6.7A; у демо нет своих `@import` в `demo/src` (тема подключается из `global.css` ядра), поэтому упакованное демо гейт проходит. Решит проверка, нужен ли тонкому сайту собственный входной стиль по лестнице кастомизации (AD-24), — тогда нужен публичный импорт порядка слоёв, который гейт распознаёт.
  target: epic 9
- source_spec: `_bmad-output/implementation-artifacts/spec-6-7a-core-cli-skeleton.md`
  summary: Гейт `color-literals` сканирует только CSS и Astro, поэтому литерал цвета во inline-стиле TSX-компонента сайта проходит незамеченным (`packages/core/src/cli/commands/check-color-literals.ts:9`).
  evidence: Codex-ревью 6.7A; набор расширений перенесён из `scripts/check-color-literals.ts` без изменений, так что пробел давний, но теперь гейт работает на сайтах, где TSX-компоненты правдоподобны.
  target: story 6-17-site-guards
- source_spec: `_bmad-output/implementation-artifacts/spec-6-7d-site-skills-and-presets.md`
  summary: Skill `factcheck` первым шагом Phase 0 запускает пишущий `astrum-scena content factcheck extract` до чекпоинта владельца, хотя общие правила (`astrum-scena-shared/safety.md`) требуют явного «да» перед изменением файлов; оценка — low.
  evidence: ревью 6.7D, пакет 1 (Codex blind); `packages/core/skills/factcheck/SKILL.md:82`; шаг перенесён из исходного skill'а, где `extract` тоже идёт первым; решить, считать ли синхронизацию леджера служебной записью или вынести её за чекпоинт.
  target: story 6-19-content-skills-and-dev-loop
- source_spec: `_bmad-output/implementation-artifacts/spec-6-7d-site-skills-and-presets.md`
  summary: Skill `factcheck-apply` после остановки между правкой эталонной локали и зеркалированием в переводы при повторном запуске пропускает находку целиком, и переводы остаются без исправления; оценка — low.
  evidence: ревью 6.7D, пакет 1 (Codex blind); `packages/core/skills/factcheck-apply/SKILL.md:108` — шаг 1 пропускает уже применённую в эталоне находку, шаг 5 (зеркало) не достигается; поведение исходного skill'а.
  target: story 6-19-content-skills-and-dev-loop
- source_spec: `_bmad-output/implementation-artifacts/spec-6-7d-site-skills-and-presets.md`
  summary: Skill `factcheck-apply` не убирает из контента end note, чьё решение после применения сменилось на отклонённое или отложенное, если у документа не осталось принятых end notes; оценка — low.
  evidence: ревью 6.7D, пакет 1 (Codex blind); `packages/core/skills/factcheck-apply/SKILL.md:96` — Phase 0 выбирает только документы с принятыми actionable-находками; поведение исходного skill'а; исправление — включать в сверку документы с управляемым регионом end notes.
  target: story 6-19-content-skills-and-dev-loop
- source_spec: `_bmad-output/implementation-artifacts/spec-6-10a-localized-data-shapes.md`
  summary: Заголовки записей `UPGRADING.md` и пункт `**Breaking:**` в `CHANGELOG.md` для 6.10a — списки ~60 имён снапшота (`title.(keys)`, `site.privacy.controller.name.en` …), нечитаемые для владельца сайта; нужен гейт `check:api-breaking`, принимающий префикс или шаблон (`title.*`), либо имена отдельным списком под человеческим заголовком; оценка — medium.
  evidence: ревью 6.10a (blind #6); `scripts/check-api-breaking.ts` (`unnamedBreaking`, `unannouncedBreaking`) сверяет точные имена изменений снапшота с заголовками `### <names>`, а смена `{en, ru}` на запись по локалям даёт по три-четыре имени на каждое поле.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/spec-6-10a-localized-data-shapes.md`
  summary: `categories[].label`, `places[].name`, `tags[].label` и `copy.description` слайда `featured` принимают пустую строку в активной локали, и сборка выводит пустой чип или имя места; у подписей `site.yaml` и в `idBase` пустое запрещено; оценка — low.
  evidence: ревью 6.10a (blind #8); так было и до 6.10a (`localizedTextSchema` — `z.string()` без `min(1)`); исправление — `required: true` у этих полей в `lib/content/schemas.ts` с проверкой демо и реального сайта.
  target: story 6-18-shell-and-gallery-ui-fixes
- source_spec: `_bmad-output/implementation-artifacts/spec-6-11b-non-geographic-dimension.md`
  summary: Критерий 6.11 №4 — вывод на реальном конфиге исходного сайта не меняется — проверен только тестами умолчаний: исходный сайт ещё на старой раскладке без `site.yaml`, пробной сборки в 6.11a и 6.11b не было.
  evidence: решение владельца 2026-11-26 при закрытии 6.11: проверка на реальном сайте — при его переводе на ядро.
  deferred_to: Story 9.3 — пробная сборка сайта на ядре: таксономия из умолчаний, без `dimensions`, вывод страниц и хеш изображений прежние.
  target: epic 9
- source_spec: `_bmad-output/implementation-artifacts/spec-6-12-generated-demo-photos.md`
  summary: Контекст эпика 6 (`epic-6-context.md`) расходится с решениями истории 6.12 о фото демо.
  evidence: Строки о фото демо требуют ручной генерации владельцем, запрещают узнаваемые места, ждут даты из EXIF и понижения максимального размера, а 6.12 генерирует кадры агентом с утверждением владельца, допускает сходство с известными местами, оставляет дату в yaml и использует ограниченный апскейл; файл — контекст агентов, поэтому отложено.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/spec-6-12-generated-demo-photos.md`
  summary: `sizes` ячеек Gallery `rect`/`square` и Wrap Around не учитывает обрезку `object-fit: cover`, а `wrapAroundSizes` зашивает prose 680 px.
  evidence: панорама 3:1 в квадратной ячейке 300 px показывает треть кадра и требует ~900 px исходника на 1×, `sizes` обещает 300; при `layout.prose` ≠ 680 Wrap Around считает от 648.
  target: story 6-18-shell-and-gallery-ui-fixes
- source_spec: `_bmad-output/implementation-artifacts/spec-6-12-generated-demo-photos.md`
  summary: на контейнере 640–830 px мозаика описания альбома (до 480 px) оставляет тексту меньше 320 px.
  evidence: `album-intro.css` прячет мозаику только до 639 px, а `mosaicLayout` считает по шапке 1024 px; проверить замером ширины `.album-intro__text` при 700 px.
  target: story 6-18-shell-and-gallery-ui-fixes
- source_spec: `_bmad-output/implementation-artifacts/spec-6-12-generated-demo-photos.md`
  summary: мозаика описания альбома остаётся выше текста, когда и при сужении до 320 px минимальные плитки не помещаются.
  evidence: шесть фото и текст в четыре строки при 320 px дают мозаику 118 px рядом с текстом 96 px; правило владельца убирает мозаику только у текста короче трёх строк.
  target: story 6-18-shell-and-gallery-ui-fixes
- source_spec: `_bmad-output/implementation-artifacts/spec-6-13-core-written-files-and-the-site-formatter.md`
  summary: пресет Prettier ядра, подключённый строкой (`.prettierrc.json` или ключ `prettier` в `package.json`), не применяется вовсе, хотя `install` принимает такую ссылку как расширяющую пресет.
  evidence: `presets/prettier.mjs` экспортирует только `astrumScenaPrettier` без default, а Prettier берёт shared config по строке из default-экспорта; `configs.ts` считает конфиг своим, если текст содержит спецификатор.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/spec-6-13-core-written-files-and-the-site-formatter.md`
  summary: сайт, который расширяет пресет и задаёт `useTabs: false` или `endOfLine: 'crlf'`, получает переписанные `prettier --write .` дескриптор релиза и CSS токенов раскладки, после чего падают гейты `images-policy` и `layout-tokens`.
  evidence: эти файлы писатели выдают в форме пресета, но пресет их не закрепляет; находка ревью Codex 6.13 (B6), существовала до истории.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/spec-6-16-release-gates.md`
  summary: файл с утечкой, добавленный и удалённый внутри PR, попадает в историю `main` merge-коммитом, а `check:identity` и `check:local-paths` видят только итоговое дерево.
  evidence: ruleset разрешает только merge-коммит, поэтому все коммиты ветки входят в `main`; гейты дерева сканируют `git ls-files`, а `check:publication-tree` — только сирот-снимок; так было и до 6.16 для любого PR (ревью Codex 6.16, пакет B, B6 и C18).
  target: triage
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: гейт комментариев не ловит номера историй: `STAGE_REFERENCE` знает только `S\d`, `EH-*` и `AD-*`, а в тестах уже есть «story 6.12» и «(6.4, part D)».
  evidence: ретро эпика 6, A8: `scripts/lib/code-comments.ts:40`; `loader.test.ts:322`; `lock.test.ts:364`.
  target: story 6-17-site-guards
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: ядро перезаписывает `vite.build.assetsInlineLimit`, заданный сайтом в `astro.config`.
  evidence: ретро эпика 6, R7 (PLAUSIBLE, 6.15 × конфиг сайта): `packages/core/src/index.ts:~281`.
  target: story 6-17-site-guards
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: обёртки `functions/` контактного обработчика не ставит `install`, их копируют из README; сайт без них собирается зелёным, а форма отвечает ошибкой.
  evidence: ретро эпика 6, R8 (CONFIRMED, 6.14 × 6.7 install): README ядра; `contact-readme.test.ts` проверяет только текст README.
  target: story 6-17-site-guards
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: favicon — заглушка SVG (`TODO(favicon)`); сайт не может положить свой файл favicon.
  evidence: ретро эпика 6, S14: `packages/core/src/layouts/html-shell.astro:70`; ни одна история это не покрывала.
  target: story 6-18-shell-and-gallery-ui-fixes
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: одноязычный вариант проверяется CLI только с опорной `en`; сайт с одним `ru` или `de` (где `/status/` показывает служебный английский) не собирается ни разу.
  evidence: ретро эпика 6, R5 (CONFIRMED, пробел покрытия, 6.10 × 6.11 × CLI): `build-demo-from-pack.ts:641,1234-1244`; `config/locale-schema.ts:61-64`.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: `z.config({ jitless: true })` глобален для экземпляра zod, который сайт получает из `astro/zod`, и нигде не задокументирован.
  evidence: ретро эпика 6, R6 (CONFIRMED, 6.15 × схемы сайта): `packages/core/src/config/zod-jitless.ts:7`; решение ретро — задокументировать.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: `scripts/build-demo-from-pack.ts` разрастается в god-file: упаковка, сборка для e2e и CI, ~30 приёмочных `assert*` и негативные сценарии в одном файле; блок `try/buildInto/finally rmSync` скопирован шесть раз.
  evidence: ретро эпика 6, A1: 1265 строк, тест — 1568; `scripts/build-demo-from-pack.ts:1174-1248`, `:1195-1244`.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: `scripts/lib/api-surface.ts` смешивает извлечение поверхности, диф схем, разбор аргументов и разбор CHANGELOG; `upgrading.ts` тянет его ради одного markdown-хелпера.
  evidence: ретро эпика 6, A2: 1390 строк; `scripts/lib/api-surface.ts:198-306,953-1115,1327-1390`; `scripts/lib/upgrading.ts:1`.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: дублирование в `scripts/`: `repositoryFiles()` скопирован в четыре гейта, парсер флага-значения — в пять скриптов и ведёт себя иначе, чем парсер CLI ядра; три обёртки `git`; guard главного модуля — в ~10 скриптах.
  evidence: ретро эпика 6, A3: `check-identity.ts:21`, `check-local-paths.ts:15`, `check-code-comments.ts:24`, `check-taxonomy-readers.ts:43`; `api-surface.ts:748`, `check-api-breaking.ts:37`, `build-demo-from-pack.ts:1165`, `lib/site-root.ts:9`, `write-demo-masters.ts:18`; `cli/run.ts:148`.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: необязательное чтение файла сайта написано руками трижды в обход `readYaml`, без пути файла в ошибке.
  evidence: ретро эпика 6, A4: `lib/featured.ts:38-48`; `lib/blocks/gallery/image-sets.ts:94-103`; `cli/images/place-gps-bounds.ts:80-91`; `config/yaml-file.ts:9`.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: три формата ошибок схемы: `validate()`, ручное форматирование в `place-gps-bounds.ts` и сырой `error.message`.
  evidence: ретро эпика 6, A5: `cli/images/place-gps-bounds.ts:63-69`; `lib/variant-css.ts:75-76`.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: слой config зависит от modules, а тот читает ФС (`node:fs`), поэтому каждый импортёр `siteSchema` тянет fs.
  evidence: ретро эпика 6, A6: `config/site-schema.ts:8`; `config/lock.ts:13`; `modules/registry.ts`.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: четыре соглашения для фикстур тестов (`__fixtures__/`, `fixtures/`, `test-fixtures/`, `test-fixtures.ts`); `files` в `package.json` ядра исключает каждое по отдельности.
  evidence: ретро эпика 6, A7: `packages/core/package.json`.
  target: epic 7
