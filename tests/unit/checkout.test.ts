import { describe, expect, it } from 'vitest';
import { MAX_LINES, MAX_QTY, SCARCE_SESSION_SECONDS, planCheckout, soldKey } from '../../src/lib/checkout.ts';
import type { CatalogEntry } from '../../src/lib/catalog.ts';
import { destinations, needsRegion, optionsFor, shippingCost, type ShippingConfig, type ShippingOption } from '../../src/lib/shipping-rules.ts';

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

const option = (over: Partial<ShippingOption>): ShippingOption => ({
  label: 'Option', countries: ['CA'], regions: [], perOrder: 0, perItem: 0, pickup: false, note: '', ...over,
});

// Shaped like the real thing: several ways to reach Ontario, one for the rest
// of Canada, flat rates abroad, and one country that is by quote only.
const shipping: ShippingConfig = {
  provisional: false,
  options: [
    option({ label: 'Local pick-up', regions: ['ON'], pickup: true, note: 'Pick-up is in Toronto.' }),
    option({ label: 'Oceania', countries: ['AU', 'NZ'], perOrder: 4000 }),
    option({ label: 'Canada-wide, tracked', perOrder: 2000 }),
    option({ label: 'Tracked International', countries: ['GB', 'IE'], perOrder: 3500 }),
    option({ label: 'Ontario delivery (untracked)', regions: ['ON'], perOrder: 500, note: 'For Ontario addresses only.' }),
    option({ label: 'Ontario delivery (tracked)', regions: ['ON'], perOrder: 1000, perItem: 500 }),
  ],
  byQuote: [{ countries: ['US'], note: 'Shipping to the United States is quoted. Ask me.' }],
};

const ctx = { catalog, shipping, origin: 'https://www.boldermade.ca', now: 1_800_000_000 };
type Where = { country?: unknown; region?: unknown; shipping?: unknown };
const GB: Where = { country: 'GB' };
const plan = (items: unknown, where: Where = GB) => planCheckout({ items, ...where }, ctx);
const ok = (items: unknown, where: Where = GB) => {
  const p = plan(items, where);
  if (!p.ok) throw new Error(`expected a plan, got: ${p.error}`);
  return p;
};
const refused = (items: unknown, where: Where = GB) => {
  const p = plan(items, where);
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

const one = [{ slug: 'one-off', size: '', qty: 1 }];
/** Stripe types each custom-text slot as an object or '' (to clear it); here it is always the object. */
const messageOf = (slot: unknown) => (slot as { message: string }).message;
const ON = (shipping?: string): Where => ({ country: 'CA', region: 'ON', shipping });

describe('shipping follows the destination', () => {
  it('gives Stripe exactly one rate: the option the customer chose', () => {
    const p = ok(one, ON('Canada-wide, tracked'));
    expect(p.params.shipping_options).toHaveLength(1);
    const rate = p.params.shipping_options![0]!.shipping_rate_data!;
    expect(rate.display_name).toBe('Canada-wide, tracked');
    expect(rate.fixed_amount).toEqual({ amount: 2000, currency: 'cad' });
  });

  it('needs no choosing when a destination has one option', () => {
    const p = ok(one, { country: 'AU' });
    expect(p.shipping.option.label).toBe('Oceania');
    expect(p.shipping.cost).toBe(4000);
  });

  it('will not guess between several options', () => {
    expect(refused(one, ON()).error).toMatch(/delivery option/i);
    expect(refused(one, ON('Made-up option')).error).toMatch(/delivery option/i);
  });

  it('asks for a province only where options depend on it', () => {
    expect(refused(one, { country: 'CA' }).error).toMatch(/province/i);
    expect(plan(one, { country: 'GB' }).ok).toBe(true);
  });

  it('offers Ontario-only options to Ontario and nobody else', () => {
    expect(optionsFor(shipping, 'CA', 'ON').map((o) => o.label)).toEqual([
      'Local pick-up', 'Canada-wide, tracked', 'Ontario delivery (untracked)', 'Ontario delivery (tracked)',
    ]);
    expect(optionsFor(shipping, 'CA', 'BC').map((o) => o.label)).toEqual(['Canada-wide, tracked']);
    // Someone in BC cannot pay the Ontario rate by naming it.
    expect(refused(one, { country: 'CA', region: 'BC', shipping: 'Ontario delivery (untracked)' }).status).toBe(400);
  });

  it('adds the per-item charge for every item in the cart', () => {
    const items = [{ slug: 'pair', size: '', qty: 2 }, { slug: 'sized', size: '7', qty: 1 }];
    const p = ok(items, ON('Ontario delivery (tracked)'));
    expect(p.shipping.cost).toBe(1000 + 500 * 3);
    expect(p.params.shipping_options![0]!.shipping_rate_data!.fixed_amount!.amount).toBe(2500);
  });

  it('only accepts an address in the countries the chosen option covers', () => {
    expect(ok(one, { country: 'ie' }).params.shipping_address_collection!.allowed_countries).toEqual(['GB', 'IE']);
    expect(ok(one, ON('Canada-wide, tracked')).params.shipping_address_collection!.allowed_countries).toEqual(['CA']);
  });

  it('says on the payment page when a rate is for one province', () => {
    const p = ok(one, ON('Ontario delivery (untracked)'));
    expect(messageOf(p.params.custom_text!.shipping_address)).toBe('For Ontario addresses only.');
  });

  it('takes no address and charges nothing for a free pick-up, but says what was chosen', () => {
    const p = ok(one, ON('Local pick-up'));
    expect(p.params.shipping_address_collection).toBeUndefined();
    expect(p.params.shipping_options).toBeUndefined();
    expect(messageOf(p.params.custom_text!.submit)).toContain('Local pick-up. Pick-up is in Toronto.');
    expect(p.params.metadata!.shipping).toBe('Local pick-up');
  });

  it('needs a destination, and one that is served', () => {
    expect(refused(one, { country: '' }).error).toMatch(/shipping to/i);
    expect(refused(one, {}).status).toBe(400);
    expect(refused(one, { country: 'ZZ' }).error).toMatch(/isn’t set up/);
  });
});

describe('a country she ships to by quote', () => {
  it('cannot be checked out, and is told why in her words', () => {
    const p = refused(one, { country: 'US' });
    expect(p.status).toBe(400);
    expect(p.error).toBe('Shipping to the United States is quoted. Ask me.');
  });

  it('is still offered as a destination, marked as by quote', () => {
    expect(destinations(shipping).find((d) => d.code === 'US')).toEqual({ code: 'US', byQuote: true });
    expect(destinations(shipping).find((d) => d.code === 'CA')).toEqual({ code: 'CA', byQuote: false });
    expect(needsRegion(shipping, 'US')).toBe(false);
  });
});

describe('the policy line on the payment page', () => {
  it('is added beside the Pay button, with links made absolute', () => {
    const p = planCheckout({ items: one, country: 'GB' }, { ...ctx, checkoutNote: 'You agree to the [returns policy](/policies/returns).' });
    if (!p.ok) throw new Error(p.error);
    expect(messageOf(p.params.custom_text!.submit)).toBe(
      'You agree to the [returns policy](https://www.boldermade.ca/policies/returns).'
    );
  });

  it('is left out when there is none', () => {
    expect(ok(one).params.custom_text).toBeUndefined();
  });
});

describe('shipping arithmetic', () => {
  it('is per order plus per item', () => {
    expect(shippingCost(option({ perOrder: 1000, perItem: 500 }), 1)).toBe(1500);
    expect(shippingCost(option({ perOrder: 2000 }), 4)).toBe(2000);
    expect(shippingCost(option({}), 3)).toBe(0);
  });
});

describe('malformed carts', () => {
  it('refuses an empty or missing cart', () => {
    expect(refused([]).status).toBe(400);
    expect(planCheckout(null, ctx).ok).toBe(false);
    expect(planCheckout('nonsense', ctx).ok).toBe(false);
    expect(planCheckout({ items: 'x', country: 'GB' }, ctx).ok).toBe(false);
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
    const p = ok([{ slug: 'one-off', size: '', qty: 1 }, { slug: 'sized', size: '12', qty: 2 }], ON('Canada-wide, tracked'));
    expect(p.params.metadata).toEqual({
      country: 'CA', region: 'ON', shipping: 'Canada-wide, tracked', item_0: 'one-off||1', item_1: 'sized|12|2',
    });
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
