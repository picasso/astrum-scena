# Deferred Work

Спеки эпиков 1–5 (`spec-1-*`…`spec-5-*`, `spec-epic-*`, `spec-pre-core-fixes`), их контексты и closeout, а также
документы сайта из `docs/` (бриф, аудит, архитектура, роадмап, RUNBOOK, `migration/`, `plans/`, `reference/`,
legacy-аудиты, авторский голос, CSS-бюджет и замеры CI) — в репо сайта.

Записи `BKNN` перенесены 2026-12-23 из `docs/backlog/`, который удалён. Номера остались для поиска, новые не
выдаются. BK04 и BK12–BK14 — задачи сайта, их ведёт его репо.

- source_spec: `_bmad-output/implementation-artifacts/spec-6-7a-core-cli-skeleton.md`
  summary: Гейт `css-layers` не пропускает отдельный стиль тонкого сайта — файл CSS, который подключают из кода или не подключают вовсе, и `<style>` в компоненте из `src/overrides/`: он требует первым импортом `layers.css` ядра, но не распознаёт ни спецификатор пакета, ни путь через `node_modules` (`packages/core/src/cli/css-layers.ts`, `resolveLocal`), а публичного импорта порядка слоёв у ядра нет.
  evidence: Codex-ревью 6.7A; проверено 2026-12-29 на упакованном демо: компонент с `<style>` падает со всеми тремя видами пути и без импорта. Рабочий путь есть: файл, подключённый только обычным `@import` из `src/theme/theme.css`, с правилами внутри именованного `@layer`, гейт проходит (там же; без слоя падает). Сайту, у которого из стилей только тема, запись не мешает — тему подключает `global.css` ядра; так устроены демо и сайт №2.
  return_when: первый сайт, которому нужен `<style>` в компоненте или стиль, подключаемый не из темы, — до того, как писать ему стили (решение владельца 2026-12-23).
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/spec-6-16-release-gates.md`
  summary: файл с утечкой, добавленный и удалённый внутри PR, попадает в историю `main` merge-коммитом, а `check:identity` и `check:local-paths` видят только итоговое дерево.
  evidence: ruleset разрешает только merge-коммит, поэтому все коммиты ветки входят в `main`; гейты дерева сканируют `git ls-files`, а `check:publication-tree` — только сирот-снимок; так было и до 6.16 для любого PR (ревью Codex 6.16, пакет B, B6 и C18).
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1a-core-docs-and-api-gate.md`
  summary: сайт документации ядра на Starlight поверх md-файлов `packages/core/docs/` — боковое меню, поиск и версии по релизам ядра.
  evidence: решение владельца 2026-12-09 при перестройке 7.1a: справочник генерируется в md из схем ядра, а сайт документации — удобство поверх него, со своим деплоем и версиями; отложен, пока md-документации нет.
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/epic-8-retro-2026-12-16.md`
  summary: Контракт переводов migrate-wp держит одну целевую локаль на ключ (`translations.ts`, `targetLocale`), поэтому сайт с тремя локалями переведёт только одну, а одноязычный не пройдёт `translationAction: translate` (`decisions.ts`).
  evidence: Ретро эпика 8, R9 (edge-case, проверено по `translations.ts:95-110`); адаптер qtranslate с 8.2b разрешает любое число локалей. Решает число локалей сайтов №2 и №3 по `sites-inventory.md`.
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
  seen_again: spec-v0-10-2-web-analytics-csp.md -- 2026-12-23 свежая установка в CI утяжелила JS альбома, фото и статьи меньше чем на 2%; `dist check` прошёл, но упал шаг `assertBudgetOverrunFails` с допуском 0. Шаг теперь меряет байт от весов самой сборки; рост сверх 2% остаётся открытым.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-20f-accepted-findings.md`
  summary: Цвета чипов измерений (`--color-dimension-*`) не проверяет ни одна проверка: Lighthouse называет чип `li.photo__tag`, и запись ядра `.photo__tag` принимает его на любом сайте, а `astrum-scena check contrast` токены измерений не сверяет.
  evidence: Ревью 6.20f (edge-case, находка 5): `node.selector` Lighthouse берёт первый класс элемента, у чипа это `photo__tag`, как у обычного тега; совпадение только по `node.selector` закреплено в замороженной части спеки. Решение владельца 2026-12-20 (вариант A): запись ядра покрывает и чипы, запись демо убрана, проверку токенов измерений в `check contrast` — в бэклог.
  target: backlog
- source_spec: BK05
  summary: Каталог шрифтов сайта. Выбирать семейство шрифта в site-config из предопределённого набора (до ~10), а не только Ubuntu.
  evidence: Решение владельца зафиксировано в проходе по легаси-опциям темы (репо сайта): дефолт — локальный Ubuntu, остальные — подгрузка с Google Fonts. Ключа в `site.yaml` и каталога нет. Не путать с легаси `fonts_support` (per-page CSS в WordPress).
  scope: Ключ в схеме `site.yaml`, каталог семейств с весами и пайплайн загрузки (preload, `font-display`, CSP для Google Fonts). Не входит: per-page шрифты.
  return_when: Когда понадобится другой шрифт — на этом сайте или на следующем.
  done_when: Смена ключа меняет шрифт на всём сайте, Ubuntu остаётся локальным дефолтом, Lighthouse-бюджет не просел.
  target: backlog
- source_spec: BK06
  summary: Video-раздел (другой сайт). На одном из следующих сайтов видео — основа: миграция с Vzaar на YouTube или другой хостинг.
  evidence: Блок `video` зарезервирован в site-config contract (проход по легаси-опциям темы, репо сайта); реализации нет. Легаси — `video_params` (Vzaar) и `all_videos_support`; Vzaar flashvars не переносятся.
  scope: Схема плеера и провайдера, surface для видео. Не входит: видео на фото-сайте.
  return_when: При миграции того сайта.
  done_when: Определяется планом миграции того сайта.
  target: backlog
- source_spec: BK10
  summary: Аудит тестов на пин редактируемого контента и конфига. Тест, который сверяет точное редактируемое значение владельца, краснеет на легитимной правке контента, а не на дефекте. Для `site.yaml` это уже запрещено в `AGENTS.md`.
  evidence: Пин `navItems` в `ui.test.ts` заменён контрактами, E2E `navRoutes` выводится из `navItems` и словарей. Остальные тесты не проверялись.
  scope: Пройти unit и E2E, найти пины наборов и порядка пунктов, значений `site.yaml`, текстов i18n, editorial-picks и заменить контрактными проверками. Не входит: ADR-зафиксированные значения (например ширины ADR-0008) — их пинить можно.
  return_when: Отдельный проход по тестам, при ближайшем test-hardening.
  done_when: Правка редактируемого значения в пределах контракта не роняет ни один тест.
  target: backlog
- source_spec: BK11
  summary: Директива `:::links`: горизонтальная раскладка. Компактный ряд ссылок в строку вместо вертикального списка.
  evidence: `:::links` рендерит только вертикальный `<ul>`, атрибут `layout` не вводится (тест `packages/core/src/lib/blocks/links/schema.test.ts`). Решение владельца: легаси-набор вертикальный, горизонтальный ряд в контенте не нужен. План — `links-directive.md` в архиве планов (репо сайта).
  scope: Enum `layout` с дефолтом `list` и вариант `inline`: тот же `<ul>` с `.links--inline` (`display: flex; flex-wrap`), разделитель `·` или `•` через `::before`, зазор через `spacing`. Изменение аддитивное. Не входит: смена поведения по умолчанию.
  return_when: При реальной нужде в компактном ряду ссылок.
  done_when: `layout=inline` даёт ряд с разделителями, список остаётся настоящим `<ul>`, существующий контент не меняется.
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-14-3-import-without-workarounds.md`
  summary: Случайные галереи страниц. Галерея WordPress, которая при каждом открытии показывает случайные фото из всех папок (`randset="true"`), при импорте не переносится: отчёт только называет её (`dynamic gallery of every media folder, not expanded`).
  evidence: Пробный импорт сайта №2, 2026-12-29; `packages/migrate-wp/src/wordpress/normalize.ts` (`GalleryRef.dynamic`), `importer.ts` (`reportGalleries`). В ядре уже есть блок `<Gallery>` со случайной выборкой (`randomCount`), импорт его не пишет.
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-14-3-import-without-workarounds.md`
  summary: После первого импорта решение нельзя сменить так, чтобы файл исчез или сменил имя: исключить фото, статью или вернуть фото в текст (`.md` становится `.mdx`) не даёт даже `import --bootstrap`.
  evidence: Проверено 2026-12-29 на временной копии сайта №2: «Ownership expansion must not remove owned path». Обход — вернуть `src/content` и файл владения из git и импортировать заново; нужен путь, который удаляет только файлы владения, не правленные после импорта.
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-14-3-import-without-workarounds.md`
  summary: Запись WordPress под паролем `decisions:draft` считает опубликованной и предлагает к импорту без вопроса, потому что `normalize` не сохраняет признак пароля.
  evidence: Codex-ревью 0.14.3; у таких записей `post_status` равен `publish`. На сайте №2 их нет (проверено по выгрузке). Импорт всегда даёт черновик, но текст попадает в git.
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-14-3-import-without-workarounds.md`
  summary: `check:api-breaking` считает ломающим любое изменение refinement схемы, даже послабление, поэтому снимок не показывает два послабления 0.14.3: publication input с одной датой и `not-needed` без provenance на сайте с одной локалью.
  evidence: Codex-ревью 0.14.3 и отчёт реализации: послабления выбираются при разборе, схема для снимка осталась прежней.
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-14-3-import-without-workarounds.md`
  summary: Опубликованная страница «О нас» с restore на этапе `awaiting-images` проходит `decisions:check`, хотя у фото нет картинок в активном релизе и сборка упадёт.
  evidence: Codex-ревью 0.14.3; `packages/migrate-wp/src/decisions.ts`, ветка `aboutMedia`, так было и до 0.14.3. У `documentMedia` такая проверка есть.
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-14-3-import-without-workarounds.md`
  summary: Отчёт импорта не называет ссылки текстов на страницы, которых на новом сайте не будет (исключённые или пропущенные): он говорит только «authored links preserved» и их число. Владелец узнаёт о них при публикации.
  evidence: Пробный импорт сайта №2 на 0.14.3, 2026-12-29: семь таких ссылок на двух страницах, их назвал `dist check` после публикации. На черновиках сборка зелёная, поэтому импорту это не мешает.
  target: backlog
