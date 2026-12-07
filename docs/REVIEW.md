# Adversarial review — November 2026

A review of the migration plan, the research behind it, and the code as built,
written to find what is wrong rather than to confirm what is right. Much of
what it criticises is my own earlier work, including claims I made with more
confidence than the evidence supported.

**Reviewed:** 2026-11-27, branch `claude/brave-shannon-x8464v`
**Companion:** [VALIDATION.md](VALIDATION.md) — how to check all of this yourself

---

## 0. What became of this review — 28 November 2026

**Launched 2 December 2026.** What the switch itself turned up is F23–F25 in
§4 and "What the day taught" in [DEPLOY.md](DEPLOY.md#what-the-day-taught).
Of "What is still unproven" below, only the stock commit from the live Worker
(item 4) and Samantha's own editing (item 5) remain: both wait on the first
real sale and her first saves.

Everything below this section is the review as written on the 27th, kept as a
record. This section is the outcome. "Done" means built and covered by a test
that runs on every publish; "wired" means the code is complete and tested
locally but waits on an account that does not exist yet.

### Decisions

| | Decided | Outcome |
|---|---|---|
| **D-A** Photos | A1 — in the repository | Done, and re-examined on the 28th (below). R2, the `/img` route and the upload scripts are deleted. Cloudflare still serves every photo; the repository only stores the originals. Photos saved in the editor stay in the repository as uploaded; each build shrinks its own copy and originals are never deployed. Until 29 November the workflow committed a shrunk copy back, which made the editor refuse the next save of that piece (see the editor section). The repository is private, and must stay so |
| **D-B** Shipping | B1 — destination chosen in the cart | Done. One rate per session, address restricted to that zone |
| **D-C** Publishing | C1 — GitHub Actions | Done. Running on every pull request and push to `main`; the first run caught a real fault (a typecheck that only worked after a build) |
| **D-D** Staging | `staging.boldermade.ca`, separate Worker | Done. Deployed 28 November behind Cloudflare Access |
| **D-E** Editor *(new)* | ~~Local-only; Samantha edits by asking Claude~~ **Reversed the same day:** the editor is on the deployed site again, signed in with GitHub, without the adapter | Built and tested up to GitHub's sign-in page. Signing in and saving need a GitHub App that does not exist yet — see below |

### Findings

| | Finding | Outcome |
|---|---|---|
| P0-1 | Samantha cannot upload photos | **Done.** Verified by uploading through the editor UI, for a piece and for a page |
| P0-2 | Nothing publishes an edit | **Done.** `.github/workflows/publish.yml` deploys every push to `main` |
| P0-3 | Page copy is not editable | **Done.** Home, FAQ + About, Customs, Contact, Sizing, three policies, logo, footer, announcement bar are all content files |
| P0-4 | Shipping not tied to destination | **Done.** `src/lib/checkout.ts`, 21 unit tests, browser test per zone |
| P1-1 | Images and videos only on Squarespace | **Images done** (page photos and logo are in `src/assets`). **Videos still open** — the three FAQ-page videos are not on the new site; I need the original files from Samantha |
| P1-2 | A sale does not update the site | **Wired.** KV flag at once, then a one-line stock commit that triggers a rebuild. Needs `GITHUB_TOKEN` on the production Worker |
| P1-3 | Staging and production share a Worker | **Done.** `[env.staging]`, own KV, no `GITHUB_REPO` |
| P1-4 | No inspiration upload; no abuse control | **Done.** Browser-side shrink to JPEG, email attachment, nothing stored. Rate limit (tested), honeypot (tested), Turnstile (wired, needs keys) |
| P1-5 | Stale data; destructive importer | **Done.** `npm run sync` reads the live shop, reports, and applies with `--write`, keeping repo-owned fields. Two new pieces, sale prices and stock brought in on the 27th |
| P1-6 | Old dependencies, no tests | **Done.** 88 unit and 100 browser tests. Astro 5 → 7, Keystatic 5 → 6, Stripe 18 → 23; `npm audit` reports nothing. The Cloudflare adapter was removed rather than upgraded |
| P1-7 | No way to measure the outcome | **Done; counting starts at launch.** Both accounts created and both variables set on 29 Nov. Cloudflare Web Analytics (visits, no cookies) and Google Analytics 4 (the funnel from viewing a piece to buying it) are each one repository variable; the shop reports a piece viewed, cart changes, checkout begun, purchase and forms sent. GA4 sets cookies, outside the EU/EEA, UK, Switzerland and Quebec — DEPLOY.md, "Analytics". Search Console is verified |
| P1-8 | Copy Samantha has not seen | **Open.** Policies and sizing carry a "Still a draft" tick box she controls; preflight lists them until she unticks it |
| P1-9 | Nothing has run on real infrastructure | **Still true**, and now the main risk. See below |
| P2 | Hardening items | Webhook is idempotent against Stripe's retries; stock edits are byte-preserving; the Worker bundle and original photos are provably not served (tested); hashed assets are cached immutably |

### Photos: repository or R2? — checked again, 28 November

The question was whether photos should go back to Cloudflare R2. Measured on
this branch, with limits taken from Cloudflare's and GitHub's documentation:

| | Today | Limit | Headroom |
|---|---|---|---|
| Original photos in `src/assets` | 79 files, 14 MB (median 110 kB) | GitHub: under 1 GB ideal, under 5 GB strongly recommended; 100 MiB per file | Years — see growth below |
| Files deployed to Cloudflare | 419 | 20,000 per Worker version (free plan) | Room for roughly 4,500 photos at 4 renditions each |
| Largest deployed file | 2.7 MB | 25 MiB | — |
| Worker requests spent serving photos | 0 — static assets are free and unlimited | 100,000 Worker requests a day | Unaffected by traffic |
| Build time for photos | 12 s cold for 330 renditions; under 1 s when cached | — | — |

What going back to R2 would actually involve:

- Keystatic's image field can only write into the repository. R2 means a
  custom upload field, an authenticated upload endpoint, an image-serving
  route, and a local-development stand-in — the pieces deleted on the 27th,
  plus the uploader that was never built. Roughly 500 lines of
  security-sensitive code, for a shop whose owner is not a developer.
- Resizing would go back to Cloudflare's image transformations: 5,000 unique
  transformations a month on the free plan, and **past that, new sizes fail
  rather than bill**. Not close at this size, but it is a way for photos to
  stop appearing that static files do not have.
- Content and photos would live in two places. A commit could point at a photo
  that is not there, and reverting a change would not revert its photos.

Cost is not a factor either way: both are free at this size.

**Verdict: keep photos in the repository.** R2 is the right home for one thing
this site does not have yet — video. If Samantha wants her FAQ videos on the new
site they should go to R2 (or Cloudflare Stream), never into git. Revisit
photos if the catalogue passes a few thousand, or several people upload daily.

**The real cost is history, and visibility.** The workflow shrinks an upload
after it is committed, so the original stays in history: about 30 MB a month if
she uploads full-size phone photos for one new piece, around 360 MB a year. That
reaches GitHub's "ideally under 1 GB" in about three years and is cleared with
one history-rewrite command if it ever matters.

More important: **`ferncabrera/boldermade` is a public repository.** Today that
means every draft piece, unpublished price and unsigned policy is readable by
anyone, and so is every sale (as a "Sold:" commit). Once Samantha uploads from
her phone it also means each original photograph — with whatever location data
the phone recorded — is public from the moment she saves, and stays in history
after the workflow has stripped the working copy. None of the 79 photos there
now carries location data (checked). **The repository was made private on 28 November**, which closes this whether
photos live in git or not. When Claude adds a photo it is shrunk and stripped
*before* it is committed. When Samantha adds one in the editor it is committed
as uploaded and stays that way — the workflow shrinks only its own copy for the
build — so that original, location data included, is in the repository. Keeping the repository private is
therefore a requirement, not a nicety.

### The editor and the adapter — decided 28 November, twice

Upgrading Astro meant upgrading the Cloudflare adapter from 12 to 14, and from
13 the adapter runs the dev server and every on-demand route inside
Cloudflare's runtime. The local editor reads and writes the content files, and
that runtime has no access to them, so the upgrade would have broken the one
editing path that was verified.

Rather than work around the adapter, it was removed:

- The site is a plain static build. `astro build` writes files.
- The three API endpoints are `worker/index.ts`, written against the Workers
  API and bundled by Wrangler. The handlers are the same code as before.

**First decision:** the editor would exist only in `npm run dev`, and Samantha
would edit by asking Claude.

**Second decision, the same day:** Samantha should be able to change her own
site from a screen, as she can on Squarespace, without an assistant in the
loop. The editor is back on the deployed site — and it turned out not to need
the adapter at all:

- Its page is a static page like any other (`src/pages/keystatic.astro`). The
  editor is a browser application; signed in, it reads and commits through
  GitHub's API directly.
- The only server part is the sign-in exchange, three requests. Keystatic
  publishes that handler in a build with no Node dependencies, and
  `worker/editor.ts` is the short file that calls it. It never touches content.
- In `npm run dev` the same editor runs with no sign-in against the files in
  the checkout; that half runs in Node, inside the dev server
  (`src/integrations/dev-api.ts`).

Asking Claude remains, as the second route.

**What this costs, plainly:**

| | |
|---|---|
| A GitHub App to own | Three secrets per Worker, and an app that must stay installed. If either goes, the editor stops and the shop does not notice |
| Samantha needs a GitHub account | She needed one for the Claude route too |
| Save publishes | No preview and no "are you sure". The content check is the safety net: a bad save fails the run, deploys nothing, and emails her something unreadable. The forms now refuse the two commonest slips (dollars typed as cents, a stock that is not a number) before Save |
| The "create a new branch" prompt | **Seen on 29 November**, caused by the workflow committing a shrunk copy of a photo a minute after it was saved. That commit is gone. A sale of the piece she has open, or a commit by Claude or Fern to it, can still cause it; accepting strands her edits on a branch that never publishes. Documented for her and for Fern; not prevented |
| Her GitHub token is readable by scripts on the shop's own pages | The editor keeps its access token in a cookie on `www.boldermade.ca` that JavaScript can read (it has to: the editor calls GitHub from the browser). A script-injection flaw anywhere on the shop could therefore take a token that can write to this repository, valid for up to eight hours. The shop renders no visitor-supplied text into a page, which is why this is acceptable; if that ever changes, move the editor to its own hostname, where the cookie would be out of the shop's reach |
| The sign-in does not check GitHub's `state` value on a plain sign-in | Keystatic's handler, not ours. The worst case is someone being signed in as a *different* GitHub account than they expected, which then has no access to the repository |
| A public GitHub App | Required for a second person to sign in (see DEPLOY.md). It grants nothing to anyone without write access here |
| 2.7 MB of script, and Google Fonts | Loaded by `/keystatic` only. No shop page references either |
| Originals in history | See "Photos" above |

**Untested:** everything after GitHub's sign-in page — the exchange with
GitHub, a save, a photo upload from a phone, the branch prompt.
[VALIDATION.md](VALIDATION.md) §7 is the script for it.

### What is still unproven

1. ~~Stripe has never accepted these parameters.~~ **Closed.** Fern ran
   checkout, the webhook, the sold-out guard and the order email against
   bolder's Stripe sandbox and Resend, locally. To repeat on staging, since the
   Stripe SDK has moved from 18 to 23 since.
2. ~~The publish workflow has never run on GitHub.~~ **Closed.** It has run on
   two pull requests and deployed staging.
3. ~~Nothing has been deployed to Cloudflare.~~ **Closed for staging.** The
   deployed Worker's endpoints, the rate limiter and Access have not been
   exercised yet.
4. **The stock commit from a deployed Worker** to GitHub has not run. The file
   edit is unit-tested; the two API calls around it are not. Production only,
   by design. **Still open after launch**: no real sale has been made yet, so
   the "real card" step of the cutover checklist is its first run.
5. **Samantha's editing flow** has not been tried with her, and sending photos
   to a Claude session and having them land in `src/assets` has not been tried
   at all.

### Still needed from you or Samantha

As of 2 December, after launch (the rest of the 28 November list is done:
staging's secrets and checkout test, the full shipping list, lead times, and
her sign-off on the policies and sizing):

- A real-card purchase and refund on the live shop
- One session with Samantha trying the editing flow, with a photo, and the new Preview button
- The three FAQ videos, if she wants them on the new site
- The Squarespace plan and price — the business case in the plan still rests on an unchecked "≈ CAD $40/month". The plan lapsed on 2 December; the domain's registration there has not

---

## 1. Verdict

The architecture is sound and worth keeping: a static Astro storefront,
Stripe-hosted checkout, content in git. The storefront half is in good shape.

**The project is not close to cutover, and the status I reported in September
overstated it.** Four things the migration exists to deliver do not work:

1. Samantha **cannot add a photo** to a ring. The CMS field is a text box asking
   for an R2 object key.
2. Nothing **publishes** a CMS save. There is no build pipeline, and the code is
   not on `main`.
3. She **cannot edit** About, the FAQs, Customs or the policies. That copy is
   hardcoded in `.astro` files.
4. Checkout lets any customer **pick the cheapest shipping rate** regardless of
   where they live.

A fifth — every canonical URL answering with a 307 redirect — was the most
serious SEO defect in the build. It is fixed in this pass.

None of this argues for abandoning the approach. It argues for re-sequencing:
finish the owner-facing half before anything else, and do not cut over during
the holiday season. Today is Black Friday. January is the right window.

---

## 2. How this was reviewed

| Method | What it covered |
|---|---|
| Clean clone → `npm ci` → build | Reproducibility from nothing |
| `wrangler dev` (the real Workers runtime) | Routing, redirects, 404s, headers, asset exposure, API routes, image pipeline |
| Chromium via Playwright | Cart behaviour end to end; visual review at 1440px and 390px |
| Squarespace captures vs. the new pages | Fidelity of copy, form fields, images |
| Web search | External claims I had marked "verify" and never verified |

**Not testable from here**, and therefore still unproven: anything against real
Cloudflare (R2, Image Transformations, KV, Access), Stripe, Resend, Keystatic in
GitHub mode, and the live Squarespace site (blocked by this environment's
network policy). Nothing in this project has ever been deployed.

---

## 3. Scorecard against the brief

| Goal from the brief | State | Why |
|---|---|---|
| Cheap static hosting | ✅ on track | Builds clean; 4.7 kB of customer JS; free-tier sized |
| Accept payments "as seamlessly as Squarespace" | ⚠️ unproven | Code exists, never run against Stripe; shipping-rate hole (§5 P0-4) |
| SEO stays strong | ⚠️ improved, unmeasured | On-page is now better than Squarespace's. No baseline exists to prove it (§5 P1-7) |
| Samantha adds/edits/removes listings easily | ❌ **not met** | Can edit text and prices. Cannot add photos (§5 P0-1) |
| Samantha edits About / informational pages | ❌ **not met** | Not in the CMS at all (§5 P0-3) |
| Customers not confused by the new UI | ⚠️ unreviewed | Samantha has not seen it; several pages carry copy she did not write |

---

## 4. Fixed in this pass

Each was reproduced first, then verified after the change.

| # | Defect | Evidence | Fix |
|---|---|---|---|
| F1 | **Every canonical URL returned 307.** `/shop`, `/about`, `/custom-work` and all products redirected to a trailing-slash variant; canonicals said no-slash, the sitemap said slash; legacy redirects were two hops | `wrangler dev`: `/shop → 307 /shop/` | `html_handling = "drop-trailing-slash"` + `trailingSlash: 'never'`. Now 200 direct, one-hop legacy redirects, sitemap and canonical agree |
| F2 | **Invented lead time.** "3–4 weeks" appeared on three products, the shipping policy and the order confirmation. Samantha's site says only "customs take 4-6 weeks from deposit to delivery" | Searched captures and CSV | Removed everywhere; field left blank until she supplies a figure |
| F3 | **Custom form did not match hers.** Missing last name, required ring size ("if pendant, NA"), four metals as checkboxes, "how did you hear about bolder" | `html/customs-page.html` | Rebuilt field-for-field with her labels and helper text. Image upload still missing (§6) |
| F4 | **`og:image` pointed at a file that does not exist** on 11 pages, including home and shop | `/og-default.jpg → 404` | Falls back to a real product photo; tag omitted if none |
| F5 | **Unfixable carts.** A line for a sold or unpublished ring vanished from the drawer but was still counted and still failed checkout | Code + browser test | Stale lines are removed with a notice |
| F6 | **Unescaped catalogue text in `innerHTML`.** An alt text containing a quote broke the markup; a crafted cart entry could inject HTML | Browser test | Escaped; lookup ships as inert JSON instead of through `define:vars`, which is also the subject of a critical Astro advisory |
| F7 | **24-hour oversell window.** The plan said two buyers must collide "within the same minute". Wrong: the sold flag is written only on payment, so a one-off ring stayed buyable for the life of any unpaid session | Read of checkout + webhook | Sessions holding a finite-stock ring expire after 31 minutes; quantity capped at stock |
| F8 | Webhook marked made-to-order rings as sold, and acted on unpaid sessions | Code | Finite-stock only; requires `payment_status === 'paid'` |
| F9 | **Free-form image quality.** Any `q` from 40–95 minted a new billable transformation variant | `?q=41`, `?q=57`… all 200 | Width is the only parameter |
| F10 | Muted text failed WCAG AA (4.46 / 4.17 / 3.81 : 1) | Computed | Token darkened: 5.58 / 4.77 : 1 minimum |
| F11 | Fonts loaded from Google: third-party request, visitor IPs sent to Google, not disclosed on the privacy page | Markup | Self-hosted |
| F12 | `.dev.vars` — where the docs say to put Stripe keys — was **not** gitignored, though the docs said it was | `.gitignore` | Ignored |
| F13 | `/sitemap.xml` (Squarespace's path) returned 404 | `wrangler dev` | Redirects to the new index |
| F14 | Paraphrased copy presented as hers on home and customs pages | Captures | Replaced with her FAQ answers verbatim |
| F15 | Empty "Care" disclosure on every product; doubled section spacing; orphaned grid rows; one-column commissions page | Screenshots | Fixed in the styling pass (§8) |
| F16 | `verify-redirects` defaulted to the wrong port and passed two-hop chains | Script | Port corrected; a chain now fails |
| F17 | **CMS saves never appeared in dev.** The catalogue was cached for the life of the process, so an edit in Keystatic changed the file but not the page until the server restarted | Edited a price; page unchanged | Cache disabled in dev; verified an edit shows on the next request |
| F18 | **A new piece with no description could not be published.** Its page had an empty search description, which only a browser test checked, so the publish failed with a message about meta tags — found by Fern's first test piece, 29 Nov | Editor test on staging | Every page falls back to a description of its own (a piece: from its name); unit-tested. The browser test still holds every page to it |
| F19 | **The editor refused a second save of a piece with a new photo** ("create a new branch"), because the workflow committed a shrunk copy of the photo a minute after the first save — 29 Nov | Editor test on staging | The workflow shrinks its own copy for the build and commits nothing; `permissions: contents: read` |
| F20 | **A photo placed inside a description would be shown broken**, and fail the publish: the editor's rich-text fields offered an image button, and saved the picture where the site cannot serve it — 29 Nov, on a draft, so nothing broke | Editor test on staging | Images are switched off in all five rich-text fields; a piece's photos go in its Photos list |
| F21 | **Cloudflare Web Analytics would have counted nothing.** Its repository variable held Cloudflare's whole snippet, not the token in it, and the build put any value into every page's tag unchecked, while the privacy page described it — 29 Nov | PR #13's build log | The build takes only a 32-character token, and leaves anything else out with a warning in its log, as it already did for Google's `G-` ID; unit-tested. The tag now loads the way Cloudflare's current snippet does (`type="module"`) |
| F22 | **After launch, no publish would have gone live.** The browser tests keep the analytics scripts from loading, the browser reports that as a console error, and the every-page test counted it as a fault: on every page, but only in production builds, which no check had built with analytics yet | The browser tests on a production-style build with both tags, 29 Nov: 19 pages failed | The every-page test ignores exactly those two blocked scripts. The same run, with the browser off the network as on GitHub's runners: 101 passed |
| F23 | **The first production deploy could not attach `www`.** The plan said Wrangler would replace Squarespace's `CNAME` in the same step. Cloudflare refused: *"already has externally managed DNS records"* (100117) — 2 Dec, at the switch | Publish run 59 | The record was deleted by hand and the custom domain added in the dashboard; the re-run passed. The checklist now says so. `www` was already showing Squarespace's "Website Expired", so nothing was lost |
| F24 | **With the production route in `wrangler.toml`, the test server claimed to be `www`,** and the editor's sign-in test failed the publish of the route commit — 2 Dec | Publish run 57 | `wrangler dev` is started with `--infer-origin-from-routes=false`. Nothing was deployed by the failed run |
| F25 | **Staging's editor saved to the live shop.** Keystatic opens the repository's default branch, so once `main` was production a save on staging went live — noticed 2 Dec, before anyone saved there | Reading Keystatic's router | Each site's editor is held to its own branch (`src/lib/editor-branch.ts`), staging publishes from a `staging` branch, and the workflow refuses a pull request from it into `main` |
| F26 | **A save that failed its checks was invisible in the editor.** Deleting a collection on staging while five pieces still listed it stopped every staging publish; the editor kept showing the edit and said nothing, and only GitHub's email to whoever saved gave the reason — 3 Dec | Fern, on staging (run 77) | The editor's publish bar says whether the latest save is live, and if not why, in her words, with each piece linked (`worker/publish.ts`, `src/components/PublishBar.ts`); `build:catalog` leaves its reasons on the run as an annotation. A piece listing a deleted collection is now a note, not a problem |
| F27 | **A sold piece could have sold twice while publishing was blocked.** Checkout's only "sold since the build" check was a KV flag dropped a day after the stock commit, on the assumption the commit was live by then; a publish blocked for longer would leave the old stock live and the flag gone — found 6 Dec | Reading `worker/webhook.ts` and `worker/checkout.ts` | The flag names its stock commit and holds until the live build is that commit or newer (`src/lib/sold-flag.ts`, the build's commit in `src/generated/build.json`); a KV refusal after the commit no longer reports the commit as failed. Unit-tested end to end |
| F28 | **A sale could lower the wrong size's stock.** The webhook picked the size row by its position in the catalogue of the last publish, then edited that position in the file as it is now; a row added or reordered by a save not yet live would shift it — found 7 Dec | Independent review of the F27 change | The row is found by its size in the current file (`src/lib/stock.ts`); unit-tested with a reordered file |
| F29 | **Nothing said that GitHub had stopped publishing altogether.** A billing problem on the account stopped every Actions job, including any alert a job could send; a save on `main` would have waited unseen — 7 Dec, staging run 81 | The fix for F26 on staging never started | The live Worker checks every ten minutes, from Cloudflare, that it shows the newest save on `main`, and emails Fern after half an hour, whatever the cause (`worker/watch.ts`) |

---

## 5. Open findings

### P0 — the migration does not meet its brief until these are done

**P0-1 · Samantha cannot upload photos.**
`keystatic.config.ts` models an image as `key: fields.text()` — "Object key in
the R2 bucket". Adding a ring means uploading to R2 with `wrangler` first. The
plan's task 3.4 ("R2 upload path + custom image field") was never built, and
`EDITING.md` describes an "Add your Photos" step that does not exist.
*Needs a decision — see §7, D-A.*

**P0-2 · Nothing publishes an edit.**
No `.github/workflows`, no Workers Builds configuration. In production Keystatic
commits to the default branch and then nothing happens. The "~1–2 minute publish
delay" I described has no mechanism behind it. Separately, this branch is 10
commits ahead of `main` and unmerged, so `main` — the branch Keystatic will
write to — contains no site.

**P0-3 · Page copy is not in the CMS.**
The schema declares a `pages` collection and a `siteSettings` singleton. Neither
has content and nothing reads them. About, the seven FAQs, Customs, Contact,
Sizing and three policies are literals across ten `.astro` files. The brief's
"modify the About Me sections easily" is unmet.

**P0-4 · Shipping rate is not tied to the destination.**
Checkout passes all three zone rates as `shipping_options`. On Stripe-hosted
Checkout those are a list the *customer* chooses from; `allowed_countries` only
limits which addresses are accepted. A buyer in Australia can select "Canada
shipping". The plan's claim that Stripe Checkout "supports per-country shipping
options" was wrong for the hosted flow — dynamic rates exist only for embedded
Checkout. *Needs a decision — D-B.*

### P1 — will cost money, customers or rankings if shipped as-is

**P1-1 · Sixteen images and three videos are still only on Squarespace.**
The rescue manifest covers product photos only. The home hero, the About
portrait, the eight-image customs gallery, the logo files and the favicon were
never fetched; nor were the three "lost ring series" videos the FAQ refers to.
The new customs page has no gallery at all — a real loss on the page that sells
commissions. Same clock as the product photos: gone when the subscription ends.

**P1-2 · A sale does not update the site.**
The webhook flags the variant in KV, which blocks a second checkout. The page
keeps showing "Add to cart" until Samantha sets stock to 0 by hand. And the flag
never clears: there is no expiry and no delete path, so a remade ring reusing a
slug can never be sold again without a CLI command. It is a boolean, so a stock
of 3 would sell exactly once.

**P1-3 · Staging and production are the same Worker.**
`deploy` and `deploy:staging` both publish to the Worker named `boldermade`.
After launch, `npm run deploy:staging` would overwrite the live site with a
build that sends `noindex` on every page. Preflight passes, because the build
and the flag agree with each other. I added this script and described it as a
safety feature.

**P1-4 · Inspiration-image upload is missing; the form has no abuse control.**
Her form has a file upload; the new one tells people to email pictures instead.
The endpoint has a honeypot and length caps only. The plan promised Turnstile
and rate limiting; neither exists. An open endpoint that sends email is a quota
and spam liability.

**P1-5 · The data is ten weeks stale and the importer is destructive.**
CSV, sitemap and captures are from 13 September. Rings sold, added or repriced
since then are not reflected. Re-running the importer rewrites every product
file and preserves only alt text — any description, material or stock edit made
in the CMS is lost. The plan has no step for a final sync, and no rule for which
system is the source of truth between now and cutover.

**P1-6 · Dependencies are two major versions behind, with no tests.**
`npm audit`: 18 advisories in production dependencies, one critical (Astro —
XSS through `define:vars`, a path this site used until today). Astro 5 → 7,
the Cloudflare adapter 12 → 14, Keystatic's Astro integration 5 → 6, Stripe 18
→ 23. There is no test suite; the six bugs found in September and the sixteen
above were all found by hand. No Node version is pinned although the scripts
need ≥ 22.6.

**P1-7 · There is still no way to measure the outcome.**
No Search Console (status unknown — it was the top action item ten weeks ago),
no analytics in the new site. Squarespace's analytics end with the subscription.

**P1-8 · Customer-facing copy Samantha has not seen.**
The returns terms (14 days, 7 days, final sale), privacy policy, sizing guide,
every meta description and all 57 alt texts were written by me. The policy and
sizing pages carry draft notices; the rest do not look provisional.

**P1-9 · Nothing has run on real infrastructure.**
The image pipeline works under local `workerd`, which is encouraging, not
conclusive. Transformations must be enabled on the zone, and the route depends
on the Worker fetching its own hostname. Checkout, the webhook, order email and
the Keystatic GitHub login are all untested against the real services.

### P2 — hardening

| # | Finding |
|---|---|
| P2-1 | Every uncached image costs two Worker invocations (transform + origin). "As fast as a static asset" was an overstatement. Third-party sources put the free transformation allowance at 5,000 unique per month with new variants failing beyond it — unverified against Cloudflare's own docs. Worst case today ≈ 57 × 9 widths × 3 formats ≈ 1,500 |
| P2-2 | No Content-Security-Policy, though the plan lists one |
| P2-3 | `src/generated/*.json` is committed and is not regenerated by `npm run dev`, so prices and shipping shown in dev go stale after a CMS edit |
| P2-4 | Product JSON-LD lacks `shippingDetails` and `hasMerchantReturnPolicy`; Search Console will warn |
| P2-5 | `PUBLIC_KEYSTATIC_GITHUB_APP_SLUG`, required at build for GitHub mode, appears in none of our docs *(now in DEPLOY.md and the workflow. Not required to build; it is only used for links to the app's install page)* |
| P2-6 | The confirmation page says a receipt is on its way; Stripe only sends one if customer emails are enabled in the dashboard |
| P2-7 | The site uses a text wordmark and a placeholder favicon. Her real logo and favicon are among the un-rescued files |
| P2-8 | `materials`, `stone` and `care` are empty for all 12 products |
| P2-9 | Dead code: `findVariant()`, `PUBLIC_SITE_URL`, `PUBLIC_CURRENCY` |

---

## 6. Missing features and unlinked items

Everything that is absent, or present but connected to nothing.

| # | Item | Built | Connected | What is missing | What I need from you |
|---|---|---|---|---|---|
| 1 | **Checkout** | ✅ | ❌ | A Stripe account and keys; never executed | Stripe account in Samantha's name (CAD); test keys in `.dev.vars` |
| 2 | **Shipping at checkout** | ⚠️ | ❌ | Zone enforcement (P0-4); real rates | Decision D-B; her actual zones and prices |
| 3 | **Stripe webhook** | ✅ | ❌ | Endpoint registered in Stripe; signing secret | Follows from 1 |
| 4 | **Order email to Samantha** | ✅ | ❌ | Resend account; DNS records on `boldermade.ca` | Resend account; DNS access. Or decide Stripe's own notifications are enough and drop this |
| 5 | **Custom-request email** | ✅ | ❌ | Same Resend dependency | Same as 4 |
| 6 | **Inspiration-image upload** | ❌ | — | Not built | Go-ahead. Proposed: downscale in the browser, attach to the email; no storage |
| 7 | **Form spam protection** | ❌ | — | Turnstile + rate limit | A Turnstile site key and secret (free) |
| 8 | **Photo upload in the CMS** | ❌ | — | Not built (P0-1) | Decision D-A |
| 9 | **Editable pages in the CMS** | ❌ | — | Not built (P0-3) | Go-ahead; no decision needed |
| 10 | **Publish pipeline** | ❌ | — | CI that builds and deploys on push to `main` | Decision D-C; a Cloudflare API token stored as a repo secret; merge to `main` |
| 11 | **CMS login in production** | ⚠️ | ❌ | GitHub App; Samantha's GitHub account | You create the App and invite her |
| 12 | **Staging site** | ❌ | — | A hostname; a separate Worker (P1-3) | Decision D-D |
| 13 | **Domain and DNS** | ❌ | — | Nameservers still at Squarespace | Registrar login; go-ahead on DNS-first (§7) |
| 14 | **Sold-out automation** | ⚠️ | ❌ | Site does not update after a sale (P1-2) | Go-ahead. Proposed: webhook commits the stock change |
| 15 | **Page images, logo, favicon, videos** | ❌ | — | Not rescued (P1-1) | I extend the manifest; you run `fetch:images`. Where the videos are hosted |
| 16 | **Custom-work deposits** | n/a | ❌ | Stripe Payment Links replace the hidden listing | Deposit amount and how she quotes |
| 17 | **Search Console + analytics** | ❌ | — | Not set up | You verify the domain; choose Cloudflare Web Analytics or GA4 |
| 18 | **Lead times on made-to-order rings** | ⚠️ | — | Field exists, blank | Her real figure per ring |
| 19 | **Policies and sizing copy** | ⚠️ | — | Draft | Samantha's sign-off or rewrite |
| 20 | **Automated tests** | ❌ | — | None | Go-ahead |
| 21 | **Final content sync** | ❌ | — | No delta-import procedure (P1-5) | A fresh CSV export close to cutover; a freeze date |

---

## 7. Is the plan still the right one?

### Keep

Astro static output; Stripe-hosted Checkout with server-side pricing; Keystatic
with content in git; sold rings keeping their pages; clean slugs with 301s. I
looked for reasons to reverse each and found none.

### Change

**Sequence DNS before everything, and decouple it from the registrar.**
The plan said the domain must be transferred out of Squarespace before
anything else and that cancelling first risked losing it. That was overstated: a
Squarespace domain is its own subscription and stays registered when the site
plan is cancelled. The better order is to point the domain's nameservers at
Cloudflare *now*, with records still aimed at Squarespace. That one step
unlocks a staging hostname, Resend's DNS records, Search Console verification
and Image Transformations — and turns cutover into a single record change with
a five-minute rollback. The registrar transfer becomes optional.

**Revisit where images live (D-A).** See below; it is the root of P0-1.

**Do not cut over before January.** Late November to Christmas is when a
jewellery shop can least afford a checkout that has never taken a live payment.
Use the time: it is also the Search Console baseline the project has lacked.

**Add the steps the plan never had:** a publish pipeline, a staging
environment, CMS coverage for pages, a content freeze with a final delta sync,
a dependency upgrade, and tests around the money path.

### Decisions I need

**D-A · Where do product photos live?**

| | A1 — in the repo *(recommended)* | A2 — stay on R2, build an uploader |
|---|---|---|
| Samantha's experience | Keystatic's built-in drag-and-drop | Custom field we write and maintain |
| Custom code | Removes the `/img` Worker route, R2 scripts, dev fallback | Adds an upload endpoint, auth, a React field |
| Runtime cost | Static assets, no Worker invocations | Two invocations per uncached image |
| Resizing | At build time; no quota | Image Transformations; monthly allowance |
| Real cost | Repo grows. Phone photos at ~3 MB × 5 × a few rings a month is roughly 0.5 GB a year unless a CI step shrinks uploads to ~400 KB, which it should | Repo stays small indefinitely |

I recommended R2 in September. At 57 images totalling 7.4 MB that was premature,
and it is the direct cause of the missing upload path. The constraint that
matters in this project is Samantha's independence and your maintenance load,
not storage.

**D-B · How is shipping chosen?**
B1 *(recommended)* — ask the destination in the cart, create the session with
that zone's single rate and its countries only. Small change, stays on hosted
Checkout. B2 — move to embedded Checkout for dynamic rates. B3 — one worldwide
rate, or shipping built into prices.

**D-C · Publish pipeline.** C1 *(recommended)* — GitHub Actions: typecheck,
tests, preflight, deploy on push to `main`. C2 — Cloudflare Workers Builds: no
YAML, fewer gates.

**D-D · Staging hostname.** `staging.boldermade.ca` behind Cloudflare Access,
once DNS is on Cloudflare. As a separate Worker.

### Facts I need

1. Status of the September action items: Search Console? Stripe account? The
   leap-ring $2.30 sale price?
2. Has anything changed on Squarespace since 13 September — rings added, sold,
   repriced?
3. Which Squarespace plan, what it costs, and whether it charges a transaction
   fee. The "≈ CAD $40/month" in the plan was never checked, and the business
   case rests on it.
4. Her real shipping zones and rates.
5. Lead time for made-to-order rings.
6. Has Samantha seen the new site or the CMS?
7. Where the three videos are hosted.
8. Does the shop sell pendants, or are those custom-only?

---

## 8. Styling pass

Reviewed from screenshots of the production build at 1440px and 390px.

| Change | Why |
|---|---|
| Product photograph in the home hero | The first screen of a jewellery shop was text only |
| Grids are explicit 2 / 3 / 4 columns | `auto-fill` gave five across with three orphans below |
| Sections own only the space above them | Stacked sections and the footer doubled every gap |
| Product page uses the standard container | The gallery image ran to 930px tall on a laptop |
| Commissions page is two columns on desktop | Half the viewport was empty beside a long form |
| `PageLayout` for all text pages | Ten pages each re-declared the same wrapper and heading spacing |
| `forms.css`, `content.css` | Form controls and tables were styled twice, in two components |
| `Notice` component | Draft banners were three copies of the same CSS |

Structure is unchanged: tokens → shared styles → components → pages, and every
visual value is still a token. Customer JavaScript is 4.7 kB uncompressed.

---

## 9. Corrections to things I told you

| I said | What is true |
|---|---|
| The domain must leave Squarespace first or you risk losing it | It is a separate subscription and survives cancelling the site plan |
| Cloudflare Registrar likely cannot hold `.ca` | Cloudflare announced `.ca` support in July 2025, rolling out per account. Check your dashboard |
| `.ca` transfers involve a 60-day ICANN lock and CIRA registrant approval | `.ca` is governed by CIRA, not ICANN. I stated specifics I had not checked — confirm with the registrar |
| Stripe Checkout supports per-country shipping rates | Not on the hosted flow |
| A double sale needs two buyers within the same minute | The window was the life of an unpaid session |
| R2 behind the CDN is as fast as a static asset | Not as built — the Worker sits in the path of every image |
| A staging deploy works today | `workers_dev = false` and no zone on Cloudflare means there is no URL to reach it |
| Changes go live in a minute or two | No pipeline exists |
| Every page has a valid `og:image` | I checked the tag was present, not that its target existed |
| The 301s I saw locally were an artifact of Python's server | Partly. The real runtime had the same problem and I did not test it |
| Squarespace costs about CAD $40 a month | Never verified |

---

## 10. Current state

| | |
|---|---|
| Branch | `claude/brave-shannon-x8464v`, 10 commits ahead of `main`, unmerged, no PR |
| Build from clean clone | Passes; 22 pages; typecheck and `astro check` clean |
| Products | 12 imported: 10 published, 2 draft. A 13th legacy URL redirects to `/custom-work` |
| Redirects | 15 rules, each a single hop, verified under `workerd` |
| Preflight | Passes with 5 warnings (provisional shipping; 4 draft pages) |
| Cloudflare | R2 bucket with 57 photos; KV namespace. No Worker deployed, no zone |
| Stripe / Resend / GitHub App | None exist |
| Deployed | Never |
