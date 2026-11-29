import { describe as group, expect, it } from 'vitest';
import { isCloudflareToken, isGaMeasurementId } from '../../src/lib/analytics-config.ts';

/**
 * The two analytics values are repository variables, copied by hand from two
 * dashboards. A value of the wrong shape is left out of the build: it would
 * put a tag on every page that counts nothing.
 */
group('which analytics values a build accepts', () => {
  it('Cloudflare: the token alone, not the snippet it comes in', () => {
    expect(isCloudflareToken('778dac1f008b438e8289266813893198')).toBe(true);

    // What was pasted on 29 November: the whole snippet from Cloudflare's page.
    const snippet =
      `<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' ` +
      `data-cf-beacon='{"token": "778dac1f008b438e8289266813893198"}'></script><!-- End Cloudflare Web Analytics -->`;
    expect(isCloudflareToken(snippet)).toBe(false);

    for (const wrong of [
      '',
      '{"token": "778dac1f008b438e8289266813893198"}',
      '778dac1f008b438e828926681389319', // one character short
      'G-CDE6B2Z2N4',
    ]) {
      expect(isCloudflareToken(wrong), wrong).toBe(false);
    }
  });

  it('Google: the G- measurement ID, not the GTM- container or the snippet', () => {
    expect(isGaMeasurementId('G-CDE6B2Z2N4')).toBe(true);
    for (const wrong of [
      '',
      'GTM-MXGXG9K3',
      'g-cde6b2z2n4',
      'UA-12345-1',
      '<script async src="https://www.googletagmanager.com/gtag/js?id=G-CDE6B2Z2N4"></script>',
    ]) {
      expect(isGaMeasurementId(wrong), wrong).toBe(false);
    }
  });
});
