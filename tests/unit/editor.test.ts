import { describe, expect, it } from 'vitest';
import { editorApi, editorPage } from '../../worker/editor.ts';
import type { Env } from '../../worker/env.ts';

const asked: string[] = [];
const assets = {
  fetch: async (request: Request) => {
    asked.push(new URL(request.url).pathname);
    return new Response('the editor page');
  },
};
const configured = {
  KEYSTATIC_GITHUB_CLIENT_ID: 'Iv1.test',
  KEYSTATIC_GITHUB_CLIENT_SECRET: 'test-secret',
  KEYSTATIC_SECRET: 'test-secret-0123456789abcdef0123456789',
};
const env = (extra: Partial<Env> = {}): Env => ({ ASSETS: assets, ...extra });
const get = (path: string) => new Request(`https://shop.example${path}`);

describe('the editor’s sign-in', () => {
  it('says it is not set up, rather than failing, when any of its three secrets is missing', async () => {
    for (const missing of Object.keys(configured)) {
      const res = await editorApi(get('/api/keystatic/github/login'), env({ ...configured, [missing]: undefined }));
      expect(res.status, missing).toBe(503);
      expect(await res.json(), missing).toEqual({ error: expect.stringContaining('not set up') });
    }
  });

  it('says plainly when the session key is too short, instead of failing after GitHub', async () => {
    const res = await editorApi(get('/api/keystatic/github/login'), env({ ...configured, KEYSTATIC_SECRET: 'x'.repeat(31) }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: expect.stringContaining('at least 32 characters') });
    const enough = await editorApi(get('/api/keystatic/github/login'), env({ ...configured, KEYSTATIC_SECRET: 'x'.repeat(32) }));
    expect(enough.status).toBe(307);
  });

  it('sends the visitor to GitHub once it is set up, naming this site as the way back', async () => {
    const res = await editorApi(get('/api/keystatic/github/login'), env(configured));
    expect(res.status).toBe(307);
    const to = new URL(res.headers.get('location')!);
    expect(to.hostname).toBe('github.com');
    expect(to.searchParams.get('client_id')).toBe('Iv1.test');
    expect(to.searchParams.get('redirect_uri')).toBe('https://shop.example/api/keystatic/github/oauth/callback');
    // The secret never travels in the redirect.
    expect(res.headers.get('location')).not.toContain('test-secret');
  });

  it('remembers where in the editor to return to, in a cookie only this site can read', async () => {
    const res = await editorApi(get('/api/keystatic/github/login?from=branch/main/collection/products'), env(configured));
    const cookie = res.headers.get('set-cookie')!;
    expect(cookie).toMatch(/^ks-[0-9a-f]+=branch%2Fmain%2Fcollection%2Fproducts;/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
  });

  it('will not return to an address outside the editor', async () => {
    const res = await editorApi(get('/api/keystatic/github/login?from=https://evil.example'), env(configured));
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(new URL(res.headers.get('location')!).searchParams.get('state')).toBeNull();
  });

  it('never lets a sign-in answer be cached', async () => {
    for (const path of ['/api/keystatic/github/login', '/api/keystatic/github/refresh-token', '/api/keystatic/nope']) {
      expect((await editorApi(get(path), env(configured))).headers.get('cache-control'), path).toBe('no-store');
    }
  });
});

describe('the editor’s page', () => {
  it('is the same page whatever address under /keystatic is asked for', async () => {
    asked.length = 0;
    const res = await editorPage(get('/keystatic/branch/main/collection/products/item/alien-ring?x=1'), env());
    expect(await res.text()).toBe('the editor page');
    expect(asked).toEqual(['/keystatic']);
  });
});
