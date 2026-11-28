/**
 * What the shop reports to analytics, in one place. Browser only.
 *
 * Five moments are reported, the same funnel Squarespace showed:
 *
 *   view_item        a piece's page was opened
 *   add_to_cart      (and remove_from_cart)
 *   begin_checkout   the customer was sent to Stripe
 *   purchase         they came back paid
 *   generate_lead    a custom request, a message or a shipping-quote request
 *
 * Nothing here loads an analytics script. `track` hands the event to whatever
 * the page loaded (src/layouts/BaseLayout.astro) and does nothing at all when
 * that is nothing — which is every build without PUBLIC_GA_MEASUREMENT_ID, and
 * every staging build. Swapping the analytics product is this one function.
 *
 * It never throws: a statistic must not be able to break a sale.
 */
import { toDollars, type OrderItem, type OrderSummary } from './order.ts';

type Reporter = (command: 'event', name: string, params: Record<string, unknown>) => void;

export function track(name: string, params: Record<string, unknown> = {}): void {
  try {
    (window as unknown as { gtag?: Reporter }).gtag?.('event', name, params);
  } catch {
    /* blocked or broken analytics is not the shop's problem */
  }
}

/* ---- pieces, from the same display table the cart uses ------------------- */

interface CatalogEntry {
  title: string;
  sizing: string;
  variants: Record<string, { price: number; stock: number | null }>;
}

let pieces: Record<string, CatalogEntry> | undefined;

function catalog(): Record<string, CatalogEntry> {
  if (!pieces) {
    try {
      pieces = JSON.parse(document.getElementById('bolder-catalog')?.textContent || '{}').pieces ?? {};
    } catch {
      pieces = {};
    }
  }
  return pieces!;
}

/** A piece as an analytics item, priced as the cart prices it. Null if it is not for sale. */
export function itemFor(slug: string, size = '', quantity = 1): OrderItem | null {
  const entry = catalog()[slug];
  if (!entry) return null;
  // Only rings "priced by size" have a price per size; mirror the cart.
  const variant = (entry.sizing === 'variants' && entry.variants[size]) || Object.values(entry.variants)[0];
  if (!variant) return null;
  return {
    item_id: slug,
    item_name: entry.title,
    ...(size ? { item_variant: size } : {}),
    price: toDollars(variant.price),
    quantity,
  };
}

/** view_item, add_to_cart, remove_from_cart: one piece, with its value. */
export function trackItem(name: 'view_item' | 'add_to_cart' | 'remove_from_cart', slug: string, size = '', quantity = 1): void {
  const item = itemFor(slug, size, quantity);
  if (!item) return;
  track(name, { currency: 'CAD', value: Math.round(item.price * 100 * quantity) / 100, items: [item] });
}

/* ---- the order, carried across the trip to Stripe and back --------------- */

const PENDING = 'bolder.checkout.v1';
const REPORTED = 'bolder.reported.v1';
/** Stripe keeps a checkout page open for at most a day. */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** Called as the customer leaves for Stripe. */
export function beginCheckout(order: OrderSummary | undefined): void {
  if (!order) return;
  try {
    localStorage.setItem(PENDING, JSON.stringify({ order, at: Date.now() }));
  } catch {
    /* private mode: the purchase will simply not be reported */
  }
  track('begin_checkout', { ...order });
}

/**
 * Called on the thank-you page. Reports the order remembered above, once:
 * reloading the page, or opening it again from history, reports nothing.
 */
export function completePurchase(sessionId: string | null): void {
  if (!sessionId) return;
  try {
    const raw = localStorage.getItem(PENDING);
    localStorage.removeItem(PENDING);
    if (!raw || localStorage.getItem(REPORTED) === sessionId) return;
    const { order, at } = JSON.parse(raw) as { order: OrderSummary; at: number };
    if (!order || Date.now() - at > MAX_AGE_MS) return;
    localStorage.setItem(REPORTED, sessionId);
    track('purchase', { transaction_id: sessionId, ...order });
  } catch {
    /* nothing remembered, or storage blocked */
  }
}
