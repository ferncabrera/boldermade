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

/** Each site's editor saves to its own branch: staging's to `staging`, the live shop's to `main`. */
const staging = process.env.NOINDEX === '1';
const branch = staging ? 'staging' : 'main';
const otherBranch = staging ? 'main' : 'staging';

test.describe('the editor’s page', () => {
  // The second and third are addresses the editor makes up in the browser.
  const addresses = ['/keystatic', '/keystatic/branch/main', '/keystatic/branch/main/collection/products/item/anything'];

  test('is one page, served at every address under /keystatic', async ({ request }) => {
    for (const path of addresses) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      expect(await res.text(), path).toContain(`<title>bolder — ${staging ? 'staging editor' : 'editor'}</title>`);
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

test.describe('each site’s editor works on its own branch, and no other', () => {
  const home = `/keystatic/branch/${branch}`;

  test('the page says which: staging on a staging build, main on the live shop', async ({ request }) => {
    const page = await (await request.get('/keystatic')).text();
    expect(page).toContain(`data-editor-branch="${branch}"`);
    expect(page.includes('data-editor-label="staging"'), 'labelled as staging').toBe(staging);
  });

  test('opening the editor goes to that branch, and signing in comes back to it', async ({ page }) => {
    await page.goto('/keystatic');
    await expect(page).toHaveURL(new RegExp(`${home}$`));
    await expect(page.getByRole('button', { name: /log in with github/i })).toHaveAttribute(
      'href',
      `/api/keystatic/github/login?from=${encodeURIComponent(`branch/${branch}`)}`
    );
  });

  test('an address on the other site’s branch is brought back, at the same place', async ({ page }) => {
    await page.goto(`/keystatic/branch/${otherBranch}/collection/products/item/alien-ring`);
    await expect(page).toHaveURL(new RegExp(`${home}/collection/products/item/alien-ring$`));
  });

  test('switching branch inside the editor is undone, with a fresh start', async ({ page }) => {
    await page.goto(`${home}/collection/products`);
    await expect(page.getByRole('button', { name: /log in with github/i })).toBeVisible();
    await page.evaluate(() => { (window as unknown as { sameVisit?: true }).sameVisit = true; });

    // What the editor's branch menu does: change the address without loading a page.
    await Promise.all([
      page.waitForEvent('load'),
      page.evaluate((to) => history.pushState(null, '', to), `/keystatic/branch/${otherBranch}/collection/products`),
    ]);
    await expect(page).toHaveURL(new RegExp(`${home}/collection/products$`));
    // The page was loaded again, so the editor starts over on the right branch
    // instead of carrying on with the other one under a corrected address.
    expect(await page.evaluate(() => (window as unknown as { sameVisit?: true }).sameVisit)).toBeUndefined();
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

test.describe('the shop’s numbers, on the editor’s Overview page', () => {
  test('are not given to someone who has not signed in to the editor', async ({ request }) => {
    const res = await request.get('/api/admin/overview');
    expect(res.status()).toBe(401);
    expect(res.headers()['cache-control']).toBe('no-store');
    const body = await res.text();
    expect(JSON.parse(body)).toEqual({ error: 'Sign in to the editor first.' });
    // Not a total, a piece or an order in sight.
    expect(body).not.toMatch(/shelf|sales|recent/);
  });

  test('can only be read', async ({ request }) => {
    expect((await request.post('/api/admin/overview', { data: {} })).status()).toBe(405);
  });
});
