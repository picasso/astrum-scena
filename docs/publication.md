# Публикация ядра: ранбук владельца

Порядок открытия ядра (история 6.9, [ADR-0016](adr/0016-core-delivery-channel.md)): публичный репо
`astrum-scena` создаётся из одного orphan-коммита итогового дерева рабочего `astrum-scena-zero`,
первая версия пакета публикуется в npm вручную с 2FA, затем настраивается trusted publisher, и
только после этого релизный workflow публикует без `--dry-run`. Все шаги ниже выполняет владелец;
код репо их не делает и ничего не пушит.

Обозначения в командах: `$ZERO` — локальный клон `astrum-scena-zero`, `$PUBLIC` — новый пустой
каталог для публичного репо. Аккаунт владельца на GitHub — `picasso`. Первая npm-версия ядра —
`0.6.9`, первый тег публичного репо — `v1.6.9` (версия репо истории 6.9).

## 1. Итоговое дерево в `main` рабочего репо

Владелец, в `$ZERO`:

1. Цели 1–3 истории 6.9 смержены в `main`, CI на `main` зелёный.
2. Версия репо поднята до `1.6.9` (`/ver`), записи `[Unreleased]` перенесены в раздел `[1.6.9]`.
3. `packages/core/package.json` — `"version": "0.6.9"`; в `UPGRADING.md` переходы эпика 6 собраны в
   раздел `[0.6.9]`, а `[Unreleased]` пуст.

```sh
git switch main && git pull --ff-only
git status --porcelain   # пусто: проверяется только закоммиченное дерево
```

**Проверить:** `git log -1` — коммит выпуска 1.6.9; рабочее дерево чистое.

## 2. Локальные проверки

Владелец, в `$ZERO`, с локальным `.identity-denylist` (или `IDENTITY_DENYLIST` в `.env`) и
запущенным Docker:

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
pnpm demo:packed
pnpm test:e2e:docker
pnpm check:publication-tree
```

`check:publication-tree` клонирует репо во временный каталог (`git clone --no-local`), делает из
`HEAD` единственный orphan-коммит без других ссылок и прогоняет на нём гейт идентичности по списку
владельца и `gitleaks detect` в закреплённом Docker-образе. Отчёт называет только пути, номера
записей списка и правила gitleaks, не сами строки. Без списка или без Docker команда падает с
подсказкой.

**Проверить:** все команды зелёные; `check:publication-tree` напечатал
`check:publication-tree OK — tree <sha дерева>`. Записать `<sha дерева>` — он нужен в шаге 4.

## 3. `CHANGELOG.md` и тексты дерева

Владелец читает глазами то, что станет публичным:

- `CHANGELOG.md`: раздел `[1.6.9]` описывает выпуск; ни одна запись не называет исходный сайт,
  владельца, домены, аккаунты, бакеты или локальные пути (гейт ловит строки из списка, но не смысл).
- `README.md`, `packages/core/README.md`, `UPGRADING.md`, `THIRD_PARTY_NOTICES.md`, `AGENTS.md` —
  то же.

**Проверить:** правок нет; если они понадобились — коммит в `main` и шаги 1–2 заново.

## 4. Orphan-коммит в отдельном клоне

Владелец; рабочий репо не трогается, история `astrum-scena-zero` в публичный репо не попадает:

```sh
git clone --no-local "$ZERO" "$PUBLIC"
cd "$PUBLIC"
git checkout --orphan publication "$(git -C "$ZERO" rev-parse main)"
# публичная идентичность автора и коммитера, например noreply-адрес GitHub
git config user.name "<публичное имя>"
git config user.email "<публичный адрес>"
git commit -m "chore: publish the core repository"
git remote remove origin
git for-each-ref --format='%(refname)' | grep -vx 'refs/heads/publication' | xargs -n1 git update-ref -d
git branch -m publication main
```

Имя и адрес автора и коммитера попадают в метаданные коммита, которые гейты не сканируют, поэтому
они задаются в `$PUBLIC` до `git commit`.

**Проверить:**

```sh
git rev-list --all --count     # 1
git rev-parse HEAD^{tree}      # совпадает с <sha дерева> из шага 2
git for-each-ref               # только refs/heads/main
git log --format='%an <%ae> / %cn <%ce>'   # обе идентичности — публичные
```

## 5. Публичный репо и секрет CI

Владелец, на GitHub:

1. Создать пустой публичный репо `picasso/astrum-scena` без README, лицензии и `.gitignore`
   (`repository` в `packages/core/package.json` уже указывает на него).
2. Settings → Secrets and variables → Actions: секрет `IDENTITY_DENYLIST` со списком владельца,
   как в `astrum-scena-zero` (в свежем репо секретов нет; без него CI падает на `check:identity`).
   Список секрета совпадает с локальным: его отпечаток сверяется с `scripts/identity-denylist.sha256`
   (раздел 13), и расхождение роняет CI с ошибкой «`IDENTITY_DENYLIST` secret is stale».

**Проверить:** репо пустой; секрет виден в списке секретов репо.

## 6. Первый пуш и тег

Владелец, в `$PUBLIC`:

```sh
git remote add origin git@github.com:picasso/astrum-scena.git
git push -u origin main
git tag v1.6.9
git push origin v1.6.9
```

**Проверить:** в репо один коммит и тег `v1.6.9`; workflow CI на `main` зелёный, `Release` прошёл с
`--dry-run` (`publish @picasso-ai/astrum-scena@0.6.9 (dry-run)`).

## 7. Первая публикация в npm вручную с 2FA

Владелец, в `$PUBLIC`, под своим аккаунтом npm с 2FA (`npm whoami`):

```sh
pnpm install --frozen-lockfile
pnpm --filter './packages/*' run --if-present build
pnpm --filter './packages/*' pack --pack-destination "$PWD/.cache/release"
pnpm release --dry-run --pack-dir "$PWD/.cache/release"
npm publish "$PWD"/.cache/release/*-astrum-scena-0.6.9.tgz
```

`npm publish` спросит второй фактор; `publishConfig.access: public` уже в пакете. `pnpm release`
без `--dry-run` здесь не годится: он запускает `npm` без терминала, и запрос 2FA не дойдёт.

**Проверить:** `npm view @picasso-ai/astrum-scena@0.6.9 version` печатает `0.6.9`; на странице пакета
npmjs.com — версия `0.6.9` и ссылка на репо.

## 8. Trusted publisher

Владелец, на npmjs.com, в настройках пакета `@picasso-ai/astrum-scena` (нужна 2FA):

1. Trusted Publisher → GitHub Actions: владелец `picasso`, репо `astrum-scena`, workflow
   `release.yml`, без environment.
2. Включить разрешённое действие «Allow npm publish» (по умолчанию разрешён только
   `npm stage publish`, а workflow публикует прямым `npm publish`).
3. «Publishing access» оставить «require 2FA or granular token with bypass».

**Проверить:** подключение сохранено и висит в статусе «Pending validation» с крайним сроком;
следующая публикация из CI (шаг 10) должна пройти до него.

## 9. Коммит в публичном репо: `--dry-run` снимается с `main`

> Шаг выполнен при открытии репо и сохранён как история. С истории 6.16 шаг `Publish` идёт не по
> `github.ref == 'refs/heads/main'`, а по `workflow_run` после зелёного CI push в `main` (условие
> `github.event_name == 'workflow_run' && github.event.workflow_run.event == 'push' &&
github.event.workflow_run.conclusion == 'success'`); dry-run — на любом другом событии.

Владелец, отдельным PR в `picasso/astrum-scena`, только после шагов 7–8:

- `.github/workflows/release.yml`, шаг `Publish` (`if: github.ref == 'refs/heads/main'`):
  `pnpm release --pack-dir .cache/release` без `--dry-run`; комментарий над шагом о том, что
  `--dry-run` держится до открытия репо, удалить. Шаг `Publish (dry run)` для остальных ссылок не
  меняется.
- `scripts/release.test.ts`: тест `passes a literal --dry-run to every publish step until story 6.9`
  удалить и заменить проверкой «шаг `main` идёт без `--dry-run`, остальные шаги публикации — с ним, и
  других workflow с публикацией нет». Тест `runs the publish with --dry-run whenever the ref is not
main` остаётся.

**Проверить:** CI PR зелёный (`pnpm check` включает `scripts/release.test.ts`); после мержа
`Release` на `main` печатает `skip @picasso-ai/astrum-scena@0.6.9: already published`.

## 10. Первый выпуск из CI и установка без токена

1. Следующий выпуск (подъём `version` ядра в `main`, например выпуск следующей истории) публикуется
   workflow `Release` без токена. **Проверить:** в логе job `release` — `publish …` без `(dry-run)`;
   у версии на npmjs.com есть provenance со ссылкой на коммит публичного репо; trusted publisher больше
   не в «Pending validation».
2. Пробный сайт ставит ядро из npm без токена и без `.npmrc`:

    ```sh
    pnpm add --save-exact @picasso-ai/astrum-scena@0.6.9 astro react react-dom @astrojs/react
    ```

    **Проверить:** установка проходит на машине без входа в npm.

## 11. Архивация `astrum-scena-zero`

Владелец, на GitHub, после шагов 6–9:

1. `astrum-scena-zero` остаётся приватным; Settings → Archive this repository.
2. PR, issues и теги `astrum-scena-zero` в публичный репо не переносятся.
3. Дальнейшая работа — в клоне публичного репо: скопировать в него локальные `.env` и
   `.identity-denylist` (оба в `.gitignore`).
4. Личный конфиг BMAD тоже в `.gitignore` и в клон не попадает: скопировать
   `_bmad/config.user.toml` (язык общения), затем `bmad-sync --apply` восстановит
   `_bmad/custom/*.user.toml`. Без них навыки отвечают по-английски и теряют правила ревью.

**Проверить:** `astrum-scena-zero` помечен как архив и приватный; в публичном репо по-прежнему один
коммит истории до открытия.

## 12. Ruleset `main`

Ruleset включает владелец на GitHub (Settings → Rules → Rulesets → New branch ruleset); код репо его
только описывает. `Release` публикует после зелёного CI на `main`, но проверки только для PR
(`check:api-breaking`, `commit-messages`, `pr-text`) на push в `main` не идут: без ruleset прямой push
доходит до npm мимо них.

Цель — ветка по умолчанию (`main`), enforcement — Active, без bypass-списка. Правила:

- **Restrict deletions** и **Block force pushes** — история `main` не переписывается.
- **Require a pull request before merging** — в `main` попадает только PR; разрешённый способ merge —
  только **Merge commit** (squash и rebase выключены: коммиты истории проверены `commit-msg` и задачей
  `commit-messages` в том виде, в каком лежат в ветке).
- **Require status checks to pass** с флажком **Require branches to be up to date before merging** —
  проверки прошли на ветке, в которую уже влит текущий `main`.

Обязательные проверки — по именам задач, как их показывает GitHub. Проверку можно сделать
обязательной только после того, как она хоть раз отчиталась в PR, поэтому `pr-text` добавляется в
ruleset после своего первого прогона:

| Проверка          | Workflow                  | Что гарантирует                                                    |
| ----------------- | ------------------------- | ------------------------------------------------------------------ |
| `gates`           | `CI` (`ci.yml`)           | `pnpm check`, `pnpm build`, `check:api-breaking` против merge base |
| `demo-site`       | `CI`                      | демо собирается из упакованного ядра                               |
| `demo / gates`    | `CI` → `site.yml`         | демо проходит CI сайта, как сайт на ядре                           |
| `e2e`             | `CI`                      | все шарды e2e и визуальных эталонов в образе Playwright прошли     |
| `commit-messages` | `CI`                      | сообщения всех коммитов PR                                         |
| `pr-text`         | `PR text` (`pr-text.yml`) | заголовок, тело и ветка PR без строк списка identity               |
| `release`         | `Release` (`release.yml`) | пакеты собираются и проходят `npm publish --dry-run`               |

`demo / live` и `demo / deploy` в демо всегда пропущены и в список не входят.

Правка заголовка, описания или базы PR запускает только `pr-text`: `CI` и `Release` не слушают
`edited`, потому что проверенный ими head не изменился. Пропускать их задачи на правке нельзя —
пропущенная задача отчиталась бы ruleset успехом поверх прежнего результата. PR, перенацеленный на
`main`, получает их проверки со следующим push или после reopen.

GitHub сопоставляет проверку с ruleset по имени задачи (у задачи без `name:` — по её ключу в
`jobs:`, у задачи вызванного workflow — `<вызывающая> / <вызванная>`). Переименование или удаление
задачи из таблицы, как и новая задача, которая должна блокировать merge, требует в том же PR правки
этого раздела и ruleset на GitHub: иначе ruleset ждёт проверку, которой больше нет, и PR не мержится,
или новая задача не блокирует.

**Проверить:** в PR со сломанной проверкой кнопка merge неактивна; прямой `git push` в `main`
отклоняется.

## 13. Список identity: PR из форков и отпечаток

**PR из форков.** GitHub не передаёт секреты репо в workflow PR из форка, поэтому
`IDENTITY_DENYLIST` там пуст. Решение владельца (2026-12-01): в CI форка задачи `gates`
(`check:identity`), `commit-messages` и `pr-text` проверяют только шаблоны (чужие домены, 32-значные
hex-ID, локальные пути) и пишут в лог предупреждение, что список не применён, а не падают. Признак
форка — `github.event.pull_request.head.repo.full_name != github.repository`; CI передаёт его
скриптам переменной `IDENTITY_FORK_PR`. Полный список применяют:

- CI на push в `main` после merge: красный CI — `Release` не идёт, ядро не публикуется;
- владелец локально перед merge PR из форка, на ветке форка, со своим списком.

Скрипты, зависимости и хуки ветки форка — чужой код, который получит список владельца. `gh pr checkout`
запустил бы хуки Husky из рабочего дерева форка (например, его `post-checkout`) ещё до просмотра,
поэтому голова PR сначала только скачивается в ветку `pr-<номер>`, без checkout, и владелец читает
изменения:

```sh
n=<номер>
git fetch origin main "+pull/$n/head:pr-$n"
git diff "origin/main...pr-$n" -- scripts package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc .husky
```

Если в диффе нет ничего подозрительного, ветка переключается с выключенными хуками, и проверки идут
цепочкой — первая упавшая останавливает остальные. Метаданные PR приходят одним вызовом `gh pr view`;
пустой заголовок или ветка (вызов не удался) роняют `check:pr-text`, а не проходят. Проверенный коммит
записывается в `sha` и сверяется с `headRefOid` того же вызова: если форк успел запушить новую голову,
цепочка останавливается.

```sh
git -c core.hooksPath=/dev/null checkout "pr-$n" &&
sha="$(git rev-parse HEAD)" &&
pr="$(gh pr view "$n" --json title,body,headRefName,headRefOid)" &&
[ "$(printf '%s' "$pr" | jq -r .headRefOid)" = "$sha" ] &&
pnpm check:identity --require-list &&
node --experimental-strip-types --env-file-if-exists=.env scripts/check-commit-msg.ts --range "origin/main..$sha" &&
PR_TITLE="$(printf '%s' "$pr" | jq -r .title)" \
PR_BODY="$(printf '%s' "$pr" | jq -r '.body // ""')" \
PR_BRANCH="$(printf '%s' "$pr" | jq -r .headRefName)" \
pnpm check:pr-text &&
echo "checked $sha"
```

Merge — только проверенного коммита: GitHub откажет, если голова PR с тех пор сменилась.

```sh
gh pr merge "$n" --merge --match-head-commit "$sha"
```

В CI `check-pr-text` читает те же поля из события `pull_request` (`GITHUB_EVENT_PATH`): runner печатает
`env` шага в лог, поэтому текст PR туда не передаётся; `PR_*` нужны только для этой локальной проверки.

`--require-list` роняет `check:identity` без списка и вне CI, чтобы проверка «по шаблонам» не сошла за
полную. Отчёты называют файл, поле, строку и номер записи списка, не сами строки.

**Отпечаток.** `scripts/identity-denylist.sha256` — sha256 записей и `!`-строк списка после разбора
(без комментариев и пустых строк, в исходном порядке: от него зависят номера записей и маскирование).
`check:identity`, хук `commit-msg` и `check:pr-text` сверяют с ним список, если он задан; при
расхождении ошибка называет устаревшую сторону — «local list is stale (.identity-denylist or .env)»
локально или «`IDENTITY_DENYLIST` secret is stale» в CI — и не печатает ни список, ни хеши.

При смене списка владелец, в одном изменении:

1. Правит локальный `.identity-denylist` (или `IDENTITY_DENYLIST` в `.env`).
2. `pnpm identity:fingerprint` — переписывает `scripts/identity-denylist.sha256`; коммит файла.
3. Settings → Secrets and variables → Actions: тот же список в секрет `IDENTITY_DENYLIST`.

**Проверить:** `pnpm check:identity` зелёный локально; CI ветки с новым отпечатком зелёный — секрет
обновлён.

## 14. Первая публикация migrate-wp

Пакет `@picasso-ai/astrum-scena-migrate-wp` выходит вместе с ядром одной версией (ADR-0016), впервые —
`0.8.1` в PR истории 8.1. На npmjs.com пакет заранее не создаётся: он появляется в момент первого
`npm publish` в том же scope npm, что и ядро. Trusted publisher настраивается только у пакета, который уже есть
в npm, поэтому первую версию владелец публикует вручную с 2FA **до мержа** этого PR (решение владельца
2026-12-15); дальше обе версии публикует CI.

Все команды — в терминале своей машины, в корне локального клона репо, на ветке PR (там ядро и
migrate-wp уже `0.8.1`). `"$PWD"` не заменяется: оболочка сама подставляет текущий каталог.

1. **CI PR зелёный.** Не публиковать, пока проверки PR не прошли.

2. **Вход в npm.** `npm whoami` печатает свой логин; если нет — `npm login` (откроет браузер и
   спросит 2FA).

3. **Сборка и проверка вхолостую.** Ничего не публикует: собирает оба пакета, кладёт их архивы в
   `.cache/release/` и проверяет, что версии и состав сходятся.

    ```sh
    pnpm install --frozen-lockfile
    pnpm --filter './packages/*' run --if-present build
    pnpm --filter './packages/*' pack --pack-destination "$PWD/.cache/release"
    pnpm release --dry-run --pack-dir "$PWD/.cache/release"
    ```

    **Проверить:** в выводе последней команды есть архив `…-astrum-scena-migrate-wp-0.8.1.tgz` и
    `(dry-run)`.

4. **Публикация migrate-wp.** Только его архив: ядро `0.8.1` публикует CI после мержа. `npm publish`
   спросит код 2FA; `publishConfig.access: public` уже в манифесте пакета. `pnpm release` без
   `--dry-run` здесь не годится: запрос 2FA до него не дойдёт.

    ```sh
    npm publish "$PWD"/.cache/release/*-astrum-scena-migrate-wp-0.8.1.tgz
    ```

    **Проверить:** `npm view @picasso-ai/astrum-scena-migrate-wp@0.8.1 version` печатает `0.8.1`.
    Если пакет сначала завели на сайте npmjs.com, там же появится версия `0.0.0-stage`, заглушка
    самого npm; она безвредна, `latest` указывает на `0.8.1`.

5. **Trusted publisher.** На npmjs.com — страница пакета `@picasso-ai/astrum-scena-migrate-wp` →
   Settings → Trusted Publisher → GitHub Actions, как у ядра в шаге 8: владелец `picasso`, репо
   `astrum-scena`, workflow `release.yml`, без environment; включить «Allow npm publish»; «Publishing access» — «require 2FA or granular token with bypass».

6. **Мерж PR.** `Release` на `main` пропускает migrate-wp (`skip …: already published`) и публикует
   ядро `0.8.1`.

    **Проверить:** `npm view @picasso-ai/astrum-scena@0.8.1 version` печатает `0.8.1`. У `0.8.1`
    migrate-wp нет provenance (ручная публикация), у следующих версий она есть.
