/**
 * GET /api/admin/overview — the numbers on the editor's "Overview" page.
 *
 * Who may see them is who may edit the shop. The editor keeps the signed-in
 * person's GitHub token in a cookie; this asks GitHub, with that token, whether
 * its owner can write to the shop's repository. Nothing is trusted from the
 * browser beyond that token, and nothing is stored.
 *
 * What is returned is totals and piece names only: no customer's name, email
 * or address ever leaves Stripe through here.
 *
 * Each source answers for itself: one that is not set up says so, and one that
 * fails does not take the others with it.
 */
import catalog from '../src/generated/catalog.json';
import { REPOSITORY } from '../src/lib/repository.ts';
import { SALES_WINDOW, salesSummary, shelf, type Charge, type Overview, type Payments } from '../src/lib/shop-summary.ts';
import type { Env } from './env.ts';
import { visitors } from './cloudflare.ts';
import { googleReports } from './google.ts';
import { json } from './http.ts';

type Fetch = typeof fetch;

/** The cookie Keystatic's editor keeps the GitHub token in (it reads it from script, so it is not HttpOnly). */
const TOKEN_COOKIE = 'keystatic-gh-access-token';

export function editorToken(request: Request): string | null {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at !== -1 && part.slice(0, at).trim() === TOKEN_COOKIE) {
      try {
        return decodeURIComponent(part.slice(at + 1).trim()) || null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Can the owner of this GitHub token write to the shop's repository? `null`: GitHub could not be asked. */
export async function mayEditShop(token: string, fetcher: Fetch = fetch): Promise<boolean | null> {
  let res: Response;
  try {
    res = await fetcher(`https://api.github.com/repos/${REPOSITORY}`, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'boldermade-worker' },
    });
  } catch {
    return null;
  }
  if (res.status === 401 || res.status === 403 || res.status === 404) return false;
  if (!res.ok) return null;
  const repo = (await res.json()) as { permissions?: { push?: boolean } };
  return repo.permissions?.push === true;
}

const cad = (amounts: { amount: number; currency: string }[] | undefined) =>
  (amounts ?? []).filter((a) => a.currency === 'cad').reduce((sum, a) => sum + a.amount, 0);

/** Sales, balance and the latest orders, from Stripe. Never throws. */
export async function payments(key: string | undefined, now: number, fetcher: Fetch = fetch): Promise<Payments> {
  if (!key) return { connected: false };
  const stripe = async <T>(path: string): Promise<T> => {
    const res = await fetcher(`https://api.stripe.com/v1/${path}`, { headers: { authorization: `Bearer ${key}` } });
    if (!res.ok) throw new Error(`Stripe answered ${res.status} for ${path.split('?')[0]}`);
    return (await res.json()) as T;
  };

  try {
    const charges = async () => {
      const all: (Charge & { id: string })[] = [];
      // 300 payments in 60 days is far beyond this shop; the cap only bounds the wait.
      for (let page = 0; page < 3; page++) {
        const after = all.length ? `&starting_after=${all[all.length - 1]!.id}` : '';
        const list = await stripe<{ data: (Charge & { id: string })[]; has_more: boolean }>(
          `charges?limit=100&created[gte]=${now - SALES_WINDOW}${after}`
        );
        all.push(...list.data);
        if (!list.has_more) break;
      }
      return all;
    };
    const [paid, balance, sessions] = await Promise.all([
      charges(),
      stripe<{ available?: { amount: number; currency: string }[]; pending?: { amount: number; currency: string }[] }>('balance'),
      stripe<{
        data: { created: number; amount_total: number | null; line_items?: { data: { description: string | null; quantity: number | null }[] } }[];
      }>('checkout/sessions?limit=5&status=complete&expand[]=data.line_items'),
    ]);
    return {
      connected: true,
      test: !/^(sk|rk)_live_/.test(key),
      sales: salesSummary(paid, now),
      balance: { pending: cad(balance.pending), available: cad(balance.available) },
      recent: sessions.data.map((s) => ({
        when: s.created,
        total: s.amount_total ?? 0,
        items: (s.line_items?.data ?? []).map((i) => ({ name: i.description ?? 'A piece', quantity: i.quantity ?? 1 })),
      })),
    };
  } catch (err) {
    console.error('overview: payments failed', err instanceof Error ? err.message : err);
    return { connected: true, error: 'Stripe could not be reached just now.' };
  }
}

export async function overview(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { allow: 'GET' } });

  // `npm run dev` has no sign-in: the editor there works on local files.
  if (!env.DEV_NO_SIGN_IN) {
    const token = editorToken(request);
    if (!token) return json({ error: 'Sign in to the editor first.' }, 401);
    const allowed = await mayEditShop(token);
    if (allowed === null) return json({ error: 'GitHub could not be reached to check who you are. Try again.' }, 502);
    if (!allowed) return json({ error: 'This account cannot edit the shop.' }, 403);
  }

  const now = Math.floor(Date.now() / 1000);
  const [paid, visited, google] = await Promise.all([
    payments(env.STRIPE_SECRET_KEY, now),
    visitors(env.CLOUDFLARE_ANALYTICS_TOKEN, env.CLOUDFLARE_ACCOUNT_ID, now),
    googleReports(env.GOOGLE_SERVICE_ACCOUNT, now),
  ]);
  const body: Overview = {
    at: now,
    shelf: shelf(catalog as { variants: { stock: number | null }[] }[]),
    payments: paid,
    visitors: visited,
    ...google,
  };
  return json(body);
}
