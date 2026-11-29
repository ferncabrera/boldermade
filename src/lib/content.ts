/**
 * Page copy, read from the Keystatic singletons.
 *
 * Every word a customer reads on a text page comes through here, which is what
 * makes it editable in the CMS. Build-time only, for the same reason as
 * catalog.ts: the reader needs a filesystem.
 */
import { reader, renderMarkdoc, type Photo } from './catalog.ts';

type MaybePhoto = { image: string | null; alt: string } | null | undefined;

const photo = (p: MaybePhoto): Photo | undefined => (p?.image ? { src: p.image, alt: p.alt ?? '' } : undefined);
const photoList = (list: readonly MaybePhoto[] | null | undefined): Photo[] =>
  (list ?? []).map(photo).filter((p): p is Photo => Boolean(p));

async function need<T>(name: string, value: Promise<T | null>): Promise<T> {
  const v = await value;
  if (!v) throw new Error(`Content for "${name}" is missing. Open /keystatic and save it once.`);
  return v;
}

export async function getSite() {
  const s = await need('Site details', reader.singletons.site.read());
  return {
    logo: photo(s.logo),
    footerNote: s.footerNote ?? '',
    contactEmail: s.contactEmail,
    instagramUrl: s.instagramUrl ?? '',
    instagramHandle: s.instagramHandle ?? '',
    tiktokUrl: s.tiktokUrl ?? '',
    notices: (s.notices ?? []).map((n) => n.trim()).filter(Boolean),
  };
}

export async function getHome() {
  const h = await need('Home page', reader.singletons.home.read());
  return { ...h, heroImage: photo(h.heroImage) };
}

export async function getAbout() {
  const a = await need('FAQ + About', reader.singletons.about.read());
  return { ...a, faqs: [...(a.faqs ?? [])], photos: photoList(a.photos) };
}

export async function getCustoms() {
  const c = await need('Customs page', reader.singletons.customs.read());
  return { ...c, gallery: photoList(c.gallery), notes: [...(c.notes ?? [])] };
}

export async function getShopPage() {
  return need('Shop page', reader.singletons.shop.read());
}

export async function getContact() {
  return need('Contact page', reader.singletons.contact.read());
}

export async function getSizing() {
  const s = await need('Ring sizing page', reader.singletons.sizing.read());
  return { draft: s.draft, seoTitle: s.seoTitle, seoDescription: s.seoDescription, bodyHtml: renderMarkdoc(await s.body()) };
}

const POLICIES = {
  shipping: { key: 'shippingPolicy', label: 'Shipping policy' },
  returns: { key: 'returnsPolicy', label: 'Returns policy' },
  privacy: { key: 'privacyPolicy', label: 'Privacy policy' },
} as const;

export type PolicyName = keyof typeof POLICIES;
export const POLICY_NAMES = Object.keys(POLICIES) as PolicyName[];

export async function getPolicy(which: PolicyName) {
  const { key, label } = POLICIES[which];
  const p = (await need(label, reader.singletons[key].read() as Promise<any>)) as {
    draft?: boolean; lede?: string; seoTitle?: string; seoDescription?: string; body: () => Promise<unknown>;
  };
  return {
    draft: Boolean(p.draft),
    lede: p.lede ?? '',
    seoTitle: p.seoTitle ?? '',
    seoDescription: p.seoDescription ?? '',
    bodyHtml: renderMarkdoc(await p.body()),
  };
}

/**
 * The returns policy in one line, per kind of piece. Shown on product pages, so
 * that what the shop says where people decide to buy changes when the policy does.
 */
export async function getReturnNotes() {
  const p = await need('Returns policy', reader.singletons.returnsPolicy.read());
  const tidy = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
  return { oneOff: tidy(p.noteOneOff), madeToOrder: tidy(p.noteMadeToOrder), sale: tidy(p.noteSale) };
}

export { paragraphs, renderInline } from './text.ts';
