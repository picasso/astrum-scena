# BK22. Контраст формы контактов

**Статус:** сделано — выпуск 0.9.2, PR #25, 2026-12-21; спека [`spec-v0-9-2-a11y-and-site-checks.md`](../../_bmad-output/implementation-artifacts/spec-v0-9-2-a11y-and-site-checks.md)

## Зачем

Lighthouse ядра на реальном сайте находит `color-contrast` на странице контактов в тёмной теме;
гейт 0.9.0 валит его как непринятое замечание.

## Что сейчас

Три элемента, все из компонентов ядра (`ui/contact-form.tsx`, `ui/contact-form.css`,
`styles/blocks/note.css`):

- `div.contact-form__masthead > div.note > div.contact-form__subheading-copy > p`;
- ссылка в нём `div.note > div.contact-form__subheading-copy > p > a`;
- кнопка отправки `form.contact-form > div.contact-form__actions > button.contact-form__submit`.

Пары цветов не измерены: причина может быть в токенах темы шаблона, в стилях формы или в фоне
`note`. Демо, по-видимому, этого не показывает.

## Когда вернуться

В выпуске 0.9.2.

## Что сделать и что не входит

Решение владельца (2026-12-21): цвета формы намеренные, общий порог 4.5:1 здесь не применяется. Замеры
по токенам шаблона: текст `note` в тёмной теме 4.21:1, ссылка в нём 4.47:1 (тёмная) и 4.48:1
(светлая), кнопка 3.46:1. Две записи `color-contrast`, принятые 2026-12-20 в
`demo/accepted-findings.yaml`, переносятся в список ядра `packages/core/src/accepted-findings.yaml`,
который получает каждый сайт: форма — компонент ядра. Не входит: менять цвета, токены и CSS формы
и `note`.

## Готово, когда

Lighthouse сайта на шаблоне темы ядра проходит страницу контактов в обеих темах без своих записей;
спека [`spec-v0-9-2-a11y-and-site-checks.md`](../../_bmad-output/implementation-artifacts/spec-v0-9-2-a11y-and-site-checks.md).
