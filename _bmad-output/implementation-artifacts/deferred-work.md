# Deferred Work

Спеки эпиков 1–5 (`spec-1-*`…`spec-5-*`, `spec-epic-*`, `spec-pre-core-fixes`), их контексты и closeout, а также
документы сайта из `docs/` (бриф, аудит, архитектура, роадмап, RUNBOOK, `migration/`, `plans/`, `reference/`,
legacy-аудиты, авторский голос, CSS-бюджет и замеры CI) — в репо сайта.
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
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1d-migrate-wp-gates-and-docs.md`
  summary: Ни руководство `packages/core/docs/migration.md`, ни README migrate-wp не описывают форматы входов миграции (`content-decisions.yaml`, `album-editorial.yaml`, `photo-editorial.yaml`, `taxonomy-aliases.yaml`, `import-translations.yaml`, `publication-input.yaml`, `errata.yaml`) — ни схемы, ни примера, так что сайт с одним экспортом не дойдёт до первого импорта по документации.
  evidence: Codex-ревью 8.1d (blind); README перечисляет файлы одной строкой назначения, руководство велит «написать» контракты; форматы перестраивает 8.2 (адаптеры и конфиг миграции), поэтому описывать их нужно там.
  target: story 8-2-migration-source-adapters
