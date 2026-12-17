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
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: Импорт (`packages/migrate-wp/src/import-modes.ts`, `checkFullCandidate`) не сверяет decisions: открытые блокирующие пункты и решения без источника не останавливают `import`, их ловит только `decisions:check`.
  evidence: Codex-ревью 8.1c (blind); в `checkFullCandidate` нет вызова `reconcileDecisions`, в эталоне его нет и в `import-content.ts`.
  target: story 8-4-migrate-wp-fixes-after-epic-8
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: Оверлей утверждённого перевода (`applyApprovedTranslations`, `full-mapping.ts`) применяется после проверок публикации и меняет только `documents`, а не `snapshot`: кириллический EN-заголовок опубликованного документа может свалить кандидата до замены, а гейт читает старые поля (не проверено, оценка — medium).
  evidence: Codex-ревью 8.1c (blind, edge); решит тест с опубликованной статьёй, у которой EN-заголовок кириллический, а перевод утверждён.
  target: story 8-4-migrate-wp-fixes-after-epic-8
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: ADR-0011 (шаг 3 и абзац о `/fixcontent`) отправляет errata-петлю в скиллы `/translate` и `/fixcontent`, а они правят `src/content` и не знают ни `errata.yaml`, ни `import-translations.yaml`, так что петля по ADR обходит журнал и контракт переводов.
  evidence: Codex-ревью 8.1c, партия B (blind); `grep -rl "errata\|import-translations" packages/core/skills` пуст; текст про скиллы был в ADR до переноса.
  target: story 8-4-migrate-wp-fixes-after-epic-8
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: `translations:review` отказывается рендерить пакет при любой ошибке сверки, включая протухший `sourceDigest`, поэтому после RU-правки владелец не видит в пакете старый EN рядом с новым RU, а метка `stale` достижима только в юнит-тесте.
  evidence: Codex-ревью 8.1c, партия B (blind); `translationsReview` бросает на `report.errors`, а `reconcileTranslations` кладёт туда протухший digest; в эталоне `build-content-translations-review.ts` так же.
  target: story 8-4-migrate-wp-fixes-after-epic-8
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: `masters:match` ставит `auto-matched` по совпадению имени (`nameScore === 1`), даже если второй кандидат тоже совпал по имени, и такая пара не уходит в `review` (не проверено, оценка — medium).
  evidence: Codex-ревью 8.1c, партия C (blind, edge, `masters/match.ts:125`); решит тест с двумя мастерами, чьи имена `filenameSimilarity` оценивает в 1 для одного фото; в эталоне `match-masters.ts:115` так же.
  target: story 8-4-migrate-wp-fixes-after-epic-8
- source_spec: `_bmad-output/implementation-artifacts/epic-8-retro-2026-12-16.md`
  summary: Контракт переводов migrate-wp держит одну целевую локаль на ключ (`translations.ts`, `targetLocale`), поэтому сайт с тремя локалями переведёт только одну, а одноязычный не пройдёт `translationAction: translate` (`decisions.ts`).
  evidence: Ретро эпика 8, R9 (edge-case, проверено по `translations.ts:95-110`); адаптер qtranslate с 8.2b разрешает любое число локалей. Решает число локалей сайтов №2 и №3 по `sites-inventory.md`.
  target: epic 9
- source_spec: `_bmad-output/implementation-artifacts/spec-8-4a-release-and-migration-phase.md`
  summary: Журнал транзакции импорта без замка (замок удалён вручную) не откатывается: `acquireLock` берёт новый замок без `replacedToken`, `recoverIfNeeded` бросает «The transaction journal does not match the recoverable stale lock», а новый замок остаётся (`stopHeartbeat` не снимает его при журнале), так что ни `import`, ни откат при закрытой фазе больше не проходят (`packages/migrate-wp/src/cli/commands/import.ts`).
  evidence: Codex-ревью 8.4a (edge); путь не новый — тот же в `runWrite`, а ретро эпика 8 (R11) называет ручное удаление замка выходом из хрупкого замка, что при оставшемся журнале оставляет `src/content` наполовину заменённым до ручного восстановления из `.cache/content-import`.
  target: triage
