// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import react from '@astrojs/react';
import { cloudflareOutput } from './src/integrations/cloudflare-output.ts';
import { devApi } from './src/integrations/dev-api.ts';
import { iconsIntegration } from './src/integrations/icons.ts';
import { sitemapEntry } from './src/integrations/sitemap-entry.ts';

export const SITE = 'https://www.boldermade.ca';

// There is no adapter: `astro build` writes plain files, and everything that
// must run per request is a small Worker (worker/index.ts) that Wrangler
// bundles by itself. In `astro dev` the same Worker code is mounted in the dev
// server (src/integrations/dev-api.ts).
//
// React is here for one page only — the editor at /keystatic — and is loaded
// nowhere else.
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
      filter: (page) =>
        !page.includes('/cart') && !page.includes('/checkout/') && !page.includes('/keystatic') && !page.includes('/shop/preview/'),
      serialize: sitemapEntry,
    }),
    react(),
    devApi(),
  ],
  vite: {
    // The editor pulls in a few hundred modules. Naming it as an entry lets
    // Vite prepare them once at startup instead of reloading the page as it
    // discovers them.
    optimizeDeps: { entries: ['src/pages/**/*.astro', 'src/components/Editor.tsx', 'keystatic.config.ts'] },
  },
  build: { inlineStylesheets: 'auto' },
});
