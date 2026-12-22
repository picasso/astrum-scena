# ADR — журнал архитектурных решений

Короткие записи «почему сделали так, а не иначе». Каждое крупное решение фиксируется отдельным
файлом, чтобы контекст не терялся между сессиями и переносился на сайты №2 и №3.

Действующее правило написано целиком в документации пакета ([`packages/core/docs`](../../packages/core/docs/README.md)),
а ADR отвечает только на вопрос «почему так». Сами ADR остаются как написаны; если ADR расходится с
кодом, верен код, и расхождение названо в карте ниже.

## Формат

`NNNN-краткое-название.md`. Статусы: `proposed` → `accepted` → (`superseded by NNNN`).

## Шаблон

```markdown
# ADR-NNNN: Заголовок

- **Статус:** accepted
- **Дата:** YYYY-MM-DD
- **Контекст:** какую проблему решаем, какие ограничения.
- **Решение:** что выбрали.
- **Альтернативы:** что рассматривали и почему отвергли.
- **Последствия:** плюсы, минусы, на что это влияет дальше.
```

## Карта: где правило сейчас

Статус — по AD-16 архитектурного spine; для 0015 и 0016, которых в AD-16 нет, — по коду
(`.github/workflows/site.yml`, `release.yml`) и документации пакета. Сверено с кодом 2026-12-22.

| ADR                                            | Статус                                                         | Правило в пакете                                                                                                                                                                                                                              | Что в ADR устарело                                                                                                                                                                                                                  |
| ---------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [0001](0001-astro-as-engine.md)                | правило ядра                                                   | [getting started](../../packages/core/docs/getting-started.md#what-the-core-is)                                                                                                                                                               | `astro:assets` не используется: деривативы режет свой пайплайн (0014)                                                                                                                                                               |
| [0002](0002-hosting-and-form.md)               | паттерн каждого сайта                                          | [contact form](../../packages/core/docs/contact-form.md), [infrastructure](../../packages/core/docs/infrastructure.md#the-contact-form-and-turnstile)                                                                                         | деплой не нативный по git-push, а Wrangler из CI (0004); срок хранения 12 месяцев — решение первого сайта, ядро срок не задаёт                                                                                                      |
| [0003](0003-shared-core-multisite.md)          | закрыт AD-1 и AD-2, поставка — 0016                            | [getting started](../../packages/core/docs/getting-started.md#what-the-core-is), [migration](../../packages/core/docs/migration.md)                                                                                                           | вместо шаблона и skill `wp-to-astro` — npm-пакеты ядра и migrate-wp со skill `import-wp`                                                                                                                                            |
| [0004](0004-split-deploy-images-r2.md)         | паттерн каждого сайта                                          | [infrastructure](../../packages/core/docs/infrastructure.md#two-deploy-tracks)                                                                                                                                                                | первая часть: мостик `images-manifest.json` и `images-live-policy.yaml` (теперь `images-release.json`), имена команд `images:*` и `check:*` (теперь `astrum-scena images …`), `wrangler-action@v3`, `ci.yml` вместо `site.yml` ядра |
| [0005](0005-toolchain-version-pins.md)         | правило ядра                                                   | [getting started](../../packages/core/docs/getting-started.md#typescript-stays-on-6)                                                                                                                                                          | заметки о версиях остальных инструментов: действуют диапазоны `package.json`                                                                                                                                                        |
| [0006](0006-replace-jquery.md)                 | правило ядра                                                   | [customization](../../packages/core/docs/customization.md#interaction-and-animation)                                                                                                                                                          | Motion One: в зависимостях ядра его нет, сложных секвенций не понадобилось                                                                                                                                                          |
| [0007](0007-photo-taxonomy.md)                 | модель — правило ядра, перечни — умолчания                     | [content: collections](../../packages/core/docs/content.md#collections), [taxonomy](../../packages/core/docs/content.md#taxonomy)                                                                                                             | Recent Works и Favorites — не отдельные страницы: по `publishedAt` и `favorite` собирается сетка футера `footer.recentWorks`                                                                                                        |
| [0008](0008-layout-container-widths.md)        | значения — умолчания ядра                                      | [customization](../../packages/core/docs/customization.md#2-theme-tokens-fonts-logo-and-watermark) (Widths), [content: ceilings](../../packages/core/docs/content.md#photos-and-the-image-pipeline)                                           | роли `grid` и `thumbnail`, запрет других раскладок и три контейнера вместо четырёх: действуют дополнения в конце ADR                                                                                                                |
| [0009](0009-alt-caption-derivation.md)         | правило ядра                                                   | [content: texts of a photo](../../packages/core/docs/content.md#the-texts-of-a-photo)                                                                                                                                                         | publish gate с обязательными `description` и `colorMode` (заменён 0010); подпись в блоках без авторской — «Место, YYYY»                                                                                                             |
| [0010](0010-auto-publish-then-enhance.md)      | правило ядра; слой `legacy` — только migrate-wp                | [content: publishing](../../packages/core/docs/content.md#publishing)                                                                                                                                                                         | `title` необязателен (схема требует его) и `alt` из места и года (в коде только название и описание); «поле без потребителя» — `unlisted` давно действует                                                                           |
| [0011](0011-legacy-corpus-errata.md)           | только migrate-wp, на время миграции                           | [migrate-wp: errata](../../packages/migrate-wp/docs/reference.md#erratacheck)                                                                                                                                                                 | —                                                                                                                                                                                                                                   |
| [0012](0012-working-mode-single-source.md)     | правило ядра                                                   | [migration: working mode](../../packages/core/docs/migration.md#the-working-mode), [content: translations](../../packages/core/docs/content.md#translations), [translation status](../../packages/core/docs/skills.md#the-translation-status) | имена команд `content:*` (теперь `astrum-scena content …`)                                                                                                                                                                          |
| [0013](0013-reference-locale-single-source.md) | правило ядра                                                   | [content: collections](../../packages/core/docs/content.md#collections)                                                                                                                                                                       | `kind` в наборе Tier-1: курсы — своя коллекция, а набор — `coverId`, `publishedAt`, `legacyId`, `courseStatus`, `unlisted`; `slug` не различается по локалям, `check content` требует равенства                                     |
| [0014](0014-image-width-ladder.md)             | механизм — правило ядра, ширины — умолчания                    | [content: image pipeline](../../packages/core/docs/content.md#photos-and-the-image-pipeline)                                                                                                                                                  | команды `images:*` (теперь `astrum-scena images …`) и `pnpm dev:local-images` (в ядре её нет); ассет и размеры знака — значения первого сайта; `galleryCell` тоже берёт всю лестницу (0008)                                         |
| [0015](0015-ci-reuse-policy.md)                | правило ядра для CI сайта; CI самого ядра не пропускает ничего | [tooling: CI](../../packages/core/docs/tooling.md#ci)                                                                                                                                                                                         | перечень пропускаемых проверок: с 0.10.0 в нём и `format:check` с `lint:md`                                                                                                                                                         |
| [0016](0016-core-delivery-channel.md)          | правило ядра                                                   | [versions](../../packages/core/docs/versions.md#versions), [getting started](../../packages/core/docs/getting-started.md#a-new-site-with-astrum-scena-init)                                                                                   | спайк, приватный период и `--dry-run` до 6.9 — история; номер `0.<эпик>.<история>` действовал до `0.8.5`                                                                                                                            |

## Реестр

| #                                              | Решение                                         | Статус   |
| ---------------------------------------------- | ----------------------------------------------- | -------- |
| [0001](0001-astro-as-engine.md)                | Astro как движок                                | accepted |
| [0002](0002-hosting-and-form.md)               | Cloudflare Pages + Telegram-форма               | accepted |
| [0003](0003-shared-core-multisite.md)          | Общее Astro-ядро для трёх сайтов                | accepted |
| [0004](0004-split-deploy-images-r2.md)         | Раздельный деплой: сайт через CI, картинки в R2 | accepted |
| [0005](0005-toolchain-version-pins.md)         | Пины версий тулчейна (TypeScript 6.x)           | accepted |
| [0006](0006-replace-jquery.md)                 | Замена jQuery: native-first + Motion One        | accepted |
| [0007](0007-photo-taxonomy.md)                 | Series, Places и динамические фотосрезы         | accepted |
| [0008](0008-layout-container-widths.md)        | Ширины контейнеров: текст 680, галерея 1440     | accepted |
| [0009](0009-alt-caption-derivation.md)         | Alt генерируется, caption опционален            | accepted |
| [0010](0010-auto-publish-then-enhance.md)      | Auto-publish-then-enhance + gate по образам     | accepted |
| [0011](0011-legacy-corpus-errata.md)           | RU-корпус каноничен и правится через errata     | accepted |
| [0012](0012-working-mode-single-source.md)     | После миграции — единый источник, забор снят    | accepted |
| [0013](0013-reference-locale-single-source.md) | Опорная локаль — единый источник Tier-1 полей   | accepted |
| [0014](0014-image-width-ladder.md)             | Единая лестница ширин изображений               | accepted |
| [0015](0015-ci-reuse-policy.md)                | Reuse прогона PR на `main` по дереву merge      | accepted |
| [0016](0016-core-delivery-channel.md)          | Канал поставки ядра: публичный npm              | accepted |
