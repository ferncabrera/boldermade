# Working on the code

```bash
npm install
npm run dev             # http://localhost:4321
```

That is all. No Cloudflare account, no Stripe key, no GitHub App. Node 22.6 or
newer.

---

## The two ways to run it

| | `npm run dev` | `npm run dev:worker` |
|---|---|---|
| What it is | Astro's dev server, in Node | The built site on Cloudflare's real runtime |
| Address | http://localhost:4321 | http://localhost:8787 |
| Reloads on save | Yes | No — it rebuilds first |
| Editor (`/keystatic`) | Yes, with no sign-in: saves straight to the files in your checkout | The deployed kind: signs in with GitHub and commits to `main`. Needs the `KEYSTATIC_*` values in `.dev.vars` and a redirect URI on the GitHub App ([DEPLOY.md](DEPLOY.md#how-the-shop-is-edited)); without them its sign-in button answers "not set up yet" |
| `/api/*` | The same Worker code, called from the dev server with an in-memory store | The Worker itself, with local KV and the rate limiter |
| Redirects, headers, trailing slashes, the 404 page | Not applied | Exactly as in production |
| Use it for | Content, layout, components, a quick checkout | Anything about URLs or caching, and "does it work once deployed" |

Both read secrets from **`.dev.vars`** (git-ignored). Copy `.env.example` to
`.dev.vars` and fill in what you have; every feature that lacks its key answers
"not configured" instead of failing.

### What needs a key

| Feature | Without a key | Key |
|---|---|---|
| Pages, cart, editor, photos | Works | — |
| Checkout | "Payments are not configured yet." | `STRIPE_SECRET_KEY` (test mode) |
| Sold-out + order email after payment | Webhook answers 503 | `STRIPE_WEBHOOK_SECRET` |
| Forms and order emails | "The form is not connected yet." | `RESEND_API_KEY`, `ORDER_NOTIFY_EMAIL` |
| Spam check on forms | Skipped | `PUBLIC_TURNSTILE_SITE_KEY` (in `.env`), `TURNSTILE_SECRET_KEY` |

To receive Stripe webhooks locally. The key is passed explicitly because the
Stripe CLI remembers several accounts and will otherwise listen on whichever it
last used; it also needs to be told which events to forward:

```bash
stripe listen --api-key "$(grep '^STRIPE_SECRET_KEY=' .dev.vars | cut -d= -f2-)" \
  --events checkout.session.completed,checkout.session.async_payment_succeeded \
  --forward-to localhost:8787/api/webhook
# prints a signing secret (whsec_…) — put it in .dev.vars and restart
```

A test purchase marks the piece sold in your **local** store. To undo that,
delete `.wrangler/state/`.

---

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server, with the editor saving to your checkout |
| `npm run dev:worker` | Build, then serve on the real Workers runtime |
| `npm test` | Unit tests (vitest) |
| `npm run test:e2e` | Build, then browser tests against the Worker (Playwright) |
| `npm run test:all` | Typecheck, unit tests, browser tests |
| `npm run typecheck` / `npm run check` | TypeScript / Astro diagnostics |
| `npm run build` | Production build into `dist/` |
| `npm run build:staging` | The same, un-indexable (`NOINDEX=1`) |
| `npm run preflight` | The gate that runs before every deploy |
| `npm run sync` | Retired. It copied pieces from the Squarespace shop, which expired on 2 December 2026; kept for the record |
| `npm run images:shrink` | Shrink oversized photos in `src/assets`; `-- --check` only reports |
| `npm run verify:redirects -- <origin>` | Every old Squarespace address is one 301 to a 200 |

The browser tests need Chromium once: `npx playwright install chromium`.
To use a browser you already have, set `PW_CHROMIUM=/path/to/chrome`.

---

## Trying a change on staging

`staging.boldermade.ca` is the whole site on the real runtime, with a sandbox
Stripe and an editor of its own, built from the `staging` branch. From your
branch:

```bash
git push --force origin HEAD:refs/heads/staging   # staging is now that branch; three minutes
```

What that replaces, how to reset it, and why nothing is ever merged from
`staging`: [DEPLOY.md](DEPLOY.md#staging).

---

## Where things are

**Content is data, not code.** `content/` holds every word and number Samantha
can change, as YAML and Markdoc files. `keystatic.config.ts` defines the fields
(and gives you a form-based editor for them in dev); `src/lib/validate.ts` holds
the rules the fields cannot express, and `npm run build:catalog` enforces them. `src/lib/catalog.ts` and `src/lib/content.ts` read them at
build time and hand typed objects to the pages.

**Photos live in `src/assets/`**, at the paths the editor writes
(`src/assets/products/<slug>/images/<n>/image.<ext>`). `src/lib/assets.ts` turns
a path into responsive WebP renditions at build time. Nothing is resized at
request time, and the originals are removed from `dist/` after the build.

**The server is `worker/`**, written against the plain Workers API.
`index.ts` routes; `checkout.ts`, `webhook.ts` and `contact.ts` are the shop;
`editor.ts` is the editor's sign-in; `admin.ts`, `cloudflare.ts` and
`google.ts` are the numbers on the editor's overview page; `preview.ts` decides
who is served a piece's preview; `publish.ts` answers the editor's publish bar
("is the shop showing my latest save, and if not why?"); `watch.ts` is the
ten-minute cron that emails Fern when it has not for half an hour (DEPLOY.md,
*When a save does not publish*). Wrangler bundles it; Astro never sees it.
`wrangler.toml` sends only `/api/*`, `/keystatic/*` and `/shop/preview/*` to it
(`run_worker_first`), so serving a shop page runs no code.

**A listing is one component**, `src/components/Listing.astro`, shown by the
live page and by the editor's preview. Change how a listing looks there.

**Money and stock rules are pure functions with tests.**
`src/lib/checkout.ts` turns a cart into Stripe parameters; `src/lib/stock.ts`
records a sale in a content file, finding the size by name; `src/lib/sold-flag.ts`
decides when checkout stops minding a sale's KV flag (when the live build has
its stock commit). The Worker's handlers only do the parts that need the
network.

**Styling** is plain CSS: tokens in `src/styles/tokens.css`, shared pieces in
`global.css`, `forms.css` and `content.css`, and component styles scoped inside
each `.astro` file. No framework, no build-time CSS tooling.

---

## Adding things

**A field Samantha can change** — add it to the schema in `keystatic.config.ts`,
read it in `src/lib/content.ts` (or `catalog.ts`), use it in the page, and
mention it in `CLAUDE.md` if it has a rule. Existing content files without the
field keep working if you give it a default.

**A page** — a new `.astro` file under `src/pages/` using `PageLayout`. If it
has editable copy, add a singleton for it. Add a footer or header link in the
component. It joins the sitemap by itself, photos included; name the content
file it is made from in `src/integrations/sitemap-entry.ts`, so that the sitemap
can say when it last changed.

**A shipping zone** — no code. `content/settings/shipping.yaml`, or Shop →
Shipping rates in the local editor.

**An API endpoint** — a handler in `worker/` taking `(request, env)`, one line
in `ROUTES` in `worker/index.ts`, and a binding or secret in `worker/env.ts` if
it needs one. It works in `npm run dev` with no further wiring.

---

## Four things that will bite you

**URL shape is set in two places.** `trailingSlash: 'never'` in
`astro.config.mjs` and `html_handling = "drop-trailing-slash"` in
`wrangler.toml` must agree. Remove the second and every canonical URL answers
with a redirect — invisibly in `npm run dev`. The browser tests catch it.

**The catalogue is frozen before the build.** The Worker has no filesystem, so
it reads `src/generated/*.json`, written by `npm run build:catalog` (which runs
automatically before `dev`, `build` and after `npm install`). After changing a
price in the local editor, restart `npm run dev` for checkout to see it. The
pages themselves update at once. `build.json` among them is the commit the
build is of, and on a publish run the branch: checkout's sold flags and the
publish bar both depend on it being the commit that was checked out.

**`worker/` may not import `src/lib/catalog.ts`, `content.ts` or `assets.ts`.**
They need a filesystem or Vite. It imports `src/generated/*.json` and the pure
modules (`checkout.ts`, `stock.ts`, `github.ts`, `sold-flag.ts`, …) only. A wrong import can
bundle cleanly and fail only when the endpoint is called — which is why the
browser tests call every endpoint on the real runtime.

**Anything with `export const prerender = false` breaks the build.** There is
no adapter, so there are no server-rendered pages. A page is static; anything
that must run per request is a route in `worker/`.

---

## Tests, and why they do not name a ring

`tests/e2e/fixtures.ts` picks its subjects from the catalogue as it is today —
"a one-off that is in stock", "a ring priced by size". The suite runs on every
publish, so it must not turn red because a ring sold. If the catalogue has no
example of something, that test is skipped, not failed.

The browser-test server starts with its own environment file
(`tests/e2e/e2e.env`, fake values) and its own storage (`.wrangler/e2e`). It
never reads your `.dev.vars`, so a test run cannot charge a card, send an email
or leave a piece marked sold on your machine.
