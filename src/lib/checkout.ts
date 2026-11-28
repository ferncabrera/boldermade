/**
 * Turns a cart into Stripe Checkout Session parameters.
 *
 * Pure: no network, no clock, no environment. Everything it needs is passed in,
 * which is what lets the unit tests cover every pricing rule without Stripe.
 *
 * Two invariants live here.
 *
 * 1. Money comes from the catalogue, never from the request. The browser sends
 *    {slug, size, qty} and a destination country. A design where the client
 *    supplies a price is trivially exploitable.
 *
 * 2. The shipping rate is fixed by the destination BEFORE the session exists.
 *    Stripe's hosted Checkout treats `shipping_options` as a menu the customer
 *    picks from; it cannot tie a rate to an address. So we offer exactly one
 *    rate — the destination zone's — and restrict the address form to that
 *    zone's countries. Passing every zone would let a buyer in Australia choose
 *    "Canada shipping".
 */
import type Stripe from 'stripe';
import type { CatalogEntry } from './catalog.ts';
import type { ShippingConfig, Zone } from './shipping.ts';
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
  | { ok: true; params: Stripe.Checkout.SessionCreateParams; lines: ResolvedLine[]; zone: Zone }
  | { ok: false; status: 400 | 409; error: string };

export interface CheckoutContext {
  catalog: readonly CatalogEntry[];
  shipping: ShippingConfig;
  /** e.g. https://www.boldermade.ca — used for the return URLs. */
  origin: string;
  /** Seconds since the epoch. */
  now: number;
}

const fail = (status: 400 | 409, error: string): CheckoutPlan => ({ ok: false, status, error });

export function zoneFor(shipping: ShippingConfig, country: string): Zone | undefined {
  return shipping.zones.find((z) => z.countries.includes(country));
}

export function planCheckout(input: unknown, ctx: CheckoutContext): CheckoutPlan {
  const body = (input ?? {}) as { items?: unknown; country?: unknown };

  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) return fail(400, 'Your cart is empty.');
  if (items.length > MAX_LINES) return fail(400, 'Too many items.');

  const country = typeof body.country === 'string' ? body.country.trim().toUpperCase() : '';
  if (!country) return fail(400, 'Please choose where your order is shipping to.');
  const zone = zoneFor(ctx.shipping, country);
  if (!zone) return fail(400, 'Shipping to that country isn’t set up yet — please get in touch and it can be added.');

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

  const metadata: Record<string, string> = { country };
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
    shipping_address_collection: {
      allowed_countries: zone.countries as Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry[],
    },
    shipping_options: [
      {
        shipping_rate_data: {
          type: 'fixed_amount',
          fixed_amount: { amount: zone.rate, currency: 'cad' },
          display_name: `Shipping — ${zone.label}`,
          delivery_estimate: {
            minimum: { unit: 'business_day', value: zone.minDays },
            maximum: { unit: 'business_day', value: zone.maxDays },
          },
        },
      },
    ],
    billing_address_collection: 'auto',
    metadata,
    success_url: `${ctx.origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${ctx.origin}/shop`,
  };

  // A one-off piece is only marked sold when a payment completes, so it stays
  // buyable by others for as long as an unpaid session lives — 24 hours by
  // default. Hold scarce pieces for the minimum instead.
  if (lines.some((l) => l.scarce)) params.expires_at = ctx.now + SCARCE_SESSION_SECONDS;

  return { ok: true, params, lines, zone };
}

/** The KV key that marks a scarce variant as sold since the last build. */
export const soldKey = (slug: string, size: string) => `${slug}:${size}`;
