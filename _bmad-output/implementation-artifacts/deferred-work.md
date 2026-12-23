# Deferred Work

Спеки эпиков 1–5 (`spec-1-*`…`spec-5-*`, `spec-epic-*`, `spec-pre-core-fixes`), их контексты и closeout, а также
документы сайта из `docs/` (бриф, аудит, архитектура, роадмап, RUNBOOK, `migration/`, `plans/`, `reference/`,
legacy-аудиты, авторский голос, CSS-бюджет и замеры CI) — в репо сайта.

Записи `BKNN` перенесены 2026-12-23 из `docs/backlog/`, который удалён. Номера остались для поиска, новые не
выдаются. BK04 и BK12–BK14 — задачи сайта, их ведёт его репо.

- source_spec: `_bmad-output/implementation-artifacts/spec-6-7a-core-cli-skeleton.md`
  summary: Гейт `css-layers` не распознаёт импорт порядка слоёв ядра из входного стиля тонкого сайта: спецификаторы пакета игнорируются, а путь через симлинк pnpm в `node_modules` может не совпасть с реальным путём ядра (`packages/core/src/cli/css-layers.ts:47`); не проверено, оценка — medium.
  evidence: Codex-ревью 6.7A; у демо нет своих `@import` в `demo/src` (тема подключается из `global.css` ядра), поэтому упакованное демо гейт проходит. Решит проверка, нужен ли тонкому сайту собственный входной стиль по лестнице кастомизации (AD-24), — тогда нужен публичный импорт порядка слоёв, который гейт распознаёт.
  return_when: Обязательно проверить при подключении к ядру сайта со своими стилями — до того, как писать ему стили (решение владельца 2026-12-23).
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
  seen_again: spec-v0-10-2-web-analytics-csp.md -- 2026-12-23 свежая установка в CI утяжелила JS альбома, фото и статьи меньше чем на 2%; `dist check` прошёл, но упал шаг `assertBudgetOverrunFails` с допуском 0. Шаг теперь меряет байт от весов самой сборки; рост сверх 2% остаётся открытым.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-20f-accepted-findings.md`
  summary: Цвета чипов измерений (`--color-dimension-*`) не проверяет ни одна проверка: Lighthouse называет чип `li.photo__tag`, и запись ядра `.photo__tag` принимает его на любом сайте, а `astrum-scena check contrast` токены измерений не сверяет.
  evidence: Ревью 6.20f (edge-case, находка 5): `node.selector` Lighthouse берёт первый класс элемента, у чипа это `photo__tag`, как у обычного тега; совпадение только по `node.selector` закреплено в замороженной части спеки. Решение владельца 2026-12-20 (вариант A): запись ядра покрывает и чипы, запись демо убрана, проверку токенов измерений в `check contrast` — в бэклог.
  target: backlog
- source_spec: BK32
  summary: Просмотр сайта с локальными деривативами. Новый набор изображений (другая лестница ширин, водяной знак, формат) нельзя увидеть на страницах до загрузки в R2. Владелец оценивает его либо по отдельным файлам, либо уже после `images sync`.
  evidence: • `images build` кладёт набор в `.cache/images/releases/<id>/`, `images check-derivatives` проверяет файлы, манифест, права и приватность, но на страницах набор не показывает. • Страницы берут адреса из активного дескриптора `src/generated/images-release.json` и `images.publicOrigin`, то есть из бакета. • До выделения ядра это делала команда `pnpm dev:local-images [--release <id>]` (ADR-0014); в ядро она не перенесена.
  scope: Команда ядра, которая открывает сайт с набором из `.cache/images/releases/<id>/`: и дескриптор, и файлы берутся из него, а отслеживаемые файлы сайта не меняются. Без `--release` — решить при постановке, какой набор брать. Не входит: загрузка в R2, активация набора и production-сборка с локальными адресами.
  return_when: Когда понадобится сменить лестницу, водяной знак или формат либо собрать изображения нового сайта.
  done_when: Набор, которого нет в бакете, виден на страницах локального сайта одной командой, а после её остановки `git status` сайта чист. Команда описана в документации пакета рядом с `images check-derivatives`.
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
- source_spec: BK26
  summary: Preview: проверка опубликованного URL. Джоб `preview` считает деплой успешным по ответу Wrangler и не запрашивает опубликованный URL. Если превью ушло не в тот проект или отдаёт не ту сборку, PR этого не покажет.
  evidence: `site.yml`, джоб `preview`: после `wrangler pages deploy` регистрируется Deployment с URL из ответа Wrangler; запроса к этому URL нет. Тесты `scripts/ci-workflows.test.ts` проверяют команду и регистрацию под моками. Насколько вероятно расхождение на практике, не проверено.
  scope: После деплоя запросить опубликованный URL (с повторами, пока превью не станет доступным) и сверить ответ с проверенным `dist`, например по маркеру сборки в HTML. Расхождение — ошибка джоба. Не входит: проверка production-деплоя.
  return_when: По желанию владельца.
  done_when: `preview` падает, если опубликованная страница не из проверенной сборки; тест в `scripts/ci-workflows.test.ts`.
  target: backlog
- source_spec: BK28
  summary: Слайдер главной без React. Слайдер главной — единственный React-остров на главной (`client:idle`). Ради него главная грузит клиент `react-dom`, а это больше половины её JS. На core 0.9.1 JS главной сайта — около 353 КБ, из них около 212 КБ — клиент `react-dom` и около 106 КБ — сам остров; рост после 0.8.x почти целиком дал переход `react-dom` 19.2 → 19.3.
  evidence: `packages/core/src/components/hero-slider.astro` рендерит React-компонент `HeroSlider` с `client:idle`.
  scope: Переписать слайдер на ванильный JS (скрипт Astro) или Preact с тем же поведением: автопрокрутка, пауза, кнопки вперёд/назад, клавиатура, `prefers-reduced-motion`, подписи. Обновить бюджеты страниц demo и визуальные базы, если меняется отрисовка. Не входит: перевод других React-островов.
  return_when: По желанию владельца.
  done_when: Главная demo не грузит `react-dom`; e2e слайдера и визуальные базы проходят; бюджет главной demo уменьшен на величину клиента `react-dom`.
  target: backlog
