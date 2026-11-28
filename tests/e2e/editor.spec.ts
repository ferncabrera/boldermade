import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sitemapPaths } from './fixtures.ts';

/**
 * The editor at /keystatic, as far as it can be tested without a GitHub
 * account: its page is served, it is kept out of search, signing in hands off
 * to GitHub, and nothing on the deployed site reads or writes a file.
 *
 * The KEYSTATIC_* values in tests/e2e/e2e.env are fakes. Actually signing in
 * and saving needs the real GitHub App; that is a step in docs/VALIDATION.md.
 */
const clientId = /^KEYSTATIC_GITHUB_CLIENT_ID=(.+)$/m.exec(readFileSync(join(process.cwd(), 'tests/e2e/e2e.env'), 'utf8'))![1]!;

test.describe('the editor’s page', () => {
  // The second and third are addresses the editor makes up in the browser.
  const addresses = ['/keystatic', '/keystatic/branch/main', '/keystatic/branch/main/collection/products/item/anything'];

  test('is one page, served at every address under /keystatic', async ({ request }) => {
    for (const path of addresses) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      expect(await res.text(), path).toContain('<title>bolder — editor</title>');
    }
  });

  test('is kept out of search engines', async ({ request }) => {
    expect(await (await request.get('/keystatic')).text()).toMatch(/<meta name="robots" content="noindex, nofollow"/);
    // A staging build disallows everything; a production build names the editor.
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toMatch(process.env.NOINDEX === '1' ? /Disallow: \/\s*$/m : /Disallow: \/keystatic\s*$/m);
    expect(sitemapPaths().filter((p) => p.includes('keystatic'))).toEqual([]);
  });

  test('offers a visitor who is not signed in a GitHub sign-in, and nothing else', async ({ page }) => {
    await page.goto('/keystatic');
    // A link, dressed (and announced) as a button.
    const signIn = page.getByRole('button', { name: /log in with github/i });
    await expect(signIn).toBeVisible();
    await expect(signIn).toHaveAttribute('href', /^\/api\/keystatic\/github\/login/);
    // No piece, price or page of the shop is on screen before signing in.
    await expect(page.locator('body')).toHaveText(/^\s*Log in with GitHub\s*$/i);
  });

  test('is not linked from the shop', async ({ request }) => {
    for (const path of ['/', '/shop', '/contact']) {
      expect(await (await request.get(path)).text(), path).not.toContain('keystatic');
    }
  });
});

test.describe('signing in to the editor', () => {
  test('hands off to GitHub and asks to be sent back to this site', async ({ request, baseURL }) => {
    const res = await request.get('/api/keystatic/github/login', { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    const to = new URL(res.headers()['location']!);
    expect(to.origin + to.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(to.searchParams.get('client_id')).toBe(clientId);
    expect(to.searchParams.get('redirect_uri')).toBe(`${baseURL}/api/keystatic/github/oauth/callback`);
    expect(res.headers()['cache-control']).toBe('no-store');
  });

  test('the way back refuses a visit that GitHub did not send', async ({ request }) => {
    const res = await request.get('/api/keystatic/github/oauth/callback', { maxRedirects: 0 });
    expect(res.status()).toBe(400);
    expect(res.headers()['set-cookie']).toBeUndefined();
  });

  test('a session cannot be renewed without its cookie, or with a made-up one', async ({ request }) => {
    expect((await request.get('/api/keystatic/github/refresh-token')).status()).toBe(401);
    const forged = await request.get('/api/keystatic/github/refresh-token', {
      headers: { cookie: 'keystatic-gh-refresh-token=bm90LWEtcmVhbC10b2tlbg' },
    });
    expect(forged.status()).toBe(401);
    expect(forged.headers()['set-cookie']).toBeUndefined();
  });

  test('nothing here reads or writes a file: the development file API does not exist', async ({ request }) => {
    // In `npm run dev` these list, read and write the files of a checkout.
    const asTheEditorWould = { 'no-cors': '1' };
    expect((await request.get('/api/keystatic/tree', { headers: asTheEditorWould })).status()).toBe(404);
    expect((await request.get('/api/keystatic/blob/0/content/site.yaml', { headers: asTheEditorWould })).status()).toBe(404);
    const write = await request.post('/api/keystatic/update', {
      headers: asTheEditorWould,
      data: { additions: [{ path: 'content/site.yaml', contents: '' }], deletions: [] },
    });
    expect(write.status()).toBe(404);
  });

  test('an address that does not decode is a 404, not an error page', async ({ request }) => {
    expect((await request.get('/api/keystatic/%E0%A4%A')).status()).toBe(404);
  });
});
