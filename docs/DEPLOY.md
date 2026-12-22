# Deploying

For Fern. Samantha never needs this — her guide is [EDITING.md](EDITING.md).
Account creation (Stripe, Cloudflare DNS) is walked through in
[ACCOUNTS.md](ACCOUNTS.md); this page is about what happens after.

---

## Where things stand

| | Status |
|---|---|
| Site, checkout, forms, editor, tests | ✅ 141 unit tests, and the browser tests on both builds (113 on the live shop's, 112 on staging's), locally and on GitHub |
| Publish workflow (`.github/workflows/publish.yml`) | ✅ running on every pull request and every push to `main` (the live shop) or `staging` |
| KV namespace `SOLD` (production) | ✅ `2a050794a499463d95f1d5674f940242` |
| KV namespace `SOLD` (staging) | ✅ `4e608c6c24f4490abbe27616435b9a48` |
| Domain on Cloudflare | ✅ nameservers moved 28 Nov ([ACCOUNTS.md](ACCOUNTS.md)); since 2 Dec `www` is the Worker, and the bare domain redirects to it (the redirect as reported by Fern: a cloud session's network cannot reach the bare domain) |
| Deploy secrets in GitHub | ✅ `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` |
| Cloudflare Access on `staging.boldermade.ca` | ✅ created ahead of the hostname |
| Stripe (sandbox), Resend | ✅ working locally: checkout, webhook, sold-out guard and order email verified by Fern |
| Staging | ✅ `boldermade-staging` at `staging.boldermade.ca` since 28 Nov; built from the `staging` branch, with an editor of its own ([Staging](#staging)) |
| Staging secrets, sandbox webhook, checkout test on staging | ✅ 28 Nov, reported by the account-setup session: a sandbox purchase on staging (bolder bird, size 12), webhook 200, order email received |
| The editor's sign-in (a GitHub App and three secrets) | ✅ working on staging since 29 Nov: sign-in, saves, photos, deleting a piece, a refused save ([VALIDATION.md](VALIDATION.md) §7). Samantha has signed in with her own account |
| Analytics | ✅ 29 Nov: Cloudflare Web Analytics (set to the manual snippet) and Google Analytics 4 (`G-CDE6B2Z2N4`, Search Console linked, 14-month retention); both repository variables set. Counting starts with the first production build |
| The editor's own pages | ✅ live since 2 Dec: [Numbers & links](#the-numbers--links-page) (sales, visitors, searches; all three sources seen with real data on staging) and a [Preview](#previewing-a-piece) of every piece. The preview was tried signed in by Fern on 2 Dec and worked |
| Production | ✅ live at `www.boldermade.ca` since 2 Dec 2026. Checked that day: every page, both analytics tags (once each), the webhook and editor secrets, the sitemap, and all 15 old Squarespace addresses |

Stripe has been exercised for real, locally and on staging. What has not been
seen yet on the live shop is a sale from end to end: a real payment, the order
email, and the stock commit that marks the piece Sold by itself — the open
items of the cutover checklist below.

---

## How publishing works

The branch decides the site:

| Branch | Site | Worker | Build |
|---|---|---|---|
| `main` | the live shop, `www.boldermade.ca` | `boldermade` | indexable, with analytics |
| `staging` | `staging.boldermade.ca`, behind Cloudflare Access | `boldermade-staging` | un-indexable, no analytics |

Every change to either site is a commit to its branch, and a push to either
runs the workflow:

1. install, and check the content (prices, stock, shipping options) — a
   problem in the content stops the run here, spelled out in this step's log
2. shrink oversized photos in the run's own copy, for the build (nothing is
   committed)
3. typecheck, unit tests
4. build
5. browser tests against the built site on the real Workers runtime
6. preflight
7. deploy

If any step fails, nothing is deployed and that site stays as it was. The
editor says so, and why; on the live shop you are emailed if saves wait half an
hour, whatever stopped them ([When a save does not
publish](#when-a-save-does-not-publish)). GitHub also emails whoever pushed.
Pull requests run steps 1–6 and never deploy. A pull
request is built the way the branch it targets will be, so one into `main` is
tested as the live shop, analytics included.

Several pushes in quick succession — Samantha saving three times in a minute —
do not queue up: one run at a time per branch, and a push that arrives while
another waits replaces it, so the newest content always publishes and the runs
in between show as *cancelled*. That is expected.

The workflow never writes to the repository, and it has no setting for what
deploys where: the two branch names are in the workflow file. (Until cutover a
repository variable, `DEPLOY_TARGET`, chose where `main` deployed. It is no
longer read, and can be deleted.)

### What the workflow needs

| Kind | Name | For |
|---|---|---|
| Secret | `CLOUDFLARE_API_TOKEN` | deploying (template "Edit Cloudflare Workers") |
| Secret | `CLOUDFLARE_ACCOUNT_ID` | deploying |
| Variable, optional | `PUBLIC_TURNSTILE_SITE_KEY` | spam check on the forms |
| Variable, optional | `PUBLIC_CF_ANALYTICS_TOKEN` | Cloudflare Web Analytics (production builds only) — [Analytics](#analytics) |
| Variable, optional | `PUBLIC_GA_MEASUREMENT_ID` | Google Analytics 4 (production builds only) — read [Analytics](#analytics) first |
| Variable, optional | `PUBLIC_GSC_VERIFICATION` | Search Console, if you verify by meta tag rather than DNS |
| Variable, optional | `PUBLIC_KEYSTATIC_GITHUB_APP_SLUG` | the editor's GitHub App, by the name in its address; only used to link to its install page |

Without the two secrets the workflow still runs every check and skips the
deploy with a notice.

---

## Staging

`staging.boldermade.ca` is a second, private copy of the shop, for trying
something before it is live: a change to the site, a change to the editor's
forms, or a practice save. It is built from the `staging` branch exactly as the
live shop is built from `main`, by the same workflow, with the same checks.

**What it does not share with the live shop**

| | Live shop | Staging |
|---|---|---|
| Content and code | `main` | `staging` |
| The editor at `/keystatic` saves to | `main` | `staging`; it says **bolder — staging** in its corner |
| Payments | Stripe, live | the Stripe sandbox: test cards, no money |
| Sold-out flags | its own store (KV) | its own store |
| A sale marks the piece sold in the repository | yes, on `main` | never: it has no `GITHUB_TOKEN` and no `GITHUB_REPO` |
| Saves that stay unpublished email Fern | yes, after half an hour | no |
| Order and form emails | to Samantha | to you, from "bolder staging" |
| Analytics, search engines | on | none; and it sits behind Cloudflare Access |

**Each editor is held to its own branch** (`src/lib/editor-branch.ts`).
Keystatic's editor will work on any branch of the repository: it opens the
default branch, `main`, and has a menu for switching. Left alone, staging's
editor would open `main` and its saves would go live. So opening an editor goes
to its own branch, and choosing another one comes straight back. A save on
staging cannot reach the shop, and a save on the shop cannot land on staging,
where it would never be published.

**One rule: nothing is merged from `staging` into `main`.** `staging` holds
test pieces, practice saves and half-finished work. A change reaches the shop
from its own branch. The workflow refuses a pull request from `staging` into
`main`; nothing stops a merge made by hand, so do not make one.

**To try a change on staging**, from its branch (cut from an up-to-date
`main`):

```bash
git push --force origin HEAD:refs/heads/staging
```

Staging is then the live shop plus that branch, and three minutes later it is
at `staging.boldermade.ca`. Try it there, the editor included. When it is
right, open the pull request from the branch into `main` as usual.

The push replaces whatever was on staging, practice saves included. To add a
branch to what is already there instead, open a pull request from it into
`staging` and merge that; this also works from GitHub's website, with no
terminal.

**To make staging a copy of the live shop again**, after a test or when its
content has fallen behind:

```bash
git fetch origin main && git push --force origin origin/main:refs/heads/staging
```

Staging does not follow the shop by itself. A save or a sale on the shop
reaches staging the next time either command above is run. (Following it
automatically would mean the workflow pushing to the repository, and a second
build for every save.)

**To keep something made in staging's editor**, copy that one commit onto a
branch (`git cherry-pick <commit>`) and open a pull request from it.

**Setting it up — once.** Create the branch from `main` with the second
command above; the push publishes it. Staging's Worker keeps its three
`KEYSTATIC_*` secrets, and the editor's GitHub App keeps staging's redirect
URI.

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
`https://staging.boldermade.ca/api/webhook`, events `checkout.session.completed` and `checkout.session.async_payment_succeeded`.
Access must let Stripe through: add a second Access application for the path
`staging.boldermade.ca/api/webhook` with a **Bypass** policy for everyone. The
endpoint verifies Stripe's signature itself.

**7. Run [VALIDATION.md](VALIDATION.md) §6 against staging**, then send
Samantha the link.

To deploy by hand instead of through the workflow:

```bash
npm run deploy:staging     # build (noindex) → preflight → wrangler deploy --env staging
```

That puts your checkout on staging only until the next push to the `staging`
branch, which publishes the branch again.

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
| `CLOUDFLARE_ANALYTICS_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | optional | optional | an API token with *Account Analytics: Read* and nothing else, and the account's ID — [the Numbers & links page](#the-numbers--links-page) |
| `GOOGLE_SERVICE_ACCOUNT` | optional | optional | the key file of the Google service account, whole — [the Numbers & links page](#the-numbers--links-page) |
| `KEYSTATIC_GITHUB_CLIENT_ID` | ✓ | same value | the editor's GitHub App — [below](#how-the-shop-is-edited) |
| `KEYSTATIC_GITHUB_CLIENT_SECRET` | ✓ | same value | the same app |
| `KEYSTATIC_SECRET` | any long random text | a different one | `openssl rand -hex 32` |
| `GITHUB_TOKEN` | **never** | ✓ | see below |

### `GITHUB_TOKEN` — how a sale marks the piece sold

When an order is paid, the webhook flags the piece in KV at once (nobody else
can buy it), then commits `stock: "0"` to that piece's file. The commit triggers
a publish, and a few minutes later the page says Sold with no one having
touched it.

- Create a **fine-grained personal access token**: only this repository,
  permission *Contents: Read and write*, nothing else.
- Fine-grained tokens expire (a year at most). When it lapses nothing breaks:
  the KV flag still blocks a second sale, the order email tells Samantha to
  set the stock to 0 herself, and the Worker emails you once a day that GitHub
  refused it (`worker/watch.ts`). Put the renewal in your calendar anyway.
- Staging must not have it. As a second guard, the staging Worker has no
  `GITHUB_REPO` variable, and the webhook does nothing without one.
- If `main` is ever protected, allow this token's account to push, or the
  commit is refused and the email says so.

To make a piece buyable again after a flag was set by mistake:

```bash
npx wrangler kv key list --binding SOLD --env="" --remote
npx wrangler kv key delete "<slug>:<size>" --binding SOLD --env="" --remote
```

A flag set after a successful stock commit names that commit. Checkout stops
minding it once the live shop is built from that commit or a newer one — after
the publish, however long that takes (`src/lib/sold-flag.ts`) — and KV forgets
it after 90 days. A flag with no commit (the commit failed, or staging, which
never commits) holds until it is cleared as above. Until 7 December a flag was
dropped a day after its commit, which a blocked publish would have outlived.

---

## Stripe

Account creation is in [ACCOUNTS.md](ACCOUNTS.md). On the technical side:

- The site creates Checkout Sessions with inline prices. **No products, prices
  or shipping rates need to exist in the Stripe dashboard.**
- One webhook endpoint per environment, sending `checkout.session.completed` and `checkout.session.async_payment_succeeded`. The
  second only ever arrives for a payment method that settles days later; it is
  subscribed so that turning such a method on can never lose an order.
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

## Analytics

What Squarespace showed in one place now comes from four, each better at its
part. All are free. **Decided 29 November: both site tags on** — Cloudflare Web
Analytics and Google Analytics 4. Neither counts anything until its variable is
set (below), and then only on the live site.

| Squarespace panel | Now | Needs |
|---|---|---|
| Sales, revenue, orders, refunds | **Stripe** dashboard and phone app — the record of what was actually paid | nothing; it is on |
| Search keywords | **Google Search Console** | nothing; verified, under Samantha's Google account |
| Traffic, sources, countries, devices, popular pages | **Cloudflare Web Analytics** — no cookies, counts every visitor | a token (below) |
| Purchase funnel, sales by product, traffic → sales, form conversions | **Google Analytics 4** | a measurement ID (below) |

Both site tags are left out of staging builds, the editor's page, and the test
browser, so only real visits to the real shop are counted.

### Cloudflare Web Analytics — recommended, no trade-off

1. Cloudflare dashboard → Analytics & Logs → **Web Analytics**. Because the
   domain is on Cloudflare, `boldermade.ca` is likely already there, switched
   on by Cloudflare itself; otherwise **Add a site**. Open it with **Manage
   site**.
2. Under *Real User Measurements (RUM)* choose **Enable with JS Snippet
   installation** → **Update**. The other "Enable" choices make Cloudflare
   inject its own copy into every page of the zone — staging and the editor
   included — on top of the site's, and the privacy page would not know about
   it. (As found on 29 November it was set to *Enable, excluding visitor data
   in the EU*.)
3. Expand **Advanced Options**. Cloudflare shows a whole snippet; the site
   needs only the **token** in it, the 32 letters and digits in
   `data-cf-beacon='{"token": "…"}'`. A snippet for `boldermade.ca` also works
   on `www.`.
4. Repository variable `PUBLIC_CF_ANALYTICS_TOKEN` = the token alone. Anything
   else, the whole snippet included, is left out of the build with a warning
   in its log. The site writes its own tag, the same as Cloudflare's snippet.
   It is in every page of the live shop from the next publish; never in
   staging's.

To let Samantha see it without the rest of the Cloudflare account: Manage
Account → Members → invite her with the read-only *Analytics* role.

### Google Analytics 4 — on; the cookie trade-off, as accepted

**What it adds:** the path from looking at a piece to buying it. The shop
reports five moments (`src/lib/analytics.ts`): a piece viewed, added to or
removed from the cart, checkout begun, purchase, and a form sent. In GA4 those
fill *Reports → Monetization* (what was viewed, carted and bought, revenue by
piece, the purchase journey) with no further setup.

**What it costs:** Google Analytics sets cookies. The site has no cookie
banner, and the privacy policy used to say "no tracking cookies". So:

- Where the law asks for a yes before an analytics cookie — the EU and EEA,
  the UK, Switzerland and Quebec — the answer is fixed at "no": no cookie is
  set, Google gets page views it cannot join into visits, and those visitors
  are close to invisible in GA4. Cloudflare Web Analytics still counts them.
  The list is `CONSENT_FIRST_REGIONS` in `src/lib/analytics-config.ts`.
- Everywhere else (the rest of Canada, the US, Australia…) the cookies are set
  without asking. Advertising features and Google Signals are off.
- The privacy page writes its own Analytics section from what is switched on,
  so it stays true either way. Samantha should read it once GA is on.

I am not a lawyer, and "Quebec needs a yes first" is a cautious reading of Law
25, not advice. If she later wants those visitors counted properly, the next
step is a consent banner. If she would rather set no cookies at all, unset
`PUBLIC_GA_MEASUREMENT_ID`: Cloudflare plus Stripe still answers "how many
came, and what sold", and the privacy page follows on the next publish.

**To switch it on:**

1. analytics.google.com, **signed in as Samantha** (the account that owns
   Search Console) → create an account and a property `bolder`: time zone
   Toronto, currency CAD → a **Web** data stream for `https://www.boldermade.ca`.
   Leave *Enhanced measurement* on.
2. Copy the **Measurement ID** (`G-…`) → repository variable
   `PUBLIC_GA_MEASUREMENT_ID`. Not the `GTM-…` ID: since 2026 Google may say
   *"Your Google tag has been upgraded to a Tag Manager container"* and show
   a `GTM-` container whose destination is the data stream. The `G-` ID is
   the stream's (Admin → Data streams). A value that is not `G-…` is ignored,
   with a warning in the build log. Ignore Tag Manager's *Finish connecting
   your website* and *Install Tag Manager*: the site loads the Google tag
   itself, and must not load it a second way.
3. In the property's Admin (menu names move; these are where they were):
   - *Unwanted referrals* — **not needed.** The site marks a visit arriving
     from `stripe.com` (a customer back from paying) with `ignore_referrer`,
     which is what that list does, so a sale stays credited to wherever the
     customer came from. After the Tag Manager upgrade the list may not even
     be offered.
   - *Data collection and modification → Data retention*: 14 months instead
     of the default 2.
   - *Product links → Search Console links*: link the property.
   - Leave *Google Signals* off.
4. After the next publish: open the shop, look at a piece, add it to the cart.
   GA4 → Reports → **Realtime** shows `view_item` and `add_to_cart` within a
   minute.

**How far to trust its sales figure:** a purchase is reported by the customer's
browser when Stripe sends them back to the thank-you page. A customer who
closes the tab on Stripe's receipt, or blocks analytics, is a sale GA4 never
hears about. **Stripe is the record of money; GA4 is for proportions** — which
pieces get looked at, and where buyers come from.

---

## How the shop is edited

Content is files in this repository, and a change to the shop is a commit to
`main`. There are three ways to make one, and they all write the same files:

- **The editor**, at `www.boldermade.ca/keystatic`. A form for every piece,
  page, policy and shipping option. Samantha signs in with her GitHub account;
  each **Save** is a commit to `main` in her name, and the publish workflow
  takes it from there. This is her main route ([EDITING.md](EDITING.md)).
- **Asking Claude**, for anything the forms make tedious (twenty prices at
  once) or cannot do. `CLAUDE.md` gives the session the rules.
- **By hand**, or `npm run dev` and the same editor at
  `localhost:4321/keystatic`, where Save writes to your checkout and nothing is
  committed.

Whichever is used, the publish workflow checks the content before building, so
a wrong price or stock value stops there rather than reaching the shop. The
editor's forms refuse the common ones (a price typed in dollars, a stock that
is not a number) before Save.

### What the editor is, and is not

- One static page (`src/pages/keystatic.astro`) and a 2.7 MB script that only
  that page loads. No shop page links to it, it is `noindex`, and `robots.txt`
  disallows it.
- Once signed in, the browser talks to GitHub directly. The Worker's part is
  three small requests under `/api/keystatic/github/` — start the sign-in,
  finish it, renew it — using Keystatic's own handler (`worker/editor.ts`).
  The Worker never reads or writes content.
- **Who may edit is decided by GitHub**, not by this site: a person needs write
  access to this repository. Anyone can load the page and press "Log in with
  GitHub"; without that access they reach a "repository not found" screen.
- The shop's content is `main`, and only the shop's editor saves to it.
  Staging has the same editor on its own branch, for trying things
  ([Staging](#staging)).

### The Numbers & links page

The first entry in the editor's menu is not content. It shows the shop's
numbers and two sets of links: Samantha's, and under "For Fern: running the
site", every console the site depends on (`src/lib/admin-links.ts`).

- **Where it lives.** Keystatic has no way to add a page of one's own, but a
  field may show anything. So it is a singleton whose one field shows the panel
  (`src/components/Overview.ts`) and saves nothing; `content/settings/overview.yaml`
  exists, empty, only so the editor does not call the page unsaved.
- **The numbers** come from `GET /api/admin/overview` (`worker/admin.ts`):
  Stripe's payments for the last 60 days added up (`src/lib/shop-summary.ts`),
  its balance, its last five completed checkouts by piece, and counts from the
  built catalogue. Totals and piece names only; nothing about a customer.
- **Who may see them** is who may edit the shop. The Worker takes the GitHub
  token the editor keeps in its cookie and asks GitHub whether its owner can
  write to this repository. No cookie: 401. Cannot write: 403. In `npm run dev`
  there is no sign-in, and `DEV_NO_SIGN_IN`, set only by the dev server, skips
  the question.
- **On staging** the numbers are Stripe's sandbox, and the page says so.
- **Visitors** come from Cloudflare Web Analytics (`worker/cloudflare.ts`),
  through its GraphQL API, with a token that can only read analytics. Only
  `www.boldermade.ca` is asked about, without the editor's pages. Cloudflare
  samples one page view in ten at this size, so small numbers come in tens.
  The query was run against the real account on 2 December.
- **The buying steps and searches** come from Google (`worker/google.ts`), read as a
  service account: `boldermade-dashboard@boldermade.iam.gserviceaccount.com`,
  in the Google Cloud project `boldermade`, with the Analytics Data and Search
  Console APIs enabled. It is a Viewer on the Analytics property (`566244654`)
  and a user of the Search Console property `sc-domain:boldermade.ca`. Its key
  file is the secret `GOOGLE_SERVICE_ACCOUNT`:
  `cat key.json | npx wrangler secret put GOOGLE_SERVICE_ACCOUNT --env staging`
  (and `--env=""`). Without it both sections are simply absent. When Google
  refuses, the page says which report is missing, and Google's own reason is in
  the raw answer (the last developer link) and in the Worker's logs.
- Cloudflare's links use its `?to=/:account/…` form, so no account number is in
  the repository.

### Previewing a piece

Each piece in the editor has a **Preview** button (`previewUrl` in
`keystatic.config.ts`) that opens `/shop/preview/<slug>`: its listing as the
shop shows it, for drafts too.

- **No second design.** A listing is one component, `src/components/Listing.astro`.
  The live page (`src/pages/shop/p/[slug].astro`) and the preview
  (`src/pages/shop/preview/[slug].astro`) both show it, so a change to how a
  listing looks lands in both. A browser test compares the two, tag for tag,
  for every published piece.
- **A static page, like the rest.** It shows the last Save once that Save has
  been built, not what is typed in the form. Showing unsaved edits would mean
  rendering the template on a server for each request, or building the listing
  a second time in the editor; both were set aside (2 December).
- **Private.** The path is in `run_worker_first`, and the Worker serves it only
  to someone who may edit the shop (`worker/preview.ts`, the same check as the
  numbers page). Anyone else gets the same "sign in" 404 for every slug, real
  or not. It is `noindex`, in no sitemap, disallowed in `robots.txt`, carries
  no analytics, and its buying controls are `inert`.
- **It knows whether it is current.** The page carries the commit it was built
  from (`GITHUB_SHA`). Every 20 seconds it asks `GET /api/admin/build` whether
  that is still the branch's newest commit; when it is not, it says the save is
  being built and reloads itself once the new build is being served.
- A piece saved for the first time has no preview until that Save is built; the
  Worker answers "being built" and retries by itself.
- Drafts' photos are now resized by the build, as published pieces' are.

### Samantha's process

**For the shop: one editor, one branch** (decided 29 November). She edits at
`www.boldermade.ca/keystatic`; every Save is a commit to `main`, checked and
live in about three minutes, as on Squarespace. A new piece stays on *Draft*
until she publishes it. A save that fails the checks deploys nothing, and the
editor tells her why. Bulk changes and undoing go through Claude, on a branch and a pull
request. She never creates a branch.

**Staging is for trying things, hers included** (decided 2 December; the first
plan switched staging's editor off at launch). `staging.boldermade.ca/keystatic`
is the same editor on a copy of the shop. It is labelled, it saves to the
`staging` branch, and nothing in it reaches a customer. She can practise there,
and it is where a change to the site or to the editor's forms is shown to her
before it is live ([Staging](#staging)). What she does on staging stays on
staging: to make a change real she makes it in the shop's editor.

**Why her saves do not go through staging first** (a preview branch, published
by merging it into `main`): publishing would become merging a pull request on
GitHub; the branch would fall behind `main` with every sale's stock commit, and
merging it back is the "changed underneath you" conflict of the editor's
trap, only bigger; and what a preview would catch, the content checks already
stop, with *Draft* for "not ready yet". What she gives up is seeing her own
change on a page before it is live. She can still try it on staging first and
then repeat it on the shop.

Squarespace was the shop until 2 December 2026. Nothing is edited there any
more, and `npm run sync`, which copied from it, has nothing left to read.

### Setting it up — once

The order matters: the secrets go on before the app is installed, because
installing it signs you straight in.

**1. Create a GitHub App.** Signed in as the repository's owner:
https://github.com/settings/apps/new (Settings → Developer settings → GitHub
Apps → New GitHub App).

| Field | Value |
|---|---|
| GitHub App name | anything unused, e.g. `bolder editor` |
| Homepage URL | `https://www.boldermade.ca/keystatic` |
| Redirect URI (older guides, Keystatic's included, call it *Callback URL*) | `https://staging.boldermade.ca/api/keystatic/github/oauth/callback` — **first**: installing the app sends you to the first one |
| A second redirect URI | `https://www.boldermade.ca/api/keystatic/github/oauth/callback`. If the form offers no way to add a second, add it later on the app's settings page; it is not needed until cutover |
| Allow wildcard matching | **off** |
| Expire user authorization tokens | **on** (the default). Sign-in fails with "Authorization failed" if it is off |
| Request user authorization (OAuth) during installation | **on** |
| Enable Device Flow, Setup URL, Redirect on update | off / blank |
| Webhook → Active | **off** (the Webhook URL and Secret fields then do not matter) |
| Subscribe to events | nothing |
| Repository permissions | **Contents: Read and write**, **Pull requests: Read-only**, **Checks: Read-only** (the editor's publish bar reads why a publish failed), Metadata: Read-only (set for you). Nothing else |
| Where can this GitHub App be installed? | **Any account** |

"Any account" is deliberate. Since June 2025 a private app owned by a personal
account can only be signed into by that account
([GitHub changelog](https://github.blog/changelog/2025-06-24-security-updates-for-apps-and-api-access)),
so Samantha could not use it. A public app grants nothing by itself: a sign-in can only reach a
repository where the app is installed *and* which that person can already
write to.

**2. From the app's page:** copy the **Client ID**, press **Generate a new
client secret** and copy it (shown once), and note the app's short name — the
last part of its public address, `github.com/apps/<this>`. No private key is
needed.

**3. Give the staging Worker the three secrets** (never in a file, never in
chat), from this repository's folder:

```bash
npx wrangler secret put KEYSTATIC_GITHUB_CLIENT_ID --env staging       # paste the Client ID
npx wrangler secret put KEYSTATIC_GITHUB_CLIENT_SECRET --env staging   # paste the client secret
openssl rand -hex 32 | npx wrangler secret put KEYSTATIC_SECRET --env staging
```

The last line makes up the session key and stores it without it ever being
shown. It must be **at least 32 characters** (this gives 64); a shorter one is
refused with a message saying so. Without `openssl`:
`node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" | npx wrangler secret put KEYSTATIC_SECRET --env staging`.
Or in the dashboard: Workers & Pages → `boldermade-staging` → Settings →
Variables and Secrets → Add, type *Secret*. A secret takes effect at once — no
deploy — and later deploys keep it.

Production has the same three, set with `--env=""` on 2 December: the same
client ID and secret, and a `KEYSTATIC_SECRET` of its own.

**4. Install it:** the app's page → **Install App** → the account that owns
this repository → **Only select repositories** → `boldermade` → Install.
GitHub then asks you to authorise the app and sends you to staging's callback:
you land in the editor at `staging.boldermade.ca/keystatic`, signed in.
(Cloudflare Access may ask you to log in on the way; that is fine.)

**5. Set the repository variable `PUBLIC_KEYSTATIC_GITHUB_APP_SLUG`** to the
short name from step 2 (GitHub → Settings → Secrets and variables → Actions →
Variables). The editor works without it, but if the app is ever not installed
on the repository, the "install it" links the editor shows go nowhere. It is
read at build time, so it takes effect on the next publish.

**6. Samantha:** a GitHub account of her own (free). GitHub may ask her to
turn on two-step sign-in; a passkey on her phone is the easiest. Then this
repository → Settings → Collaborators → **Add people** → her username, and she
accepts the emailed invitation. On a repository owned by a personal account
there is no role to choose: a collaborator can push, which is what Save needs.
She signs in with **Log in with GitHub** → **Authorize**; she installs nothing.
To use the editor on *staging* she must also be on the Cloudflare Access list
for `staging.boldermade.ca`; the live site needs neither.

**7. Do not require pull requests on `main`.** A branch rule that blocks direct
pushes blocks her Save too.

**If it does not work:**

| You see | Cause |
|---|---|
| `{"error":"The editor’s sign-in is not set up yet."}` | one of the three secrets is missing, or misnamed (step 3) |
| `…KEYSTATIC_SECRET must be at least 32 characters` | step 3, last line |
| GitHub: "The redirect_uri is not associated with this application" | a redirect URI is mistyped or missing (step 1) |
| "Authorization failed" | *Expire user authorization tokens* is off, or the client secret is wrong |
| The editor says the repository is not found, or offers to install the app | the app is not installed on `boldermade` (step 4), or the account signed in is not a collaborator (step 6) |
| Save fails with "Resource not accessible by integration" | the app's Contents permission is not *Read and write* |

**Check it** with [VALIDATION.md](VALIDATION.md) §7: sign in on staging, change
something, add a photo, and watch it publish.

The whole sign-in — start, GitHub's return, renewing the session, a tampered
cookie, signing out — has been run on the Workers runtime against a stand-in
for GitHub (29 November). What has not been run is the real GitHub on the
other end; §7 is that test.

### What happens when she presses Save

1. A commit on `main`, authored by her GitHub account.
2. The publish workflow: about three minutes to appear.
3. If a check fails — a sale price above the price, say — nothing is deployed
   and the shop stays exactly as it was. The editor's publish bar tells her
   what to fix, in her words, with a link to each piece (below). GitHub also
   emails her that the run failed, in its own words; EDITING.md tells her she
   can ignore that. Until the content is fixed, later saves do not publish
   either, because every run checks all of it.

Things to know:

- **Photos stay in the repository as uploaded.** Every build shrinks its own
  copy and the site never serves an original, but the original — location
  data included, if her phone records it — is in this repository, and the
  repository is **public** (since 15 December 2026, so that publishing runs
  free). So her phone's camera must not record location: a photo that has it
  is public the moment she saves, and stays in history. None of the 88 photo
  versions committed before that date had a location.
- **Commits are public too, with the author's email.** Each Save is a commit
  in her name. In her GitHub settings (*Emails*), *Keep my email addresses
  private* makes those commits carry a GitHub `noreply` address instead of
  hers; the same goes for anyone committing from their own machine, whose
  `git config user.email` should then be that `noreply` address.
- **"Create a new branch to save changes" — the one trap.** If a commit by
  anyone else touches the piece she has open, her next save of it is refused
  with *"This entry has been updated since it was opened. Create a new branch
  to save changes."* (A commit touching a *different* piece is fine; the
  editor saves on top of it.) A branch is never published, and the editor
  stays on it afterwards; EDITING.md tells her to cancel and reload instead.
  **Seen on 29 November**, caused by the workflow committing a shrunk copy of
  a photo a minute after it was saved — the commonest way it would have
  happened, so the workflow no longer commits anything. What can still cause
  it: the piece she has open selling (production only), or Claude or you
  committing to it while she edits. If she does create a branch: merge it into
  `main` (the editor's branch menu has **Create pull request**), then have her
  pick `main` again in that menu, and delete the branch.
- **The editor rewrites a file in its own style** when it saves: single quotes,
  long lines folded, empty fields dropped. That is harmless — both styles are
  read the same, and `recordSale` edits either without touching the rest.
- **There is no preview.** Save publishes. For a new piece she can leave
  *Status* on Draft until she is ready; for a page there is no draft.
- **Signing out** is "Log out" in the editor's menu. GitHub's sign-in token
  lasts eight hours and the editor renews it by itself for up to six months.

### When a save does not publish

Whatever the reason, nothing is deployed and the site stays as it was. Three
things then make sure somebody knows, and that nothing is sold twice meanwhile.

- **The editor says so, and why.** A card in the corner of every editor page
  (`src/components/PublishBar.ts`) asks `GET /api/admin/publish`
  (`worker/publish.ts`) every 20–30 seconds while the editor is open and in
  view. The Worker compares the commit it was built from
  (`src/generated/build.json`, written by `build:catalog`) with the branch's
  newest, and reads that commit's publish run with her own GitHub sign-in. For
  a content problem it lists `build:catalog`'s reasons, which the run keeps as
  an annotation (`src/lib/annotations.ts`), each piece linked to its page in
  the editor. For anything else — a failing test, the deploy, GitHub itself —
  it tells her it is not her doing. *Details for Fern* links the run. While a
  save is on its way it says *Publishing…*; when everything is live it shows
  nothing.
  Reading runs needs the editor's GitHub App to have **Checks: Read-only**
  (*Setting it up*, step 1). Without it the card can only say that a save is
  not live yet, and its *For Fern* line says the permission is missing.
- **You are emailed** when saves on `main` have waited half an hour. The live
  Worker checks every ten minutes, on a cron (`worker/watch.ts`, `[triggers]`
  in `wrangler.toml`): one email per stoppage, a reminder each day it lasts, one
  when it is over; and one a day while GitHub refuses the Worker's
  `GITHUB_TOKEN`. It runs on Cloudflare, so it fires even when GitHub runs
  nothing at all — on 7 December a billing problem on the account stopped every
  job, and nothing said so. It needs your address as a secret, beside
  `RESEND_API_KEY`:

  ```bash
  npx wrangler secret put ALERT_EMAIL --env=""   # your email address
  ```

  Staging is not watched: its saves are practice, and it has no `GITHUB_TOKEN`.
- **A sale meanwhile is safe.** A sold flag holds until the live build contains
  the sale's stock commit, however long that takes ([`GITHUB_TOKEN`](#github_token--how-a-sale-marks-the-piece-sold)).
  A sale also finds the size to lower by its name in the file as it is now, so
  rows added or reordered by a save that is not live yet cannot make it lower
  the wrong size (`src/lib/stock.ts`).

What none of this does is undo her save. An automatic revert was considered
and rejected (7 December): one failed run can cover several saves, a sale's
stock commit among them; a commit made under her open editor is the
"create a new branch" trap of F19; and a failure that is not the content — a
test, the deploy, GitHub — would throw away a good edit. She fixes it with a
normal save, or asks Claude to "undo my last change".

A piece that still lists a deleted collection no longer stops a publish: it is
shown in no collection, and the log notes it with ⚠ (VALIDATION.md, §3).
Deleting a collection does not end a sale either — that is each piece's sale
price.

### To switch the editor off

Delete the three `KEYSTATIC_*` secrets from a Worker
(`npx wrangler secret delete …`). The page still loads; its sign-in button
answers "not set up yet" and nothing can be saved from it. Uninstalling the
GitHub App does the same for both Workers at once.

---

## Cutover checklist

**The switch was made on 2 December 2026.** `www.boldermade.ca` has been this
site since publish run 59 that day. This is the checklist as it was used, kept
as the record, with what happened beside each step. Four things went
differently from the plan; they are marked **⚠** and collected under
[What the day taught](#what-the-day-taught).

Three items are still open, marked ☐ **open**:
a real-card purchase, Samantha's own first changes, and the Squarespace
loose ends.

`DEPLOY_TARGET`, the repository variable these steps set, was the switch on
the day. The workflow no longer reads it: `main` is the live shop
([How publishing works](#how-publishing-works)).

**The week before**

- [x] Stripe account activated in Samantha's name (28 Nov)
- [ ] ☐ **open** A live payment and refund done by hand. Not done before the switch, and no real sale has been recorded since; it is the "real card" step below
- [x] Real shipping rates entered; "provisional" unticked — copied from Squarespace, then settled on 29 November: five options, every parcel tracked (no untracked delivery; Norway in Tracked International with the rest; Oceania a flat $40)
- [x] Policies and sizing page signed off; "Still a draft" unticked on each (29 Nov). Decided then: no ring is resized; ready-made pieces can be returned within 14 days, return shipping paid by the buyer; the sizing page sends people to a ring sizer, not string
- [x] Lead time filled in on made-to-order rings (29 Nov: bolder bird and drippy honey; *toad ring*, a draft, needs one before it is published)
- [x] Production Worker secrets set (2 Dec). Seen from outside: the webhook and the editor's sign-in both answer as configured. `npx wrangler secret list --env=""` showed all eight
- [x] Live-mode Stripe webhook created for `https://www.boldermade.ca/api/webhook` (2 Dec). Its first real delivery will be the first real sale
- [x] Search Console property verified by DNS (28 Nov), and linked to Google Analytics (29 Nov)
- [x] Current rankings exported as a baseline. The domain property, added 27 Nov, held one day. The older `https://www.boldermade.ca/` property had the history (exported 30 Nov): 29 Aug – 28 Nov, 12 clicks and 1,060 impressions, about 4 clicks a month; "bolder" alone 706 impressions at an average position of 6.4; Canada 835 of the impressions and all the clicks; six pages, every one of which resolves on the new site
- [x] Analytics decided and both variables set (29 Nov, [Analytics](#analytics))
- [ ] ☐ **open** Samantha has signed in to the editor (done 29 Nov, on staging) and made a change herself — including one with a photo from her phone — and watched it appear. Her first save is still to come
- [ ] ☐ **open** She has also made one change by asking Claude, so she knows the second route
- [x] Test pieces deleted in the editor (29 Nov)
- [x] The GitHub App has the `https://www.boldermade.ca/api/keystatic/github/oauth/callback` redirect URI (confirmed 29 Nov; the live editor's sign-in redirects to GitHub with it)

**On the day — 2 December**

*Preparation.*

- [x] Search Console exported again: done from the older property, above. The screenshot of Squarespace's own traffic sources was not taken, and cannot be now
- [x] Edge certificate active: `www` has served over HTTPS since the switch
- [x] The live site's build, analytics included, passed the browser tests here before the switch (101 at the time), and has on GitHub in every run since
- [x] `npm run deploy` from Fern's machine created the `boldermade` Worker with no address
- [x] Its eight secrets set
- [x] Stripe live webhook endpoint added, both events
- [x] Stripe live payment methods: cards, wallets and Klarna on
- [x] Redirect Rule created: `boldermade.ca` → `https://www.boldermade.ca` + the path, 301, query string preserved
- [x] **⚠** The production `[[routes]]` block was uncommented, by a commit straight to `main` (`f85d8b4`). Its run (57) failed: a browser test, not the site. Fixed by pull request #18, whose merge became the switch

*The switch.*

- [x] **⚠** `npm run sync` could not be run. By that morning Squarespace's site plan had lapsed and every address answered "Website Expired", so there was nothing to read. The repository had matched Squarespace exactly at the last dry run, 1 Dec 00:30 UTC
- [x] `DEPLOY_TARGET` set to `production`
- [x] **⚠** The production run (59) built, passed its tests and uploaded the site, then failed attaching the address: *"Hostname 'www.boldermade.ca' already has externally managed DNS records … Delete them first [code: 100117]"*. The plan said the deploy would replace Squarespace's `CNAME` by itself. It did not. Fern deleted the `www` `CNAME`, added `www.boldermade.ca` as a custom domain on the Worker in the dashboard (domain `boldermade.ca`, subdomain `www`), and re-ran the job, which passed
- [x] **⚠** Setting Squarespace stock to 0 was not needed: an expired site cannot sell

*Then.*

- [x] ~~Switch off the staging editor~~ Dropped: staging keeps its editor, which saves to the `staging` branch and cannot reach the shop ([Staging](#staging))
- [ ] ☐ **open** Samantha: her bookmark becomes `www.boldermade.ca/keystatic`, and she signs in there once
- [x] The bare domain: one `A` record on `@` set to `192.0.2.1` and proxied, the rest and the `HTTPS` record deleted. As reported by Fern; a cloud session's network cannot reach the bare domain to check
- [x] `npm run verify:redirects -- https://www.boldermade.ca`: all 15 old Squarespace addresses, one 301 each to a 200 (13:39 UTC)
- [ ] ☐ **open** Buy the cheapest piece with a real card (opal shark sz 10, with Local pick-up); within a few minutes its page should say Sold on its own. This is the first real test of the live webhook, the order email and the stock commit. Refund it in Stripe, set its stock back to 1, and clear its flag: `npx wrangler kv key list --binding SOLD --env="" --remote`, then `kv key delete` with the key it lists
- [x] The custom-request form submitted and its email received (as reported by Fern)
- [x] Search Console: `https://www.boldermade.ca/sitemap-index.xml` submitted (as reported by Fern)
- [x] ~~Take the Squarespace site private~~ Moot: it expired by itself

**After**

- [ ] ☐ **open** Watch Search Console coverage and 404s daily until 16 December
- [x] ~~Keep Squarespace paid for one more cycle as the rollback~~ Moot: the site plan lapsed on the day. There is no way back to Squarespace ([Rollback](#rollback))
- [ ] ☐ **open** Check Squarespace → Domains: `boldermade.ca` is **registered there**, separately from the site plan that lapsed. It renews on 31 October 2027 ([ACCOUNTS.md](ACCOUNTS.md)); auto-renew must be on with a working card, or the shop and its email stop with it. Moving the registration to Cloudflare Registrar would end the dependence
- [ ] ☐ **open** Export Squarespace's orders for Samantha's records, if the expired site still allows it — never into this repository
- [ ] ☐ **open** Spam protection on the forms (Cloudflare Turnstile): the code is in place and off; it needs a widget, `PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. Until then: a rate limit, a honeypot and a same-site rule

### What the day taught

For the next time a site is moved onto a Worker's custom domain, or this one
is moved again.

1. **Wrangler does not replace an existing DNS record for a custom domain.**
   Wrangler 4.169 does send "override the existing record" when it is not run
   interactively; Cloudflare's API refused all the same (`100117`). Delete the
   old record first, then deploy or add the domain in the dashboard. In the
   dashboard the domain and the subdomain are two fields: typing
   `www.boldermade.ca` into the first finds nothing.
2. **Test the production configuration before it is the only one.** Two
   things were wrong only in a production build, which GitHub never built
   before the switch: the analytics scripts failing every page test (found 29
   Nov by building it by hand), and, with the production route in
   `wrangler.toml`, `wrangler dev` reporting every request as `www`, which
   broke the editor's sign-in test (found on the day; `--infer-origin-from-routes=false`).
   Pull requests into `main` are now built and tested as the live shop.
3. **A commit straight to `main` is a deploy.** The route commit skipped a
   pull request and its check, so its failure was a red run on `main` during
   the switch.
4. **Know when the old site's plan ends.** Squarespace expired the morning of
   the switch. That removed the sync, the overlap in which both sites answer,
   and the rollback, all at once. Nothing was lost only because the repository
   already matched.
5. **The domain's registration is not the website.** It is still at
   Squarespace and still has to be renewed.

### Rollback

There is no going back to Squarespace: its website plan had lapsed by the
morning of 2 December, and its address answers "Website Expired". (The domain
is still registered there; that is separate, and must be kept renewed.)

If a change breaks the shop, undo the change: revert its commit on `main`, or
ask Claude to "undo the last change". The site as it was is back in about
three minutes. A publish that fails its checks deploys nothing, so the shop
stays on the last version that passed. Orders are in Stripe and are unaffected
either way.
