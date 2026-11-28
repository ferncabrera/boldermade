/**
 * Which analytics this build carries. Build time only.
 *
 * Both are optional, both are public values (they end up in the page source),
 * and both are left out of any build that is not the real site: staging
 * traffic is not traffic. The privacy page reads the same two values, so what
 * it says about analytics is always what the pages actually do.
 */
const live = process.env.NOINDEX !== '1';

/** Cloudflare Web Analytics: visits, pages, referrers, countries. No cookies. */
export const CLOUDFLARE_TOKEN: string | undefined = (live && import.meta.env.PUBLIC_CF_ANALYTICS_TOKEN) || undefined;

const configuredGa = (import.meta.env.PUBLIC_GA_MEASUREMENT_ID ?? '').trim();
const validGa = /^G-[A-Z0-9]{4,20}$/.test(configuredGa);
if (configuredGa && !validGa) {
  console.warn(
    `[bolder] PUBLIC_GA_MEASUREMENT_ID is "${configuredGa}", which is not a GA4 measurement ID (G-XXXXXXXXXX). Google Analytics is left out of this build.`
  );
}

/** Google Analytics 4: the above, plus the path from viewing a piece to buying it. Sets cookies. */
export const GA_MEASUREMENT_ID: string | undefined = live && validGa ? configuredGa : undefined;

/**
 * Where an analytics cookie needs a yes first: the EU and the rest of the EEA,
 * the United Kingdom, Switzerland, and Quebec. The site has no cookie banner,
 * so for visitors there the answer stays "no": Google Analytics runs without
 * cookies and cannot tell a returning visitor from a new one.
 *
 * To count those visitors properly, add a consent banner; do not shorten this
 * list without one.
 */
export const CONSENT_FIRST_REGIONS = [
  // European Union
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE',
  'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
  // rest of the EEA, the UK, Switzerland
  'IS', 'LI', 'NO', 'GB', 'CH',
  // Quebec (Law 25)
  'CA-QC',
];
