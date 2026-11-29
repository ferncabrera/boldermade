/**
 * The catalogue: every piece, read from the Keystatic content files.
 *
 * Build-time only. It uses Keystatic's reader, which needs node:fs — so it must
 * never be imported by an API route (a Worker has no filesystem; doing so
 * bundles `readdir` into the Worker and breaks that route in production with a
 * perfectly clean build). API routes read `src/generated/catalog.json` instead.
 *
 * It is also imported by plain Node scripts, so it stays free of Vite-only
 * modules such as `astro:assets`. Image *paths* live here; turning a path into
 * an optimised image happens in `src/lib/assets.ts`.
 */
import { createReader } from '@keystatic/core/reader';
import Markdoc from '@markdoc/markdoc';
import keystaticConfig from '../../keystatic.config.ts';
import { STANDARD_RING_SIZES } from './sizes.ts';
import { pieceDescription } from './seo.ts';

export const reader = createReader(process.cwd(), keystaticConfig);

export type Sizing = 'fixed' | 'any' | 'variants' | 'adjustable';

export interface Variant {
  size: string;
  price: number;
  salePrice?: number;
  /** `null` means unlimited. */
  stock: number | null;
  /** The price actually charged. */
  effectivePrice: number;
  onSale: boolean;
  soldOut: boolean;
}

export interface Photo {
  /** Repo path, e.g. /src/assets/products/alien-ring/images/0/image.webp */
  src: string;
  alt: string;
}

export interface Product {
  slug: string;
  title: string;
  /** Title without the "| MADE TO ORDER*" / "one of a kind |" markers. */
  displayTitle: string;
  status: 'published' | 'draft';
  collections: string[];
  sizing: Sizing;
  fixedSize: string;
  sizeRange: string;
  leadTime: string;
  madeToOrder: boolean;
  oneOfAKind: boolean;
  variants: Variant[];
  materials: string[];
  stone: string;
  images: Photo[];
  descriptionHtml: string;
  care: string;
  seoTitle: string;
  seoDescription: string;
  legacySlugs: string[];
  /** Cheapest effective price, for cards and "from $X". */
  fromPrice: number;
  /** True when every variant is sold out. */
  soldOut: boolean;
}

export interface ShopCollection {
  slug: string;
  title: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
}

function parseStock(raw: string | null | undefined): number | null {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s || s === 'unlimited') return null;
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? Math.max(0, n) : null;
}

/**
 * Keystatic's markdoc reader returns `{ node }`, not a bare Node; passing the
 * wrapper to Markdoc.transform yields empty output. Unwrap it, and never
 * swallow errors: content that fails to render should fail the build loudly.
 */
export function renderMarkdoc(content: unknown): string {
  if (!content) return '';
  const node =
    typeof content === 'object' && content !== null && 'node' in content
      ? (content as { node: unknown }).node
      : content;
  if (!node) return '';
  const html = Markdoc.renderers.html(Markdoc.transform(node as never)) ?? '';
  // An empty field still renders a bare <article></article>; callers test for
  // truthiness to decide whether to show a section.
  return html.replace(/<[^>]+>/g, '').trim() ? html : '';
}

export function cleanTitle(title: string): string {
  return title
    .replace(/^one of a kind\s*\|\s*/i, '')
    .replace(/\s*\|\s*MADE TO ORDER\*?/i, '')
    .trim();
}

function firstSentences(html: string, max = 155): string {
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return text.slice(0, text.lastIndexOf(' ', max)).replace(/[,;:]$/, '') + '…';
}

/* During a build the content cannot change, so read it once. In `astro dev` it
   changes whenever someone saves in Keystatic, and a process-lifetime cache
   meant an edit never reached the page until the server was restarted. */
const cacheable = !import.meta.env?.DEV;
let cache: Product[] | null = null;

export async function getAllProducts(): Promise<Product[]> {
  if (cache && cacheable) return cache;

  const entries = await reader.collections.products.all();

  const products = await Promise.all(
    entries.map(async ({ slug, entry }) => {
      const variants: Variant[] = (entry.variants ?? []).map((v) => {
        const price = v.price ?? 0;
        const salePrice = v.salePrice ?? undefined;
        const onSale = typeof salePrice === 'number' && salePrice > 0 && salePrice < price;
        const stock = parseStock(v.stock);
        return {
          size: v.size ?? '',
          price,
          salePrice,
          stock,
          effectivePrice: onSale ? (salePrice as number) : price,
          onSale,
          soldOut: stock !== null && stock <= 0,
        };
      });

      const descriptionHtml = renderMarkdoc(await entry.description());
      const available = variants.filter((v) => !v.soldOut);

      return {
        slug,
        title: entry.title,
        displayTitle: cleanTitle(entry.title),
        status: entry.status as 'published' | 'draft',
        collections: [...(entry.collections ?? [])],
        sizing: entry.sizing as Sizing,
        fixedSize: entry.fixedSize ?? '',
        sizeRange: entry.sizeRange ?? '',
        leadTime: entry.leadTime ?? '',
        madeToOrder: /made to order/i.test(entry.title) || entry.sizing === 'any' || entry.sizing === 'variants',
        oneOfAKind: variants.some((v) => v.stock !== null),
        variants,
        materials: [...(entry.materials ?? [])],
        stone: entry.stone ?? '',
        images: (entry.images ?? [])
          .filter((i) => i.image)
          .map((i) => ({ src: i.image as string, alt: i.alt })),
        descriptionHtml,
        care: (entry.care ?? '').trim(),
        seoTitle: entry.seoTitle || cleanTitle(entry.title),
        seoDescription: pieceDescription(entry.seoDescription || firstSentences(descriptionHtml), cleanTitle(entry.title)),
        legacySlugs: [...(entry.legacySlugs ?? [])],
        fromPrice: Math.min(...(available.length ? available : variants).map((v) => v.effectivePrice)),
        soldOut: variants.length > 0 && variants.every((v) => v.soldOut),
      } satisfies Product;
    })
  );

  cache = products;
  return products;
}

/** Only published pieces are built into pages, the sitemap, or the catalogue. */
export async function getPublishedProducts(): Promise<Product[]> {
  return (await getAllProducts()).filter((p) => p.status === 'published');
}

/** Available first, sold last — sold pieces stay live as an archive. */
export function sortForShop(products: Product[]): Product[] {
  return [...products].sort((a, b) => Number(a.soldOut) - Number(b.soldOut));
}

export async function getCollections(): Promise<ShopCollection[]> {
  const entries = await reader.collections.collections.all();
  return entries.map(({ slug, entry }) => ({
    slug,
    title: entry.title,
    description: entry.description ?? '',
    seoTitle: entry.seoTitle ?? '',
    seoDescription: entry.seoDescription ?? '',
  }));
}

/* ---------------------------------------------------------------------------
   The frozen catalogue handed to the checkout Worker
--------------------------------------------------------------------------- */

export interface CatalogEntry {
  slug: string;
  title: string;
  sizing: Sizing;
  /** Sizes a customer may choose when sizing === 'any'. */
  anySizes: string[];
  variants: { size: string; price: number; stock: number | null }[];
}

export async function buildCatalog(): Promise<CatalogEntry[]> {
  return (await getPublishedProducts()).map((p) => ({
    slug: p.slug,
    title: p.displayTitle,
    sizing: p.sizing,
    anySizes: p.sizing === 'any' ? [...STANDARD_RING_SIZES] : [],
    variants: p.variants.map((v) => ({ size: v.size, price: v.effectivePrice, stock: v.stock })),
  }));
}
