import { expect, test } from '@playwright/test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { catalog, sitemapPaths } from './fixtures.ts';

/**
 * The editor's preview of a piece (/shop/preview/<slug>): the same listing as
 * the live page, for drafts too, and for the editor's eyes only.
 *
 * Signing in needs the real GitHub, so what a signed-in editor is served is
 * read from the build itself, and the gate is tested as the stranger it stops.
 */
const built = (path: string) => readFileSync(join(process.cwd(), 'dist', path, 'index.html'), 'utf8');
const previews = readdirSync(join(process.cwd(), 'dist/shop/preview'));
const live = new Set(catalog.map((p) => p.slug));
const drafts = previews.filter((slug) => !live.has(slug));

/** A page's listing, without what legitimately differs between builds of the same component. */
const listing = (html: string) =>
  /<div class="container section"[\s\S]*?<\/main>/
    .exec(html)![0]
    .replace(/ inert(="")?/g, '') // a preview's buying controls do nothing
    .replace(/\s+/g, ' ');

test.describe('the editor’s preview of a piece', () => {
  test('is the live listing, tag for tag, for every piece in the shop', () => {
    expect(catalog.length).toBeGreaterThan(0);
    for (const piece of catalog) {
      expect(listing(built(`shop/preview/${piece.slug}`)), piece.slug).toBe(listing(built(`shop/p/${piece.slug}`)));
    }
  });

  test('exists for drafts too, which have no page in the shop', () => {
    test.skip(drafts.length === 0, 'needs a draft piece');
    for (const slug of drafts) {
      expect(existsSync(join(process.cwd(), 'dist/shop/p', slug)), `${slug} has a live page`).toBe(false);
      const page = built(`shop/preview/${slug}`);
      expect(page, slug).toContain('Draft preview');
      expect(page, slug).toContain('Customers cannot see this piece yet');
    }
  });

  test('says what it is, cannot be bought from, and is neither indexed nor counted as a visit', () => {
    for (const slug of previews) {
      const page = built(`shop/preview/${slug}`);
      expect(page, slug).toMatch(/data-preview[\s>]/);
      expect(page, slug).toContain('<meta name="robots" content="noindex, nofollow"');
      expect(page, slug).not.toContain('googletagmanager.com');
      expect(page, slug).not.toContain('cloudflareinsights.com');
      expect(page, slug).not.toContain('application/ld+json">{"@context":"https://schema.org","@type":"Product"');
      // Where there is something to buy, the controls are there and switched off.
      if (page.includes('data-add-to-cart')) expect(page, slug).toMatch(/class="pdp__buy"[^>]* inert/);
    }
    // The live pages are untouched by any of this.
    const shop = built(`shop/p/${catalog[0]!.slug}`);
    expect(shop).not.toMatch(/data-preview[\s>]/);
    expect(shop).not.toMatch(/class="pdp__buy"[^>]* inert/);
  });

  test('is in no sitemap, and search engines are told to stay out', async ({ request }) => {
    expect(sitemapPaths().filter((p) => p.includes('/shop/preview'))).toEqual([]);
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toMatch(process.env.NOINDEX === '1' ? /Disallow: \/\s*$/m : /Disallow: \/shop\/preview\/\s*$/m);
  });

  test('is not served to anyone who has not signed in to the editor: not a draft, not a live piece, not a made-up one', async ({ request }) => {
    const answers = new Set<string>();
    for (const slug of [drafts[0] ?? catalog[0]!.slug, catalog[0]!.slug, 'no-such-piece']) {
      const res = await request.get(`/shop/preview/${slug}`);
      expect(res.status(), slug).toBe(404);
      expect(res.headers()['cache-control'], slug).toBe('private, no-store');
      expect(res.headers()['x-robots-tag'], slug).toBe('noindex, nofollow');
      const body = await res.text();
      expect(body, slug).toContain('Sign in to the editor');
      expect(body, slug).not.toContain('pdp__title');
      answers.add(body);
    }
    // The same answer whether or not the piece exists: nothing to learn by guessing names.
    expect(answers.size).toBe(1);
  });

  test('nor is the question a preview asks, "is this the latest save?"', async ({ request }) => {
    const res = await request.get(`/api/admin/build?branch=main&have=${'a'.repeat(40)}`);
    expect(res.status()).toBe(401);
  });
});
