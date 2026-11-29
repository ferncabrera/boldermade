/**
 * Which analytics this build carries. Build time only.
 *
 * Both are optional, both are public values (they end up in the page source),
 * and both are left out of any build that is not the real site: staging
 * traffic is not traffic. The privacy page reads the same two values, so what
 * it says about analytics is always what the pages actually do.
 *
 * A value of the wrong shape is left out too, with a warning in the build log.
 * It would put a tag in every page that counts nothing, while the privacy page
 * described it.
 */
const live = process.env.NOINDEX !== '1';

/** The token in Cloudflare's snippet, `data-cf-beacon='{"token": "…"}'`: 32 letters and digits. */
export function isCloudflareToken(value: string): boolean {
  return /^[0-9a-f]{32}$/.test(value);
}

/** A GA4 measurement ID, `G-…`. Not the `GTM-…` ID of a Tag Manager container. */
export function isGaMeasurementId(value: string): boolean {
  return /^G-[A-Z0-9]{4,20}$/.test(value);
}

const configuredCloudflare = (import.meta.env.PUBLIC_CF_ANALYTICS_TOKEN ?? '').trim();
const validCloudflare = isCloudflareToken(configuredCloudflare);
if (configuredCloudflare && !validCloudflare) {
  // Pasting the whole snippet is the easy mistake (made 29 November).
  const snippet = configuredCloudflare.includes('data-cf-beacon');
  console.warn(
    '[bolder] PUBLIC_CF_ANALYTICS_TOKEN is not a Cloudflare Web Analytics token (32 letters and digits)' +
      (snippet ? ': it holds Cloudflare’s whole snippet. Set it to just the token inside data-cf-beacon.' : '.') +
      ' Cloudflare Web Analytics is left out of this build.'
  );
}

/** Cloudflare Web Analytics: visits, pages, referrers, countries. No cookies. */
export const CLOUDFLARE_TOKEN: string | undefined = live && validCloudflare ? configuredCloudflare : undefined;

const configuredGa = (import.meta.env.PUBLIC_GA_MEASUREMENT_ID ?? '').trim();
const validGa = isGaMeasurementId(configuredGa);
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
