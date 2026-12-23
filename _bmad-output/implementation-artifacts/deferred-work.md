# Deferred Work

Спеки эпиков 1–5 (`spec-1-*`…`spec-5-*`, `spec-epic-*`, `spec-pre-core-fixes`), их контексты и closeout, а также
документы сайта из `docs/` (бриф, аудит, архитектура, роадмап, RUNBOOK, `migration/`, `plans/`, `reference/`,
legacy-аудиты, авторский голос, CSS-бюджет и замеры CI) — в репо сайта.

Записи `BKNN` перенесены 2026-12-23 из `docs/backlog/`, который удалён. Номера остались для поиска, новые не
выдаются. BK04 и BK12–BK14 — задачи сайта, их ведёт его репо.

- source_spec: `_bmad-output/implementation-artifacts/spec-6-7a-core-cli-skeleton.md`
  summary: Гейт `css-layers` не распознаёт импорт порядка слоёв ядра из входного стиля тонкого сайта: спецификаторы пакета игнорируются, а путь через симлинк pnpm в `node_modules` может не совпасть с реальным путём ядра (`packages/core/src/cli/css-layers.ts:47`); не проверено, оценка — medium.
  evidence: Codex-ревью 6.7A; у демо нет своих `@import` в `demo/src` (тема подключается из `global.css` ядра), поэтому упакованное демо гейт проходит. Решит проверка, нужен ли тонкому сайту собственный входной стиль по лестнице кастомизации (AD-24), — тогда нужен публичный импорт порядка слоёв, который гейт распознаёт.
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
- source_spec: `_bmad-output/implementation-artifacts/spec-6-20f-accepted-findings.md`
  summary: Цвета чипов измерений (`--color-dimension-*`) не проверяет ни одна проверка: Lighthouse называет чип `li.photo__tag`, и запись ядра `.photo__tag` принимает его на любом сайте, а `astrum-scena check contrast` токены измерений не сверяет.
  evidence: Ревью 6.20f (edge-case, находка 5): `node.selector` Lighthouse берёт первый класс элемента, у чипа это `photo__tag`, как у обычного тега; совпадение только по `node.selector` закреплено в замороженной части спеки. Решение владельца 2026-12-20 (вариант A): запись ядра покрывает и чипы, запись демо убрана, проверку токенов измерений в `check contrast` — в бэклог.
  target: backlog
- source_spec: `_bmad-output/implementation-artifacts/spec-v0-10-1-live-check-docs-and-links.md`
  summary: `validateRedirects` (`packages/core/src/lib/redirects/contract.ts`) не вызывает ни одна команда, только его тесты, поэтому контракт `public/_redirects` (один переход, только 301, пометка `# owner-approved-unlisted` перед правилом на скрытую страницу) на сайте не проверяется; подключить его к `dist check` или удалить.
  evidence: Разбор ревью 0.10.1 (2026-12-22): поиск по `packages`, `scripts` и `e2e` находит вызовы только в `contract.test.ts`; `dist check` через `redirectIssues` (`lib/built-site/seo.ts:267`) сверяет лишь корневое правило, источники из sitemap и то, что цель построена. Подключение может сделать красным работающий сайт, тогда выпуск ломающий.
  target: backlog
  seen_again: ретро эпика 9 первого сайта (в его репо) -- 2026-12-22 подтверждено на сайте: его правила `public/_redirects` не проверяет никакой контракт, поэтому удалённое правило, 302 вместо 301 или дубль пройдут CI; тесты ядра гоняют контракт только на своём примере.
- source_spec: BK30
  summary: Web Analytics заблокирована CSP ядра. Первый приоритет: выпуска ждёт первый сайт. На сайте с включённой Cloudflare Web Analytics браузер отказывается загружать `beacon.min.js`, который Cloudflare вставляет в страницы: CSP ядра не разрешает его источник. Посещаемость не измеряется, а `live check --analytics` пишет `ok`. Подтверждено в консоли браузера на production первого сайта 2026-12-22.
  evidence: • `cspDirectives` в `packages/core/src/lib/security-headers.ts`: в `script-src` только `'self'`, Turnstile и хеши inline-скриптов, источника `static.cloudflareinsights.com` нет; в `connect-src` только `'self'`. • Поправить `_headers` руками нельзя: `headersViolations` (`lib/built-site/headers.ts`) сравнивает файл с тем, что собирает ядро, и `dist check` падает на любом лишнем источнике. Настройки в `site.yaml` нет. • `checkAnalytics` (`cli/commands/live-check.ts`) считает вхождения `beacon.min.js` в HTML главной каждой локали и заголовок CSP не читает. • `connect-src` зависит от способа подключения. По [FAQ Cloudflare](https://developers.cloudflare.com/web-analytics/faq/), при автоматической вставке на проксируемом домене данные уходят на `/cdn-cgi/rum` своего домена, и хватает `'self'`; при ручном сниппете нужен `cloudflareinsights.com`. Для включения в проекте Pages, как у первого сайта, документация адрес не называет: его надо посмотреть в сетевых запросах живой страницы. • Ручной сниппет ядро и так не пропускает: `dist check` запрещает `cloudflareinsights.com` в текстовых файлах сборки (`FORBIDDEN_PAYLOAD` в `lib/built-site/seo.ts`; `_headers` под эту проверку не попадает).
  scope: • Настройка сайта, которая включает источник Web Analytics в CSP; по умолчанию выключена, и CSP остальных сайтов не меняется. Сборка и `dist check` берут её из одного места, как `imagesOrigin`. • Проверить, какой `connect-src` нужен при включении в проекте Pages, и добавить источник, только если `'self'` не хватает. • `live check --analytics` читает CSP ответа и падает, если политика не пускает скрипт. • Тем же выпуском поправить обещание `1.0.0` в файлах пакета, раз их правка требует выпуска: `packages/core/docs/versions.md` (пункты «Until the first site adopts the core» и «From `1.0.0`») и `packages/core/README.md` («Versions and upgrades»). Первый сайт перешёл на ядро на `0.10.x`, а `1.0.0` — отдельное решение владельца без даты; до него действуют правила `0.y.z`. • Тем же выпуском убрать ссылки на удалённый `docs/backlog/` из комментариев `packages/core/src/components/top-section.astro` (BK03) и `packages/core/src/config/site-schema.ts` (BK01, BK02). Не входит: ручной сниппет, другие системы аналитики, сам выпуск `1.0.0`.
  return_when: Сейчас, ближайшим выпуском ядра.
  done_when: Сайт включает источник через свой конфиг, и `dist check` такую сборку принимает. Команда `live check --analytics` падает на странице, чья CSP блокирует скрипт, и проходит, когда она его пускает; тесты держат оба случая. `versions.md` и README пакета не связывают `1.0.0` с переходом первого сайта.
  target: backlog
- source_spec: BK31
  summary: Адрес production в GitHub Deployment. После деплоя в production запись GitHub Deployment `production` не содержит адреса: из панели репозитория сайта нельзя открыть опубликованную сборку. У `preview` адрес есть.
  evidence: `.github/workflows/site.yml`, джоб `deploy`, шаг «Finish GitHub deployment» ищет адрес в выводе Wrangler выражением `https:\/\/[a-z0-9-]+\.pages\.dev`. Wrangler печатает адрес вида `<hash>.<project>.pages.dev`, а точки в наборе символов нет, поэтому совпадения нет и `environment_url` не передаётся; шаг при этом зелёный. В джобе `preview` тот же шаг использует `[a-z0-9.-]+`. `scripts/ci-workflows.test.ts` проверяет `environment_url` только у `preview`.
  scope: Разрешить точку в выражении джоба `deploy`, как в `preview`, и проверить `environment_url` этого джоба тестом на выводе с адресом `<hash>.<project>.pages.dev`. Не входит: запрос к опубликованному адресу (BK26) и подстановка домена сайта вместо адреса Pages.
  return_when: Вместе с ближайшей правкой `site.yml`.
  done_when: Запись `production` получает адрес из вывода Wrangler; тест падает, если точку из выражения убрать.
  target: backlog
- source_spec: BK32
  summary: Просмотр сайта с локальными деривативами. Новый набор изображений (другая лестница ширин, водяной знак, формат) нельзя увидеть на страницах до загрузки в R2. Владелец оценивает его либо по отдельным файлам, либо уже после `images sync`.
  evidence: • `images build` кладёт набор в `.cache/images/releases/<id>/`, `images check-derivatives` проверяет файлы, манифест, права и приватность, но на страницах набор не показывает. • Страницы берут адреса из активного дескриптора `src/generated/images-release.json` и `images.publicOrigin`, то есть из бакета. • До выделения ядра это делала команда `pnpm dev:local-images [--release <id>]` (ADR-0014); в ядро она не перенесена.
  scope: Команда ядра, которая открывает сайт с набором из `.cache/images/releases/<id>/`: и дескриптор, и файлы берутся из него, а отслеживаемые файлы сайта не меняются. Без `--release` — решить при постановке, какой набор брать. Не входит: загрузка в R2, активация набора и production-сборка с локальными адресами.
  return_when: Когда понадобится сменить лестницу, водяной знак или формат либо собрать изображения нового сайта.
  done_when: Набор, которого нет в бакете, виден на страницах локального сайта одной командой, а после её остановки `git status` сайта чист. Команда описана в документации пакета рядом с `images check-derivatives`.
  target: backlog
- source_spec: BK01
  summary: Топ-секция: `blur-onload`. Легаси-эффект `.zu-top-section.blur-onload`: фото баннера стартует размытым и наводится на резкость при загрузке. Декорация, не исправление.
  evidence: Не реализовано. Мерцание при загрузке уже закрыто CSS-only reveal поверх `dominantColor` (S11/4b). Легаси-источник и заметка — в комментарии `packages/core/src/components/top-section.astro`.
  scope: Config-driven тумблер в `topSectionSchema` (`packages/core/src/config/site-schema.ts`) и `site.yaml`, эффект чистым CSS. Не входит: JS в баннере (см. BK03).
  return_when: Если владелец захочет вернуть легаси-эффект.
  done_when: Тумблер выключен по умолчанию, включённый даёт наведение резкости, `prefers-reduced-motion` его глушит, Lighthouse-бюджет не просел.
  target: backlog
- source_spec: BK02
  summary: Топ-секция: `blur-onhover`. Легаси-эффект `.zu-top-section.blur-onhover`: размытие и резкость баннера по `:hover` секции.
  evidence: Не реализовано; на touch-устройствах hover нет, так что эффект почти только desktop.
  scope: Тумблер в `topSectionSchema` и `site.yaml`, CSS по `:hover` и `(hover: hover)`. Не входит: эмуляция hover на touch.
  return_when: Вместе с BK01 или отдельно, если владелец захочет эффект.
  done_when: Эффект работает только на устройствах с hover, выключен по умолчанию и глушится `prefers-reduced-motion`.
  target: backlog
- source_spec: BK03
  summary: Топ-секция: проявление после `img.decode()`. Картинка баннера должна проявляться не раньше, чем она декодирована, иначе на медленной сети возможен «щелчок»: fade отыгрывает раньше, и кадр появляется сразу непрозрачным.
  evidence: Есть CSS-only вариант: подложка залита `dominantColor`, картинка проявляется с задержкой `--top-section-reveal-delay` (300 ms). Условия «после готовности картинки» нет — его нельзя выразить в CSS. Источник — legacy-аудит портфолио (репо сайта), п. 3.5. Замер 2026-09-30 (Chromium, локальный `dist`, картинки с реального CDN, кэш выключен, CPU ×4; сети 4G-slow 1.6 Мбит/с · 150 мс, 3G 400 кбит/с · 400 мс и стресс 150 кбит/с · 600 мс; mobile 412 px и desktop 1440 px; альбом, About, courses). «Щелчок» не воспроизводится: • CSS-анимация стартует на первом кадре, а первый кадр идёт после render-blocking CSS. К этому моменту картинка баннера (`fetchpriority="high"`) почти всегда уже пришла: в 15 сочетаниях профиль/viewport/страница она завершала загрузку до первой отрисовки, кроме десктопного About, где запаздывание 0–23 мс при задержке reveal 300 мс. • `img.decode()` на CPU ×4: 25 КБ avif (mobile) ~3 мс, 94 КБ (desktop) ~7 мс, 133 КБ (desktop 2×) ~10 мс. • Не проверялось: Safari и Firefox, brotli/HTTP/2 прода, субъективная оценка по видео/раскадровке; профиль 150 кбит/с вне реалистичного диапазона и служил стрессом. (1) Hoisted `<script>` в `top-section.astro` без island: `img.decode()` и класс на секции; скрипт выходит внешним модулем, под `script-src 'self'` проходит. Reveal надо гейтить через `animation-play-state`, потому что анимация с задержкой стартует до выполнения модуля. Без JS остаётся нынешнее CSS-поведение. (2) LQIP-подложка (крошечное размытое превью из `sharp` на сборке) вместо плоского `dominantColor`: без JS, но не выполняет условие «не раньше декодирования»; нужен `data:` в `img-src`. (3) Inline-скрипт в `<head>` и `onload=` на `<img>` отпадают: против строгого CSP.
  scope: Клиентский скрипт (`img.decode()` + класс на секции) и knob `topSection.revealDelay` в конфиге. Не входит: blur-эффекты BK01 и BK02.
  return_when: Если картинка баннера начнёт регулярно опаздывать за первую отрисовку больше чем на задержку reveal (300 мс): например, после роста размера баннера, смены формата или увеличения `revealDelay`; либо если «щелчок» заметен на реальном устройстве. Решение владельца 2026-08-09: единственный JS в баннере ради полиша конфликтует с курсом на строгий CSP.
  done_when: На throttled-сети кадр не появляется до декодирования, без JS и при reduced motion поведение как сейчас, CSP не ослаблен.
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
- source_spec: BK07
  summary: Cookie-баннер и согласие. Спрашивать согласие посетителя, если сайт начнёт хранить необязательные данные в браузере.
  evidence: Не нужен: Cloudflare Web Analytics не ставит cookies, в браузере хранится только выбор темы. Легаси `cookie_notice` не переносится. Политика — privacy-страницы S14/02 и заметка владельца об аналитике (репо сайта).
  scope: Минимальный механизм согласия под конкретный случай и обновление privacy policy. Не входит: порт легаси-флага и баннер «на всякий случай».
  return_when: Если появится необязательное хранение или трекинг: другая аналитика (например Plausible с cookies), встроенное видео, сторонние виджеты, либо Turnstile начнёт ставить `cf_clearance`.
  done_when: Необязательное хранение включается только после согласия, отказ не ломает сайт, policy описывает факт.
  target: backlog
- source_spec: BK08
  summary: Потолок картинки списочной раскладки документов. В списочной раскладке на ширине gallery картинка занимает ~45 % контейнера 1440 px (634 CSS px, 1268 px на 2×), а поверхность `documentListItem` ограничена 800 px. На 2× она мягче, чем могла бы.
  evidence: `SURFACE_MEDIA.documentListItem = { maxWidth: 800 }` (`packages/core/src/lib/portfolio/surface.ts`), решение — ADR-0008 и S14/01a. Ширины 1200 и 1600 в лестнице уже есть, новый дериватив не нужен.
  scope: Поднять потолок до 1200 или 1600 вместе с `sizes`, проверкой fit и тестом ADR-0008. Альтернатива — держать список в контейнере prose или уменьшить долю изображения. Не входит: новые деривативы.
  return_when: При решении о ширине списочной раскладки, fluid-галерее или после визуальной оценки на 2×.
  done_when: Владелец оценил разницу на реальных фото, выбранный потолок отражён в коде, тестах и ADR-0008.
  target: backlog
- source_spec: BK09
  summary: Форма: кнопка «Отправить» прыгает из-за Turnstile. Когда виджет Turnstile отрисовывается, он занимает высоту, и кнопка «Отправить» смещается вниз — раскладка подпрыгивает.
  evidence: `.contact-form__turnstile` пустой схлопывается в 0 и получает высоту только с виджетом (`packages/core/src/styles/global.css`). Функционально форма работает.
  scope: Зарезервировать стабильное место под managed-виджет (~65 px, например `min-height`), чтобы кнопка не прыгала при отрисовке и сбросе. Не входит: смена режима Turnstile.
  return_when: Ближайший визуальный полиш формы.
  done_when: Кнопка не смещается при появлении и сбросе виджета, без site-key раскладка не ломается.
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
- source_spec: BK18
  summary: Inset-тень баннера под картинкой. Опция `shadow` верхней секции должна давать видимую inset-тень по краю баннера.
  evidence: В `packages/core/src/components/top-section.css` (правило `.top-section--shadow .top-section__bg`) тень `box-shadow: inset …` висит на обёртке `.top-section__bg`. В `packages/core/src/components/top-section.astro` внутри этой обёртки лежит `<picture>` с непрозрачным `<img>` (`object-fit: cover`), который закрывает inset-тень целиком: тень не видна ни в одной теме. Дефект подтверждён в истории 5.8; визуальные эталоны ядра (история 6.2, часть D2) фиксируют текущий вид баннера без тени.
  scope: Перенести тень на слой над картинкой: псевдоэлемент `.top-section__bg::after` с `inset: 0`, `pointer-events: none` и той же `box-shadow`, либо отдельный элемент поверх `<picture>`. Проверить `blur`, `pattern`, параллакс и проявление заголовка. Переснять эталоны командой `pnpm test:e2e:docker:update` и приложить дифф PNG. Другие изменения вида баннера не входят.
  return_when: Отдельной правкой по решению владельца, когда он готов принять дифф всех эталонов с баннером; не раньше пересъёмки эталонов на фото истории 6.12, чтобы не переснимать их дважды.
  done_when: Тень видна на собранной странице альбома и статьи в обеих темах, эталоны с баннером переписаны одним коммитом с просмотренным диффом, остальные эталоны не изменились.
  target: backlog
- source_spec: BK19
  summary: Justified: последняя неполная строка и мёртвый `tolerance`. Альбом из панорам 3:1 (демо, `panoramas`) заканчивается одиночной панорамой на `targetRowHeight` — узкая полоса на треть ширины под полноширинными строками. Владелец ждёт, что `album.justified.tolerance` растянет такую строку на всю ширину.
  evidence: Браузерная раскладка — CSS flex (`packages/core/src/components/portfolio/album-layouts/justified.css`): `::after` с огромным `flex-grow` забирает остаток последней строки, и она всегда остаётся на `targetRowHeight`. `resolveJustifiedRows` в `packages/core/src/lib/portfolio/layout.ts` учитывает `tolerance`, но в рендере не вызывается — только в тестах. Настройка `tolerance` в `site.yaml` валидируется и ни на что не влияет.
  scope: Либо подключить `tolerance` к рендеру — например, на этапе сборки помечать последнюю строку, которую можно растянуть в пределах допуска, и снимать с неё `::after`-заполнитель (ширина контейнера на сборке неизвестна — нужна оценка по брейкпоинтам или клиентский шаг), — либо удалить `tolerance` и `resolveJustifiedRows` из схемы и кода как мёртвые. Удаление — ломающее изменение схемы `site.yaml` (раздел в `UPGRADING.md`). Не входит: смена остальных раскладок.
  return_when: Ближайшая правка раскладок альбома или по решению владельца.
  done_when: Настройка `tolerance` либо меняет вид последней строки, либо её нет в схеме; в демо `panoramas` поведение последней строки соответствует выбранному варианту.
  target: backlog
- source_spec: BK26
  summary: Preview: проверка опубликованного URL. Джоб `preview` считает деплой успешным по ответу Wrangler и не запрашивает опубликованный URL. Если превью ушло не в тот проект или отдаёт не ту сборку, PR этого не покажет.
  evidence: `site.yml`, джоб `preview`: после `wrangler pages deploy` регистрируется Deployment с URL из ответа Wrangler; запроса к этому URL нет. Тесты `scripts/ci-workflows.test.ts` проверяют команду и регистрацию под моками. Насколько вероятно расхождение на практике, не проверено.
  scope: После деплоя запросить опубликованный URL (с повторами, пока превью не станет доступным) и сверить ответ с проверенным `dist`, например по маркеру сборки в HTML. Расхождение — ошибка джоба. Не входит: проверка production-деплоя.
  return_when: По желанию владельца.
  done_when: `preview` падает, если опубликованная страница не из проверенной сборки; тест в `scripts/ci-workflows.test.ts`.
  target: backlog
- source_spec: BK27
  summary: Тема сайта отстаёт от шаблона ядра. Сайт может брать тему ядра целиком, без своих значений. Тогда `src/theme/theme.css` сайта — копия `templates/site/src/theme/theme.css` установленного ядра, но эту копию ничто не сверяет. После обновления ядра отставание видно только по красной сборке на новом обязательном токене, а изменённое значение существующего токена проходит молча.
  evidence: `init` копирует шаблон темы один раз; `install` и `check` тему не сверяют. `UPGRADING.md` описывает новые токены, но сайт, который хочет тему ядра без изменений, переносит их вручную.
  scope: Опция сайта (например, в `site.yaml`) «тема ядра без изменений» и гейт `check`, который при ней сверяет тему сайта с шаблоном установленного ядра и называет расходящиеся токены; команда, которая переписывает тему из шаблона. Без опции поведение прежнее: сайт со своими токенами не проверяется. Не входит: слияние своих значений сайта с шаблоном.
  return_when: По желанию владельца.
  done_when: Сайт с опцией получает красный `check` после обновления ядра, пока не перепишет тему командой; сайт без опции не замечает изменений.
  target: backlog
- source_spec: BK28
  summary: Слайдер главной без React. Слайдер главной — единственный React-остров на главной (`client:idle`). Ради него главная грузит клиент `react-dom`, а это больше половины её JS. На core 0.9.1 JS главной сайта — около 353 КБ, из них около 212 КБ — клиент `react-dom` и около 106 КБ — сам остров; рост после 0.8.x почти целиком дал переход `react-dom` 19.2 → 19.3.
  evidence: `packages/core/src/components/hero-slider.astro` рендерит React-компонент `HeroSlider` с `client:idle`.
  scope: Переписать слайдер на ванильный JS (скрипт Astro) или Preact с тем же поведением: автопрокрутка, пауза, кнопки вперёд/назад, клавиатура, `prefers-reduced-motion`, подписи. Обновить бюджеты страниц demo и визуальные базы, если меняется отрисовка. Не входит: перевод других React-островов.
  return_when: По желанию владельца.
  done_when: Главная demo не грузит `react-dom`; e2e слайдера и визуальные базы проходят; бюджет главной demo уменьшен на величину клиента `react-dom`.
  target: backlog
