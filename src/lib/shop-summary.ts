/**
 * The shop's numbers, worked out from what Stripe and the catalogue report.
 * Pure: the Worker fetches (worker/admin.ts), this adds up.
 *
 * Money stays in whole cents, as everywhere else. Only Canadian-dollar
 * payments are counted; the shop charges in nothing else.
 */

/** The fields of a Stripe charge that are used here. */
export interface Charge {
  amount: number;
  amount_refunded: number;
  created: number; // seconds
  currency: string;
  paid: boolean;
  status: string;
}

export interface Period {
  /** Paid orders not refunded in full. */
  orders: number;
  /** What came in, after refunds. Cents. */
  sales: number;
  /** What was refunded. Cents. */
  refunded: number;
}

export interface Sales {
  last7: Period;
  last30: Period;
  /** The 30 days before those, to compare with. */
  previous30: Period;
}

const DAY = 24 * 60 * 60;

/** Sales among `charges` made from `from` (inclusive) to `to` (exclusive), in seconds. */
export function salesBetween(charges: Charge[], from: number, to: number): Period {
  const period: Period = { orders: 0, sales: 0, refunded: 0 };
  for (const charge of charges) {
    if (!charge.paid || charge.status !== 'succeeded' || charge.currency !== 'cad') continue;
    if (charge.created < from || charge.created >= to) continue;
    period.sales += charge.amount - charge.amount_refunded;
    period.refunded += charge.amount_refunded;
    if (charge.amount_refunded < charge.amount) period.orders += 1;
  }
  return period;
}

/** How far back charges are needed for `salesSummary`: 60 days. */
export const SALES_WINDOW = 60 * DAY;

export function salesSummary(charges: Charge[], now: number): Sales {
  return {
    last7: salesBetween(charges, now - 7 * DAY, now + 1),
    last30: salesBetween(charges, now - 30 * DAY, now + 1),
    previous30: salesBetween(charges, now - 60 * DAY, now - 30 * DAY),
  };
}

/** A piece as the built catalogue lists it. Stock `null` means it can be remade. */
interface ListedPiece {
  variants: { stock: number | null }[];
}

export interface Shelf {
  /** Pieces on the shop's pages. */
  listed: number;
  /** Of those, the ones a customer can still buy. */
  forSale: number;
  /** Of those, the ones showing Sold. */
  sold: number;
  /** One-off pieces still for sale: gone once bought. */
  oneOffsLeft: number;
}

export function shelf(catalog: ListedPiece[]): Shelf {
  const count: Shelf = { listed: catalog.length, forSale: 0, sold: 0, oneOffsLeft: 0 };
  for (const piece of catalog) {
    const left = piece.variants.filter((v) => v.stock === null || v.stock > 0);
    if (left.length === 0) count.sold += 1;
    else {
      count.forSale += 1;
      if (left.every((v) => v.stock !== null)) count.oneOffsLeft += 1;
    }
  }
  return count;
}

export interface RecentOrder {
  when: number; // seconds
  total: number; // cents
  items: { name: string; quantity: number }[];
}

export type Payments =
  | { connected: false }
  | { connected: true; error: string }
  | {
      connected: true;
      /** Stripe's sandbox: made-up payments, as on staging. */
      test: boolean;
      sales: Sales;
      /** On its way to the bank, and already available. Cents. */
      balance: { pending: number; available: number };
      recent: RecentOrder[];
    };

/** A source that is switched on but could not be read. `detail` is the service's own reason, for Fern. */
export interface Unread {
  connected: true;
  error: string;
  detail?: string;
}

/** From Cloudflare Web Analytics, over the last 30 days: the shop only. Sampled, so small numbers come in tens. */
export type Visitors =
  | { connected: false }
  | Unread
  | {
      connected: true;
      visits: number;
      pageViews: number;
      pages: { path: string; views: number }[];
      /** The site a visit arrived from. Empty: typed in, a bookmark, or an app that does not say. */
      sources: { from: string; visits: number }[];
      /** Two-letter country codes. */
      countries: { country: string; visits: number }[];
    };

/** From Google Analytics, over the last 30 days. Counts of times, not of people, after the first two. */
export type Funnel =
  | { connected: false }
  | Unread
  | {
      connected: true;
      visitors: number;
      visits: number;
      /** Times a piece's page was looked at. */
      viewed: number;
      /** Times a piece was put in a cart. */
      carted: number;
      /** Times someone went on to the payment page. */
      checkouts: number;
      purchases: number;
    };

/** From Search Console, over 28 days ending two days ago. */
export type Search =
  | { connected: false }
  | Unread
  | {
      connected: true;
      from: string; // YYYY-MM-DD
      to: string;
      clicks: number;
      /** Times the shop appeared in someone's results. */
      shown: number;
      /** Average place in the results, 1 being the top. Null when it never appeared. */
      position: number | null;
      queries: { query: string; clicks: number; shown: number }[];
    };

/** What GET /api/admin/overview answers. */
export interface Overview {
  at: number; // seconds
  shelf: Shelf;
  payments: Payments;
  visitors: Visitors;
  funnel: Funnel;
  search: Search;
}

/** How this period's sales compare with the one before, in words. Empty when there is nothing to compare. */
export function compared(now: number, before: number, money: (cents: number) => string): string {
  if (now === 0 && before === 0) return '';
  if (now === before) return 'the same as the 30 days before';
  return `${money(Math.abs(now - before))} ${now > before ? 'more' : 'less'} than the 30 days before`;
}
