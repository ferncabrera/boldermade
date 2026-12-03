# boldermade

[boldermade.ca](https://www.boldermade.ca) — "bolder", handmade statement rings
by Samantha, Toronto — rebuilt as a static Astro site on Cloudflare's free tier,
with Stripe Checkout and an editor Samantha can use without touching code.
It replaces a Squarespace Commerce site.

## Status — 2 December 2026

**Live.** `www.boldermade.ca` has been this site since 2 December 2026, built
and deployed from `main` on every push. `staging.boldermade.ca` (behind
Cloudflare Access) is a private copy for trying a change first, built the same
way from the `staging` branch. The Squarespace site is retired.

Samantha runs the shop from the editor at `/keystatic`: every piece, page and
policy is a form; **Numbers & links** shows sales, visitors and searches; and
each piece has a **Preview** of its listing, drafts included.

| | |
|---|---|
| 🧭 **[docs/VALIDATION.md](docs/VALIDATION.md)** | Check everything yourself, step by step |
| 🔑 **[docs/ACCOUNTS.md](docs/ACCOUNTS.md)** | Stripe and Cloudflare DNS setup — the work only you can do |
| 🚀 **[docs/DEPLOY.md](docs/DEPLOY.md)** | Publishing, staging, secrets, cutover checklist |
| 🛠 **[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)** | Running and changing the code |
| ✍️ **[docs/EDITING.md](docs/EDITING.md)** | Samantha's guide to changing the shop |
| 🤖 **[CLAUDE.md](CLAUDE.md)** | The content rules, for any Claude session working here |
| 🔍 **[docs/REVIEW.md](docs/REVIEW.md)** | The adversarial review, and what became of each finding |
| 📋 **[docs/MIGRATION_PLAN.md](docs/MIGRATION_PLAN.md)** | The original plan, audit, SEO mapping and cutover runbook |

## Quick start

```bash
npm install
npm run dev        # http://localhost:4321   the editor is at /keystatic, no sign-in needed here
```

No accounts or keys are needed. Photos are in the repository.

```bash
npm test           # 88 unit tests: pricing, shipping options, stock edits, content rules
npm run test:e2e   # builds, then 100 browser tests against the real Worker
```

## How it fits together

```
 A change to content/ ──► commit to main ──► GitHub Actions
 (Samantha, in the editor                      check the content (prices, stock, zones)
  at /keystatic; or Claude)                    typecheck · unit tests
                                               static build · browser tests · preflight
                                               deploy ──► Cloudflare
                                                           static files  +  one small Worker

 Customer ──► static page ──► cart (browser) ──► /api/checkout ──► Stripe Checkout
                                                  /api/webhook ◄── paid
                                                     ├─ flags the piece sold at once (KV)
                                                     ├─ commits the stock change ──► rebuild
                                                     └─ emails Samantha the order
```

The site is plain static files; no code runs to serve a page. The Worker runs
only for the three `/api/` endpoints and for the editor's sign-in. There is no
framework adapter.

The editor at `/keystatic` is one static page. Signed in with GitHub, it reads
and commits content from the browser straight to this repository; who may do
that is decided by who has write access here
([DEPLOY.md](docs/DEPLOY.md#how-the-shop-is-edited)).

| Path | What lives there |
|---|---|
| `content/` | Everything Samantha edits: pieces, collections, pages, policies, shipping rates |
| `src/assets/` | Photographs, exactly as uploaded. Resized at build time |
| `src/pages/` | Pages. All static |
| `worker/` | The server: checkout, the Stripe webhook, the forms, the editor's sign-in |
| `src/lib/` | Rules with tests: `checkout.ts`, `stock.ts`, `validate.ts`, `money.ts` |
| `keystatic.config.ts` | The content model, and the editor's forms built from it |
| `scripts/` | Squarespace sync, preflight, photo shrinking, redirect check |
| `tests/` | `unit/` (vitest) and `e2e/` (Playwright) |
| `.github/workflows/publish.yml` | Check, build and deploy on every push to `main` |
| `html/`, `css/`, `data/` | Squarespace captures and the product export, kept for reference |

## What is left

The shop went live on 2 December 2026. Still open, from the
[cutover checklist](docs/DEPLOY.md#cutover-checklist):

1. **A real-card purchase and refund**: the first real test of the order
   email and of a piece marking itself Sold.
2. **Samantha's first changes of her own**, in the editor and by asking
   Claude.
3. **Two weeks of watching Search Console** (to 16 December) for pages Google
   can no longer find.
4. **Squarespace loose ends**: the domain is still registered there and must
   stay renewed; her old orders are worth exporting if the expired site still
   allows it.
5. **Spam protection on the forms** (Cloudflare Turnstile). Until then they
   have a rate limit and a honeypot.
