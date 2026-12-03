/**
 * Two reports from Google for the editor's "Numbers & links" page:
 *
 *   - from Google Analytics: how many people came, and how far they got on the
 *     way to buying (the events the shop reports in src/lib/analytics.ts);
 *   - from Search Console: how often the shop came up in Google, and for what.
 *
 * Both are read as a service account: a Google identity for this purpose
 * only, with view-only access to the two properties. Its key is the secret
 * GOOGLE_SERVICE_ACCOUNT, the JSON file Google hands out, as it is.
 *
 * Nothing here throws. A report that cannot be had says so and why, and the
 * other is still shown.
 */
import type { Funnel, Search } from '../src/lib/shop-summary.ts';

type Fetch = typeof fetch;

/** The Google Analytics property for boldermade.ca (Admin → Property details). An ID, not a secret. */
export const GA_PROPERTY = '566244654';
/** The Search Console property: the whole domain, with or without www. */
export const SEARCH_PROPERTY = 'sc-domain:boldermade.ca';

const SCOPES = 'https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/webmasters.readonly';
const TOKEN_URI = 'https://oauth2.googleapis.com/token';

interface ServiceAccount {
  client_email: string;
  private_key: string;
}

const base64url = (bytes: Uint8Array | string): string => {
  const raw = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  let binary = '';
  for (const byte of raw) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** The key file's contents, or null if it is not one. */
export function serviceAccount(secret: string | undefined): ServiceAccount | null {
  if (!secret) return null;
  try {
    const parsed = JSON.parse(secret) as Partial<ServiceAccount>;
    return typeof parsed.client_email === 'string' && typeof parsed.private_key === 'string'
      ? { client_email: parsed.client_email, private_key: parsed.private_key }
      : null;
  } catch {
    return null;
  }
}

/**
 * A short-lived access token for the service account: a statement of who is
 * asking and for what, signed with the account's private key, exchanged with
 * Google for a token good for an hour.
 */
export async function accessToken(account: ServiceAccount, now: number, fetcher: Fetch = fetch): Promise<string> {
  const der = Uint8Array.from(atob(account.private_key.replace(/-----[A-Z ]+-----|\s/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const unsigned =
    base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) +
    '.' +
    base64url(JSON.stringify({ iss: account.client_email, scope: SCOPES, aud: TOKEN_URI, iat: now, exp: now + 600 }));
  const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)));

  const res = await fetcher(TOKEN_URI, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${base64url(signature)}`,
    }),
  });
  if (!res.ok) throw new Error(await reason(res));
  return ((await res.json()) as { access_token: string }).access_token;
}

/** Why Google refused, in its own words: "…API has not been used in project…", "…does not have sufficient permission…". */
async function reason(res: Response): Promise<string> {
  const text = await res.text();
  try {
    const body = JSON.parse(text) as { error?: { message?: string } | string; error_description?: string };
    const said = typeof body.error === 'object' ? body.error?.message : (body.error_description ?? body.error);
    if (said) return `${res.status}: ${said}`.slice(0, 400);
  } catch {
    /* not JSON */
  }
  return `${res.status}: ${text.slice(0, 200)}`;
}

async function ask<T>(url: string, token: string, body: unknown, fetcher: Fetch): Promise<T> {
  const res = await fetcher(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await reason(res));
  return (await res.json()) as T;
}

interface Report {
  rows?: { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] }[];
}

/** Visitors over the last 30 days, and how many times each step towards buying happened. */
export async function funnel(token: string, fetcher: Fetch = fetch): Promise<Funnel> {
  try {
    const dateRanges = [{ startDate: '30daysAgo', endDate: 'today' }];
    const steps = ['view_item', 'add_to_cart', 'begin_checkout', 'purchase'];
    const { reports } = await ask<{ reports?: Report[] }>(
      `https://analyticsdata.googleapis.com/v1beta/properties/${GA_PROPERTY}:batchRunReports`,
      token,
      {
        requests: [
          { dateRanges, metrics: [{ name: 'activeUsers' }, { name: 'sessions' }] },
          {
            dateRanges,
            dimensions: [{ name: 'eventName' }],
            metrics: [{ name: 'eventCount' }],
            dimensionFilter: { filter: { fieldName: 'eventName', inListFilter: { values: steps } } },
          },
        ],
      },
      fetcher
    );
    const number = (value: string | undefined) => Number(value ?? 0) || 0;
    const totals = reports?.[0]?.rows?.[0]?.metricValues;
    const times = (step: string) =>
      number(reports?.[1]?.rows?.find((row) => row.dimensionValues?.[0]?.value === step)?.metricValues?.[0]?.value);
    return {
      connected: true,
      visitors: number(totals?.[0]?.value),
      visits: number(totals?.[1]?.value),
      viewed: times('view_item'),
      carted: times('add_to_cart'),
      checkouts: times('begin_checkout'),
      purchases: times('purchase'),
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error('overview: Google Analytics failed', detail);
    return { connected: true, error: 'Google Analytics could not be read just now.', detail };
  }
}

const isoDay = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10);
/** Search Console's figures settle after about two days, so the 28 days end there. */
export const searchDays = (now: number) => ({ from: isoDay(now - 30 * 86_400), to: isoDay(now - 3 * 86_400) });

interface SearchRows {
  rows?: { keys?: string[]; clicks: number; impressions: number; position: number }[];
}

/** How often the shop was shown and clicked in Google over 28 days, and the searches behind it. */
export async function search(token: string, now: number, fetcher: Fetch = fetch): Promise<Search> {
  try {
    const { from, to } = searchDays(now);
    const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SEARCH_PROPERTY)}/searchAnalytics/query`;
    const [total, queries] = await Promise.all([
      ask<SearchRows>(url, token, { startDate: from, endDate: to }, fetcher),
      ask<SearchRows>(url, token, { startDate: from, endDate: to, dimensions: ['query'], rowLimit: 5 }, fetcher),
    ]);
    const all = total.rows?.[0];
    return {
      connected: true,
      from,
      to,
      clicks: all?.clicks ?? 0,
      shown: all?.impressions ?? 0,
      position: all ? Math.round(all.position * 10) / 10 : null,
      queries: (queries.rows ?? []).map((row) => ({ query: row.keys?.[0] ?? '', clicks: row.clicks, shown: row.impressions })),
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error('overview: Search Console failed', detail);
    return { connected: true, error: 'Search Console could not be read just now.', detail };
  }
}

/** Both reports, for whoever holds the key. Without one, neither is connected. */
export async function googleReports(secret: string | undefined, now: number, fetcher: Fetch = fetch): Promise<{ funnel: Funnel; search: Search }> {
  if (!secret) return { funnel: { connected: false }, search: { connected: false } };
  const account = serviceAccount(secret);
  let token: string;
  try {
    if (!account) throw new Error('GOOGLE_SERVICE_ACCOUNT is not a service account key file.');
    token = await accessToken(account, now, fetcher);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error('overview: Google sign-in failed', detail);
    const failed = { connected: true as const, error: 'Google did not accept the site’s key.', detail };
    return { funnel: failed, search: failed };
  }
  const [funnelReport, searchReport] = await Promise.all([funnel(token, fetcher), search(token, now, fetcher)]);
  return { funnel: funnelReport, search: searchReport };
}
