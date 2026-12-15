import Stripe from 'stripe';
import catalog from '../src/generated/catalog.json' with { type: 'json' };
import { soldKey } from '../src/lib/checkout.ts';
import { readFile, writeFile, type RepoRef } from '../src/lib/github.ts';
import { SHIPPING, REGIONS } from '../src/lib/shipping.ts';
import { FLAG_KEPT_AFTER_COMMIT, soldFlag } from '../src/lib/sold-flag.ts';
import { recordSale } from '../src/lib/stock.ts';
import type { Env } from './env.ts';

/**
 * Stripe webhook: what happens once somebody has actually paid.
 *
 * For each piece with a finite stock count:
 *
 *   1. Flag it in KV at once, so nobody else can check out with it. This is
 *      the only thing that happens within milliseconds of the sale.
 *   2. If a GitHub token is configured, lower its stock in the content file.
 *      That commit rebuilds the site, and the page then says "Sold" by itself.
 *
 * The KV flag bridges the gap between those two. Once the commit exists, the
 * flag names it, and checkout stops minding the flag as soon as the shop it
 * serves is built from that commit or a newer one (src/lib/sold-flag.ts) —
 * which is what lets Samantha restock a piece later without anyone touching
 * KV. Until then it holds, however long publishing is held up. If there is no
 * token, or the commit fails, the flag stays until she sets the stock by hand,
 * and the order email says so.
 *
 * Workers have no synchronous Node crypto, so the signature check must use the
 * async verifier with a SubtleCrypto provider.
 */
/** Stripe retries for up to three days; remember handled events a little longer. */
const EVENT_MEMORY = 4 * 24 * 60 * 60;

interface Line { slug: string; size: string; qty: number }
type Outcome = { line: Line; title: string; result: 'committed' | 'manual' | 'failed'; left?: number };

export async function webhook(request: Request, env: Env): Promise<Response> {
  const whsec = env.STRIPE_WEBHOOK_SECRET;
  const signature = request.headers.get('stripe-signature');

  if (!whsec) return new Response('not configured', { status: 503 });
  if (!signature) return new Response('missing signature', { status: 400 });

  // Only the signature check is used here, and that needs the webhook secret,
  // not the API key. Nothing below calls Stripe.
  const stripe = new Stripe(env.STRIPE_SECRET_KEY || 'sk_not_used_for_signature_checks', {
    httpClient: Stripe.createFetchHttpClient(),
  });

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      await request.text(),
      signature,
      whsec,
      undefined,
      Stripe.createSubtleCryptoProvider()
    );
  } catch (err) {
    console.error('webhook signature rejected', err);
    return new Response('invalid signature', { status: 400 });
  }

  // `completed` is the usual one. `async_payment_succeeded` follows it, days
  // later, for the few payment methods that do not settle on the spot.
  const paidNow = event.type === 'checkout.session.completed';
  const paidLater = event.type === 'checkout.session.async_payment_succeeded';
  if (!paidNow && !paidLater) return new Response('ignored', { status: 200 });

  // Stripe retries a delivery it did not see a 2xx for, and may send the same
  // event twice. Without this, a retry would lower the stock a second time.
  const eventKey = `~event:${event.id}`;
  if (await env.SOLD?.get(eventKey)) return new Response('already handled', { status: 200 });

  const session = event.data.object as Stripe.Checkout.Session;

  // Nothing is sold until the money has arrived.
  if (session.payment_status !== 'paid') return new Response('awaiting payment', { status: 200 });

  // "slug|size|qty" per line, written when the session was created.
  const lines: Line[] = Object.entries(session.metadata ?? {})
    .filter(([key]) => key.startsWith('item_'))
    .map(([, value]) => {
      const [slug = '', size = '', qty = '1'] = String(value).split('|');
      return { slug, size, qty: Number(qty) || 1 };
    });

  // Both must be set. Staging has no GITHUB_REPO, so a test purchase there can
  // never lower the stock of a real piece.
  const repo: RepoRef | null =
    env.GITHUB_TOKEN && env.GITHUB_REPO
      ? { token: env.GITHUB_TOKEN, repo: env.GITHUB_REPO, branch: env.GITHUB_BRANCH ?? 'main' }
      : null;

  const outcomes: Outcome[] = [];
  const soldAt = new Date().toISOString();
  for (const line of lines) {
    const scarce = findScarce(line);
    if (!scarce) continue;
    const key = soldKey(line.slug, line.size);

    await env.SOLD?.put(key, soldFlag({ soldAt })).catch((e: unknown) => console.error('KV write failed', key, e));

    if (!repo) { outcomes.push({ line, title: scarce.title, result: 'manual' }); continue; }

    let recorded: { commit: string; committedAt: string };
    try {
      const path = `content/products/${line.slug}.mdoc`;
      const file = await readFile(repo, path);
      const edit = recordSale(file.text, line.size, line.qty);
      if (!edit) throw new Error('the size is not in the content file, or its stock is not a number');
      recorded = await writeFile(repo, path, edit.text, file.sha, `Sold: ${scarce.title} (stock ${edit.before} → ${edit.after})`);
      outcomes.push({ line, title: scarce.title, result: 'committed', left: edit.after });
    } catch (err) {
      console.error('stock commit failed', line.slug, err);
      outcomes.push({ line, title: scarce.title, result: 'failed' });
      continue;
    }

    // Name the commit in the flag, so checkout can let go of it once that
    // commit is live. Outside the commit's `try`: the commit has happened, and
    // the order email must say so even if this write fails.
    await keepFlag(env, key, soldFlag({ soldAt, ...recorded }));
  }

  await notifyOwner(env, session, lines, outcomes).catch((e) => console.error('order email failed', e));

  await env.SOLD?.put(eventKey, '1', { expirationTtl: EVENT_MEMORY }).catch(() => {});
  return new Response('ok', { status: 200 });
}

/**
 * KV takes one write a second to a key, and this key was written a moment ago.
 * If the write is refused, try once more after that second. If it still fails,
 * the flag written at the sale stays. Without a commit in it, it always holds:
 * the piece is safe, but if it is ever restocked the flag must be cleared by
 * hand first (docs/DEPLOY.md, `GITHUB_TOKEN`). The log says which key.
 */
async function keepFlag(env: Env, key: string, value: string): Promise<void> {
  for (const wait of [0, 1100]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      await env.SOLD?.put(key, value, { expirationTtl: FLAG_KEPT_AFTER_COMMIT });
      return;
    } catch (err) {
      console.error('KV write failed', key, err);
    }
  }
}

/** Only pieces with a finite stock count can sell out. */
function findScarce(line: Line): { title: string } | null {
  const product = catalog.find((p) => p.slug === line.slug);
  if (!product) return null;
  const variant = product.sizing === 'variants' ? product.variants.find((v) => v.size === line.size) : product.variants[0];
  return variant && variant.stock != null ? { title: product.title } : null;
}

/**
 * The delivery option the customer chose, and anything Samantha should check.
 *
 * Stripe can restrict an address to a country but not to a province, so an
 * "Ontario only" rate can be paid for with an address elsewhere. That cannot
 * be prevented here; it can be pointed out before she ships.
 */
function describeDelivery(metadata: Record<string, string>, addressState: string): { label: string; warnings: string[] } {
  const label = metadata.shipping ?? '';
  const country = metadata.country ?? '';
  const option = SHIPPING.options.find((o) => o.label === label && o.countries.includes(country));
  const warnings: string[] = [];

  if (option?.regions.length && !option.pickup && addressState) {
    const names = REGIONS[country] ?? {};
    const state = addressState.trim().toUpperCase();
    const matches = option.regions.some((code) => state === code || state === (names[code] ?? '').toUpperCase());
    if (!matches) {
      const where = option.regions.map((code) => names[code] ?? code).join(', ');
      warnings.push(`This rate is for ${where} only, but the address is in ${addressState}. Check before shipping.`);
    }
  }
  return { label, warnings };
}

async function notifyOwner(
  env: Env,
  session: Stripe.Checkout.Session,
  lines: Line[],
  outcomes: Outcome[]
): Promise<void> {
  const apiKey = env.RESEND_API_KEY;
  const to = env.ORDER_NOTIFY_EMAIL;
  if (!apiKey || !to) return;

  const ship = session.collected_information?.shipping_details ?? (session as any).shipping_details;
  const addr = ship?.address;
  const money = (c: number | null | undefined) => (c == null ? '—' : `$${(c / 100).toFixed(2)}`);
  const titleOf = (slug: string) => catalog.find((p) => p.slug === slug)?.title ?? slug;

  const delivery = describeDelivery(session.metadata ?? {}, addr?.state ?? '');

  const stockNotes = outcomes.map((o) =>
    o.result === 'committed'
      ? `  ${o.title}: marked sold on the site automatically (${o.left} left).`
      : `  ${o.title}: NOT updated on the site. Ask Claude to "mark ${o.title} as sold". It cannot be bought again in the meantime.`
  );

  const text = [
    `New order — ${money(session.amount_total)} ${(session.currency ?? 'cad').toUpperCase()}`,
    '',
    ...lines.map((l) => `  ${l.qty} × ${titleOf(l.slug)}${l.size ? `   — SIZE ${l.size}` : ''}`),
    '',
    `Customer: ${session.customer_details?.name ?? '—'} <${session.customer_details?.email ?? '—'}>`,
    '',
    `Delivery: ${delivery.label || '—'}`,
    ...delivery.warnings.map((w) => `  ⚠ ${w}`),
    '',
    ...(addr
      ? [
          'Ship to:',
          `  ${ship?.name ?? ''}`,
          `  ${addr.line1 ?? ''}`,
          ...(addr.line2 ? [`  ${addr.line2}`] : []),
          `  ${addr.city ?? ''} ${addr.state ?? ''} ${addr.postal_code ?? ''}`,
          `  ${addr.country ?? ''}`,
        ]
      : ['No address was taken (pick-up). Email the customer to arrange it.']),
    ...(stockNotes.length ? ['', 'Stock:', ...stockNotes] : []),
    '',
    `Stripe: https://dashboard.stripe.com/payments/${session.payment_intent}`,
  ].join('\n');

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.MAIL_FROM ?? 'bolder orders <orders@boldermade.ca>',
      to: [to],
      subject: `New order — ${lines.map((l) => titleOf(l.slug)).join(', ')}`,
      text,
    }),
  });
  if (!res.ok) throw new Error(`resend ${res.status}: ${await res.text()}`);
}
