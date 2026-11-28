# Editing the bolder website

A guide for Samantha. No code, no jargon. If something here doesn't match what
you see on screen, tell Fern — the site changed, not you.

---

## Where to go

**https://www.boldermade.ca/keystatic**

Sign in with GitHub the first time. After that it remembers you.

The sidebar has four groups:

| Group | What's in it |
|---|---|
| **Shop** | **Pieces** (everything for sale), **Collections** (like "before the melt sale"), **Shipping rates** |
| **Pages** | **Home page**, **FAQ + About**, **Customs page**, **Contact page**, **Ring sizing page** |
| **Policies** | Shipping, Returns, Privacy |
| **Site** | **Site details** — your logo, email, Instagram and TikTok links, the announcement bar |

---

## The one thing that's different from Squarespace

**Changes take about three minutes to appear.**

When you press **Save**, the website checks your change and rebuilds itself.
Refresh the live site a few minutes later and it's there.

If it still isn't there after ten minutes, something was wrong with the change
and the site has stayed exactly as it was — nothing is broken. You may get an
email from GitHub saying a "run failed". Forward it to Fern.

---

## Adding a piece

1. **Shop → Pieces → Add**
2. **Name** — this also becomes the web address, so write it the way you'd want
   someone to read it: `opal shark sz 10`, not `ring 4 final v2`.
3. **Status** — leave it on **Draft** while you work. Nobody can see a draft.
   Switch to **Published** when you're ready.
4. **Collections** — tick any it belongs to. Optional.
5. **Photos** — press **Add**, then **Choose file**. Straight from your phone
   is fine; the site makes the smaller versions itself. If your phone offers a
   size when you pick the photo, **Large** is plenty. Add a few photos, Save,
   then add the rest — a Save carrying many full-size photos can be slow.
   - The **first photo** is the one shown in the shop. Drag to reorder.
   - **Describe this photo** — say what's in it to someone who can't see it:
     *"Chunky silver ring with a green boulder opal, worn on an index finger."*
     This is how Google Images finds your work. It's worth the thirty seconds.
6. **Sizing** — pick one:
   - **Fixed size / no size** — a one-off in one size (put the size in the
     **Size** box), or a pendant (leave it blank).
   - **Any size** — made to order at whatever size they pick, one price. The
     customer chooses a size and it's on your order email.
   - **Price varies per size** — made to order where bigger sizes cost more,
     like bolder bird. One row per size, each with its own price.
   - **Adjustable** — put the range in, like `8-9.5`.
7. **Pricing & stock** — the price is **in cents**: $290 is `29000`. It looks
   odd, but it means a price can never be off by a rounding error.
   - **Sale price** — leave empty unless it's on sale.
   - **Stock** — `unlimited` if you can remake it, or a number if there's
     really only one (`1`).
8. **Description** — write it the way you always have.
9. **Save.**

---

## When something sells

You don't have to do anything.

- You get an email with the piece, **the size**, and where it's going.
- A one-off piece is blocked from being bought twice **immediately**.
- A few minutes later its page says **Sold** on its own.

If the email says a piece was *"NOT updated on the site"*, the automatic part
didn't work that time: open the piece, set **Stock** to `0`, Save. It still
can't be bought twice in the meantime.

Sold pieces stay on the site with a **Sold** badge. **That's deliberate** —
they show people what you can do, bring in custom requests, and keep the search
traffic they've earned.

Orders themselves live in **Stripe**, not on the website: refunds, addresses,
receipts. Put the Stripe app on your phone for a ping the moment something
sells. Stripe emails the customer their receipt; you don't need to.

---

## Putting something on sale

Open the piece → **Pricing & stock** → fill in **Sale price** (in cents) → Save.

To end the sale, **clear the Sale price box**. Empty means not on sale; there's
no separate switch to forget about.

To make a sale page like "before the melt sale": **Shop → Collections → Add**,
name it, then tick that collection on each piece. It gets its own tab in the
shop and its own address.

---

## Taking payment for a custom ring

Don't make a shop listing for it. Instead:

1. Agree the price with your customer by email.
2. In the **Stripe dashboard** → **Payment links** → **New**.
3. Enter the amount and a name like "Custom ring — Debbie".
4. Send them the link.

It works from your phone, nothing shows in the public shop, and two commissions
can run at once.

---

## Changing the words on a page

**Pages** → pick the page → change it → Save.

- **Home page** — the headline, the line under it, the big photo, and the
  "How do you make your rings?" story.
- **FAQ + About** — add, remove or reorder questions; your bio; your photos.
- **Customs page** — the heading, the "4-6 weeks" line, the gallery photos, and
  the notes beside the form.
- **Ring sizing page** and the three **Policies** — plain text with headings.

Policies and the sizing page have a **Still a draft** tick box. While it's
ticked, the page shows a small "not signed off yet" note. Untick it once you're
happy with the wording.

---

## Shipping prices

**Shop → Shipping rates.** Each zone has a name, the countries it covers
(two-letter codes: `CA`, `US`, `GB`…), the price in cents, and how long it takes.

Customers choose their country in the cart and are charged that zone's price.
A country that isn't in any zone can't check out — add it to a zone, or make a
new one.

The rates in there now are **placeholders, not yours**. Replace them and untick
**These rates are still provisional**; until then the shipping page says so.

---

## The announcement bar

**Site → Site details → Announcement bar.** Type a line ("holiday orders close
Dec 12") and it appears across the top of every page. Clear it to remove it.

---

## When a name repeats

If you make another "opal shark sz 10", the editor won't let you reuse the web
address — the sold one still lives there. Add a number: `opal-shark-sz-10-2`.

---

## If something looks wrong

1. Wait five minutes and refresh — it may still be rebuilding.
2. Check you pressed Save.
3. Tell Fern what you were doing.

You can't permanently break the site from here. Every change is kept in a full
history and can be undone.
