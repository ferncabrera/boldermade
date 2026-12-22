import type { SitemapItem } from '@astrojs/sitemap';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * What the sitemap says about a page besides its address: the photos on it, and
 * when it last changed. Runs after the pages are built, and reads both from
 * what is really there: the page's own HTML, and the repository's history.
 */
export function sitemapEntry(item: SitemapItem) {
  const { pathname } = new URL(item.url);
  const html = readFileSync(join(process.cwd(), 'dist', pathname, 'index.html'), 'utf8');
  const files = madeFrom(pathname);
  return {
    ...item,
    lastmod: files && lastChanged([...files, SEARCH_MARKUP]),
    img: photosIn(html).map((src) => ({ url: new URL(src, item.url).href })),
  };
}

/**
 * The photos a page is about, at full size. A piece's gallery shows one and
 * keeps the others in `data-src` until they are clicked, where Google would not
 * find them. The thumbnails on those buttons are left out, and so are the cards
 * of other pieces: a piece's photos are listed under the page that sells it.
 */
export function photosIn(html: string): string[] {
  const own = html
    .slice(html.indexOf('<main'), html.indexOf('</main>'))
    .replace(/<article class="card[\s\S]*?<\/article>/g, '')
    .replace(/(<button [^>]*data-thumb[^>]*>)[\s\S]*?<\/button>/g, '$1');
  const sources = own.matchAll(/\s(?:data-)?src="(\/_astro\/[^"]+\.(?:webp|jpe?g|png|avif))"/g);
  return [...new Set([...sources].map((m) => m[1]!))];
}

/**
 * Titles, descriptions and structured data for every page. Google counts a
 * change to those as a change to the page.
 */
const SEARCH_MARKUP = 'src/lib/seo.ts';

const PAGES: Record<string, string[]> = {
  '/': ['content/pages/home.yaml', 'src/assets/home', 'content/products'],
  '/shop': ['content/pages/shop.yaml', 'content/collections', 'content/products'],
  '/custom-work': ['content/pages/customs.yaml', 'src/assets/customs'],
  '/about': ['content/pages/about.yaml', 'src/assets/about'],
  '/contact': ['content/pages/contact.yaml'],
  '/sizing': ['content/pages/sizing.mdoc'],
  '/policies/shipping': ['content/policies/shipping.mdoc', 'content/settings/shipping.yaml'],
};

/**
 * The files whose changes count as a change to a page; a folder stands for
 * everything in it. A page's design is not among them, because restyling a page
 * does not make it say anything new. A page missing here gets no date.
 */
function madeFrom(path: string): string[] | undefined {
  const name = path.slice(path.lastIndexOf('/') + 1);
  if (PAGES[path]) return PAGES[path];
  if (path.startsWith('/shop/p/')) return [`content/products/${name}.mdoc`, `src/assets/products/${name}`];
  if (path.startsWith('/shop/')) return [`content/collections/${name}.yaml`, 'content/products'];
  if (path.startsWith('/policies/')) return [`content/policies/${name}.mdoc`];
  return undefined;
}

/**
 * When any of these files last changed on this branch. `--first-parent` dates
 * work by the day it was merged, which is the day it went live, rather than the
 * day it was written.
 *
 * With no history to read (a shallow clone, or no git at all) there is no
 * date: Google stops trusting the dates of a site that gets them wrong.
 */
export function lastChanged(files: string[], cwd = process.cwd()): string | undefined {
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    if (git('rev-parse', '--is-shallow-repository') === 'true') return undefined;
    const date = git('log', '-1', '--first-parent', '--format=%cI', '--', ...files);
    return date ? new Date(date).toISOString() : undefined;
  } catch {
    return undefined;
  }
}
