import { describe as group, expect, it } from 'vitest';
import { buildStatus, latestSave, previewPage } from '../../worker/preview.ts';
import type { Env } from '../../worker/env.ts';

/**
 * The editor's previews of pieces: who is served one, and how a preview knows
 * whether it shows the latest Save.
 */
const SHA = 'a'.repeat(40);
const NEWER = 'b'.repeat(40);

const site = (status = 200, served: string[] = []) =>
  ({
    ASSETS: {
      fetch: async (request: Request) => {
        served.push(new URL(request.url).pathname);
        return new Response(status === 200 ? '<html>the listing</html>' : 'not found', {
          status,
          headers: { 'content-type': 'text/html', 'cache-control': 'public, max-age=0' },
        });
      },
    },
  }) as unknown as Env;

const visit = (cookie?: string, method = 'GET') =>
  new Request('https://www.boldermade.ca/shop/preview/a-draft-ring', { method, headers: cookie ? { cookie } : {} });
const signedIn = 'keystatic-gh-access-token=ghu_someone';
const may = (answer: boolean | null) => async () => answer;

group('who is served a preview', () => {
  it('nobody who is not signed in to the editor, and the page itself is never fetched', async () => {
    const served: string[] = [];
    const res = await previewPage(visit(), site(200, served), may(true));
    expect(res.status).toBe(404);
    expect(await res.text()).toContain('Sign in to the editor');
    expect(served).toEqual([]);
  });

  it('nor someone signed in who cannot edit the shop', async () => {
    const served: string[] = [];
    const res = await previewPage(visit(signedIn), site(200, served), may(false));
    expect(res.status).toBe(404);
    expect(served).toEqual([]);
  });

  it('someone who can edit the shop gets the page, marked private and not for search engines', async () => {
    const res = await previewPage(visit(signedIn), site(), may(true));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('<html>the listing</html>');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });

  it('a piece saved for the first time is "being built", and the page tries again by itself', async () => {
    const res = await previewPage(visit(signedIn), site(404), may(true));
    expect(res.status).toBe(404);
    const body = await res.text();
    expect(body).toContain('This preview is being built');
    expect(body).toContain('<meta http-equiv="refresh" content="20">');
  });

  it('says so when GitHub cannot be asked, rather than guessing either way', async () => {
    const served: string[] = [];
    const res = await previewPage(visit(signedIn), site(200, served), may(null));
    expect(res.status).toBe(502);
    expect(served).toEqual([]);
  });

  it('is only ever read', async () => {
    expect((await previewPage(visit(signedIn, 'POST'), site(), may(true))).status).toBe(405);
  });
});

group('whether a preview shows the latest Save', () => {
  const github = (status: number, body: string, asked: string[] = []) =>
    (async (url: RequestInfo | URL, init?: RequestInit) => {
      asked.push(`${new Headers(init?.headers).get('authorization')} ${url}`);
      return new Response(body, { status });
    }) as typeof fetch;
  const ask = (query: string, cookie: string | null = signedIn) =>
    new Request(`https://www.boldermade.ca/api/admin/build?${query}`, { headers: cookie ? { cookie } : {} });

  it('asks GitHub for the branch’s newest commit, as the person signed in', async () => {
    const asked: string[] = [];
    expect(await latestSave('ghu_someone', 'staging', github(200, `${NEWER}\n`, asked))).toBe(NEWER);
    expect(asked).toEqual(['Bearer ghu_someone https://api.github.com/repos/ferncabrera/boldermade/commits/staging']);
  });

  it('takes no answer from GitHub that is not a commit', async () => {
    expect(await latestSave('t', 'main', github(404, '{"message":"Not Found"}'))).toBeNull();
    expect(await latestSave('t', 'main', github(200, '<html>'))).toBeNull();
  });

  it('current when the build is the newest commit; behind when a newer one is waiting', async () => {
    const current = await buildStatus(ask(`branch=main&have=${SHA}`), site(), github(200, SHA));
    expect(await current.json()).toEqual({ current: true });
    const behind = await buildStatus(ask(`branch=main&have=${SHA}`), site(), github(200, NEWER));
    expect(await behind.json()).toEqual({ current: false });
  });

  it('cannot tell, and says so, when GitHub will not answer', async () => {
    const res = await buildStatus(ask(`branch=staging&have=${SHA}`), site(), github(401, ''));
    expect(await res.json()).toEqual({ current: null });
  });

  it('answers only for this site’s two branches, a real build, and someone signed in', async () => {
    const never = github(200, SHA);
    expect((await buildStatus(ask(`branch=some-other-branch&have=${SHA}`), site(), never)).status).toBe(400);
    expect((await buildStatus(ask('branch=main&have=not-a-build'), site(), never)).status).toBe(400);
    expect((await buildStatus(ask(`branch=main&have=${SHA}`, null), site(), never)).status).toBe(401);
  });
});
