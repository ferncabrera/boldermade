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

export interface RawZone {
  label?: string | null;
  countries?: readonly string[] | null;
  rate?: number | null;
  minDays?: number | null;
  maxDays?: number | null;
}

const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const isWholeNumber = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);

export function validatePieces(pieces: readonly RawPiece[], collectionSlugs: readonly string[]): string[] {
  const problems: string[] = [];
  const known = new Set(collectionSlugs);

  for (const piece of pieces) {
    const name = `"${piece.title || piece.slug}" (content/products/${piece.slug}.mdoc)`;
    const say = (problem: string) => problems.push(`${name}: ${problem}`);
    const published = piece.status === 'published';
    const variants = piece.variants ?? [];

    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(piece.slug)) {
      say('the file name becomes the web address, so it may only use lowercase letters, numbers and hyphens.');
    }
    for (const c of piece.collections ?? []) {
      if (!known.has(c)) say(`it is in a collection called "${c}", which does not exist.`);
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

export function validateShipping(zones: readonly RawZone[]): string[] {
  const problems: string[] = [];
  const say = (problem: string) => problems.push(`Shipping rates (content/settings/shipping.yaml): ${problem}`);
  const seen = new Map<string, string>();

  if (!zones.length) say('there are no zones, so nobody could check out.');

  for (const zone of zones) {
    const label = zone.label || 'a zone with no name';
    if (!isWholeNumber(zone.rate) || zone.rate < 0) say(`"${label}" needs a price in whole cents (1500 for $15).`);
    if (!(zone.countries ?? []).length) say(`"${label}" has no countries.`);
    if (!isWholeNumber(zone.minDays) || !isWholeNumber(zone.maxDays) || zone.minDays < 1 || zone.minDays > zone.maxDays) {
      say(`"${label}" needs a delivery estimate where the shortest time is not longer than the longest.`);
    }
    for (const code of zone.countries ?? []) {
      if (!/^[A-Z]{2}$/.test(code)) {
        say(`"${label}" lists "${code}". Countries are two capital letters: CA, US, GB.`);
      } else if (seen.has(code)) {
        say(`${code} is in both "${seen.get(code)}" and "${label}". A country can only have one rate.`);
      } else {
        seen.set(code, label);
      }
    }
  }
  return problems;
}
