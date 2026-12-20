# Account setup — Stripe and Cloudflare

Two tracks you can run **now**, in parallel with the code work. Neither needs
anything from the repo, and neither changes what customers see.

**Never paste a secret into chat, an issue, or a commit.** Keys go in
`.dev.vars` on your machine, in Worker secrets, or in GitHub repo secrets.

---

## Status — 28 November 2026

**Since then:** the shop went live on this setup on 2 December 2026, and the
editor's sign-in has been working since 29 November. The current state and
the record of the switch are in [DEPLOY.md](DEPLOY.md#cutover-checklist). This
page is kept as the account-setup runbook it was.

Everything on this page that can be done before a deploy is done.

| | State |
|---|---|
| DNS | `boldermade.ca` is served by Cloudflare (nameservers `joan` and `titan.ns.cloudflare.com`). Records copied exactly from Squarespace, all DNS-only; the shop is unaffected. DNSSEC off |
| Rollback for DNS | Squarespace's own nameservers, `ns-cloud-b1`…`b4.googledomains.com`. Leave the "Squarespace Defaults" DNS preset alone and keep the domain locked; ignore the transfer-code email |
| Stripe | bolder has **its own account** under Samantha's login (her older account is for unrelated work): activated, bank linked, CAD, receipts on, statement descriptor `BOLDERMADE`. Testing uses the sandbox "Bolder Sandbox". Live keys are not in use anywhere |
| Resend | `boldermade.ca` verified for sending (DKIM, SPF, DMARC) |
| Deploys | `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are repository secrets |
| Staging | Cloudflare Access application "bolder staging" already guards `staging.boldermade.ca`; KV namespace created and in `wrangler.toml` |
| Search | Google Search Console domain property verified under Samantha's Google account, sitemap submitted; Bing imported |
| The editor's sign-in | **Not done.** A GitHub App, three Worker secrets, and a GitHub account for Samantha with write access — [DEPLOY.md](DEPLOY.md#how-the-shop-is-edited), about 15 minutes |

Still open, in order: staging secrets and a sandbox webhook endpoint
([DEPLOY.md](DEPLOY.md)) — staging itself is deployed; the editor's GitHub App
(the row above); Stripe branding and whether
Samantha's home address and phone stay customer-facing in Stripe's public
details (hers to decide); live keys on cutover day.

The rest of this page is the runbook as it was followed, with corrections from
doing it.

---

## Track 1 — Stripe

Stripe's dashboard no longer has a "test mode" toggle; testing happens in a
**sandbox** inside the account (here, "Bolder Sandbox"), which has its own keys.
A sandbox works the moment the account exists, so local validation does not have
to wait for Stripe to verify anyone.

### Today (10 minutes)

1. Create the account at stripe.com. **Country: Canada.** Use the email Samantha
   will keep long-term — the account is hers, and payouts go to her bank.
2. Open or create a **sandbox** (account switcher, top left).
3. In the sandbox: Developers → API keys → reveal the **Secret key** (`sk_test_…`).
4. On your machine, in the repo root, create `.dev.vars` (already gitignored):

   ```
   STRIPE_SECRET_KEY=sk_test_...
   ORDER_NOTIFY_EMAIL=you@example.com
   ```

5. Install the Stripe CLI and run `stripe login`. Then run this from the repo
   root; it prints a `whsec_…` value to add to `.dev.vars` as
   `STRIPE_WEBHOOK_SECRET`:

   ```bash
   stripe listen --api-key "$(grep '^STRIPE_SECRET_KEY=' .dev.vars | cut -d= -f2-)" \
     --events checkout.session.completed,checkout.session.async_payment_succeeded \
     --forward-to localhost:8787/api/webhook
   ```

   The key is passed explicitly because the CLI remembers every account you
   have logged into and can silently listen on the wrong one, and current
   versions refuse to run without `--events`.

That is everything local validation needs.

### This week (Samantha, ~30 minutes, then Stripe takes days)

6. **Activate the account**: legal name, address, date of birth, bank account,
   and identity verification. Stripe may ask for documents. Nothing can be
   charged in live mode until this clears, so it is the long pole — start early.
7. Settings → Business → **Public details**: business name `bolder`, support
   email: the shop's contact address (the one in the editor's *Site details*), website `https://www.boldermade.ca`.
   **Statement descriptor**: what appears on a customer's card statement —
   `BOLDER` or `BOLDERMADE` (5–22 characters).
8. Settings → Business → **Customer emails**: turn on **Successful payments**.
   The order-confirmation page tells customers a receipt is coming; without
   this switch none is sent.
9. Settings → **Branding**: logo and brand colour, so Stripe's checkout page
   looks like hers.
10. Confirm the default currency is **CAD**.

### Not yet

- **Live keys** and the **production webhook** — at cutover, not before.
- **Stripe Tax** — not needed unless she registers for GST/HST. Worth one
  conversation with an accountant: a Canadian business must register once it
  passes the small-supplier threshold.

### What to tell me

Nothing secret. Just: "test key is in `.dev.vars`", and later the statement
descriptor she chose.

---

## Track 2 — Cloudflare DNS

The goal is to move **DNS only**. The site stays on Squarespace, the domain
stays registered at Squarespace, and customers see no change. What it buys:
a staging hostname, Search Console verification, email DNS for order
notifications — and it turns the eventual cutover into one record change with
a five-minute rollback.

> **Timing.** Steps 1–3 are harmless and can be done today. Step 5 — switching
> nameservers — is a real change to a live shop. There is a sale running. Do it
> on a quiet weekday morning, not this weekend.

### Today — prepare (changes nothing)

1. Cloudflare dashboard → **Add a domain** → `boldermade.ca` → **Free** plan.
2. Cloudflare scans the existing records. Open Squarespace → Domains →
   `boldermade.ca` → **DNS settings** side by side and make Cloudflare's list
   match it **exactly**. For a Squarespace-hosted site that is normally four
   `A` records on the root and a `CNAME` on `www`, plus anything else listed.
   **Copy what Squarespace shows, not what any guide says** — including this one.
3. Set every one of those records to **DNS only** (grey cloud, not orange).
   Squarespace issues its own TLS certificate and needs traffic to reach it
   directly; proxying through Cloudflare breaks that.
4. In Squarespace, check whether **DNSSEC** is enabled for the domain. If it is,
   **turn it off and wait a day** before step 5. Changing nameservers with
   DNSSEC still on takes the whole domain offline.

### A quiet weekday — switch

5. Squarespace → Domains → `boldermade.ca` → **Nameservers** → use custom
   nameservers → enter the two Cloudflare gives you.
6. Wait for Cloudflare's "your domain is active" email (minutes to a few hours).
7. Verify nothing changed:

   ```bash
   dig +short NS boldermade.ca          # the two cloudflare.com nameservers
   dig +short www.boldermade.ca         # same answer as before the switch
   curl -sI https://www.boldermade.ca | head -1     # HTTP/2 200
   ```

   Load the shop and put something in the cart. It should be the Squarespace
   site, exactly as before.

**Rollback:** set the nameservers back to Squarespace's in the same panel.

### Once the zone is active

8. **Google Search Console** → add a **Domain** property for `boldermade.ca` →
   it gives you a `TXT` record → add it in Cloudflare DNS. Then submit
   `https://www.boldermade.ca/sitemap.xml`. This starts the baseline the
   project has never had; every week before cutover is data you cannot get later.
9. **Bing Webmaster Tools** → import from Search Console.

### For automated deploys

The publish workflow is written and waiting for these two values
([DEPLOY.md](DEPLOY.md) has the rest of the first-deploy steps).

10. Cloudflare → My Profile → API Tokens → Create token → template **Edit
    Cloudflare Workers**, restricted to this account and the `boldermade.ca`
    zone.
11. GitHub → the repo → Settings → Secrets and variables → Actions → add
    `CLOUDFLARE_API_TOKEN` (the token) and `CLOUDFLARE_ACCOUNT_ID` (the account
    ID from the dashboard sidebar — not a secret, but it lives there too).

### What to tell me

- When the zone is active.
- Staging is configured for `staging.boldermade.ca`; say so if you want a different name.
- Nothing else — the token goes straight into GitHub, not through me.

---

## What turned out differently

- Squarespace does allow custom nameservers for this `.ca` domain. No registrar
  transfer was needed. The domain renews 2027-10-31.
- Cloudflare's DNS import missed one record: an `HTTPS` record on `@` that
  hints Squarespace's addresses. It was added by hand, and removed on cutover
  day (2 December) with the bare domain's other Squarespace records.
- There was no MX or SPF record to preserve.
