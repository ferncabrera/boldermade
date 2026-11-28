export const prerender = false;

import type { APIRoute } from 'astro';
import Stripe from 'stripe';
import catalog from '../../generated/catalog.json' with { type: 'json' };
import type { CatalogEntry } from '../../lib/catalog.ts';
import { planCheckout, soldKey } from '../../lib/checkout.ts';
import { SHIPPING } from '../../lib/shipping.ts';

/**
 * Creates a Stripe Checkout Session. All pricing and shipping rules are in
 * src/lib/checkout.ts; this route only does the parts that need the outside
 * world — the sold-since-last-build check and the call to Stripe.
 *
 * The catalogue is a JSON file frozen before the build, not a live read of the
 * content: a Worker has no filesystem, and importing the Keystatic reader here
 * would bundle `readdir` into it and fail every checkout at runtime.
 */
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

export const POST: APIRoute = async ({ request, locals }) => {
  const env = (locals as any)?.runtime?.env ?? {};
  const secret = env.STRIPE_SECRET_KEY ?? import.meta.env.STRIPE_SECRET_KEY;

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
  });
  if (!plan.ok) return json({ error: plan.error }, plan.status);

  // Sold since the site was last built? Best-effort: KV is eventually consistent.
  for (const line of plan.lines.filter((l) => l.scarce)) {
    if (await env.SOLD?.get(soldKey(line.slug, line.size))) {
      return json({ error: `${line.title} has just sold.` }, 409);
    }
  }

  if (!secret) return json({ error: 'Payments are not configured yet.' }, 503);

  const stripe = new Stripe(secret, { httpClient: Stripe.createFetchHttpClient() });

  try {
    const session = await stripe.checkout.sessions.create(plan.params);
    if (!session.url) throw new Error('Stripe returned no redirect URL');
    return json({ url: session.url });
  } catch (err) {
    console.error('checkout failed', err);
    return json({ error: 'Could not start checkout. Please try again.' }, 502);
  }
};
