# Validating the site yourself

A walkthrough of the whole thing on your own machine, in about 40 minutes.
Each step says what you should see.

**What has been run.** Steps 0–5 were run exactly as written on 28 November
2026 and passed. Step 6 (a real payment in Stripe's sandbox) was run by Fern the
same day and passed.

---

## 0. Setup

```bash
git checkout claude/brave-shannon-x8464v && git pull
npm install
```

Node 22.6 or newer. No accounts, no keys. If `npm run dev` complains about a
missing module after a pull, you skipped `npm install`.

---

## 1. One command that checks most of it

```bash
npm run test:all
```

| You should see | Meaning |
|---|---|
| `tsc` prints nothing | Types are sound |
| `Tests  71 passed` | Pricing, shipping options, stock edits and the content rules behave |
| `removed … unused original photos` in the build output | Only resized photos are deployed |
| `85 passed` | Cart, forms, webhook, every page and every old address work on the real Workers runtime |

The browser tests need Chromium once: `npx playwright install chromium`.

If this passes, the rest of this page is you seeing it with your own eyes.

---

## 2. The storefront — `npm run dev`

Open http://localhost:4321.

| Open | You should see |
|---|---|
| `/` | Her wax-seal logo in the header and browser tab. Two ringed hands in the hero. Five available pieces |
| `/shop` | Nine pieces: five available, then four **Sold** ones. Tabs: *All*, *before the melt sale* |
| `/shop/before-the-melt-sale` | Only the pieces in that collection |
| `/shop/p/alien-ring` | "One of a kind", $285, Size 9, eight photos with thumbnails |
| `/shop/p/bolder-bird` | A size picker with prices, from $290 |
| `/shop/p/drippy-honey` | A size picker 4–13, $250 whatever the size |
| `/shop/p/opal-shark-sz-10` | ~~$230~~ **$115** and a Sale badge |
| `/shop/p/amethyst-letter-pendant` | A **Sold** button that cannot be pressed |
| `/shop/p/toad-ring` | **404** — it is a draft |
| `/custom-work` | Her gallery, her form field for field, an upload box |
| `/about` | Her FAQs, bio and photos; a short message form at the foot |
| `/policies/shipping`, `/sizing` | A "not signed off yet" note; the rates table says the rates are placeholders |

Narrow the window to phone width: two columns in the shop, the form above the
notes on the customs page, the header on one line.

### The cart

1. On **bolder bird**, press *Add to cart* without choosing a size → it asks for one.
2. Choose the largest size, add → the drawer opens with that size's price.
3. On **alien ring**, add → its **+** is disabled: there is only one.
4. **Shipping to** → choose **Australia**: one option, $40, already chosen.
5. Choose **Canada** → a **Province** list appears and nothing is priced until
   you pick one. Pick **Ontario**: four delivery options, from free pick-up to
   $20 tracked. "Ontario delivery (tracked)" is $10 plus $5 an item. Pick
   **British Columbia** instead and only "Canada-wide, tracked" remains.
6. Choose **United States — by quote**: no total and no Checkout button, only
   Samantha's note and *Ask for a shipping quote*. Press it → the contact form
   opens with the request already written, listing what is in the cart.
7. Reload the page → the cart, the country and the option are remembered.
8. Back on Canada with an option chosen, press *Checkout* → "Payments are not
   configured yet." Correct, without a key.

---

## 3. Changing content — still `npm run dev`

Content is files under `content/`. There are three ways to change them, and
they all end in the same place.

**The form-based editor.** Open http://localhost:4321/keystatic. It exists only
in dev and writes straight to the files in your checkout.

1. **Shop → Pieces → alien ring.** Change the name, Save. `git diff` shows a
   one-line change in `content/products/alien-ring.mdoc`; the page shows the new
   name on refresh. Undo it with `git checkout content/`.
2. **Photos → Add → Choose file**, pick any photo, describe it, Save.
   `git status` shows a new file under `src/assets/products/alien-ring/images/`
   and the product page shows it at once. Undo with
   `git checkout content/ && git clean -fd src/assets/`.
3. **Site → Site details → Notices.** Add one, Save: it appears in the bar
   across the top of every page. `[words](/contact)` in a notice becomes a link.

**By hand, and the safety net.** Open `content/products/alien-ring.mdoc` and
change `price: 28500` to `price: 285`, then:

```bash
npm run build:catalog
#  ✗ 1 problem in the content.
#    • "alien ring" (content/products/alien-ring.mdoc): the price row is priced
#      at $2.85. Prices are in cents — if you meant $285.00, enter 28500.
git checkout content/
```

The same check runs before every build and publish, so that mistake cannot
reach the shop whoever makes it.

**By asking Claude** — how Samantha will do it. [EDITING.md](EDITING.md) is her
guide and `CLAUDE.md` is what the session reads. This has not been tried with
her yet, and sending a photo that way is the part to try first.

---

## 4. The real runtime — `npm run dev:worker`

This builds the site and serves it the way Cloudflare will, at
http://localhost:8787. Redirects, headers and URL shapes only exist here.

```bash
curl -sI localhost:8787/shop/ | head -3
#   307 → /shop                  (no trailing-slash duplicates)
curl -sI localhost:8787/shop/p/7tuvix3lwe4hixbfdwbfm4az1s7awq | head -3
#   301 → /shop/p/opal-shark-sz-10   (an old Squarespace address)
curl -sI localhost:8787/_worker.js/index.js | head -1
#   404                           (the server code is not downloadable)
curl -s localhost:8787/robots.txt
#   Allow: /  and the sitemap line

npm run verify:redirects -- http://localhost:8787
#   All 15 redirects OK
```

The checkout endpoint refuses bad carts before it ever looks for a Stripe key:

```bash
post() { curl -s -X POST localhost:8787/api/checkout -H 'content-type: application/json' -H 'origin: http://localhost:8787' -d "$1"; echo; }
post '{"items":[{"slug":"alien-ring","size":"","qty":1}]}'                    # choose where it is shipping to
post '{"items":[{"slug":"alien-ring","size":"","qty":1}],"country":"BR"}'    # not set up yet
post '{"items":[{"slug":"alien-ring","size":"","qty":3}],"country":"CA"}'    # Only 1 … left
post '{"items":[{"slug":"toad-ring","size":"","qty":1}],"country":"CA"}'     # no longer available (draft)
post '{"items":[{"slug":"alien-ring","size":"","qty":1,"price":1}],"country":"CA"}'   # Payments are not configured — the price sent is ignored
```

---

## 5. Search engines

```bash
npm run build && npm run preflight
```

Preflight passes with warnings you already know about: placeholder shipping
rates and the four draft pages.

In `dist/`:

- `shop/p/alien-ring/index.html` has one `<h1>`, a canonical URL with no
  trailing slash, and a `Product` JSON-LD block priced `285` in `CAD`.
- `sitemap-0.xml` lists the published pieces, the collection and the pages —
  no drafts, no `/cart`.
- `_redirects` has one line per old Squarespace address.
- `_astro/` holds only resized photos (`.webp`, plus `.jpg` copies for link previews and search results) — no original photographs.

---

## 6. Payments

**Run by Fern on 28 November 2026** against bolder's Stripe sandbox, on
`npm run dev:worker`: checkout created (200), the webhook's signature verified
(200), the sold-out guard refused a second purchase of a one-off (409), and the
order email arrived through Resend. The same steps are repeated on staging once
it is deployed.

You need a key from the Stripe **sandbox** ([ACCOUNTS.md](ACCOUNTS.md)) and the
Stripe CLI.

```bash
cp .env.example .dev.vars
# put your sk_test_… key in STRIPE_SECRET_KEY

stripe listen --api-key "$(grep '^STRIPE_SECRET_KEY=' .dev.vars | cut -d= -f2-)" \
  --events checkout.session.completed --forward-to localhost:8787/api/webhook
# copy the whsec_… it prints into STRIPE_WEBHOOK_SECRET in .dev.vars

npm run dev:worker
```

1. Add **alien ring** to the cart, choose **Canada**, **Ontario**, then
   **Canada-wide, tracked**, and press *Checkout*.
   → Stripe's page: alien ring $285.00, "Canada-wide, tracked" $20.00, total
   $305.00 CAD. The country field offers Canada only, and the returns line sits
   beside the Pay button.
2. Pay with `4242 4242 4242 4242`, any future date, any CVC.
   → You land on "Thank you"; the cart is empty.
3. In the `stripe listen` terminal: `checkout.session.completed` → **200**.
4. Try to buy alien ring again → **"alien ring has just sold."**
5. Go back, put bolder bird in the cart and choose **Local pick-up** → Stripe
   asks for no address and adds no shipping; the pick-up note is beside the Pay
   button, and the order email says no address was taken.
6. Choose **Ontario delivery (untracked)** and, on Stripe's page, enter an
   address in another province → it goes through (Stripe can only restrict by
   country), and the order email carries a ⚠ line saying so.
7. Start a checkout for a one-off piece and abandon it. In the Stripe dashboard
   the session expires after 31 minutes, not 24 hours.

To reset: delete `.wrangler/state/` (your local sold flags).

> **Stop `stripe listen` before testing staging.** Local testing and staging
> share one Stripe sandbox, so a `stripe listen` still running on your machine
> receives staging's purchases too: your local Worker handles them as well and
> you get a second order email. It is harmless, and confusing.

If step 1 fails with "Could not start checkout", the terminal running
`dev:worker` shows Stripe's actual complaint.

With `RESEND_API_KEY` and `ORDER_NOTIFY_EMAIL` also set, step 2 sends the order
email, and the forms on `/custom-work` and `/about` deliver.

---

## What cannot be checked on your machine

| | Why | When |
|---|---|---|
| A sale committing the stock change | Needs `GITHUB_TOKEN` on a deployed Worker | Production only, by design |
| Cloudflare Access, real caching, the rate limiter in production | Cloudflare | Staging, now that it is deployed |
| Email deliverability | Needs the domain verified in Resend | After DNS moves |
