/**
 * The tests never name a ring. They pick whatever the catalogue holds today —
 * "a one-off that is in stock", "a ring priced by size" — so a sale or a new
 * listing cannot turn the suite red and block a publish.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { needsRegion, optionsFor, shippingCost, type ShippingConfig, type ShippingOption } from '../../src/lib/shipping-rules.ts';

const read = <T>(path: string): T => JSON.parse(readFileSync(join(process.cwd(), path), 'utf8')) as T;

export interface Variant { size: string; price: number; stock: number | null }
export interface Piece { slug: string; title: string; sizing: 'fixed' | 'any' | 'variants' | 'adjustable'; variants: Variant[] }
export const catalog = read<Piece[]>('src/generated/catalog.json');
export const shipping = read<ShippingConfig>('src/generated/shipping.json');

export interface Destination { country: string; region: string; options: ShippingOption[] }

const countries = [...new Set(shipping.options.flatMap((o) => o.countries))];
const reachable: Destination[] = countries.flatMap((country) => {
  if (!needsRegion(shipping, country)) return [{ country, region: '', options: optionsFor(shipping, country) }];
  const regions = [...new Set(shipping.options.filter((o) => o.countries.includes(country)).flatMap((o) => o.regions))];
  return regions.map((region) => ({ country, region, options: optionsFor(shipping, country, region) }));
});

/** Somewhere with exactly one way to ship: nothing for the customer to choose. */
export const simple = reachable.find((d) => !d.region && d.options.length === 1);
/** Somewhere with several: the customer must pick. */
export const multi = reachable.find((d) => d.options.length > 1);
/** A country she ships to by quote only. */
export const byQuote = shipping.byQuote[0];
export const costOf = (option: ShippingOption, items: number) => shippingCost(option, items);


const single = (p: Piece) => p.sizing !== 'variants' && p.sizing !== 'any';

/** A piece with a finite count that is still available. */
export const oneOff = catalog.find((p) => single(p) && (p.variants[0]?.stock ?? 0) > 0);
/** A piece that has sold. */
export const sold = catalog.find((p) => single(p) && p.variants[0]?.stock === 0);
/** A ring whose price depends on the size chosen. */
export const sized = catalog.find(
  (p) => p.sizing === 'variants' && new Set(p.variants.filter((v) => v.stock !== 0).map((v) => v.price)).size > 1
);
/** A ring made to order at any size. */
export const anySize = catalog.find((p) => p.sizing === 'any');

export const dollars = (cents: number) =>
  new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', currencyDisplay: 'narrowSymbol' })
    .format(cents / 100)
    .replace(/[.,]00$/, '');

export interface SitemapEntry { path: string; photos: string[]; lastmod: string | undefined }
export const sitemapEntries = (): SitemapEntry[] =>
  [...readFileSync(join(process.cwd(), 'dist/sitemap-0.xml'), 'utf8').matchAll(/<url>(.*?)<\/url>/gs)].map(([, entry]) => ({
    path: new URL(/<loc>([^<]+)/.exec(entry!)![1]!).pathname,
    photos: [...entry!.matchAll(/<image:loc>([^<]+)/g)].map((m) => new URL(m[1]!).pathname),
    lastmod: /<lastmod>([^<]+)/.exec(entry!)?.[1],
  }));
export const sitemapPaths = (): string[] => sitemapEntries().map((e) => e.path);

export const redirects = (): { from: string; to: string }[] =>
  readFileSync(join(process.cwd(), 'dist/_redirects'), 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => l.split(/\s+/))
    .map(([from, to]) => ({ from: from!, to: to! }));
