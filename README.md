# boldermade

[boldermade.ca](https://www.boldermade.ca) — "bolder", handmade statement rings
by Samantha, Toronto — rebuilt as a static Astro site on Cloudflare's free tier,
with Stripe Checkout and an editor Samantha can use without touching code.
It replaces a Squarespace Commerce site.

## Status — 28 November 2026

**Deployed to staging; not yet live.** `staging.boldermade.ca` (behind
Cloudflare Access) is built and deployed from `main` on every push. The public
shop is still on Squarespace. What is left is a checkout test on staging, the
editor's GitHub sign-in, Samantha's sign-off on her policies, the two analytics
accounts, and cutover.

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
npm test           # 83 unit tests: pricing, shipping options, stock edits, content rules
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

## What is left before launch

1. **Staging secrets and a sandbox webhook**, then the checkout test on
   staging — [DEPLOY.md](docs/DEPLOY.md), [VALIDATION.md](docs/VALIDATION.md) §6.
2. **The editor's sign-in** — a GitHub App and three secrets
   ([DEPLOY.md](docs/DEPLOY.md#how-the-shop-is-edited)) — then one real try by
   Samantha, including a photo from her phone
   ([VALIDATION.md](docs/VALIDATION.md) §7, [EDITING.md](docs/EDITING.md)).
3. **Samantha's words** — sign-off on the three policies and the sizing page,
   which she can do herself in the editor. Her shipping options are copied in
   full from Squarespace and the made-to-order lead times are set.
4. **Analytics** — decided: Cloudflare Web Analytics and Google Analytics 4.
   Create the two accounts and set two repository variables
   ([DEPLOY.md](docs/DEPLOY.md#analytics)). The events are wired; nothing is
   counted until a variable is set.
5. **Cutover**, outside the holiday rush — [DEPLOY.md](docs/DEPLOY.md).
