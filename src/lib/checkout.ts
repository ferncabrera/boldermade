/**
 * Turns a cart into Stripe Checkout Session parameters.
 *
 * Pure: no network, no clock, no environment. Everything it needs is passed in,
 * which is what lets the unit tests cover every pricing rule without Stripe.
 *
 * Two invariants live here.
 *
 * 1. Money comes from the catalogue, never from the request. The browser sends
 *    {slug, size, qty}, a destination and the name of a shipping option. A
 *    design where the client supplies a price is trivially exploitable.
 *
 * 2. Shipping is settled BEFORE the session exists. Stripe's hosted Checkout
 *    treats `shipping_options` as a menu; it cannot tie a rate to an address.
 *    So the customer picks their destination and option in the cart, and Stripe
 *    is given exactly that one rate and will only take an address in that
 *    option's countries. Passing every option would let a buyer in Australia
 *    choose "Ontario delivery".
 *
 *    A province cannot be enforced that way — Stripe restricts by country
 *    only — so an Ontario-only option says so on the payment page, and the
 *    webhook flags an order whose address is elsewhere.
 */
import type Stripe from 'stripe';
import type { CatalogEntry } from './catalog.ts';
import {
  needsRegion,
  optionsFor,
  quoteNoteFor,
  shippingCost,
  type ShippingConfig,
  type ShippingOption,
} from './shipping-rules.ts';
import { isStandardSize } from './sizes.ts';

export const MAX_LINES = 20;
export const MAX_QTY = 10;
/** Stripe's minimum session lifetime is 30 minutes; a minute of slack avoids a boundary rejection. */
export const SCARCE_SESSION_SECONDS = 31 * 60;

export interface ResolvedLine {
  slug: string;
  size: string;
  qty: number;
  title: string;
  unitAmount: number;
  /** True when the variant has a finite stock count. */
  scarce: boolean;
}

export type CheckoutPlan =
  | {
      ok: true;
      params: Stripe.Checkout.SessionCreateParams;
      lines: ResolvedLine[];
      shipping: { option: ShippingOption; cost: number };
    }
  | { ok: false; status: 400 | 409; error: string };

export interface CheckoutContext {
  catalog: readonly CatalogEntry[];
  shipping: ShippingConfig;
  /** e.g. https://www.boldermade.ca — used for the return URLs. */
  origin: string;
  /** Seconds since the epoch. */
  now: number;
  /** A line for the payment page, from the returns policy. May contain [links](/…). */
  checkoutNote?: string;
}

const fail = (status: 400 | 409, error: string): CheckoutPlan => ({ ok: false, status, error });

/** Site-relative links in a note become absolute: Stripe's page is on another domain. */
const absoluteLinks = (text: string, origin: string) => text.replace(/\]\(\/(?!\/)/g, `](${origin}/`);

export function planCheckout(input: unknown, ctx: CheckoutContext): CheckoutPlan {
  const body = (input ?? {}) as { items?: unknown; country?: unknown; region?: unknown; shipping?: unknown };

  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) return fail(400, 'Your cart is empty.');
  if (items.length > MAX_LINES) return fail(400, 'Too many items.');

  // ---- what is being bought -------------------------------------------------
  const bySlug = new Map(ctx.catalog.map((c) => [c.slug, c]));
  const lines: ResolvedLine[] = [];

  for (const raw of items as { slug?: unknown; size?: unknown; qty?: unknown }[]) {
    const slug = typeof raw?.slug === 'string' ? raw.slug : '';
    const size = typeof raw?.size === 'string' ? raw.size : '';
    const qty = Number(raw?.qty);

    if (!slug || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) {
      return fail(400, 'That cart could not be read. Please refresh and try again.');
    }

    const product = bySlug.get(slug);
    if (!product) return fail(409, 'One of those pieces is no longer available.');

    // Made to order at any size: one price, but the size must still be
    // captured, or there is nothing to tell Samantha what to cast.
    if (product.sizing === 'any') {
      if (!size) return fail(400, `Please choose a size for ${product.title}.`);
      if (!isStandardSize(size)) return fail(400, 'That is not a ring size that can be made.');
    }

    // The lookup key is the PAIR (slug, size): bolder bird is $290 at size 7
    // and $340 at size 12.
    const variant =
      product.sizing === 'variants' ? product.variants.find((v) => v.size === size) : product.variants[0];
    if (!variant) return fail(400, `Please choose a size for ${product.title}.`);

    const scarce = variant.stock !== null;
    if (scarce) {
      const left = variant.stock as number;
      if (left <= 0) return fail(409, `${product.title} is no longer available.`);
      if (left < qty) return fail(409, `Only ${left} of ${product.title} left — please lower the quantity.`);
    }

    lines.push({
      slug,
      // Sizes only mean something where the customer chose one.
      size: product.sizing === 'variants' || product.sizing === 'any' ? size : '',
      qty,
      title: product.title,
      unitAmount: variant.price,
      scarce,
    });
  }

  // ---- where it is going, and how -------------------------------------------
  const country = typeof body.country === 'string' ? body.country.trim().toUpperCase() : '';
  const region = typeof body.region === 'string' ? body.region.trim().toUpperCase() : '';
  const chosen = typeof body.shipping === 'string' ? body.shipping.trim() : '';

  if (!country) return fail(400, 'Please choose where your order is shipping to.');

  const quoteNote = quoteNoteFor(ctx.shipping, country);
  if (quoteNote) return fail(400, quoteNote);

  if (needsRegion(ctx.shipping, country) && !region) return fail(400, 'Please choose your province.');

  const available = optionsFor(ctx.shipping, country, region);
  if (!available.length) {
    return fail(400, 'Shipping to that country isn’t set up yet — please get in touch and it can be added.');
  }

  // With one option there is nothing to choose. With several, the customer
  // must have chosen: guessing could turn a delivery into a pick-up.
  const option = chosen ? available.find((o) => o.label === chosen) : available.length === 1 ? available[0] : undefined;
  if (!option) return fail(400, 'Please choose a delivery option.');

  const itemCount = lines.reduce((n, l) => n + l.qty, 0);
  const cost = shippingCost(option, itemCount);

  // ---- the session ----------------------------------------------------------
  const metadata: Record<string, string> = { country, region, shipping: option.label };
  lines.forEach((l, i) => { metadata[`item_${i}`] = `${l.slug}|${l.size}|${l.qty}`; });

  const params: Stripe.Checkout.SessionCreateParams = {
    mode: 'payment',
    currency: 'cad',
    line_items: lines.map((l) => ({
      quantity: l.qty,
      price_data: {
        currency: 'cad',
        unit_amount: l.unitAmount,
        product_data: {
          name: l.size ? `${l.title} — size ${l.size}` : l.title,
          metadata: { slug: l.slug, size: l.size },
        },
      },
    })),
    billing_address_collection: 'auto',
    metadata,
    success_url: `${ctx.origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${ctx.origin}/shop`,
  };

  // A free pick-up has nothing to charge and nowhere to send, so it adds
  // nothing to the session; what was chosen travels in the metadata and in the
  // note beside the Pay button.
  if (!option.pickup) {
    params.shipping_address_collection = {
      allowed_countries: option.countries as Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry[],
    };
  }
  if (!option.pickup || cost > 0) {
    params.shipping_options = [
      {
        shipping_rate_data: {
          type: 'fixed_amount',
          fixed_amount: { amount: cost, currency: 'cad' },
          display_name: option.label,
        },
      },
    ];
  }

  const customText: NonNullable<Stripe.Checkout.SessionCreateParams['custom_text']> = {};
  if (option.note && !option.pickup) customText.shipping_address = { message: option.note };
  const submit = [option.pickup ? `${option.label}. ${option.note}`.trim() : '', ctx.checkoutNote ?? '']
    .filter(Boolean)
    .join(' ');
  if (submit) customText.submit = { message: absoluteLinks(submit, ctx.origin).slice(0, 1200) };
  if (Object.keys(customText).length) params.custom_text = customText;

  // A one-off piece is only marked sold when a payment completes, so it stays
  // buyable by others for as long as an unpaid session lives — 24 hours by
  // default. Hold scarce pieces for the minimum instead.
  if (lines.some((l) => l.scarce)) params.expires_at = ctx.now + SCARCE_SESSION_SECONDS;

  return { ok: true, params, lines, shipping: { option, cost } };
}

/** The KV key that marks a scarce variant as sold since the last build. */
export const soldKey = (slug: string, size: string) => `${slug}:${size}`;
