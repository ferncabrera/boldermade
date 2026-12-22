/**
 * Centralised SEO. Every page goes through here so none can ship without a
 * title, description, canonical and og:image — the four things the Squarespace
 * site was missing (docs/MIGRATION_PLAN.md §2.4).
 */
import type { Product } from './catalog.ts';
import { CURRENCY } from './money.ts';

export const SITE_URL = 'https://www.boldermade.ca';
export const SITE_NAME = 'bolder';
export const BRAND_TAGLINE = 'handmade statement rings';
export const LOCALITY = 'Toronto';
export const COUNTRY = 'CA';

/**
 * "bolder" is an ordinary word. These can only mean this shop: its name on
 * Instagram and TikTok, and its address.
 */
const HANDLE = 'boldermade';
const DOMAIN = 'boldermade.ca';

export interface SeoInput {
  title: string;
  description: string;
  path: string;
  image?: string;
  imageAlt?: string;
  type?: 'website' | 'product' | 'article';
  noindex?: boolean;
}

export interface SeoTags {
  title: string;
  description: string;
  canonical: string;
  /** Absent rather than pointing at a file that does not exist. */
  image: string | undefined;
  imageAlt: string;
  type: string;
  noindex: boolean;
}

/** Shorter than this, a description reads to Google as missing. */
export const MIN_DESCRIPTION = 20;

/** Said by a page whose own words are missing. Also the shop's own description. */
export const FALLBACK_DESCRIPTION = `Handmade statement rings, designed and finished by hand in ${LOCALITY}, Canada.`;

/**
 * A page's description, never empty or too thin to use. The content decides
 * what a page says; this only makes sure a missing or one-word description
 * (a new piece listed before its text is written) cannot reach Google as
 * nothing — or stop a publish, which checks every page has one.
 */
export function describe(written: string | undefined, fallback = FALLBACK_DESCRIPTION): string {
  const text = (written ?? '').replace(/\s+/g, ' ').trim();
  if (text.length >= MIN_DESCRIPTION) return text;
  if (!text) return fallback;
  return `${/[.!?…]$/.test(text) ? text : `${text}.`} ${fallback}`;
}

/** The same, for a piece: falls back to its own name rather than the shop's. */
export function pieceDescription(written: string, title: string): string {
  return describe(written, `${title}, handmade by ${SITE_NAME} in ${LOCALITY}.`);
}

export function canonical(path: string): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  return p === '/' ? `${SITE_URL}/` : `${SITE_URL}${p.replace(/\/$/, '')}`;
}

/**
 * The home page's own Search title, or the shop's usual line when that box is
 * empty. People find this page by the shop's name, so the name is always in it.
 */
function homeTitle(written: string): string {
  const own = written.trim();
  if (!own) return `${SITE_NAME} — ${BRAND_TAGLINE}`;
  return own.toLowerCase().includes(SITE_NAME) ? own : `${own} — ${SITE_NAME}`;
}

export function buildSeo(input: SeoInput, fallbackImage?: { url: string; alt: string }): SeoTags {
  const title = input.path === '/' ? homeTitle(input.title) : `${input.title} — ${SITE_NAME}`;
  return {
    title,
    description: describe(input.description),
    canonical: canonical(input.path),
    image: input.image ?? fallbackImage?.url,
    imageAlt: input.imageAlt ?? fallbackImage?.alt ?? `${SITE_NAME} — ${BRAND_TAGLINE}`,
    type: input.type ?? 'website',
    noindex: input.noindex ?? false,
  };
}

/* ---------------------------------------------------------------------------
   JSON-LD
--------------------------------------------------------------------------- */

/** `profiles` are the shop's own pages elsewhere: Instagram, TikTok. */
export function organizationLd(profiles: string[]) {
  const sameAs = profiles.filter(Boolean);
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_NAME,
    alternateName: HANDLE,
    url: canonical('/'),
    logo: canonical('/logo.png'), // cut from the logo in the editor: src/integrations/icons.ts
    ...(sameAs.length ? { sameAs } : {}),
    description: FALLBACK_DESCRIPTION,
    address: { '@type': 'PostalAddress', addressLocality: LOCALITY, addressCountry: COUNTRY },
  };
}

export function websiteLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    alternateName: [HANDLE, DOMAIN],
    url: canonical('/'),
  };
}

export function breadcrumbLd(trail: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((t, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: t.name,
      item: canonical(t.path),
    })),
  };
}

export function productLd(product: Product, imageUrls: string[]) {
  const offers = product.variants.map((v) => ({
    '@type': 'Offer',
    ...(v.size ? { name: `Size ${v.size}` } : {}),
    price: (v.effectivePrice / 100).toFixed(2),
    priceCurrency: CURRENCY,
    availability: v.soldOut
      ? 'https://schema.org/SoldOut'
      : 'https://schema.org/InStock',
    url: canonical(`/shop/p/${product.slug}`),
    itemCondition: 'https://schema.org/NewCondition',
  }));

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.displayTitle,
    description: product.seoDescription,
    image: imageUrls,
    brand: { '@type': 'Brand', name: SITE_NAME },
    ...(product.materials.length ? { material: product.materials.join(', ') } : {}),
    url: canonical(`/shop/p/${product.slug}`),
    offers: offers.length === 1 ? offers[0] : offers,
  };
}
