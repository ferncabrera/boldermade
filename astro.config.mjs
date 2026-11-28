// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import sitemap from '@astrojs/sitemap';
import react from '@astrojs/react';
import keystatic from '@keystatic/astro';
import { redirectsIntegration } from './src/integrations/redirects.ts';
import { iconsIntegration } from './src/integrations/icons.ts';

export const SITE = 'https://www.boldermade.ca';

export default defineConfig({
  site: SITE,
  // Static by default. Only /keystatic/* and /api/* opt out via `prerender = false`,
  // so the storefront ships as plain prerendered HTML with no framework runtime.
  output: 'static',
  // Squarespace served /shop, /about, /custom-work with no trailing slash, and
  // those are the URLs Google has indexed. Keep that shape exactly: canonicals,
  // sitemap entries and internal links all agree on it. The serving layer is
  // told the same thing via `html_handling` in wrangler.toml — without that,
  // Workers Static Assets answers every canonical URL with a 307.
  trailingSlash: 'never',
  // 'compile' resizes photos with sharp during the build and ships plain files.
  // Nothing is transformed at request time, so the Worker never touches an image.
  adapter: cloudflare({ imageService: 'compile' }),
  integrations: [
    iconsIntegration(),
    redirectsIntegration(),
    // React and Keystatic are ADMIN ONLY. Both routes below are
    // `prerender = false`, so no React reaches a customer-facing page.
    react(),
    keystatic(),
    sitemap({
      filter: (page) =>
        !page.includes('/keystatic') &&
        !page.includes('/cart') &&
        !page.includes('/checkout/'),
      serialize: (item) => ({ ...item, lastmod: item.lastmod ?? new Date().toISOString() }),
    }),
  ],
  build: { inlineStylesheets: 'auto' },
});
