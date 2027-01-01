# Deferred Work History

Закрытые записи `deferred-work.md` (с `closed_by` или `wontfix`), перенесённые без изменений; открытая работа — только в `deferred-work.md`.

- source_spec: `_bmad-output/implementation-artifacts/spec-1-1-remove-dead-code.md`
  summary: Комментарий `src/lib/content/factcheck.ts:272-279` и «Поправка к инварианту переочереди ресёрча» в ADR-0011 описывают обновление factcheck-digest на месте с маркерами `appliedAt`/`appliedDigest`, которых не существует (Story 1.2, EH-16).
  evidence: `.claude/skills/factcheck-apply/SKILL.md:14,70` прямо говорит «no `appliedAt`/`appliedDigest`, no digest refresh»; инструмент `refresh-factcheck-digest` удалён в Story 1.1, ложь существовала и до неё.
  closed_by: spec-1-2-fix-false-docs-and-comments.md
- source_spec: `_bmad-output/implementation-artifacts/spec-1-1-remove-dead-code.md`
  summary: EH-06 (`scripts/refresh-translation-digest.ts`, алиас `content:translations:refresh-digest`) не удалён в Story 1.1 и решается вместе с изоляцией миграционной зоны (Story 2.4).
  evidence: он переписывает `sourceDigest` в `data/migration/import-translations.yaml`, который проверяет `content:translations:check`, и на него опирается errata-петля ADR-0011 / `docs/08` шаг 4; замена на `translation-marker:confirm` неверна — тот пишет другое поле (`translatedFromDigest`).
  closed_by: spec-2-4-isolate-migration-zone.md
- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-fix-false-docs-and-comments.md`
  summary: Удалить мёртвые поля `decision.appliedAt`/`decision.appliedDigest` (схема, superRefine, `applied-digest-mismatch`/`applied-not-accepted` в `verifyFactcheck`), счётчик `applied` в `FactcheckCounts` и суффикс `applied:` в `factcheck-review.ts` вместе с их тестами — в Story 2.1 (фактчек на `src/content`).
  evidence: `.claude/skills/factcheck-apply/SKILL.md:14,70` — идемпотентность контентная, маркеры никто не ставит; в Story 1.2 исправлен только текст (комментарии, строка отчёта, ADR-0011), код и схема оставлены по границам истории.
  closed_by: spec-2-1-factcheck-on-src-content.md
- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-fix-false-docs-and-comments.md`
  summary: Errata-раздел `docs/08-content-model.md` (≈254-282) всё ещё предписывает править RU в `data/legacy/normalized/*.jsonl` и перегенерировать `src/content` через `content:import:full`, что противоречит ADR-0012 (рабочий режим: `src/content` правится напрямую) — переписать или пометить как режим ре-bootstrap в Story 2.4.
  evidence: противоречие существовало до Story 1.2; решение в её спеке ограничило правку раздела утверждениями о гейтах; найдено ревью прохода 1 (blind hunter).
  closed_by: spec-2-4-isolate-migration-zone.md
- source_spec: `_bmad-output/implementation-artifacts/spec-1-4-build-once-in-ci.md`
  summary: Деплой не проверяет, что `vars.PUBLIC_TURNSTILE_SITE_KEY` непуст: пустой ключ даёт production-форму, которая отвечает «challenge», а contact-e2e это не ловит (спек подменяет Turnstile-скрипт и не смотрит на `sitekey`) — добавить fail-closed проверку ключа в `gates` перед загрузкой артефакта.
  evidence: до Story 1.4 `deploy` собирал с той же переменной без проверки, а contact-e2e шёл на тестовом ключе — пробел существовал раньше; найдено ревью прохода 1 (blind hunter).
  closed_by: spec-epic-1-deferred-fixes.md
- source_spec: `_bmad-output/implementation-artifacts/spec-1-5-enforce-style-rules-in-eslint.md`
  summary: Используемые `eslint-disable` по-прежнему подавляют ошибки; правило AGENTS.md «не подавлять» не исполняемое (кандидат — `linterOptions.noInlineConfig: true`).
  evidence: Codex-ревью 1.5 — `// eslint-disable-next-line @typescript-eslint/no-explicit-any` перед `export type Unsafe = any` проходит `lint:ci`; в репо сейчас нет ни одного `eslint-disable`, AC 1.5 требовал только ошибку для неиспользуемых директив, так что это расширение сверх истории (решение владельца).
  closed_by: spec-epic-1-deferred-fixes.md
- source_spec: `_bmad-output/implementation-artifacts/spec-2-1-factcheck-on-src-content.md`
  summary: Управляемые `:::note`-заметки в ballheads, filters, photogear стоят перед блоком `:::links`, поэтому `analyzeNoteRegion` (`src/lib/content/errata-edit.ts:540`) считает регион повреждённым и `stripManagedNoteRegion` ничего не вырезает — правка заметки меняет digest перевода и фактчека, а `/factcheck-apply` не может безопасно редактировать регион.
  evidence: прогон `stripManagedNoteRegion` на трёх RU-телах возвращает исходную длину (18399/14022/14677); дефект появился, когда `:::links` стал ставиться после заметок, и затрагивает свежесть переводов независимо от истории 2.1.
  closed_by: spec-epic-2-deferred-fixes.md
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-live-data-by-reader.md`
  summary: Команды `masters:match --tracked-output data/images/masters.jsonl` в `docs/migration/s6-runbook.md` и `s6-master-reconciliation.md` перезаписывают реестр целиком и потеряют new-строки мастеров, зарегистрированных `/add-album`.
  evidence: `scripts/match-masters.ts` пишет tracked-output целиком из WordPress-сопоставления; так было и до переименования; решать в 2.4 при переносе `match-masters` в `migration/` (писать предложения отдельно или сливать с сохранением new-строк).
  closed_by: spec-epic-2-deferred-fixes.md
- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-isolate-migration-zone.md`
  summary: `docs/design/authorial-voice.md` направляет редактуру описаний и переводов в миграционные overlay (`migration/data/s10-publication-input.yaml`, `import-translations.yaml`) и запрещает правку published YAML, что противоречит ADR-0012 и skill `/translate`.
  evidence: Codex-ревью 2.4 (blind); текст был таким до переноса, история меняла только пути.
  closed_by: spec-epic-2-deferred-fixes.md
- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-isolate-migration-zone.md`
  summary: Раздел ownership в `docs/08-content-model.md` (~254) безусловно запрещает ручную правку importer-owned файлов; нужно ограничить его режимом ре-bootstrap.
  evidence: Codex-ревью 2.4 (blind); формулировка до переноса противоречит рабочему режиму ADR-0012.
  closed_by: spec-epic-2-deferred-fixes.md
- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-isolate-migration-zone.md`
  summary: `docs/08-content-model.md:157` помещает `locationAliases`/`locationDrops` в `s8-content-map.yaml`, хотя с S12/2 они в `migration/data/taxonomy-aliases.yaml`.
  evidence: Codex-ревью 2.4 (blind); `migration/data/s8-content-map.yaml` в конце сам отсылает к `taxonomy-aliases.yaml`.
  closed_by: spec-epic-2-deferred-fixes.md
- source_spec: `_bmad-output/implementation-artifacts/spec-3-3-derived-fields-via-commands.md`
  summary: `content:factcheck:merge` сохраняет `decision: accepted`, даже когда повторный ресёрч меняет `recommendation` находки, и `/factcheck-apply` может применить рекомендацию, которую владелец не принимал; нужно решение владельца: сбрасывать решение в `open` при смене `recommendationDigest` или отклонять такой merge (medium).
  evidence: Codex-ревью 3.3 (blind + edge); `mergeResearchFindings` (`src/lib/content/factcheck.ts`) берёт `current.decision` без сравнения рекомендаций. Ручной протокол до истории вёл себя так же («preserving its id and decision»), а замороженный Intent 3.3 запрещает `merge` менять `decision`.
  closed_by: spec-3-3-derived-fields-via-commands.md
- source_spec: `_bmad-output/implementation-artifacts/spec-3-3-derived-fields-via-commands.md`
  summary: Вступление review-пакета (`src/lib/content/factcheck-review.ts:119`, `docs/…/factcheck-review`) велит владельцу принимать находки правкой ledger, а теперь решения записывает `content:factcheck:decide`; обновить текст и перегенерировать пакет.
  evidence: Codex-ревью 3.3 (blind); замороженный Intent 3.3 запрещал трогать писатель пакета и сам пакет.
  closed_by: spec-3-3-derived-fields-via-commands.md
- source_spec: `_bmad-output/implementation-artifacts/spec-4-2-locales-from-config.md`
  summary: Полная сборка фикстуры с одной локалью (AC эпика «тестовая фикстура с одной локалью собирается») и производный от конфига редирект корня `public/_redirects` (`/` → `/en/`) — в 4.3, когда маршруты строятся по списку локалей.
  evidence: решение владельца по 4.2 (вопрос 4, вариант A): пока стоят деревья `src/pages/{en,ru}`, сборка с `locales: [ru]` всё равно выпускает `/en/…`; в 4.2 одна локаль проверяется тестами `lib` и SEO-артефакта.
  partial_by: spec-4-3-single-localized-route-set.md (сборка с одной локалью — `pnpm build:one-locale`; редирект `public/_redirects` остаётся за 4.4)
  closed_by: spec-4-4-site-origin-from-config.md
- source_spec: `_bmad-output/implementation-artifacts/spec-4-2-locales-from-config.md`
  summary: Представление `/status/` двуязычно по построению: английский текст при `lang` локали по умолчанию (на сайте с `ru` первой — `lang="ru"`), подписи «EN translation» при любой опорной локали, а на одноязычном сайте документы считаются «актуальными переводами»; решить язык нейтральных маршрутов и подписи свежести по локали перевода.
  evidence: Codex-ревью 4.2 (blind #6–8, vgap-other): `src/components/status/site-status.astro:119,124,130`, `src/lib/status/build-data.ts` `documentFreshness`; на этом сайте (`en` первая, опорная `ru`) вывод не меняется, проявится на сайтах №2 и №3.
  closed_by: spec-epic-4-deferred-fixes.md
- source_spec: `_bmad-output/implementation-artifacts/spec-4-4-site-origin-from-config.md`
  summary: Выводить `rights.webStatement` (`<origin>/rights/`) и `rights.source` в `config/images.yaml` из `origin` в `site.yaml` (AD-6 «URL прав в метаданных изображений выводятся из конфига»), чтобы домен сайта задавался в одном месте.
  evidence: в 4.4 `config/images.yaml` не тронут: оба значения вшиты в XMP выложенных деривативов, а вывод из `origin` может изменить `configDigest` и потребовать перевыпуска изображений; сначала проверить, меняется ли digest при том же итоговом значении. Сейчас согласованность держит `src/lib/content/rights-route.test.ts`. По смыслу — эпик 6 (гейт идентичности ядра).
  closed_by: spec-6-4d-rights-from-origin.md -- `images.rights.source` и `webStatement` выводятся из `origin` (хост и `<origin>/rights/`), явное значение побеждает; resolve пишет их в lock, хеш при тех же значениях прежний, проверено на демо и на реальном конфиге.
- source_spec: `_bmad-output/implementation-artifacts/spec-4-5-menu-socials-and-legal-text-in-config.md`
  summary: `e2e/navigation.spec.ts` пинит реальные значения конфига — заголовок сайта «<имя владельца> Photography» и подписи «Articles»/«Portfolio»; выводить их из `identity.title` и `menu.items`, как уже сделано в `e2e/helpers.ts`.
  evidence: Codex-ревью 4.5 (blind #8): `e2e/navigation.spec.ts:16,128,141,159`; так было и до 4.5 (`git show 03cdc9c:e2e/navigation.spec.ts`), правка заголовка или подписей в `site.yaml` уронит e2e. Нарушает правило AGENTS.md «не пинить значения site.yaml в тестах».
  closed_by: spec-epic-4-deferred-fixes.md
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-4-deferred-fixes.md`
  summary: `RouteDef.labels` в `e2e/helpers.ts` типизирован как полный `Record<Locale, string>`, хотя содержит только активные локали, а `e2e/inner.spec.ts:216-221` читает `labels.en` литералом — на сайте без `en` подпись будет `undefined`; сделать e2e-хелперы честно частичными и убрать `.en` из `inner.spec.ts`.
  evidence: Codex-ревью epic-4-deferred-fixes (blind #5); до правки на таком сайте `localizedLabel` бросал при загрузке модуля, сейчас тип врёт молча; `inner.spec.ts` вне границ спека (правка других e2e-спеков запрещена).
  closed_by: spec-6-2-d1-demo-functional-e2e.md -- в ядре `RouteDef.labels` — `PerLocale` (частичный, только активные локали), подписи читаются через `textFor`, который падает на неактивной локали; литералов локалей в `e2e/` нет (правило ESLint), одна локаль проверена юнит-тестом `e2e/helpers.test.ts`.
- source_spec: `_bmad-output/implementation-artifacts/spec-5-1-measure-css-and-drop-dead-rules.md`
  summary: Минификатор сливает `animation` и `animation-timeline` в один shorthand, который Chrome 155 отбрасывает — в продовой сборке не работают scroll-fade логотипа и параллакс верхней секции.
  evidence: найдено при замере 5.1 — `getComputedStyle(...).animationName === 'none'` на `.scroll-fade-logo` и `.top-section--parallax` в собранном `dist`; вне объёма 5.1 (замер, не правка живых правил).
  closed_by: spec-5-1-fix-animation-timeline-shorthand.md
- source_spec: `_bmad-output/implementation-artifacts/spec-5-1-measure-css-and-drop-dead-rules.md`
  summary: Правила `.prose .more-documents…` не совпадают на реальных страницах (MoreDocuments рендерится вне `.prose`), их держит только `src/pages/e2e-harness/[view].astro` — решить, удалить правила или поправить харнесс.
  evidence: отчёт `pnpm css:coverage` — несовпавшие во всех сборках замера (харнесс в замер не входит); оставлены по правилу «путь в коде существует» до решения владельца.
  closed_by: spec-5-8-restore-broken-contracts-before-extraction.md
- source_spec: `_bmad-output/implementation-artifacts/spec-5-4-split-css-shell-components.md`
  summary: В меню при `prefers-reduced-motion: reduce` hover/focus эффектов всё ещё сдвигает и масштабирует подпись — сброс проигрывает селекторам эффектов по специфичности.
  evidence: Codex-ревью 5.4 (blind B1): сброс `nav[aria-label='Primary'].anim-links .top-menu-label` (0,3,1) в `src/components/site-nav.css` против hover-правил эффектов (0,5,1); так было и на `ea40e23`. Чинить в 5.6 вместе с выделением эффектов.
  closed_by: spec-5-8-restore-broken-contracts-before-extraction.md
- source_spec: `_bmad-output/implementation-artifacts/spec-5-4-split-css-shell-components.md`
  summary: При `prefers-reduced-motion: reduce` свап иконка↔логотип в приклеенной шапке сохраняет сдвиг и задержки.
  evidence: Codex-ревью 5.4 (blind B2): сброс `.site-header__logo--swap > …` (0,2,0) проигрывает `.site-header[data-stuck] .site-header__logo--swap > …` (0,4,0) в `src/components/site-header.css`; так было и на `ea40e23`.
  closed_by: spec-5-8-restore-broken-contracts-before-extraction.md
- source_spec: `_bmad-output/implementation-artifacts/spec-5-4-split-css-shell-components.md`
  summary: Стрелки слайдера главной на hover остаются с opacity 0.55, а не 1.
  evidence: Codex-ревью 5.4 (blind B4): `.hero-fullscreen:hover .zu-hero-swiper .swiper-button-*` (0,4,0) бьёт `.zu-hero-swiper .swiper-button-*:hover` (0,3,0) в `src/components/hero-slider.css`; так было и на `ea40e23`. Проверить по легаси, задумано ли.
  closed_by: spec-5-8-restore-broken-contracts-before-extraction.md
- source_spec: `_bmad-output/implementation-artifacts/spec-5-4-split-css-shell-components.md`
  summary: Inset-тень верхней секции (`shadow: true`) может перекрываться непрозрачной картинкой (не проверено, предполагаемая серьёзность medium).
  evidence: Codex-ревью 5.4 (blind B5), не проверено: сравнить собранную страницу альбома при `shadow: true` и `false`.
  deferred_to: Story 6.2 (эталоны ядра в обеих темах) -- подтверждено в spec-5-8-restore-broken-contracts-before-extraction.md: inset-тень висит на `.top-section__bg`, а непрозрачный `<img>` (`object-fit: cover`) закрывает её целиком, тень не видна. Починка (тень поверх картинки) меняет каждый баннер и все эталоны с ним — только с подтверждением владельца, вместе с пересъёмкой эталонов.
  closed_by: spec-6-2-d2-visual-baselines.md -- решение владельца 2026-10-30 (вариант «б»): тень не чинится в D2, эталоны фиксируют баннер без видимой тени; починка вынесена в BK18 — docs/backlog/bk18-banner-inset-shadow.md, с отдельной пересъёмкой эталонов.
- source_spec: `_bmad-output/implementation-artifacts/spec-5-4-split-css-shell-components.md`
  summary: В полноэкранном меню нет маркера текущей страницы в покое, только на hover (не проверено, предполагаемая серьёзность medium).
  evidence: Codex-ревью 5.4 (blind B6), не проверено: сверить с легаси-темой (`_menu.scss`), был ли маркер в оригинале.
  closed_by: spec-5-8-restore-broken-contracts-before-extraction.md -- не дефект: в легаси (`sass/basic/_menu.scss`, блок `.mx-menu`) у пунктов полноэкранного меню нет стиля текущей страницы, только цвет ссылки; поведение совпадает.
- source_spec: `_bmad-output/implementation-artifacts/spec-5-4-split-css-shell-components.md`
  summary: Копирайт в подвале может иметь контраст ниже WCAG в обеих темах (не проверено, предполагаемая серьёзность medium).
  evidence: Codex-ревью 5.4 (blind B8), не проверено: замер контраста `.site-footer__copyright` в обеих темах; цвета перенесены из легаси.
  deferred_to: Story 6.5 (контракт токенов темы) -- проверено в spec-5-8-restore-broken-contracts-before-extraction.md: тёмная тема 5.94:1 (норма), светлая — `rgb(157,157,157)` на `rgb(237,237,237)` 2.32:1, ниже WCAG AA 4.5:1. Цвета из легаси; новое значение токена — решение владельца, светлая тема станет настройкой в 6.5.
  closed_by: spec-6-5b-theme-tokens.md -- решение сайта: тема — файл сайта, ядро за контраст не отвечает (решение владельца 2026-11-12); светлая тема демо и визуальные эталоны не меняются, значение для эталонного сайта выбирается в 9.3.
- source_spec: `_bmad-output/implementation-artifacts/spec-5-8-restore-broken-contracts-before-extraction.md`
  summary: Границы импорта на `no-restricted-imports` не ловят динамический `import()` — ни `migration/`, ни новое правило «`src/lib` не импортирует `src/components`».
  evidence: Codex-ревью 5.8 (blind #2, edge #12): `export const load = () => import('../components/x.astro')` в `src/lib` проходит lint. Чинить одним механизмом для всех границ в 5.9 (R10), с регрессионными кейсами в `scripts/eslint-config.test.ts`.
  closed_by: spec-5-9a-source-gates-in-check.md
- source_spec: `_bmad-output/implementation-artifacts/spec-5-8-restore-broken-contracts-before-extraction.md`
  summary: Сброс reduced-motion для swap иконка↔логотип в приклеенной шапке (`site-header.css`) ничем не проверяется.
  evidence: Codex-ревью 5.8 (vgap #15): в реальном `site.yaml` `sectionIcon: off`, swap не рендерится; e2e-проверка (смещение 0 и нулевые transition до и после `[data-stuck]`) возможна только на сборке с альтернативным конфигом из 5.9 (R19).
  deferred_to: Story 6.2 — браузерный тест на синтетическом демо с включённой sectionIcon; CSS-проверка альтернативных вариантов не доказывает reduced-motion поведение.
  closed_by: spec-6-2-d2-visual-baselines.md -- демо включает `menu.sectionIcon`; `e2e/header-swap.spec.ts` на ширинах ≥1024 проверяет, что иконка и логотип отрендерены, и при `reducedMotion: 'reduce'` у обоих `transition-duration` 0s и `left` 0 до и после `[data-stuck]` (смена мгновенная); удаление `left` или `transition` из сброса `site-header.css` роняет тест.
- source_spec: none
  summary: Story 5.9, часть B — CSS-гейты: `check:css-layers` в `pnpm check` (правило вне слоя, `layers.css` не первым), бюджет CSS на четырёх страницах `dist` по `docs/design/css-baseline.md`, CI-сборка с альтернативным конфигом — в `dist` ровно выбранные варианты (R16, R18, R19).
  evidence: 5.9 разделена владельцем на четыре спека A–D на ветке `refactor/5-9-turn-one-off-checks-into-gates`; часть B независима от A, но правит `ci.yml` вместе с C — делать после C или до неё, не параллельно.
  closed_by: spec-5-9b-css-gates.md
- source_spec: none
  summary: Story 5.9, часть C — строгость CI-раннеров: медиана Lighthouse, `failOnFlakyTests`, сравнение эталонов portfolio/gallery в CI, убрать `--passWithNoTests`, `ci.yml` и `.nvmrc` в ключе Lighthouse, `content:factcheck:check` и `extract --check` в CI с предупреждением на устаревший digest (F1, F2, F3, F10, F11, R9).
  evidence: 5.9 разделена владельцем на четыре спека A–D; часть C — отдельный PR-размер, пересекается с B только по `ci.yml`.
  closed_by: spec-5-9c-strict-ci-runners.md
  closure_evidence: Завершённые Execution/Verification и регрессии scripts/ci-config.test.ts; метка синхронизирована при закрытии эпика 2026-10-24.
- source_spec: none
  summary: Story 5.9, часть D — сканеры: commit-msg проверяет форму заголовка и тип, ловит больше шаблонов атрибуции и прогоняется в CI по коммитам PR; `check:local-paths` ловит `~/`, Windows-пути и экранированные слэши; `check:production-build` сканирует все текстовые файлы и страницы (F4, F6, F7).
  evidence: 5.9 разделена владельцем на четыре спека A–D; часть D не зависит от A–C.
  closed_by: spec-5-9d-scanners.md
- source_spec: `_bmad-output/implementation-artifacts/spec-5-9a-source-gates-in-check.md`
  summary: Гейт «`global.css` импортирует сгенерированные layout-токены» — вернуть в части B истории 5.9 (CSS-гейты).
  evidence: spec-5-8 (S7) удалила блок `tracked artifact` из `src/lib/layout-tokens.test.ts` с пометкой «вернётся гейтом в 5.9»; проверка относится к CSS, а не к гейтам исходников части A.
  closed_by: spec-5-9b-css-gates.md
- source_spec: `_bmad-output/implementation-artifacts/spec-5-10-translate-code-comments-to-english.md`
  summary: Правило в `src/lib/content/schemas.ts`, отклоняющее `mediaSource: 'target'` у документа, потеряло обоснование («у документа нет обложки» неверно после ADR-0013, давшей документам `coverId`) — решить, нужно ли оно.
  evidence: при переводе пакета 2 комментарий сделан нейтральным; поведение не менялось.
  deferred_to: Story 6.2 — отдельно решить контракт document mediaSource при переносе модели; текущее требование явного photoSlug сохраняется.
  closed_by: spec-6-2-c3-epic-5-debt.md -- решение владельца 2026-10-28: правило снято, `mediaSource: target` у документа берёт `coverId` его записи опорной локали, без `coverId` — ошибка сборки с именем документа и подсказкой про `mediaSource.photoSlug`; демо — слайд-статья с `target`.
- source_spec: none
  summary: Story 5.11, часть B — цепочка поставки CI: сторонние actions закреплены по SHA, контейнер Playwright — по digest, Dependabot обновляет их (X2).
  evidence: 5.11 разделена владельцем на четыре спека A–D на ветке `feat/5-11-harden-the-live-surface`; часть B правит только workflow-файлы и `.github/dependabot.yml`, от A, C и D не зависит.
  closed_by: spec-5-11b-pin-actions-and-image.md
- source_spec: none
  summary: Story 5.11, часть C — форма: сообщения уходят в Telegram без превью ссылок (X5); `TELEGRAM_API_BASE` и `TURNSTILE_VERIFY_URL` переопределяются только при явном e2e-флаге, тест подтверждает, что production без флага их игнорирует (X6).
  evidence: 5.11 разделена владельцем на четыре спека A–D; часть C трогает только `src/lib/contact/` и её тесты, от A, B и D не зависит.
  closed_by: spec-5-11c-contact-form-upstreams.md
- source_spec: none
  summary: Story 5.11, часть D — обход зоны и чек-лист: `*.pages.dev` перенаправляет на основной домен, чтобы `/api/contact` не обходил правило WAF зоны (X4); чек-лист деплоя называет настройки вне репо — rate limit на `/api/contact` и токен Wrangler только с Pages Edit (X4, X7).
  evidence: 5.11 разделена владельцем на четыре спека A–D; редирект по хосту `_redirects` Pages не выражает, поэтому вероятен middleware в `functions/`, а его ответы должны нести заголовки из части A — делать D после A.
  closed_by: spec-5-11d-pages-dev-and-deploy-checklist.md
- source_spec: none
  summary: Story 5.12, часть B — шрифты: сабсеты latin и cyrillic с `unicode-range`, `.woff` удалены, EN-страница не грузит кириллический сабсет (P7); у LCP-картинки героя нет `decoding="async"` (P8).
  evidence: 5.12 разделена владельцем на три спека A–C на ветке `feat/5-12-lighter-pages-and-faster-ci`; часть B меняет только шрифты и разметку героя, от A и C не зависит; пути сабсетов должны совпасть с `immutable`-кешем шрифтов из 5.11.
  closed_by: spec-5-12b-font-subsets-and-lcp.md
- source_spec: none
  summary: Story 5.12, часть C — быстрый CI: Lighthouse на PR не дольше 3 минут при медиане по 3 прогонам (P3), `pnpm check` параллелит независимые группы с прежним набором (P4), сборка harness и контейнерные e2e идут только при промахе pass-маркера, lookup — в лёгком джобе (P5, P6), время PR-прогона записано до и после.
  evidence: 5.12 разделена владельцем на три спека A–C; часть C правит `package.json` и workflow-файлы, от A и B не зависит; замер «до» снять до первых правок CI.
  closed_by: spec-5-12c-faster-ci.md
  closure_evidence: docs/design/ci-baseline.md; PR #63, run 39931173707 attempts 1/2, холодный и повторный прогоны, Lighthouse максимум 2:25.
- source_spec: none
  summary: Story 6.2, часть D — e2e и визуальные эталоны ядра снимаются с демо в обеих темах (EH-47, S3), ожидаемое строится из конфига демо (AD-21); тесты на реальном контенте не переносятся — переписаны на фикстуры демо или остаются референсом для 9.3; из долга эпика 5 — тень баннера и reduced-motion тест смены иконки/логотипа.
  evidence: 6.2 разделена владельцем на части; эталоны снимаются с демо из части C, поэтому D — после C.
  partial_by: spec-6-2-d2-visual-baselines.md -- визуальные эталоны с демо из tarball в Linux-образе Playwright: главная (тёмная), альбом, статья и `privacy` в обеих темах, открытый viewer, ширины 375/1440/1920; CI-job `e2e` их только сравнивает; тень баннера — BK18; reduced-motion смены иконки/логотипа — `e2e/header-swap.spec.ts`. Осталось: harness-часть D (Gallery и MoreDocuments на страницах демо), пересъёмка эталонов после фото 6.12.
  partial_by: spec-6-2-d3-harness-surfaces-on-demo.md -- Gallery, WrapAround, MoreDocuments и touch-viewer на странице демо `blocks` и второй статье, эталон `blocks-galleries` на 375/1440/1920; маршрут `e2e-harness`, фикстура и флаги `PORTFOLIO_E2E`/`MORE_DOCS_E2E`/`IMAGES_E2E_*` удалены из ядра. Осталось: пересъёмка эталонов после фото 6.12.
  closed_by: spec-6-12-generated-demo-photos.md -- процедурные плашки заменены 32 сгенерированными кадрами (мастера `demo/masters/`, лестница с Lanczos-увеличением недостающих ступеней в `scripts/lib/demo-images.ts`), визуальные эталоны пересняты в образе Playwright
- source_spec: none
  summary: Story 6.2, часть F — релизный workflow ядра публикует пакеты в npm через trusted publishing (`id-token: write`), пропускает уже опубликованную версию (`npm view`); до 6.9 проверяется только `npm publish --dry-run` (ADR-0016).
  evidence: 6.2 разделена владельцем на части; F требует собранного пакета и CI из части A.
  closed_by: spec-6-2f-release-workflow-dry-run.md
- source_spec: none
  summary: Story 6.2, часть G — исходный репо заморожен финальным коммитом с решениями 6.2 (последняя версия 1.6.1); правило «код меняется только в ядре» записано в `AGENTS.md` обоих репо.
  evidence: 6.2 разделена владельцем на части; заморозку делать последней, когда решения 6.2 известны и ядро уже собирается.
  closed_by: spec-6-2g-freeze-reference-repo.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2a-core-skeleton-and-leak-gate.md`
  summary: `check:local-paths` пропускает бинарные файлы целиком — до изображений демо в части C научить его проверять текстовые фрагменты бинарников (XMP/EXIF), как `check:identity` проверяет их списком владельца.
  evidence: ревью 6.2a (B3, E6): `scripts/check-local-paths.ts` пропускает файл при NUL-байте; Lightroom и Photoshop пишут исходные пути в XMP (`RawFileName`, `DerivedFrom`), XMP — UTF-8 внутри JPEG. Сейчас бинарников в сканируемом дереве нет.
  closed_by: spec-6-2-c2b-demo-images.md (UTF-8-фрагменты между управляющими байтами, в бинарниках — только абсолютные пути: `~/` с буквой встречается в сжатых данных случайно; UTF-16-строки EXIF не проверяются)
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2a-core-skeleton-and-leak-gate.md`
  summary: `.cursor/rules/code-style.mdc` описывает `src/`, ESLint, `theme.css` и `check:color-literals`, которых в ядре пока нет — сверить правила с перенесённым кодом в A2.
  evidence: ревью 6.2a (B1): `AGENTS.md` ссылается на файл как на правила стиля; идентичности в нём нет, но команды и пути не существуют до переноса кода.
  closed_by: spec-6-2-a3-core-source-gates.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a2-port-core-code.md`
  summary: Ядро проверяется `astro/tsconfigs/strict` без `noUncheckedIndexedAccess` базового `tsconfig.base.json` (`packages/core/tsconfig.build.json` выключает его явно) — включить флаг для `packages/core` и исправить перенесённый код; естественное место — A3.
  evidence: ревью A2 (B3, E12): исходный сайт проверялся тем же `astro/tsconfigs/strict` без флага, поэтому код эпиков 1–5 под ним не компилировался; индексный доступ вроде `byLocale[referenceLocale]` не помечается.
  closed_by: spec-6-2-a4-strict-index.md
- source_spec: none
  summary: Story 6.2, та же отдельная часть после A3 — включить `noUncheckedIndexedAccess` для `packages/core` и исправить перенесённый код.
  evidence: решение владельца при планировании A3 (2026-10-26): флаг не входит в критерии эпика и не зависит от гейтов; правки кода под флаг лучше делать, когда ESLint ядра уже работает.
  closed_by: spec-6-2-a4-strict-index.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a2-port-core-code.md`
  summary: Главная без `src/content/featured/home.yaml` — пустой полноэкранный блок без заголовка и навигации; дать доступный запасной вариант (заголовок сайта, ссылки разделов) и проверить отрисовку — в части C вместе с наполнением демо.
  evidence: ревью A2 Codex (CB6): ветка добавлена в A2 для пустого демо (`packages/core/src/pages/[locale]/index.astro:20-22`).
  closed_by: spec-6-2-c1-demo-locales-and-text-content.md
- source_spec: none
  summary: Story 6.2, часть A5 — 17 тестов исходника на реальном контенте (`components/{blocks/gallery.render,cards,content-surfaces,content/privacy-render,shell,site-logo,status/status-route,top-section}`, `config/{loader,privacy,seo}`, `lib/{blocks/links/corpus,content/rights-route,content/translation-freshness,featured,redirects/contract}`, `theme/fonts`; ~3000 строк) переписаны на фикстуры демо и включены в `pnpm check`.
  evidence: решение владельца при планировании A4 (2026-10-27): A4 разделена — флаг `noUncheckedIndexedAccess` (97 ошибок в 19 файлах) отдельно от тестов; тесты после флага, чтобы переписанные тесты сразу проверялись им. Перекрытие — только `redirects/contract` (тест в A5, 15 ошибок исходника в A4).
  partial_by: spec-6-2-a5a-config-and-file-contracts.md -- перенесены восемь тестов конфига и файловых контрактов (`config/{loader,privacy,seo}`, `lib/content/{rights-route,translation-freshness}`, `theme/fonts`, `components/site-logo`, `lib/redirects/contract`) на демо через `siteRoot`/`CORE_ROOT` и временные сайты; случай реального `public/_redirects` остаётся референсом 9.3 в исходнике. Осталось: A5b (рендер компонентов) и A5c (`shell`, `content-surfaces`, `featured`, `links/corpus`); spec-6-2-a5b-component-render-tests.md -- перенесены пять тестов рендера (`components/{cards,top-section,blocks/gallery.render,content/privacy-render,status/status-route}`) на фикстуру манифеста, релиз, MDX и снимок контента демо; случай файла маршрута `/status/` не перенесён (дубль тестов ядра). Осталось: A5c.
  closed_by: spec-6-2-a5c-shell-surfaces-and-featured-tests.md -- последние четыре теста (`components/{shell,content-surfaces}`, `lib/featured`, `lib/blocks/links/corpus`) на фикстурах, релизе и статье демо; сверка ссылок статей с замороженной выгрузкой остаётся референсом в исходном репо.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-c1-demo-locales-and-text-content.md`
  summary: Story 6.2, часть C2 — изображения демо: минимальная функция нарезки в ядре (`sharp` → лестница AVIF/WebP и запись манифеста; 6.7 оборачивает её в CLI), процедурные плашки-заглушки (6.12 заменит), деривативы в `demo/public/`, отдельное поле `publicPath` в `images-public.json` взаимоисключающее с `publicOrigin` (тот остаётся только HTTPS), альбомы, фото и `featured/home.yaml` демо, проверка сборки из tarball на страницах альбома и фото; до первых бинарников — `check:local-paths` проверяет текст внутри них.
  evidence: решение владельца при планировании C (2026-10-27): C разделена на C1–C3; генератора деривативов в ядре нет (пайплайн — 6.7), а `publicOrigin` по схеме и `assertHttpsOrigin` только HTTPS — выбраны функция нарезки в ядре и поле `publicPath`.
  closed_by: spec-6-2-c2a-core-derivatives-and-public-path.md, spec-6-2-c2b-demo-images.md; spec-6-12-generated-demo-photos.md -- процедурные плашки заменены 32 сгенерированными кадрами (мастера `demo/masters/`, лестница с Lanczos-увеличением недостающих ступеней в `scripts/lib/demo-images.ts`), визуальные эталоны пересняты в образе Playwright
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-c2a-core-derivatives-and-public-path.md`
  summary: Story 6.2, часть C2b — изображения демо: до первых бинарников `check:local-paths` проверяет текст внутри них; скрипт генерирует процедурные плашки функцией нарезки ядра в `demo/public/media/` и пишет активный `images-release.json` и `images-public.json` с `publicPath`; синтетические фото, альбомы обеих категорий и `featured/home.yaml`; проверка в `pnpm check`, что у каждой записи манифеста есть файл с тем же sha256; сборка из tarball проверяет страницы альбома и фото и `<picture>`/`srcset`; деривативы с `rightsEmbedded: false` (права в XMP — 6.7).
  evidence: решение владельца при планировании C2 (2026-10-27): C2 разделена на C2a (ядро: `publicPath` и функция нарезки) и C2b (демо); ExifTool — в 6.7 вместе с CLI.
  closed_by: spec-6-2-c2b-demo-images.md; spec-6-12-generated-demo-photos.md -- процедурные плашки заменены 32 сгенерированными кадрами (мастера `demo/masters/`, лестница с Lanczos-увеличением недостающих ступеней в `scripts/lib/demo-images.ts`), визуальные эталоны пересняты в образе Playwright
- source_spec: none
  summary: Story 6.2, часть A5b — тесты рендера компонентов на фикстурах: `components/{cards,top-section,blocks/gallery.render,content/privacy-render,status/status-route}` исходника переносятся в ядро на фикстуры манифеста (`s9-ladder-manifest.json`) или id фото демо, синтетические подписи и ссылки, рендер в Astro-контейнере; включены в `pnpm check`.
  evidence: решение владельца 2026-10-29: A5 разделена на A5a–A5c по похожему объёму; A5b — после A5a, где договаривается приём подмены корня сайта и данных в тестах.
  closed_by: spec-6-2-a5b-component-render-tests.md
- source_spec: none
  summary: Story 6.2, часть A5c — `components/shell` и `components/content-surfaces` исходника переносятся на фикстуры с подменой синглтонов конфига; `lib/featured` сливается с синтетическим `lib/featured.test.ts` ядра (медиа альбома, alt по умолчанию, источники текста, черновики и отсутствующие локали, inline-текст, случаи схемы); по `lib/blocks/links/corpus` — семантика списка ссылок на демо (`:::links` в статье), сверка с замороженной выгрузкой остаётся в исходном репо.
  evidence: решение владельца 2026-10-29: A5 разделена на A5a–A5c; A5c — самые крупные тесты с подменой синглтонов и снимков контента, после A5a и A5b.
  closed_by: spec-6-2-a5c-shell-surfaces-and-featured-tests.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a5a-config-and-file-contracts.md`
  summary: Story 6.5 — контракт SVG логотипа сайта: `components/site-logo.astro` ссылается на пять фрагментов бренд-логотипа (`brand-background-left`, `brand-background-right`, `brand-outline`, `brand-photography`, `brand-signature`), а `demo/src/assets/brand/brand-logo.svg` объявляет два — три `<use>` ничего не рисуют; решить: набор `id` — документированный контракт файла сайта (и дополнить SVG демо), частичный набор допустим, или фрагменты выводятся из SVG при сборке; затем тест сверяет оба направления.
  evidence: ревью A5a Codex (B1, E1): `site-logo.test.ts` проверяет только «каждый `id` SVG рисуется компонентом»; обратное направление сейчас упало бы на демо. Поведение существовало до переноса теста; код ядра в A5a не менялся (граница спека).
  closed_by: spec-6-5c-replacement-points.md -- слои выводятся из SVG сайта при сборке (`components/logo-layers.ts`): каждый элемент с `id` прямо под корневым `<svg>` — слой, `<use>` в порядке документа, `viewBox` из корня; жёсткий список ушёл, пустые `<use>` демо исчезли; `site-logo.test.ts` сверяет оба направления, контракт файла — в `packages/core/README.md` (Replacement points).
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a5b-component-render-tests.md`
  summary: Story 6.2, часть D — SEO собранных страниц документов: взаимные `hreflang`-альтернативы и canonical на отрендеренных страницах privacy (и других документов) и их URL в сгенерированном sitemap проверяются на собранном демо, а не через помощники `buildLocaleMeta`/`createSitemapFilter`.
  evidence: ревью A5b Codex (B6, V2): `privacy-render.test.ts` вызывает помощники напрямую; удаление `alternates={meta.alternates}` в `pages/[locale]/[slug].astro:68` проходит все тесты, а `scripts/build-demo-from-pack.ts` проверяет наличие страниц и изображений, но не SEO. Пробел существовал до переноса — тест исходника устроен так же.
  closed_by: spec-6-2-d1-demo-functional-e2e.md -- `e2e/navigation.spec.ts` (`document SEO`): canonical и `hreflang`-альтернативы (каждая локаль и x-default) каждого опубликованного документа демо во всех локалях и их URL в `sitemap-index.xml` → sitemap собранного из tarball демо; черновой курс в sitemap отсутствует.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a5c-shell-surfaces-and-featured-tests.md`
  summary: Story 6.2, часть D — сворачивание `AlbumList` (`components/portfolio/album-list.astro:30`, порог `albumList.collapseFrom`) в no-JS раскрытие проверяется рендером: граница порога, сводка, название текущего альбома и оба списка ссылок.
  evidence: ревью A5c Codex (B4): ни один тест не рендерит свёрнутый список — в демо два альбома при пороге 8, в тесте исходника случая нет; пробел существовал до переноса, код ядра в A5c не менялся.
  closed_by: spec-6-2-d3-harness-surfaces-on-demo.md -- рендер-тест `AlbumList folding` в `components/content-surfaces.test.ts` на синтетических альбомах: на `collapseFrom - 1` один открытый список, на `collapseFrom` — `<details>` со сводкой «подпись (N)», названием текущего альбома и двумя списками ссылок с одним `aria-current` в каждом; на индексе без текущего альбома названия в сводке нет.
- source_spec: none
  summary: Story 6.2, часть D2 — визуальные эталоны ядра с демо в обеих темах (EH-47, S3) на Linux-раннере части D1; из долга эпика 5 — inset-тень баннера `.top-section__bg` (починка меняет все эталоны баннеров — только с подтверждением владельца) и браузерный reduced-motion тест смены иконки/логотипа в приклеенной шапке.
  evidence: решение владельца 2026-10-30: D разделена на D1 (Playwright и функциональные e2e на демо) и D2; эталоны строятся на инфраструктуре D1 и переснимаются после фото 6.12.
  closed_by: spec-6-2-d2-visual-baselines.md; spec-6-12-generated-demo-photos.md -- процедурные плашки заменены 32 сгенерированными кадрами (мастера `demo/masters/`, лестница с Lanczos-увеличением недостающих ступеней в `scripts/lib/demo-images.ts`), визуальные эталоны пересняты в образе Playwright
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-d1-demo-functional-e2e.md`
  summary: Story 6.2, часть D (harness) — Gallery и MoreDocuments приходят в контент демо, спеки `gallery-harness`, `more-docs-harness`, `portfolio-touch` исходника переписываются на страницы демо поверх Playwright из D1; маршрут `e2e-harness`, `lib/portfolio/e2e-fixture.ts` и флаги `PORTFOLIO_E2E`/`MORE_DOCS_E2E`/`IMAGES_E2E_*` (`index.ts`, `catalog.ts`, `variant-css.ts`) удаляются из ядра.
  evidence: решение владельца 2026-10-30 по спеку D1 (вопрос 1, вариант «а»): harness — наследие исходного сайта, в сборке демо из tarball не участвует; перенос раздул бы D1.
  closed_by: spec-6-2-d3-harness-surfaces-on-demo.md -- страница демо `blocks` (Gallery `rect`/`square`/`justified`, динамическая из набора `every-photo`, WrapAround, title-slide MoreDocuments через `moreDocs.docs`), вторая статья; спеки `e2e/gallery.spec.ts`, `e2e/more-documents.spec.ts`, `e2e/viewer-touch.spec.ts` (проекты `mobile-touch`, `tablet-touch`), эталон `blocks-galleries`; маршрут, фикстура, e2e-режим каталога, `everyVariant` и фильтр sitemap удалены, возврат закреплён `packages/core/src/no-test-harness.test.ts`.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-d1-demo-functional-e2e.md`
  summary: Story 6.8 — e2e контактной формы (валидация, honeypot, Turnstile, сбой upstream, ровно одно сообщение в Telegram) и заголовков безопасности/CSP (`contact.spec`, `security-headers.spec` исходника) под `wrangler pages dev` с мок-upstream, когда ядро поставляет Pages Function и деплой сайта.
  evidence: решение владельца 2026-10-30 по спеку D1 (вопрос 2, вариант «а»): в ядре нет `functions/api/contact.ts`, статический preview не применяет `_headers`, у формы демо нет бэкенда.
  taken_by: Story 6.15 (`_bmad-output/planning-artifacts/epics.md`) -- решение владельца 2026-11-30: e2e формы и заголовков идут на упакованном демо под `wrangler pages dev` с обёртками 6.14, не дожидаясь деплоя сайта; проверки реального деплоя остаются эпику 9.
  closed_by: spec-6-15-contact-and-headers-e2e.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-d3-harness-surfaces-on-demo.md`
  summary: Подчёркивание заголовка MoreDocuments (`components/content/more-documents.css`, `.more-documents__heading::after`, `width: min(200%, 100cqw)`) выходит за правый край внутреннего блока, когда заголовок шире половины контейнера: у блока нет своего контейнера, `100cqw` берётся от ширины страницы и отсчитывается от левого края заголовка. На странице демо `blocks` на 375px `body.scrollWidth` 391 при ширине 375; горизонтальной прокрутки нет, лишнее срезает `overflow-x: clip` у `html`/`body`. Решить: ограничить линию шириной `.more-documents__inner` (контейнер на нём или `max-width`) или принять как есть.
  evidence: найдено D3: проверка переполнения `horizontalOverflow` (учитывает `body`) падала на `blocks` на 375; спеки D3 меряют переполнение `html`, как спеки исходника. Код ядра в D3 не меняется (граница спека).
  closed_by: вне истории (2026-10-31) -- `.more-documents__inner` стал контейнером (`container-type: inline-size`), `100cqw` линии берётся от ширины блока; тест `keeps the heading underline inside the block on every surface` в `e2e/more-documents.spec.ts` на 375 без правки получал выход линии на 32px, с правкой проходит на всех ширинах; эталоны не изменились.
- source_spec: none
  summary: Story 6.3, часть B — объявленный API потребителя (`exports`, схемы файлов сайта, имена MDX-компонентов и директив, токены, ключи i18n, документированные CLI/env) и снапшот-гейты на него; изменение снапшота валит CI, пока снапшот не обновлён в том же изменении, удаление или сужение помечается как ломающее; внутренние переменные runners и тестовые протоколы в API не входят (AD-7).
  evidence: решение владельца 2026-11-02: 6.3 делается частями A–D по очереди одним PR в конце; снапшот снимается с поверхности `exports`, которую задаёт часть A, поэтому B — после A.
  closed_by: spec-6-3b-declared-api-and-snapshots.md
- source_spec: none
  summary: Story 6.3, часть C — политика версий ядра (patch/minor/major, ломающее до 9.3 — minor с диапазоном `~`, байтовый контракт хешей и адресов) и версионированный `UPGRADING.md` с записями «до/после», порядком, версиями писателей и проверкой результата (AD-7).
  evidence: решение владельца 2026-11-02: 6.3 делается частями A–D по очереди одним PR в конце; политика опирается на то, что часть B считает ломающим изменением, поэтому C — после B.
  closed_by: spec-6-3c-version-policy-and-upgrading.md
- source_spec: none
  summary: Story 6.3, часть D — каждый файл сайта, который читает ядро, несёт `schemaVersion`; `version` в `images.yaml` и `place-gps-bounds.yaml` переходит на него без перегенерации производных; файл без `schemaVersion` или с неподдерживаемой версией даёт ошибку с именем файла и списком поддерживаемых версий.
  evidence: решение владельца 2026-11-02: 6.3 делается частями A–D по очереди одним PR в конце; схемы файлов сайта входят в снапшот части B, поэтому D идёт после B.
  closed_by: spec-6-3d-site-file-schema-version.md -- обязательный `schemaVersion` у файлов сайта и сгенерированных `images-*.json`, общая проверка версии до схемы; `place-gps-bounds.yaml` уходит в AC GPS истории 6.7 (решение владельца 2026-11-06).
- source_spec: `_bmad-output/implementation-artifacts/spec-6-3b-declared-api-and-snapshots.md`
  summary: `loadContentSnapshot` в `packages/core/src/lib/content/files.ts` сам задаёт каталоги и расширения коллекций, а не читает их из `COLLECTION_SOURCES`, по которому работают загрузчики Astro и снапшот API.
  evidence: ревью 3 спеки 6.3b, строка 39 триажа: `files.ts` (`loadDataEntries`, `loadLocalizedEntries`, `loadContentSnapshot`) хардкодит `albums`/`photos`/`articles`/`pages` и `/\.ya?ml$/`, `/\.mdx?$/`; дублирование было и на базовом коммите, изменение реестра разведёт sitemap и проверки целостности с тем, что грузит Astro.
  closed_by: spec-6-6a-module-manifest-and-courses-module.md -- `loadContentSnapshot` читает каталоги из `COLLECTION_SOURCES` и коллекций включённых модулей (реестр модулей, `lockedModules` по умолчанию); курсы приходят из коллекции модуля `courses`.
- source_spec: none
  summary: Story 6.4, часть B — конфиг сайта, SEO, изображений и границ мест собран в одно дерево переопределений `site.yaml`, умолчания живут в ядре (AD-19); неизвестный ключ в `site.yaml` — ошибка с путём ключа; переход старой формы описан в `UPGRADING.md` и проверен на фикстуре, производные файлы обновляются через их писателей (AD-7, AD-10).
  evidence: решение владельца 2026-11-08: 6.4 делается частями A–D по очереди; перенос `images.yaml` в дерево не должен менять `configDigest`, поэтому B — после A (хеш от набора полей).
  partial_by: spec-6-4b-site-yaml-override-tree.md -- `src/config/site.yaml`, `src/config/seo.yaml` и `config/images.yaml` слиты в `site.yaml` в корне сайта (`schemaVersion: 2`, секции `seo` и `images`), один загрузчик и срезы `loadSeoConfig`/`loadImageConfig`, ошибка на оставшийся старый файл, неизвестный ключ — ошибка с полным путём, переход в `UPGRADING.md` проверен на фикстуре трёх файлов, `configDigest` прежний; границы мест войдут в дерево, когда появятся (AC GPS истории 6.7). Осталось: умолчания ядра и сокращение `site.yaml` демо до отличий — часть B2.
  closed_by: spec-6-4b2-core-config-defaults.md -- умолчания ядра для секций поведения `site.yaml` в Zod-схеме, `site.yaml` демо сокращён до данных сайта.
- source_spec: none
  summary: Story 6.4, часть C — `core config resolve` читает умолчания и переопределения и пишет `site.lock.yaml` со строгой схемой и версиями контентных коллекций (AD-7); сборка и рабочие команды читают эффективный конфиг из lock через один загрузчик; drift-гейт падает, если lock не совпадает с результатом resolve.
  evidence: решение владельца 2026-11-08: 6.4 делается частями A–D по очереди; resolve сливает дерево переопределений части B с умолчаниями ядра, поэтому C — после B.
  closed_by: spec-6-4c-config-resolve-and-lock.md -- писатель `resolveSiteLock` (`config/lock.ts`) и `pnpm config:resolve [--site]` пишут строгий `site.lock.yaml` (`schemaVersion: 1`, `collections`, `site`); загрузчик читает только lock (недостающая ветка, лишний ключ, чужая версия коллекции — ошибка с путём); гейт `check:config-lock` в `pnpm check` сравнивает байты с resolve; CLI `core config resolve` — в 6.7.
- source_spec: none
  summary: Story 6.4, часть D — `rights.webStatement` и `rights.source` выводятся из `origin`, хеш конфига изображений при том же итоговом значении не меняется (запись 4.4); локальная проверка на реальном конфиге исходного сайта: хеш изображений не меняется (AD-7).
  evidence: решение владельца 2026-11-08: 6.4 делается частями A–D по очереди; неизменность хеша при выводе значений опирается на хеш от набора полей части A, поэтому D — после A.
  closed_by: spec-6-4d-rights-from-origin.md -- вывод `transform` на корне `siteSchema` (`deriveImageRights` в `config/images-schema.ts`, `RIGHTS_PATH` в `config/rights.ts`), поля помечены `x-derived-from` и обязательны в снапшоте lock; `site.yaml` демо без двух строк, lock и `configDigest` прежние; локально хеш исходного сайта с выведенными полями совпал с записанным.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-4b-site-yaml-override-tree.md`
  summary: Story 6.4, часть B2 — умолчания ядра для секций поведения `site.yaml` (вид, меню без `items`, раскладки, просмотрщик, параметры конвейера изображений), обязательными остаются данные сайта (`origin`, `identity`, `content`, `privacy.controller`, `menu.items`, `social`, `seo.description`, `images.rights`, водяной знак); `site.yaml` демо сокращается до отличий (AD-19).
  evidence: решение владельца 2026-11-08 при планировании 6.4b: слияние файлов и набор умолчаний — отдельно выпускаемые результаты, набор умолчаний — решение о публичном API, ревьюится отдельно; B2 идёт после B и до или вместе с C (resolve сливает умолчания с переопределениями).
  closed_by: spec-6-4b2-core-config-defaults.md -- умолчания (нынешние значения демо) у листьев и секций схемы, блок `moreDocs.<kind>` пишется целиком, `images.publicPath` по умолчанию `/media` без `publicOrigin`; срезы применяют те же умолчания, неизвестный ключ — прежняя ошибка с путём; `site.yaml` демо — только данные, сторож в тестах загрузчика.
- source_spec: none
  summary: Story 6.5, часть B — контракт токенов темы: тема сайта задаёт только токены из экспортированного списка, неизвестный токен — ошибка, layout-токены `--container-*` генерируются из конфига, фавикон и инлайн-цвета (`html-shell.astro`, `top-section.astro`) берутся из токенов или конфига; демо проверяет, что класс, используемый только в ядре, генерируется (`@source` на пакет есть с 6.1b); контраст светлой темы (строка 139) решается здесь.
  evidence: решение владельца 2026-11-12: 6.5 делается частями A–C по очереди; i18n (A) не зависит от темы, точки замены (C) опираются на контракт токенов, поэтому B — между ними.
  closed_by: spec-6-5b-theme-tokens.md -- `tokens.json` в пакете, Vite-плагин интеграции проверяет тему сайта при сборке и `astro dev` (неизвестный, layout- и недостающий обязательный токен), Tailwind-токены, которые читает ядро, — `optional`; фавикон из `theme.favicon.*`, затемнение баннера — `--color-shade`, `check:color-literals` ловит литералы вне `<style>` в `.astro`; упакованное демо проверяет класс `text-menulink`.
- source_spec: none
  summary: Story 6.5, часть C — небольшой документированный список именованных точек замены визуальных частей с типизированными пропсами/слотами, интерактивная оболочка остаётся у ядра; неизвестное имя точки отклоняется; пример замены в демо и e2e сохранения взаимодействий, клавиатуры и переходов ClientRouter (AD-24); контракт SVG-логотипа сайта (запись про `site-logo.astro`) решается здесь.
  evidence: решение владельца 2026-11-12: 6.5 делается частями A–C по очереди; замена визуальной части опирается на контракт токенов части B, поэтому C — последней.
  closed_by: spec-6-5c-replacement-points.md -- точки `logo` и `footer-copyright` (`overrides/points.ts`, типы пропсов из корня пакета), файл `src/overrides/<point>.astro` сайта отдаётся виртуальным модулем, оболочка (ссылка, `aria-label`, закрепление, свап) остаётся у ядра; неизвестная точка и не `.astro` — ошибка в `astro:config:setup` с файлом и списком известных (тест ядра и негативная сборка упакованного демо); имена точек — поверхность снапшота `replacement-points.json`, удаление ломающее; демо заменяет логотип, `e2e/replacement-points.spec.ts` проверяет фокус с клавиатуры, переход ClientRouter без перезагрузки, свап при закреплении и логотип баннера на телефоне.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-6a-module-manifest-and-courses-module.md`
  summary: 6.6B — гейт коллизий имён между ядром, модулями и slug'ами контента (коллекции, сегменты маршрутов, MDX- и директивные имена, токены, i18n-пространства), поверхность `modules` в API-снапшоте и негативная сборка упакованного демо с намеренной коллизией.
  evidence: решение владельца 2026-11-14: 6.6 делится на A (манифест, `modules.<id>`, курсы как модуль) и B (коллизии); гейт коллизий опирается на манифест и реестр модулей части A.
  closed_by: spec-6-6b-collision-gate.md -- чистые проверки `moduleCollisions`/`slugCollisions` (`modules/collisions.ts`) над манифестами и именами ядра из `coreNames()`; гейт в `astro:config:setup` для включённых модулей и slug'ов страниц `[slug]` одной ошибкой, тест над `MODULES` в `pnpm check`; поверхность `modules.json` снапшота с классификатором; негативная сборка упакованного демо со страницей `slug: courses`.
- source_spec: none
  summary: 6.7B — пайплайн изображений как команды CLI ядра (сборка деривативов, `colormode`, `ladder-report`, ExifTool/XMP-права, проверки деривативов и политики; удалённая часть R2 — `sync`, `prune`, `activate`, `check-live` — возможно отдельной частью B2), GPS bounds мест (`place-gps-bounds`, `gps-place`) через `loadPlacesConfig` ядра и `schemaVersion` у `place-gps-bounds.yaml` без перегенерации производных.
  evidence: решение владельца 2026-11-14: 6.7 делится на A (каркас CLI), B (изображения), C (валидация контента), D (skills и пресеты); пайплайн исходного сайта — около 8 700 строк в `scripts/lib/images` и 15 команд `images:*`, отдельный по объёму результат поверх каркаса CLI части A.
  closed_by: spec-6-7b-image-pipeline-cli.md -- локальная часть и R2 в одной части B (решение владельца 2026-11-15): девять команд `images …`, гейты `images-policy`, `images-public-config`, `place-gps-bounds`, файл границ `src/content/config/place-gps-bounds.yaml` и заголовок `schemaVersion` у `data/images/*.jsonl`; `@aws-sdk/client-s3` — необязательный peer.
- source_spec: none
  summary: 6.7C — валидация контента как команды CLI ядра (`validate-content`, `factcheck`, `translation-marker`), которые вызывают content-ops skills.
  evidence: решение владельца 2026-11-14: 6.7 делится на A–D; команды контента — отдельный результат поверх каркаса CLI части A и нужны skills части D.
  closed_by: spec-6-7c-content-validation-cli.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-7c-content-validation-cli.md`
  summary: Черновик документа только в одной локали проходит `astrum-scena check content`, но роняет все команды `content translation-marker …` с кодом 1: `buildDocumentPairs` (`packages/core/src/lib/content/translation-marker.ts:113`) требует все активные локали у любого документа, а целостность (`integrity.ts:176`) — только у опубликованной пары; оценка — medium.
  evidence: ревью 6.7C, пакет 1 (blind); функция перенесена в 6.2 без изменений из исходника, и исходный скрипт падал так же. Исправление — пропускать в парах черновик без перевода (или считать его `needs-review`) — меняет поведение исходного скрипта, которое спека 6.7C велит сохранить; решить вместе с skill `/validate` и `/translate` в 6.7D.
  closed_by: spec-6-7d-site-skills-and-presets.md -- `buildDocumentPairs` не строит пар для недостающих локалей черновика (без опорной локали — ни одной), а у опубликованного документа недостающая локаль по-прежнему ошибка, как в целостности; тесты контракта и команды `content translation-marker check` на черновике в одной локали.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-7c-content-validation-cli.md`
  summary: Пакет ревью фактчека (`packages/core/src/lib/content/factcheck-review.ts:52` `renderFinding`) не показывает id находки, а `astrum-scena content factcheck decide --set <id>=<status>` требует его, так что владелец не может записать решение, глядя только в пакет; оценка — low.
  evidence: ревью 6.7C, пакет 2 (Codex blind); пакет и `decide` перенесены без изменений из исходных `src/lib/content/factcheck-review.ts` и `scripts/factcheck.ts`, где пробел тот же. Добавление id меняет байты пакета у всех сайтов — решить вместе со skill `/factcheck` в 6.7D, который ведёт владельца через решения.
  closed_by: spec-6-7d-site-skills-and-presets.md -- `renderFinding` выводит строку `- id: <id>` у каждой находки; переход пакета — в `UPGRADING.md`, проверен тестом «the upgraded review packet» (`factcheck-commands.test.ts`).
- source_spec: none
  summary: История 6.9, цель 3 — публикация: orphan-коммит итогового дерева после зелёного гейта, локального прогона denylist и сканера секретов; новый публичный репо `astrum-scena`, архивация `astrum-scena-zero`; ручной первый npm publish с 2FA, trusted publisher с действием `npm publish`, шаг `main` в `release.yml` без `--dry-run` и удаление guard-теста `scripts/release.test.ts`.
  evidence: при запуске `bmad-build 6.9` (2026-11-20) история разделена по проверке одной цели; цель зависит от целей 1 и 2 и в основном состоит из ручных шагов владельца, поэтому идёт последней.
  closed_by: spec-6-9c-publication.md -- `pnpm check:publication-tree` проверяет orphan-коммит `HEAD` во временном клоне гейтом идентичности по списку владельца и gitleaks; ручные шаги (публичный репо, первый publish с 2FA, trusted publisher, коммит без `--dry-run` и замена guard-теста в публичном репо, тег `v1.6.9`, архивация) — в ранбуке `docs/publication.md`.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-9b-licenses-and-readme.md`
  summary: В публичном репо `pnpm check` у внешнего контрибьютора падает на `check:identity`, потому что без `.identity-denylist` или `IDENTITY_DENYLIST` гейт падает, а корневой README этого не объясняет; оценка — medium.
  evidence: ревью 6.9b (Codex blind #4); `README.md` (Development) даёт `pnpm check` без условий; правило «без списка гейт падает» — из AGENTS.md (Identity); решать на цели 3 — пропуск гейта без списка вне CI или строка в README.
  closed_by: spec-6-9c-publication.md -- вне CI (`CI` не задан) `check:identity` без списка проверяет только общие шаблоны и проходит с предупреждением в stderr; в CI список обязателен; README (Development) это объясняет.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-10a-localized-data-shapes.md`
  summary: 6.10b — одноязычный сайт: без переключателя языка в меню и альтернатив `hreflang` при одной локали, `/status/` без свежести перевода, демо собирается в CI с одной локалью и с двумя, e2e берут подписи из конфига и словарей (критерии 6.10 №3–5, кроме локали вне en/ru).
  evidence: решение владельца 2026-11-23 при планировании 6.10: спек на всю историю ~4000+ токенов; одноязычный сайт опирается на формы данных 6.10a и поставляется отдельным PR.
  closed_by: spec-6-10b-single-locale-site.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-10a-localized-data-shapes.md`
  summary: 6.10c — каталог локалей из конфига: `LOCALE_CATALOG` (script, ogLocale, intl), `CHAR_WIDTH_PX` и `SERVICE_COPY_LOCALE` — умолчания ядра с переопределением и дополнением в `site.yaml`, тип `Locale`, `localeSchema` и регулярки путей от конфига, тест `lib` с локалью вне en/ru (критерий 6.10 №2 и часть №5).
  evidence: решение владельца 2026-11-23 при планировании 6.10: тип `Locale` из `keyof LOCALE_CATALOG` используется примерно в 70 файлах ядра — самый широкий рефакторинг истории, от 6.10a и 6.10b не зависит.
  closed_by: spec-6-10c-locale-catalog-from-config.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-11a-enumerations-from-config.md`
  summary: 6.11b — негеографическое измерение и набор демо: `content.taxonomy.dimensions.<id>` с меткой по локалям, плоский словарь `src/content/config/<id>.yaml` (`schemaVersion: 1`, `{id, label}`), ссылки фото `dimensions: { <id>: [ids] }` с проверкой `check content`, метки на странице фото (эталоны страницы фото переснимаются); демо — свои категории, виды мест и тегов и измерение `events` (критерии 6.11 №2–3).
  evidence: решение владельца 2026-11-25 при планировании 6.11: спек на всю историю ~2100 токенов; перечни категорий и видов независимы от измерения и поставляются отдельным PR, форма измерения выбрана владельцем (вариант с выводом на странице фото).
  closed_by: spec-6-11b-non-geographic-dimension.md

- source_spec: `_bmad-output/implementation-artifacts/spec-4-2-locales-from-config.md`
  summary: Формы данных по локалям (`localizedTextSchema {en, ru}` в схемах контента, `privacy`, `seo-schema`, `taxonomy-resolve`, заголовки блоков `note`/`links`, `CHAR_WIDTH_PX` в `album-intro.ts`) сделать записями по локалям из конфига, чтобы одноязычный сайт не заполнял вторую локаль.
  evidence: решение владельца по 4.2 (вопрос 3, вариант B): схемы-фабрики и передача конфига в `content.config.ts` примерно удваивают историю; в 4.2 убираются только списки, роли и умолчания локалей.
  partial_by: spec-6-10a-localized-data-shapes.md -- схемы альбомов, фото, таксономии и `featured/home.yaml` строятся от `content.locales` lock (запись ровно по активным локалям, версии 2), `privacy.controller.name` и `seo.description` — подписи `site.yaml` со строгой проверкой (`schemaVersion` 4), `taxonomy-resolve` и `portfolio/locale.ts` без ключей `en`/`ru`, заголовки `note`/`links` — ключи словарей `note.title`/`links.title`, ширина глифа `CHAR_WIDTH_PX` — поле `charWidthPx` в `LOCALE_CATALOG`; правило ESLint запрещает ключи и чтение `en`/`ru` вне слоя конфига, объявлений поставляемых словарей и тестов.
  closed_by: spec-6-10a-localized-data-shapes.md
- source_spec: `_bmad-output/implementation-artifacts/spec-5-8-restore-broken-contracts-before-extraction.md`
  summary: `reuse` требует совпадения дерева head PR с деревом merge — PR, отстающий от `main`, не переиспользуется, даже когда его прогон записал ровно то дерево, что попало в `main`.
  evidence: Codex-ревью 5.8 (blind #1): предпроверка в `scripts/lib/ci-reuse.ts` существовала до 5.8; убрать её и полагаться на артефакт `tested-tree-*` (тест на отстающую ветку). Вред — лишний полный прогон, не пропуск проверки.
  deferred_to: Story 6.8 — оптимизация reuse при переносе CI ядра; сейчас предпроверка консервативна, ложного пропуска проверок нет.
  target: wontfix: ядро не переносит reuse CI — для публичного репо минуты бесплатны (ADR-0015, ретро эпика 6, 2026-11-30)
- source_spec: `_bmad-output/implementation-artifacts/spec-5-10-translate-code-comments-to-english.md`
  summary: Tailwind (`@import 'tailwindcss'` в `src/styles/global.css` без `source(...)`) берёт кандидаты классов из всех файлов проекта, включая `_bmad-output`, `docs/` и комментарии, поэтому правка спека или документа меняет CSS сайта; ограничить источники `source(...)`/`@source` каталогом `src` (без `src/content`, если там нет классов).
  evidence: в 5.10 упоминание имени flex-утилиты в Implementation Notes спека добавило её в `dist/_astro/html-shell.*.css` и сменило fingerprint `dist`; после удаления слова из спека fingerprint вернулся к базовому `3dc71442…`.
  deferred_to: BK17 — docs/backlog/bk17-tailwind-source-boundary.md; явные источники Tailwind нужны до переноса CSS в 6.2, текущий пункт не исправлен.
  closed_by: spec-6-1b-tailwind-source-boundary.md -- `@source` с исключениями тестов и фикстур в `packages/core/src/styles/global.css`
- source_spec: `_bmad-output/implementation-artifacts/spec-5-11d-pages-dev-and-deploy-checklist.md`
  summary: Перед тем как репозиторий (или вынесенное ядро) станет публичным, убрать точные параметры rate limit формы (конкретный порог и окно) из `docs/reference/deploy-checklist.md`, `epics-1-5-elicitation.md` и спеки 5.11d, оставив «правило есть, параметры — в панели Cloudflare».
  evidence: зная порог, можно слать запросы чуть реже него и обходить лимит; пока репозиторий приватный (`gh repo view` → `PRIVATE`, 2026-10-21), цифры видят только участники. Остальное в CHANGELOG 1.5.11 и чек-листе (заголовки, закреплённые actions, `403` на `pages.dev`, имена переменных) секретов не раскрывает: заголовки видны в любом ответе сайта, значения ключей в репо нет.
  deferred_to: Story 6.9 — проверить документы перед публичным выпуском; публикация репозитория и изменение WAF сейчас не выполняются.
  target: wontfix: документы с параметрами лимита лежат в репо сайта, ядро их не содержит (ретро эпика 6, 2026-11-30)
- source_spec: `_bmad-output/implementation-artifacts/spec-6-1b-tailwind-source-boundary.md`
  summary: Проверить, не возникает ли на главной `/ru/` иногда длинная задача JavaScript (например, при инициализации Swiper), из-за которой total blocking time выходит за порог Lighthouse 300 мс.
  evidence: в PR #65 (run 40219424153, шард 2, коммит 8c1c35b) медиана трёх прогонов дала TBT 506 мс на `/ru/`, хотя `lighthouserc.cjs` утверждает, что TBT везде измеряется как 0; JS страницы не менялся (бюджет JS в `page-budget.yaml` прежний), CSS только уменьшился. Перезапуск того же коммита прошёл, поэтому вероятен шум раннера. Разобрать при повторе: сравнить TBT `/ru/` на `main` и в ветке, найти длинные задачи в трассировке Lighthouse.
  target: wontfix: Lighthouse и бюджеты главной — сайт, а не ядро; перезапуск того же коммита прошёл (ретро эпика 6, 2026-11-30)
- source_spec: none
  summary: Story 6.2, часть B — `CHANGELOG.md` ядра: вычищенная история версий исходного репо, нумерация продолжается с 1.6.x (AD-7); git-теги версий ставятся только в рабочем репо.
  evidence: 6.2 разделена владельцем на части; часть A даёт каркас репо и гейт утечек, по которому проверяется вычищенный changelog, поэтому B — после A.
  closed_by: spec-6-2b-core-changelog.md
- source_spec: none
  summary: Story 6.2, часть C — демо покрывает публичный API: каждый маршрут ядра рендерится на синтетическом контенте обеих локалей; процедурные изображения проходят пайплайн ядра, статические производные лежат в `public/` демо; production-сборка без dev/E2E-флагов строит `<picture>`/`srcset`, viewer работает; политика изображений учитывает статическое размещение, не ослабляя защиту R2-сайтов (AD-2). Сюда же из долга эпика 5 — семантика `mediaSource` и проверка гипотез о мёртвом коде.
  evidence: 6.2 разделена владельцем на части; C требует каркаса, интеграции и разведённых корней из части A.
  partial_by: spec-6-2-c1-demo-locales-and-text-content.md (вторая локаль, страница `privacy`, статья, курс и `rights.ru.md` демо), spec-6-2-c2a-core-derivatives-and-public-path.md и spec-6-2-c2b-demo-images.md (нарезка ядром, деривативы в `demo/public/media/` на `publicPath`, альбомы, фото и слайдер главной, `<picture>`/`srcset` в сборке из tarball), spec-6-2-c3-epic-5-debt.md (`mediaSource: target` у документов, мёртвый код ядра); осталось: работа viewer — e2e части D, гипотезы о коде миграции — 8.1
  partial_by: spec-6-2-d1-demo-functional-e2e.md -- работа viewer в production-сборке из tarball: `e2e/viewer.spec.ts` открывает PhotoSwipe с обоих альбомов демо в каждой локали, листает в порядке сетки, закрывает с возвратом фокуса и проверяет, что декодированные изображения приходят с `/media/` (`publicPath`); осталось: гипотезы о коде миграции — 8.1
  closed_by: spec-6-2-d1-demo-functional-e2e.md -- остаток (гипотезы о коде миграции) ведёт запись 5.10 о мёртвом коде
- source_spec: none
  summary: Story 6.2, часть E — загрузка мест общая для контента и GPS bounds; GPS-потребитель не читает ненужные категории и теги; второй читатель `places.yaml` устранён (AD-9).
  evidence: 6.2 разделена владельцем на части; E меняет только загрузчики мест в перенесённом коде и от C, D, F не зависит.
  closed_by: spec-6-2e-shared-places-loader.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2a-core-skeleton-and-leak-gate.md`
  summary: Story 6.2, часть A2 — перенос кода эпиков 1–5 (включая 5.13) в `packages/core` вместо интеграции-заглушки: интеграция одним вызовом, ресурсы ядра от `import.meta.url`, файлы потребителя от `config.root`, зависимости размещения из ADR-0016 и прочие `process.cwd()` в `src/lib` и компонентах исправлены (AD-8); тесты на реальном контенте переписаны на фикстуры; комментарии на английском (EH-60).
  evidence: решение владельца по объёму 6.2a — канал поставки и гейт утечек проверяются на заглушке до переноса ~280 файлов; A2 идёт после A и до C.
  closed_by: spec-6-2-a2-port-core-code.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a2-port-core-code.md`
  summary: Story 6.2, часть A3 — гейты исходного кода ядра в `pnpm check` (ESLint-конфиг с правилами стиля и границ импортов, `check:color-literals`, `check:css-layers`, `check:code-comments`, `check:pages`, `check:layout-tokens`), 17 тестов исходника на реальном контенте переписаны на фикстуры, `.cursor/rules/code-style.mdc` сверен с гейтами.
  evidence: решение владельца по объёму A2 (спека ~3,5–4 тыс. токенов): A2 переносит код, интеграцию, корни и тесты как есть; гейты и переписанные тесты — отдельное ревью после переноса.
  partial_by: spec-6-2-a3-core-source-gates.md -- 17 тестов на реальном контенте не переписаны (часть A4)
  closed_by: spec-6-2-a5c-shell-surfaces-and-featured-tests.md -- 17 тестов переписаны в частях A5a–A5c
- source_spec: none
  summary: Story 6.2, отдельная часть после A3 — 17 тестов исходника на реальном контенте переписаны на фикстуры демо и включены в `pnpm check`.
  evidence: решение владельца при планировании A3 (2026-10-26): A3 сужена до гейтов исходного кода; тесты — независимо вливаемая работа, которую после A3 сразу проверяют ESLint и `check:code-comments`.
  closed_by: spec-6-2-a5c-shell-surfaces-and-featured-tests.md -- части A5a–A5c
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-c1-demo-locales-and-text-content.md`
  summary: Story 6.2, часть C3 — долг эпика 5: решить контракт `mediaSource` у документов (правило `schemas.ts:442-447` «article/page target requires an explicit mediaSource.photoSlug» после ADR-0013) и перепроверить гипотезы о мёртвом коде (записи `deferred-work.md` о `editHtmlAnchorHref`, `containsRussian`, `stripPresentation`, `checkFullCandidate`, `masterExcluded`, скриптах переводов).
  evidence: решение владельца при планировании C (2026-10-27): долг эпика 5 не зависит от наполнения демо и изображений.
  partial_by: spec-6-2-c3-epic-5-debt.md -- контракт `mediaSource` решён и закреплён тестами, мёртвый код ядра удалён, тест `errata-edit` перенесён; осталось: гипотезы о коде миграции (`stripPresentation`, `checkFullCandidate`, `masterExcluded`, скрипты переводов) — 8.1 вместе с migrate-wp
  closed_by: spec-6-2-c3-epic-5-debt.md -- остаток (гипотезы о коде миграции) ведёт запись 5.10 о мёртвом коде
- source_spec: none
  summary: 6.7D — установка в сайт командой ядра content-ops skills, пресетов ESLint/Prettier/TS/markdownlint и управляемого блока `AGENTS.md` со штампом версии; skills вызывают команды CLI, а не алиасы; свой skill сайта не может занять имя skill'а ядра; пресет ESLint несёт `noInlineConfig` и запрет глубоких импортов (AD-3, AD-13).
  evidence: решение владельца 2026-11-14: 6.7 делится на A–D; D идёт последней, потому что skills должны вызывать уже существующие команды CLI частей A–C.
  closed_by: spec-6-7d-site-skills-and-presets.md
- source_spec: none
  summary: История 6.9, цель 2 — аудит лицензий чужих ассетов ядра (иконки, шрифты, вендорный CSS: лицензия известна, совместима с MIT и указана в репо), MIT в корне репо и README про установку ядра в сайт.
  evidence: при запуске `bmad-build 6.9` (2026-11-20) история разделена по проверке одной цели; цель независима от чистки дерева и публикации и мержится отдельным PR; владелец выбрал начать с цели 1 (чистое дерево и разделение планирования).
  closed_by: spec-6-9b-licenses-and-readme.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2a-core-skeleton-and-leak-gate.md`
  summary: Заголовки и описания PR не проверяются гейтом утечек — к 6.9 добавить шаг CI на `pull_request` (`opened`, `edited`, `synchronize`), который прогоняет их через `findLeaks` и `findLocalPaths`, не печатая найденное.
  evidence: ревью A Codex (CB10): Always части A включает PR, а CI проверяет только сообщения коммитов (`check-commit-msg.ts --range`); решение владельца 2026-10-26 — отложить до 6.9, пока PR живут в приватном рабочем репо и не публикуются.
  closed_by: spec-6-16-release-gates.md -- задача CI `pr-text` прогоняет заголовок, тело и ветку PR через правила identity сообщений коммитов (`scripts/check-pr-text.ts`)
- source_spec: `_bmad-output/implementation-artifacts/spec-6-9a-clean-tree-and-planning-split.md`
  summary: `check:identity` проверяет бинарные файлы только по denylist в сыром UTF-8: шаблоны доменов и `HEX_ID` к ним не применяются, а сжатые чанки PNG (`zTXt`, `iTXt`, `caBX`) не распаковываются, поэтому будущие метаданные изображений с утечкой пройдут гейт; оценка — medium.
  evidence: ревью 6.9a, пакет 2 (Codex blind #4, edge #1); `scripts/check-identity.ts:55-59` — ветка `isBinary` вызывает только `findDenylisted`; отказ ревью 6.2a (B4+E4+E5) стоял на том, что в сканируемом дереве бинарников нет, а с 6.9a в нём PNG `docs/` и `_bmad-output/`; сейчас дерево чистое (у восьми PNG остались только `IHDR`/`IDAT`/`IEND`), поведение гейта прежнее.
  closed_by: spec-6-16-release-gates.md -- бинарные файлы проверяются шаблонами доменов и `HEX_ID` по текстовым фрагментам, у PNG распаковываются `tEXt`/`zTXt`/`iTXt` (`scripts/lib/png-text.ts`); `caBX` (JUMBF C2PA) не сжат и виден поиску по фрагментам
- source_spec: `_bmad-output/implementation-artifacts/spec-6-9c-publication.md`
  summary: В публичном репо PR из форков не получают секрет `IDENTITY_DENYLIST`, поэтому `check:identity` и проверка сообщений коммитов в их CI падают.
  evidence: GitHub не передаёт секреты репо в workflow PR из форков, а в CI без списка гейт падает по решению 6.9c; нужен путь для внешних PR (например, проверка по списку после ревью мейнтейнера) — решение владельца.
  closed_by: spec-6-16-release-gates.md -- политика форков записана в `docs/publication.md` (раздел 13): CI форка проверяет только шаблоны с предупреждением, полный список — CI на `main` и владелец перед merge
- source_spec: `_bmad-output/implementation-artifacts/spec-6-16-release-gates.md`
  summary: цепочка после Build (`on_complete` в `_bmad/custom/bmad-build.user.toml`) пушит ветку и тег шагом `ver` до `pnpm release:check` и не создаёт коммит `build(core)` с версией ядра `0.<epic>.<story>` и разделом `UPGRADING.md`, поэтому история, меняющая ядро, падает в `release:check` уже после пуша.
  evidence: ревью Codex 6.16, пакет C, D1: шаги `on_complete` — коммит, `ver` (commit, tag, push), `release:check`, `pr`; правка — порядок шагов и шаг бампа ядра в файле агентской настройки.
  target: triage
  closed_by: spec-6-16-release-gates.md -- цепочка `on_complete` получила явный шаг `build(core)`, `release:check` перед пушем и отдельный шаг пуша (решение владельца 2026-12-02)
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: ядро перезаписывает `vite.build.assetsInlineLimit`, заданный сайтом в `astro.config`.
  evidence: ретро эпика 6, R7 (PLAUSIBLE, 6.15 × конфиг сайта): `packages/core/src/index.ts:~281`.
  target: story 6-17-site-guards
  closed_by: spec-6-17a-loud-site-failures.md -- лимит сайта действует на все ассеты, кроме скриптов и шрифтов, которые остаются файлами (`withScriptsExternal` в `lib/site-files.ts`)
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: обёртки `functions/` контактного обработчика не ставит `install`, их копируют из README; сайт без них собирается зелёным, а форма отвечает ошибкой.
  evidence: ретро эпика 6, R8 (CONFIRMED, 6.14 × 6.7 install): README ядра; `contact-readme.test.ts` проверяет только текст README.
  target: story 6-17-site-guards
  closed_by: spec-6-17a-loud-site-failures.md -- `astrum-scena install` пишет отсутствующие обёртки как записи `PRESET_CONFIGS`; README, демо и пресет сверяет `contact-readme.test.ts`
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a2-port-core-code.md`
  summary: Сборка демо из tarball идёт на пустом контенте — в части C проверить на синтетическом наполнении построитель коллекций (статьи, альбомы, фото), исключения unlisted в sitemap, `_redirects`/robots/CSP из `siteFiles`, слайдер главной и страницу фото при `astro build --root` с cwd ≠ корень сайта.
  evidence: ревью A2 Codex (CB9, CB10, CV2, CV3, первый запуск — featured и photo-page): `scripts/build-demo-from-pack.ts` проверяет только список страниц, а у демо нет фото, альбомов, статей и `featured` (`demo/README.md`); подмена `siteRoot` на `process.cwd()` в `photo-page.ts` или пустой набор unlisted в sitemap прошли бы.
  partial_by: spec-6-2-c1-demo-locales-and-text-content.md (статьи и страницы двух локалей собираются из tarball, проверка — страницы `privacy`, статьи и курса), spec-6-2-c2b-demo-images.md (страницы альбомов и фото обеих локалей, `<picture>` с AVIF/WebP `srcset` на `/media/`, файлы всех `/media/…` в `dist`, слайдер главной); unlisted в sitemap и `_redirects`/robots/CSP не проверены
  target: story 6-17-site-guards
  closed_by: spec-6-17b-csp-and-packed-demo-checks.md -- упакованное демо сверяет sitemap с разбиением маршрутов ядра на unlisted-статье и unlisted-альбоме демо, `robots.txt` и корневое правило `_redirects` с конфигом (`assertSiteFiles`), а e2e CSP открывает страницу каждого маршрута
- source_spec: `_bmad-output/implementation-artifacts/spec-6-5b-theme-tokens.md`
  summary: Токен, на котором строится утилита ядра (`--color-menulink` для `text-menulink` в `theme-toggle.astro`), должен быть зарегистрирован в `@theme` темы; объявленный только в `:root`, он проходит проверку темы, а Tailwind не генерирует утилиту, и элемент ядра молча теряет цвет.
  evidence: Codex-ревью 6.5B (blind): `themeTokenProblems` проверяет только имена, `tokens.json` не различает токены утилит и `var()`-токены; исправление — отдельный вид записи в публичном списке (например `theme`) и проверка области `@theme`, то есть изменение снапшота API. До 6.5B проверки тоже не было; вероятное место — 6.5C (точки замены опираются на контракт токенов).
  target: story 6-17-site-guards
  closed_by: spec-6-17c-theme-color-and-comment-gates.md -- `tokens.json` помечает `theme` токены, на которых Tailwind строит утилиты из исходников ядра, а проверка темы требует их объявления внутри `@theme`
- source_spec: `_bmad-output/implementation-artifacts/spec-6-7a-core-cli-skeleton.md`
  summary: Гейт `color-literals` сканирует только CSS и Astro, поэтому литерал цвета во inline-стиле TSX-компонента сайта проходит незамеченным (`packages/core/src/cli/commands/check-color-literals.ts:9`).
  evidence: Codex-ревью 6.7A; набор расширений перенесён из `scripts/check-color-literals.ts` без изменений, так что пробел давний, но теперь гейт работает на сайтах, где TSX-компоненты правдоподобны.
  target: story 6-17-site-guards
  closed_by: spec-6-17c-theme-color-and-comment-gates.md -- гейт читает `.tsx` и `.jsx`: hex и цветовые функции в любом месте, именованные цвета в значениях `style`
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: гейт комментариев не ловит номера историй: `STAGE_REFERENCE` знает только `S\d`, `EH-*` и `AD-*`, а в тестах уже есть «story 6.12» и «(6.4, part D)».
  evidence: ретро эпика 6, A8: `scripts/lib/code-comments.ts:40`; `loader.test.ts:322`; `lock.test.ts:364`.
  target: story 6-17-site-guards
  closed_by: spec-6-17c-theme-color-and-comment-gates.md -- правило `planning reference in a comment` (номер истории или эпика, форма `(6.4, part D)`), комментарии в тестах ядра переписаны
- source_spec: `_bmad-output/implementation-artifacts/spec-6-4a-image-config-digest-fields.md`
  summary: Проекция хеша конфига изображений `digestVersion: 2` без полей, не влияющих на деривативы (`publicOrigin`/`publicPath`, `archive.ignoreDirs`, версия файла), чтобы смена домена или каталогов архива не объявляла релиз устаревшим.
  evidence: решение владельца 2026-11-08 по 6.4a — версия 1 сохраняет нынешние байты хеша; смена проекции меняет хеш у всех сайтов, это ломающий выпуск с записью `UPGRADING.md` и перезаписью дескриптора писателем без перекодирования; ревью 1 спеки 6.4a, находка 1.
  target: story 6-17-site-guards
  closed_by: spec-6-17d-image-config-digest-v2.md -- `IMAGE_DIGEST_VERSION` 2 проецирует только поля кодирования, `publicOrigin`, `publicPath` и `archive.ignoreDirs` в исключениях; `images activate --redigest` переписывает хеш дескриптора v1 того же конфига без перекодирования, переход описан в `UPGRADING.md`
- source_spec: `_bmad-output/implementation-artifacts/spec-5-4-split-css-shell-components.md`
  summary: Полноэкранное меню может не прокручиваться, когда пункты не помещаются в низкий или увеличенный вьюпорт (не проверено, предполагаемая серьёзность medium).
  evidence: Codex-ревью 5.4 (blind B3), не проверено: открыть меню на вьюпорте ~360px высотой или при зуме 200% и проверить доступность последних пунктов.
  previous_deferred_to: Story 5.12 (меню на нативном скрипте) -- подтверждено в spec-5-8-restore-broken-contracts-before-extraction.md: `.menu-overlay-panel` — `position: fixed; inset: 0` с центрированием и без `overflow-y`, содержимое 385px; при высоте 300px (телефон в альбомной ориентации, зум 200%) верх и низ меню обрезаны и недостижимы. Правка меняет вывод, а 5.12 переписывает это меню.
  deferred_to: BK15 — docs/backlog/bk15-menu-short-viewport.md; перенос меню 5.12 сохранил геометрию, исправление остаётся открытым.
  target: story 6-18-shell-and-gallery-ui-fixes
  closed_by: spec-6-18a-shell-menu-and-favicon.md
- source_spec: `_bmad-output/implementation-artifacts/spec-5-4-split-css-shell-components.md`
  summary: Гамбургер в светлой теме окрашен `--color-surface` (#ededed) и может теряться на белом фоне (не проверено, предполагаемая серьёзность medium).
  evidence: Codex-ревью 5.4 (blind B7), не проверено: замер контраста гамбургера на внутренней странице <1024px в светлой теме.
  previous_deferred_to: Story 5.12 (меню на нативном скрипте) -- подтверждено в spec-5-8-restore-broken-contracts-before-extraction.md: в светлой теме полоски `#fff` на белой странице (~1:1), а в легаси на светлом они `$darker-color` (`$mx-menu-bar-color-on-light`). Правка меняет светлый вид внутренних страниц <1024px — с подтверждением владельца вместе с переделкой меню.
  deferred_to: BK16 — docs/backlog/bk16-menu-light-contrast.md; нативный перенос 5.12 сохранил цвета, исправление остаётся открытым.
  target: story 6-18-shell-and-gallery-ui-fixes
  closed_by: spec-6-18a-shell-menu-and-favicon.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-12-generated-demo-photos.md`
  summary: `sizes` ячеек Gallery `rect`/`square` и Wrap Around не учитывает обрезку `object-fit: cover`, а `wrapAroundSizes` зашивает prose 680 px.
  evidence: панорама 3:1 в квадратной ячейке 300 px показывает треть кадра и требует ~900 px исходника на 1×, `sizes` обещает 300; при `layout.prose` ≠ 680 Wrap Around считает от 648.
  target: story 6-18-shell-and-gallery-ui-fixes
  closed_by: spec-6-18b-gallery-and-album-intro-layout.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-12-generated-demo-photos.md`
  summary: на контейнере 640–830 px мозаика описания альбома (до 480 px) оставляет тексту меньше 320 px.
  evidence: `album-intro.css` прячет мозаику только до 639 px, а `mosaicLayout` считает по шапке 1024 px; проверить замером ширины `.album-intro__text` при 700 px.
  target: story 6-18-shell-and-gallery-ui-fixes
  closed_by: spec-6-18b-gallery-and-album-intro-layout.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-12-generated-demo-photos.md`
  summary: мозаика описания альбома остаётся выше текста, когда и при сужении до 320 px минимальные плитки не помещаются.
  evidence: шесть фото и текст в четыре строки при 320 px дают мозаику 118 px рядом с текстом 96 px; правило владельца убирает мозаику только у текста короче трёх строк.
  target: story 6-18-shell-and-gallery-ui-fixes
  closed_by: spec-6-18b-gallery-and-album-intro-layout.md
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: favicon — заглушка SVG (`TODO(favicon)`); сайт не может положить свой файл favicon.
  evidence: ретро эпика 6, S14: `packages/core/src/layouts/html-shell.astro:70`; ни одна история это не покрывала.
  target: story 6-18-shell-and-gallery-ui-fixes
  closed_by: spec-6-18a-shell-menu-and-favicon.md
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-4-deferred-fixes.md`
  summary: Тест смены языка в `e2e/navigation.spec.ts` ищет переключатель в шапке на desktop независимо от `menu.lang`; при допустимом `menu.lang: off` на двуязычном сайте e2e падает — учитывать режим из конфига или идти через переключатель в футере.
  evidence: Codex-ревью epic-4-deferred-fixes (blind #4); так было и до правки (`git show 4d1a779:e2e/navigation.spec.ts`, `switchLanguageVia` — `getByRole('banner')`), `site-header.astro:171` не рендерит переключатель при `menu.lang === 'off'`.
  target: story 6-18-shell-and-gallery-ui-fixes
  closed_by: spec-6-18c-data-labels-and-language-e2e.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-5a-i18n-dictionaries.md`
  summary: Story 6.5 — `footer.quote` и `contacts.intro` — содержимое сайта, а не ядра: с частичными словарями сайта их текст переезжает в словарь сайта (у ядра — нейтральное значение по умолчанию или ключ без него); `moreDocuments.course.*` («More Tours» / «Другие туры») расходится с `courses.title` («Courses») — сверить подписи курсов.
  evidence: 2026-10-28 в словарях ядра `packages/core/src/i18n/{en,ru}.json` найдены личная цитата автора (`footer.quote`) и обращение от первого лица (`contacts.intro`) — вывод демо выдавал голос владельца вопреки AD-22; тексты заменены нейтральными синтетическими, гейт идентичности их не ловил (фразы нет в списке владельца).
  partial_by: spec-6-5a-i18n-dictionaries.md -- словари сайта `src/i18n/<locale>.yaml` переопределяют ключи ядра, `footer.quote` и `contacts.intro` сохраняют в ядре нейтральное значение по умолчанию, демо задаёт свой текст в своём словаре; осталось: сверка подписей курсов (`moreDocuments.course.*` против `courses.title`) — 6.6, где ключи курсов уходят в словарь модуля.
  target: story 6-18-shell-and-gallery-ui-fixes
  closed_by: spec-6-18c-data-labels-and-language-e2e.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-10a-localized-data-shapes.md`
  summary: `categories[].label`, `places[].name`, `tags[].label` и `copy.description` слайда `featured` принимают пустую строку в активной локали, и сборка выводит пустой чип или имя места; у подписей `site.yaml` и в `idBase` пустое запрещено; оценка — low.
  evidence: ревью 6.10a (blind #8); так было и до 6.10a (`localizedTextSchema` — `z.string()` без `min(1)`); исправление — `required: true` у этих полей в `lib/content/schemas.ts` с проверкой демо и реального сайта.
  target: story 6-18-shell-and-gallery-ui-fixes
  closed_by: spec-6-18c-data-labels-and-language-e2e.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a2-port-core-code.md`
  summary: Типы MDX-компонентов (`MDXProvidedComponents` в `packages/core/src/components/content/mdx-authoring.d.ts`) не доходят до сайта — вывести их через публичную точку пакета (например, `/// <reference>` из типов `exports` или отдельный `./mdx` в `exports`) и проверить автодополнение и ошибки пропсов в `.mdx` сайта; естественное место — 6.3 (MDX-компоненты — публичный API).
  evidence: ревью A2 Codex (CB1): в исходнике `tsconfig.json` включал `**/*` вместе с `src/`, в пакете ни `exports`, ни `dist/index.d.ts` на файл не ссылаются, а `tsconfig` демо включает только свои файлы; тест `mdx-authoring.test.ts` подключает файл явно и разрыв не видит.
  target: story 6-19-content-skills-and-dev-loop
  closed_by: spec-6-19b-dev-loop.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a2-port-core-code.md`
  summary: Интеграция читает `site.yaml` в `astro:config:setup` без `addWatchFile`, поэтому правка `origin` или `content.locales` в dev не перезапускает настройку Astro — зарегистрировать файл конфига сайта через `addWatchFile`.
  evidence: ревью A2 Codex (CB2, CE2): `packages/core/src/index.ts:112-113`; так же было в исходнике (`astro.config.mjs` читал секции на верхнем уровне), поэтому не регрессия A2.
  target: story 6-19-content-skills-and-dev-loop
  seen_again: spec-6-18a-shell-menu-and-favicon.md -- проверка `theme.favicon.file` в `astro:config:setup` тоже не повторяется при правке лока в запущенном dev-сервере (ревью 6.18a, E4)
  closed_by: spec-6-19b-dev-loop.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a2-port-core-code.md`
  summary: Перезагрузка `site.yaml`/`seo.yaml` в dev (`configYamlDependency` в `packages/core/src/index.ts:90`) ничем не проверена — в части D добавить проверку с запущенным dev-сервером: правка YAML меняет ответ без перезапуска.
  evidence: ревью A2 Codex (CB8, CV4): `rg configYamlDependency` находит только определение; подмена ключа модуля на путь сайта прошла бы все проверки.
  target: story 6-19-content-skills-and-dev-loop
  closed_by: spec-6-19b-dev-loop.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-7d-site-skills-and-presets.md`
  summary: Skill `factcheck` первым шагом Phase 0 запускает пишущий `astrum-scena content factcheck extract` до чекпоинта владельца, хотя общие правила (`astrum-scena-shared/safety.md`) требуют явного «да» перед изменением файлов; оценка — low.
  evidence: ревью 6.7D, пакет 1 (Codex blind); `packages/core/skills/factcheck/SKILL.md:82`; шаг перенесён из исходного skill'а, где `extract` тоже идёт первым; решить, считать ли синхронизацию леджера служебной записью или вынести её за чекпоинт.
  target: story 6-19-content-skills-and-dev-loop
  closed_by: spec-6-19a-factcheck-skills.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-7d-site-skills-and-presets.md`
  summary: Skill `factcheck-apply` после остановки между правкой эталонной локали и зеркалированием в переводы при повторном запуске пропускает находку целиком, и переводы остаются без исправления; оценка — low.
  evidence: ревью 6.7D, пакет 1 (Codex blind); `packages/core/skills/factcheck-apply/SKILL.md:108` — шаг 1 пропускает уже применённую в эталоне находку, шаг 5 (зеркало) не достигается; поведение исходного skill'а.
  target: story 6-19-content-skills-and-dev-loop
  closed_by: spec-6-19a-factcheck-skills.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-7d-site-skills-and-presets.md`
  summary: Skill `factcheck-apply` не убирает из контента end note, чьё решение после применения сменилось на отклонённое или отложенное, если у документа не осталось принятых end notes; оценка — low.
  evidence: ревью 6.7D, пакет 1 (Codex blind); `packages/core/skills/factcheck-apply/SKILL.md:96` — Phase 0 выбирает только документы с принятыми actionable-находками; поведение исходного skill'а; исправление — включать в сверку документы с управляемым регионом end notes.
  target: story 6-19-content-skills-and-dev-loop
  closed_by: spec-6-19a-factcheck-skills.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-19a-factcheck-skills.md`
  summary: `editMarkdownLinkDestination` переносит автоссылку `<https://…>` на относительную замену как `</path>`, что разбирается как разметка, и ссылка пропадает; затронут `self-link-rewrite` бывшего своего хоста на путь сайта; оценка — medium.
  evidence: Codex-ревью 6.19a (blind B4, edge E1); `packages/core/src/lib/content/errata-edit.ts:97-101` оборачивает любую замену автоссылки в `<…>`; хелпер из 6.7D, спека 6.19a запрещала менять `errata-edit.ts`; исправление — для замены без схемы писать `[<replacement>](<replacement>)` и тест на автоссылку.
  target: triage
  closed_by: spec-6-19a-factcheck-skills.md
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: дублирование в `scripts/`: `repositoryFiles()` скопирован в четыре гейта, парсер флага-значения — в пять скриптов и ведёт себя иначе, чем парсер CLI ядра; три обёртки `git`; guard главного модуля — в ~10 скриптах.
  evidence: ретро эпика 6, A3: `check-identity.ts:21`, `check-local-paths.ts:15`, `check-code-comments.ts:24`, `check-taxonomy-readers.ts:43`; `api-surface.ts:748`, `check-api-breaking.ts:37`, `build-demo-from-pack.ts:1165`, `lib/site-root.ts:9`, `write-demo-masters.ts:18`; `cli/run.ts:148`.
  closed_by: epic-6-retro-2026-12-09.md -- `scripts/lib/cli.ts` (`isMain`, `git`, `repositoryFiles`, `flagValue`); парсер CLI ядра не трогали
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a3-core-source-gates.md`
  summary: `AGENTS.md` (блок `bmad:context`) описывает `pnpm check` как «typecheck, unit tests, format, markdown lint and both gates» и называет `code-style.mdc` «Style rules no linter enforces yet» — дописать `pnpm lint`, пять гейтов A3 и `pnpm layout:tokens` через `bmad-project-context`.
  evidence: ревью A3 (B1): после A3 в `pnpm check` идут `lint`, `check:{color-literals,css-layers,code-comments,pages,layout-tokens}`; правка — файл контекста агентов, вне diff истории.
  closed_by: epic-6-retro-2026-12-09.md -- строки `pnpm check` и `code-style.mdc` в `AGENTS.md` переписаны
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a3-core-source-gates.md`
  summary: Списки `ADAPTERS`/`COMPUTATIONS` в `eslint.config.mjs` не связаны с файлами `packages/core/src/lib/` — тест, что каждая запись существует, иначе переименование модуля молча снимает его границу импортов.
  evidence: ревью A3 (B4, V3): все 31 модуль существуют сейчас; `scripts/eslint-config.test.ts` проверяет синтетические пути и копию списка; так же было в исходнике.
  closed_by: epic-6-retro-2026-12-09.md -- `eslint.config.mjs` падает при загрузке, если модуля из `ADAPTERS`/`COMPUTATIONS` нет в `lib/`
- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-a3-core-source-gates.md`
  summary: Раздел «What the gates check» в `.cursor/rules/code-style.mdc` обещает больше, чем проверяет `eslint.config.mjs`: запрет литералов локалей не охватывает `demo/src`, а модули `ADAPTERS` могут импортировать синглтон конфига и загрузчик — уточнить формулировки (через `bmad-project-context`, вместе с записью про `AGENTS.md`).
  evidence: ревью A3 Codex (CE14): блоки `boundaries([...])` для `scripts/**`, `demo/astro.config.mjs`, ядра и список `ADAPTERS` в `eslint.config.mjs`; правка — файл правил агентов.
  closed_by: epic-6-retro-2026-12-09.md -- `code-style.mdc` называет охват запрета локалей и исключение адаптеров из границы `lib`
- source_spec: `_bmad-output/implementation-artifacts/spec-6-10a-localized-data-shapes.md`
  summary: Заголовки записей `UPGRADING.md` и пункт `**Breaking:**` в `CHANGELOG.md` для 6.10a — списки ~60 имён снапшота (`title.(keys)`, `site.privacy.controller.name.en` …), нечитаемые для владельца сайта; нужен гейт `check:api-breaking`, принимающий префикс или шаблон (`title.*`), либо имена отдельным списком под человеческим заголовком; оценка — medium.
  evidence: ревью 6.10a (blind #6); `scripts/check-api-breaking.ts` (`unnamedBreaking`, `unannouncedBreaking`) сверяет точные имена изменений снапшота с заголовками `### <names>`, а смена `{en, ru}` на запись по локалям даёт по три-четыре имени на каждое поле.
  target: wontfix: версия выпущена давно, ядро ставит один владелец, переписывать историю выпусков незачем
- source_spec: `_bmad-output/implementation-artifacts/spec-6-12-generated-demo-photos.md`
  summary: Контекст эпика 6 (`epic-6-context.md`) расходится с решениями истории 6.12 о фото демо.
  evidence: Строки о фото демо требуют ручной генерации владельцем, запрещают узнаваемые места, ждут даты из EXIF и понижения максимального размера, а 6.12 генерирует кадры агентом с утверждением владельца, допускает сходство с известными местами, оставляет дату в yaml и использует ограниченный апскейл; файл — контекст агентов, поэтому отложено.
  closed_by: epic-6-retro-2026-12-09.md -- строк о фото демо в `epic-6-context.md` уже нет (пункт 8 первой ретро)
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: `scripts/build-demo-from-pack.ts` разрастается в god-file: упаковка, сборка для e2e и CI, ~30 приёмочных `assert*` и негативные сценарии в одном файле; блок `try/buildInto/finally rmSync` скопирован шесть раз.
  evidence: ретро эпика 6, A1: 1265 строк, тест — 1568; `scripts/build-demo-from-pack.ts:1174-1248`, `:1195-1244`.
  target: wontfix: копии блока сборки убраны (ретро-2), а разбиение файла даёт цикл импортов с общими помощниками
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: `scripts/lib/api-surface.ts` смешивает извлечение поверхности, диф схем, разбор аргументов и разбор CHANGELOG; `upgrading.ts` тянет его ради одного markdown-хелпера.
  evidence: ретро эпика 6, A2: 1390 строк; `scripts/lib/api-surface.ts:198-306,953-1115,1327-1390`; `scripts/lib/upgrading.ts:1`.
  target: wontfix: внутренний модуль гейта, работает; разбиение не окупается без изменения поведения
- source_spec: `_bmad-output/implementation-artifacts/spec-6-13-core-written-files-and-the-site-formatter.md`
  summary: пресет Prettier ядра, подключённый строкой (`.prettierrc.json` или ключ `prettier` в `package.json`), не применяется вовсе, хотя `install` принимает такую ссылку как расширяющую пресет.
  evidence: `presets/prettier.mjs` экспортирует только `astrumScenaPrettier` без default, а Prettier берёт shared config по строке из default-экспорта; `configs.ts` считает конфиг своим, если текст содержит спецификатор.
  closed_by: spec-7-1a-core-docs-and-api-gate.md -- docs/troubleshooting.md и docs/tooling.md: пресет действует только через `prettier.config.mjs`; строковая ссылка проверена пробой — Prettier пишет `Ignored unknown option` и форматирует своими умолчаниями
- source_spec: `_bmad-output/implementation-artifacts/spec-6-13-core-written-files-and-the-site-formatter.md`
  summary: сайт, который расширяет пресет и задаёт `useTabs: false` или `endOfLine: 'crlf'`, получает переписанные `prettier --write .` дескриптор релиза и CSS токенов раскладки, после чего падают гейты `images-policy` и `layout-tokens`.
  evidence: эти файлы писатели выдают в форме пресета, но пресет их не закрепляет; находка ревью Codex 6.13 (B6), существовала до истории.
  closed_by: spec-7-1a-core-docs-and-api-gate.md -- docs/troubleshooting.md: свои `useTabs`/`endOfLine` переписывают дескриптор релиза и токены раскладки и роняют `images-policy` и `layout-tokens`; выход — оставить значения пресета или `.prettierignore`
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: `z.config({ jitless: true })` глобален для экземпляра zod, который сайт получает из `astro/zod`, и нигде не задокументирован.
  evidence: ретро эпика 6, R6 (CONFIRMED, 6.15 × схемы сайта): `packages/core/src/config/zod-jitless.ts:7`; решение ретро — задокументировать.
  closed_by: spec-7-1a-core-docs-and-api-gate.md -- docs/troubleshooting.md: `jitless` глобален для zod сайта из `astro/zod`; сайт не выключает его
- source_spec: `_bmad-output/implementation-artifacts/spec-6-19b-dev-loop.md`
  summary: После правки словаря сайта в `astro dev` заголовки `:::note`/`:::links` в `.md`-документах могут остаться старыми и после перезапуска настройки: glob-лоадер Astro хранит отрендеренный HTML, а заголовки живут в замыканиях mdast-плагинов, не входящих в дайджест конфига; оценка — medium, не проверено.
  evidence: ревью 6.19b (Codex edge E17); dev-проба 6.19b проверяет заголовок только в `.mdx` (рендер на лету); проверить правкой `note.title` при `:::note` в `.md`-документе запущенного dev-сервера.
  closed_by: spec-7-1a-core-docs-and-api-gate.md -- dev-проба 7.1a подтвердила: `.mdx` обновляется сразу, `.md` остаётся старым и после перезапуска `astro dev`, обновляется правкой документа или удалением `.astro/data-store.json`; описано в docs/troubleshooting.md
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: необязательное чтение файла сайта написано руками в обход `readYaml`, без пути файла в ошибке (было три места, ретро-2 A3 нашла четвёртое: `lib/content/factcheck-io.ts:40`).
  evidence: ретро эпика 6, A4: `lib/featured.ts:38-48`; `lib/blocks/gallery/image-sets.ts:94-103`; `cli/images/place-gps-bounds.ts:80-91`; `config/yaml-file.ts:9`.
  closed_by: spec-7-1e-core-fixes-after-epic-6.md -- `readOptionalYaml` в `config/yaml-file.ts`; featured, image-sets, place-gps-bounds и factcheck-io читают через него, ошибка называет файл; тест-гейт в `yaml-file.test.ts`
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: три формата ошибок схемы: `validate()`, ручное форматирование в `place-gps-bounds.ts` и сырой `error.message`.
  evidence: ретро эпика 6, A5: `cli/images/place-gps-bounds.ts:63-69`; `lib/variant-css.ts:75-76`.
  closed_by: spec-7-1e-core-fixes-after-epic-6.md -- place-gps-bounds, variant-css, factcheck, записи контента (`files.ts`), реестр мастеров и леджер публикаций валидируют через `validate()`; тест-гейт в `yaml-file.test.ts`
- source_spec: `_bmad-output/implementation-artifacts/spec-6-18b-gallery-and-album-intro-layout.md`
  summary: пороги колонок в `gallerySizes` (`240·(n+1) + 32`) не учитывают промежуток сетки и `mobileFirstOnly`, поэтому около порога `sizes` обещает две колонки, пока сетка ещё в одну.
  evidence: Codex-ревью 6.18b (blind B1, edge E4): `resolveActualColumns` в `gallery/geometry.ts` считает `floor((W + gap) / (240 + gap))`, а пороги в `sizes.ts` — без `gap`; промежуток — CSS-токен `contentGapVar`, его px при сборке не известен. Было и до 6.18b, обрезка лишь увеличила разницу.
  closed_by: spec-7-1e-core-fixes-after-epic-6.md -- `gallerySizes` считает колонки через `resolveActualColumns` с px промежутка из темы (`theme/content-gaps.ts`) и `mobileFirstOnly`; тест на ширинах 320–2560
- source_spec: `_bmad-output/implementation-artifacts/spec-6-18b-gallery-and-album-intro-layout.md`
  summary: `wrapAroundSizes` не учитывает CSS-минимум картинки Wrap Around (`--wrap-min-media: 160px`), поэтому узкая картинка обещает меньше, чем рисуется.
  evidence: Codex-ревью 6.18b (blind B5, edge E2): `width: 20` при prose 600 даёт в `sizes` 114px, а `wrap-around.css` держит не меньше 160px; было и до 6.18b.
  closed_by: spec-7-1e-core-fixes-after-epic-6.md -- `wrapAroundSizes` поднимает каждый участок до 160px; тест на вьюпортах 513–2560
- source_spec: `_bmad-output/implementation-artifacts/spec-6-18b-gallery-and-album-intro-layout.md`
  summary: `mosaicLayout` подбирает мозаику по шапке 1024 px, а при `layout.gallery` шире 1440 шапка шире, текст ниже, и мозаика может оказаться выше текста.
  evidence: Codex-ревью 6.18b (blind B7, edge E8): `HEADER_WIDTH_PX = 1024` в `album-intro.ts`; при шапке ~1600 px мозаика 167 px стоит рядом с текстом ~96 px по той же оценке. Демо (1440) не затронуто; допущение было и до 6.18b.
  closed_by: spec-7-1e-core-fixes-after-epic-6.md -- шапка — `galleryAsideMaxWidth` контейнера страницы альбома из `layout`; сетка альбома и Portfolio тоже
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-12-09.md`
  summary: `moreDocumentsSizes` держит жёсткие 680 px, которые 6.18 AC3 убрал у Gallery и Wrap Around.
  evidence: ретро-2 эпика 6, S9: `packages/core/src/lib/portfolio/sizes.ts:199`.
  closed_by: spec-7-1e-core-fixes-after-epic-6.md -- `moreDocumentsSizes` берёт `layout.prose`/`medium`/`standard`, `wide` в CSS — `--container-standard`
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-12-09.md`
  summary: перезапуск dev не следит за `src/overrides/`, снимком контента модулей и файлом `theme.favicon.file`: новая точка замены или иконка подхватываются только ручным перезапуском.
  evidence: ретро-2 эпика 6, R2: `packages/core/src/index.ts:116-126`; `overrides/points.ts:65`; `index.ts:186-197,228-236`.
  closed_by: spec-7-1e-core-fixes-after-epic-6.md -- `dev-restart.ts`: `add`/`unlink` в `src/overrides/`, каталогах контента ядра и включённых модулей и файла favicon перезапускают настройку; тест в `index.test.ts`
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2a-site-drafts.md`
  summary: публичный API страницы черновика (экспорт `./draft`: оболочка с мета, перевод ключей, пути по локалям, настройка секции `drafts.<id>`) и черновик демо `site-gear` на нём, с e2e и сборкой из `pnpm pack`.
  evidence: решение владельца 2026-12-10 разбить 7.2a: спека вышла ~3800 токенов; страницы модулей ядра берут `layouts/base.astro`, `i18n/ui.ts`, `config/site.ts` глубокими импортами, публичного способа нарисовать страницу в оболочке нет — это отдельная поставка поверх механизма черновиков.
  seen_again: spec-7-2a-site-drafts.md -- ревью 7.2a (R13, R14): sitemap черновика проверен только через хелперы, а загрузка записи его коллекции — только схемой; черновик демо должен дать страницу с записью коллекции в собранном HTML и её URL на каждой локали в sitemap сборки.
  closed_by: spec-7-2a2-draft-page-api-and-demo.md -- экспорт `./draft` (`DraftPage`, `draftPaths`, `draftTranslations`, `draftConfig`, `draftEntries`, контракт `src/draft/index.d.ts`); черновик демо `site-gear` на нём, `e2e/drafts.spec.ts` проверяет страницу в оболочке, порядок записей и sitemap, сборка из `pnpm pack` — `assertDraftPages` и sitemap в `assertSiteFiles`
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2a-site-drafts.md`
  summary: смена только схемы коллекции в `draft.ts` может не сбросить кеш content layer, и сборка возьмёт записи, разобранные старой схемой.
  evidence: ревью 7.2a (R15, maybe-false): Astro хеширует `content.config.ts` и его граф Vite, а `draft.ts` импортируется мимо Vite (`modules/drafts.ts` `importDraft`); решит сборка демо-черновика с правкой только схемы и проверкой записи.
  closed_by: spec-7-2a2-draft-page-api-and-demo.md -- подтверждено сборкой демо (правка только схемы оставляла старые записи); загрузчик `modules/draft-loader.ts` сбрасывает store коллекции черновика при смене digest его файлов вне `pages/`; тест в `draft-loader.test.ts`
- source_spec: `_bmad-output/implementation-artifacts/spec-6-18c-data-labels-and-language-e2e.md`
  summary: снимок API (`x-refinements`) не различает `localizedText(locales)` и `localizedText(locales, { required: true })`, поэтому сужение схемы до непустых текстов проходит `check:api-breaking` незамеченным.
  evidence: Codex-ревью 6.18c (blind B3): дайджест `superRefine` берётся из исходника замыкания (`scripts/lib/api-surface.ts`, `capturedSource`), а `required` — параметр, не исходник; все такие поля дают один дайджест `d6b7290780a4` в `api-snapshot/site-files.json`. Механизм был до 6.18c; в 6.18c владелец решил, что запрет пустых подписей не breaking.
  closed_by: spec-7-4b-gates-catch-missed-cases.md -- `scripts/lib/api-surface.ts` дописывает к исходнику проверки захваченные её замыканием примитивы (`required=true`), поля с `required: true` получили свой дайджест в `site-files.json`; тест в `api-surface.test.ts`
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1b-site-init-command.md`
  summary: светлая тема демо (и шаблона темы `init`, скопированного из неё) даёт текст на белом 2.71:1, ссылки 2.45:1 и текст подвала 2.32:1 — ниже 4.5:1.
  evidence: ревью 7.1b (Codex blind B15b, edge E19): `packages/core/templates/site/src/theme/theme.css:220-231`, та же палитра в `demo/src/theme/theme.css`; палитра появилась до 7.1b, шаблон её только скопировал.
  closed_by: spec-7-4b-gates-catch-missed-cases.md -- светлая палитра демо и шаблона — `#767676`, `#9f5a26`, `#6b6b6b`; гейт `astrum-scena check contrast` (`cli/contrast.ts`) в `astrum-scena check` и `pnpm check`, тест шаблона в `cli/contrast.test.ts`
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2a-site-drafts.md`
  summary: `check pages` не видит `.test.astro`/`.spec.astro`, а `coreRoutes` и маршрутизация Astro делают из них страницы.
  evidence: ревью 7.2a (R16): `packages/core/src/cli/commands/check-pages.ts:12` `TEST_FILE` ловит только js/ts, `integration-parts.ts:35` берёт любой `.astro`; так же для `src/pages` ядра и сайта, было до 7.2a.
  closed_by: spec-7-4b-gates-catch-missed-cases.md -- `TEST_FILE` в `check-pages.ts` берёт расширения страниц Astro (`astro`, `md`, `mdx`, `html`, js/ts); кейсы в `check-pages.test.ts` для четырёх папок страниц
- source_spec: `_bmad-output/implementation-artifacts/spec-7-4a-core-404-page.md`
  summary: `check:api-breaking` помечает новый ключ словаря ядра `[compatible]`, хотя сайт с локалью без словаря ядра (код из `content.catalog`) обязан добавить его в `src/i18n/<locale>.yaml`, иначе сборка падает.
  evidence: ревью 7.4a (Codex blind B1): `packages/core/src/i18n/dictionaries.ts:20-22` — ключ, которого не даёт ни один источник, роняет сборку локали; прогон `pnpm check:api-breaking` 2026-12-11 вывел `notFound.*` как `[compatible]`; так же гейт оценивал прежние ключи (`note.title`, `links.title`).
  closed_by: spec-7-4b-gates-catch-missed-cases.md -- `compareList` классифицирует добавленный ключ `i18n` как breaking с пояснением про локаль без словаря ядра; `notFound.*` описаны в `CHANGELOG.md` и `UPGRADING.md`
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1d-from-scratch-check.md`
  summary: `astrum-scena <command> --help` (`init --help` и любая другая команда) печатает общий usage, а не опции команды (`--root` и другие), поэтому новый владелец узнаёт их только из `docs/reference/cli.md`.
  evidence: проверка «с нуля» 7.1d, прогон 1, пробел G5 (`7-1d-from-scratch-log.md`); поведение CLI 7.1d не меняет (Never спеки).
  closed_by: spec-7-4c-cli-help-and-install-path.md -- ветка `--help` в `run.ts` печатает `commandHelp`/`groupHelp` из `registry.ts` (опции с описаниями `OPTION_DESCRIPTIONS`); тесты в `run.test.ts` для каждой команды из `COMMANDS`, групп, голого и неизвестного
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1d-from-scratch-check.md`
  summary: `astrum-scena init` в каталоге без `package.json` подсказывает `pnpm add` с пирами без диапазонов и без `pnpm approve-builds esbuild` — ту команду, от которой 7.1d увела README и getting started.
  evidence: ревью 7.1d, verification-gap V4: `packages/core/src/cli/commands/init.ts:185` печатает `SITE_PEERS.join(' ')`, `init.test.ts:240` ждёт эту строку; прогон 1 показал, что пиры без диапазонов ставят `@astrojs/react` 7.x при `^6.0.1` ядра.
  closed_by: spec-7-4c-cli-help-and-install-path.md -- подсказка строится `installCommands` в `init.ts` (пиры с диапазонами `peerDependencies`, `pnpm approve-builds esbuild`, `pnpm exec astrum-scena init`); `scripts/install-commands.test.ts` сравнивает её с блоком README и getting started, `init.test.ts` — вывод
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1d-from-scratch-check.md`
  summary: с pnpm 12 `pnpm exec` до `pnpm approve-builds esbuild` не падает с `ERR_PNPM_IGNORED_BUILDS`, а только предупреждает, поэтому README и getting started («pnpm 11 or later», каждый `pnpm exec` падает до одобрения) для pnpm 12 неверны, а проверка сайта из `init` (`assertInitSite` в `build-demo-from-pack.ts`) у владельца с pnpm 12 падает.
  evidence: прогон `pnpm test:e2e:docker` 2026-12-10: во временном сайте без `packageManager` corepack поставил pnpm 12.28.0, `pnpm add` вывел «Ignored build scripts: esbuild», а `pnpm exec astrum-scena --help` вышел с 0; CI ставит pnpm 11.14.0 через `pnpm/action-setup` и этого не видит, docker-команды e2e теперь закрепляют pnpm репо.
  closed_by: spec-7-4c-cli-help-and-install-path.md -- замер: поведение меняется на pnpm 11.28.0, а не между мажорами (`pnpm add` падает с `ERR_PNPM_IGNORED_BUILDS` везде, `pnpm exec` с 11.28 и на 12 работает); ядро поддерживает pnpm 11.28+ и 12 (`SUPPORTED_PNPM`), README, getting started и troubleshooting описывают это поведение, проба `exec` из `assertInitSite` убрана, сайт из `init` проверяется на pnpm репо (12) и на 11.29.1 (`--init-pnpm`, `--init-site-only` в CI)
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: одноязычный вариант проверяется CLI только с опорной `en`; сайт с одним `ru` или `de` (где `/status/` показывает служебный английский) не собирается ни разу.
  evidence: ретро эпика 6, R5 (CONFIRMED, пробел покрытия, 6.10 × 6.11 × CLI): `build-demo-from-pack.ts:641,1234-1244`; `config/locale-schema.ts:61-64`.
  closed_by: spec-7-4d-config-layer-and-one-locale.md -- шаг `one-locale-dist` в `scripts/build-demo-from-pack.ts` собирает демо из тарбола на одной `de` из `ru`-контента (`withOneLocale`), у которой нет словаря ядра; `assertOneLocaleBuild` проверяет её страницы, отсутствие `en/`, `ru/` и `hreflang`, имя языка из словаря сайта на `/rights/`
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: слой config зависит от modules, а тот читает ФС (`node:fs`), поэтому каждый импортёр `siteSchema` тянет fs.
  evidence: ретро эпика 6, A6: `config/site-schema.ts:8`; `config/lock.ts:13`; `modules/registry.ts`.
  closed_by: spec-7-4d-config-layer-and-one-locale.md -- `disabledModuleContentErrors` вынесен в `modules/content-files.ts`, `pagesDir` модуля ядра хранится относительно `src/` (абсолютный даёт `modulePagesDir` в `integration-parts.ts`), проверка пути водяного знака — `config/posix-path.ts`; гард `config/site-schema-bundle.test.ts` бандлит `site-schema.ts` esbuild для платформы `neutral` и падает на node-встроенном модуле
- source_spec: `_bmad-output/implementation-artifacts/epic-6-retro-2026-11-30.md`
  summary: четыре соглашения для фикстур тестов (`__fixtures__/`, `fixtures/`, `test-fixtures/`, `test-fixtures.ts`); `files` в `package.json` ядра исключает каждое по отдельности.
  evidence: ретро эпика 6, A7: `packages/core/package.json`.
  closed_by: spec-7-4d-config-layer-and-one-locale.md -- все фикстуры ядра в `__fixtures__/` своей папки (`git mv`), `files` исключает их одним правилом `!src/**/__fixtures__`; гард `scripts/core-fixtures.test.ts`, тарбол проверяет `packedFixtures` в `demo:packed`
- source_spec: `_bmad-output/implementation-artifacts/spec-7-4b-gates-catch-missed-cases.md`
  summary: Сайт с локалью без словаря ядра (например `de`) не собирается: `languageKey` (`packages/core/src/i18n/dictionaries.ts:41`) бросает на `language.de`, которого нет в ядре и которое сайт не может дать своим словарём, — пример `de` в записи `notFound.*` из `UPGRADING.md` поэтому не проверяем.
  evidence: ревью 7.4b (blind); `isCoreUIKey` проверяет только ключи `en` ядра, а `rights.astro:45` зовёт `languageName(locale, locale)` для каждой локали сайта.
  closed_by: spec-7-4d-config-layer-and-one-locale.md -- имя языка без ключа ядра сайт пишет ключом `language.<код>` в словаре каждой своей локали: `loadDictionaries` требует его, схема словаря принимает только коды `content.locales`, `languageKey` отдаёт ключ любой локали; тесты в `dictionaries.test.ts`, `shell.test.ts`, сборка `de` из тарбола
- source_spec: `_bmad-output/implementation-artifacts/spec-6-17b-csp-and-packed-demo-checks.md`
  summary: у ядра нет страницы 404: неизвестный путь сайта получает ответ хостинга, а не страницу в оболочке сайта с его навигацией и языком.
  evidence: решение владельца 2026-12-02 по 6.17b; в `packages/core/src/pages` и в демо нет `404.astro`, поэтому e2e CSP проверяет только, что `wrangler pages dev` отвечает на неизвестный путь 404 с заголовками общего правила `_headers`.
  target: story 7-4-core-debt-after-epic-6
  closed_by: spec-7-4a-core-404-page.md
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2a2-draft-page-api-and-demo.md`
  summary: невалидный `site.lock.yaml`, записанный во время перезапуска `astro dev`, даёт 500 на каждой странице вместо работы на прежнем конфиге, потому что страницы ядра сами перечитывают lock с диска.
  evidence: полный `pnpm test:e2e` 7.2a2 упал в `assertDevReloadsLock` (`scripts/build-demo-from-pack.ts:1899`): ошибка `devReloadProbe: unrecognized key` из рендера страницы (`src/config/yaml-file.ts:59`, label null), без «Continuing with previous valid configuration». Astro 7.4 `core/dev/restart.js` `shouldRestartContainer` отбрасывает изменение watch-файла при `restartInFlight`, а `config/site.ts` читает lock при загрузке модуля. Воспроизведение: `astro dev` пакетного демо, тронуть `src/drafts/site-gear/draft.ts`, через ~150 мс записать невалидный lock — 6 из 6 запросов 500; без принудительного перезапуска проверка прошла 11 из 11. Механизм старше 7.2a2; исправление — страницы берут конфиг последнего успешного setup (виртуальный модуль), а не читают lock.
  target: story 7-4-core-debt-after-epic-6
  seen_again: spec-7-4a-core-404-page.md -- первый запуск `pnpm test:e2e` при исправлениях ревью 7.4a упал до Playwright: `assertDevReloadsLock` не дождался `/en/`, Vite терял module runner при перезапуске («transport was disconnected, cannot call fetchModule»); повторный и следующий полный прогон зелёные, изменения 7.4a dev-перезапуск не трогают.
  seen_again: spec-7-4d-config-layer-and-one-locale.md -- при планировании 7.4d отделено в историю 7.4e (`7-4e-dev-keeps-last-config`, критерии 9 и 11), запись закрывает она.
  closed_by: spec-7-4e-dev-keeps-last-config.md
- source_spec: `_bmad-output/implementation-artifacts/spec-7-4c-cli-help-and-install-path.md`
  summary: `ASTRO_DISABLE_UPDATE_CHECK=true` в `startSiteDev` (`scripts/build-demo-from-pack.ts`) ничем не охраняется: без него `assertDevReloadsLock` локально на томе Dropbox снова падает через раз, а CI этого не видит, потому что Astro в CI обновления не проверяет.
  evidence: ревью 7.4c (verification-gap); диагностика 7.4c: первый `astro dev` пишет `.astro/settings.json`, Dropbox даёт второе событие FSEvents, Astro перезапускается посреди синхронизации контента (2 из 3 падений, с переменной 0 из 2).
  target: story 7-4-core-debt-after-epic-6
  seen_again: spec-7-4d-config-layer-and-one-locale.md -- при планировании 7.4d отделено в историю 7.4e (`7-4e-dev-keeps-last-config`, критерии 9 и 11), запись закрывает она.
  closed_by: spec-7-4e-dev-keeps-last-config.md
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1e-core-fixes-after-epic-6.md`
  summary: сетка MoreDocuments делит ширину на `columns`, хотя ниже 720px контейнера `card-grid.css` раскладывает `auto-fit`, и карточка рисуется шире подсказки.
  evidence: Codex-ревью 7.1e (blind B9, edge E5, verification-gap): `sizes.ts` `moreDocumentsSizes` против `card-grid.css:10`; prose по умолчанию, четыре колонки, gap 16 — `sizes` 170px при треках 316px; формула была до 7.1e.
  target: story 7-5-image-sizes-match-css-layout
  closed_by: spec-7-5a-card-sizes-follow-css-grid.md
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1e-core-fixes-after-epic-6.md`
  summary: masonry MoreDocuments игнорирует `width` и `columns` блока и всегда обещает 25vw.
  evidence: Codex-ревью 7.1e (blind B10): ветка masonry `moreDocumentsSizes` против `card-masonry.astro:38`; широкий блок в одну колонку на 1000px — `sizes` 250px при карточке ~968px; было до 7.1e.
  target: story 7-5-image-sizes-match-css-layout
  closed_by: spec-7-5a-card-sizes-follow-css-grid.md
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1e-core-fixes-after-epic-6.md`
  summary: карточки Portfolio считают колонки без числа альбомов, а `auto-fit` схлопывает пустые треки, поэтому единственная обложка приходит вдвое мельче.
  evidence: Codex-ревью 7.1e (blind B11): `cardGridColumns` против `album-cards.astro:67`; основная колонка 619px с одним альбомом — `sizes` ~302px при карточке почти во всю ширину; было до 7.1e.
  target: story 7-5-image-sizes-match-css-layout
  closed_by: spec-7-5a-card-sizes-follow-css-grid.md
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1e-core-fixes-after-epic-6.md`
  summary: случайная justified-галерея считает `sizes` по среднему аспекту всего пула, а браузер раскладывает выбранную выборку, поэтому квадратная ячейка может прийти вдвое мельче.
  evidence: Codex-ревью 7.1e (blind B6): `build-data.ts` (`averageAspect` пула) против `ui/gallery-coordinator.ts:193`; пример — 648px, gap 16, пул из двух квадратов и двух 3:1, `sizes` 158px при ячейке 316px; было до 7.1e.
  target: story 7-5-image-sizes-match-css-layout
  closed_by: spec-7-5b-gallery-and-album-sizes-follow-rows.md
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1e-core-fixes-after-epic-6.md`
  summary: justified-галерея без JS (flex-раскладка) может рисовать ячейки шире, чем обещает `sizes`.
  evidence: Codex-ревью 7.1e (blind B7): `gallery.astro:258` против `gallerySizes`; 800px, gap 16, четыре 3:2 при `columns: 3` — первая строка две по 392px, `sizes` ~261px; было до 7.1e.
  target: story 7-5-image-sizes-match-css-layout
  closed_by: spec-7-5b-gallery-and-album-sizes-follow-rows.md
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1e-core-fixes-after-epic-6.md`
  summary: justified-альбомы обещают фиксированные 400px на десктопе, хотя при высокой строке широкое фото рисуется шире.
  evidence: Codex-ревью 7.1e (blind B12): `SURFACE_SIZES.albumGrid` против `photo-item.astro:52`; фото 2:1 при строке 300px — 600px; литерал был до 7.1e.
  target: story 7-5-image-sizes-match-css-layout
  closed_by: spec-7-5b-gallery-and-album-sizes-follow-rows.md
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2a2-draft-page-api-and-demo.md`
  summary: правило стиля в `.cursor/rules/code-style.mdc` разрешает default export только в конфигах инструментов, а пресет ядра с 7.2a2 разрешает его и в `src/drafts/<id>/draft.ts`.
  evidence: ревью 7.2a2 (R9): `packages/core/src/eslint.ts` — `files: ['**/*.config.{ts,mts,cts,js,mjs,cjs}', '**/src/drafts/*/draft.ts']`; файл правил агента правится отдельно от истории.
  target: story 7-6-core-fixes-after-epic-7
  closed_by: spec-7-6-core-fixes-after-epic-7.md
- source_spec: `_bmad-output/implementation-artifacts/spec-7-3-skills-operations-guide.md`
  summary: `front-audit/SKILL.md` называет гейт `check pages` без префикса бина, поэтому гейт гайда по skills (`scripts/skills-guide.test.ts`) не видит его, и раздел `/front-audit` в `docs/skills.md` его не перечисляет.
  evidence: ревью 7.3 (R16): `packages/core/skills/front-audit/SKILL.md:62` — «`check css-layers`, `check layout-tokens` and `check pages`»; спек 7.3 запрещает менять `SKILL.md`; правка — `astrum-scena check pages` в `SKILL.md` и строка в разделе гайда.
  target: story 7-6-core-fixes-after-epic-7
  closed_by: spec-7-6-core-fixes-after-epic-7.md
- source_spec: `_bmad-output/implementation-artifacts/spec-7-3-skills-operations-guide.md`
  summary: черновик документа без файла одной из локалей, возможно, проходит `check content`, а сборка `/status/` требует все локали — тогда `/validate` даёт зелёные проверки и падающую сборку (не проверено, medium, если верно).
  evidence: ревью 7.3 (R17, blind); решит сборка демо с черновиком статьи без `.ru.mdx` после зелёного `astrum-scena check content`; поведение ядра старше 7.3.
  target: story 7-6-core-fixes-after-epic-7
  closed_by: spec-7-6-core-fixes-after-epic-7.md
- source_spec: `_bmad-output/implementation-artifacts/spec-7-4c-cli-help-and-install-path.md`
  summary: на pnpm 11.28 в интерактивной оболочке `pnpm exec` до `pnpm approve-builds esbuild`, возможно, видит недорешённый `allowBuilds`, переустанавливает и падает, хотя документация 7.4c говорит, что `exec` уже работает (не проверено, medium, если верно).
  evidence: ревью 7.4c (blind); замер 7.4c шёл неинтерактивно; решит `pnpm exec astrum-scena --help` в TTY на pnpm 11.28.0 после `pnpm add` с тарболом до одобрения.
  target: story 7-6-core-fixes-after-epic-7
  closed_by: spec-7-6-core-fixes-after-epic-7.md
- source_spec: `_bmad-output/implementation-artifacts/spec-7-5a-card-sizes-follow-css-grid.md`
  summary: сетка карточек с `ratio` кадрирует обложку `object-fit: cover`, и фото шире рамки рисуется шире, чем обещает `sizes`, описывающий рамку.
  evidence: Codex-ревью 7.5a (blind B4): `card.css:58` против `moreDocumentsSizes`/`galleryAsideColumnSizes`; фото 3:2 в портретной рамке 300px рисуется ~675px до обрезки; так было и до 7.5a (литералы `SURFACE_SIZES`).
  target: story 7-6-core-fixes-after-epic-7
  closed_by: spec-7-6-core-fixes-after-epic-7.md
- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-isolate-migration-zone.md`
  summary: `content:import:full --check` не проходит в рабочем режиме (ADR-0012): ожидаемая full-проекция расходится с отредактированным `src/content` (дрейф отчёта `docs/migration/s12-import-report.md` / `migration/data/s12-import-report.json`, `sunrises-for.yaml`, статей) и ссылается на отсутствующие документы (например `src/content/articles/anime.en.md`), а `content:decisions:check` — на расхождении `docs/migration/s12-content-review.md`; починить full `--check` под рабочий режим (или переопределить его роль в `import-wp`).
  evidence: на `baseline_commit` b76b5c4 и после переноса набор дрейфов/отсутствующих файлов full `--check` совпадает поэлементно (45 строк, отличается только путь отчёта), сгенерированные артефакты байт-идентичны; после переноса первой ошибкой стал `docs/migration/s12-import-report.md`, потому что новый путь `migration/data/…` сортируется после `docs/…`.
  target: story 8-1-migrate-wp-package
  closed_by: spec-8-1c-migrate-wp-importer.md
- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-isolate-migration-zone.md`
  summary: В errata-процедуре `docs/08-content-model.md` и ADR-0011 `content:import:full` стоит до починки `sourceDigest` перевода; если импортёр отвергает approved-перевод с протухшим digest, порядок шагов неверен (medium, не проверено).
  evidence: Codex-ревью 2.4 (blind); решит прогон `verifyTranslation` (`migration/lib/translations.ts`) на approved-переводе после правки RU-тела.
  target: story 8-1-migrate-wp-package
  closed_by: spec-8-1c-migrate-wp-importer.md
- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-isolate-migration-zone.md`
  summary: Генераторы review-пакетов и отчётов импорта пишут старые пути `data/migration/…` (`migration/lib/translation-review.ts:130`, `migration/lib/decisions-review.ts:50`, `migration/scripts/import-content.ts:285,442`); исправить при выносе migrate-wp вместе с регенерацией `docs/migration/*`.
  evidence: Codex-ревью 2.4 (edge); правка меняет вывод импортёра и tracked-доки, что история 2.4 запрещала.
  target: story 8-1-migrate-wp-package
  closed_by: spec-8-1c-migrate-wp-importer.md
- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-isolate-migration-zone.md`
  summary: `loadContentInventory` (`migration/lib/content-inventory.ts`) не покрыт тестом загрузки из перенесённых путей; откат путей ловится только ручным `content:decisions:check`.
  evidence: Codex-ревью 2.4 (verification-gap); тесты решений строят inventory вручную (`migration/lib/decisions.test.ts:12`).
  target: story 8-1-migrate-wp-package
  closed_by: spec-8-1c-migrate-wp-importer.md
- source_spec: `_bmad-output/implementation-artifacts/spec-5-10-translate-code-comments-to-english.md`
  summary: `content:import:fixture:check` и `content:decisions:check` не запускаются ни в `pnpm check`, ни в CI — по правилу `AGENTS.md` их нужно включить в джоб или удалить.
  evidence: найдено при переводе `migration/` в 5.10 (пакет 5); в цепочке `check` (`package.json:19`) и в `.github/workflows/ci.yml` этих скриптов нет.
  deferred_to: Story 8.1 — при упаковке migrate-wp подключить CLI-проверки в его CI или удалить; живой сайт миграцию не вызывает, команды здесь не запускались.
  target: story 8-1-migrate-wp-package
  seen_again: spec-8-1b-migrate-wp-package-and-wp-parsing.md -- `normalize` в migrate-wp больше не пишет `fixtures/representative.json` (выборка по реальным WP-ID из `content-fixture.ts` не перенесена), поэтому 8.1c либо удаляет режим фикстуры, либо даёт выборку из данных сайта
  closed_by: spec-8-1c-migrate-wp-importer.md
- source_spec: `_bmad-output/implementation-artifacts/spec-5-10-translate-code-comments-to-english.md`
  summary: Устаревшие ссылки на этапы и пути в строках `migration/` — сообщения ошибок «plan 7» и «S8 importer» в `decisions.ts` и `import-modes.ts`, «canonical RU source» в `normalize-wordpress.ts`, заголовок `S12/4` и путь `data/migration/…` в пакетах `translation-review.ts` и `decisions-review.ts` (под drift-проверкой).
  evidence: 5.10 переводит комментарии, имена тестов и русские сообщения CLI; английские строки и отчёты для владельца вне её объёма, гейт строки не проверяет.
  deferred_to: Story 8.1 — обновить вывод и регенерировать отчёты при упаковке migrate-wp; импорт и отчёты в закрытии эпика 5 не меняются.
  target: story 8-1-migrate-wp-package
  closed_by: spec-8-1c-migrate-wp-importer.md
- source_spec: `_bmad-output/implementation-artifacts/spec-5-10-translate-code-comments-to-english.md`
  summary: Возможный мёртвый код — `editHtmlAnchorHref` (`errata-edit.ts`, только тесты), `countRussianLetters`/`containsRussian` (`language.ts`, только `migration/`), повторные replace в `stripPresentation` (`importer.ts`), непрочитанный `translations` из `checkFullCandidate`, `DecisionInventory.masterExcluded`, скрипты `content:translations:draft` и `content:translations:refresh-digest` без вызывающих.
  evidence: исполнители пакетов 2 и 5 не нашли вызывающих при переписывании комментариев; код в 5.10 не менялся.
  deferred_to: Stories 6.2 / 8.1 — перепроверить фактических потребителей при переносе живого кода и migrate-wp; это гипотеза долга, автоматического удаления нет.
  partial_by: spec-6-2-c3-epic-5-debt.md -- в ядре подтверждено и удалено: `language.ts` (`containsRussian`, `countRussianLetters` — вызывающие только в `migration/` исходника) и `editHtmlAnchorHref` с `locateAnchorParts` (вызывающих нет ни в ядре, ни в исходнике, skill `factcheck-apply` его не называет); остальные экспорты `errata-edit.ts` живые (skill `factcheck-apply`, `translation-freshness.ts`) и покрыты перенесённым тестом. Осталось для 8.1: `stripPresentation` (`importer.ts`), `translations` из `checkFullCandidate`, `DecisionInventory.masterExcluded`, скрипты `content:translations:draft`/`refresh-digest` — код миграции в ядро не переносится.
  target: story 8-1-migrate-wp-package
  closed_by: spec-8-1c-migrate-wp-importer.md
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1b-migrate-wp-package-and-wp-parsing.md`
  summary: Разбор SQL-дампа (`packages/migrate-wp/src/wordpress/mysql-dump.ts`) молча пропускает `INSERT` с префиксом таблиц не `wp_`, со списком колонок или отступом, и корпус может выйти неполным или пустым.
  evidence: Codex-ревью 8.1b (blind, edge): регэксп заголовка и `supportedTables` знают только `wp_*`; код перенесён как есть, на сайте №1 префикс `wp_`.
  closed_by: spec-8-2a-dump-and-qtranslate-parsing.md
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1b-migrate-wp-package-and-wp-parsing.md`
  summary: Обрезанный SQL-дамп, оборванный внутри `INSERT` или строки в кавычках, разбирается без ошибки (`mysql-dump.ts`), и `normalize` пишет неполный корпус.
  evidence: Codex-ревью 8.1b (blind, edge): в конце потока `parseSqlStream` не проверяет `mode` и `rowParser.complete`.
  closed_by: spec-8-2a-dump-and-qtranslate-parsing.md
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1b-migrate-wp-package-and-wp-parsing.md`
  summary: Разбор qTranslate (`packages/migrate-wp/src/qtranslate.ts`) кладёт блок третьего языка (`[:de]…`) в оба языка как нейтральный текст.
  evidence: Codex-ревью 8.1b (blind, edge): ветка `else target = 'neutral'` для любого языка кроме ru/en; сайт №1 двуязычный.
  closed_by: spec-8-2a-dump-and-qtranslate-parsing.md
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1b-migrate-wp-package-and-wp-parsing.md`
  summary: Пустой EN-блок qTranslate (`[:ru]Текст[:en][:]`) даёт пустой английский без `enMissing`, и пропуск перевода не попадает в quality-отчёт.
  evidence: Codex-ревью 8.1b (blind): `parseQTranslate` считает перевод присутствующим по одному маркеру `hasEn`.
  closed_by: spec-8-2a-dump-and-qtranslate-parsing.md
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: Альбом строит состав и обложку только из первой галереи (`full-mapping.ts`, `source.galleries[0]`); фото остальных галерей молча теряются.
  evidence: Codex-ревью 8.1c (blind); подтверждено по коду, перенесено из эталона как есть.
  closed_by: spec-8-2d-importer-gaps.md
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: Решение `restore` для медиа страницы About попадает в отчёт, но не в страницу: сериализатор снимает легаси-разметку изображения (не проверено, оценка — medium).
  evidence: Codex-ревью 8.1c (blind, `full-mapping.ts:382`); решит тест импорта About с решением `restore`.
  closed_by: spec-8-2d-importer-gaps.md
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: Инлайн-изображения `wp-image-N` в документах кроме About не попадают в inventory (`content-inventory.ts`) и могут сниматься импортёром без отчёта (не проверено, оценка — medium).
  evidence: Codex-ревью 8.1c (blind, `content-inventory.ts:61`); решит синтетическая статья с инлайн-изображением.
  closed_by: spec-8-2d-importer-gaps.md
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: Опубликованная статья с переводом `translate` в draft публикует легаси EN-тело, если оно латиницей (`englishBodyUntranslated` смотрит только на кириллицу) (не проверено, оценка — medium).
  evidence: Codex-ревью 8.1c (blind, edge, `full-mapping.ts:125`); решит синтетическая статья с латинским непереведённым EN.
  closed_by: spec-8-2d-importer-gaps.md
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1d-migrate-wp-gates-and-docs.md`
  summary: Ни руководство `packages/core/docs/migration.md`, ни README migrate-wp не описывают форматы входов миграции (`content-decisions.yaml`, `album-editorial.yaml`, `photo-editorial.yaml`, `taxonomy-aliases.yaml`, `import-translations.yaml`, `publication-input.yaml`, `errata.yaml`) — ни схемы, ни примера, так что сайт с одним экспортом не дойдёт до первого импорта по документации.
  evidence: Codex-ревью 8.1d (blind); README перечисляет файлы одной строкой назначения, руководство велит «написать» контракты; форматы перестраивает 8.2 (адаптеры и конфиг миграции), поэтому описывать их нужно там.
  closed_by: spec-8-2e-site-parity-and-input-docs.md
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: Импорт (`packages/migrate-wp/src/import-modes.ts`, `checkFullCandidate`) не сверяет decisions: открытые блокирующие пункты и решения без источника не останавливают `import`, их ловит только `decisions:check`.
  evidence: Codex-ревью 8.1c (blind); в `checkFullCandidate` нет вызова `reconcileDecisions`, в эталоне его нет и в `import-content.ts`.
  closed_by: spec-8-4b-import-agrees-with-normalize.md
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: Оверлей утверждённого перевода (`applyApprovedTranslations`, `full-mapping.ts`) применяется после проверок публикации и меняет только `documents`, а не `snapshot`: кириллический EN-заголовок опубликованного документа может свалить кандидата до замены, а гейт читает старые поля (не проверено, оценка — medium).
  evidence: Codex-ревью 8.1c (blind, edge); решит тест с опубликованной статьёй, у которой EN-заголовок кириллический, а перевод утверждён.
  closed_by: spec-8-4b-import-agrees-with-normalize.md
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: ADR-0011 (шаг 3 и абзац о `/fixcontent`) отправляет errata-петлю в скиллы `/translate` и `/fixcontent`, а они правят `src/content` и не знают ни `errata.yaml`, ни `import-translations.yaml`, так что петля по ADR обходит журнал и контракт переводов.
  evidence: Codex-ревью 8.1c, партия B (blind); `grep -rl "errata\|import-translations" packages/core/skills` пуст; текст про скиллы был в ADR до переноса.
  closed_by: spec-8-4c-translations-masters-and-errata.md
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: `translations:review` отказывается рендерить пакет при любой ошибке сверки, включая протухший `sourceDigest`, поэтому после RU-правки владелец не видит в пакете старый EN рядом с новым RU, а метка `stale` достижима только в юнит-тесте.
  evidence: Codex-ревью 8.1c, партия B (blind); `translationsReview` бросает на `report.errors`, а `reconcileTranslations` кладёт туда протухший digest; в эталоне `build-content-translations-review.ts` так же.
  closed_by: spec-8-4c-translations-masters-and-errata.md
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1c-migrate-wp-importer.md`
  summary: `masters:match` ставит `auto-matched` по совпадению имени (`nameScore === 1`), даже если второй кандидат тоже совпал по имени, и такая пара не уходит в `review` (не проверено, оценка — medium).
  evidence: Codex-ревью 8.1c, партия C (blind, edge, `masters/match.ts:125`); решит тест с двумя мастерами, чьи имена `filenameSimilarity` оценивает в 1 для одного фото; в эталоне `match-masters.ts:115` так же.
  closed_by: spec-8-4c-translations-masters-and-errata.md
- source_spec: `_bmad-output/implementation-artifacts/spec-8-4a-release-and-migration-phase.md`
  summary: Журнал транзакции импорта без замка (замок удалён вручную) не откатывается: `acquireLock` берёт новый замок без `replacedToken`, `recoverIfNeeded` бросает «The transaction journal does not match the recoverable stale lock», а новый замок остаётся (`stopHeartbeat` не снимает его при журнале), так что ни `import`, ни откат при закрытой фазе больше не проходят (`packages/migrate-wp/src/cli/commands/import.ts`).
  evidence: Codex-ревью 8.4a (edge); путь не новый — тот же в `runWrite`, а ретро эпика 8 (R11) называет ручное удаление замка выходом из хрупкого замка, что при оставшемся журнале оставляет `src/content` наполовину заменённым до ручного восстановления из `.cache/content-import`.
  target: wontfix: восстановить из `.cache/content-import` вручную может единственный запускающий; чинить, если случится при миграции сайта №2 (ретро эпика 8, повтор 2026-12-17)
- source_spec: `_bmad-output/implementation-artifacts/spec-6-20d-lighthouse-and-page-budget.md`
  summary: Пороги Lighthouse демо (`demo/lighthouse.yaml`, performance и accessibility 0.9) выставлены по локальному прогону lhci, а не по первому прогону на раннере CI с запасом ~0.03, как требуют Design Notes 6.20d; джоб `demo` может краснеть от шума раннера или пропустить регрессию.
  evidence: Ревью 6.20d, итерация 2 (blind): локально худший маршрут — performance 0.98, accessibility 0.95; прогона `site.yml` с Lighthouse в CI ещё не было. Решает отчёт шардов `lighthouse <n>` первого PR. Два прогона шардов PR #23 (2026-12-19): худший маршрут `/en/contacts/` — performance 0.94, accessibility 0.93, LCP 2946–2953 мс; между прогонами performance ±0.01, LCP и FCP до 90 мс. Пороги: performance 0.91, accessibility 0.9, LCP 3200.
  closed_by: spec-6-20d-lighthouse-and-page-budget.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-20f-accepted-findings.md`
  summary: Тесты ядра, которые запускают CLI или интеграцию отдельным процессом, падают по таймауту vitest 5 с (хук `afterAll` — 10 с), когда `pnpm check` идёт на нагруженной машине; у проекта `core` в `vitest.config.ts` нет своего `testTimeout`, у `scripts` — 30 с.
  evidence: Два прогона `pnpm check` 2026-12-20 при load average 5–8 (рядом работали другие приложения): 19, затем 6 таймаутов в `content-commands`, `factcheck-commands`, `images-commands`, `images-bucket`, `place-gps-bounds` и `index.test.ts`, каждый раз в других тестах, ни одной неверной проверки; те же шесть файлов отдельно — 152 теста зелёные за 34 с. Тесты 6.20f лёгкие (четыре файла за 2 с) и набор не утяжелили.
  seen_again: spec-v0-9-2-a11y-and-site-checks.md -- 2026-12-21 `pnpm check` при load average 4–12: 5 таймаутов в `index.test.ts`, `activate.test.ts`, `content-commands.test.ts`, `factcheck-commands.test.ts`; те же файлы отдельно при load average 12 тоже упали по таймауту хуков, то есть нагрузка, а не изоляция — причина.
  closed_by: spec-v0-10-0-strict-site-checks.md
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-9-2-a11y-and-site-checks.md`
  summary: `site.yml`, джоб `live`: на push в `main` при `deploy: true` отсутствие секрета `R2_IMAGES_*` — ошибка с именем переменной, на PR и при `deploy: false` — notice, как сейчас (BK24, `docs/backlog/bk24-live-without-secrets-on-main.md`).
  evidence: решение владельца 2026-12-21 при разборе 0.9.2: сайт без секретов на `main` начнёт падать, то есть выпуск ломающий — уходит в `0.10.0` с разделом `UPGRADING.md`.
  closed_by: spec-v0-10-0-strict-site-checks.md
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-9-2-a11y-and-site-checks.md`
  summary: Prettier и Markdown-линт сайта в `gates` (или гейт `astrum-scena check`) с конфигами пресета ядра и скриптами шаблона `init`, без `src/content` (BK25, `docs/backlog/bk25-site-format-and-markdown-lint.md`).
  evidence: решение владельца 2026-12-21 при разборе 0.9.2: неотформатированный сайт после обновления покраснеет — выпуск ломающий, `0.10.0`; контент `src/content` не проверяется (решение владельца там же).
  closed_by: spec-v0-10-0-strict-site-checks.md
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-9-2-a11y-and-site-checks.md`
  summary: Гейт, который валит сайт с `live-checks: true` без `@aws-sdk/client-s3` локально, до CI, и шаг `UPGRADING.md` для созданных сайтов (часть BK20, `docs/backlog/bk20-optional-s3-peer-on-install.md`).
  evidence: решение владельца 2026-12-21 при разборе 0.9.2: 0.9.2 берёт из BK20 только `init` и документацию; гейт делает красным сайт без пакета — выпуск ломающий, `0.10.0`. Локальный `astrum-scena check` не видит вход `live-checks` workflow, поэтому гейту нужен источник правды на уровне сайта о том, есть ли у сайта бакет, который читают и локальная проверка, и CI.
  closed_by: spec-v0-10-0-strict-site-checks.md
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-10-0-strict-site-checks.md`
  summary: Workflow сайта в шаблоне и в примерах документации ядра не имеет `name:`, поэтому на PR нового сайта GitHub подписывает каждую проверку путём `.github/workflows/ci.yml` вместо `CI`; добавить `name: CI` в `packages/core/templates/site/.github/workflows/ci.yml` и в примеры `packages/core/docs/tooling.md` и `infrastructure.md`.
  evidence: Замечено на первом сайте на ядре 0.10.0 (2026-12-22): run назывался `.github/workflows/ci.yml`, в `ci.yml` сайта добавлен `name: CI`. Reuse не затронут: `site.yml` ищет прогоны по имени файла. Строки шаблона сдвинутся — проверить ожидание `ci.yml:4` в `scripts/build-demo-from-pack.test.ts:1682`. Шаблон и документация входят в пакет, нужен выпуск ядра.
  target: backlog
  closed_by: spec-v0-10-1-live-check-docs-and-links.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-11b-non-geographic-dimension.md`
  summary: Критерий 6.11 №4 — вывод на реальном конфиге исходного сайта не меняется — проверен только тестами умолчаний: исходный сайт ещё на старой раскладке без `site.yaml`, пробной сборки в 6.11a и 6.11b не было.
  evidence: решение владельца 2026-11-26 при закрытии 6.11: проверка на реальном сайте — при его переводе на ядро.
  deferred_to: Story 9.3 — пробная сборка сайта на ядре: таксономия из умолчаний, без `dimensions`, вывод страниц и хеш изображений прежние.
  target: epic 9
  closed_by: сверка вывода первого сайта, его история 9.3a (в репо сайта) -- 2026-12-22, ядро 0.10.0: таксономия из умолчаний, без `dimensions`; 90 общих страниц сравнены с последним выпуском исходного сайта, `<head>`, JSON-LD и ссылки совпали, тексты тоже, кроме версии и даты сборки на `/status/`, отличия вида приняты владельцем; ключи всех 194 деривативов активного релиза прежние.
- source_spec: BK15
  summary: Меню в низком viewport
  closed_by: spec-6-18a-shell-menu-and-favicon.md -- 2026-12-03
- source_spec: BK16
  summary: Контраст кнопки меню в светлой теме
  closed_by: spec-6-18a-shell-menu-and-favicon.md -- 2026-12-03
- source_spec: BK17
  summary: Источники классов Tailwind
  closed_by: spec-6-1b-tailwind-source-boundary.md -- 2026-10-25
- source_spec: BK20
  summary: Необязательный пир `@aws-sdk/client-s3` при установке сайта
  closed_by: spec-v0-10-0-strict-site-checks.md -- 2026-12-21, 0.10.0 (PR #26); `init` и документация — 0.9.2 (PR #25)
- source_spec: BK21
  summary: Дублирующий `alt` у картинок в ссылках с подписью
  closed_by: spec-v0-9-2-a11y-and-site-checks.md -- 2026-12-21, 0.9.2 (PR #25)
- source_spec: BK22
  summary: Контраст формы контактов
  closed_by: spec-v0-9-2-a11y-and-site-checks.md -- 2026-12-21, 0.9.2 (PR #25)
- source_spec: BK23
  summary: `public-env`: значение из пробелов или с пробелом
  closed_by: spec-v0-9-2-a11y-and-site-checks.md -- 2026-12-21, 0.9.2 (PR #25)
- source_spec: BK24
  summary: `live` зелёный без секретов R2 на `main`
  closed_by: spec-v0-10-0-strict-site-checks.md -- 2026-12-21, 0.10.0 (PR #26)
- source_spec: BK25
  summary: Проверка форматирования и Markdown в CI сайта
  closed_by: spec-v0-10-0-strict-site-checks.md -- 2026-12-21, 0.10.0 (PR #26)
- source_spec: BK29
  summary: Лишние ключи `site.yaml`, равные умолчаниям
  closed_by: spec-v0-10-0-strict-site-checks.md -- 2026-12-21, 0.10.0 (PR #26)
- source_spec: BK30
  summary: Web Analytics заблокирована CSP ядра. Первый приоритет: выпуска ждёт первый сайт. На сайте с включённой Cloudflare Web Analytics браузер отказывается загружать `beacon.min.js`, который Cloudflare вставляет в страницы: CSP ядра не разрешает его источник. Посещаемость не измеряется, а `live check --analytics` пишет `ok`. Подтверждено в консоли браузера на production первого сайта 2026-12-22.
  evidence: • `cspDirectives` в `packages/core/src/lib/security-headers.ts`: в `script-src` только `'self'`, Turnstile и хеши inline-скриптов, источника `static.cloudflareinsights.com` нет; в `connect-src` только `'self'`. • Поправить `_headers` руками нельзя: `headersViolations` (`lib/built-site/headers.ts`) сравнивает файл с тем, что собирает ядро, и `dist check` падает на любом лишнем источнике. Настройки в `site.yaml` нет. • `checkAnalytics` (`cli/commands/live-check.ts`) считает вхождения `beacon.min.js` в HTML главной каждой локали и заголовок CSP не читает. • `connect-src` зависит от способа подключения. По [FAQ Cloudflare](https://developers.cloudflare.com/web-analytics/faq/), при автоматической вставке на проксируемом домене данные уходят на `/cdn-cgi/rum` своего домена, и хватает `'self'`; при ручном сниппете нужен `cloudflareinsights.com`. Для включения в проекте Pages, как у первого сайта, документация адрес не называет: его надо посмотреть в сетевых запросах живой страницы. • Ручной сниппет ядро и так не пропускает: `dist check` запрещает `cloudflareinsights.com` в текстовых файлах сборки (`FORBIDDEN_PAYLOAD` в `lib/built-site/seo.ts`; `_headers` под эту проверку не попадает).
  scope: • Настройка сайта, которая включает источник Web Analytics в CSP; по умолчанию выключена, и CSP остальных сайтов не меняется. Сборка и `dist check` берут её из одного места, как `imagesOrigin`. • Проверить, какой `connect-src` нужен при включении в проекте Pages, и добавить источник, только если `'self'` не хватает. • `live check --analytics` читает CSP ответа и падает, если политика не пускает скрипт. • Тем же выпуском поправить обещание `1.0.0` в файлах пакета, раз их правка требует выпуска: `packages/core/docs/versions.md` (пункты «Until the first site adopts the core» и «From `1.0.0`») и `packages/core/README.md` («Versions and upgrades»). Первый сайт перешёл на ядро на `0.10.x`, а `1.0.0` — отдельное решение владельца без даты; до него действуют правила `0.y.z`. • Тем же выпуском убрать ссылки на удалённый `docs/backlog/` из комментариев `packages/core/src/components/top-section.astro` (BK03) и `packages/core/src/config/site-schema.ts` (BK01, BK02). Не входит: ручной сниппет, другие системы аналитики, сам выпуск `1.0.0`.
  return_when: Сейчас, ближайшим выпуском ядра.
  done_when: Сайт включает источник через свой конфиг, и `dist check` такую сборку принимает. Команда `live check --analytics` падает на странице, чья CSP блокирует скрипт, и проходит, когда она его пускает; тесты держат оба случая. `versions.md` и README пакета не связывают `1.0.0` с переходом первого сайта.
  closed_by: spec-v0-10-2-web-analytics-csp.md
- source_spec: BK31
  summary: Адрес production в GitHub Deployment. После деплоя в production запись GitHub Deployment `production` не содержит адреса: из панели репозитория сайта нельзя открыть опубликованную сборку. У `preview` адрес есть.
  evidence: `.github/workflows/site.yml`, джоб `deploy`, шаг «Finish GitHub deployment» ищет адрес в выводе Wrangler выражением `https:\/\/[a-z0-9-]+\.pages\.dev`. Wrangler печатает адрес вида `<hash>.<project>.pages.dev`, а точки в наборе символов нет, поэтому совпадения нет и `environment_url` не передаётся; шаг при этом зелёный. В джобе `preview` тот же шаг использует `[a-z0-9.-]+`. `scripts/ci-workflows.test.ts` проверяет `environment_url` только у `preview`.
  scope: Разрешить точку в выражении джоба `deploy`, как в `preview`, и проверить `environment_url` этого джоба тестом на выводе с адресом `<hash>.<project>.pages.dev`. Не входит: запрос к опубликованному адресу (BK26) и подстановка домена сайта вместо адреса Pages.
  return_when: Вместе с ближайшей правкой `site.yml`.
  done_when: Запись `production` получает адрес из вывода Wrangler; тест падает, если точку из выражения убрать.
  closed_by: spec-v0-10-2-web-analytics-csp.md
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-10-2-web-analytics-csp.md`
  summary: `astrum-scena live check --analytics` ложно падает (`/en/ has 0 beacon.min.js, expected 1`), когда Web Analytics включена для домена (Automatic setup), а не для проекта Pages. Гайд при этом советует включать её в проекте Pages, и тогда просмотры сайта считаются в записи `*.pages.dev`, а не в записи домена.
  evidence: • Проверено на работающем сайте с ядром 0.10.2, 2026-12-23. Скрипт домена Cloudflare вставляет при отдаче страницы и только в ответ на запрос с `Accept: text/html`: с этим заголовком в HTML один `beacon.min.js`, без него — ноль, `User-Agent` на это не влияет (три прогона подряд). • Команда запрашивает страницы без `Accept` (`pageAnswer` в `packages/core/src/cli/commands/live-check.ts`). Скрипт проекта Pages попадает в HTML при деплое, поэтому раньше команда его видела. • Скрипт домена выглядит иначе: `src` вида `…/beacon.min.js/v<hash>`, `type="module"`, `integrity`; отчёт уходит на `/cdn-cgi/rum` своего домена. CSP ядра его уже пропускает (`'self'` в `connect-src`), отчёты приняты с ответом 204. • `packages/core/docs/infrastructure.md`, раздел «Web Analytics», называет включение только в метриках проекта Pages.
  scope: Цель — чтобы следующий сайт на ядре не попал в ту же ловушку. 1) `live check` запрашивает HTML-страницы с `Accept: text/html`, как браузер; ожидание «ровно один скрипт» и сверка CSP остаются. 2) Команда узнаёт скрипт проекта Pages (рядом с ним в HTML комментарий `<!-- Cloudflare Pages Analytics -->`) и на своём домене сайта печатает подсказку: просмотры считаются в записи `*.pages.dev`, как перейти на запись домена — ссылка на гайд. Это подсказка, а не ошибка: выбор за владельцем сайта, а ошибка сделала бы выпуск ломающим. 3) `packages/core/docs/infrastructure.md`, «Web Analytics»: переписать на пошаговую настройку записи домена (Web Analytics → домен → Manage site → Enable) с таблицей «проект Pages / домен»: где включается, когда скрипт попадает на страницу (при деплое / при отдаче), в какую запись идут просмотры, куда уходит отчёт (`cloudflareinsights.com` / `/cdn-cgi/rum` домена). Прямо написать: аналитику в Metrics проекта Pages не включать. Отдельно — «Enable, excluding visitor data in the EU» не вставляет скрипт посетителям из ЕЭЗ, Великобритании и Швейцарии, поэтому из этих стран и владелец, и команда увидят ноль; на `*.pages.dev` скрипта домена нет, `--analytics` там не нужен. 4) Там же, «The hosting project», где сайт создаёт проект и привязывает домен: одна фраза-предупреждение со ссылкой на этот раздел. 5) `packages/core/docs/troubleshooting.md`: раздел по симптому «просмотры идут в `*.pages.dev`, а у домена ноль» с переходом для уже работающего сайта: Workers & Pages → проект → Metrics → Disable, новый деплой, у записи домена Enable, затем в браузере проверить один скрипт и ответ 2xx от `/cdn-cgi/rum` домена. История просмотров между записями не переносится. 6) Сверить с этим `docs/tooling.md`, текст опции `--analytics` в `registry.ts`, `analytics.cloudflare` в `site-schema.ts` и `docs/adr/0002-hosting-and-form.md`; справочники и снимки API перегенерировать. 7) `CHANGELOG.md`: сайтам, которые включили аналитику по прежнему гайду, проверить, в какую запись идут просмотры, со ссылкой на раздел в `troubleshooting.md`. Не входит: вставка скрипта самим ядром.
  return_when: Сразу: до исправления команда красная после каждого деплоя такого сайта и скрывает настоящую поломку аналитики.
  done_when: На сайте с аналитикой домена `live check --www --analytics` заканчивается `live check OK`, при выключенной аналитике падает, при скрипте проекта Pages проходит с подсказкой; тесты `live-check.test.ts` держат все три случая, и тест домена (поддельный сервер отдаёт скрипт только на запрос с `Accept: text/html`) без правки красный. По гайду новый сайт настраивает запись домена, ни разу не включая аналитику проекта Pages: в документации пакета не осталось места, которое это советует. Правка не ломающая: выпуск ядра патчем (следующий после 0.10.2), в своём PR.
  closed_by: spec-v0-10-3-analytics-redirects-turnstile.md
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-10-1-live-check-docs-and-links.md`
  summary: `validateRedirects` (`packages/core/src/lib/redirects/contract.ts`) не вызывает ни одна команда, только его тесты, поэтому контракт `public/_redirects` (один переход, только 301, пометка `# owner-approved-unlisted` перед правилом на скрытую страницу) на сайте не проверяется; подключить его к `dist check` или удалить.
  evidence: Разбор ревью 0.10.1 (2026-12-22): поиск по `packages`, `scripts` и `e2e` находит вызовы только в `contract.test.ts`; `dist check` через `redirectIssues` (`lib/built-site/seo.ts:267`) сверяет лишь корневое правило, источники из sitemap и то, что цель построена. Подключение может сделать красным работающий сайт, тогда выпуск ломающий.
  seen_again: ретро эпика 9 первого сайта (в его репо) -- 2026-12-22 подтверждено на сайте: его правила `public/_redirects` не проверяет никакой контракт, поэтому удалённое правило, 302 вместо 301 или дубль пройдут CI; тесты ядра гоняют контракт только на своём примере.
  closed_by: spec-v0-10-3-analytics-redirects-turnstile.md
- source_spec: BK09
  summary: Форма: кнопка «Отправить» прыгает из-за Turnstile. Когда виджет Turnstile отрисовывается, он занимает высоту, и кнопка «Отправить» смещается вниз — раскладка подпрыгивает.
  evidence: `.contact-form__turnstile` пустой схлопывается в 0 и получает высоту только с виджетом (`packages/core/src/styles/global.css`). Функционально форма работает.
  scope: Зарезервировать стабильное место под managed-виджет (~65 px, например `min-height`), чтобы кнопка не прыгала при отрисовке и сбросе. Не входит: смена режима Turnstile.
  return_when: Ближайший визуальный полиш формы.
  done_when: Кнопка не смещается при появлении и сбросе виджета, без site-key раскладка не ломается.
  closed_by: spec-v0-10-3-analytics-redirects-turnstile.md
- source_spec: BK02
  summary: Топ-секция: `blur-onhover`. Легаси-эффект `.zu-top-section.blur-onhover`: размытие и резкость баннера по `:hover` секции.
  evidence: Не реализовано; на touch-устройствах hover нет, так что эффект почти только desktop.
  scope: Тумблер в `topSectionSchema` и `site.yaml`, CSS по `:hover` и `(hover: hover)`. Не входит: эмуляция hover на touch.
  return_when: Вместе с BK01 или отдельно, если владелец захочет эффект.
  done_when: Эффект работает только на устройствах с hover, выключен по умолчанию и глушится `prefers-reduced-motion`.
  target: wontfix: эффект при наведении не нужен (решение владельца 2026-12-23)
- source_spec: BK03
  summary: Топ-секция: проявление после `img.decode()`. Картинка баннера должна проявляться не раньше, чем она декодирована, иначе на медленной сети возможен «щелчок»: fade отыгрывает раньше, и кадр появляется сразу непрозрачным.
  evidence: Есть CSS-only вариант: подложка залита `dominantColor`, картинка проявляется с задержкой `--top-section-reveal-delay` (300 ms). Условия «после готовности картинки» нет — его нельзя выразить в CSS. Источник — legacy-аудит портфолио (репо сайта), п. 3.5. Замер 2026-09-30 (Chromium, локальный `dist`, картинки с реального CDN, кэш выключен, CPU ×4; сети 4G-slow 1.6 Мбит/с · 150 мс, 3G 400 кбит/с · 400 мс и стресс 150 кбит/с · 600 мс; mobile 412 px и desktop 1440 px; альбом, About, courses). «Щелчок» не воспроизводится: • CSS-анимация стартует на первом кадре, а первый кадр идёт после render-blocking CSS. К этому моменту картинка баннера (`fetchpriority="high"`) почти всегда уже пришла: в 15 сочетаниях профиль/viewport/страница она завершала загрузку до первой отрисовки, кроме десктопного About, где запаздывание 0–23 мс при задержке reveal 300 мс. • `img.decode()` на CPU ×4: 25 КБ avif (mobile) ~3 мс, 94 КБ (desktop) ~7 мс, 133 КБ (desktop 2×) ~10 мс. • Не проверялось: Safari и Firefox, brotli/HTTP/2 прода, субъективная оценка по видео/раскадровке; профиль 150 кбит/с вне реалистичного диапазона и служил стрессом. (1) Hoisted `<script>` в `top-section.astro` без island: `img.decode()` и класс на секции; скрипт выходит внешним модулем, под `script-src 'self'` проходит. Reveal надо гейтить через `animation-play-state`, потому что анимация с задержкой стартует до выполнения модуля. Без JS остаётся нынешнее CSS-поведение. (2) LQIP-подложка (крошечное размытое превью из `sharp` на сборке) вместо плоского `dominantColor`: без JS, но не выполняет условие «не раньше декодирования»; нужен `data:` в `img-src`. (3) Inline-скрипт в `<head>` и `onload=` на `<img>` отпадают: против строгого CSP.
  scope: Клиентский скрипт (`img.decode()` + класс на секции) и knob `topSection.revealDelay` в конфиге. Не входит: blur-эффекты BK01 и BK02.
  return_when: Если картинка баннера начнёт регулярно опаздывать за первую отрисовку больше чем на задержку reveal (300 мс): например, после роста размера баннера, смены формата или увеличения `revealDelay`; либо если «щелчок» заметен на реальном устройстве. Решение владельца 2026-08-09: единственный JS в баннере ради полиша конфликтует с курсом на строгий CSP.
  done_when: На throttled-сети кадр не появляется до декодирования, без JS и при reduced motion поведение как сейчас, CSP не ослаблен.
  target: wontfix: «щелчок» не воспроизводится, JS в баннере ради полиша не нужен (решение владельца 2026-12-23)
- source_spec: BK07
  summary: Cookie-баннер и согласие. Спрашивать согласие посетителя, если сайт начнёт хранить необязательные данные в браузере.
  evidence: Не нужен: Cloudflare Web Analytics не ставит cookies, в браузере хранится только выбор темы. Легаси `cookie_notice` не переносится. Политика — privacy-страницы S14/02 и заметка владельца об аналитике (репо сайта).
  scope: Минимальный механизм согласия под конкретный случай и обновление privacy policy. Не входит: порт легаси-флага и баннер «на всякий случай».
  return_when: Если появится необязательное хранение или трекинг: другая аналитика (например Plausible с cookies), встроенное видео, сторонние виджеты, либо Turnstile начнёт ставить `cf_clearance`.
  done_when: Необязательное хранение включается только после согласия, отказ не ломает сайт, policy описывает факт.
  target: wontfix: необязательного хранения на сайте нет, спрашивать согласие не о чем (решение владельца 2026-12-23)
- source_spec: BK01
  summary: Топ-секция: `blur-onload`. Легаси-эффект `.zu-top-section.blur-onload`: фото баннера стартует размытым и наводится на резкость при загрузке. Декорация, не исправление.
  evidence: Не реализовано. Мерцание при загрузке уже закрыто CSS-only reveal поверх `dominantColor` (S11/4b). Легаси-источник и заметка — в комментарии `packages/core/src/components/top-section.astro`.
  scope: Config-driven тумблер в `topSectionSchema` (`packages/core/src/config/site-schema.ts`) и `site.yaml`, эффект чистым CSS. Не входит: JS в баннере (см. BK03).
  return_when: Если владелец захочет вернуть легаси-эффект.
  done_when: Тумблер выключен по умолчанию, включённый даёт наведение резкости, `prefers-reduced-motion` его глушит, Lighthouse-бюджет не просел.
  target: wontfix: эффект blur-onload не нужен (решение владельца 2026-12-23)
- source_spec: BK08
  summary: Потолок картинки списочной раскладки документов. В списочной раскладке на ширине gallery картинка занимает ~45 % контейнера 1440 px (634 CSS px, 1268 px на 2×), а поверхность `documentListItem` ограничена 800 px. На 2× она мягче, чем могла бы.
  evidence: `SURFACE_MEDIA.documentListItem = { maxWidth: 800 }` (`packages/core/src/lib/portfolio/surface.ts`), решение — ADR-0008 и S14/01a. Ширины 1200 и 1600 в лестнице уже есть, новый дериватив не нужен.
  scope: Поднять потолок до 1200 или 1600 вместе с `sizes`, проверкой fit и тестом ADR-0008. Альтернатива — держать список в контейнере prose или уменьшить долю изображения. Не входит: новые деривативы.
  return_when: При решении о ширине списочной раскладки, fluid-галерее или после визуальной оценки на 2×.
  done_when: Владелец оценил разницу на реальных фото, выбранный потолок отражён в коде, тестах и ADR-0008.
  target: wontfix: разница на 2× не стоит усилий и веса страницы (решение владельца 2026-12-23)
- source_spec: BK19
  summary: Justified: последняя неполная строка и мёртвый `tolerance`. Альбом из панорам 3:1 (демо, `panoramas`) заканчивается одиночной панорамой на `targetRowHeight` — узкая полоса на треть ширины под полноширинными строками. Владелец ждёт, что `album.justified.tolerance` растянет такую строку на всю ширину.
  evidence: Браузерная раскладка — CSS flex (`packages/core/src/components/portfolio/album-layouts/justified.css`): `::after` с огромным `flex-grow` забирает остаток последней строки, и она всегда остаётся на `targetRowHeight`. `resolveJustifiedRows` в `packages/core/src/lib/portfolio/layout.ts` учитывает `tolerance`, но в рендере не вызывается — только в тестах. Настройка `tolerance` в `site.yaml` валидируется и ни на что не влияет.
  scope: Либо подключить `tolerance` к рендеру — например, на этапе сборки помечать последнюю строку, которую можно растянуть в пределах допуска, и снимать с неё `::after`-заполнитель (ширина контейнера на сборке неизвестна — нужна оценка по брейкпоинтам или клиентский шаг), — либо удалить `tolerance` и `resolveJustifiedRows` из схемы и кода как мёртвые. Удаление — ломающее изменение схемы `site.yaml` (раздел в `UPGRADING.md`). Не входит: смена остальных раскладок.
  return_when: Ближайшая правка раскладок альбома или по решению владельца.
  done_when: Настройка `tolerance` либо меняет вид последней строки, либо её нет в схеме; в демо `panoramas` поведение последней строки соответствует выбранному варианту.
  target: backlog
  closed_by: spec-banner-shadow-and-theme-match.md
- source_spec: BK27
  summary: Тема сайта отстаёт от шаблона ядра. Сайт может брать тему ядра целиком, без своих значений. Тогда `src/theme/theme.css` сайта — копия `templates/site/src/theme/theme.css` установленного ядра, но эту копию ничто не сверяет. После обновления ядра отставание видно только по красной сборке на новом обязательном токене, а изменённое значение существующего токена проходит молча.
  evidence: `init` копирует шаблон темы один раз; `install` и `check` тему не сверяют. `UPGRADING.md` описывает новые токены, но сайт, который хочет тему ядра без изменений, переносит их вручную.
  scope: Опция сайта (например, в `site.yaml`) «тема ядра без изменений» и гейт `check`, который при ней сверяет тему сайта с шаблоном установленного ядра и называет расходящиеся токены; команда, которая переписывает тему из шаблона. Без опции поведение прежнее: сайт со своими токенами не проверяется. Не входит: слияние своих значений сайта с шаблоном.
  return_when: По желанию владельца.
  done_when: Сайт с опцией получает красный `check` после обновления ядра, пока не перепишет тему командой; сайт без опции не замечает изменений.
  target: backlog
  closed_by: spec-banner-shadow-and-theme-match.md
- source_spec: BK18
  summary: Inset-тень баннера под картинкой. Опция `shadow` верхней секции должна давать видимую inset-тень по краю баннера.
  evidence: В `packages/core/src/components/top-section.css` (правило `.top-section--shadow .top-section__bg`) тень `box-shadow: inset …` висит на обёртке `.top-section__bg`. В `packages/core/src/components/top-section.astro` внутри этой обёртки лежит `<picture>` с непрозрачным `<img>` (`object-fit: cover`), который закрывает inset-тень целиком: тень не видна ни в одной теме. Дефект подтверждён в истории 5.8; визуальные эталоны ядра (история 6.2, часть D2) фиксируют текущий вид баннера без тени.
  scope: Перенести тень на слой над картинкой: псевдоэлемент `.top-section__bg::after` с `inset: 0`, `pointer-events: none` и той же `box-shadow`, либо отдельный элемент поверх `<picture>`. Проверить `blur`, `pattern`, параллакс и проявление заголовка. Переснять эталоны командой `pnpm test:e2e:docker:update` и приложить дифф PNG. Другие изменения вида баннера не входят.
  return_when: Отдельной правкой по решению владельца, когда он готов принять дифф всех эталонов с баннером; не раньше пересъёмки эталонов на фото истории 6.12, чтобы не переснимать их дважды.
  done_when: Тень видна на собранной странице альбома и статьи в обеих темах, эталоны с баннером переписаны одним коммитом с просмотренным диффом, остальные эталоны не изменились.
  target: backlog
  closed_by: spec-banner-shadow-and-theme-match.md
- source_spec: BK28
  summary: Слайдер главной без React. Слайдер главной — единственный React-остров на главной (`client:idle`). Ради него главная грузит клиент `react-dom`, а это больше половины её JS. На core 0.9.1 JS главной сайта — около 353 КБ, из них около 212 КБ — клиент `react-dom` и около 106 КБ — сам остров; рост после 0.8.x почти целиком дал переход `react-dom` 19.2 → 19.3.
  evidence: `packages/core/src/components/hero-slider.astro` рендерит React-компонент `HeroSlider` с `client:idle`.
  scope: Переписать слайдер на ванильный JS (скрипт Astro) или Preact с тем же поведением: автопрокрутка, пауза, кнопки вперёд/назад, клавиатура, `prefers-reduced-motion`, подписи. Обновить бюджеты страниц demo и визуальные базы, если меняется отрисовка. Не входит: перевод других React-островов.
  return_when: По желанию владельца.
  done_when: Главная demo не грузит `react-dom`; e2e слайдера и визуальные базы проходят; бюджет главной demo уменьшен на величину клиента `react-dom`.
  target: backlog
  closed_by: spec-v0-12-0-no-react.md
- source_spec: `_bmad-output/implementation-artifacts/spec-banner-shadow-and-theme-match.md`
  summary: `astrum-scena live check --root <копия прежнего релиза сайта>` текущим ядром падает до первого запроса, если после того релиза ядро убрало ключ конфига: lock копии не проходит строгий разбор. Так после отката ломается проверка production.
  evidence: Ревью обновления сайта на 0.11.0, воспроизведено 2026-12-24: на копии релиза с 0.10.3 команда отвечает `live check FAIL: site.lock.yaml: site.album.justified.tolerance: unrecognized key`; после `astrum-scena config resolve --root <копия>` тем же ядром — `live check OK`. Причина — `loadSiteConfig` (`packages/core/src/config/loader.ts`) читает только `site.lock.yaml` и разбирает его целиком по текущей схеме. Обход записан в инструкции отката самого сайта; в документации и `UPGRADING.md` ядра об этом ничего нет.
  scope: Решить, как ядро проверяет прежний релиз: `live check` разбирает только нужные ему разделы lock, либо сам разрешает конфиг из `site.yaml`, либо обход описан в документации пакета. Помнить, что `config resolve` не поможет, если удалённый ключ был задан в `site.yaml` копии.
  return_when: Не позже следующего выпуска, который меняет схему lock несовместимо.
  done_when: Документированная команда проверки после отката проходит на копии релиза, собранной предыдущим минорным ядром, и это держит тест.
  target: backlog
  closed_by: spec-v0-12-0-no-react.md
- source_spec: BK32
  summary: Просмотр сайта с локальными деривативами. Новый набор изображений (другая лестница ширин, водяной знак, формат) нельзя увидеть на страницах до загрузки в R2. Владелец оценивает его либо по отдельным файлам, либо уже после `images sync`.
  evidence: • `images build` кладёт набор в `.cache/images/releases/<id>/`, `images check-derivatives` проверяет файлы, манифест, права и приватность, но на страницах набор не показывает. • Страницы берут адреса из активного дескриптора `src/generated/images-release.json` и `images.publicOrigin`, то есть из бакета. • До выделения ядра это делала команда `pnpm dev:local-images [--release <id>]` (ADR-0014); в ядро она не перенесена.
  scope: Команда ядра, которая открывает сайт с набором из `.cache/images/releases/<id>/`: и дескриптор, и файлы берутся из него, а отслеживаемые файлы сайта не меняются. Без `--release` — решить при постановке, какой набор брать. Не входит: загрузка в R2, активация набора и production-сборка с локальными адресами.
  return_when: Когда понадобится сменить лестницу, водяной знак или формат либо собрать изображения нового сайта.
  done_when: Набор, которого нет в бакете, виден на страницах локального сайта одной командой, а после её остановки `git status` сайта чист. Команда описана в документации пакета рядом с `images check-derivatives`.
  target: backlog
  closed_by: spec-v0-13-0-footer-badge-and-debts.md -- `astrum-scena images preview [--release <id>]`; без `--release` берётся набор, собранный последним.
- source_spec: BK26
  summary: Preview: проверка опубликованного URL. Джоб `preview` считает деплой успешным по ответу Wrangler и не запрашивает опубликованный URL. Если превью ушло не в тот проект или отдаёт не ту сборку, PR этого не покажет.
  evidence: `site.yml`, джоб `preview`: после `wrangler pages deploy` регистрируется Deployment с URL из ответа Wrangler; запроса к этому URL нет. Тесты `scripts/ci-workflows.test.ts` проверяют команду и регистрацию под моками. Насколько вероятно расхождение на практике, не проверено.
  scope: После деплоя запросить опубликованный URL (с повторами, пока превью не станет доступным) и сверить ответ с проверенным `dist`, например по маркеру сборки в HTML. Расхождение — ошибка джоба. Не входит: проверка production-деплоя.
  return_when: По желанию владельца.
  done_when: `preview` падает, если опубликованная страница не из проверенной сборки; тест в `scripts/ci-workflows.test.ts`.
  target: backlog
  closed_by: spec-v0-13-0-footer-badge-and-debts.md -- джоб `preview` сверяет метку сборки опубликованной страницы с `dist`; превью за Cloudflare Access теперь красное.
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-12-0-no-react.md`
  summary: После одной неудачной загрузки скрипта Turnstile форма контактов не пробует снова: отклонённый promise остаётся на `window`, и до полной перезагрузки страницы отправка отвечает «пройдите проверку».
  evidence: Codex-ревью 0.12.0 (blind, edge-case), проверено по `packages/core/src/lib/contact/form-client.ts` (`loadTurnstile`, `turnstileStarted`); поведение перенесено из прежней React-формы без изменений.
  target: backlog
  closed_by: spec-v0-13-0-footer-badge-and-debts.md -- после сбоя загрузка повторяется при следующем фокусе или отправке.
- source_spec: none
  summary: Опубликованный сайт не показывает, какой выпуск выкачен: в интерфейсе нет ни версии сайта, ни версии ядра.
  evidence: После слияния релизного PR владелец не может по самим страницам понять, обновился ли сайт, и сверяет коммит по deployment в GitHub или Cloudflare. Страницы рисует ядро, поэтому показ версии делается в нём (где именно: видимая строка или разметка страницы, решается при планировании).
  target: backlog
  closed_by: spec-v0-13-0-footer-badge-and-debts.md -- чип версий `footer.version` и невидимая метка коммита `<meta name="astrum-scena-build">` на каждой странице.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-4b-import-agrees-with-normalize.md`
  summary: Инвентарь decisions (`packages/migrate-wp/src/content-inventory.ts`, `galleryIds` и `aboutGalleries`) берёт медиа галерей документов и About только из `attachmentIds`, так что фото галерей из папок и по тегу не входят в сверку `documentMedia`/`aboutMedia`, а фильтр пустых галерей About сдвигает их позиции.
  evidence: Codex-ревью 8.4b (blind); 8.4b свела состав галереи в `galleryPhotoIds` только для альбомов, инвентарь документов её не зовёт (`content-inventory.ts:37-38,63-65`), код не менялся с 8.1.
  target: backlog
  closed_by: spec-1-2-import-without-known-blockers.md -- 0.13.1, спека в репо сайта №2
- source_spec: `_bmad-output/implementation-artifacts/epic-8-retro-2026-12-16.md`
  summary: Digest `source.yaml` в манифесте корпуса покрывает все ключи, а normalize читает только `media`, `roots`, `skipPages`, `taxonomies`: правка `anchors` или `placeholderMarkers` после errata-правок корпуса валит `import`/`decisions:check` и требует `normalize --bootstrap`, который их затирает (правки остаются в git).
  evidence: Повтор ретро эпика 8 (N1), `packages/migrate-wp/src/source-config-digest.ts:32-40,58`, `wordpress/normalize.ts:191`; решение владельца 2026-12-17 — чинить, когда встретится при миграции сайта №2.
  target: backlog
  closed_by: spec-1-2-import-without-known-blockers.md -- 0.13.1, спека в репо сайта №2
- source_spec: `_bmad-output/implementation-artifacts/epic-8-retro-2026-12-16.md`
  summary: `decisions:check` и `import` останавливаются на разных ошибках: `import` считает canonical-цели контракта импортированными (`importing: true`), `decisions:check` — нет, и до первого импорта падает на каждом `published`-решении («neither imported nor in the active image set»), хотя комментарий гейта обещает одинаковые ошибки; фаза 2 скилла `import-wp` запускает `decisions:check` до импорта.
  evidence: Повтор ретро эпика 8 (N2), `packages/migrate-wp/src/decisions-gate.ts:12-13,36-41`, `decisions.ts:558`, `skills/import-wp/SKILL.md:84`; решение владельца 2026-12-17 — чинить при миграции сайта №2.
  target: backlog
  closed_by: spec-1-2-import-without-known-blockers.md -- 0.13.1, спека в репо сайта №2
- source_spec: `spec-1-2-import-without-known-blockers.md` (спека в репо сайта №2)
  summary: `decisions:check` не проверяет, что пара `action` и `canonical.collection` допустима для группы (альбомы, вложения, статьи, страницы): такой контракт проходит сверку, а `import` останавливается на первом решении с «Unhandled … decision».
  evidence: Codex-ревью 0.13.1 (blind и edge-case); `packages/migrate-wp/src/full-mapping.ts` бросает ошибку в `buildDocuments` и `buildFullMapping`, `reconcileDecisions` в `decisions.ts` пару не смотрит; так было и до 0.13.1. Ошибка громкая и называет решение, но `import` показывает их по одной.
  target: backlog
  closed_by: spec-v0-14-3-import-without-workarounds.md
- source_spec: `_bmad-output/implementation-artifacts/spec-6-20f-accepted-findings.md`
  summary: Цвета чипов измерений (`--color-dimension-*`) не проверяет ни одна проверка: Lighthouse называет чип `li.photo__tag`, и запись ядра `.photo__tag` принимает его на любом сайте, а `astrum-scena check contrast` токены измерений не сверяет.
  evidence: Ревью 6.20f (edge-case, находка 5): `node.selector` Lighthouse берёт первый класс элемента, у чипа это `photo__tag`, как у обычного тега; совпадение только по `node.selector` закреплено в замороженной части спеки. Решение владельца 2026-12-20 (вариант A): запись ядра покрывает и чипы, запись демо убрана, проверку токенов измерений в `check contrast` — в бэклог.
  closed_by: релиз 0.14.5 (CHANGELOG.md)
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-14-3-import-without-workarounds.md`
  summary: После первого импорта решение нельзя сменить так, чтобы файл исчез или сменил имя: исключить фото, статью или вернуть фото в текст (`.md` становится `.mdx`) не даёт даже `import --bootstrap`.
  evidence: Проверено 2026-12-29 на временной копии сайта №2: «Ownership expansion must not remove owned path». Обход — вернуть `src/content` и файл владения из git и импортировать заново; нужен путь, который удаляет только файлы владения, не правленные после импорта.
  closed_by: релиз 0.14.5 (CHANGELOG.md)
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-14-3-import-without-workarounds.md`
  summary: Запись WordPress под паролем `decisions:draft` считает опубликованной и предлагает к импорту без вопроса, потому что `normalize` не сохраняет признак пароля.
  evidence: Codex-ревью 0.14.3; у таких записей `post_status` равен `publish`. На сайте №2 их нет (проверено по выгрузке). Импорт всегда даёт черновик, но текст попадает в git.
  closed_by: релиз 0.14.5 (CHANGELOG.md)
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-14-3-import-without-workarounds.md`
  summary: Опубликованная страница «О нас» с restore на этапе `awaiting-images` проходит `decisions:check`, хотя у фото нет картинок в активном релизе и сборка упадёт.
  evidence: Codex-ревью 0.14.3; `packages/migrate-wp/src/decisions.ts`, ветка `aboutMedia`, так было и до 0.14.3. У `documentMedia` такая проверка есть.
  closed_by: релиз 0.14.5 (CHANGELOG.md)
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-14-3-import-without-workarounds.md`
  summary: Отчёт импорта не называет ссылки текстов на страницы, которых на новом сайте не будет (исключённые или пропущенные): он говорит только «authored links preserved» и их число. Владелец узнаёт о них при публикации.
  evidence: Пробный импорт сайта №2 на 0.14.3, 2026-12-29: семь таких ссылок на двух страницах, их назвал `dist check` после публикации. На черновиках сборка зелёная, поэтому импорту это не мешает.
  closed_by: релиз 0.14.5 (CHANGELOG.md)
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-14-3-import-without-workarounds.md`
  summary: Случайные галереи страниц. Галерея WordPress, которая при каждом открытии показывает случайные фото из всех папок (`randset="true"`), при импорте не переносится: отчёт только называет её (`dynamic gallery of every media folder, not expanded`).
  evidence: Пробный импорт сайта №2, 2026-12-29; `packages/migrate-wp/src/wordpress/normalize.ts` (`GalleryRef.dynamic`), `importer.ts` (`reportGalleries`). В ядре уже есть блок `<Gallery>` со случайной выборкой (`randomCount`), импорт его не пишет.
  target: backlog
  partial_by: релиз 0.14.5 (CHANGELOG.md) -- импорт возвращает галереи, которые называют папку, метку или фото. Осталось: `[gallery randset="true"]` без них, то есть выборка из всех папок; `randomPoolIds` в `normalize.ts` даёт для неё пустой набор, и черновик её не предлагает (Codex-ревью 0.14.5).
  closed_by: spec-v0-15-0-photo-identify.md
- source_spec: `_bmad-output/implementation-artifacts/epic-8-retro-2026-12-16.md`
  summary: Предупреждение `translations:review` о протухших переводах велит поправить текст и вызвать `translations:refresh-digest`, а refresh сохраняет `approved`, так что агент может вернуть перевод в утверждённые без взгляда владельца.
  evidence: Повтор ретро эпика 8 (N3), `packages/migrate-wp/src/cli/commands/translations.ts:76-79`, `content-translations-io.ts:84`; решение владельца 2026-12-17 — чинить при миграции сайта №2, если всплывёт.
  target: backlog
  partial_by: релиз 0.14.5 (CHANGELOG.md) -- команды напоминают, что владелец перечитывает перевод до обновления дайджеста. Осталось: `translations:refresh-digest` сохраняет `approved`, и следующая проверка принимает перевод без нового взгляда владельца (Codex-ревью 0.14.5).
  closed_by: spec-v0-15-0-photo-identify.md
