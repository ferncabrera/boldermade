import { expect, test, type Page } from '@playwright/test';
import { anySize, dollars, oneOff, sized, sold, zones } from './fixtures.ts';

const drawer = (page: Page) => page.locator('[data-cart-drawer]');

/** Catches the request the cart sends, and answers as Stripe would. */
async function interceptCheckout(page: Page) {
  const bodies: unknown[] = [];
  await page.route('**/api/checkout', async (route) => {
    bodies.push(route.request().postDataJSON());
    await route.fulfill({ json: { url: '/checkout/success?session_id=cs_test_e2e' } });
  });
  return bodies;
}

test.describe('cart and checkout', () => {
  test('a one-off piece: add, pick a destination, check out', async ({ page }) => {
    test.skip(!oneOff, 'no in-stock one-off piece in the catalogue right now');
    const piece = oneOff!;
    const price = piece.variants[0]!.price;
    const bodies = await interceptCheckout(page);

    await page.goto(`/shop/p/${piece.slug}`);
    await page.locator('[data-add-btn]').click();

    await expect(drawer(page)).toBeVisible();
    await expect(drawer(page).locator('.line')).toHaveCount(1);
    await expect(page.locator('[data-cart-subtotal]')).toHaveText(dollars(price));
    await expect(page.locator('[data-cart-count]').first()).toHaveText('1');

    // Each zone charges its own rate, and the total follows.
    for (const zone of zones) {
      await page.locator('[data-cart-country]').selectOption(zone.countries[0]!);
      await expect(page.locator('[data-cart-shipping]')).toHaveText(dollars(zone.rate));
      await expect(page.locator('[data-cart-total]')).toHaveText(dollars(price + zone.rate));
    }

    const destination = zones[0]!.countries[0]!;
    await page.locator('[data-cart-country]').selectOption(destination);
    await page.locator('[data-cart-checkout]').click();

    await page.waitForURL('**/checkout/success**');
    // The browser sends what was chosen — never a price.
    expect(bodies).toEqual([{ items: [{ slug: piece.slug, size: '', qty: 1 }], country: destination }]);

    // Paying empties the cart.
    await expect(page.locator('[data-cart-count]').first()).toHaveText('0');
    expect(await page.evaluate(() => localStorage.getItem('bolder.cart.v1'))).toBe('[]');
  });

  test('checkout waits for a destination', async ({ page, context }) => {
    test.skip(!oneOff, 'no in-stock one-off piece in the catalogue right now');
    const bodies = await interceptCheckout(page);
    // A browser locale with no region gives the cart nothing to guess from.
    await context.addInitScript(() => Object.defineProperty(navigator, 'language', { get: () => 'en' }));

    await page.goto(`/shop/p/${oneOff!.slug}`);
    await page.locator('[data-add-btn]').click();
    await expect(page.locator('[data-cart-country]')).toHaveValue('');
    await expect(page.locator('[data-cart-shipping]')).toHaveText('Choose a country');

    await page.locator('[data-cart-checkout]').click();
    await expect(page.locator('[data-cart-error]')).toContainText('shipping to');
    expect(bodies).toHaveLength(0);
  });

  test('a one-off piece cannot be added twice', async ({ page }) => {
    test.skip(!oneOff || oneOff.variants[0]!.stock !== 1, 'needs a piece with exactly one in stock');
    await page.goto(`/shop/p/${oneOff!.slug}`);
    await page.locator('[data-add-btn]').click();
    await expect(drawer(page).locator('[data-step="1"]')).toBeDisabled();
  });

  test('a ring priced by size: must choose, and pays that size’s price', async ({ page }) => {
    test.skip(!sized, 'no ring priced by size in the catalogue right now');
    const piece = sized!;
    const available = piece.variants.filter((v) => v.stock !== 0);
    const dearest = available.reduce((a, b) => (b.price > a.price ? b : a));
    const bodies = await interceptCheckout(page);

    await page.goto(`/shop/p/${piece.slug}`);
    await page.locator('[data-add-btn]').click();
    await expect(page.locator('[data-atc-msg]')).toBeVisible(); // asked to choose a size
    await expect(drawer(page)).toBeHidden();

    await page.locator('[data-size-select]').selectOption(dearest.size);
    await page.locator('[data-add-btn]').click();
    await expect(drawer(page).locator('.line')).toContainText(dearest.size);
    await expect(page.locator('[data-cart-subtotal]')).toHaveText(dollars(dearest.price));

    await page.locator('[data-cart-country]').selectOption(zones[0]!.countries[0]!);
    await page.locator('[data-cart-checkout]').click();
    await page.waitForURL('**/checkout/success**');
    expect(bodies[0]).toMatchObject({ items: [{ slug: piece.slug, size: dearest.size, qty: 1 }] });
  });

  test('a made-to-order ring carries the size the customer asked for', async ({ page }) => {
    test.skip(!anySize, 'no any-size ring in the catalogue right now');
    const piece = anySize!;
    const bodies = await interceptCheckout(page);

    await page.goto(`/shop/p/${piece.slug}`);
    await page.locator('[data-size-select]').selectOption('6.5');
    await page.locator('[data-add-btn]').click();
    // One price whatever the size — this once showed $0.
    await expect(page.locator('[data-cart-subtotal]')).toHaveText(dollars(piece.variants[0]!.price));

    await page.locator('[data-cart-country]').selectOption(zones[0]!.countries[0]!);
    await page.locator('[data-cart-checkout]').click();
    await page.waitForURL('**/checkout/success**');
    expect(bodies[0]).toMatchObject({ items: [{ slug: piece.slug, size: '6.5', qty: 1 }] });
  });

  test('a sold piece says so and cannot be bought', async ({ page }) => {
    test.skip(!sold, 'nothing in the catalogue has sold');
    await page.goto(`/shop/p/${sold!.slug}`);
    await expect(page.locator('[data-add-btn]')).toHaveCount(0);
    await expect(page.locator('[data-add-to-cart] button')).toBeDisabled();
    await expect(page.locator('[data-add-to-cart] button')).toHaveText(/sold/i);
  });

  test('a cart holding something that has since gone is cleaned up, with a note', async ({ page }) => {
    await page.goto('/shop');
    await page.evaluate(() =>
      localStorage.setItem('bolder.cart.v1', JSON.stringify([{ slug: 'a-ring-that-no-longer-exists', size: '', qty: 1 }]))
    );
    await page.reload();
    await page.locator('[data-cart-open]').first().click();
    await expect(page.locator('[data-cart-notice]')).toContainText('no longer available');
    await expect(page.locator('[data-cart-count]').first()).toHaveText('0');
  });

  test('a refusal from the server is shown, and the cart can be tried again', async ({ page }) => {
    test.skip(!oneOff, 'no in-stock one-off piece in the catalogue right now');
    await page.route('**/api/checkout', (route) =>
      route.fulfill({ status: 409, json: { error: `${oneOff!.title} has just sold.` } })
    );
    await page.goto(`/shop/p/${oneOff!.slug}`);
    await page.locator('[data-add-btn]').click();
    await page.locator('[data-cart-country]').selectOption(zones[0]!.countries[0]!);
    await page.locator('[data-cart-checkout]').click();
    await expect(page.locator('[data-cart-error]')).toContainText('has just sold');
    await expect(page.locator('[data-cart-checkout]')).toBeEnabled();
  });
});
