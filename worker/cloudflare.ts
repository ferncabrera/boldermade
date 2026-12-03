/**
 * Visitors, for the editor's "Numbers & links" page, from Cloudflare Web
 * Analytics: the beacon every page of the live shop carries, which counts
 * everyone and sets no cookie.
 *
 * Read with an API token that can do one thing, read the account's analytics
 * (CLOUDFLARE_ANALYTICS_TOKEN, with CLOUDFLARE_ACCOUNT_ID). Only the shop
 * itself is counted: not staging, and not the editor's own pages.
 *
 * Cloudflare samples: at this shop's size it keeps one page view in ten and
 * multiplies back up, so small numbers come in tens.
 */
import type { Visitors } from '../src/lib/shop-summary.ts';

type Fetch = typeof fetch;

/** The one address the shop is served at. */
export const SHOP_HOST = 'www.boldermade.ca';
/** Arrivals from these are the shop's own pages, or a customer coming back from paying: not a source. */
const NOT_A_SOURCE = new Set([SHOP_HOST, 'boldermade.ca', 'checkout.stripe.com']);

const QUERY = `query($account: string!, $shop: AccountRumPageloadEventsAdaptiveGroupsFilter_InputObject!) {
  viewer { accounts(filter: { accountTag: $account }) {
    totals: rumPageloadEventsAdaptiveGroups(limit: 1, filter: $shop) { count sum { visits } }
    pages: rumPageloadEventsAdaptiveGroups(limit: 5, filter: $shop, orderBy: [count_DESC]) { count dimensions { requestPath } }
    sources: rumPageloadEventsAdaptiveGroups(limit: 10, filter: $shop, orderBy: [sum_visits_DESC]) { sum { visits } dimensions { refererHost } }
    countries: rumPageloadEventsAdaptiveGroups(limit: 5, filter: $shop, orderBy: [sum_visits_DESC]) { sum { visits } dimensions { countryName } }
  } }
}`;

interface Group {
  count?: number;
  sum?: { visits?: number };
  dimensions?: { requestPath?: string; refererHost?: string; countryName?: string };
}
interface Answer {
  data?: { viewer?: { accounts?: { totals?: Group[]; pages?: Group[]; sources?: Group[]; countries?: Group[] }[] } } | null;
  errors?: { message?: string }[] | null;
}

const iso = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 19) + 'Z';

/** Visits and page views of the shop over the last 30 days, and where they came from. Never throws. */
export async function visitors(
  token: string | undefined,
  account: string | undefined,
  now: number,
  fetcher: Fetch = fetch
): Promise<Visitors> {
  if (!token || !account) return { connected: false };
  try {
    const res = await fetcher('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        query: QUERY,
        variables: {
          account,
          shop: {
            AND: [
              { datetime_geq: iso(now - 30 * 86_400), datetime_leq: iso(now) },
              { requestHost: SHOP_HOST },
              { requestPath_notlike: '/keystatic%' },
            ],
          },
        },
      }),
    });
    const answer = (await res.json().catch(() => ({}))) as Answer;
    const said = answer.errors?.map((e) => e.message).filter(Boolean).join('; ');
    if (!res.ok || said) throw new Error(`${res.status}: ${said || 'no reason given'}`.slice(0, 400));
    const data = answer.data?.viewer?.accounts?.[0];
    if (!data) throw new Error('Cloudflare answered without the account: is CLOUDFLARE_ACCOUNT_ID right?');

    return {
      connected: true,
      visits: data.totals?.[0]?.sum?.visits ?? 0,
      pageViews: data.totals?.[0]?.count ?? 0,
      pages: (data.pages ?? []).map((g) => ({ path: g.dimensions?.requestPath ?? '', views: g.count ?? 0 })),
      sources: (data.sources ?? [])
        .map((g) => ({ from: g.dimensions?.refererHost ?? '', visits: g.sum?.visits ?? 0 }))
        .filter((s) => s.visits > 0 && !NOT_A_SOURCE.has(s.from))
        .slice(0, 5),
      countries: (data.countries ?? [])
        .map((g) => ({ country: g.dimensions?.countryName ?? '', visits: g.sum?.visits ?? 0 }))
        .filter((c) => c.visits > 0),
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error('overview: Cloudflare analytics failed', detail);
    return { connected: true, error: 'Cloudflare’s visitor numbers could not be read just now.', detail };
  }
}
