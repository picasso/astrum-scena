# BK25. Проверка форматирования и Markdown в CI сайта

**Статус:** в работе — спека [`spec-v0-10-0-strict-site-checks.md`](../../_bmad-output/implementation-artifacts/spec-v0-10-0-strict-site-checks.md)

## Зачем

Тонкий сайт проверяется слабее, чем до перехода на ядро: прежний CI сайта гонял `format:check`
(Prettier) и `lint:md`, а `site.yml` ядра этих шагов не имеет. У сайта есть свои CSS, YAML, TOML,
workflow и документация.

## Что сейчас

Шаги `gates`: lint, typecheck, `astrum-scena check`, леджер, build, `dist check`. Prettier сайт
получает как пир ядра, но скрипта и шага нет; Markdown-линта нет совсем.

## Когда вернуться

В выпуске 0.10.0: ломающий, решение владельца 2026-12-21 при разборе 0.9.2
(`deferred-work.md`, `target: backlog`).

## Что сделать и что не входит

Шаг формата и Markdown-линта в `gates` (или гейт `astrum-scena check`) с конфигами пресета ядра,
скрипты в шаблоне `init` и шаг в `UPGRADING.md`. Контент `src/content` не проверяется (решение
владельца 2026-12-21, `deferred-work.md`). Не входит: свои копии джобов в сайте.

## Готово, когда

Неотформатированный файл сайта или битый Markdown валит `gates`; сайт по `init` проходит без
ручной настройки.
