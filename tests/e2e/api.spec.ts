import { expect, test, type APIRequestContext } from '@playwright/test';
import Stripe from 'stripe';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { byQuote, catalog, multi, oneOff, simple, sold } from './fixtures.ts';

/** A destination with one way to ship, so a cart needs nothing more than the country. */
const country = simple!.country;
const post = (request: APIRequestContext, path: string, data: unknown, headers: Record<string, string> = {}) =>
  request.post(path, { data, headers, maxRedirects: 0 });

test.describe('POST /api/checkout refuses a bad cart before it reaches Stripe', () => {
  const cases: [string, unknown, number][] = [
    ['an empty cart', { items: [], country }, 400],
    ['no destination', { items: [{ slug: catalog[0]!.slug, size: '', qty: 1 }] }, 400],
    ['a country that is not served', { items: [{ slug: catalog[0]!.slug, size: '', qty: 1 }], country: 'ZZ' }, 400],
    ['a piece that does not exist', { items: [{ slug: 'nope', size: '', qty: 1 }], country }, 409],
    ['a silly quantity', { items: [{ slug: catalog[0]!.slug, size: '', qty: 9999 }], country }, 400],
  ];
  for (const [name, body, status] of cases) {
    test(name, async ({ request }) => {
      const res = await post(request, '/api/checkout', body);
      expect(res.status()).toBe(status);
      expect((await res.json()).error).toBeTruthy();
    });
  }

  test('a country she ships to by quote is refused with her note, not a price', async ({ request }) => {
    test.skip(!byQuote, 'no by-quote country configured');
    const res = await post(request, '/api/checkout', { items: [{ slug: catalog[0]!.slug, size: '', qty: 1 }], country: byQuote!.countries[0] });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toBe(byQuote!.note);
  });

  test('a destination with several options needs one chosen, and only one it is entitled to', async ({ request }) => {
    test.skip(!multi, 'no destination with several options');
    const cart = { items: [{ slug: catalog[0]!.slug, size: '', qty: 1 }], country: multi!.country, region: multi!.region };
    expect((await (await post(request, '/api/checkout', cart)).json()).error).toMatch(/delivery option/i);
    expect((await (await post(request, '/api/checkout', { ...cart, shipping: 'Not a real option' })).json()).error).toMatch(/delivery option/i);
    if (multi!.region) {
      expect((await (await post(request, '/api/checkout', { ...cart, region: '' })).json()).error).toMatch(/province/i);
    }
  });

  test('a sold piece', async ({ request }) => {
    test.skip(!sold, 'nothing in the catalogue has sold');
    const res = await post(request, '/api/checkout', { items: [{ slug: sold!.slug, size: '', qty: 1 }], country });
    expect(res.status()).toBe(409);
  });

  test('not JSON at all', async ({ request }) => {
    const res = await request.post('/api/checkout', { data: 'hello', headers: { 'content-type': 'application/json' } });
    expect(res.status()).toBe(400);
  });
});

test.describe('who may call the API', () => {
  const cart = { items: [{ slug: catalog[0]!.slug, size: '', qty: 1 }] }; // no country: a 400 if it gets in

  test('a page on this site may', async ({ request, baseURL }) => {
    expect((await post(request, '/api/checkout', cart, { origin: baseURL! })).status()).toBe(400);
  });

  test('a page on another site may not, on either form endpoint', async ({ request }) => {
    for (const path of ['/api/checkout', '/api/contact']) {
      const res = await post(request, path, cart, { origin: 'https://somewhere-else.example' });
      expect(res.status(), path).toBe(403);
    }
  });

  test('only POST is answered, and unknown paths are a plain 404', async ({ request }) => {
    for (const path of ['/api/checkout', '/api/contact', '/api/webhook']) {
      expect((await request.get(path)).status(), path).toBe(405);
    }
    const unknown = await post(request, '/api/anything-else', {});
    expect(unknown.status()).toBe(404);
    expect(unknown.headers()['content-type']).toContain('application/json');
  });

  test('there is no editor or admin page on the deployed site', async ({ request }) => {
    for (const path of ['/keystatic', '/keystatic/collection/products', '/api/keystatic/tree']) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
  });
});

/**
 * The paid-order webhook, driven by an event signed exactly as Stripe signs
 * one. The secret is the fake in tests/e2e/e2e.env.
 */
test.describe('POST /api/webhook', () => {
  const secret = /^STRIPE_WEBHOOK_SECRET=(.+)$/m.exec(readFileSync(join(process.cwd(), 'tests/e2e/e2e.env'), 'utf8'))![1]!;
  const stripe = new Stripe('sk_test_unused');

  const event = (id: string, session: Record<string, unknown>) =>
    JSON.stringify({ id, object: 'event', type: 'checkout.session.completed', data: { object: { id: 'cs_test_1', object: 'checkout.session', ...session } } });

  const deliver = async (request: APIRequestContext, payload: string, signWith = secret) =>
    request.post('/api/webhook', {
      data: payload,
      headers: {
        'content-type': 'application/json',
        'stripe-signature': await stripe.webhooks.generateTestHeaderStringAsync({ payload, secret: signWith }),
      },
    });

  test('rejects an event that Stripe did not sign', async ({ request }) => {
    const payload = event('evt_forged', { payment_status: 'paid', metadata: {} });
    expect((await deliver(request, payload, 'whsec_someone_else')).status()).toBe(400);
    expect((await request.post('/api/webhook', { data: payload })).status()).toBe(400);
  });

  test('a paid order takes a one-off piece off sale at once', async ({ request }) => {
    test.skip(!oneOff, 'no in-stock one-off piece in the catalogue right now');
    const cart = { items: [{ slug: oneOff!.slug, size: '', qty: 1 }], country };

    // Not paid yet (a bank debit, say): nothing is sold.
    const pending = event('evt_pending', { payment_status: 'unpaid', metadata: { item_0: `${oneOff!.slug}||1` } });
    expect(await (await deliver(request, pending)).text()).toBe('awaiting payment');
    // Still for sale: the cart is accepted, and stops only for want of a Stripe key.
    expect((await post(request, '/api/checkout', cart)).status()).toBe(503);

    const paid = event('evt_paid', { payment_status: 'paid', metadata: { country, item_0: `${oneOff!.slug}||1` } });
    const first = await deliver(request, paid);
    expect(first.status()).toBe(200);
    expect(await first.text()).toBe('ok');

    // The site has not been rebuilt, yet the next buyer is already refused.
    const next = await post(request, '/api/checkout', cart);
    expect(next.status()).toBe(409);
    expect((await next.json()).error).toContain('just sold');

    // Stripe retries deliveries; a repeat must not count as a second sale.
    expect(await (await deliver(request, paid)).text()).toBe('already handled');
  });
});

test.describe('POST /api/contact', () => {
  test('refuses nonsense, quietly accepts a bot, and limits a flood', async ({ request }) => {
    const ip = { 'cf-connecting-ip': '203.0.113.7' };

    const bad = await post(request, '/api/contact', { kind: 'message', email: 'not-an-email', message: 'hi' }, ip);
    expect(bad.status()).toBe(400);

    // The hidden field only a bot fills in: answered as though it worked.
    const bot = await post(request, '/api/contact', { kind: 'message', email: 'a@example.com', message: 'hi', company: 'Acme' }, ip);
    expect(bot.status()).toBe(200);

    const incomplete = await post(request, '/api/contact', { kind: 'custom', email: 'a@example.com', firstName: 'A' }, ip);
    expect(incomplete.status()).toBe(400);

    const notAPicture = await post(
      request,
      '/api/contact',
      {
        kind: 'custom', email: 'a@example.com', firstName: 'A', size: '7', idea: 'chunky', heard: 'Instagram',
        metals: ['Gold'], attachments: [{ filename: 'x.jpg', content: 'PHN2Zz48L3N2Zz4=' }],
      },
      ip
    );
    expect(notAPicture.status()).toBe(400);

    // Five a minute per visitor; the rest are turned away.
    const statuses: number[] = [];
    for (let i = 0; i < 8; i++) {
      statuses.push((await post(request, '/api/contact', { kind: 'message', email: 'bad', message: 'x' }, ip)).status());
    }
    expect(statuses).toContain(429);

    // Someone else is unaffected.
    const other = await post(request, '/api/contact', { kind: 'message', email: 'bad', message: 'x' }, { 'cf-connecting-ip': '198.51.100.9' });
    expect(other.status()).toBe(400);
  });
});

test.describe('the forms in the browser', () => {
  test('the message form posts what was typed', async ({ page }) => {
    let sent: any;
    await page.route('**/api/contact', async (route) => {
      sent = route.request().postDataJSON();
      await route.fulfill({ json: { ok: true } });
    });
    await page.goto('/about');
    const form = page.locator('form[data-kind="message"]');
    await form.locator('[name="email"]').fill('someone@example.com');
    await form.locator('[name="message"]').fill('Do you resize rings?');
    await form.locator('button[type="submit"]').click();
    await expect(form.locator('[data-form-status]')).toBeVisible();
    expect(sent).toMatchObject({ kind: 'message', email: 'someone@example.com', message: 'Do you resize rings?' });
  });

  test('the custom request form sends the brief, with pictures shrunk to JPEG', async ({ page }) => {
    let sent: any;
    await page.route('**/api/contact', async (route) => {
      sent = route.request().postDataJSON();
      await route.fulfill({ json: { ok: true } });
    });
    await page.goto('/custom-work');
    const form = page.locator('form[data-kind="custom"]');
    await form.locator('[name="firstName"]').fill('Ada');
    await form.locator('[name="email"]').fill('ada@example.com');
    await form.locator('[name="size"]').fill('7');
    await form.locator('[name="country"]').selectOption({ label: 'Canada' });
    await form.locator('[name="metals"]').first().check();
    await form.locator('[name="idea"]').fill('Chunky, with an opal');
    await form.locator('[name="heard"]').selectOption({ index: 1 });

    // A 3000px PNG, as a phone might produce.
    const png = await page.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = 3000; c.height = 2000;
      c.getContext('2d')!.fillRect(0, 0, 3000, 2000);
      return c.toDataURL('image/png').split(',')[1]!;
    });
    await form.locator('input[type="file"]').setInputFiles({ name: 'sketch.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });

    await form.locator('button[type="submit"]').click();
    await expect(form.locator('[data-form-status]')).toBeVisible();

    expect(sent).toMatchObject({ kind: 'custom', firstName: 'Ada', email: 'ada@example.com', size: '7', country: 'Canada', idea: 'Chunky, with an opal' });
    expect(sent.metals).toHaveLength(1);
    expect(sent.attachments).toHaveLength(1);
    expect(sent.attachments[0].filename).toBe('sketch.jpg');
    expect(sent.attachments[0].content.startsWith('/9j/')).toBe(true); // JPEG
    expect(sent.attachments[0].content.length).toBeLessThan(1_100_000);
  });

  test('a custom request to a by-quote country must accept quoted shipping first', async ({ page, request }) => {
    test.skip(!byQuote, 'no by-quote country configured');
    const place = new Intl.DisplayNames(['en'], { type: 'region' }).of(byQuote!.countries[0]!)!;
    let sent: any;
    await page.route('**/api/contact', async (route) => {
      sent = route.request().postDataJSON();
      await route.fulfill({ json: { ok: true } });
    });
    await page.goto('/custom-work');
    const form = page.locator('form[data-kind="custom"]');
    await form.locator('[name="firstName"]').fill('Ada');
    await form.locator('[name="email"]').fill('ada@example.com');
    await form.locator('[name="size"]').fill('7');
    await form.locator('[name="metals"]').first().check();
    await form.locator('[name="idea"]').fill('Chunky, with an opal');
    await form.locator('[name="heard"]').selectOption({ index: 1 });

    // Her note appears with the tick box only for that country.
    await expect(form.locator('[data-quote-ack]')).toBeHidden();
    await form.locator('[name="country"]').selectOption({ label: place });
    await expect(form.locator('[data-quote-ack-note]')).toHaveText(byQuote!.note);

    await form.locator('button[type="submit"]').click();
    expect(sent).toBeUndefined(); // not sent without the tick

    await form.locator('[name="shippingOk"]').check();
    await form.locator('button[type="submit"]').click();
    await expect(form.locator('[data-form-status]')).toBeVisible();
    expect(sent).toMatchObject({ country: place, shippingOk: 'yes' });

    // The server holds the same line for anyone who skips the form.
    const direct = await request.post('/api/contact', {
      data: { kind: 'custom', email: 'a@example.com', firstName: 'A', size: '7', idea: 'x', heard: 'Instagram', metals: ['Gold'], country: place },
      headers: { 'cf-connecting-ip': '198.51.100.77' },
    });
    expect(direct.status()).toBe(400);
    expect((await direct.json()).error).toMatch(/quoted shipping/);
  });
});
