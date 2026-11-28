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
| What it is | Astro's dev server | The built site on the real Workers runtime |
| Address | http://localhost:4321 | http://localhost:8787 |
| Reloads on save | Yes | No — it rebuilds first |
| Editor (`/keystatic`) | **Local mode**: saves straight to files, no login | GitHub mode: needs the GitHub App |
| Redirects, headers, trailing slashes | Not applied | Exactly as in production |
| Use it for | Content, layout, components | Anything about URLs, caching, or "does it work once deployed" |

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
  --events checkout.session.completed --forward-to localhost:8787/api/webhook
# prints a signing secret (whsec_…) — put it in .dev.vars and restart
```

A test purchase marks the piece sold in your **local** store. To undo that,
delete `.wrangler/state/`.

---

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with the editor in local mode |
| `npm run dev:worker` | Build, then serve on the real Workers runtime |
| `npm test` | Unit tests (vitest) |
| `npm run test:e2e` | Build, then browser tests against the Worker (Playwright) |
| `npm run test:all` | Typecheck, unit tests, browser tests |
| `npm run typecheck` / `npm run check` | TypeScript / Astro diagnostics |
| `npm run build` | Production build into `dist/` |
| `npm run build:staging` | The same, un-indexable (`NOINDEX=1`) |
| `npm run preflight` | The gate that runs before every deploy |
| `npm run sync` | Compare the repo with the live Squarespace shop; `-- --write` applies it |
| `npm run images:shrink` | Shrink oversized photos in `src/assets`; `-- --check` only reports |
| `npm run verify:redirects -- <origin>` | Every old Squarespace address is one 301 to a 200 |

The browser tests need Chromium once: `npx playwright install chromium`.
To use a browser you already have, set `PW_CHROMIUM=/path/to/chrome`.

---

## Where things are

**Content is data, not code.** `content/` holds every word and number Samantha
can change, as YAML and Markdoc files written by Keystatic. `keystatic.config.ts`
defines the fields. `src/lib/catalog.ts` and `src/lib/content.ts` read them at
build time and hand typed objects to the pages.

**Photos live in `src/assets/`**, at the paths Keystatic writes
(`src/assets/products/<slug>/images/<n>/image.<ext>`). `src/lib/assets.ts` turns
a path into responsive WebP renditions at build time. Nothing is resized at
request time, and the originals are removed from `dist/` after the build.

**Money and stock rules are pure functions with tests.**
`src/lib/checkout.ts` turns a cart into Stripe parameters; `src/lib/stock.ts`
records a sale in a content file. The API routes in `src/pages/api/` only do
the parts that need the network.

**Styling** is plain CSS: tokens in `src/styles/tokens.css`, shared pieces in
`global.css`, `forms.css` and `content.css`, and component styles scoped inside
each `.astro` file. No framework, no build-time CSS tooling.

---

## Adding things

**A field Samantha can edit** — add it to the schema in `keystatic.config.ts`,
read it in `src/lib/content.ts` (or `catalog.ts`), use it in the page. Existing
content files without the field keep working if you give it a default.

**A page** — a new `.astro` file under `src/pages/` using `PageLayout`. If it
has editable copy, add a singleton for it. Add a footer or header link in the
component, and it joins the sitemap by itself.

**A shipping zone** — no code. Shop → Shipping rates in the editor.

---

## Four things that will bite you

**URL shape is set in two places.** `trailingSlash: 'never'` in
`astro.config.mjs` and `html_handling = "drop-trailing-slash"` in
`wrangler.toml` must agree. Remove the second and every canonical URL answers
with a redirect — invisibly in `npm run dev`. The browser tests catch it.

**The catalogue is frozen before the build.** The checkout Worker has no
filesystem, so it reads `src/generated/catalog.json` and `shipping.json`, written
by `npm run build:catalog` (which runs automatically before `dev`, `build` and
after `npm install`). After changing a price in the local editor, restart
`npm run dev` for checkout to see it. The pages themselves update at once.

**Never import `src/lib/catalog.ts`, `content.ts` or `assets.ts` from an API
route.** They need a filesystem or Vite. A route that imports one builds cleanly
and then fails on every request in production. API routes import
`src/generated/*.json` and the pure modules (`checkout.ts`, `stock.ts`) only.

**`getStaticPaths` cannot see variables from the frontmatter**, only imports.
Astro hoists it. Put shared lists in a module and import them.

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
