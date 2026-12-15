import Stripe from 'stripe';
import catalog from '../src/generated/catalog.json' with { type: 'json' };
import site from '../src/generated/site.json' with { type: 'json' };
import build from '../src/generated/build.json' with { type: 'json' };
import type { CatalogEntry } from '../src/lib/catalog.ts';
import { planCheckout, soldKey } from '../src/lib/checkout.ts';
import { orderSummary } from '../src/lib/order.ts';
import { soldFlagHolds } from '../src/lib/sold-flag.ts';
import { SHIPPING } from '../src/lib/shipping.ts';
import type { Env } from './env.ts';
import { json } from './http.ts';

/**
 * Creates a Stripe Checkout Session. All pricing and shipping rules are in
 * src/lib/checkout.ts; this route only does the parts that need the outside
 * world — the sold-since-last-build check and the call to Stripe.
 *
 * The catalogue is a JSON file frozen before the build, not a live read of the
 * content: a Worker has no filesystem.
 */
export async function checkout(request: Request, env: Env): Promise<Response> {
  const secret = env.STRIPE_SECRET_KEY;

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ error: 'Malformed request.' }, 400);
  }

  // Validate before looking for the key, so a bad cart is reported as a bad
  // cart even on a machine with no Stripe configured.
  const plan = planCheckout(payload, {
    catalog: catalog as CatalogEntry[],
    shipping: SHIPPING,
    origin: new URL(request.url).origin,
    now: Math.floor(Date.now() / 1000),
    checkoutNote: site.checkoutNote,
  });
  if (!plan.ok) return json({ error: plan.error }, plan.status);

  // Sold since the site was last built? Best-effort: KV is eventually consistent.
  // A flag holds until this build includes the sale's stock commit (src/lib/sold-flag.ts).
  for (const line of plan.lines.filter((l) => l.scarce)) {
    if (soldFlagHolds(await env.SOLD?.get(soldKey(line.slug, line.size)), build)) {
      return json({ error: `${line.title} has just sold.` }, 409);
    }
  }

  if (!secret) return json({ error: 'Payments are not configured yet.' }, 503);

  const stripe = new Stripe(secret, { httpClient: Stripe.createFetchHttpClient() });

  try {
    const session = await stripe.checkout.sessions.create(plan.params);
    if (!session.url) throw new Error('Stripe returned no redirect URL');
    // `id` and `order` are for analytics only: what the page reports as
    // "checkout begun" and, when this same checkout comes back paid,
    // "purchased". The order is what Stripe was asked to charge, not something
    // the browser worked out.
    return json({ url: session.url, id: session.id, order: orderSummary(plan.lines, plan.shipping.cost) });
  } catch (err) {
    console.error('checkout failed', err);
    return json({ error: 'Could not start checkout. Please try again.' }, 502);
  }
}
