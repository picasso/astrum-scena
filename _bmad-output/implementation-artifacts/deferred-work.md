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
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: одноязычный вариант проверяется CLI только с опорной `en`; сайт с одним `ru` или `de` (где `/status/` показывает служебный английский) не собирается ни разу.
  evidence: ретро эпика 6, R5 (CONFIRMED, пробел покрытия, 6.10 × 6.11 × CLI): `build-demo-from-pack.ts:641,1234-1244`; `config/locale-schema.ts:61-64`.
  target: story 7-4-core-debt-after-epic-6
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: слой config зависит от modules, а тот читает ФС (`node:fs`), поэтому каждый импортёр `siteSchema` тянет fs.
  evidence: ретро эпика 6, A6: `config/site-schema.ts:8`; `config/lock.ts:13`; `modules/registry.ts`.
  target: story 7-4-core-debt-after-epic-6
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: четыре соглашения для фикстур тестов (`__fixtures__/`, `fixtures/`, `test-fixtures/`, `test-fixtures.ts`); `files` в `package.json` ядра исключает каждое по отдельности.
  evidence: ретро эпика 6, A7: `packages/core/package.json`.
  target: story 7-4-core-debt-after-epic-6
- source_spec: `_bmad-output/implementation-artifacts/spec-6-17b-csp-and-packed-demo-checks.md`
  summary: у ядра нет страницы 404: неизвестный путь сайта получает ответ хостинга, а не страницу в оболочке сайта с его навигацией и языком.
  evidence: решение владельца 2026-12-02 по 6.17b; в `packages/core/src/pages` и в демо нет `404.astro`, поэтому e2e CSP проверяет только, что `wrangler pages dev` отвечает на неизвестный путь 404 с заголовками общего правила `_headers`.
  target: story 7-4-core-debt-after-epic-6
- source_spec: `_bmad-output/implementation-artifacts/spec-6-18c-data-labels-and-language-e2e.md`
  summary: снимок API (`x-refinements`) не различает `localizedText(locales)` и `localizedText(locales, { required: true })`, поэтому сужение схемы до непустых текстов проходит `check:api-breaking` незамеченным.
  evidence: Codex-ревью 6.18c (blind B3): дайджест `superRefine` берётся из исходника замыкания (`scripts/lib/api-surface.ts`, `capturedSource`), а `required` — параметр, не исходник; все такие поля дают один дайджест `d6b7290780a4` в `api-snapshot/site-files.json`. Механизм был до 6.18c; в 6.18c владелец решил, что запрет пустых подписей не breaking.
  target: story 7-4-core-debt-after-epic-6
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1b-site-init-command.md`
  summary: светлая тема демо (и шаблона темы `init`, скопированного из неё) даёт текст на белом 2.71:1, ссылки 2.45:1 и текст подвала 2.32:1 — ниже 4.5:1.
  evidence: ревью 7.1b (Codex blind B15b, edge E19): `packages/core/templates/site/src/theme/theme.css:220-231`, та же палитра в `demo/src/theme/theme.css`; палитра появилась до 7.1b, шаблон её только скопировал.
  target: story 7-4-core-debt-after-epic-6
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1a-core-docs-and-api-gate.md`
  summary: сайт документации ядра на Starlight поверх md-файлов `packages/core/docs/` — боковое меню, поиск и версии по релизам ядра.
  evidence: решение владельца 2026-12-09 при перестройке 7.1a: справочник генерируется в md из схем ядра, а сайт документации — удобство поверх него, со своим деплоем и версиями; отложен, пока md-документации нет.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1d-from-scratch-check.md`
  summary: `astrum-scena <command> --help` (`init --help` и любая другая команда) печатает общий usage, а не опции команды (`--root` и другие), поэтому новый владелец узнаёт их только из `docs/reference/cli.md`.
  evidence: проверка «с нуля» 7.1d, прогон 1, пробел G5 (`7-1d-from-scratch-log.md`); поведение CLI 7.1d не меняет (Never спеки).
  target: story 7-4-core-debt-after-epic-6
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1d-from-scratch-check.md`
  summary: `astrum-scena init` в каталоге без `package.json` подсказывает `pnpm add` с пирами без диапазонов и без `pnpm approve-builds esbuild` — ту команду, от которой 7.1d увела README и getting started.
  evidence: ревью 7.1d, verification-gap V4: `packages/core/src/cli/commands/init.ts:185` печатает `SITE_PEERS.join(' ')`, `init.test.ts:240` ждёт эту строку; прогон 1 показал, что пиры без диапазонов ставят `@astrojs/react` 7.x при `^6.0.1` ядра.
  target: story 7-4-core-debt-after-epic-6
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1d-from-scratch-check.md`
  summary: с pnpm 12 `pnpm exec` до `pnpm approve-builds esbuild` не падает с `ERR_PNPM_IGNORED_BUILDS`, а только предупреждает, поэтому README и getting started («pnpm 11 or later», каждый `pnpm exec` падает до одобрения) для pnpm 12 неверны, а проверка сайта из `init` (`assertInitSite` в `build-demo-from-pack.ts`) у владельца с pnpm 12 падает.
  evidence: прогон `pnpm test:e2e:docker` 2026-12-10: во временном сайте без `packageManager` corepack поставил pnpm 12.28.0, `pnpm add` вывел «Ignored build scripts: esbuild», а `pnpm exec astrum-scena --help` вышел с 0; CI ставит pnpm 11.14.0 через `pnpm/action-setup` и этого не видит, docker-команды e2e теперь закрепляют pnpm репо.
  target: story 7-4-core-debt-after-epic-6
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1e-core-fixes-after-epic-6.md`
  summary: случайная justified-галерея считает `sizes` по среднему аспекту всего пула, а браузер раскладывает выбранную выборку, поэтому квадратная ячейка может прийти вдвое мельче.
  evidence: Codex-ревью 7.1e (blind B6): `build-data.ts` (`averageAspect` пула) против `ui/gallery-coordinator.ts:193`; пример — 648px, gap 16, пул из двух квадратов и двух 3:1, `sizes` 158px при ячейке 316px; было до 7.1e.
  target: story 7-5-image-sizes-match-css-layout
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1e-core-fixes-after-epic-6.md`
  summary: justified-галерея без JS (flex-раскладка) может рисовать ячейки шире, чем обещает `sizes`.
  evidence: Codex-ревью 7.1e (blind B7): `gallery.astro:258` против `gallerySizes`; 800px, gap 16, четыре 3:2 при `columns: 3` — первая строка две по 392px, `sizes` ~261px; было до 7.1e.
  target: story 7-5-image-sizes-match-css-layout
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1e-core-fixes-after-epic-6.md`
  summary: сетка MoreDocuments делит ширину на `columns`, хотя ниже 720px контейнера `card-grid.css` раскладывает `auto-fit`, и карточка рисуется шире подсказки.
  evidence: Codex-ревью 7.1e (blind B9, edge E5, verification-gap): `sizes.ts` `moreDocumentsSizes` против `card-grid.css:10`; prose по умолчанию, четыре колонки, gap 16 — `sizes` 170px при треках 316px; формула была до 7.1e.
  target: story 7-5-image-sizes-match-css-layout
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1e-core-fixes-after-epic-6.md`
  summary: masonry MoreDocuments игнорирует `width` и `columns` блока и всегда обещает 25vw.
  evidence: Codex-ревью 7.1e (blind B10): ветка masonry `moreDocumentsSizes` против `card-masonry.astro:38`; широкий блок в одну колонку на 1000px — `sizes` 250px при карточке ~968px; было до 7.1e.
  target: story 7-5-image-sizes-match-css-layout
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1e-core-fixes-after-epic-6.md`
  summary: карточки Portfolio считают колонки без числа альбомов, а `auto-fit` схлопывает пустые треки, поэтому единственная обложка приходит вдвое мельче.
  evidence: Codex-ревью 7.1e (blind B11): `cardGridColumns` против `album-cards.astro:67`; основная колонка 619px с одним альбомом — `sizes` ~302px при карточке почти во всю ширину; было до 7.1e.
  target: story 7-5-image-sizes-match-css-layout
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1e-core-fixes-after-epic-6.md`
  summary: justified-альбомы обещают фиксированные 400px на десктопе, хотя при высокой строке широкое фото рисуется шире.
  evidence: Codex-ревью 7.1e (blind B12): `SURFACE_SIZES.albumGrid` против `photo-item.astro:52`; фото 2:1 при строке 300px — 600px; литерал был до 7.1e.
  target: story 7-5-image-sizes-match-css-layout
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2a-site-drafts.md`
  summary: `check pages` не видит `.test.astro`/`.spec.astro`, а `coreRoutes` и маршрутизация Astro делают из них страницы.
  evidence: ревью 7.2a (R16): `packages/core/src/cli/commands/check-pages.ts:12` `TEST_FILE` ловит только js/ts, `integration-parts.ts:35` берёт любой `.astro`; так же для `src/pages` ядра и сайта, было до 7.2a.
  target: story 7-4-core-debt-after-epic-6
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2a2-draft-page-api-and-demo.md`
  summary: невалидный `site.lock.yaml`, записанный во время перезапуска `astro dev`, даёт 500 на каждой странице вместо работы на прежнем конфиге, потому что страницы ядра сами перечитывают lock с диска.
  evidence: полный `pnpm test:e2e` 7.2a2 упал в `assertDevReloadsLock` (`scripts/build-demo-from-pack.ts:1899`): ошибка `devReloadProbe: unrecognized key` из рендера страницы (`src/config/yaml-file.ts:59`, label null), без «Continuing with previous valid configuration». Astro 7.4 `core/dev/restart.js` `shouldRestartContainer` отбрасывает изменение watch-файла при `restartInFlight`, а `config/site.ts` читает lock при загрузке модуля. Воспроизведение: `astro dev` пакетного демо, тронуть `src/drafts/site-gear/draft.ts`, через ~150 мс записать невалидный lock — 6 из 6 запросов 500; без принудительного перезапуска проверка прошла 11 из 11. Механизм старше 7.2a2; исправление — страницы берут конфиг последнего успешного setup (виртуальный модуль), а не читают lock.
  target: story 7-4-core-debt-after-epic-6
  seen_again: spec-7-4a-core-404-page.md -- первый запуск `pnpm test:e2e` при исправлениях ревью 7.4a упал до Playwright: `assertDevReloadsLock` не дождался `/en/`, Vite терял module runner при перезапуске («transport was disconnected, cannot call fetchModule»); повторный и следующий полный прогон зелёные, изменения 7.4a dev-перезапуск не трогают.
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2a2-draft-page-api-and-demo.md`
  summary: правило стиля в `.cursor/rules/code-style.mdc` разрешает default export только в конфигах инструментов, а пресет ядра с 7.2a2 разрешает его и в `src/drafts/<id>/draft.ts`.
  evidence: ревью 7.2a2 (R9): `packages/core/src/eslint.ts` — `files: ['**/*.config.{ts,mts,cts,js,mjs,cjs}', '**/src/drafts/*/draft.ts']`; файл правил агента правится отдельно от истории.
  target: triage
- source_spec: `_bmad-output/implementation-artifacts/spec-7-3-skills-operations-guide.md`
  summary: `front-audit/SKILL.md` называет гейт `check pages` без префикса бина, поэтому гейт гайда по skills (`scripts/skills-guide.test.ts`) не видит его, и раздел `/front-audit` в `docs/skills.md` его не перечисляет.
  evidence: ревью 7.3 (R16): `packages/core/skills/front-audit/SKILL.md:62` — «`check css-layers`, `check layout-tokens` and `check pages`»; спек 7.3 запрещает менять `SKILL.md`; правка — `astrum-scena check pages` в `SKILL.md` и строка в разделе гайда.
  target: epic 7
- source_spec: `_bmad-output/implementation-artifacts/spec-7-3-skills-operations-guide.md`
  summary: черновик документа без файла одной из локалей, возможно, проходит `check content`, а сборка `/status/` требует все локали — тогда `/validate` даёт зелёные проверки и падающую сборку (не проверено, medium, если верно).
  evidence: ревью 7.3 (R17, blind); решит сборка демо с черновиком статьи без `.ru.mdx` после зелёного `astrum-scena check content`; поведение ядра старше 7.3.
  target: triage
- source_spec: `_bmad-output/implementation-artifacts/spec-7-4a-core-404-page.md`
  summary: `check:api-breaking` помечает новый ключ словаря ядра `[compatible]`, хотя сайт с локалью без словаря ядра (код из `content.catalog`) обязан добавить его в `src/i18n/<locale>.yaml`, иначе сборка падает.
  evidence: ревью 7.4a (Codex blind B1): `packages/core/src/i18n/dictionaries.ts:20-22` — ключ, которого не даёт ни один источник, роняет сборку локали; прогон `pnpm check:api-breaking` 2026-12-11 вывел `notFound.*` как `[compatible]`; так же гейт оценивал прежние ключи (`note.title`, `links.title`).
  target: story 7-4-core-debt-after-epic-6
