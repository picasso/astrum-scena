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
- source_spec: `_bmad-output/implementation-artifacts/spec-6-20f-accepted-findings.md`
  summary: Цвета чипов измерений (`--color-dimension-*`) не проверяет ни одна проверка: Lighthouse называет чип `li.photo__tag`, и запись ядра `.photo__tag` принимает его на любом сайте, а `astrum-scena check contrast` токены измерений не сверяет.
  evidence: Ревью 6.20f (edge-case, находка 5): `node.selector` Lighthouse берёт первый класс элемента, у чипа это `photo__tag`, как у обычного тега; совпадение только по `node.selector` закреплено в замороженной части спеки. Решение владельца 2026-12-20 (вариант A): запись ядра покрывает и чипы, запись демо убрана, проверку токенов измерений в `check contrast` — в бэклог.
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/spec-6-20f-accepted-findings.md`
  summary: Тесты ядра, которые запускают CLI или интеграцию отдельным процессом, падают по таймауту vitest 5 с (хук `afterAll` — 10 с), когда `pnpm check` идёт на нагруженной машине; у проекта `core` в `vitest.config.ts` нет своего `testTimeout`, у `scripts` — 30 с.
  evidence: Два прогона `pnpm check` 2026-12-20 при load average 5–8 (рядом работали другие приложения): 19, затем 6 таймаутов в `content-commands`, `factcheck-commands`, `images-commands`, `images-bucket`, `place-gps-bounds` и `index.test.ts`, каждый раз в других тестах, ни одной неверной проверки; те же шесть файлов отдельно — 152 теста зелёные за 34 с. Тесты 6.20f лёгкие (четыре файла за 2 с) и набор не утяжелили.
  target: backlog
  seen_again: spec-v0-9-2-a11y-and-site-checks.md -- 2026-12-21 `pnpm check` при load average 4–12: 5 таймаутов в `index.test.ts`, `activate.test.ts`, `content-commands.test.ts`, `factcheck-commands.test.ts`; те же файлы отдельно при load average 12 тоже упали по таймауту хуков, то есть нагрузка, а не изоляция — причина.
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-9-2-a11y-and-site-checks.md`
  summary: `site.yml`, джоб `live`: на push в `main` при `deploy: true` отсутствие секрета `R2_IMAGES_*` — ошибка с именем переменной, на PR и при `deploy: false` — notice, как сейчас (BK24, `docs/backlog/bk24-live-without-secrets-on-main.md`).
  evidence: решение владельца 2026-12-21 при разборе 0.9.2: сайт без секретов на `main` начнёт падать, то есть выпуск ломающий — уходит в `0.10.0` с разделом `UPGRADING.md`.
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-9-2-a11y-and-site-checks.md`
  summary: Prettier и Markdown-линт сайта в `gates` (или гейт `astrum-scena check`) с конфигами пресета ядра и скриптами шаблона `init`, без `src/content` (BK25, `docs/backlog/bk25-site-format-and-markdown-lint.md`).
  evidence: решение владельца 2026-12-21 при разборе 0.9.2: неотформатированный сайт после обновления покраснеет — выпуск ломающий, `0.10.0`; контент `src/content` не проверяется (решение владельца там же).
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-9-2-a11y-and-site-checks.md`
  summary: Гейт, который валит сайт с `live-checks: true` без `@aws-sdk/client-s3` локально, до CI, и шаг `UPGRADING.md` для созданных сайтов (часть BK20, `docs/backlog/bk20-optional-s3-peer-on-install.md`).
  evidence: решение владельца 2026-12-21 при разборе 0.9.2: 0.9.2 берёт из BK20 только `init` и документацию; гейт делает красным сайт без пакета — выпуск ломающий, `0.10.0`. Локальный `astrum-scena check` не видит вход `live-checks` workflow, поэтому гейту нужен источник правды на уровне сайта о том, есть ли у сайта бакет, который читают и локальная проверка, и CI.
  target: backlog
