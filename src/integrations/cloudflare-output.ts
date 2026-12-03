import type { AstroIntegration } from 'astro';
import { readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

/**
 * Shapes the built site for Cloudflare's static-asset hosting. Runs once, after
 * `astro build`, and writes into dist/:
 *
 * 1. `_redirects` from each product's `legacySlugs`. Redirects are DATA, not
 *    config: adding an old address in the content produces a 301 on the next
 *    build with no code change. Every Squarespace URL must land somewhere.
 *
 * 2. `robots.txt` and `_headers`, which differ between staging and production.
 *
 * 3. Nothing of the original photographs — see pruneUnreferencedImages.
 */
export function cloudflareOutput(): AstroIntegration {
  return {
    name: 'bolder:cloudflare-output',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const { getAllProducts } = await import('../lib/catalog.ts');
        const products = await getAllProducts();

        const lines: string[] = [
          '# Generated at build time — do not edit by hand.',
          '# Source: each product\'s legacySlugs in Keystatic.',
          '',
          '# Squarespace listed the home page at /home as well as /, which split',
          '# it into two indexed URLs. Collapse them.',
          '/home / 301',
          '',
          '# Squarespace published its sitemap at /sitemap.xml; anything that',
          '# remembered that path should find the new index.',
          '/sitemap.xml /sitemap-index.xml 301',
          '',
          '# Retired Squarespace product URLs -> readable slugs.',
        ];

        let count = 0;
        for (const p of products) {
          for (const legacy of p.legacySlugs) {
            if (!legacy) continue;
            const target = p.status === 'published' ? `/shop/p/${p.slug}` : '/shop';
            lines.push(`/shop/p/${legacy} ${target} 301`);
            count++;
          }
        }

        lines.push(
          '',
          '# The custom-payment listing was a price-editing shim, not a product.',
          '# Commissions now run through Stripe Payment Links (§7.5).',
          '/shop/p/sqtf2ekwh6wa01pzfryruvdsswlian /custom-work 301',
          ''
        );

        const outDir = fileURLToPath(dir);
        writeFileSync(join(outDir, '_redirects'), lines.join('\n'), 'utf8');
        logger.info(`wrote ${count + 3} redirects to _redirects`);

        // 2. robots.txt and _headers depend on the environment, so they are
        //    generated rather than hand-maintained. A staging build must be
        //    impossible to index even if someone forgets Cloudflare Access.
        const staging = process.env.NOINDEX === '1';

        writeFileSync(
          join(outDir, 'robots.txt'),
          staging
            ? ['# Staging build — not for indexing.', 'User-agent: *', 'Disallow: /', ''].join('\n')
            : [
                'User-agent: *',
                'Allow: /',
                'Disallow: /api/',
                'Disallow: /keystatic',
                'Disallow: /shop/preview/',
                'Disallow: /cart',
                '',
                'Sitemap: https://www.boldermade.ca/sitemap-index.xml',
                '',
              ].join('\n'),
          'utf8'
        );

        const headers = [
          '/*',
          '  X-Content-Type-Options: nosniff',
          '  Referrer-Policy: strict-origin-when-cross-origin',
          '  X-Frame-Options: DENY',
          ...(staging ? ['  X-Robots-Tag: noindex, nofollow'] : []),
          '',
          '# Everything under /_astro has a content hash in its name (resized',
          '# photos, CSS, JS, fonts), so it can be cached forever.',
          '/_astro/*',
          '  Cache-Control: public, max-age=31536000, immutable',
          '',
        ];
        writeFileSync(join(outDir, '_headers'), headers.join('\n'), 'utf8');
        logger.info(staging ? 'wrote robots.txt + _headers (STAGING: noindex)' : 'wrote robots.txt + _headers');

        // 3. Drop the original photographs from the output. Vite copies every
        //    file under src/assets into dist/_astro alongside the resized
        //    versions, but no page links to an original. Left in, they double
        //    the upload and publish full-size phone photos — location data and
        //    all — at guessable-once-seen URLs. Anything a page, stylesheet or
        //    script actually names is kept.
        const pruned = pruneUnreferencedImages(outDir);
        logger.info(`removed ${pruned.count} unused original photos (${(pruned.bytes / 1_048_576).toFixed(1)} MB)`);
      },
    },
  };
}

const IMAGE = /\.(jpe?g|png|webp|avif)$/i;

/**
 * Deletes images in dist/_astro that nothing a browser loads refers to.
 */
function pruneUnreferencedImages(outDir: string): { count: number; bytes: number } {
  const assetDir = join(outDir, '_astro');
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]
    );

  const documents = walk(outDir).filter((f) => /\.(html|css|js|xml|json|txt)$/.test(f));
  const referenced = new Set<string>();
  for (const file of documents) {
    for (const m of readFileSync(file, 'utf8').matchAll(/\/_astro\/([\w.~-]+)/g)) referenced.add(m[1]!);
  }

  let count = 0;
  let bytes = 0;
  for (const name of readdirSync(assetDir)) {
    if (!IMAGE.test(name) || referenced.has(name)) continue;
    const file = join(assetDir, name);
    bytes += statSync(file).size;
    unlinkSync(file);
    count++;
  }
  return { count, bytes };
}
