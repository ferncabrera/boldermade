/**
 * How shipping is worked out. Pure: no data, no network.
 *
 * The same functions run in three places — the cart in the browser, the
 * checkout Worker, and the shipping page at build time — so what the customer
 * is shown and what they are charged cannot drift apart.
 *
 * The model is Samantha's own, as she had it on Squarespace: a list of
 * shipping OPTIONS. Each covers some countries (optionally only some provinces
 * of one country), costs an amount per order plus an amount per item, and may
 * be a pick-up. A destination can have several options; the customer picks one.
 *
 * A country can instead be "by quote": she ships there, but prices each order
 * herself. Those cannot be checked out; the cart sends the customer to her.
 */

export interface ShippingOption {
  label: string;
  /** ISO 3166-1 alpha-2 codes. */
  countries: string[];
  /** Province or state codes. Empty means the whole country. */
  regions: string[];
  /** CAD cents, charged once per order. */
  perOrder: number;
  /** CAD cents, charged for each item. */
  perItem: number;
  /** Collected in person: no address is taken. */
  pickup: boolean;
  /** Shown to the customer when they choose this option. */
  note: string;
}

export interface QuoteDestination {
  countries: string[];
  /** What the customer is told instead of a price. */
  note: string;
}

export interface ShippingConfig {
  /** True while the options are not final. */
  provisional: boolean;
  options: ShippingOption[];
  byQuote: QuoteDestination[];
}

/** Provinces and territories, for the one country that has province-level options. */
export const REGIONS: Record<string, Record<string, string>> = {
  CA: {
    AB: 'Alberta',
    BC: 'British Columbia',
    MB: 'Manitoba',
    NB: 'New Brunswick',
    NL: 'Newfoundland and Labrador',
    NS: 'Nova Scotia',
    NT: 'Northwest Territories',
    NU: 'Nunavut',
    ON: 'Ontario',
    PE: 'Prince Edward Island',
    QC: 'Quebec',
    SK: 'Saskatchewan',
    YT: 'Yukon',
  },
};

/** The note for a country she ships to by quote only, if it is one. */
export function quoteNoteFor(config: ShippingConfig, country: string): string | undefined {
  return config.byQuote.find((q) => q.countries.includes(country))?.note;
}

/** True when the options for this country depend on the province. */
export function needsRegion(config: ShippingConfig, country: string): boolean {
  return config.options.some((o) => o.countries.includes(country) && o.regions.length > 0);
}

/**
 * The options a customer at this destination may choose from, in the order
 * Samantha listed them. With no region given, province-only options are left
 * out rather than guessed at.
 */
export function optionsFor(config: ShippingConfig, country: string, region = ''): ShippingOption[] {
  return config.options.filter(
    (o) => o.countries.includes(country) && (o.regions.length === 0 || o.regions.includes(region))
  );
}

export function shippingCost(option: ShippingOption, itemCount: number): number {
  return option.perOrder + option.perItem * itemCount;
}

/** Every country that can be chosen in the cart, and whether it is by quote. */
export function destinations(config: ShippingConfig): { code: string; byQuote: boolean }[] {
  const priced = new Set(config.options.flatMap((o) => o.countries));
  const quoted = new Set(config.byQuote.flatMap((q) => q.countries));
  return [
    ...[...priced].map((code) => ({ code, byQuote: false })),
    ...[...quoted].filter((code) => !priced.has(code)).map((code) => ({ code, byQuote: true })),
  ];
}
