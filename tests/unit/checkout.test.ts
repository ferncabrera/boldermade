import { describe, expect, it } from 'vitest';
import { MAX_LINES, MAX_QTY, SCARCE_SESSION_SECONDS, planCheckout, soldKey, zoneFor } from '../../src/lib/checkout.ts';
import type { CatalogEntry } from '../../src/lib/catalog.ts';
import type { ShippingConfig } from '../../src/lib/shipping.ts';

const catalog: CatalogEntry[] = [
  { slug: 'one-off', title: 'one off', sizing: 'fixed', anySizes: [], variants: [{ size: '', price: 28500, stock: 1 }] },
  { slug: 'sold', title: 'sold piece', sizing: 'fixed', anySizes: [], variants: [{ size: '', price: 15000, stock: 0 }] },
  { slug: 'pair', title: 'pair', sizing: 'fixed', anySizes: [], variants: [{ size: '', price: 9000, stock: 2 }] },
  { slug: 'any-size', title: 'any size', sizing: 'any', anySizes: [], variants: [{ size: '', price: 25000, stock: null }] },
  {
    slug: 'sized', title: 'sized', sizing: 'variants', anySizes: [],
    variants: [
      { size: '7', price: 29000, stock: null },
      { size: '12', price: 34000, stock: null },
      { size: '9', price: 31000, stock: 0 },
    ],
  },
];

const shipping: ShippingConfig = {
  provisional: false,
  zones: [
    { label: 'Canada', countries: ['CA'], rate: 1500, minDays: 3, maxDays: 8 },
    { label: 'United States', countries: ['US'], rate: 2500, minDays: 5, maxDays: 12 },
    { label: 'International', countries: ['GB', 'AU'], rate: 3500, minDays: 10, maxDays: 21 },
  ],
};

const ctx = { catalog, shipping, origin: 'https://www.boldermade.ca', now: 1_800_000_000 };
const plan = (items: unknown, country: unknown = 'CA') => planCheckout({ items, country }, ctx);
const ok = (items: unknown, country: unknown = 'CA') => {
  const p = plan(items, country);
  if (!p.ok) throw new Error(`expected a plan, got: ${p.error}`);
  return p;
};
const refused = (items: unknown, country: unknown = 'CA') => {
  const p = plan(items, country);
  if (p.ok) throw new Error('expected a refusal');
  return p;
};

describe('prices come from the catalogue, never the request', () => {
  it('ignores a price supplied by the browser', () => {
    const p = ok([{ slug: 'one-off', size: '', qty: 1, price: 1, unitAmount: 1 }]);
    expect(p.params.line_items![0]!.price_data!.unit_amount).toBe(28500);
  });

  it('prices a sized ring by the (slug, size) pair', () => {
    const seven = ok([{ slug: 'sized', size: '7', qty: 1 }]);
    const twelve = ok([{ slug: 'sized', size: '12', qty: 1 }]);
    expect(seven.params.line_items![0]!.price_data!.unit_amount).toBe(29000);
    expect(twelve.params.line_items![0]!.price_data!.unit_amount).toBe(34000);
    expect(twelve.params.line_items![0]!.price_data!.product_data!.name).toBe('sized — size 12');
  });

  it('charges in CAD', () => {
    const p = ok([{ slug: 'one-off', size: '', qty: 1 }]);
    expect(p.params.currency).toBe('cad');
    expect(p.params.line_items![0]!.price_data!.currency).toBe('cad');
  });
});

describe('sizes', () => {
  it('needs a size for a sized ring', () => {
    expect(refused([{ slug: 'sized', size: '', qty: 1 }]).status).toBe(400);
    expect(refused([{ slug: 'sized', size: '8', qty: 1 }]).status).toBe(400);
  });

  it('needs a real ring size for a made-to-order-at-any-size ring', () => {
    expect(refused([{ slug: 'any-size', size: '', qty: 1 }]).error).toMatch(/choose a size/i);
    expect(refused([{ slug: 'any-size', size: 'banana', qty: 1 }]).status).toBe(400);
    const p = ok([{ slug: 'any-size', size: '6.5', qty: 1 }]);
    expect(p.lines[0]!.size).toBe('6.5');
    expect(p.params.metadata!.item_0).toBe('any-size|6.5|1');
  });

  it('drops a size the customer could not have chosen', () => {
    const p = ok([{ slug: 'one-off', size: '11', qty: 1 }]);
    expect(p.lines[0]!.size).toBe('');
    expect(p.params.metadata!.item_0).toBe('one-off||1');
  });
});

describe('stock', () => {
  it('refuses a sold piece', () => {
    const p = refused([{ slug: 'sold', size: '', qty: 1 }]);
    expect(p.status).toBe(409);
    expect(p.error).toMatch(/no longer available/);
  });

  it('refuses a sold size but sells the others', () => {
    expect(refused([{ slug: 'sized', size: '9', qty: 1 }]).status).toBe(409);
    expect(plan([{ slug: 'sized', size: '7', qty: 1 }]).ok).toBe(true);
  });

  it('refuses more than are left, and says how many there are', () => {
    expect(refused([{ slug: 'pair', size: '', qty: 3 }]).error).toMatch(/Only 2 of pair/);
    expect(plan([{ slug: 'pair', size: '', qty: 2 }]).ok).toBe(true);
  });

  it('refuses a piece that is not in the catalogue (draft, retired, made up)', () => {
    expect(refused([{ slug: 'nope', size: '', qty: 1 }]).status).toBe(409);
  });

  it('holds a one-off for the shortest session Stripe allows', () => {
    const scarce = ok([{ slug: 'one-off', size: '', qty: 1 }]);
    expect(scarce.params.expires_at).toBe(ctx.now + SCARCE_SESSION_SECONDS);
    expect(SCARCE_SESSION_SECONDS).toBeGreaterThanOrEqual(30 * 60);

    const unlimited = ok([{ slug: 'sized', size: '7', qty: 1 }]);
    expect(unlimited.params.expires_at).toBeUndefined();
  });
});

describe('shipping follows the destination', () => {
  it('offers exactly one rate, the destination zone’s', () => {
    for (const [country, rate, label] of [['CA', 1500, 'Canada'], ['US', 2500, 'United States'], ['AU', 3500, 'International']] as const) {
      const p = ok([{ slug: 'one-off', size: '', qty: 1 }], country);
      expect(p.params.shipping_options).toHaveLength(1);
      const data = p.params.shipping_options![0]!.shipping_rate_data!;
      expect(data.fixed_amount).toEqual({ amount: rate, currency: 'cad' });
      expect(data.display_name).toContain(label);
    }
  });

  it('only accepts an address inside the zone that was paid for', () => {
    const us = ok([{ slug: 'one-off', size: '', qty: 1 }], 'US');
    expect(us.params.shipping_address_collection!.allowed_countries).toEqual(['US']);
    const intl = ok([{ slug: 'one-off', size: '', qty: 1 }], 'gb');
    expect(intl.params.shipping_address_collection!.allowed_countries).toEqual(['GB', 'AU']);
  });

  it('needs a destination, and one that is served', () => {
    expect(refused([{ slug: 'one-off', size: '', qty: 1 }], '').error).toMatch(/shipping to/i);
    expect(refused([{ slug: 'one-off', size: '', qty: 1 }], null).status).toBe(400);
    expect(refused([{ slug: 'one-off', size: '', qty: 1 }], 'ZZ').status).toBe(400);
  });

  it('zoneFor finds a zone by country code', () => {
    expect(zoneFor(shipping, 'AU')?.label).toBe('International');
    expect(zoneFor(shipping, 'BR')).toBeUndefined();
  });
});

describe('malformed carts', () => {
  it('refuses an empty or missing cart', () => {
    expect(refused([]).status).toBe(400);
    expect(planCheckout(null, ctx).ok).toBe(false);
    expect(planCheckout('nonsense', ctx).ok).toBe(false);
    expect(planCheckout({ items: 'x', country: 'CA' }, ctx).ok).toBe(false);
  });

  it('refuses silly quantities', () => {
    for (const qty of [0, -1, 1.5, MAX_QTY + 1, 'two', null]) {
      expect(refused([{ slug: 'sized', size: '7', qty }]).status).toBe(400);
    }
  });

  it('refuses an over-long cart', () => {
    const items = Array.from({ length: MAX_LINES + 1 }, () => ({ slug: 'sized', size: '7', qty: 1 }));
    expect(refused(items).status).toBe(400);
  });
});

describe('what the webhook reads back', () => {
  it('writes one metadata entry per line, plus the destination', () => {
    const p = ok([{ slug: 'one-off', size: '', qty: 1 }, { slug: 'sized', size: '12', qty: 2 }], 'US');
    expect(p.params.metadata).toEqual({ country: 'US', item_0: 'one-off||1', item_1: 'sized|12|2' });
  });

  it('returns to this site', () => {
    const p = ok([{ slug: 'one-off', size: '', qty: 1 }]);
    expect(p.params.success_url).toBe('https://www.boldermade.ca/checkout/success?session_id={CHECKOUT_SESSION_ID}');
    expect(p.params.cancel_url).toBe('https://www.boldermade.ca/shop');
  });

  it('keys the sold flag by piece and size', () => {
    expect(soldKey('one-off', '')).toBe('one-off:');
    expect(soldKey('sized', '9')).toBe('sized:9');
  });
});
