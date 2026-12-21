---
title: '0.9.2 — доступность карточек, футера и формы; проверка public-env; пакет S3 в init'
type: 'bugfix'
created: '2026-12-21'
status: 'done'
baseline_commit: '0e08fae64e9bb8936bb33a9178fd6474b5cc5af2'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/AGENTS.md'
  - '{project-root}/packages/core/docs/versions.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Сайт на ядре 0.9.1 ловит мелкие дефекты, которые CI ядра не видит. Lighthouse находит `image-redundant-alt` в карточках и блоке «недавнее» футера (BK21) и `color-contrast` в форме контактов в тёмной теме (BK22). `public-env` пропускает ключ с пробелом (BK23). Сайт с секретами R2 получает красный `live`, потому что `init` не ставит `@aws-sdk/client-s3` (BK20).

**Approach:** Патч `0.9.2`, где уже созданному сайту ничего не нужно менять, чтобы собраться. Картинка внутри ссылки с видимой подписью становится декоративной, принятые владельцем замечания контраста формы переезжают из списка демо в список ядра, `public-env` отклоняет пробельные символы, `init` кладёт пакет S3 в devDependencies, документация говорит, когда он нужен. В тот же PR входят незакоммиченные ссылки README обоих пакетов на `CHANGELOG.md`.

## Boundaries & Constraints

**Always:**
- Решение владельца (2026-12-21): 0.9.2 содержит только неломающие правки. BK24, BK25 и гейт пакета S3 из BK20 уходят в `0.10.0` (записаны в `deferred-work.md`, `target: backlog`). Раздел `UPGRADING.md` не добавляется.
- Решение владельца (2026-12-21) по BK22: текущие цвета формы контактов — намеренные, порог 4.5:1 здесь не применяется. Две записи `color-contrast` (`.contact-form__subheading-copy p`, `.contact-form__submit`) переносятся без изменений из `demo/accepted-findings.yaml` в `packages/core/src/accepted-findings.yaml`, так что их получает каждый сайт; из демо они удаляются.
- Декоративная картинка получает `alt=""`. Доступное имя ссылки даёт видимая подпись внутри неё. Остальные места `ResponsivePicture` сохраняют `model.alt`.
- `public-env`: значение, пустое после удаления пробелов или содержащее любой пробельный символ (пробел, таб), валит шаг с именем переменной в `::error::`. Пустое значение валит шаг, как и сейчас.
- Пакет S3 в шаблоне `init` объявляется с диапазоном из `peerDependencies` ядра, без дублирования литерала: шаблонный CI всегда передаёт секреты R2, а `live-checks` по умолчанию `true`.
- Тексты пакета на английском, спека на русском. Идентичность (AD-22) соблюдается. Версию поднимает владелец на выпуске, реализация её не бампает.

**Never:**
- Записи в `accepted-findings.yaml` ядра или демо для `image-redundant-alt`.
- Изменение цветов, токенов и CSS формы контактов и `note`.
- Изменение `site.yml` в джобах `live`, `preview` и `deploy`, а также шаги формата и Markdown-линта.
- Перевод `@aws-sdk/client-s3` в `dependencies` ядра или в обязательные пиры.
- BK26–BK29.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Карточка | `card.astro`, обложка внутри `a.card` с заголовком | `img alt=""` | — |
| Футер «недавнее» | фото с `alt`, равным названию | `img.footer-recent__img alt=""`, подпись в ссылке | — |
| Фото вне ссылки с подписью | галерея, страница фото, top-section | `alt` = `model.alt`, как сейчас | — |
| Форма контактов | Lighthouse `/en/contacts/`, тёмная и светлая темы | подзаголовок, ссылка в нём и кнопка приняты записями ядра; демо без своих записей | — |
| `public-env` | `PUBLIC_TURNSTILE_SITE_KEY=   ` | красный шаг | `::error::public-env: <name> has an empty value` |
| `public-env` | `PUBLIC_TURNSTILE_SITE_KEY=0x4 AAA` или с табом | красный шаг | `::error::public-env: <name> has whitespace in its value` |
| `public-env` | корректный ключ | в `GITHUB_ENV` | — |
| `init` | пустой корень | `package.json` с `husky` и `@aws-sdk/client-s3` в devDependencies | — |

</frozen-after-approval>

## Code Map

- `packages/core/src/components/portfolio/responsive-picture.astro` — `alt` берётся из `model.alt` (стр. 33), пропсы: model, loading, fetchpriority, class, imgClass (стр. 8–14). Добавить булев проп `decorative` → `alt=""`.
- `packages/core/src/components/card.astro:53` — обложка внутри `a.card`, заголовок `card__title` в той же ссылке (стр. 70/87). Используется card-grid, card-list и card-masonry.
- `packages/core/src/components/site-footer.astro:178–187` — `a.footer-recent__link` с картинкой и `span.footer-recent__title`. `alt` берётся из `resolvePhotoAlt` (стр. 90).
- Прочие места (`top-section`, `gallery-item`, `wrap-around`, `photo-item`, `album-intro`, `contacts`, `[photo]`, `ui/hero-slider.tsx:212`): проверить, нет ли подписи внутри той же ссылки. Не трогать, если её нет.
- Тесты компонентов: `packages/core/src/components/cards.test.ts`, `site-footer.test.ts` (Astro container). Добавить проверку `alt=""` при непустом `model.alt`.
- `demo/accepted-findings.yaml` — две записи формы (коммит `ed4b0a1`); после переноса в демо записей не остаётся (решить: файл удалить или оставить с пустым списком — что примет схема `accepted-findings.ts`). `packages/core/src/accepted-findings.yaml` — список ядра (4 записи), добавить две в том же формате с причиной на английском. Сопоставление селектора — `selectorMatches` в `packages/core/src/lib/accepted-findings.ts` (составные части по порядку в пути узла Lighthouse); тесты `accepted-findings.test.ts` (стр. 118 уже использует `.contact-form__submit`). Ссылка `div.note > div.contact-form__subheading-copy > p > a` должна совпасть с `.contact-form__subheading-copy p`. Документация списка — `packages/core/docs/tooling.md:357`.
- `.github/workflows/site.yml:142–163` — цикл `public-env`. Проверка значения `-z "$value"` на стр. 157.
- `scripts/ci-workflows.test.ts` — `runScript` (63–82) исполняет настоящий `run:`. Тест пустого значения на 261–265 — образец для новых.
- `packages/core/src/cli/commands/init.ts:169–203,240` — манифест сайта, сейчас `devDependencies: { husky }`. Тесты `init.test.ts:137–152` (`toEqual` на весь `package.json`), `392–412`.
- Документация: `packages/core/docs/getting-started.md:165–174`, `infrastructure.md:107–112`, `content.md:112–114`.
- `CHANGELOG.md` `[Unreleased]` — уже содержит запись про ссылки README. Добавить Fixed-записи.

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/src/components/portfolio/responsive-picture.astro` -- проп `decorative` -- пустой `alt` без пересборки модели.
- [x] `packages/core/src/components/card.astro`, `site-footer.astro` -- `decorative` у картинки в ссылке с подписью; проверить остальные места из Code Map -- BK21.
- [x] `packages/core/src/components/cards.test.ts`, `site-footer.test.ts` -- `img` в ссылке имеет `alt=""` при непустом `model.alt`, а `alt` вне таких ссылок сохраняется -- охрана регрессии.
- [x] `packages/core/src/accepted-findings.yaml`, `demo/accepted-findings.yaml` -- перенести две записи формы в список ядра -- BK22, решение владельца.
- [x] `packages/core/src/lib/accepted-findings.test.ts` -- список ядра принимает узлы подзаголовка, ссылки в нём и кнопки (селекторы из BK22), а соседний узел формы не принимает -- охрана переноса.
- [x] `.github/workflows/site.yml` -- отклонять пробельное значение как пустое, значение с пробельным символом — отдельной ошибкой; описание входа `public-env` -- BK23.
- [x] `scripts/ci-workflows.test.ts` -- тесты: значение из пробелов, пробел внутри, таб, корректное значение проходит.
- [x] `packages/core/src/cli/commands/init.ts`, `init.test.ts` -- devDependency `@aws-sdk/client-s3` с диапазоном из `peerDependencies` ядра -- BK20 для новых сайтов.
- [x] `packages/core/docs/getting-started.md`, `infrastructure.md` -- `init` ставит пакет; уже созданный сайт с бакетом ставит его сам -- BK20.
- [x] `CHANGELOG.md` -- Fixed-записи под `[Unreleased]`; `docs/backlog/README.md` и файлы BK20–BK23 (BK22 переписан под решение владельца) -- статус и ссылка на спеку.

**Acceptance Criteria:**
- [x] Отрисованные карточка и блок «недавнее» футера не содержат `img` с непустым `alt` внутри ссылки, у которой есть видимая подпись; тесты компонентов это проверяют.
- [x] `public-env` с пробельным значением или с пробельным символом внутри валит шаг с именем переменной; корректное значение проходит; тесты в `scripts/ci-workflows.test.ts`.
- [x] `astrum-scena init` пишет `@aws-sdk/client-s3` в devDependencies с диапазоном пира ядра; `init.test.ts` это проверяет.
- [x] Список ядра содержит обе записи формы, демо их не содержит; Lighthouse демо `/en/contacts/` проходит в обеих темах.
- [x] Getting-started и infrastructure описывают пакет S3 для сайта с бакетом.
- [x] `pnpm check` и `pnpm build` зелёные; `check:api-breaking` ждёт новой версии ядра (её ставит владелец).

## Implementation Notes

- `demo/accepted-findings.yaml` удалён: отсутствующий файл сайта — пустой список (`mergeAcceptedFindings`), `check accepted-findings` демо видит 6 записей ядра.
- Astro отрисовывает пустой атрибут без значения (`alt`, не `alt=""`); тесты проверяют `\salt[\s>]` у `img`. Прочие места `ResponsivePicture` (top-section, gallery-item, wrap-around, photo-item, album-intro, contacts, `[photo]`, hero-slider) подписи внутри ссылки не имеют — не тронуты; `alt` модели по умолчанию держит тест `ResponsivePicture` в `portfolio/components.test.ts`.
- `mergeManifest` получает словарь devDependencies третьим аргументом; `siteDevDependencies(core)` берёт диапазон `@aws-sdk/client-s3` из `peerDependencies` ядра и падает, если пира нет.
- Бэклог: статус «в работе» добавлен в легенду README; BK20–BK23 ссылаются на спеку; строки BK24/BK25 переведены на `0.10.0` по решению владельца.

- После PR #25 (2026-12-21): unit-тест блока «недавнее» в `site-footer.test.ts` упал в CI (`expected 0 to be greater than 0`). Под vitest в CI коллекции `albums` и `photos` пусты, а локально тест проходил на данных прошлой сборки демо, так что в чистом окружении он ничего не проверял. По решению владельца проверка перенесена в e2e (`e2e/footer-promo.spec.ts`) на настоящую сборку демо, unit-тест удалён. E2e локально не запускался: его прогоняет CI.

## Spec Change Log

## Review Triage Log

Слои ревью: Blind Hunter, Edge Case Hunter и Verification Gap — Cursor `gpt-5.6-sol-medium` (в Codex закончились кредиты рабочего пространства).

| # | Слой | Находка | Вердикт | Основание / маршрут |
|---|------|---------|---------|---------------------|
| 1 | blind, edge | `card.astro` делает обложку декоративной, даже когда `model.alt` содержит описание, которого нет в заголовке | false | Intent (Approach) и Always: «картинка внутри ссылки с видимой подписью становится декоративной… `alt=""`»; это техника WCAG H2 для картинки и текста в одной ссылке. Условие `alt === title` intent не выбирал. |
| 2 | blind, edge | `site-footer.astro` теряет описание из `resolvePhotoAlt` | false | То же основание, что у №1: frozen Approach и Always. |
| 3 | blind | тест карточки фиксирует удаление описательного `alt` вместо случая `alt === title` | false | Ожидаемое поведение по frozen Always — пустой `alt` при любом `model.alt`; строка I/O «Карточка» требует `img alt=""` без условия. |
| 4 | blind | тест футера не доказывает, что у модели был непустой `alt` | false | Регрессия показана: Verification, строка `site-footer.test.ts` — без `decorative` тест красный, потому что `resolvePhotoAlt` всегда отдаёт хотя бы название (`lib/portfolio/locale.ts:26`). |
| 5 | blind | BK21 «Готово, когда» всё ещё требует фото в демо | low | patch: «Готово» переписан на тесты компонентов. |
| 6 | blind | список ядра снимает контраст формы для любой темы сайта | false | Always: решение владельца 2026-12-21 — записи переносятся в список ядра, чтобы их получал каждый сайт. |
| 7 | blind | BK22 озаглавлен «тёмная тема», а записи действуют в обеих темах | low | patch: заголовок без темы. |
| 8 | blind | `init` ставит S3 любому сайту, вопреки «если настроен R2» в BK20 | low | Поведение задано Always спеки; расходится только текст BK20 → patch бэклог-файла. |
| 9 | blind | «Готово» в BK20 требует гейт и `UPGRADING.md`, ушедшие в 0.10.0 | low | patch вместе с №8. |
| 10 | blind | отложенный гейт S3 не определён: локальный `check` не видит вход `live-checks` | medium | Касается записи `deferred-work.md` этого запуска для 0.10.0 → patch: в evidence записи дописано, что гейту нужен признак бакета на уровне сайта. |
| 11 | blind | BK25 всё ещё спрашивает про `src/content` | low | patch: вопрос заменён решением владельца. |
| 12 | blind | в BK28 у замеров нет маршрута, команды и базы сжатия | false | Never спеки исключает BK26–BK29; BK28 — файл владельца, эта спека его не меняет. |
| 13 | vgap | тест карточки не проверяет, что картинка и заголовок в одной `<a>` | medium | patch: тест извлекает якорь карточки и проверяет оба элемента в нём. |
| 14 | vgap | нет теста на значение `public-env` из одних табов | low | patch: тест пустого значения параметризован пробелами и табом. |

## Verification

**Commands:**
- `pnpm check` -- expected: зелёный.
- `pnpm build` -- expected: зелёный.
- Lighthouse демо (`astrum-scena lighthouse` по `demo/lighthouse.yaml`, шард с `/en/contacts/`) -- expected: зелёный, записи формы срабатывают из списка ядра, предупреждений о несработавших записях нет.

**Проверки, которые доказывают изменение:** для каждого нового или изменённого теста запиши сюда регрессию, которую он ловит (конкретная поломка кода продукта, от которой он краснеет), и положительный контроль (наблюдение, что тест действительно дошёл до проверяемого: `img` отрисован, узел Lighthouse сопоставлен, `GITHUB_ENV` получил строку). Каждую регрессию покажи один раз: внеси поломку, запусти тест, увидь падение по названной причине, верни ровно эту правку; запиши команду и наблюдённое падение. Коммитов не делать.

**Записи прогонов (2026-12-21):**

| Тест | Регрессия (внесена и возвращена) | Наблюдённое падение | Положительный контроль |
|---|---|---|---|
| `cards.test.ts` › renders the cover as decorative in every presentation | удалён `decorative` в `card.astro` | `expected '<a href=…' to match /<img [^>]*\salt[\s>]/` | `img.card__img` отрисован, `media.alt === 'Alt text'`, заголовок в ссылке |
| `e2e/footer-promo.spec.ts` › names each link by its title and leaves the thumbnail decorative (заменил unit-тест футера) | удалён `decorative` в `site-footer.astro` | `img.footer-recent__img` получает непустой `alt`, `toHaveAttribute('alt', '')` красный | ссылок > 0 на настоящей сборке демо, у каждой непустая подпись и доступное имя, равное ей. Регрессия локально не показана: по решению владельца e2e проверяет CI |
| `accepted-findings.test.ts` › the core list (dark, light) | `src/accepted-findings.yaml` возвращён к HEAD | `div.note > div.contact-form__subheading-copy > p: expected undefined to be 'src/accepted-findings.yaml'` | узлы подзаголовка, ссылки, кнопки сопоставлены с файлом ядра; label и `note__icon` — нет |
| `ci-workflows.test.ts` › fails on a value of spaces | проверка пустоты возвращена к `-z "$value"` | `expected '::error::…' to contain '… has an empty value'` (сработала ошибка пробела) | `status 1`, `GITHUB_ENV` пуст; корректный ключ пишет `NAME=key-1` |
| `ci-workflows.test.ts` › fails on a value with a space inside / a tab inside / a trailing space | удалён блок `*[[:space:]]*` | `expected +0 to be 1` в трёх тестах | то же |
| `init.test.ts` › init skeleton, mergeManifest (4 теста) | `siteDevDependencies` вернул только husky | `expected { husky: '^9.1.7' } to deeply equal { husky, …(1) }` и `toEqual` на весь `package.json` | `package.json` скелета содержит оба пакета, диапазон равен пиру ядра |

Команды: `pnpm vitest run <файл>` из корня. `pnpm build` — зелёный. `pnpm check` — все группы зелёные, кроме `test`: 5–13 таймаутов (`Test timed out in 5000ms` / `Hook timed out in 10000ms`) в `index.test.ts`, `activate.test.ts`, `content-commands.test.ts`, `factcheck-commands.test.ts` при load average 10–15 — открытая запись `deferred-work.md` о таймаутах под нагрузкой; эти четыре файла отдельно — 139 тестов зелёные. Lighthouse демо, шард 2 (`/ru/`, `/en/contacts/`): exit 0, `accepted-findings.json` — сработали `src/accepted-findings.yaml#4` и `#5` (форма) вместе с `#0`, `#3`.
