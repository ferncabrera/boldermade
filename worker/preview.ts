/**
 * The editor's previews of pieces, and the question each one asks.
 *
 *   /shop/preview/<slug>     a piece's listing, draft or not. The page itself
 *                            is a static file like any other; this decides who
 *                            is served it.
 *   GET /api/admin/build     "is the build I am showing the latest Save?"
 *
 * A draft holds a price and photos that are not public yet, so a preview is
 * served only to someone who may edit the shop: the same check as the editor's
 * numbers (worker/admin.ts). Anyone else is told to sign in, and learns nothing
 * about which pieces exist.
 */
import { editorToken, mayEditShop } from './admin.ts';
import type { Env } from './env.ts';
import { json } from './http.ts';
import { LIVE_BRANCH, STAGING_BRANCH } from '../src/lib/editor-branch.ts';
import { REPOSITORY } from '../src/lib/repository.ts';

type Fetch = typeof fetch;

const PRIVATE = { 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' };

const page = (title: string, body: string, status: number, refresh = false) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
      `<meta name="robots" content="noindex, nofollow">${refresh ? '<meta http-equiv="refresh" content="20">' : ''}<title>${title}</title>` +
      `<style>body{font:16px/1.5 system-ui,sans-serif;max-width:34rem;margin:18vh auto;padding:0 1.5rem;color:#222}a{color:inherit}</style>` +
      `</head><body><h1 style="font-size:1.25rem">${title}</h1>${body}</body></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', ...PRIVATE } }
  );

export async function previewPage(request: Request, env: Env, check: typeof mayEditShop = mayEditShop): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
  }

  const token = editorToken(request);
  const allowed = token ? await check(token) : false;
  if (allowed === null) {
    return page('The preview could not be opened', '<p>GitHub could not be reached to check who you are. Try again in a moment.</p>', 502);
  }
  if (!allowed) {
    return page(
      'Previews are for the shop’s editor',
      '<p><a href="/keystatic">Sign in to the editor</a>, then open the preview again from the piece.</p>',
      404
    );
  }

  const built = await env.ASSETS.fetch(request);
  if (built.status === 404) {
    // A piece saved for the first time has no page until that Save is built.
    return page(
      'This preview is being built',
      '<p>A new piece’s preview appears about three minutes after its first Save. This page will show it by itself.</p>' +
        '<p><a href="/keystatic">Back to the editor</a></p>',
      404,
      true
    );
  }
  const headers = new Headers(built.headers);
  for (const [name, value] of Object.entries(PRIVATE)) headers.set(name, value);
  return new Response(built.body, { status: built.status, headers });
}

/**
 * The newest commit on a branch, as seen by the person asking. `null` when
 * GitHub will not say (not signed in, no access, unreachable).
 */
export async function latestSave(token: string, branch: string, fetcher: Fetch = fetch): Promise<string | null> {
  try {
    const res = await fetcher(`https://api.github.com/repos/${REPOSITORY}/commits/${branch}`, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github.sha', 'user-agent': 'boldermade-worker' },
    });
    const sha = res.ok ? (await res.text()).trim() : '';
    return /^[0-9a-f]{40}$/.test(sha) ? sha : null;
  } catch {
    return null;
  }
}

/** GET /api/admin/build?branch=…&have=<the build a preview is showing> → { current: true | false | null } */
export async function buildStatus(request: Request, _env: Env, fetcher: Fetch = fetch): Promise<Response> {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { allow: 'GET' } });
  const token = editorToken(request);
  if (!token) return json({ error: 'Sign in to the editor first.' }, 401);

  const ask = new URL(request.url).searchParams;
  const branch = ask.get('branch') ?? '';
  const have = ask.get('have') ?? '';
  if ((branch !== LIVE_BRANCH && branch !== STAGING_BRANCH) || !/^[0-9a-f]{40}$/.test(have)) {
    return json({ error: 'Not a build of this site.' }, 400);
  }
  // Reading a private repository's branch is itself the proof of access.
  const latest = await latestSave(token, branch, fetcher);
  return json({ current: latest === null ? null : latest === have });
}
