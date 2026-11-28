// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import react from '@astrojs/react';
import keystatic from '@keystatic/astro';
import { cloudflareOutput } from './src/integrations/cloudflare-output.ts';
import { devApi } from './src/integrations/dev-api.ts';
import { iconsIntegration } from './src/integrations/icons.ts';

export const SITE = 'https://www.boldermade.ca';

// The editor and its React runtime exist only in `astro dev`. The built site
// has no server-rendered routes at all, which is why it needs no adapter:
// `astro build` writes plain files, and the three API endpoints are a separate
// small Worker (worker/index.ts) that Wrangler bundles by itself.
const dev = process.argv.includes('dev');

export default defineConfig({
  site: SITE,
  output: 'static',
  // Squarespace served /shop, /about, /custom-work with no trailing slash, and
  // those are the URLs Google has indexed. Keep that shape exactly: canonicals,
  // sitemap entries and internal links all agree on it. The serving layer is
  // told the same thing via `html_handling` in wrangler.toml.
  trailingSlash: 'never',
  // Astro 7 changed the default to a JSX-like mode that can drop the space
  // between two inline elements. Keep the behaviour the pages were checked with.
  compressHTML: true,
  integrations: [
    iconsIntegration(),
    cloudflareOutput(),
    sitemap({
      filter: (page) => !page.includes('/cart') && !page.includes('/checkout/'),
      serialize: (item) => ({ ...item, lastmod: item.lastmod ?? new Date().toISOString() }),
    }),
    ...(dev ? [react(), keystatic(), devApi()] : []),
  ],
  build: { inlineStylesheets: 'auto' },
});
