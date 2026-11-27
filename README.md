# boldermade

Migration of [boldermade.ca](https://www.boldermade.ca) — "bolder", handmade
statement rings by Samantha, Toronto — from Squarespace Commerce to a statically
rendered Astro site on Cloudflare, with Stripe Checkout and a git-backed CMS.

## Status

**Storefront built; owner-facing half unfinished; never deployed.** Not ready
for cutover — see the review.

- 🔍 **[docs/REVIEW.md](docs/REVIEW.md)** — November 2026 adversarial review: what works, what does not, what is missing, decisions needed
- ✅ **[docs/VALIDATION.md](docs/VALIDATION.md)** — check the site yourself in 30 minutes
- 🛠 **[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)** — run it locally in three commands
- 🚀 **[docs/DEPLOY.md](docs/DEPLOY.md)** — secrets, Stripe/Resend setup, keeping staging private
- ✍️ **[docs/EDITING.md](docs/EDITING.md)** — Samantha's guide, no jargon
- 📋 **[docs/MIGRATION_PLAN.md](docs/MIGRATION_PLAN.md)** — the plan: current-state
  audit, architecture, decisions and rejected alternatives, SEO/URL mapping,
  phased tasks, cutover runbook, open questions and risk register.

## Quick start

```bash
npm install
npm run fetch:images   # once — pulls product photos into ./tmp-images
npm run dev            # http://localhost:4321  (CMS at /keystatic)
```

## Repository contents

| Path | Purpose |
|---|---|
| `docs/MIGRATION_PLAN.md` | The migration plan |
| `src/` | Astro storefront, API routes, design tokens |
| `content/` | Products and settings, edited through Keystatic |
| `scripts/` | Import, image rescue, preflight, redirect verification |
| `html/`, `css/` | Squarespace captures used for the audit (reference only) |
| `data/` | Squarespace CSV export and derived manifests |

## What blocks launch

From [docs/REVIEW.md](docs/REVIEW.md):

1. Samantha cannot upload photos in the CMS.
2. Nothing publishes a CMS save, and this code is not on `main`.
3. About, FAQ, Customs and policy copy is not editable in the CMS.
4. Checkout does not tie the shipping rate to the destination.
5. Stripe, Resend, the Keystatic GitHub App and DNS on Cloudflare do not exist yet.

Do not cut over during the holiday season.
