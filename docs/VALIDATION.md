# Validating the site locally

A walkthrough for checking the current state yourself, in about 30 minutes.
Each step says what you should see. Where the honest answer is "this is broken
or missing", it says that too — those are listed in [REVIEW.md](REVIEW.md).

Steps 1–5 were run exactly as written during the November review. Step 6
(Stripe) could not be run there and is the one part you would be first to try.

---

## 0. Setup

```bash
git checkout claude/brave-shannon-x8464v && git pull
npm ci
ls tmp-images/products | wc -l     # expect 12. If not: npm run fetch:images
```

Node 22.6 or newer is required (you are on 24).

---

## 1. The storefront — `npm run dev`

Open http://localhost:4321. No accounts or keys are needed.

| Open | You should see |
|---|---|
| `/` | A ring photograph in the hero beside the headline; eight rings in a 4 × 2 grid |
| `/shop` | Ten rings. The two **Sold** ones (textured citrine, jelly bean opal) are last and dimmed |
| `/shop/p/opal-shark-sz-10` | Fixed size: "Size 10", no size picker, $300 |
| `/shop/p/bolder-bird` | Size picker with prices — $290 at 7 up to $340 at 12 |
| `/shop/p/drippy-honey` | Size picker 4–13, one price ($275) whatever the size |
| `/shop/p/ruby-tiger-sz-9-5` | ~~$245~~ **$215** and a Sale badge |
| `/shop/p/leap-ring-sz-10` | "One of a kind" badge |
| `/shop/p/traveling-stones-adjustable-sz-8-9-5` | **404** — it is a draft |
| `/custom-work` | Samantha's form, field for field; "*customs take 4-6 weeks…" under the heading |
| `/about` | Her seven FAQs and the "about bolder" text, word for word |
| `/policies/shipping`, `/sizing` | A red **Draft** notice on each |

Narrow the window to phone width: the grid drops to two columns, the customs
form moves above the notes, the header still fits on one line.

**Known gaps you will notice:** no gallery on the customs page, no video on the
FAQ page, a text wordmark instead of her logo.

### The cart

1. On **bolder bird**, press *Add to cart* without choosing a size → it asks for one.
2. Choose **12**, add → the drawer opens showing **$340**.
3. Press **+** → subtotal **$680**, the header badge reads 2.
4. On **leap ring**, add → its **+** button is disabled (stock is 1).
5. Press **Esc** → the drawer closes and focus returns to the Cart button.
6. Press *Checkout* → "Payments are not configured yet." That is correct here.

---

## 2. The CMS — still `npm run dev`

Open http://localhost:4321/keystatic. In dev it runs in local mode: no login,
and saves write straight to `content/`.

| Try | You should see |
|---|---|
| Rings → ruby tiger → clear **Sale price** → Save | The product page shows $245 with no Sale badge |
| Rings → leap ring → Stock `0` → Save | A Sold badge; the buy button reads "Sold" |
| Rings → mirrored teardrop → Status **Published** → Save | It appears in `/shop` |
| Settings → Shipping → change a rate → Save | **Nothing changes** on `/policies/shipping` until you run `npm run build:catalog` — the dev server does not regenerate the frozen catalogue (REVIEW P2-3) |
| Rings → any ring → Photos | A text box asking for an "Image key". **There is no way to upload a photo** (REVIEW P0-1) |
| Look for About, FAQ, Customs | **They are not there** (REVIEW P0-3) |

Then `git diff content/` to see exactly what the CMS wrote, and
`git checkout -- content/` to undo it.

---

## 3. Build and static checks

```bash
npm run build        # ends "Complete!"; logs 15 redirects
npm run typecheck    # no output
npm run check        # 0 errors, 0 warnings, 0 hints
npm run preflight    # "Preflight passed" with 5 warnings
```

The five warnings are provisional shipping rates and four draft pages. They are
launch blockers, not build blockers.

---

## 4. The production build on the real runtime

This is the test that matters. `npm run dev` is Astro's dev server; this is the
same `workerd` runtime Cloudflare runs.

```bash
npm run dev:worker        # http://localhost:8787
```

Product photos will be missing: the local R2 bucket starts empty. To fill it
from the photos you already have (about two minutes):

```bash
find tmp-images -type f | while read -r f; do
  npx wrangler r2 object put "boldermade-images/${f#tmp-images/}" \
    --file "$f" --content-type image/jpeg --local
done
```

In a second terminal:

```bash
B=http://localhost:8787

# Canonical URLs answer directly — this was a 307 before the November fix
curl -sI $B/shop | head -1                         # HTTP/1.1 200 OK
curl -sI $B/shop/ | grep -i -E '^HTTP|^location'   # 307 → /shop

# Every old Squarespace URL lands in one hop
node --experimental-strip-types scripts/verify-redirects.ts $B
#   → All 15 redirects OK

# Unknown pages are real 404s with the styled page
curl -s -o /dev/null -w '%{http_code}\n' $B/nope     # 404

# The server bundle is not downloadable
curl -s -o /dev/null -w '%{http_code}\n' $B/_worker.js/index.js   # 404

# Security headers
curl -sI $B/shop | grep -i -E 'nosniff|referrer|x-frame'

# Images resize; only the width matters
curl -sI -H 'accept: image/avif' "$B/img/products/opal-shark-sz-10/01.jpg?w=640" \
  | grep -i -E '^HTTP|content-type|x-image-transform'    # 200, image/avif
curl -s -o /dev/null -w '%{http_code}\n' "$B/img/products/opal-shark-sz-10/01.jpg?w=641"  # 400
```

Staging mode:

```bash
npm run build:staging && grep -c noindex dist/shop/index.html && cat dist/robots.txt
#   → 1, and "Disallow: /"
npm run preflight      # FAILS on purpose: a staging build with no NOINDEX set
npm run build          # put the production build back
```

---

## 5. SEO spot-checks

View source on `/shop/p/opal-shark-sz-10` and confirm:

- `<title>` — "opal shark sz 10 — bolder"
- `<meta name="description">` — her description
- `<link rel="canonical">` — `https://www.boldermade.ca/shop/p/opal-shark-sz-10`, no trailing slash
- `og:image` — a `/img/products/…` URL
- one `<h1>`
- `application/ld+json` — a `Product` with `price` "300.00", `priceCurrency` "CAD", `InStock`

Paste the page source into Google's Rich Results Test (the "Code" tab) to
confirm the product markup validates. Expect warnings for missing shipping and
return details (REVIEW P2-4).

For performance, run Lighthouse from Chrome DevTools against
`http://localhost:8787/shop`.

---

## 6. Payments — not yet run by anyone

Needs a Stripe account in test mode and the Stripe CLI.

```bash
# .dev.vars  (gitignored)
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...     # printed by the next command
ORDER_NOTIFY_EMAIL=you@example.com
```

```bash
stripe listen --forward-to localhost:8787/api/webhook
npm run dev:worker
```

| Try | Expect |
|---|---|
| Buy **bolder bird, size 12** with card `4242 4242 4242 4242` | Stripe shows **$340.00 CAD**, line item "bolder bird — size 12" |
| Look at the shipping choices | **All three zones are selectable whatever the address.** This is REVIEW P0-4, not a mistake on your part |
| Complete the payment | Redirect to `/checkout/success`; the cart is emptied |
| Buy **leap ring**, then `npx wrangler kv key list --binding SOLD --local` | A key `leap-ring-sz-10:` |
| Try to buy leap ring again | "leap ring sz 10 has just sold." |
| Buy **drippy honey** only, then list the keys again | No new key — made-to-order rings are never flagged |
| `curl -X POST $B/api/checkout -H 'content-type: application/json' -d '{"items":[{"slug":"bolder-bird","size":"12","qty":1,"price":1}]}'` | A Stripe URL still priced at $340 — a price sent by the client is ignored |
| Same with `"size":"99"` | 400, "Please choose a size…" |

If any of these differ, that is a finding — this path has only ever been
reasoned about.

---

## What cannot be validated locally

- Image Transformations on a real Cloudflare zone
- The order and custom-request emails (needs Resend and DNS)
- Keystatic's GitHub login, and whether a save reaches the live site (no pipeline exists)
- Anything compared against the live Squarespace site
