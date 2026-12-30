# Contact form

The core renders the contact form, which posts to `/api/contact`; the site serves that path with two
Cloudflare Pages Functions that wrap the handler and the host guard of
[`@picasso-ai/astrum-scena/contact`](reference/exports.md#contact-handleContact). The entry
point reaches neither the integration nor Node modules, so the Functions bundle stays fit for the
Workers runtime. `astrum-scena install` writes each wrapper the site does not have; an existing one
is the site's to extend and is kept, with a warning when it does not import
`@picasso-ai/astrum-scena/contact`. The wrappers it writes:

```ts
// functions/api/contact.ts
import { type ContactEnv, handleContact } from '@picasso-ai/astrum-scena/contact'

// the part of the Pages Function context the wrapper reads, without @cloudflare/workers-types
type PagesContext = { request: Request; env: ContactEnv }

export const onRequestPost = ({ request, env }: PagesContext) => handleContact(request, env)
```

```ts
// functions/api/_middleware.ts
import { guardApiHost } from '@picasso-ai/astrum-scena/contact'

// the part of the Pages Function context the middleware reads, without @cloudflare/workers-types
type PagesContext = { request: Request; next: () => Promise<Response> }

export const onRequest = ({ request, next }: PagesContext) => guardApiHost(request, next)
```

The core stores no message: the handler passes it to the Telegram bot, with the host of the site it was
sent from, and answers. The message then
stays in the Telegram chat until someone deletes it there, so how long it is kept is the site's
decision. The site states that period in its [privacy page](customization.md#3-content-dictionaries-and-legal-texts),
which the form links to (`/{locale}/privacy/`), and deletes old messages by hand
([why](https://github.com/picasso/astrum-scena/blob/main/docs/adr/0002-hosting-and-form.md)).

The middleware answers 403 on every `*.pages.dev` host, which lies outside the site's zone and its
rate limit, and passes any other request on. `ContactEnv` names the bindings the site sets in the
Pages environment ([reference](reference/env.md)): the secrets `TURNSTILE_SECRET_KEY`,
`TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`, without which the handler answers 500 and logs the
missing name, and the optional `TURNSTILE_EXPECTED_ACTION` (`contact` by default) and
`TURNSTILE_EXPECTED_HOSTNAME` (the request's hostname by default). The widget key
`PUBLIC_TURNSTILE_SITE_KEY` is a build variable, which the CI workflow takes in `public-env`
([CI](tooling.md#ci)). Where to create the widget and set each secret is in
[site infrastructure](infrastructure.md#the-contact-form-and-turnstile).
