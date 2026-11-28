# Deploying

For Fern. Samantha never needs this — her guide is [EDITING.md](EDITING.md).
Account creation (Stripe, Cloudflare DNS) is walked through in
[ACCOUNTS.md](ACCOUNTS.md); this page is about what happens after.

---

## Where things stand

| | Status |
|---|---|
| Site, checkout, forms, tests | ✅ 53 unit + 77 browser tests pass, locally and on GitHub |
| Publish workflow (`.github/workflows/publish.yml`) | ✅ running on every pull request and every push to `main` |
| KV namespace `SOLD` (production) | ✅ `2a050794a499463d95f1d5674f940242` |
| KV namespace `SOLD` (staging) | ✅ `4e608c6c24f4490abbe27616435b9a48` |
| Domain on Cloudflare | ✅ nameservers moved 28 Nov; records still point at Squarespace ([ACCOUNTS.md](ACCOUNTS.md)) |
| Deploy secrets in GitHub | ✅ `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` |
| Cloudflare Access on `staging.boldermade.ca` | ✅ created ahead of the hostname |
| Stripe (sandbox), Resend | ✅ working locally: checkout, webhook, sold-out guard and order email verified by Fern |
| Staging | ✅ `boldermade-staging` deployed to `staging.boldermade.ca` on 28 Nov (first deploy: 3m14s from merge) |
| Staging secrets, sandbox webhook, checkout test on staging | ❌ next — steps 5–7 below |
| Production | ❌ not deployed; its route is commented out |

Stripe has been exercised for real, locally, and the deploy to Cloudflare has
run for real. What has not been seen yet is the deployed Worker doing its job:
steps 5–7 below.

---

## How publishing works

Every change to the shop is a commit to `main`, and a push to `main` runs the
workflow:

1. shrink any oversized new photos and commit them back
2. typecheck, unit tests
3. check the content (prices, stock, shipping zones), then build
4. browser tests against the built site on the real Workers runtime
5. preflight
6. deploy

If any step fails, nothing is deployed and the site stays as it was. GitHub
emails whoever pushed. Pull requests run steps 2–5 and never deploy.

**Where `main` deploys** is one repository variable, `DEPLOY_TARGET`
(GitHub → Settings → Secrets and variables → Actions → Variables):

| `DEPLOY_TARGET` | Deploys to | Build |
|---|---|---|
| unset, or `staging` | Worker `boldermade-staging` → `staging.boldermade.ca` | un-indexable |
| `production` | Worker `boldermade` → the live shop | indexable |

Before cutover it stays unset. Setting it to `production` is part of cutover.

### What the workflow needs

| Kind | Name | For |
|---|---|---|
| Secret | `CLOUDFLARE_API_TOKEN` | deploying (template "Edit Cloudflare Workers") |
| Secret | `CLOUDFLARE_ACCOUNT_ID` | deploying |
| Variable | `DEPLOY_TARGET` | see above |
| Variable, optional | `PUBLIC_TURNSTILE_SITE_KEY` | spam check on the forms |
| Variable, optional | `PUBLIC_CF_ANALYTICS_TOKEN` | Cloudflare Web Analytics (production builds only) |
| Variable, optional | `PUBLIC_GSC_VERIFICATION` | Search Console, if you verify by meta tag rather than DNS |

Without the two secrets the workflow still runs every check and skips the
deploy with a notice.

---

## First deploy to staging

Do these once, in order. The domain must already be active on Cloudflare.

**0. The repository is private.** ✅ Done 28 November. Keep it that way: drafts,
unpublished prices and every sale (as a commit) are in it.

**1. Repository secrets.** ✅ Done.

**2. Staging's own sold-out store.** ✅ Done; the id is in `wrangler.toml`.

**3. Merge to `main`.** ✅ Done. The workflow deployed `boldermade-staging` and
attached `staging.boldermade.ca`.

**4. Cloudflare Access.** ✅ Already in place (application "bolder staging"),
so the first deploy is protected from its first second. Confirm it: open
`staging.boldermade.ca` in a private window and you should get the login page.

**5. Give the staging Worker its secrets** — see [Secrets](#secrets). Use the
Stripe **sandbox** key.

**6. Point a webhook in the Stripe sandbox at it:**
`https://staging.boldermade.ca/api/webhook`, event `checkout.session.completed`.
Access must let Stripe through: add a second Access application for the path
`staging.boldermade.ca/api/webhook` with a **Bypass** policy for everyone. The
endpoint verifies Stripe's signature itself.

**7. Run [VALIDATION.md](VALIDATION.md) §6 against staging**, then send
Samantha the link.

To deploy by hand instead of through the workflow:

```bash
npm run deploy:staging     # build (noindex) → preflight → wrangler deploy --env staging
```

---

## Keeping staging private

A reachable copy of the shop is a duplicate waiting to be indexed, and the
shop is not meant to be browsable before launch. Three layers:

**1. No accidental address.** `workers_dev = false` for both Workers, so
deploying never creates a `*.workers.dev` URL. The only way in is the route.

**2. Cloudflare Access on `staging.boldermade.ca`.** This is the one that keeps
people out.

1. Cloudflare dashboard → Zero Trust → Access → Applications → Add.
2. Self-hosted, domain `staging.boldermade.ca`.
3. Policy: Allow, rule *Emails* → yours and Samantha's.
4. Identity: One-time PIN — she gets a code by email, no account needed.

Free for up to 50 users. Everyone else, crawlers included, sees a login page.

**3. The staging build marks itself un-indexable**: `robots.txt` disallows
everything, every response carries `X-Robots-Tag: noindex`, every page has the
meta tag, and analytics is left out. This is the backstop for a misconfigured
Access policy; it does not stop a person with the link.

Preflight fails if the build and the target disagree in either direction — an
un-indexable build headed for production would de-index the shop, and an
indexable build headed for staging would leak it.

---

## Secrets

None are in the repository. Each Worker has its own; set them with

```bash
npx wrangler secret put <NAME> --env staging     # staging
npx wrangler secret put <NAME> --env=""          # production
```

| Secret | Staging | Production | Comes from |
|---|---|---|---|
| `STRIPE_SECRET_KEY` | test key | live key | Stripe → Developers → API keys |
| `STRIPE_WEBHOOK_SECRET` | test endpoint's | live endpoint's | Stripe → Webhooks → the endpoint |
| `RESEND_API_KEY` | ✓ | ✓ | Resend → API keys |
| `ORDER_NOTIFY_EMAIL` | your address | Samantha's | — |
| `TURNSTILE_SECRET_KEY` | optional | recommended | Cloudflare → Turnstile |
| `GITHUB_TOKEN` | **never** | ✓ | see below |

### `GITHUB_TOKEN` — how a sale marks the piece sold

When an order is paid, the webhook flags the piece in KV at once (nobody else
can buy it), then commits `stock: "0"` to that piece's file. The commit triggers
a publish, and a few minutes later the page says Sold with no one having
touched it.

- Create a **fine-grained personal access token**: only this repository,
  permission *Contents: Read and write*, nothing else.
- Fine-grained tokens expire (a year at most). When it lapses nothing breaks:
  the KV flag still blocks a second sale, and the order email tells Samantha to
  set the stock to 0 herself. Put the renewal in your calendar anyway.
- Staging must not have it. As a second guard, the staging Worker has no
  `GITHUB_REPO` variable, and the webhook does nothing without one.
- If `main` is ever protected, allow this token's account to push, or the
  commit is refused and the email says so.

To make a piece buyable again after a flag was set by mistake:

```bash
npx wrangler kv key list --binding SOLD --env="" --remote
npx wrangler kv key delete "<slug>:<size>" --binding SOLD --env="" --remote
```

Flags set after a successful stock commit expire by themselves after a day.

---

## Stripe

Account creation is in [ACCOUNTS.md](ACCOUNTS.md). On the technical side:

- The site creates Checkout Sessions with inline prices. **No products, prices
  or shipping rates need to exist in the Stripe dashboard.**
- One webhook endpoint per environment, event `checkout.session.completed`.
- Turn on **customer email receipts** (Settings → Emails). The site emails
  Samantha; Stripe emails the customer.
- Shipping: the customer picks the destination in the cart. Stripe is given
  that zone's one rate and will only accept an address in that zone's
  countries. A country that is in no zone cannot check out — add it under
  Shop → Shipping rates.
- No tax is collected, as on Squarespace today. If that changes, it is a
  Stripe Tax setting plus one line in `src/lib/checkout.ts`.

---

## Resend (email)

1. Add the domain `boldermade.ca` in Resend and create the DNS records it
   lists (SPF, DKIM) in Cloudflare. They do not conflict with her Gmail.
2. `MAIL_FROM` in `wrangler.toml` is `orders@boldermade.ca`; it only has to be
   on the verified domain, the mailbox need not exist.
3. Emails go to `ORDER_NOTIFY_EMAIL`. Replies to a form email go to the
   customer who wrote it.

Order emails are a convenience on top of Stripe's own notifications, which she
should also switch on. If Resend is down, the sale and the stock update still
happen.

---

## How the shop is edited

There is no admin page on the deployed site and no login to maintain. Content
is files in this repository, and a change is a commit:

- **Samantha** asks Claude ([EDITING.md](EDITING.md)). She needs a GitHub
  account with write access to this repository and a Claude account connected
  to it. `CLAUDE.md` gives the session the rules.
- **You** can do the same, edit the files directly, or run `npm run dev` and
  use the form-based editor at `/keystatic`, which writes the same files.

Either way the publish workflow checks the content before building, so a wrong
price or stock value stops there rather than reaching the shop.

A browser-based editor for Samantha (Keystatic's GitHub mode) was built and
then removed on 28 November: it needs a GitHub App, OAuth secrets on the Worker
and server-rendered routes, and assisted editing covers the same ground. If it
is ever wanted back, the content model in `keystatic.config.ts` is unchanged;
what is missing is a page and an OAuth route to host it.

> **Try before relying on it:** sending photos to a Claude session and having
> them saved into `src/assets` has not been done yet. Do it once with Samantha
> on a draft piece.

---

## Cutover checklist

The full reasoning is in [MIGRATION_PLAN.md](MIGRATION_PLAN.md) §13. Not during
the holiday season; a quiet weekday morning.

**The week before**

- [ ] Stripe account activated in Samantha's name; a live payment and refund done by hand
- [ ] Real shipping rates entered; "provisional" unticked
- [ ] Policies and sizing page signed off; "Still a draft" unticked on each
- [ ] Lead time filled in on made-to-order rings
- [ ] Production Worker secrets set (live Stripe keys, `GITHUB_TOKEN`)
- [ ] Live-mode Stripe webhook created for `https://www.boldermade.ca/api/webhook`
- [ ] Search Console property verified by DNS; current rankings exported as a baseline
- [ ] Samantha has made a change by asking Claude — including one with a photo — and watched it appear on staging

**On the day**

- [ ] `npm run sync` — bring the repo level with Squarespace one last time; from here she edits only in the new editor
- [ ] `npm run preflight` shows no warnings you have not accepted
- [ ] In Cloudflare DNS: delete the `HTTPS` record on `@` (it hints Squarespace's addresses), and replace the four Squarespace `A` records on `@` with one proxied placeholder (`A @ 192.0.2.1`, orange cloud). Delete the `www` CNAME; the Worker's custom domain creates its own record
- [ ] Add a Redirect Rule: hostname equals `boldermade.ca` → `https://www.boldermade.ca` + the path, 301, preserve query string
- [ ] Uncomment the production `[[routes]]` block in `wrangler.toml`
- [ ] Set `DEPLOY_TARGET` to `production`; push
- [ ] `npm run verify:redirects -- https://www.boldermade.ca`
- [ ] Buy the cheapest piece with a real card; watch it go Sold; refund it; put the stock back
- [ ] Submit the custom-request form; confirm the email arrives
- [ ] Submit `https://www.boldermade.ca/sitemap-index.xml` in Search Console
- [ ] Take the Squarespace site private (do not cancel it yet)

**After**

- [ ] Watch Search Console coverage and 404s daily for two weeks
- [ ] Keep Squarespace paid for one more cycle as the rollback
- [ ] Export Squarespace orders for her records before cancelling — never into this repository

### Rollback

Remove the custom domain from the Worker in the Cloudflare dashboard, switch
the Redirect Rule off, and put back the Squarespace records, all DNS-only:

```
A      @    198.185.159.144, 198.185.159.145, 198.49.23.144, 198.49.23.145
CNAME  www  ext-sq.squarespace.com
HTTPS  @    1 . alpn="h2,http/1.1" ipv4hint=<the four addresses above>
```

Squarespace answers again as soon as DNS does. (Going all the way back to
Squarespace's nameservers is also possible but slower, and should not be
needed.) Orders taken in between are in
Stripe and are unaffected.
