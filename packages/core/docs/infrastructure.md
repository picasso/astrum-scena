# Site infrastructure

What a site sets up outside its repository before it goes live: the hosting project, the bucket of
the image derivatives with its two tokens, the media domain, the contact form's Turnstile widget and
secrets, and the secrets and variables of its CI. Each site has its own of every one; the core knows
only the names of the variables and the keys of `site.yaml`. The examples use the demo, whose origin
is `https://demo.example.com`; what the demo does not have, a bucket and a media domain, is shown on
`example.com`.

Where a resource has a Wrangler command, the guide gives the command (checked against Wrangler 4,
which a deploying site installs with `pnpm add -D wrangler` and signs in with
`pnpm exec wrangler login`); the rest is the list of settings the Cloudflare dashboard needs.

## Two deploy tracks

A site deploys in two tracks that never write to each other's origin:

| Track  | What                                                                      | From                                                        | To                                                                                        |
| ------ | ------------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Site   | code, content, the release descriptor `src/generated/images-release.json` | a push to `main` or a pull request, through the CI workflow | the Cloudflare Pages project, at the site's `origin` (preview on the pull request branch) |
| Images | the derivatives of the photos                                             | the owner's machine                                         | the R2 bucket, at `images.publicOrigin`                                                   |

A Pages deploy replaces the whole snapshot of `dist/`, so images deployed into the same project would
vanish with the next code deploy; they live in a bucket instead, under keys that carry the hash of
their bytes and never change. The two tracks hold different powers: only the owner's machine holds a
token that writes to the bucket, and CI holds the token that deploys to Pages and a read-only token of
the bucket, with which it checks that every image the release descriptor names is in the bucket before
it deploys. The descriptor is the bridge between the tracks: it is committed with the site and lists
every derivative, so CI knows the images without holding their files.

A site that serves its derivatives itself, under `images.publicPath`, has one track and needs no
bucket, no media domain and none of the `R2_IMAGES_*` values ([below](#the-media-domain)). Before an
activation it copies each derivative from `.cache/images/releases/<id>/<objectKey>` to
`public/<publicPath>/<objectKey>` by a procedure of its own, `check image-files` confirms the copy,
and its workflow sets `live-checks: false`.

## The hosting project

The site is a Cloudflare Pages project of the Direct Upload kind: CI builds `dist` and uploads it
with `wrangler pages deploy`, and the project has no Git integration of its own, which would build the
site outside the gates. Create it once, with `main` as its production branch:

```sh
pnpm exec wrangler pages project create astrum-scena-demo --production-branch=main
```

The site's domain, the host of `origin` in `site.yaml`, is attached to the project as its custom
domain, in a Cloudflare zone of the same account. The contact Functions answer 403 on the project's
`*.pages.dev` host ([contact form](contact-form.md)), so the form works only on the custom domain.

Leave Web Analytics off in the project's **Metrics**, also when the dashboard offers it there: it would
count the visits of the site under `*.pages.dev`. The site enables it for its domain instead
([Web Analytics](#web-analytics)).

The deploy and the preview read the project and the output directory from the site's `wrangler.toml`,
which the site writes itself when it turns on Pages deploys (neither `astrum-scena init` nor the demo
has one):

```toml
# wrangler.toml
name = "astrum-scena-demo"
pages_build_output_dir = "dist"
```

The `deploy` and `preview` jobs of the [CI workflow](tooling.md#ci) run the Wrangler of the site's
lockfile with two GitHub secrets: `CLOUDFLARE_API_TOKEN`, an API token with the account permission
**Cloudflare Pages: Edit**, and `CLOUDFLARE_ACCOUNT_ID`, the id of the account that holds the project.
Production (`deploy`) runs only on a push to `main` with `deploy: true`. Preview runs on a pull
request of the same repository with `--branch` set to the pull request branch, even when
`deploy: false`; without those secrets the job skips with a notice. Preview URLs on `*.pages.dev`
are public unless the Pages project turns on an Access policy for previews; a hash URL of an older
deployment stays reachable until Cloudflare deletes that deployment.

The `preview` job checks the published page: it opens the URL Wrangler printed and fails unless the page
carries the commit of the `dist` it uploaded. It signs in nowhere, so with an Access policy on previews
it gets the login page and is red: keep previews public, or leave the two Cloudflare secrets out of pull
requests, which skips the job.

## The image bucket

The derivatives live in an R2 bucket of their own:

```sh
pnpm exec wrangler r2 bucket create example-media
```

The bucket commands ([content](content.md#photos-and-the-image-pipeline)) talk to it over R2's S3 API
with an R2 API token, and the site has two of them, both scoped to this bucket only:

- **write** — permission **Object Read & Write**: `images sync` uploads with it. It stays on the
  owner's machine, in the site's gitignored `.env`, and never enters CI;
- **read-only** — permission **Object Read only**: `images check-live` and `images prune` read with
  it. It goes into the GitHub secrets of the site for the `live` job.

Each token gives an access key id and a secret access key. With the account id and the bucket name
they make the four values the bucket commands read from the environment or `.env`:
[`R2_IMAGES_ACCOUNT_ID`](reference/env.md#r2-images-account-id),
[`R2_IMAGES_ACCESS_KEY_ID`](reference/env.md#r2-images-access-key-id),
[`R2_IMAGES_SECRET_ACCESS_KEY`](reference/env.md#r2-images-secret-access-key) and
[`R2_IMAGES_BUCKET`](reference/env.md#r2-images-bucket). The local `.env` holds the write pair, the
GitHub secrets the read-only pair:

```sh
# .env of the site (gitignored)
R2_IMAGES_ACCOUNT_ID=<account id>
R2_IMAGES_ACCESS_KEY_ID=<access key id of the write token>
R2_IMAGES_SECRET_ACCESS_KEY=<secret access key of the write token>
R2_IMAGES_BUCKET=example-media
```

The same `.env` names the masters and the optional fallback copies the image commands cut from,
[`IMAGES_MASTERS_ROOT`](reference/env.md#images-masters-root) and
[`IMAGES_FALLBACK_ROOT`](reference/env.md#images-fallback-root): directories of the owner's machine,
outside the site, which CI never reads. [`IMAGES_IDENTIFY_ROOT`](reference/env.md#images-identify-root)
names the photo matching tool [`photos identify`](photo-identify.md) runs there.

The bucket commands, locally and in the `live` job, need `@aws-sdk/client-s3`, an optional peer of
the core. `astrum-scena init` adds it to the devDependencies of a new site; a site created before
0.9.2 that has a bucket adds it itself and commits the lockfile. The gate `images-bucket-peer` of
`astrum-scena check` fails a site with `images.publicOrigin` that lacks it:

```sh
pnpm add -D @aws-sdk/client-s3
```

## The media domain

The bucket is public only through a custom domain in a zone of the same account; its `r2.dev` URL
stays off:

```sh
pnpm exec wrangler r2 bucket domain add example-media --domain media.example.com --zone-id <zone id>
pnpm exec wrangler r2 bucket dev-url disable example-media
```

`site.yaml` names where the derivatives are served, with exactly one of two keys of `images`:

- [`images.publicOrigin`](reference/site-yaml.md#images-publicorigin) — the https origin of the media
  domain, `https://media.example.com`, without a trailing slash: the derivatives come from the bucket,
  and the bucket commands work;
- [`images.publicPath`](reference/site-yaml.md#images-publicpath) — a root-relative path of the site,
  `/media` when neither key is written: the site serves the derivatives itself, and the bucket
  commands refuse to run.

```yaml
# site.yaml
images:
    publicOrigin: https://media.example.com
```

`images public-init` reads the lock, not `site.yaml`, so after an edit of the `images` section the
site resolves the config first and then rewrites `src/generated/images-public.json`, which the gate
`check images-public-config` holds equal to the lock; it commits `site.yaml`, `site.lock.yaml` and
`images-public.json` together:

```sh
pnpm exec astrum-scena config resolve
pnpm exec astrum-scena images public-init
```

The site sets no Content Security Policy for the domain: the build writes the origin of
`publicOrigin` into the `img-src` of `_headers` itself.

`images sync` stores each object with its content type (`image/avif` or `image/webp`) and
`Cache-Control: public, max-age=31536000, immutable`, and `images check-live` asks the domain for both
on every object: a HEAD of `<publicOrigin>/<key>` must answer 2xx without a redirect, with that content
type, a `Cache-Control` with `immutable` and without `no-store`, and, when the server sends one, the
object's length. A cache or
redirect rule of the zone that rewrites these headers or redirects the domain fails the check, and the
check blocks the release.

## The contact form and Turnstile

The form needs a Cloudflare Turnstile widget with these settings:

- **hostnames** — the site's domain, the host of `origin`; not the `*.pages.dev` host, where the
  Functions refuse the form anyway;
- **mode** — Managed;
- the form sends the action `contact`.
- the widget's **site key** is public and goes into the build, its **secret key** into the Pages
  project.

The zone of the site's domain needs a WAF rate limiting rule on `/api/contact` of the custom domain;
its threshold and window are the site's own and stay in Cloudflare. The Functions refuse the
`*.pages.dev` host so that no request reaches the form around this rule.

The site key is the build variable
[`PUBLIC_TURNSTILE_SITE_KEY`](reference/env.md#public-turnstile-site-key), which Astro inlines into
the page. CI builds the site, so a variable of the Pages dashboard never reaches the build: the key is
a GitHub Actions variable (not a secret, since it is public) that the site's workflow passes in
`public-env` ([below](#ci-secrets-and-variables)). A local build reads it from `.env`.

The runtime secrets of the [contact Functions](contact-form.md) live in the Pages project, set once
with Wrangler, which asks for each value:

```sh
pnpm exec wrangler pages secret put TURNSTILE_SECRET_KEY --project-name=astrum-scena-demo
pnpm exec wrangler pages secret put TELEGRAM_BOT_TOKEN --project-name=astrum-scena-demo
pnpm exec wrangler pages secret put TELEGRAM_CHAT_ID --project-name=astrum-scena-demo
```

[`TURNSTILE_SECRET_KEY`](reference/env.md#turnstile-secret-key) is the widget's secret key,
[`TELEGRAM_BOT_TOKEN`](reference/env.md#telegram-bot-token) the token of the bot that delivers a
message and [`TELEGRAM_CHAT_ID`](reference/env.md#telegram-chat-id) the chat it posts to; without any
of them the handler answers 500. The bot delivers only to a chat whose recipient has started it, or
a group that lets it post; otherwise the handler answers 502, so after the first deploy send a test
message from the form on the custom domain. The core's form sends the action `contact`, so
[`TURNSTILE_EXPECTED_ACTION`](reference/env.md#turnstile-expected-action) stays unset or `contact`;
[`TURNSTILE_EXPECTED_HOSTNAME`](reference/env.md#turnstile-expected-hostname) is set the same way as
the secrets only when the form is served from another host than the request's. A value set in the
project reaches the Functions with the next deploy.

## CI secrets and variables

The site's workflow calls the core's [CI workflow](tooling.md#ci) and passes each value by name. The
repository's Actions settings hold six secrets and one variable:

```yaml
# .github/workflows/ci.yml of the site
name: CI
on:
    push:
        branches: [main]
    pull_request:
        branches: [main]

permissions:
    contents: read

jobs:
    site:
        uses: <owner>/<repo>/.github/workflows/site.yml@<40-hex SHA> # v<version>
        permissions:
            contents: read
            # the reuse job reads the artifacts of pull request runs
            actions: read
            deployments: write
        with:
            deploy: true
            # a GitHub Actions variable
            public-env: |
                PUBLIC_TURNSTILE_SITE_KEY=${{ vars.PUBLIC_TURNSTILE_SITE_KEY }}
        secrets:
            # the Pages deploy token and its account
            CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
            CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
            # the read-only token of the bucket
            R2_IMAGES_ACCOUNT_ID: ${{ secrets.R2_IMAGES_ACCOUNT_ID }}
            R2_IMAGES_ACCESS_KEY_ID: ${{ secrets.R2_IMAGES_ACCESS_KEY_ID }}
            R2_IMAGES_SECRET_ACCESS_KEY: ${{ secrets.R2_IMAGES_SECRET_ACCESS_KEY }}
            R2_IMAGES_BUCKET: ${{ secrets.R2_IMAGES_BUCKET }}
```

The workflow written by `astrum-scena init` passes the same secrets with `deploy: false`; a site turns
the production deploy on once the Pages project, its token and `wrangler.toml` exist. Preview on a
pull request uses the same secrets and `wrangler.toml`, and does not wait for `deploy: true`. A job
whose secrets are missing skips with a notice instead of failing, except `live` on a run that
deploys: on a push to `main` with `deploy: true` a missing `R2_IMAGES_*` secret fails it with
`live: <name> is required to deploy`, so production never goes out without the live check. A site
that deploys without a bucket sets `live-checks: false`.

The `gates` job also fails on a fact-check ledger that lags the content and checks the build it
deploys with `astrum-scena dist check`, the weight of the pages of `page-budget.yaml` included
([CI](tooling.md#ci)); both need no secret or input. A site
with `data/factcheck/ledger.yaml` runs `astrum-scena content factcheck extract` after adding a
document or a link, and a site without a ledger passes.

The `lighthouse` jobs run Lighthouse CI on that build with the URL groups and thresholds of the
site's `lighthouse.yaml` ([Lighthouse](tooling.md#lighthouse)); they need no secret, use the Chrome
of the runner, and a red result blocks the deploy.

On a push to `main` the `reuse` job skips the checks of `gates` that the pull request run already
passed on the same tree, from the artifact `tested-tree-<tree sha>` that run recorded, and the
`lighthouse` jobs ([CI](tooling.md#ci)); it needs `actions: read` and no secret. The build and
`dist check` run on every push, and `live` and the deploy keep their own conditions regardless of
reuse. Only a merge commit can be reused: a squash or rebase merge has no
second parent and runs every check. The output `verified` of the workflow lets
the site's own jobs skip on the same tree.

## Deploying an album

New photos reach the site in this order, the images first and the push last. `/add-album` prepares
the album and its photos as drafts, and `/process-images` runs the image steps. Photos whose masters
are not found yet go through [`photos identify`](photo-identify.md) first. Every step is a
command of the [reference](reference/cli.md#images-build), run on the owner's machine with the write
token in `.env`:

1. `pnpm exec astrum-scena images build --release <id>` cuts the derivatives into
   `.cache/images/releases/<id>/`, taking the unchanged photos from the active release, and names the
   photos without a master;
2. `pnpm exec astrum-scena images check-derivatives --release <id>` checks them against the manifest,
   rights and privacy metadata; `pnpm exec astrum-scena images preview --release <id>` then shows the
   site with them before anything is uploaded;
3. `pnpm exec astrum-scena images sync --release <id>` uploads what the bucket lacks, verifies every
   object and records the release in `data/images/publication-ledger.jsonl` (`--dry-run` shows the
   plan first);
4. `pnpm exec astrum-scena images check-live --release <id>` checks every object of the release in
   the bucket and through the media domain;
5. `pnpm exec astrum-scena images activate --release <id>` switches
   `src/generated/images-release.json` to the release;
6. publish the album and its photos: `status: published` on the album and on each photo, and each
   photo's `publishedAt`. A photo that is not ready may stay a draft, unless it is the cover: the album is
   built without it ([draft photos](content.md#draft-photos-on-a-published-site));
7. commit the descriptor, the ledger and the content, and push.

On the push, the `live` job of CI checks every object of the active descriptor in the bucket with the
read-only token, and the `deploy` job runs only when that check passes or is skipped: while the check
runs, a descriptor that names an object the bucket lacks never reaches production; a missing
`R2_IMAGES_*` secret fails the job on that push, and only `live-checks: false` lets the deploy go out
unchecked. Old objects stay
in the bucket, so a deployed site keeps its images while the next release is uploaded.
`images prune` reports the objects that neither the active descriptor nor, with `--release`, that
release references, so the objects of an older release kept for a rollback show in its report; it
deletes nothing.

## Web Analytics

Cloudflare Web Analytics inserts its script, the beacon, into the pages itself. The dashboard offers it
in two places, and they count into different entries:

|                              | The domain (use this one)                                             | The Pages project (leave it off)        |
| ---------------------------- | --------------------------------------------------------------------- | --------------------------------------- |
| Where it is enabled          | Web Analytics → the domain → Manage site                              | Workers & Pages → the project → Metrics |
| When the script gets in      | when a page is served, and only to a request with `Accept: text/html` | at a deploy, into the HTML itself       |
| Where page views are counted | the entry of the domain                                               | the entry of `*.pages.dev`              |
| Where the browser reports to | `/cdn-cgi/rum` on the site's own domain                               | `cloudflareinsights.com`                |

Do not enable Web Analytics in the Metrics of the Pages project: the visits of the domain would go to
the entry of `*.pages.dev`, and the entry of the domain would show none. A site that already did moves
as [troubleshooting](troubleshooting.md#page-views-go-to-pagesdev-and-the-domain-shows-none) says.

To set it up:

1. let the Content Security Policy pass the script, which the policy the build writes otherwise
   blocks: add the section below to `site.yaml`, run `pnpm exec astrum-scena config resolve`, commit
   both files and deploy;
2. in the Cloudflare dashboard open **Web Analytics**, choose the domain of the site, then **Manage
   site**, and select **Enable**;
3. run `pnpm exec astrum-scena live check --analytics` ([below](#checking-the-live-site)), then open a
   page in a browser and look for a request to `/cdn-cgi/rum` on the domain that answers 2xx.

```yaml
# site.yaml
analytics:
    cloudflare: true
```

With the section `_headers` allows `https://static.cloudflareinsights.com` in `script-src`, where the
beacon loads from, and `https://cloudflareinsights.com` in `connect-src`, where the script of a Pages
project reports to; the reports of the domain go to the site itself, which the policy always allows.
Nothing else changes. The setting inserts no beacon, and a snippet written into the site by hand fails
`dist check`. Without the section the policy names neither host.

**Enable, excluding visitor data in the EU** is another choice of the same page: Cloudflare then leaves
the script out for visitors from the European Economic Area, the United Kingdom and Switzerland. From
those countries the owner's browser finds no script, and `live check --analytics` fails with
`has 0 beacon.min.js`, although the analytics works for everyone else.

## Checking the live site

CI proves the build; what the zone, the DNS and the Pages project make of it shows only on the domain.
[`astrum-scena live check`](reference/cli.md#live-check) asks the deployed site and changes nothing:

```sh
pnpm exec astrum-scena live check --www --analytics
```

Leave out `--www` when the zone does not redirect the `www.` host, and `--analytics` when [Web
Analytics](#web-analytics) is off. `--analytics` reads the header of the answer, not the config: it
fails when a home page lacks its one beacon or when a policy it is sent with does not name both
sources, and only warns when the beacon on the site's domain is the one of the Pages project. Leave the
flag out on a `*.pages.dev` deployment, where the script of the domain is never inserted. Run the check
from the owner's machine, on the commit that was deployed:

- after a deploy that changes redirects, routes, the contact form or the image host;
- after a change in Cloudflare that no commit shows: a DNS record, a redirect or cache rule, a WAF
  rule, a secret of the Pages project;
- after moving the site to a new domain or a new release of the core;
- on another deployment, with `--origin https://<hash>.<project>.pages.dev`;
- after a rollback, on a copy of the site at the release production now serves:

    ```sh
    pnpm exec astrum-scena live check --root <copy of that release> --www --analytics
    ```

    The installed core may be newer than the release: of the copy's `site.lock.yaml` the check reads only
    `origin`, `content.locales` and `images.publicOrigin`, so a key a later core removed does not stop it.

It is not a job of the CI workflow, and a deploy does not wait for it. What a green run does not prove:

- **which build is open.** It compares the site with the config and `public/_redirects` of the working
  copy, so an older deployment with the same routes passes; the GitHub deployment of the commit says
  what was published;
- **that a message arrives.** The empty message stops at the validation, before Turnstile and Telegram:
  send one from the form to check the secrets;
- **that every image is served.** It asks for one; `astrum-scena images check-live` asks for all;
- **that Web Analytics receives a report.** `--analytics` reads the page and its policy only: open a page
  in a browser and look for a request to `/cdn-cgi/rum` on the site's domain that answers 2xx.

## Where each value lives

| Value                                                                 | Kept in                                                                       | Read by                                                                 |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN` (Pages: Edit)                                  | GitHub secret                                                                 | the `deploy` and `preview` jobs (Wrangler)                              |
| `CLOUDFLARE_ACCOUNT_ID`                                               | GitHub secret                                                                 | the `deploy` and `preview` jobs (Wrangler)                              |
| `R2_IMAGES_ACCOUNT_ID`, `R2_IMAGES_BUCKET`                            | `.env` of the site and GitHub secrets                                         | the bucket commands; the `live` job                                     |
| `R2_IMAGES_ACCESS_KEY_ID`, `R2_IMAGES_SECRET_ACCESS_KEY` (write)      | `.env` of the site only                                                       | `images sync`, `prune`, `check-live` on the owner's machine             |
| `R2_IMAGES_ACCESS_KEY_ID`, `R2_IMAGES_SECRET_ACCESS_KEY` (read-only)  | GitHub secrets                                                                | `images check-live` in the `live` job                                   |
| `IMAGES_MASTERS_ROOT`, `IMAGES_FALLBACK_ROOT` (optional)              | `.env` of the site                                                            | `images build`, `images colormode`, `photos identify`, `photos pending` |
| `IMAGES_IDENTIFY_ROOT`                                                | `.env` of the site                                                            | `photos identify`                                                       |
| `PUBLIC_TURNSTILE_SITE_KEY`                                           | GitHub variable, passed in `public-env`; `.env` for a local build             | the build, inlined into the contact page                                |
| `TURNSTILE_SECRET_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`      | Pages secrets                                                                 | the contact Function                                                    |
| `TURNSTILE_EXPECTED_ACTION`, `TURNSTILE_EXPECTED_HOSTNAME` (optional) | Pages secrets                                                                 | the contact Function                                                    |
| the Pages project name, the output directory                          | `wrangler.toml`                                                               | `wrangler pages deploy`                                                 |
| the site's domain                                                     | `origin` in `site.yaml`; the project's custom domain; the Turnstile hostnames | the build, Pages, Turnstile                                             |
| the media domain                                                      | `images.publicOrigin` in `site.yaml`; the bucket's custom domain              | the build (`img-src`, image URLs), `sync`, `check-live`                 |
