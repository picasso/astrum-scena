---
title: 'Руководство по инфраструктуре сайта'
type: 'feature'
created: '2026-12-10'
status: 'done'
route: 'dispatch'
baseline_commit: 'bb4077515c5c5607da91a53463c9f8c7d737a01a'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Что сайт должен завести вне репозитория — проект Cloudflare Pages, бакет R2 с токенами,
медиа-домен, Turnstile и секреты формы — и в каком порядке идут два деплоя, нигде не собрано: куски
разбросаны по `tooling.md` (CI), `contact-form.md`, `content.md` и справочнику переменных, а
`wrangler.toml`, медиа-домен и порядок «сначала картинки, потом push» не описаны вовсе (story 7.1,
критерий 6).

**Approach:** Новое руководство `packages/core/docs/infrastructure.md` (английский): что завести, с
какими настройками, где лежит каждое значение (GitHub secret / variable, секрет Pages, `.env` сайта,
`site.yaml`) и порядок раздельного деплоя по ADR-0004; существующие руководства ссылаются на него, а
не повторяют. Тест сверяет, что руководство называет каждый секрет workflow сайта и каждую
переменную окружения ядра.

## Boundaries & Constraints

**Always:**
- Руководство на английском, примеры — на демо (имя проекта, `site.yaml`, обёртки `functions/`);
  чего у демо нет (бакет, медиа-домен), показано на `example.com`; ничего не называет эталонный сайт
  (AD-22).
- По AD-15 у каждого сайта свои проект хостинга, бакет, медиа-домен и секреты; ядро знает только
  имена переменных и ключи конфига.
- Разделение полномочий ADR-0004/AD-14: запись в R2 — только с локальной машины токеном на запись;
  в CI — read-only токен для `images check-live` и токен деплоя Pages.
- Таблица «значение → где хранится → кто читает» покрывает все `R2_IMAGES_*`, `CLOUDFLARE_*`,
  `PUBLIC_TURNSTILE_SITE_KEY` (GitHub variable через `public-env`, не дашборд Pages — ADR-0004 S11),
  секреты формы (секреты Pages), `IMAGES_*_ROOT` (`.env`).
- Медиа-домен: `images.publicOrigin` против `images.publicPath`, CSP `img-src` берёт origin сам,
  `images check-live` требует от домена тип содержимого и `immutable`, которые ставит `images sync`.
- Порядок деплоя альбома: `images build` → `check-derivatives` → `images sync` → `check-live
  --release` → `images activate` → push; CI не пускает деплой при отсутствующем в бакете объекте.
- Повторяющиеся факты (`deploy`-джоб, обёртки формы, команды бакета) остаются в своих руководствах;
  инфраструктурное ссылается на их якоря.

**Never:**
- Не меняет поведение ядра, workflow, шаблоны `init` и демо.
- Не описывает пошаговые клики дашборда Cloudflare — только что должно существовать и с какими
  настройками, плюс команды Wrangler, где они есть.
- Не выпускает ядро: `0.7.1` — после последней части 7.1.

**Решения владельца (2026-12-10):**
- `wrangler.toml` — только пример в руководстве (имя проекта демо); `init` и демо его не получают,
  сайт создаёт файл сам при включении `deploy: true`.
- Ресурсы, у которых есть команда Wrangler (проект Pages, бакет, домен бакета, секреты Pages), —
  командой, сверенной с `wrangler --help` установленной версии; токены R2 и виджет Turnstile —
  списком настроек дашборда.

</frozen-after-approval>

## Code Map

- `packages/core/docs/README.md` -- оглавление: строка руководства между Contact form и Upgrading.
- `packages/core/docs/tooling.md` (раздел `## CI`, 118–179) -- workflow, `deploy`, `live`, секреты;
  сюда ссылка на руководство, текст не дублировать.
- `packages/core/docs/contact-form.md` -- обёртки и `ContactEnv`; ссылка на руководство о том, где
  заводить секреты и виджет.
- `packages/core/docs/content.md` (`## Photos and the image pipeline`, 92–) -- команды бакета;
  ссылка на руководство.
- `packages/core/docs/getting-started.md` (`## Next`) -- ссылка.
- `packages/core/docs/reference/env.md` -- сгенерирован (`pnpm docs:reference`), не править; якоря
  переменных для ссылок.
- `packages/core/docs/reference/site-yaml.md` -- якоря `images-publicorigin`, `images-publicpath`.
- `.github/workflows/site.yml` -- секреты и входы workflow (источник истины для теста).
- `packages/core/src/consumer-env.ts` -- `CONSUMER_ENV` (`scope: 'public'` — что сайт задаёт).
- `packages/core/src/lib/security-headers.ts:139-145` -- `img-src` с origin изображений,
  `script-src`/`frame-src` с Turnstile.
- `packages/core/src/cli/images/r2-client.ts:11` `IMMUTABLE_CACHE_CONTROL`;
  `public-domain-check.ts` -- что `check-live` требует от медиа-домена.
- `packages/core/templates/site/.env.example`, `.github/workflows/ci.yml` -- что даёт `init`.
- `docs/adr/0004-split-deploy-images-r2.md`, `0002-hosting-and-form.md` -- источник решений
  (русский, не поставляется; в руководство — пересказ, без ссылок на `docs/adr`).
- `scripts/contact-readme.test.ts` -- образец теста руководства (читает md и `CONSUMER_ENV`).
- `scripts/check-api-docs.ts` -- уже проверяет относительные ссылки и якоря `packages/core/docs/`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/core/docs/infrastructure.md` -- руководство: обзор двух треков; проект Pages и
  `wrangler.toml`; бакет R2, два токена и `.env`; медиа-домен и `site.yaml`; форма и Turnstile;
  секреты и переменные CI; порядок деплоя альбома; таблица значений.
- [x] `packages/core/docs/README.md`, `tooling.md`, `contact-form.md`, `content.md`,
  `getting-started.md` -- ссылки на руководство.
- [x] `scripts/infrastructure-guide.test.ts` -- руководство называет каждый секрет `site.yml` и
  каждое имя `CONSUMER_ENV` со `scope: 'public'`, а его пример `ci.yml` совпадает по секретам с
  `site.yml`.
- [x] `CHANGELOG.md` (`[Unreleased]`) -- руководство по инфраструктуре.

**Acceptance Criteria:**
- [x] Руководство описывает проект хостинга, бакет R2, медиа-домен, секреты формы и Turnstile и
  раздельный деплой изображений с порядком шагов; каждое значение имеет место хранения.
- [x] Удаление из руководства любого секрета `site.yml` или публичной переменной ядра роняет тест
  с этим именем.
- [x] `pnpm check` (включая `check:api-docs`, `lint:md`, `check:identity`) и `pnpm build` зелёные.

## Implementation Notes

- Команды Wrangler сверены с `wrangler --help` установленной в демо версии 4.166.0; права токенов
  (Pages: Edit, Object Read & Write / Object Read only), режим Turnstile Managed и «секрет Pages
  доходит до Functions со следующим деплоем» — по документации Cloudflare, кодом не проверяемы.
- Пример `ci.yml` повторяет пример `tooling.md`: тест держит секреты руководства равными `site.yml`,
  копия в `tooling.md` тестом не связана.
- Утверждения о коде сверены при приёмке: отказ команд бакета при `publicPath` (`bucket.ts:58`),
  гейт `images-public-config`, путь `.cache/images/releases/`, origin демо.

## Review Triage Log

Проход 1 (Codex: blind B, edge-case E, verification-gap V). Маршруты: P — patch, R — отклонено.

| # | Находка | Вердикт | Обоснование | Маршрут |
|---|---------|---------|-------------|---------|
| B1 | `images public-init` после правки `site.yaml` пишет старый origin | medium | `images-public-init.ts` → `loadImageConfig` → `loadSiteSection` читает lock (`config/loader.ts:30-34`); руководство не называет `config resolve` | P |
| B2/E8 | у сайта с `publicPath` нет процедуры для деривативов | low | `process-images/SKILL.md` фаза 5 описывает копирование в `public/<publicPath>/`; руководство его не называет | P |
| B3/E2 | нет `@aws-sdk/client-s3` в настройке бакета | medium | команды бакета без него падают (`content.md`, опциональный peer); шаги руководства его не ставят | P |
| B4/E13/V-o1 | «никогда не попадёт в production» неверно без live-проверки | medium | `site.yml` deploy принимает `needs.live.result == 'skipped'`, а `live` без секрета выходит успехом | P |
| B5 | нет правила rate limit на `/api/contact` | medium | чек-лист деплоя (deferred-work-history, 5.11d) называет его настройкой вне репо; руководство молчит | P |
| B6 | Telegram доставляет только после старта бота | low | без этого форма отвечает ошибкой при верных секретах; правка — одно предложение | P |
| B7/E5 | `TURNSTILE_EXPECTED_ACTION` без связи с виджетом | low | форма ядра шлёт `contact` (`ui/contact-form.tsx:154`); другое значение ломает проверку | P |
| B8/E6/E9 | «скиллы следуют этому порядку» неверно; публикация альбома не названа | medium | `process-images` фаза 7 запускает `check-live` после активации; `/add-album` оставляет черновики | P |
| B9/E4 | длина HEAD сверяется только при наличии заголовка | low | `public-domain-check.ts:48` `contentLength !== null` | P |
| B10 | `prune` сравнивает не со всеми релизами | low | считает только активный дескриптор и `--release`; объекты отката попадают в отчёт | P |
| B11/E12/V1 | тест примера `ci.yml` сверяет только ключи секретов | medium | подтверждено слоем V: пустое значение секрета проходит тест | P |
| B12/V2 | тест не видит удаления `public-env` из примера | medium | подтверждено слоем V: имя остаётся в прозе и таблице | P |
| B13 | удаление таблицы «где лежит значение» проходит тест | low | имена ищутся по всему файлу; правка — искать в разделе таблицы | P |
| E1 | Wrangler отдаёт создание проекта Workers | false | `wrangler pages project create --help` (4.166.0) — только создание Pages-проекта, ветки делегирования нет | R |
| E3 | голые `astrum-scena` в командах | low | остальные команды руководства — `pnpm exec`; правка — единообразие | P |
| E7 | повтор id релиза между проверкой и активацией | low | руководство не предлагает пересборку с тем же id; редкий сценарий, правка — новая инструкция без проверенного поведения `images build` | R |
| E11 | имя без подчёркивания не находится регэкспом | low | закрывается правкой B13 (точное включение вместо регэкспа) | P |
| E14 | пример `ci.yml` дублирует `tooling.md` | medium | обе копии в поставке, тест связывал только одну; правка — тест сверяет обе | P |

## Verification

**Commands:**
- `pnpm vitest run scripts/infrastructure-guide.test.ts` -- зелёный; регрессия: убрать из
  руководства `R2_IMAGES_BUCKET` — красный с этим именем; положительный контроль: тест находит
  непустой список секретов в `site.yml` и публичных имён в `CONSUMER_ENV`.
- `pnpm check`, `pnpm build` -- зелёные.

**Прогон реализации** (2026-12-10): `pnpm check` — зелёный, 229 файлов, 2994 теста; `pnpm build` —
зелёный. Регрессия: `R2_IMAGES_BUCKET` переименован в руководстве — 3 теста красные с этим именем,
правка откатана. Положительный контроль — тест «reads a non-empty list».

**Прогон после правок ревью** (2026-12-10): `pnpm check` — зелёный, 229 файлов, 2997 тестов,
`check:api-docs OK`; `pnpm build` — зелёный (124 страницы). Регрессии новых проверок теста
(удалена таблица значений, имя убрано только из таблицы, изменено значение секрета и строка
`public-env` в примере руководства и в примере `tooling.md`) продемонстрированы реализатором,
правки откатаны.
