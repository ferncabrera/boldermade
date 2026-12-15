/**
 * Rules the content must satisfy before anything is built or published.
 *
 * The editor checks that a price is a number. It cannot know that `285` was
 * meant as $285 and will be charged as $2.85 — and an edit made by hand, or by
 * an assistant, is not checked by the editor at all. These rules are the last
 * line: `npm run build:catalog` runs them before every dev start, build and
 * publish, and stops with a plain-language list if any fail.
 *
 * Pure: takes the content as data, returns the problems as sentences.
 */
import { REGIONS } from './shipping-rules.ts';

/** A published piece cheaper than this is far more likely a typo than a price. */
export const MIN_PRICE_CENTS = 2000;
/** A sale below this fraction of the price is refused (a $2.30 "sale" on a $240 ring). */
export const MIN_SALE_FRACTION = 0.1;

export interface RawVariant {
  size?: string | null;
  price?: number | null;
  salePrice?: number | null;
  stock?: string | number | null;
}

export interface RawPiece {
  slug: string;
  title?: string | null;
  status?: string | null;
  sizing?: string | null;
  sizeRange?: string | null;
  collections?: readonly string[] | null;
  variants?: readonly RawVariant[] | null;
  images?: readonly { image?: string | null; alt?: string | null }[] | null;
}

export interface RawShippingOption {
  label?: string | null;
  countries?: readonly string[] | null;
  regions?: readonly string[] | null;
  perOrder?: number | null;
  perItem?: number | null;
}

export interface RawShipping {
  options?: readonly RawShippingOption[] | null;
  byQuote?: readonly { countries?: readonly string[] | null; note?: string | null }[] | null;
}

const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const isWholeNumber = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);

const pieceName = (piece: RawPiece) => `"${piece.title || piece.slug}" (content/products/${piece.slug}.mdoc)`;

/**
 * What would stop the shop being published: anything that could charge the
 * wrong amount, sell what is not there, or break a web address.
 */
export function validatePieces(pieces: readonly RawPiece[]): string[] {
  const problems: string[] = [];

  for (const piece of pieces) {
    const name = pieceName(piece);
    const say = (problem: string) => problems.push(`${name}: ${problem}`);
    const published = piece.status === 'published';
    const variants = piece.variants ?? [];

    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(piece.slug)) {
      say('the file name becomes the web address, so it may only use lowercase letters, numbers and hyphens.');
    }

    // A draft may be half-finished. Everything below is about what can be sold.
    if (!published) continue;

    if (!(piece.images ?? []).some((i) => i.image)) say('it is published but has no photo.');
    if (!variants.length) say('it has no price. Add a row under "Pricing & stock".');

    if (piece.sizing === 'variants') {
      const sizes = variants.map((v) => (v.size ?? '').trim());
      if (sizes.some((s) => !s)) say('it is priced per size, so every row needs a size.');
      if (new Set(sizes).size !== sizes.length) say('two rows have the same size.');
    } else if (variants.length > 1) {
      say('only "Price varies per size" pieces can have more than one price row.');
    }
    if (piece.sizing === 'adjustable' && !(piece.sizeRange ?? '').trim()) {
      say('it is adjustable, so it needs an "Adjustable range", e.g. 8-9.5.');
    }

    for (const v of variants) {
      const row = v.size ? `size ${v.size}` : 'the price row';

      if (!isWholeNumber(v.price) || v.price <= 0) {
        say(`${row} needs a price in whole cents (29000 for $290).`);
        continue;
      }
      if (v.price < MIN_PRICE_CENTS) {
        say(
          `${row} is priced at ${dollars(v.price)}. Prices are in cents — ` +
          `if you meant ${dollars(v.price * 100)}, enter ${v.price * 100}.`
        );
      }
      if (v.salePrice != null) {
        if (!isWholeNumber(v.salePrice) || v.salePrice <= 0) {
          say(`${row} has a sale price that is not a whole number of cents. Clear the box to end a sale.`);
        } else if (v.salePrice >= v.price) {
          say(`${row} has a sale price (${dollars(v.salePrice)}) that is not below its price (${dollars(v.price)}).`);
        } else if (v.salePrice < v.price * MIN_SALE_FRACTION) {
          say(
            `${row} has a sale price of ${dollars(v.salePrice)} against ${dollars(v.price)} — more than 90% off. ` +
            `Sale prices are in cents too.`
          );
        }
      }

      const stock = String(v.stock ?? '').trim().toLowerCase();
      if (stock !== 'unlimited' && !/^\d+$/.test(stock)) {
        say(`${row} has stock "${v.stock ?? ''}". Use a number (1, or 0 once sold) or the word unlimited.`);
      }
    }
  }
  return problems;
}

/**
 * What is worth fixing but publishes anyway. A piece that still lists a
 * collection which has since been deleted is shown in no collection's page:
 * exactly what deleting the collection meant. Every page that groups pieces
 * looks them up by the collections that exist (src/pages/shop/[collection].astro),
 * so the leftover name is never shown or followed.
 */
export function notePieces(pieces: readonly RawPiece[], collectionSlugs: readonly string[]): string[] {
  const known = new Set(collectionSlugs);
  return pieces.flatMap((piece) =>
    (piece.collections ?? [])
      .filter((c) => !known.has(c))
      .map(
        (c) =>
          `${pieceName(piece)}: it still lists the collection "${c}", which no longer exists, so it is shown in no ` +
          'collection. Remove that collection from the piece to clear this note.'
      )
  );
}

export function validateShipping(shipping: RawShipping): string[] {
  const problems: string[] = [];
  const say = (problem: string) => problems.push(`Shipping rates (content/settings/shipping.yaml): ${problem}`);
  const options = shipping.options ?? [];
  const byQuote = shipping.byQuote ?? [];
  const isCountry = (code: string) => /^[A-Z]{2}$/.test(code);

  if (!options.length) say('there are no shipping options, so nobody could check out.');

  for (const option of options) {
    const label = option.label || 'an option with no name';
    const countries = option.countries ?? [];
    const regions = option.regions ?? [];

    if (!option.label?.trim()) say('an option has no name. The name is what the customer chooses by.');
    if (!isWholeNumber(option.perOrder) || option.perOrder < 0) {
      say(`"${label}" needs a price per order in whole cents (2000 for $20, 0 for free).`);
    }
    if (!isWholeNumber(option.perItem ?? 0) || (option.perItem ?? 0) < 0) {
      say(`"${label}" needs its per-item extra in whole cents (0 for none).`);
    }
    if (!countries.length) say(`"${label}" has no countries.`);
    for (const code of countries) {
      if (!isCountry(code)) say(`"${label}" lists "${code}". Countries are two capital letters: CA, GB, AU.`);
    }

    if (regions.length) {
      const [country] = countries;
      const known = countries.length === 1 && country ? REGIONS[country] : undefined;
      if (!known) {
        say(`"${label}" is limited to certain provinces, which only works for an option covering Canada alone.`);
      } else {
        for (const code of regions) {
          if (!known[code]) say(`"${label}" lists the province "${code}". Use the two-letter code, e.g. ON.`);
        }
      }
    }
  }

  // Two options a customer could be offered together must not share a name:
  // the name is how the choice travels from the cart to the checkout.
  const overlaps = (a: RawShippingOption, b: RawShippingOption) => {
    if (!(a.countries ?? []).some((c) => (b.countries ?? []).includes(c))) return false;
    const [ra, rb] = [a.regions ?? [], b.regions ?? []];
    return !ra.length || !rb.length || ra.some((r) => rb.includes(r));
  };
  options.forEach((a, i) => {
    for (const b of options.slice(i + 1)) {
      if (a.label && a.label === b.label && overlaps(a, b)) {
        say(`two options are both called "${a.label}" and cover the same place. Rename one, or merge them.`);
      }
    }
  });

  const priced = new Set(options.flatMap((o) => o.countries ?? []));
  for (const quote of byQuote) {
    if (!quote.note?.trim()) say('a "by quote" entry has no note telling the customer what to do.');
    if (!(quote.countries ?? []).length) say('a "by quote" entry has no countries.');
    for (const code of quote.countries ?? []) {
      if (!isCountry(code)) say(`the "by quote" list has "${code}". Countries are two capital letters.`);
      else if (priced.has(code)) say(`${code} has a shipping option and is also "by quote". It can only be one.`);
    }
  }
  return problems;
}
