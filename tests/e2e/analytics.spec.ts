import { expect, test, type Page } from '@playwright/test';
import { catalog, oneOff, simple } from './fixtures.ts';

/**
 * What the shop reports to analytics: the five moments in
 * src/lib/analytics.ts. The tests stand in for the analytics script, so they
 * read the same whether or not this build has analytics switched on — and the
 * test browser cannot reach the real thing (playwright.config.ts).
 */
type Reported = { name: string; [param: string]: unknown };

async function listen(page: Page): Promise<() => Promise<Reported[]>> {
  await page.addInitScript(() => {
    const w = window as unknown as { dataLayer: unknown[]; gtag: () => void };
    w.dataLayer = w.dataLayer || [];
    w.gtag = function () { w.dataLayer.push(arguments); }; // eslint-disable-line prefer-rest-params
  });
  return () =>
    page.evaluate(() =>
      (window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer
        .map((entry) => Array.from(entry))
        .filter((entry) => entry[0] === 'event')
        .map((entry) => ({ name: entry[1] as string, ...(entry[2] as object) }))
    );
}

const dollars = (cents: number) => cents / 100;

test.describe('what the shop reports to analytics', () => {
  test('a piece’s page: that it was viewed, and at what price', async ({ page }) => {
    const piece = catalog[0]!;
    const reported = await listen(page);
    await page.goto(`/shop/p/${piece.slug}`);
    await expect.poll(reported).toEqual([
      {
        name: 'view_item',
        currency: 'CAD',
        value: dollars(piece.variants[0]!.price),
        items: [{ item_id: piece.slug, item_name: expect.any(String), price: dollars(piece.variants[0]!.price), quantity: 1 }],
      },
    ]);
  });

  test('other pages report nothing of their own', async ({ page }) => {
    const reported = await listen(page);
    for (const path of ['/', '/shop', '/policies/privacy']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect(await reported(), path).toEqual([]);
    }
  });

  test('the cart: adding, removing, leaving for Stripe, and coming back paid — once', async ({ page }) => {
    test.skip(!oneOff || !simple, 'needs an in-stock one-off piece and a destination with one way to ship');
    const piece = oneOff!;
    const price = dollars(piece.variants[0]!.price);
    const item = { item_id: piece.slug, item_name: piece.title, price, quantity: 1 };
    // What the server answers: the link to Stripe, and the order as it will be charged.
    const order = { currency: 'CAD', value: price, shipping: 20, items: [item] };
    await page.route('**/api/checkout', (route) =>
      route.fulfill({ json: { url: '#at-stripe', id: 'cs_test_analytics', order } })
    );

    const reported = await listen(page);
    await page.goto(`/shop/p/${piece.slug}`);
    await page.locator('[data-add-btn]').click();
    await page.locator('[data-cart-drawer] [data-remove]').click();
    await page.locator('[data-cart-close]').first().click({ force: true });
    await page.locator('[data-add-btn]').click();
    await page.locator('[data-cart-country]').selectOption(simple!.country);
    await page.locator('[data-cart-checkout]').click();
    await page.waitForURL('**#at-stripe');

    const names = (await reported()).map((e) => e.name);
    expect(names).toEqual(['view_item', 'add_to_cart', 'remove_from_cart', 'add_to_cart', 'begin_checkout']);
    const events = await reported();
    expect(events[1]).toMatchObject({ currency: 'CAD', value: price, items: [{ item_id: piece.slug, price }] });
    expect(events[4]).toEqual({ name: 'begin_checkout', ...order });

    // Some other checkout's thank-you page — an old one from history, say — is not this sale.
    await page.goto('/checkout/success?session_id=cs_test_some_other');
    await page.waitForLoadState('networkidle');
    expect(await reported()).toEqual([]);

    // Back from Stripe, from the checkout that was begun.
    await page.goto('/checkout/success?session_id=cs_test_analytics');
    await expect.poll(reported).toEqual([{ name: 'purchase', transaction_id: 'cs_test_analytics', ...order }]);

    // Reloading the thank-you page, or finding it again in history, is not a second sale.
    await page.reload();
    await page.waitForLoadState('networkidle');
    expect(await reported()).toEqual([]);
  });

  test('the thank-you page alone is not a sale', async ({ page }) => {
    const reported = await listen(page);
    await page.goto('/checkout/success?session_id=cs_test_never_began');
    await page.waitForLoadState('networkidle');
    expect(await reported()).toEqual([]);
  });

  test('a message sent from the contact form', async ({ page }) => {
    await page.route('**/api/contact', (route) => route.fulfill({ json: { ok: true } }));
    const reported = await listen(page);
    await page.goto('/contact');
    await page.locator('#msg-email').fill('someone@example.com');
    await page.locator('#msg-body').fill('Do you resize rings?');
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.locator('[data-form-status]')).toContainText('Thank you');
    expect(await reported()).toEqual([{ name: 'generate_lead', form_name: 'message' }]);
  });
});

test.describe('which analytics a build carries', () => {
  test('none on a staging build; and Google’s script never comes before the consent settings', async ({ request }) => {
    const home = await (await request.get('/')).text();
    const google = home.indexOf('googletagmanager.com/gtag/js');
    const cloudflare = home.includes('static.cloudflareinsights.com');

    if (process.env.NOINDEX === '1') {
      expect(google, 'Google Analytics on a staging build').toBe(-1);
      expect(cloudflare, 'Cloudflare Web Analytics on a staging build').toBe(false);
    }
    if (google !== -1) {
      const consent = home.indexOf("'consent', 'default'");
      expect(consent).toBeGreaterThan(-1);
      expect(consent).toBeLessThan(google);
      expect(home).toContain('"CA-QC"');
    }
    if (cloudflare) {
      // As Cloudflare's own snippet has it, and carrying a token, not a snippet.
      const tag = /<script\b[^>]*static\.cloudflareinsights\.com[^>]*>/.exec(home)![0];
      expect(tag).toMatch(/\btype="module"/);
      const beacon = /data-cf-beacon=(?:"([^"]*)"|'([^']*)')/.exec(tag)!;
      expect(JSON.parse((beacon[1] ?? beacon[2])!.replaceAll('&quot;', '"'))).toEqual({
        token: expect.stringMatching(/^[0-9a-f]{32}$/),
      });
    }

    // The privacy page describes exactly what the pages load.
    const privacy = await (await request.get('/policies/privacy')).text();
    const statement = /data-analytics-statement[^>]*>([\s\S]*?)<\/div>/.exec(privacy)![1]!;
    expect(statement.includes('Google Analytics')).toBe(google !== -1);
    expect(statement.includes('Cloudflare Web Analytics')).toBe(cloudflare);
    expect(statement.includes('does not use analytics')).toBe(google === -1 && !cloudflare);
  });

  test('back from Stripe’s payment page is not counted as a visit from Stripe', async ({ page, request }) => {
    const home = await (await request.get('/')).text();
    test.skip(!home.includes('googletagmanager.com/gtag/js'), 'this build carries no Google Analytics');

    const config = async (referer?: string) => {
      await page.goto('/checkout/success?session_id=cs_test_referrer', referer ? { referer } : {});
      return page.evaluate(() =>
        (window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer
          .map((entry) => Array.from(entry))
          .find((entry) => entry[0] === 'config')?.[2] as Record<string, unknown>
      );
    };
    expect(await config('https://checkout.stripe.com/c/pay/cs_test_referrer')).toMatchObject({ ignore_referrer: true });
    // Any other arrival keeps its referrer: the flag must be absent, since any value turns it on.
    expect(await config('https://www.instagram.com/')).not.toHaveProperty('ignore_referrer');
    expect(await config()).not.toHaveProperty('ignore_referrer');
  });

  test('the editor’s page carries none', async ({ request }) => {
    const editor = await (await request.get('/keystatic')).text();
    expect(editor).not.toContain('googletagmanager');
    expect(editor).not.toContain('cloudflareinsights');
  });
});
