import { describe as group, expect, it } from 'vitest';
import { editorToken, mayEditShop, payments } from '../../worker/admin.ts';
import { DEVELOPER_LINKS, SHOP_LINKS } from '../../src/lib/admin-links.ts';
import { compared, salesSummary, shelf, type Charge } from '../../src/lib/shop-summary.ts';

/**
 * The editor's "Numbers & links" page: what the shop's numbers are made of,
 * and who is allowed to ask for them.
 */
const DAY = 86_400;
const NOW = 1_800_000_000;
const charge = (daysAgo: number, amount: number, more: Partial<Charge> = {}): Charge & { id: string } => ({
  id: `ch_${daysAgo}_${amount}`,
  amount,
  amount_refunded: 0,
  created: NOW - daysAgo * DAY,
  currency: 'cad',
  paid: true,
  status: 'succeeded',
  ...more,
});

group('sales, from Stripe’s payments', () => {
  const charges = [
    charge(1, 13_500),
    charge(3, 30_000),
    charge(10, 28_500, { amount_refunded: 28_500 }), // refunded in full: money back, not an order
    charge(20, 34_000, { amount_refunded: 4_000 }), // part refunded: still an order
    charge(45, 11_000),
    charge(2, 99_900, { paid: false, status: 'failed' }), // a declined card is not a sale
    charge(2, 5_000, { currency: 'usd' }), // the shop charges in CAD only
    charge(70, 50_000), // older than anything shown
  ];

  it('adds up the last 7 and 30 days, after refunds, and the 30 days before', () => {
    expect(salesSummary(charges, NOW)).toEqual({
      last7: { orders: 2, sales: 43_500, refunded: 0 },
      last30: { orders: 3, sales: 73_500, refunded: 32_500 },
      previous30: { orders: 1, sales: 11_000, refunded: 0 },
    });
  });

  it('a payment made this very second counts', () => {
    expect(salesSummary([charge(0, 1_000)], NOW).last7).toEqual({ orders: 1, sales: 1_000, refunded: 0 });
  });

  it('says how a month compares with the one before, in words', () => {
    const money = (cents: number) => `$${cents / 100}`;
    expect(compared(73_500, 11_000, money)).toBe('$625 more than the 30 days before');
    expect(compared(11_000, 73_500, money)).toBe('$625 less than the 30 days before');
    expect(compared(5_000, 5_000, money)).toBe('the same as the 30 days before');
    expect(compared(0, 0, money)).toBe('');
  });
});

group('what is in the shop', () => {
  it('counts pieces for sale, one-offs left, and sold', () => {
    expect(
      shelf([
        { variants: [{ stock: 1 }] }, // a one-off, for sale
        { variants: [{ stock: 0 }] }, // sold
        { variants: [{ stock: null }, { stock: null }] }, // made to order, every size
        { variants: [{ stock: 0 }, { stock: 2 }] }, // one size gone, one left
      ])
    ).toEqual({ listed: 4, forSale: 3, sold: 1, oneOffsLeft: 2 });
  });
});

group('who may see the numbers', () => {
  const asked: { url: string; auth: string | null }[] = [];
  const github = (status: number, body: unknown = {}) =>
    (async (url: RequestInfo | URL, init?: RequestInit) => {
      asked.push({ url: String(url), auth: new Headers(init?.headers).get('authorization') });
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;
  const offline = (async () => {
    throw new Error('offline');
  }) as typeof fetch;

  it('reads the editor’s sign-in from its cookie, and nothing else', () => {
    const request = (cookie?: string) =>
      new Request('https://www.boldermade.ca/api/admin/overview', { headers: cookie ? { cookie } : {} });
    expect(editorToken(request('a=1; keystatic-gh-access-token=ghu_abc%2B1; b=2'))).toBe('ghu_abc+1');
    expect(editorToken(request('not-keystatic-gh-access-token=ghu_abc'))).toBeNull();
    expect(editorToken(request('keystatic-gh-access-token='))).toBeNull();
    expect(editorToken(request('keystatic-gh-access-token=%E0%A4%A'))).toBeNull();
    expect(editorToken(request())).toBeNull();
  });

  it('asks GitHub whether that person can write to the shop’s repository', async () => {
    expect(await mayEditShop('ghu_abc', github(200, { permissions: { push: true } }))).toBe(true);
    expect(asked.at(-1)).toEqual({ url: 'https://api.github.com/repos/ferncabrera/boldermade', auth: 'Bearer ghu_abc' });
  });

  it('refuses someone who can only read it, cannot see it, or is not signed in', async () => {
    expect(await mayEditShop('t', github(200, { permissions: { push: false, pull: true } }))).toBe(false);
    expect(await mayEditShop('t', github(200, {}))).toBe(false);
    for (const status of [401, 403, 404]) expect(await mayEditShop('t', github(status)), String(status)).toBe(false);
  });

  it('does not guess when GitHub cannot be asked', async () => {
    expect(await mayEditShop('t', github(500))).toBeNull();
    expect(await mayEditShop('t', offline)).toBeNull();
  });
});

group('what is asked of Stripe', () => {
  const stripe = (answers: Record<string, unknown>, seen: string[] = []) =>
    (async (url: RequestInfo | URL, init?: RequestInit) => {
      const path = String(url).replace('https://api.stripe.com/v1/', '');
      seen.push(`${new Headers(init?.headers).get('authorization')} ${path}`);
      const key = Object.keys(answers).find((k) => path.startsWith(k));
      return key ? new Response(JSON.stringify(answers[key])) : new Response('{}', { status: 500 });
    }) as typeof fetch;

  const answers = {
    charges: { data: [charge(1, 13_500), charge(40, 20_000)], has_more: false },
    balance: {
      available: [{ amount: 1_000, currency: 'cad' }],
      pending: [
        { amount: 12_000, currency: 'cad' },
        { amount: 900, currency: 'usd' },
      ],
    },
    'checkout/sessions': {
      data: [
        {
          created: NOW - DAY,
          amount_total: 13_500,
          customer_details: { email: 'someone@example.com', name: 'Some One' },
          line_items: { data: [{ description: 'opal shark sz 10', quantity: 1 }] },
        },
      ],
    },
  };

  it('nothing, without a key', async () => {
    expect(await payments(undefined, NOW, stripe({}))).toEqual({ connected: false });
  });

  it('sales, the balance on its way, and the latest orders by piece', async () => {
    const seen: string[] = [];
    expect(await payments('sk_live_x', NOW, stripe(answers, seen))).toEqual({
      connected: true,
      test: false,
      sales: {
        last7: { orders: 1, sales: 13_500, refunded: 0 },
        last30: { orders: 1, sales: 13_500, refunded: 0 },
        previous30: { orders: 1, sales: 20_000, refunded: 0 },
      },
      balance: { pending: 12_000, available: 1_000 },
      recent: [{ when: NOW - DAY, total: 13_500, items: [{ name: 'opal shark sz 10', quantity: 1 }] }],
    });
    expect(seen.every((s) => s.startsWith('Bearer sk_live_x '))).toBe(true);
    expect(seen.some((s) => s.includes(`charges?limit=100&created[gte]=${NOW - 60 * DAY}`))).toBe(true);
  });

  it('never passes on who bought', async () => {
    const answer = JSON.stringify(await payments('sk_live_x', NOW, stripe(answers)));
    expect(answer).not.toContain('someone@example.com');
    expect(answer).not.toContain('Some One');
  });

  it('says when the key is a test key, as on staging', async () => {
    expect(await payments('sk_test_x', NOW, stripe(answers))).toMatchObject({ test: true });
    expect(await payments('rk_live_x', NOW, stripe(answers))).toMatchObject({ test: false });
  });

  it('a failure is reported as one, without the reason Stripe gave', async () => {
    expect(await payments('sk_live_x', NOW, stripe({}))).toEqual({
      connected: true,
      error: 'Stripe could not be reached just now.',
    });
  });
});

group('the links', () => {
  const all = [...SHOP_LINKS, ...DEVELOPER_LINKS].flatMap((g) => g.links.map((l) => ({ group: g.title, ...l })));

  it('each goes somewhere secure, or to this site, and says what it is for', () => {
    for (const link of all) {
      expect(link.href, link.label).toMatch(/^(https:\/\/[a-z0-9.-]+\/|\/[a-z])/);
      expect(link.note.length, link.label).toBeGreaterThan(15);
      expect(() => new URL(link.href, 'https://www.boldermade.ca'), link.label).not.toThrow();
    }
  });

  it('no two in a group share a name', () => {
    const names = all.map((l) => `${l.group} / ${l.label}`);
    expect(new Set(names).size).toBe(names.length);
  });
});
