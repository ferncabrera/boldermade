# bolder — notes for Claude

This repository is the website for **bolder** (boldermade.ca): handmade rings by
Samantha, Toronto. It is a static Astro site plus a small Cloudflare Worker for
checkout. Two people work here:

- **Samantha** owns the shop and is **not a programmer**. With her, speak in
  plain language, never ask her to run a command or read a diff, and describe
  every change as what a customer will see ("alien ring will show $285 and a
  Sold badge"). Say prices in dollars; write them in cents.
- **Fern** is the engineer. The docs in `docs/` are for him.

Samantha also changes the shop herself, in the editor at `/keystatic` on the
site. Each Save there is a commit to `main` in her name. So **start from the
latest `main` every time**: the content may have changed since you last looked.

## Changing what is in the shop

Everything customers read is a file under `content/`. Edit those files; do not
put shop copy in templates.

| To change | Edit |
|---|---|
| A piece (name, price, stock, photos, description) | `content/products/<slug>.mdoc` |
| Collections (e.g. a sale) | `content/collections/<slug>.yaml` |
| Home, Shop, FAQ + About, Customs, Contact | `content/pages/*.yaml` |
| Ring sizing, the three policies | `content/pages/sizing.mdoc`, `content/policies/*.mdoc` |
| Shipping options, and countries shipped to by quote | `content/settings/shipping.yaml` |
| Logo, email, social links, the notices across the top | `content/site.yaml` |

The fields and their meaning are defined in `keystatic.config.ts`. Copy the
shape of an existing file rather than inventing one.

A file the editor has saved looks different from one written by hand: single
quotes, long lines folded with `>-`, empty fields left out. Both are correct.
Do not tidy one into the other — it only makes noise in the history.

### Rules that matter

- **Money is whole cents.** $285 is `28500`. Never a decimal, never dollars.
- **Stock** is the text `"unlimited"` (she can remake it) or a count in quotes:
  `"1"`, and `"0"` once sold. A paid order sets it to `"0"` automatically.
- **A sale** is a `salePrice` (cents) lower than `price`. To end it, delete the
  `salePrice` line. There is no on/off flag. A collection only groups pieces on
  a page: deleting one ends no sale. Take it off its pieces first; a piece
  still listing a deleted collection is a ⚠ note in `build:catalog`, not an
  error, and is shown in no collection.
- **Sizing** is one of `fixed` (one row; `fixedSize` holds the size, blank for
  a pendant), `any` (one row; the customer picks a size), `variants` (one row
  per size, each with its own `size` and `price`), `adjustable` (one row;
  `sizeRange` like `8-9.5`).
- **`status: draft`** hides a piece completely. New pieces start as drafts
  until Samantha says to publish.
- **Sold pieces stay.** Never delete a sold piece; it is her portfolio and it
  holds search traffic. Set stock to `"0"`.
- **The file name is the web address** (`/shop/p/<slug>`). Lowercase letters,
  numbers, hyphens. Never rename a published piece's file. If an address must
  change, add the old one to that piece's `legacySlugs` so it redirects.
- **Never remove an entry from `legacySlugs`.** Each is a redirect from the old
  Squarespace site.
- **Shipping** is a list of options. Each has a `label` (what the customer
  picks), `countries` (two-letter codes), optional `regions` (province codes,
  Canada only), `perOrder` and `perItem` in cents, `pickup`, and an optional
  `note`. A country under `byQuote` cannot be checked out: the cart shows its
  `note` and sends the customer to the contact form. A country is priced or by
  quote, never both.
- **Notices** in `content/site.yaml` are the lines across the top of every
  page. A link is written `[words](/contact)` or `[words](https://…)`.
- **The returns policy has four one-line fields** (`noteOneOff`,
  `noteMadeToOrder`, `noteSale`, `checkoutNote`) that appear on product pages
  and on the payment page. If Samantha changes the policy, change those lines
  to match in the same edit.

### Photos

Photos live at `src/assets/products/<slug>/images/<n>/image.<ext>`, numbered
from 0, and are listed in the piece's `images:` with the full path and an `alt`.
The first is the one shown in the shop.

1. Save each photo at the next number.
2. Run `npm run images:shrink -- src/assets/products/<slug>` (the new photos'
   folder) **before committing**. It shrinks phone photos and removes location
   data. Do not commit a photo that has not been through it — and do not shrink
   photos already in the repository: the ones Samantha adds in the editor stay
   as uploaded on purpose, and rewriting one under her makes the editor refuse
   her next save of that piece.
3. Write `alt` by looking at the photo: what it shows, to someone who cannot
   see it. Not the piece's name again.

Page photos follow the same pattern under `src/assets/<page>/`.

## Checking a change

```bash
npm run build:catalog   # checks every price, stock value and shipping zone; seconds
npm test                # unit tests
npm run test:e2e        # full build + browser tests; run after any code change
```

`build:catalog` must pass before you say a content change is ready. If it
reports a problem, fix the content — do not loosen the rule in
`src/lib/validate.ts` to get past it without Fern. A ⚠ note does not stop a
publish; fix it anyway.

## Publishing

`main` is the live shop, www.boldermade.ca: every commit there is checked, built
and deployed by `.github/workflows/publish.yml` in about three minutes. Work on
a branch cut from the latest `main`, open a pull request to `main`, wait for its
check to pass, then merge when the person you are working with says to publish.
Tell Samantha it takes a few minutes to appear. If a publish fails, nothing is
deployed; the editor's publish bar tells her why, and Fern is emailed if saves
wait half an hour (`docs/DEPLOY.md`, "When a save does not publish").

`staging` is a second branch, published the same way to staging.boldermade.ca:
a private copy of the shop for trying a change before it is live. With
Samantha, call it the practice copy. It has its own editor, which saves to
`staging` and cannot reach the shop.

- What is on `staging` may be a test: a made-up piece, a trial price. The
  shop's content is `main`. Never read the state of the shop from `staging`.
- To put your branch on staging for someone to look at, ask first (it replaces
  what is there), then `git push --force origin HEAD:refs/heads/staging`. If
  you cannot push there, open a pull request from your branch into `staging`.
- A change reaches the shop from your branch, by its own pull request to
  `main`. `docs/DEPLOY.md`, "Staging", has the rest.

## Code

- `worker/` is the server: checkout, the Stripe webhook, the forms. It may
  import the pure modules in `src/lib/` (`checkout.ts`, `stock.ts`, …) and
  `src/generated/*.json`, never `catalog.ts`, `content.ts` or `assets.ts`.
- `src/generated/` is written by `build:catalog`. Do not edit or commit it.
- Analytics goes through `track()` in `src/lib/analytics.ts`; never load an
  analytics or advertising script any other way. The privacy page describes
  what `src/lib/analytics-config.ts` switches on.
- The editor at `/keystatic` is built from `keystatic.config.ts`. In
  `npm run dev` it saves to the files in the checkout. On a deployed site it
  signs in with GitHub and each Save is a commit to that site's own branch,
  `main` on the shop and `staging` on staging (`src/lib/editor-branch.ts`); the
  Worker's only part is the sign-in (`worker/editor.ts`). A field added to
  `keystatic.config.ts` appears wherever that code is deployed, so it can be
  tried on staging first.
- A piece's listing is `src/components/Listing.astro`, shown by both its live
  page and the editor's preview of it (`/shop/preview/<slug>`, drafts
  included, editor only). Change how a listing looks there, never in one of
  the two pages.
- `docs/DEVELOPMENT.md` has the rest.

## Never

- Commit a secret, a `.dev.vars` file, or anything about a customer or an order.
- Merge `staging` into `main`, or open a pull request from it. `staging` holds
  test pieces and practice saves.
- Change which branch publishes to which site, or which branch an editor saves
  to (`publish.yml`, the routes in `wrangler.toml`, `src/lib/editor-branch.ts`),
  without Fern.
- Give the staging Worker a `GITHUB_TOKEN`.
- Tell Samantha to create a branch in the editor. Her saves go to `main`; a
  branch is never published.
