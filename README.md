# boldermade

[boldermade.ca](https://www.boldermade.ca) — "bolder", handmade statement rings
by Samantha, Toronto — rebuilt as a static Astro site on Cloudflare's free tier,
with Stripe Checkout and an editor Samantha can use without touching code.
It replaces a Squarespace Commerce site.

## Status — 28 November 2026

**Built, tested locally, not yet deployed.** The site, the editor, checkout, the
forms and the publish pipeline all exist and pass their tests. What is left is
account setup that only a person can do (Stripe, Cloudflare DNS, Resend, the
editor's GitHub login), a real payment in Stripe test mode, and Samantha's
sign-off on her policies and shipping rates.

| | |
|---|---|
| 🧭 **[docs/VALIDATION.md](docs/VALIDATION.md)** | Check everything yourself, step by step |
| 🔑 **[docs/ACCOUNTS.md](docs/ACCOUNTS.md)** | Stripe and Cloudflare DNS setup — the work only you can do |
| 🚀 **[docs/DEPLOY.md](docs/DEPLOY.md)** | Publishing, staging, secrets, cutover checklist |
| 🛠 **[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)** | Running and changing the code |
| ✍️ **[docs/EDITING.md](docs/EDITING.md)** | Samantha's guide to the editor |
| 🔍 **[docs/REVIEW.md](docs/REVIEW.md)** | The adversarial review, and what became of each finding |
| 📋 **[docs/MIGRATION_PLAN.md](docs/MIGRATION_PLAN.md)** | The original plan, audit, SEO mapping and cutover runbook |

## Quick start

```bash
npm install
npm run dev        # http://localhost:4321   editor at /keystatic
```

No accounts or keys are needed. Photos are in the repository.

```bash
npm test           # 36 unit tests: pricing, shipping zones, stock edits
npm run test:e2e   # builds, then 73 browser tests against the real Worker
```

## How it fits together

```
 Samantha saves in /keystatic ──► commit to main ──► GitHub Actions
                                                       shrink new photos
                                                       typecheck · unit tests
                                                       build · browser tests
                                                       preflight
                                                       deploy ──► Cloudflare Worker
                                                                   static pages + 3 API routes
 Customer ──► static page ──► cart (browser) ──► /api/checkout ──► Stripe Checkout
                                                  /api/webhook ◄── paid
                                                     ├─ flags the piece sold at once (KV)
                                                     ├─ commits the stock change ──► rebuild
                                                     └─ emails Samantha the order
```

| Path | What lives there |
|---|---|
| `content/` | Everything Samantha edits: pieces, collections, pages, policies, shipping rates |
| `src/assets/` | Photographs, exactly as uploaded. Resized at build time |
| `src/pages/` | Pages, and the three API routes under `api/` |
| `src/lib/` | Rules with tests: `checkout.ts`, `stock.ts`, `money.ts` |
| `keystatic.config.ts` | The editor: every field Samantha sees |
| `scripts/` | Squarespace sync, preflight, photo shrinking, redirect check |
| `tests/` | `unit/` (vitest) and `e2e/` (Playwright) |
| `.github/workflows/publish.yml` | Check, build and deploy on every push to `main` |
| `html/`, `css/`, `data/` | Squarespace captures and the product export, kept for reference |

## What is left before launch

1. **Make this repository private.** It is public today; drafts and, later,
   original uploaded photos would be world-readable. See [REVIEW.md](docs/REVIEW.md) §0.
2. **Accounts** — Stripe (Samantha's), domain DNS on Cloudflare, Resend, the
   editor's GitHub App. See [ACCOUNTS.md](docs/ACCOUNTS.md) and [DEPLOY.md](docs/DEPLOY.md).
3. **One real test payment** end to end in Stripe test mode ([VALIDATION.md](docs/VALIDATION.md) §6).
4. **Samantha's numbers and words** — real shipping rates, lead time on
   made-to-order rings, sign-off on the three policies and the sizing page.
5. **Merge to `main`** so the publish workflow starts running.
6. **Cutover**, outside the holiday rush — [DEPLOY.md](docs/DEPLOY.md).
