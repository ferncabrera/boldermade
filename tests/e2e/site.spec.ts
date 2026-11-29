import { expect, test } from '@playwright/test';
import { catalog, redirects, sitemapPaths } from './fixtures.ts';

/**
 * The analytics scripts a production build loads. The test browser is kept
 * from reaching them (playwright.config.ts), and says so as a console error
 * ("Failed to load resource: net::ERR_NAME_NOT_RESOLVED") on every page. That
 * is the block working, not a fault in the page.
 */
const BLOCKED_ANALYTICS = /^https:\/\/(www\.googletagmanager\.com\/gtag\/js\?|static\.cloudflareinsights\.com\/beacon\.min\.js$)/;

test.describe('every page', () => {
  for (const path of sitemapPaths()) {
    test(`${path} renders cleanly`, async ({ page }) => {
      const problems: string[] = [];
      page.on('pageerror', (e) => problems.push(`script error: ${e.message}`));
      page.on('console', (m) => {
        if (m.type() === 'error' && !BLOCKED_ANALYTICS.test(m.location().url)) problems.push(`console: ${m.text()}`);
      });
      page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));

      const response = await page.goto(path, { waitUntil: 'networkidle' });
      expect(response?.status()).toBe(200);

      await expect(page.locator('h1')).toHaveCount(1);
      expect((await page.title()).length).toBeGreaterThan(3);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.{20,}/);
      // Canonical URLs never end in a slash (except the home page).
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        `https://www.boldermade.ca${path === '/' ? '/' : path.replace(/\/$/, '')}`
      );

      // Every photo has a description, and every photo loads.
      const images = await page.evaluate(async () => {
        const all = [...document.images];
        all.forEach((i) => (i.loading = 'eager'));
        await Promise.all(all.map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
        return all.map((i) => ({ src: i.currentSrc || i.src, ok: i.naturalWidth > 0, alt: i.getAttribute('alt') }));
      });
      expect(images.filter((i) => !i.ok).map((i) => i.src)).toEqual([]);
      expect(images.filter((i) => i.alt === null).map((i) => i.src)).toEqual([]);

      expect(problems).toEqual([]);
    });
  }
});

test.describe('the notice bar', () => {
  test('shows each notice on every page, with its links as links', async ({ page }) => {
    await page.goto('/shop');
    const bar = page.locator('.notices');
    test.skip((await bar.count()) === 0, 'no notices are set');
    await expect(bar).toBeVisible();
    await expect(bar).not.toContainText(']('); // no link syntax left showing
    for (const link of await bar.locator('a').all()) {
      expect(await link.getAttribute('href')).toMatch(/^(https?:\/\/|\/|mailto:)/);
    }
  });
});

test.describe('search engines', () => {
  test('robots.txt allows the shop and points at the sitemap', async ({ request }) => {
    const body = await (await request.get('/robots.txt')).text();
    if (process.env.NOINDEX === '1') {
      expect(body).toMatch(/Disallow: \/\s*$/m);
    } else {
      expect(body).toContain('Sitemap: https://www.boldermade.ca/sitemap-index.xml');
      expect(body).not.toMatch(/Disallow: \/\s*$/m);
    }
  });

  test('each product page carries Product structured data with the real price', async ({ page }) => {
    const paths = sitemapPaths().filter((p) => p.startsWith('/shop/p/'));
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) {
      await page.goto(path);
      const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
      const product = blocks.map((b) => JSON.parse(b)).flat().find((b) => b['@type'] === 'Product');
      expect(product, `${path} has no Product data`).toBeTruthy();

      const piece = catalog.find((p) => `/shop/p/${p.slug}` === path)!;
      const offers = [product.offers].flat();
      const prices = offers.flatMap((o) => [o.price, o.lowPrice, o.highPrice]).filter((v) => v !== undefined).map(Number);
      const cheapest = Math.min(...piece.variants.map((v) => v.price)) / 100;
      expect(prices, `${path} price`).toContain(cheapest);
      expect(JSON.stringify(offers)).toContain('CAD');
    }
  });

  test('pages that are not for search results say so', async ({ page }) => {
    for (const path of ['/cart', '/checkout/success']) {
      await page.goto(path);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    }
  });

  test('a missing page is a real 404', async ({ request }) => {
    expect((await request.get('/shop/p/not-a-real-ring')).status()).toBe(404);
  });
});

test.describe('old Squarespace addresses', () => {
  for (const { from, to } of redirects()) {
    test(`${from} moves permanently to ${to}`, async ({ request }) => {
      const first = await request.get(from, { maxRedirects: 0 });
      expect(first.status()).toBe(301);
      expect(new URL(first.headers().location!, 'http://x').pathname).toBe(to);
      // …and the destination answers directly: no chains.
      expect((await request.get(to, { maxRedirects: 0 })).status()).toBe(200);
    });
  }

  test('a trailing slash is dropped, not served as a second copy', async ({ request }) => {
    const res = await request.get('/shop/', { maxRedirects: 0 });
    expect([301, 307, 308]).toContain(res.status());
    expect(new URL(res.headers().location!, 'http://x').pathname).toBe('/shop');
  });
});

test.describe('what must not be public', () => {
  for (const path of ['/_worker.js/index.js', '/_routes.json', '/.assetsignore', '/.dev.vars', '/wrangler.toml']) {
    test(`${path} is not served`, async ({ request }) => {
      expect((await request.get(path)).status()).toBe(404);
    });
  }

  test('hashed assets are cached for good; pages are not', async ({ request, page }) => {
    await page.goto('/');
    const asset = await page.locator('link[rel="stylesheet"]').first().getAttribute('href');
    expect((await request.get(asset!)).headers()['cache-control']).toContain('immutable');
    expect((await request.get('/')).headers()['cache-control'] ?? '').not.toContain('immutable');
  });
});
