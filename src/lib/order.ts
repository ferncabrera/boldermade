/**
 * An order as analytics understands one: what was bought, for how much.
 *
 * The Worker builds it from the prices it actually charged and hands it back
 * with the Stripe link, so the browser never works out a price of its own to
 * report. The field names are Google Analytics' ecommerce names, which every
 * analytics product that has ecommerce reports also accepts.
 *
 * Amounts here are DOLLARS, because that is what analytics tools expect.
 * Everywhere else in this codebase money is whole cents.
 */
export interface OrderItem {
  /** The piece's slug. */
  item_id: string;
  item_name: string;
  /** Ring size, when one was chosen. */
  item_variant?: string;
  price: number;
  quantity: number;
}

export interface OrderSummary {
  currency: 'CAD';
  /** The pieces only. Shipping is reported beside it, not inside it. */
  value: number;
  shipping: number;
  items: OrderItem[];
}

interface Line {
  slug: string;
  size: string;
  qty: number;
  title: string;
  unitAmount: number;
}

export const toDollars = (cents: number): number => Math.round(cents) / 100;

export function orderSummary(lines: readonly Line[], shippingCents: number): OrderSummary {
  return {
    currency: 'CAD',
    value: toDollars(lines.reduce((sum, l) => sum + l.unitAmount * l.qty, 0)),
    shipping: toDollars(shippingCents),
    items: lines.map((l) => ({
      item_id: l.slug,
      item_name: l.title,
      ...(l.size ? { item_variant: l.size } : {}),
      price: toDollars(l.unitAmount),
      quantity: l.qty,
    })),
  };
}
