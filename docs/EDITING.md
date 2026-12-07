# Changing the bolder website

A guide for Samantha. No code, no jargon.

There are two ways to change the site, and you can mix them freely:

- **The editor** — a page of forms where you change things yourself.
- **Asking Claude** — you say what you want in your own words and it does it.

Either way the change appears on the site **about three minutes** later.

---

## The editor

**Where:** `www.boldermade.ca/keystatic` — bookmark it. It works on your phone;
a laptop is more comfortable for long text. Everything you save there is the
real shop.

**A practice copy.** `staging.boldermade.ca/keystatic` is the same editor on a
private copy of the whole site. It says **bolder — staging** in its top corner,
so you can always tell the two apart. Nothing you do there reaches your
customers: it is the place to try something you are unsure of, and it is where
Fern shows you a change to the site before it goes live. It is only a copy.
To make a change real, make it in the real editor. Fern or Claude may reset
the copy to match the shop at any time, which wipes whatever was tried there.

**Signing in:** press **Log in with GitHub**. Fern sets up the GitHub account
with you once; after that the editor remembers you.

**What you see:** a list down the side.

| | |
|---|---|
| **Numbers & links** | how the shop is doing this week and month, and a link to every other place you might need |
| **Pieces** | every ring and pendant: name, photos, price, stock, description |
| **Collections** | groups of pieces with their own page, like *before the melt sale* |
| **Shipping rates** | your shipping options, and the places you ship to by quote |
| **Home page**, **Shop page**, **FAQ + About**, **Customs page**, **Contact page**, **Ring sizing page** | the words and photos on each page, and what Google shows for it |
| **Shipping policy**, **Returns policy**, **Privacy policy** | your policies |
| **Site details** | logo, email, Instagram, and the notices across the top |

Open something, change it, press **Save** (top right). **Save publishes** —
there is no separate "go live" button, and no preview.

### Everyday jobs

**Mark something sold.** Normally you don't have to — see *When something
sells* below. By hand: **Pieces** → the piece → under *Pricing & stock* tap the
row → **Stock** `0` → **Done** → **Save**.

**Change a price.** Same row. Prices are typed in **cents, with no dollar sign
and no decimal point**: `28500` is $285.00. If you type `285` by habit the form
stops you ("must be at least 2000") — that would have been $2.85.

**Put something on sale.** Same row: **Sale price (cents)**, lower than the
price. The shop shows the old price crossed out. To end the sale, empty that
box. A **collection** (like *before the melt sale*) is only a page that groups
pieces; it doesn't change any price. Deleting it takes away the page, not the
sale prices — empty those first.

**Add a new piece.** **Pieces** → **Add**.

1. **Name** it. The *Web address* fills itself in.
2. Leave **Status** on *Draft* while you work; nobody can see a draft.
3. **Photos** → **Add** for each one. The first is the one shown in the shop;
   drag to reorder. *Describe this photo* is for people who can't see it and
   for Google Images — say what's in the picture, not the name again.
4. **Sizing**: one size, any size (made to order), a price per size, or
   adjustable. The form explains each.
5. **Pricing & stock** → **Add**. Price in cents. **Stock** is `1` for a
   one-off, or `unlimited` if you can make it again.
6. Write the **Description**. **Save**.
7. **See how it will look.** Press the **Preview** button at the top of the
   piece (the square with an arrow, just left of **Save**). It opens, in a new
   tab, the piece's page
   exactly as customers will see it, with a strip across the top saying it is
   a draft. Only you can open it.
8. When you're happy: **Status** → *Published* → **Save**.

**About the preview.** It shows your last **Save**, and a save takes about
three minutes to be built. Leave the preview open in its own tab: after each
save it says *"Your latest save is being built"*, then updates by itself and
says *"Up to date with your last save"*. Its Add to cart button is switched
off. Every piece has a Preview button, not only drafts, so it is also the quick
way to check a price or photo change on a piece that is already live.

**Photos** can come straight from your phone. They're made smaller for the
website automatically, and the location your phone records in a photo never
reaches the website.

**A line across the top of every page.** **Site details** → *Notices across
the top of every page* → **Add**. To make part of it a link, write
`[the words](/contact)`. Delete the notice to take it down.

**Shipping.** **Shipping rates** → tap an option → change its price (cents
again), or add a country by its two-letter code (`GB`, `AU`, `DE`). A country
that isn't in any option can't check out. *Places I ship to by quote only* is
where the United States sits while shipping there is paused: the cart shows
your note and gives the customer a button that writes you an email.

**Policies and the sizing page.** Open one and reword it. The **Returns
policy** also has four one-line versions near the top — they are what shows on
every product page and beside the Pay button, so if you change the policy,
change those lines to match. Each policy has a **Still a draft** tick that
puts a "not final" note on the page; untick it when you're happy.

**FAQ.** **FAQ + About** → *Questions* → tap one to edit, **Add** for a new
one, drag to reorder.

### Three rules

1. **Never delete a sold piece.** (The bin icon at the top of a piece deletes
   it.) Set its stock to `0` instead. Sold pieces stay on the site with a Sold
   badge: they show what you can do, bring in custom requests, and keep the
   Google traffic they've earned.
2. **Don't change a piece's Web address once it's published.** People and
   Google have that address. Rename the piece as much as you like — the
   address stays put unless you change it yourself.
3. **If the editor ever offers to "create a new branch", say no.** Press
   Cancel, reload the page, and make the change again. It happens when
   something else changed the same piece while you had it open — the piece
   selling while you were editing it, for example. A "branch" is a private
   copy: what you save there never reaches the shop.

### After you press Save

A small note appears in the bottom corner of the editor: **"Publishing your
latest save…"**. About three minutes later it says **"✓ Your latest save is on
the shop"**, and the site shows your change.

Before anything goes live the site checks every price, stock count and
shipping rate. If something is off — a sale price higher than the price, say —
it refuses, and **the shop stays exactly as it was**. The note turns red —
**"Your latest save isn't on the shop"** — and lists what to fix, each with a
link to the piece or page it's about. Fix it and save again; three minutes
later it's live. Or ask Claude *"why didn't my last change publish?"*

Until a red note is fixed, nothing else you save will appear either — so
don't leave it.

If the note is yellow and says it's **not anything you did**, it's a technical
problem on Fern's side. The shop is fine, Fern is emailed about it
automatically, and your saves go live once it's sorted.

**Hide** makes the note small; tap it to open it again. GitHub may also email
you *"Run failed: Publish"* — it reads like gibberish, and the note in the
editor already says what it means.

---

## Asking Claude

Good for anything the forms make tedious ("take 10% off everything in the
sale"), anything you're unsure how to do, and undoing things.

Open **Claude Code** (claude.ai/code, or the Claude app) and choose the
**boldermade** project. Fern sets this up with you once. Then just say it:

> the alien ring sold at the market today, mark it sold

> put the opal shark on sale for $115

> new ring: "moss agate dome", size 7, one of a kind, $260. here are the photos
> *(attach them)*. description: hand carved, set with a green moss agate…

> add a line across the top of the site: holiday orders close Dec 12

> undo the last change

With Claude you say prices in dollars, as normal. It tells you what it changed
in plain terms — "alien ring will show a Sold badge and can't be added to a
cart" — and asks before publishing.

---

## Things worth knowing

**When something sells, you don't have to do anything.** You get an email with
the piece, the size and the address. A one-off piece is blocked from being
bought twice straight away, and a few minutes later its page says **Sold** on
its own. If the email ever says a piece was *"NOT updated on the site"*, set
its stock to `0` in the editor, or tell Claude "mark it sold".

**Nothing is ever lost.** Every change is kept in a history and can be undone.
If something looks wrong, ask Claude or Fern to "undo the last change".

**Custom orders.** Don't make a shop listing. Agree the price by email, then in
the **Stripe dashboard** → **Payment links** → **New**, enter the amount and a
name like "Custom ring — Debbie", and send the link. It works from your phone.
The same goes for an order to a country you ship to by quote: reply with the
shipping price and a payment link for the total.

**Orders, refunds and addresses** live in **Stripe**, not on the website. Put
the Stripe app on your phone for a ping when something sells. Stripe emails the
customer their receipt.

---

## Seeing how the shop is doing

Start in the editor, at **Numbers & links**: sales for the last 7 and 30 days,
what is on its way to your bank, your latest orders, and how many pieces are
still for sale. (You can ignore its Save button; there is nothing on that page
to save.) Below the numbers is a link to each of the places in this table.

Squarespace had one Analytics page. Now each question has its own place:

| I want to know… | Look in |
|---|---|
| What sold, how much came in, refunds | **Stripe** — the app on your phone. This is the record of your money |
| What people typed into Google to find me | **Google Search Console** |
| How many people visited, from where, and which pages | **Cloudflare Web Analytics** |
| How many looked at a piece, put it in a cart, and bought it | **Google Analytics** → Reports → Monetization |

Google Analytics is the only one that puts cookies in visitors' browsers, and
not at all for visitors in Europe, the UK and Quebec. The privacy page says so
by itself. If you'd rather it set no cookies anywhere, tell Fern: it can be
switched off and the privacy page follows.

---

## If something looks wrong

1. Wait five minutes and refresh.
2. Look at the note in the bottom corner of the editor (see *After you press Save*).
3. Ask Claude: "did my last change publish?"
4. Tell Fern what you were doing.
