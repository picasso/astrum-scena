# Документация репо ядра

Рабочие документы ядра Astrum Scena: решения и их причины, контракты блоков, бэклог и ранбук выпуска.
Ядро выросло из переезда первого фотосайта с WordPress на Astro, поэтому ранние документы говорят о
«сайте» и о путях прежнего репо.

Правила для сайта на ядре — не здесь, а в документации пакета
([`packages/core/docs`](../packages/core/docs/README.md)); какое решение где записано, показывает
[карта ADR](adr/README.md#карта-где-правило-сейчас).

## Индекс документов

| Документ                                                           | Назначение                                                 |
| ------------------------------------------------------------------ | ---------------------------------------------------------- |
| [02-conventions-and-toolchain.md](02-conventions-and-toolchain.md) | Конвенции, тулчейн, языковое правило, процесс              |
| [04-astro-primer.md](04-astro-primer.md)                           | Вводный курс: что такое Astro (для знающих Next/React)     |
| [07-taxonomy.md](07-taxonomy.md)                                   | S7: категории, альбомы, признаки и динамические срезы      |
| [08-content-model.md](08-content-model.md)                         | S8: коллекции, схемы, связи и безопасный fixture-import    |
| [adr/](adr/README.md)                                              | Журнал архитектурных решений (ADR)                         |
| [backlog/](backlog/README.md)                                      | Отложенные задачи: один файл `bkNN-<slug>.md` на задачу    |
| [blocks/](blocks/README.md)                                        | Контракты контентных блоков для статей и страниц           |
| [more-documents.md](more-documents.md)                             | Автоматическая навигация по связанным материалам           |
| [publication.md](publication.md)                                   | Ранбук владельца: открытие репо ядра и первый выпуск в npm |
| [design/astrum-scena/](design/astrum-scena/README.md)              | Утверждённое имя ядра, знак Astrum Scena и файлы иконок    |

Документы сайта — бриф, аудит, архитектура и роадмап миграции S0–S14, RUNBOOK, `migration/`, `plans/`,
`reference/`, legacy-аудиты и CSS-бюджет из `design/` — в репо сайта.

## Статус

Ядро живёт в своём репо и выпускается npm-пакетами `@picasso-ai/astrum-scena` и
`@picasso-ai/astrum-scena-migrate-wp` ([ADR-0016](adr/0016-core-delivery-channel.md)); что вошло в
каждый выпуск — в [`CHANGELOG.md`](../CHANGELOG.md). Каждый сайт — отдельный репо, который ставит ядро
закреплённой версией. Отложенное — в [backlog](backlog/README.md).

## Ключевые решения (зафиксированы)

- **Движок:** Astro (статическая генерация) — [ADR-0001](adr/0001-astro-as-engine.md)
- **Тулчейн/процесс:** адаптирован с других проектов владельца — [02-conventions](02-conventions-and-toolchain.md)
- **Viewer:** PhotoSwipe v5 (перенос с текущего v4)
- **Хостинг + форма:** Cloudflare Pages + Telegram-бот через Pages Function + Turnstile — [ADR-0002](adr/0002-hosting-and-form.md)
- **Деплой:** два трека — сайт (GitHub→CI→Pages), картинки (локаль→R2); мостик `src/generated/images-release.json` со встроенным manifest v3, гейт целостности — [ADR-0004](adr/0004-split-deploy-images-r2.md), [ADR-0014](adr/0014-image-width-ladder.md)
- **Мультисайт:** общее ядро в npm и пакет миграции migrate-wp, каждый сайт в своём репо — [ADR-0003](adr/0003-shared-core-multisite.md), [ADR-0016](adr/0016-core-delivery-channel.md)
- **Хранилища:** мастера на pCloud (не в git), деривативы в R2, код+метаданные в git — [ADR-0004](adr/0004-split-deploy-images-r2.md)
- **Водяной знак:** автоматически через свой `sharp`-пайплайн; мастера остаются чистыми
- **Тулчейн:** TypeScript пиннут на 6.x — [ADR-0005](adr/0005-toolchain-version-pins.md)
- **Интерактив:** без jQuery — native-first (CSS/IntersectionObserver/WAAPI), затем малый остров — [ADR-0006](adr/0006-replace-jquery.md)
- **Таксономия:** Portfolio → Series/Places; Recent и Favorites — динамические срезы — [ADR-0007](adr/0007-photo-taxonomy.md)
- **Комментарии:** нет
- **Двуязычность контента:** встроенный i18n Astro (`/en`, `/ru`) вместо двух поддоменов
- **Язык:** доки — русский; код/коммиты/git — английский
