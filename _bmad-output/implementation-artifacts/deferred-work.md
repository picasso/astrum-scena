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
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/spec-8-4b-import-agrees-with-normalize.md`
  summary: Инвентарь decisions (`packages/migrate-wp/src/content-inventory.ts`, `galleryIds` и `aboutGalleries`) берёт медиа галерей документов и About только из `attachmentIds`, так что фото галерей из папок и по тегу не входят в сверку `documentMedia`/`aboutMedia`, а фильтр пустых галерей About сдвигает их позиции.
  evidence: Codex-ревью 8.4b (blind); 8.4b свела состав галереи в `galleryPhotoIds` только для альбомов, инвентарь документов её не зовёт (`content-inventory.ts:37-38,63-65`), код не менялся с 8.1.
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/epic-8-retro-2026-12-16.md`
  summary: Digest `source.yaml` в манифесте корпуса покрывает все ключи, а normalize читает только `media`, `roots`, `skipPages`, `taxonomies`: правка `anchors` или `placeholderMarkers` после errata-правок корпуса валит `import`/`decisions:check` и требует `normalize --bootstrap`, который их затирает (правки остаются в git).
  evidence: Повтор ретро эпика 8 (N1), `packages/migrate-wp/src/source-config-digest.ts:32-40,58`, `wordpress/normalize.ts:191`; решение владельца 2026-12-17 — чинить, когда встретится при миграции сайта №2.
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/epic-8-retro-2026-12-16.md`
  summary: `decisions:check` и `import` останавливаются на разных ошибках: `import` считает canonical-цели контракта импортированными (`importing: true`), `decisions:check` — нет, и до первого импорта падает на каждом `published`-решении («neither imported nor in the active image set»), хотя комментарий гейта обещает одинаковые ошибки; фаза 2 скилла `import-wp` запускает `decisions:check` до импорта.
  evidence: Повтор ретро эпика 8 (N2), `packages/migrate-wp/src/decisions-gate.ts:12-13,36-41`, `decisions.ts:558`, `skills/import-wp/SKILL.md:84`; решение владельца 2026-12-17 — чинить при миграции сайта №2.
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/epic-8-retro-2026-12-16.md`
  summary: Предупреждение `translations:review` о протухших переводах велит поправить текст и вызвать `translations:refresh-digest`, а refresh сохраняет `approved`, так что агент может вернуть перевод в утверждённые без взгляда владельца.
  evidence: Повтор ретро эпика 8 (N3), `packages/migrate-wp/src/cli/commands/translations.ts:76-79`, `content-translations-io.ts:84`; решение владельца 2026-12-17 — чинить при миграции сайта №2, если всплывёт.
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/spec-6-20d-lighthouse-and-page-budget.md`
  summary: Упакованное демо ставится без lockfile, поэтому новый выпуск astro, vite, tailwind или rolldown может утяжелить его страницы сверх `demo/page-budget.yaml`, и `dist check` в джобе `demo-site` покраснеет без изменения ядра.
  evidence: Implementation Notes 6.20d: упакованная сборка получила astro 7.5.2 против 7.4.2 рабочего пространства, байты страниц разошлись в обе стороны, бюджет — максимум двух сборок; дрейф зависимостей между прогонами CI не закреплён. С 2026-12-19 допуск 2% (`tolerance`) поглощает дрейф в несколько байт; открытым остаётся рост сверх 2% от нового выпуска.
  target: backlog
  seen_again: spec-v0-10-0-strict-site-checks.md -- 2026-12-21 добавление `prettier-plugin-astro` в пакеты линта упакованного демо утяжелило JS gzip статьи на 1 байт (18861 → 18862) в двух сборках подряд: девзависимость меняет разрешение зависимостей сборки без lockfile; бюджет поднят на 1 байт, причина в бандле не найдена.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-20f-accepted-findings.md`
  summary: Цвета чипов измерений (`--color-dimension-*`) не проверяет ни одна проверка: Lighthouse называет чип `li.photo__tag`, и запись ядра `.photo__tag` принимает его на любом сайте, а `astrum-scena check contrast` токены измерений не сверяет.
  evidence: Ревью 6.20f (edge-case, находка 5): `node.selector` Lighthouse берёт первый класс элемента, у чипа это `photo__tag`, как у обычного тега; совпадение только по `node.selector` закреплено в замороженной части спеки. Решение владельца 2026-12-20 (вариант A): запись ядра покрывает и чипы, запись демо убрана, проверку токенов измерений в `check contrast` — в бэклог.
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-10-1-live-check-docs-and-links.md`
  summary: `validateRedirects` (`packages/core/src/lib/redirects/contract.ts`) не вызывает ни одна команда, только его тесты, поэтому контракт `public/_redirects` (один переход, только 301, пометка `# owner-approved-unlisted` перед правилом на скрытую страницу) на сайте не проверяется; подключить его к `dist check` или удалить.
  evidence: Разбор ревью 0.10.1 (2026-12-22): поиск по `packages`, `scripts` и `e2e` находит вызовы только в `contract.test.ts`; `dist check` через `redirectIssues` (`lib/built-site/seo.ts:267`) сверяет лишь корневое правило, источники из sitemap и то, что цель построена. Подключение может сделать красным работающий сайт, тогда выпуск ломающий.
  target: backlog
