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
- source_spec: `_bmad-output/implementation-artifacts/spec-5-10-translate-code-comments-to-english.md`
  summary: `content:import:fixture:check` и `content:decisions:check` не запускаются ни в `pnpm check`, ни в CI — по правилу `AGENTS.md` их нужно включить в джоб или удалить.
  evidence: найдено при переводе `migration/` в 5.10 (пакет 5); в цепочке `check` (`package.json:19`) и в `.github/workflows/ci.yml` этих скриптов нет.
  deferred_to: Story 8.1 — при упаковке migrate-wp подключить CLI-проверки в его CI или удалить; живой сайт миграцию не вызывает, команды здесь не запускались.
  target: story 8-1-migrate-wp-package
  seen_again: spec-8-1b-migrate-wp-package-and-wp-parsing.md -- `normalize` в migrate-wp больше не пишет `fixtures/representative.json` (выборка по реальным WP-ID из `content-fixture.ts` не перенесена), поэтому 8.1c либо удаляет режим фикстуры, либо даёт выборку из данных сайта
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
- source_spec: `_bmad-output/implementation-artifacts/spec-6-7a-core-cli-skeleton.md`
  summary: Гейт `css-layers` не распознаёт импорт порядка слоёв ядра из входного стиля тонкого сайта: спецификаторы пакета игнорируются, а путь через симлинк pnpm в `node_modules` может не совпасть с реальным путём ядра (`packages/core/src/cli/css-layers.ts:47`); не проверено, оценка — medium.
  evidence: Codex-ревью 6.7A; у демо нет своих `@import` в `demo/src` (тема подключается из `global.css` ядра), поэтому упакованное демо гейт проходит. Решит проверка, нужен ли тонкому сайту собственный входной стиль по лестнице кастомизации (AD-24), — тогда нужен публичный импорт порядка слоёв, который гейт распознаёт.
  target: epic 9
- source_spec: `_bmad-output/implementation-artifacts/spec-6-11b-non-geographic-dimension.md`
  summary: Критерий 6.11 №4 — вывод на реальном конфиге исходного сайта не меняется — проверен только тестами умолчаний: исходный сайт ещё на старой раскладке без `site.yaml`, пробной сборки в 6.11a и 6.11b не было.
  evidence: решение владельца 2026-11-26 при закрытии 6.11: проверка на реальном сайте — при его переводе на ядро.
  deferred_to: Story 9.3 — пробная сборка сайта на ядре: таксономия из умолчаний, без `dimensions`, вывод страниц и хеш изображений прежние.
  target: epic 9
- source_spec: `_bmad-output/implementation-artifacts/spec-6-16-release-gates.md`
  summary: файл с утечкой, добавленный и удалённый внутри PR, попадает в историю `main` merge-коммитом, а `check:identity` и `check:local-paths` видят только итоговое дерево.
  evidence: ruleset разрешает только merge-коммит, поэтому все коммиты ветки входят в `main`; гейты дерева сканируют `git ls-files`, а `check:publication-tree` — только сирот-снимок; так было и до 6.16 для любого PR (ревью Codex 6.16, пакет B, B6 и C18).
  target: epic 9
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1a-core-docs-and-api-gate.md`
  summary: сайт документации ядра на Starlight поверх md-файлов `packages/core/docs/` — боковое меню, поиск и версии по релизам ядра.
  evidence: решение владельца 2026-12-09 при перестройке 7.1a: справочник генерируется в md из схем ядра, а сайт документации — удобство поверх него, со своим деплоем и версиями; отложен, пока md-документации нет.
  target: epic 9
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1b-migrate-wp-package-and-wp-parsing.md`
  summary: Разбор SQL-дампа (`packages/migrate-wp/src/wordpress/mysql-dump.ts`) молча пропускает `INSERT` с префиксом таблиц не `wp_`, со списком колонок или отступом, и корпус может выйти неполным или пустым.
  evidence: Codex-ревью 8.1b (blind, edge): регэксп заголовка и `supportedTables` знают только `wp_*`; код перенесён как есть, на сайте №1 префикс `wp_`.
  target: story 8-2-migration-source-adapters
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1b-migrate-wp-package-and-wp-parsing.md`
  summary: Обрезанный SQL-дамп, оборванный внутри `INSERT` или строки в кавычках, разбирается без ошибки (`mysql-dump.ts`), и `normalize` пишет неполный корпус.
  evidence: Codex-ревью 8.1b (blind, edge): в конце потока `parseSqlStream` не проверяет `mode` и `rowParser.complete`.
  target: story 8-2-migration-source-adapters
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1b-migrate-wp-package-and-wp-parsing.md`
  summary: Разбор qTranslate (`packages/migrate-wp/src/qtranslate.ts`) кладёт блок третьего языка (`[:de]…`) в оба языка как нейтральный текст.
  evidence: Codex-ревью 8.1b (blind, edge): ветка `else target = 'neutral'` для любого языка кроме ru/en; сайт №1 двуязычный.
  target: story 8-2-migration-source-adapters
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1b-migrate-wp-package-and-wp-parsing.md`
  summary: Пустой EN-блок qTranslate (`[:ru]Текст[:en][:]`) даёт пустой английский без `enMissing`, и пропуск перевода не попадает в quality-отчёт.
  evidence: Codex-ревью 8.1b (blind): `parseQTranslate` считает перевод присутствующим по одному маркеру `hasEn`.
  target: story 8-2-migration-source-adapters
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: Импорт (`packages/migrate-wp/src/import-modes.ts`, `checkFullCandidate`) не сверяет decisions: открытые блокирующие пункты и решения без источника не останавливают `import`, их ловит только `decisions:check`.
  evidence: Codex-ревью 8.1c (blind); в `checkFullCandidate` нет вызова `reconcileDecisions`, в эталоне его нет и в `import-content.ts`.
  target: triage
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: Оверлей утверждённого перевода (`applyApprovedTranslations`, `full-mapping.ts`) применяется после проверок публикации и меняет только `documents`, а не `snapshot`: кириллический EN-заголовок опубликованного документа может свалить кандидата до замены, а гейт читает старые поля (не проверено, оценка — medium).
  evidence: Codex-ревью 8.1c (blind, edge); решит тест с опубликованной статьёй, у которой EN-заголовок кириллический, а перевод утверждён.
  target: triage
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: Альбом строит состав и обложку только из первой галереи (`full-mapping.ts`, `source.galleries[0]`); фото остальных галерей молча теряются.
  evidence: Codex-ревью 8.1c (blind); подтверждено по коду, перенесено из эталона как есть.
  target: story 8-2-migration-source-adapters
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: Решение `restore` для медиа страницы About попадает в отчёт, но не в страницу: сериализатор снимает легаси-разметку изображения (не проверено, оценка — medium).
  evidence: Codex-ревью 8.1c (blind, `full-mapping.ts:382`); решит тест импорта About с решением `restore`.
  target: story 8-2-migration-source-adapters
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: Инлайн-изображения `wp-image-N` в документах кроме About не попадают в inventory (`content-inventory.ts`) и могут сниматься импортёром без отчёта (не проверено, оценка — medium).
  evidence: Codex-ревью 8.1c (blind, `content-inventory.ts:61`); решит синтетическая статья с инлайн-изображением.
  target: story 8-2-migration-source-adapters
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: Опубликованная статья с переводом `translate` в draft публикует легаси EN-тело, если оно латиницей (`englishBodyUntranslated` смотрит только на кириллицу) (не проверено, оценка — medium).
  evidence: Codex-ревью 8.1c (blind, edge, `full-mapping.ts:125`); решит синтетическая статья с латинским непереведённым EN.
  target: story 8-2-migration-source-adapters
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: ADR-0011 (шаг 3 и абзац о `/fixcontent`) отправляет errata-петлю в скиллы `/translate` и `/fixcontent`, а они правят `src/content` и не знают ни `errata.yaml`, ни `import-translations.yaml`, так что петля по ADR обходит журнал и контракт переводов.
  evidence: Codex-ревью 8.1c, партия B (blind); `grep -rl "errata\|import-translations" packages/core/skills` пуст; текст про скиллы был в ADR до переноса.
  target: triage
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: `translations:review` отказывается рендерить пакет при любой ошибке сверки, включая протухший `sourceDigest`, поэтому после RU-правки владелец не видит в пакете старый EN рядом с новым RU, а метка `stale` достижима только в юнит-тесте.
  evidence: Codex-ревью 8.1c, партия B (blind); `translationsReview` бросает на `report.errors`, а `reconcileTranslations` кладёт туда протухший digest; в эталоне `build-content-translations-review.ts` так же.
  target: triage
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: `masters:match` ставит `auto-matched` по совпадению имени (`nameScore === 1`), даже если второй кандидат тоже совпал по имени, и такая пара не уходит в `review` (не проверено, оценка — medium).
  evidence: Codex-ревью 8.1c, партия C (blind, edge, `masters/match.ts:125`); решит тест с двумя мастерами, чьи имена `filenameSimilarity` оценивает в 1 для одного фото; в эталоне `match-masters.ts:115` так же.
  target: triage
