/**
 * Squarespace -> repo sync. Until cutover, Squarespace is where Samantha
 * actually runs the shop, so the repo has to be able to catch up with it.
 *
 *   npm run sync            report what differs; change nothing
 *   npm run sync -- --write apply it: content files + photos
 *
 * Source of truth is the live site's public JSON (`/shop?format=json`), not a
 * CSV export: it is current, it includes sale state and stock, and it can be
 * re-run minutes before cutover. Products that are no longer public are kept
 * as drafts so their old URLs still redirect somewhere sensible.
 *
 * Squarespace owns:  title, price, sale, stock, description, photos, collections
 * The repo owns:     alt text, materials, stone, care, lead time, SEO fields
 * A sync never overwrites what the repo owns.
 *
 * Safety rules carried over from the original importer:
 *   - a sale price applies only while Squarespace has "on sale" switched on
 *   - a sale price under 10% of list is refused outright (the $2.30 leap ring)
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml, stringify as toYaml } from 'yaml';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://www.boldermade.ca';
const CONTENT = join(ROOT, 'content/products');
const COLLECTIONS = join(ROOT, 'content/collections');
const ASSETS = join(ROOT, 'src/assets/products');
const LEDGER = join(ROOT, 'data/squarespace-assets.json');
const LEGACY_CSV = join(ROOT, 'data/squarespace-products-export-2026-09-13.csv');
const ALT_BASES = join(ROOT, 'data/alt-text.json');

const WRITE = process.argv.includes('--write');
const FULL_RES = '?format=2500w';
const IMPLAUSIBLE_SALE_RATIO = 0.1;

/* ------------------------------------------------------------------------- */

interface Variant { size: string; price: number; salePrice?: number; stock: string }
interface Photo { source: string; image: string; alt: string }
interface Piece {
  slug: string;
  title: string;
  status: 'published' | 'draft';
  collections: string[];
  images: Photo[];
  sizing: 'fixed' | 'any' | 'variants' | 'adjustable';
  fixedSize: string;
  sizeRange: string;
  variants: Variant[];
  leadTime: string;
  materials: string[];
  stone: string;
  care: string;
  seoTitle: string;
  seoDescription: string;
  legacySlugs: string[];
  description: string;
}

const problems: string[] = [];
const notes: string[] = [];

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.json();
}

/** Squarespace's rich-text HTML is narrow; this covers what it emits. */
function htmlToMarkdown(html: string): string {
  if (!html?.trim()) return '';
  let s = html;
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/p>\s*<p[^>]*>/gi, '\n\n');
  s = s.replace(/<\/?p[^>]*>/gi, '\n\n');
  s = s.replace(/<(strong|b)>(.*?)<\/\1>/gis, '**$2**');
  s = s.replace(/<(em|i)>(.*?)<\/\1>/gis, '_$2_');
  s = s.replace(/<a[^>]+href="([^"]*)"[^>]*>(.*?)<\/a>/gis, '[$2]($1)');
  s = s.replace(/<li[^>]*>(.*?)<\/li>/gis, '- $1\n');
  s = s.replace(/<[^>]+>/g, '');
  s = s
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, "'");
  // A leading "*" is a footnote marker in her copy, not a Markdown list.
  s = s.split('\n').map((line) => line.replace(/^\s*\*(?=\S)/, '\\*')).join('\n');
  return s.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

const cleanTitle = (title: string) =>
  title.replace(/^one of a kind\s*\|\s*/i, '').replace(/\s*\|\s*MADE TO ORDER\*?/i, '').trim();

function slugify(title: string): string {
  return cleanTitle(title)
    .toLowerCase()
    .replace(/\*/g, '')
    .replace(/\./g, '-')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Squarespace's auto-generated ids: 30 random characters, or product-N-xxxxx-… */
const isGeneratedId = (id: string) => /^[a-z0-9]{24,}$/.test(id) || /^product-\d+(-[a-z0-9]{5})+$/.test(id);

function guardedSale(title: string, price: number, sale: number, onSale: boolean): number | undefined {
  if (!onSale || sale <= 0 || sale >= price) return undefined;
  if (sale < price * IMPLAUSIBLE_SALE_RATIO) {
    problems.push(`${title}: sale price $${sale / 100} is under 10% of $${price / 100} — refused`);
    return undefined;
  }
  return sale;
}

function inferSizing(title: string, description: string, variants: Variant[], sizeAttr: string) {
  if (/adjustable/i.test(title)) {
    return { sizing: 'adjustable' as const, fixedSize: '', sizeRange: title.match(/sz\s+([\d.]+\s*-\s*[\d.]+)/i)?.[1] ?? '' };
  }
  if (variants.length > 1) return { sizing: 'variants' as const, fixedSize: '', sizeRange: '' };
  if (/made to order/i.test(title)) return { sizing: 'any' as const, fixedSize: '', sizeRange: '' };
  const fromTitle = title.match(/sz\s+([\d.]+)/i)?.[1];
  const fromCopy = description.match(/^\s*size\s+([\d.]+)/i)?.[1];
  return { sizing: 'fixed' as const, fixedSize: fromTitle ?? (sizeAttr || fromCopy || ''), sizeRange: '' };
}

/* ---- existing repo state -------------------------------------------------- */

function readExisting(): Map<string, { data: any; body: string }> {
  const out = new Map<string, { data: any; body: string }>();
  if (!existsSync(CONTENT)) return out;
  for (const file of readdirSync(CONTENT).filter((f) => f.endsWith('.mdoc'))) {
    const text = readFileSync(join(CONTENT, file), 'utf8');
    const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
    if (!m) continue;
    out.set(file.replace(/\.mdoc$/, ''), { data: parseYaml(m[1]!) ?? {}, body: m[2]!.trim() });
  }
  return out;
}

const existing = readExisting();
const ledger: Record<string, string> = existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, 'utf8')) : {};
const altBases: Record<string, string> = existsSync(ALT_BASES) ? JSON.parse(readFileSync(ALT_BASES, 'utf8')) : {};

/** Alt text already in the repo, addressed by the Squarespace photo it describes. */
const altBySource = new Map<string, string>();
for (const { data } of existing.values()) {
  for (const img of data.images ?? []) {
    const source = img.image ? ledger[String(img.image).replace(/^\//, '')] : undefined;
    if (source && img.alt) altBySource.set(source, img.alt);
  }
}

const slugByLegacyId = new Map<string, string>();
for (const [slug, { data }] of existing) {
  slugByLegacyId.set(slug, slug);
  for (const legacy of data.legacySlugs ?? []) slugByLegacyId.set(legacy, slug);
}

function resolveSlug(urlId: string, title: string): { slug: string; legacy: string[] } {
  const known = slugByLegacyId.get(urlId);
  if (known) return { slug: known, legacy: known === urlId ? [] : [urlId] };
  // A hand-written Squarespace URL is kept exactly: no redirect needed at all.
  if (!isGeneratedId(urlId)) return { slug: urlId, legacy: [] };
  return { slug: slugify(title), legacy: [urlId] };
}

function buildPhotos(slug: string, title: string, sources: string[]): Photo[] {
  const base = altBases[slug] ?? cleanTitle(title);
  return sources.map((raw, i) => {
    const source = raw.split('?')[0]!;
    return {
      source,
      image: '', // decided at download time, when the real file type is known
      alt: altBySource.get(source) ?? (i === 0 ? base : `${base}, alternate view`),
    };
  });
}

/* ---- live catalogue ------------------------------------------------------- */

async function liveProducts(): Promise<{ pieces: Piece[]; collections: Map<string, string> }> {
  const pieces: Piece[] = [];
  const collections = new Map<string, string>(); // slug -> display name
  const categoryById = new Map<string, string>();

  let url: string | null = `${SITE}/shop?format=json`;
  while (url) {
    const page: any = await getJson(url);
    for (const cat of page.nestedCategories?.categories ?? []) {
      categoryById.set(cat.id, cat.shortSlug);
      collections.set(cat.shortSlug, cat.displayName);
    }
    for (const item of page.items ?? []) {
      const title: string = item.title;
      const description = htmlToMarkdown(item.body || item.excerpt || '');
      const raw: any[] = item.structuredContent?.variants ?? [];
      const variants: Variant[] = raw.map((v) => ({
        size: String(v.attributes?.Size ?? ''),
        price: v.price,
        salePrice: guardedSale(title, v.price, v.salePrice, Boolean(v.onSale)),
        stock: v.unlimited ? 'unlimited' : String(v.qtyInStock ?? 0),
      }));
      if (!variants.length) { problems.push(`${title}: no price found`); continue; }

      const sizeAttr = variants.length === 1 ? variants[0]!.size : '';
      const sizing = inferSizing(title, description, variants, sizeAttr);
      const { slug, legacy } = resolveSlug(item.urlId, title);

      pieces.push({
        slug, title,
        status: 'published',
        collections: (item.categoryIds ?? []).map((id: string) => categoryById.get(id)).filter(Boolean),
        images: buildPhotos(slug, title, (item.items ?? []).map((i: any) => i.assetUrl)),
        ...sizing,
        variants: sizing.sizing === 'variants' ? variants : variants.slice(0, 1).map((v) => ({ ...v, size: '' })),
        leadTime: '', materials: [], stone: '', care: '', seoTitle: '', seoDescription: '',
        legacySlugs: legacy,
        description,
      });
    }
    url = page.pagination?.nextPage ? `${SITE}${page.pagination.nextPageUrl}&format=json` : null;
  }
  return { pieces, collections };
}

/* ---- pieces that are no longer public ------------------------------------ */

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [header, ...body] = rows;
  return body.filter((r) => r.some((v) => v.trim()))
    .map((r) => Object.fromEntries(header!.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

const toCents = (dollars: string) => {
  const [whole, frac = ''] = dollars.trim().split('.');
  return Number(`${whole}${(frac + '00').slice(0, 2)}`) || 0;
};

/** The September export still holds five pieces Squarespace no longer shows. */
function retiredPieces(liveSlugs: Set<string>): Piece[] {
  if (!existsSync(LEGACY_CSV)) return [];
  const out: Piece[] = [];
  let current: Piece | null = null;
  for (const r of parseCsv(readFileSync(LEGACY_CSV, 'utf8'))) {
    const isParent = Boolean(r['Product ID [Non Editable]']);
    const price = toCents(r['Price'] ?? '0');
    const variant: Variant = {
      size: r['Option Value 1'] ?? '',
      price,
      salePrice: guardedSale(r['Title'] || current?.title || '', price, toCents(r['Sale Price'] ?? '0'), /yes/i.test(r['On Sale'] ?? '')),
      stock: /unlimited/i.test(r['Stock'] ?? '') ? 'unlimited' : String(parseInt(r['Stock'] || '0', 10)),
    };
    if (isParent) {
      const title = r['Title']!;
      const { slug, legacy } = resolveSlug(r['Product URL']!, title);
      if (liveSlugs.has(slug)) { current = null; continue; }
      const description = htmlToMarkdown(r['Description'] ?? '');
      current = {
        slug, title, status: 'draft', collections: [],
        images: buildPhotos(slug, title, (r['Hosted Image URLs'] ?? '').split(/\s+/).filter(Boolean)),
        ...inferSizing(title, description, [variant], ''),
        variants: [variant],
        leadTime: '', materials: [], stone: '', care: '', seoTitle: '', seoDescription: '',
        legacySlugs: legacy, description,
      };
      out.push(current);
    } else if (current && r['Variant ID [Non Editable]']) {
      current.variants.push(variant);
    }
  }
  for (const p of out) {
    if (p.variants.length > 1) p.sizing = 'variants';
    else p.variants = p.variants.map((v) => ({ ...v, size: '' }));
  }
  return out;
}

/* ---- photos --------------------------------------------------------------- */

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

async function ensurePhoto(slug: string, index: number, photo: Photo): Promise<void> {
  const dir = join(ASSETS, slug, 'images', String(index));
  // Keystatic's own layout: <directory>/<slug>/images/<n>/image.<ext>
  const known = existsSync(dir) ? readdirSync(dir).find((f) => f.startsWith('image.')) : undefined;
  const rel = (file: string) => `src/assets/products/${slug}/images/${index}/${file}`;

  if (known && ledger[rel(known)] === photo.source) { photo.image = `/${rel(known)}`; return; }
  if (!WRITE) { photo.image = `/${rel(known ?? 'image.jpg')}`; return; }

  const res = await fetch(photo.source + FULL_RES);
  if (!res.ok) throw new Error(`${res.status} fetching ${photo.source}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.byteLength < 1024) throw new Error(`suspiciously small photo (${bytes.byteLength}B): ${photo.source}`);
  const ext = EXT[(res.headers.get('content-type') ?? '').split(';')[0]!] ?? 'jpg';

  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `image.${ext}`), bytes);
  ledger[rel(`image.${ext}`)] = photo.source;
  photo.image = `/${rel(`image.${ext}`)}`;
}

/* ---- writing -------------------------------------------------------------- */

function mergeRepoOwnedFields(piece: Piece): Piece {
  const prior = existing.get(piece.slug)?.data;
  if (!prior) return piece;
  return {
    ...piece,
    leadTime: prior.leadTime || '',
    materials: prior.materials ?? [],
    stone: prior.stone || '',
    care: typeof prior.care === 'string' ? prior.care : '',
    seoTitle: prior.seoTitle || '',
    seoDescription: prior.seoDescription || '',
    legacySlugs: [...new Set([...(prior.legacySlugs ?? []), ...piece.legacySlugs])],
  };
}

function serialise(p: Piece): string {
  const front = {
    title: p.title,
    status: p.status,
    collections: p.collections,
    images: p.images.map((i) => ({ image: i.image, alt: i.alt })),
    sizing: p.sizing,
    fixedSize: p.fixedSize,
    sizeRange: p.sizeRange,
    variants: p.variants.map((v) => ({
      size: v.size,
      price: v.price,
      ...(v.salePrice !== undefined ? { salePrice: v.salePrice } : {}),
      stock: v.stock,
    })),
    leadTime: p.leadTime,
    materials: p.materials,
    stone: p.stone,
    care: p.care,
    seoTitle: p.seoTitle,
    seoDescription: p.seoDescription,
    legacySlugs: p.legacySlugs,
  };
  return `---\n${toYaml(front, { lineWidth: 0 })}---\n\n${p.description}\n`;
}

const money = (c?: number) => (c === undefined ? '—' : `$${c / 100}`);

function describeChange(p: Piece): string[] {
  const prior = existing.get(p.slug)?.data;
  if (!prior) return [`NEW   ${p.status === 'draft' ? '(draft) ' : ''}${p.title}`];
  const out: string[] = [];
  const before = (prior.variants ?? [])[0] ?? {};
  const after = p.variants[0]!;
  if (before.price !== after.price) out.push(`price ${money(before.price)} -> ${money(after.price)}`);
  if ((before.salePrice ?? undefined) !== after.salePrice) out.push(`sale ${money(before.salePrice ?? undefined)} -> ${money(after.salePrice)}`);
  if (String(before.stock) !== after.stock) out.push(`stock ${before.stock} -> ${after.stock}`);
  if (prior.status !== p.status) out.push(`status ${prior.status} -> ${p.status}`);
  if ((prior.images ?? []).length !== p.images.length) out.push(`photos ${(prior.images ?? []).length} -> ${p.images.length}`);
  if ((prior.variants ?? []).length !== p.variants.length) out.push(`sizes ${(prior.variants ?? []).length} -> ${p.variants.length}`);
  return out.length ? [`CHANGE ${p.title}: ${out.join(', ')}`] : [];
}

/* ---- main ----------------------------------------------------------------- */

const { pieces: live, collections } = await liveProducts();
const retired = retiredPieces(new Set(live.map((p) => p.slug)));
const all = [...live, ...retired].map(mergeRepoOwnedFields);

const seen = new Set<string>();
for (const p of all) {
  if (seen.has(p.slug)) problems.push(`two pieces resolve to the slug "${p.slug}"`);
  seen.add(p.slug);
}

if (problems.length) {
  console.error('\nSYNC STOPPED:\n' + problems.map((p) => `  ✗ ${p}`).join('\n') + '\n');
  process.exit(1);
}

const changes = all.flatMap(describeChange);
for (const slug of existing.keys()) if (!seen.has(slug)) notes.push(`"${slug}" is in the repo but not on Squarespace or in the old export — left untouched`);

let photoCount = 0;
for (const p of all) {
  for (const [i, photo] of p.images.entries()) { await ensurePhoto(p.slug, i, photo); photoCount++; }
  if (WRITE) {
    // Drop photo folders beyond the current count (a photo was removed upstream).
    const dir = join(ASSETS, p.slug, 'images');
    if (existsSync(dir)) {
      for (const n of readdirSync(dir)) {
        if (Number(n) >= p.images.length) {
          for (const f of readdirSync(join(dir, n))) delete ledger[`src/assets/products/${p.slug}/images/${n}/${f}`];
          rmSync(join(dir, n), { recursive: true, force: true });
        }
      }
    }
  }
}

if (WRITE) {
  mkdirSync(CONTENT, { recursive: true });
  for (const p of all) writeFileSync(join(CONTENT, `${p.slug}.mdoc`), serialise(p), 'utf8');

  mkdirSync(COLLECTIONS, { recursive: true });
  for (const [slug, title] of collections) {
    const file = join(COLLECTIONS, `${slug}.yaml`);
    if (!existsSync(file)) writeFileSync(file, toYaml({ title, description: '', seoTitle: '', seoDescription: '' }), 'utf8');
  }
  mkdirSync(dirname(LEDGER), { recursive: true });
  writeFileSync(LEDGER, JSON.stringify(Object.fromEntries(Object.entries(ledger).sort()), null, 2) + '\n');
}

console.log(`\nSquarespace: ${live.length} public pieces, ${collections.size} collection(s). Retired (kept as drafts): ${retired.length}.`);
console.log(`Photos: ${photoCount}.\n`);
console.log(changes.length ? changes.map((c) => `  ${c}`).join('\n') : '  Repo already matches Squarespace.');
if (notes.length) console.log('\n' + notes.map((n) => `  note: ${n}`).join('\n'));
console.log(WRITE ? '\nWritten.\n' : '\nNothing written. Re-run with --write to apply.\n');
