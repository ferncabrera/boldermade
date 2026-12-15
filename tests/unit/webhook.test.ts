import Stripe from 'stripe';
import { afterEach, beforeEach, describe as group, expect, it, vi } from 'vitest';
import catalog from '../../src/generated/catalog.json' with { type: 'json' };
import { FLAG_KEPT_AFTER_COMMIT, soldFlagHolds } from '../../src/lib/sold-flag.ts';
import type { Env } from '../../worker/env.ts';
import { webhook } from '../../worker/webhook.ts';

/**
 * A paid order, end to end inside the Worker: the flag goes up at once, the
 * stock commit is made, and the flag then names that commit — so checkout can
 * let go of it exactly when the shop is built from it (src/lib/sold-flag.ts).
 * GitHub, Resend and KV are fakes; the Stripe signature is real.
 */
const SECRET = 'whsec_unit_test';
const STOCK_COMMIT = 'c'.repeat(40);
const COMMITTED_AT = '2026-12-07T17:00:02Z';

// Whichever piece the content has today that is one of a kind and one row.
const piece = catalog.find((p) => p.sizing !== 'variants' && p.variants[0]?.stock != null);

const file = (slug: string) =>
  `---\ntitle: ${slug}\nstatus: published\nsizing: fixed\nvariants:\n  - size: ''\n    price: 28500\n    stock: '1'\n---\n\nbody\n`;

/** A KV that can refuse chosen writes to a piece's flag, counted from 1. */
function kv(refuse: number[] = []) {
  const store = new Map<string, { value: string; ttl?: number }>();
  let flagWrites = 0;
  return {
    store,
    get: async (key: string) => store.get(key)?.value ?? null,
    put: async (key: string, value: string, options?: { expirationTtl?: number }) => {
      if (!key.startsWith('~') && refuse.includes(++flagWrites)) throw new Error('KV PUT failed: 429 Too Many Requests');
      store.set(key, { value, ttl: options?.expirationTtl });
    },
  };
}

let emails: string[];
let committed: string[];

beforeEach(() => {
  emails = [];
  committed = [];
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith('https://api.resend.com/')) {
      emails.push(JSON.parse(String(init?.body)).text);
      return Response.json({ id: 'email' });
    }
    if (url.includes('/contents/') && init?.method === 'PUT') {
      committed.push(atob(JSON.parse(String(init.body)).content));
      return Response.json({ commit: { sha: STOCK_COMMIT, committer: { date: COMMITTED_AT } } });
    }
    if (url.includes('/contents/')) return Response.json({ content: btoa(file(piece!.slug)), sha: 'blob' });
    return new Response('not faked', { status: 500 });
  });
});
afterEach(() => vi.unstubAllGlobals());

async function paid(env: Env) {
  const payload = JSON.stringify({
    id: `evt_${Math.random().toString(36).slice(2)}`,
    object: 'event',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_test',
        object: 'checkout.session',
        payment_status: 'paid',
        amount_total: 28500,
        currency: 'cad',
        payment_intent: 'pi_test',
        metadata: { item_0: `${piece!.slug}||1`, shipping: 'Pick up', country: 'CA' },
      },
    },
  });
  const signature = await new Stripe('sk_test_unused').webhooks.generateTestHeaderStringAsync({ payload, secret: SECRET });
  return webhook(new Request('https://www.boldermade.ca/api/webhook', { method: 'POST', body: payload, headers: { 'stripe-signature': signature } }), env);
}

const shop = (SOLD: ReturnType<typeof kv>) =>
  ({
    STRIPE_WEBHOOK_SECRET: SECRET,
    SOLD,
    GITHUB_TOKEN: 'github_pat_fake',
    GITHUB_REPO: 'ferncabrera/boldermade',
    GITHUB_BRANCH: 'main',
    RESEND_API_KEY: 're_fake',
    ORDER_NOTIFY_EMAIL: 'orders@example.com',
  }) as unknown as Env;

group.skipIf(!piece)('a paid order for a piece of one', () => {
  it('lowers its stock, and leaves a flag naming the stock commit, kept for housekeeping only', async () => {
    const SOLD = kv();
    expect((await paid(shop(SOLD))).status).toBe(200);

    expect(committed).toHaveLength(1);
    expect(committed[0]).toContain('stock: "0"');

    const flag = SOLD.store.get(`${piece!.slug}:`)!;
    expect(JSON.parse(flag.value)).toMatchObject({ commit: STOCK_COMMIT, committedAt: COMMITTED_AT });
    expect(flag.ttl).toBe(FLAG_KEPT_AFTER_COMMIT);
    expect(emails[0]).toContain('marked sold on the site automatically (0 left)');
  });

  it('is refused at checkout until the shop is built from that commit', async () => {
    const SOLD = kv();
    await paid(shop(SOLD));
    const flag = SOLD.store.get(`${piece!.slug}:`)!.value;
    expect(soldFlagHolds(flag, { commit: 'a'.repeat(40), committedAt: '2026-12-06T19:45:21Z' })).toBe(true);
    expect(soldFlagHolds(flag, { commit: STOCK_COMMIT, committedAt: COMMITTED_AT })).toBe(false);
  });

  it('tries the flag again when KV refuses a second write to it so soon', async () => {
    const SOLD = kv([2]);
    await paid(shop(SOLD));
    expect(JSON.parse(SOLD.store.get(`${piece!.slug}:`)!.value).commit).toBe(STOCK_COMMIT);
  });

  it('still reports the stock as updated when KV refuses the flag twice, and the flag from the sale holds', async () => {
    const SOLD = kv([2, 3]);
    await paid(shop(SOLD));
    expect(committed).toHaveLength(1);
    expect(emails[0]).toContain('marked sold on the site automatically');
    expect(emails[0]).not.toContain('NOT updated');
    const flag = SOLD.store.get(`${piece!.slug}:`)!;
    expect(flag.ttl).toBeUndefined();
    expect(soldFlagHolds(flag.value, { commit: STOCK_COMMIT, committedAt: '2030-01-01T00:00:00Z' })).toBe(true);
  });

  it('on staging, with no token to commit with, leaves a flag that holds', async () => {
    const SOLD = kv();
    await paid({ ...shop(SOLD), GITHUB_TOKEN: undefined, GITHUB_REPO: '' } as Env);
    expect(committed).toEqual([]);
    expect(soldFlagHolds(SOLD.store.get(`${piece!.slug}:`)!.value, { commit: 'b'.repeat(40), committedAt: '2030-01-01T00:00:00Z' })).toBe(true);
  });
});
