---
title: 'Видимая тень баннера и проверка «тема ядра без изменений»'
type: 'feature'
created: '2026-12-23'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Inset-тень баннера (`topSection.shadow`) закрыта картинкой и не видна (BK18). Сайт, который берёт тему ядра без своих значений, не узнаёт, что его копия отстала от шаблона установленного ядра (BK27).

**Approach:** Тень рисуется слоем поверх картинки. Опция `theme.matchCore` (по умолчанию выключена) включает гейт `check theme`, который называет расходящиеся с шаблоном токены, а команда `theme sync` переписывает тему из шаблона; без опции поведение прежнее. Слияние своих значений сайта с шаблоном не входит.

</frozen-after-approval>

## Implementation Notes

- Тень: `box-shadow` перенесена с `.top-section__bg` на его `::after`; описание `topSection.shadow` в схеме говорило про тень заголовка и исправлено. Проверено на демо в dev-сервере: `::after` даёт `inset 0 0 3px`.
- `theme.matchCore` необязательный, без значения по умолчанию: с дефолтом каждый сайт был бы обязан перегенерировать `site.lock.yaml`.
- Сравнение с шаблоном побайтное (кроме CRLF); в сообщении — разошедшиеся токены по блокам. Шаблон не объявляет `--color-dimension-*`, поэтому сайту с измерениями опция не подходит.
- Тесты `check-theme.test.ts` краснеют при сломанном сравнении (`own === template` заменён на `true`: 2 из 5 упали).
- `pnpm check` (4089 тестов) и `pnpm build` прошли. Визуальные эталоны не переснимались, e2e не запускался.
- Ревью Codex не состоялось: `codex exec` вышел с кодом 1 без находок (лимит).
- Коммита нет (оставлено пользователю).
- Решение владельца 2026-12-23: настройку `album.justified.tolerance` удалить (BK19), релиз — 0.11.0. Удалены ключ схемы и `resolveJustifiedRows`; раздел в `UPGRADING.md`, записи в `CHANGELOG.md`, ADR-0008.
- После ревью: тень перенесена на `.top-section::after` (параллакс уводил верх `.top-section__bg` за край секции); `theme sync` отказывает при устаревшем lock; `check theme` и `theme sync` отказывают сайту с измерениями. `pnpm check` (4080 тестов) и `pnpm build` прошли.
- Тень выбрана, BK18 закрыт; 42 эталона переписаны в Docker (888 passed), меняются только строки баннера. Версия не поднималась.

## Review Triage Log

Слой Blind Hunter: Codex уперся в лимит, прогнан на Cursor `gpt-6.2-sol-medium`.

- medium, patch: `theme sync` читал устаревший lock и мог затереть возвращённую себе тему.
- medium, patch: сайт с измерениями получал от `theme sync` тему, с которой не собирается.
- medium, patch: тень на параллакс-обёртке срезалась сверху.
- low, patch: при неразбираемом CSS `check theme` не называл `theme sync`.
- low, patch: пример в `UPGRADING.md` вводил `targetRowHeight: 240` вместо умолчания 160.
- low, patch: записи BK19 и BK27 в `deferred-work.md` устарели.
- low, reject: общее имя `theme.css.tmp` — два одновременных `theme sync` одного сайта единственный владелец не запускает; так же пишет `layout-tokens`.
- low, reject: «no token differs» при `!important` или пробелах в кавычках — гейт всё равно красный, шаблон таких значений не имеет.
- low, reject: тест упакованного сайта с опцией — гейт сравнивает байты файла, синтетический шаблон проходит тот же путь.
- false: `JustifiedRow` и `JustifiedCell` использует `lib/blocks/gallery/geometry.ts`; `flattenJustifiedOrder` реэкспортирован там же и проверяется `geometry.test.ts`.
- false: эталоны и версия — не дефект изменения: эталоны ждут решения о виде тени, версия поднимается при выпуске (`pnpm check:api-breaking` требует это до PR).
- Решение владельца 2026-12-23: тень 70 px, `--color-shade` на 85% (сравнил варианты временными кнопками на dev-сервере; кнопки удалены).
