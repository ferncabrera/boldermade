import { describe as group, expect, it } from 'vitest';
import { visitors } from '../../worker/cloudflare.ts';

/**
 * Visitor numbers on the editor's "Numbers & links" page, from Cloudflare Web
 * Analytics. The answers here have the shape Cloudflare's API really gave on
 * 2 December 2026, when the query was run against the shop's own account.
 */
const NOW = 1_800_000_000;
const ACCOUNT = 'a'.repeat(32);

type Call = { url: string; auth: string | null; body: { query: string; variables: { account: string; shop: { AND: unknown[] } } } };
const cloudflare = (answer: unknown, status = 200, calls: Call[] = []) =>
  (async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), auth: new Headers(init?.headers).get('authorization'), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(answer), { status });
  }) as typeof fetch;

const answer = {
  data: {
    viewer: {
      accounts: [
        {
          totals: [{ count: 160, sum: { visits: 70 } }],
          pages: [
            { count: 30, dimensions: { requestPath: '/shop' } },
            { count: 30, dimensions: { requestPath: '/' } },
          ],
          sources: [
            { sum: { visits: 30 }, dimensions: { refererHost: '' } },
            { sum: { visits: 20 }, dimensions: { refererHost: 'www.instagram.com' } },
            { sum: { visits: 10 }, dimensions: { refererHost: 'checkout.stripe.com' } }, // back from paying
            { sum: { visits: 10 }, dimensions: { refererHost: 'www.boldermade.ca' } }, // the shop's own pages
            { sum: { visits: 0 }, dimensions: { refererHost: 'www.google.com' } }, // a page view inside a visit, not an arrival
          ],
          countries: [
            { sum: { visits: 60 }, dimensions: { countryName: 'CA' } },
            { sum: { visits: 10 }, dimensions: { countryName: 'US' } },
            { sum: { visits: 0 }, dimensions: { countryName: 'GB' } },
          ],
        },
      ],
    },
  },
  errors: null,
};

group('visitors, from Cloudflare', () => {
  it('nothing, without both the token and the account', async () => {
    const never = cloudflare(answer);
    expect(await visitors(undefined, ACCOUNT, NOW, never)).toEqual({ connected: false });
    expect(await visitors('token', undefined, NOW, never)).toEqual({ connected: false });
  });

  it('visits and pages looked at, the busiest pages, and where visits really came from', async () => {
    expect(await visitors('token', ACCOUNT, NOW, cloudflare(answer))).toEqual({
      connected: true,
      visits: 70,
      pageViews: 160,
      pages: [
        { path: '/shop', views: 30 },
        { path: '/', views: 30 },
      ],
      // Not the shop's own pages, not the way back from Stripe, not zero.
      sources: [
        { from: '', visits: 30 },
        { from: 'www.instagram.com', visits: 20 },
      ],
      countries: [
        { country: 'CA', visits: 60 },
        { country: 'US', visits: 10 },
      ],
    });
  });

  it('asks about the shop alone: the last 30 days, not staging, not the editor', async () => {
    const calls: Call[] = [];
    await visitors('token', ACCOUNT, NOW, cloudflare(answer, 200, calls));
    expect(calls[0]!.url).toBe('https://api.cloudflare.com/client/v4/graphql');
    expect(calls[0]!.auth).toBe('Bearer token');
    expect(calls[0]!.body.variables.account).toBe(ACCOUNT);
    expect(calls[0]!.body.variables.shop.AND).toEqual([
      { datetime_geq: '2026-12-16T08:00:00Z', datetime_leq: '2027-01-15T08:00:00Z' },
      { requestHost: 'www.boldermade.ca' },
      { requestPath_notlike: '/keystatic%' },
    ]);
  });

  it('a shop nobody has visited yet is zeros, not an error', async () => {
    const empty = { data: { viewer: { accounts: [{ totals: [], pages: [], sources: [], countries: [] }] } }, errors: null };
    expect(await visitors('token', ACCOUNT, NOW, cloudflare(empty))).toEqual({
      connected: true,
      visits: 0,
      pageViews: 0,
      pages: [],
      sources: [],
      countries: [],
    });
  });

  it('Cloudflare’s refusal is reported with its reason: here, the wrong account', async () => {
    // What it really answers for an account the token cannot read: 200, with errors.
    const refused = { data: null, errors: [{ message: 'not authorized for that account' }] };
    expect(await visitors('token', ACCOUNT, NOW, cloudflare(refused))).toEqual({
      connected: true,
      error: 'Cloudflare’s visitor numbers could not be read just now.',
      detail: '200: not authorized for that account',
    });
  });

  it('nor does an outage throw', async () => {
    const down = (async () => {
      throw new Error('connection reset');
    }) as typeof fetch;
    expect(await visitors('token', ACCOUNT, NOW, down)).toMatchObject({ connected: true, detail: 'connection reset' });
    expect(await visitors('token', ACCOUNT, NOW, cloudflare('gateway timeout', 504))).toMatchObject({ detail: '504: no reason given' });
  });
});
