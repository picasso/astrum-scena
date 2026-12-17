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
- source_spec: `_bmad-output/implementation-artifacts/epic-8-retro-2026-12-16.md`
  summary: Контракт переводов migrate-wp держит одну целевую локаль на ключ (`translations.ts`, `targetLocale`), поэтому сайт с тремя локалями переведёт только одну, а одноязычный не пройдёт `translationAction: translate` (`decisions.ts`).
  evidence: Ретро эпика 8, R9 (edge-case, проверено по `translations.ts:95-110`); адаптер qtranslate с 8.2b разрешает любое число локалей. Решает число локалей сайтов №2 и №3 по `sites-inventory.md`.
  target: epic 9
- source_spec: `_bmad-output/implementation-artifacts/spec-8-4a-release-and-migration-phase.md`
  summary: Журнал транзакции импорта без замка (замок удалён вручную) не откатывается: `acquireLock` берёт новый замок без `replacedToken`, `recoverIfNeeded` бросает «The transaction journal does not match the recoverable stale lock», а новый замок остаётся (`stopHeartbeat` не снимает его при журнале), так что ни `import`, ни откат при закрытой фазе больше не проходят (`packages/migrate-wp/src/cli/commands/import.ts`).
  evidence: Codex-ревью 8.4a (edge); путь не новый — тот же в `runWrite`, а ретро эпика 8 (R11) называет ручное удаление замка выходом из хрупкого замка, что при оставшемся журнале оставляет `src/content` наполовину заменённым до ручного восстановления из `.cache/content-import`.
  target: triage
- source_spec: `_bmad-output/implementation-artifacts/spec-8-4b-import-agrees-with-normalize.md`
  summary: Инвентарь decisions (`packages/migrate-wp/src/content-inventory.ts`, `galleryIds` и `aboutGalleries`) берёт медиа галерей документов и About только из `attachmentIds`, так что фото галерей из папок и по тегу не входят в сверку `documentMedia`/`aboutMedia`, а фильтр пустых галерей About сдвигает их позиции.
  evidence: Codex-ревью 8.4b (blind); 8.4b свела состав галереи в `galleryPhotoIds` только для альбомов, инвентарь документов её не зовёт (`content-inventory.ts:37-38,63-65`), код не менялся с 8.1.
  target: triage
