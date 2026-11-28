import { describe, expect, it } from 'vitest';
import { orderSummary, toDollars } from '../../src/lib/order.ts';

const line = (over: Partial<{ slug: string; size: string; qty: number; title: string; unitAmount: number }> = {}) => ({
  slug: 'alien-ring',
  size: '',
  qty: 1,
  title: 'alien ring',
  unitAmount: 28500,
  ...over,
});

describe('the order as analytics is told it', () => {
  it('is in dollars, with shipping beside the value rather than inside it', () => {
    expect(orderSummary([line()], 2000)).toEqual({
      currency: 'CAD',
      value: 285,
      shipping: 20,
      items: [{ item_id: 'alien-ring', item_name: 'alien ring', price: 285, quantity: 1 }],
    });
  });

  it('adds up several pieces and quantities without a rounding slip', () => {
    const order = orderSummary(
      [line({ unitAmount: 11010, qty: 3 }), line({ slug: 'bolder-bird', title: 'bolder bird', size: '9', unitAmount: 31000 })],
      1050
    );
    expect(order.value).toBe(640.3); // 110.10 × 3 + 310, not 640.3000000000001
    expect(order.shipping).toBe(10.5);
    expect(order.items.map((i) => i.quantity)).toEqual([3, 1]);
  });

  it('carries the ring size only when one was chosen', () => {
    const [plain, sized] = orderSummary([line(), line({ size: '7.5' })], 0).items;
    expect(plain).not.toHaveProperty('item_variant');
    expect(sized).toMatchObject({ item_variant: '7.5' });
  });

  it('an empty order is zero, not NaN', () => {
    expect(orderSummary([], 0)).toEqual({ currency: 'CAD', value: 0, shipping: 0, items: [] });
  });

  it('converts cents exactly', () => {
    expect([toDollars(28500), toDollars(11999), toDollars(5), toDollars(0)]).toEqual([285, 119.99, 0.05, 0]);
  });
});
