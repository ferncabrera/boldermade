import { beforeAll, describe as group, expect, it } from 'vitest';
import { accessToken, funnel, googleReports, search, searchDays, serviceAccount } from '../../worker/google.ts';

/**
 * The two Google reports on the editor's "Numbers & links" page. Google is
 * stood in for here; the real thing is checked on staging.
 */
const NOW = 1_800_000_000; // 2027-01-15
const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString());

let keys: CryptoKeyPair;
let keyFile: string;

beforeAll(async () => {
  keys = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify']
  )) as CryptoKeyPair;
  const pkcs8 = Buffer.from(await crypto.subtle.exportKey('pkcs8', keys.privateKey)).toString('base64');
  // As Google's key file has it: a PEM block with line breaks, inside JSON.
  const pem = `-----BEGIN PRIVATE KEY-----\n${pkcs8.replace(/(.{64})/g, '$1\n')}\n-----END PRIVATE KEY-----\n`;
  keyFile = JSON.stringify({ type: 'service_account', client_email: 'robot@example.iam.gserviceaccount.com', private_key: pem });
});

type Call = { url: string; auth: string | null; body: string };
/** A stand-in Google: answers by the start of the address, and remembers what it was asked. */
const google = (answers: Record<string, unknown | Response>, calls: Call[] = []) =>
  (async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), auth: new Headers(init?.headers).get('authorization'), body: String(init?.body ?? '') });
    const key = Object.keys(answers).find((k) => String(url).startsWith(k));
    const answer = key ? answers[key] : undefined;
    if (answer instanceof Response) return answer.clone();
    return answer === undefined ? new Response('not found', { status: 404 }) : new Response(JSON.stringify(answer));
  }) as typeof fetch;

const TOKEN = 'https://oauth2.googleapis.com/token';
const ANALYTICS = 'https://analyticsdata.googleapis.com/v1beta/properties/566244654:batchRunReports';
const SEARCH = 'https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Aboldermade.ca/searchAnalytics/query';

const analyticsAnswer = {
  reports: [
    { rows: [{ metricValues: [{ value: '412' }, { value: '530' }] }] },
    {
      rows: [
        { dimensionValues: [{ value: 'view_item' }], metricValues: [{ value: '260' }] },
        { dimensionValues: [{ value: 'add_to_cart' }], metricValues: [{ value: '14' }] },
        { dimensionValues: [{ value: 'purchase' }], metricValues: [{ value: '3' }] },
        // begin_checkout never happened: Google leaves the row out.
      ],
    },
  ],
};
const searchAnswer = (body: string) =>
  JSON.parse(body).dimensions
    ? { rows: [{ keys: ['bolder'], clicks: 3, impressions: 706, ctr: 0.004, position: 6.35 }, { keys: ['bolder ring'], clicks: 0, impressions: 14, ctr: 0, position: 8.07 }] }
    : { rows: [{ clicks: 4, impressions: 362, ctr: 0.011, position: 6.6412 }] };

group('signing in to Google as the site', () => {
  it('reads the key file, and refuses anything that is not one', () => {
    expect(serviceAccount(keyFile)?.client_email).toBe('robot@example.iam.gserviceaccount.com');
    for (const wrong of [undefined, '', 'not json', '{}', '{"client_email":"a@b"}', '"a string"']) {
      expect(serviceAccount(wrong), String(wrong)).toBeNull();
    }
  });

  it('sends a statement signed with the account’s key, asking to read and nothing more', async () => {
    const calls: Call[] = [];
    const token = await accessToken(serviceAccount(keyFile)!, NOW, google({ [TOKEN]: { access_token: 'ya29.token' } }, calls));
    expect(token).toBe('ya29.token');

    const sent = new URLSearchParams(calls[0]!.body);
    expect(sent.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
    const [header, claims, signature] = sent.get('assertion')!.split('.') as [string, string, string];
    expect(decode(header)).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(decode(claims)).toEqual({
      iss: 'robot@example.iam.gserviceaccount.com',
      scope: 'https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/webmasters.readonly',
      aud: TOKEN,
      iat: NOW,
      exp: NOW + 600,
    });
    // The signature is the account's: it verifies against the matching public key.
    const genuine = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      keys.publicKey,
      Buffer.from(signature, 'base64url'),
      new TextEncoder().encode(`${header}.${claims}`)
    );
    expect(genuine).toBe(true);
  });

  it('passes on Google’s own reason when it refuses', async () => {
    const refused = new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid JWT Signature.' }), { status: 400 });
    await expect(accessToken(serviceAccount(keyFile)!, NOW, google({ [TOKEN]: refused }))).rejects.toThrow('400: Invalid JWT Signature.');
  });
});

group('from looking to buying, out of Google Analytics', () => {
  it('visitors, and how many times each step happened; a step that never did is zero', async () => {
    const calls: Call[] = [];
    expect(await funnel('ya29.token', google({ [ANALYTICS]: analyticsAnswer }, calls))).toEqual({
      connected: true,
      visitors: 412,
      visits: 530,
      viewed: 260,
      carted: 14,
      checkouts: 0,
      purchases: 3,
    });
    expect(calls[0]!.auth).toBe('Bearer ya29.token');
    const asked = JSON.parse(calls[0]!.body);
    expect(asked.requests).toHaveLength(2);
    expect(asked.requests[0].dateRanges).toEqual([{ startDate: '30daysAgo', endDate: 'today' }]);
    expect(asked.requests[1].dimensionFilter.filter.inListFilter.values).toEqual(['view_item', 'add_to_cart', 'begin_checkout', 'purchase']);
  });

  it('a property with no data yet is all zeros, not an error', async () => {
    expect(await funnel('t', google({ [ANALYTICS]: { reports: [{}, {}] } }))).toMatchObject({ connected: true, visitors: 0, purchases: 0 });
  });

  it('a refusal is reported with Google’s reason, for whoever fixes it', async () => {
    const refused = new Response(
      JSON.stringify({ error: { code: 403, message: 'Google Analytics Data API has not been used in project 1 before or it is disabled.' } }),
      { status: 403 }
    );
    expect(await funnel('t', google({ [ANALYTICS]: refused }))).toEqual({
      connected: true,
      error: 'Google Analytics could not be read just now.',
      detail: '403: Google Analytics Data API has not been used in project 1 before or it is disabled.',
    });
  });
});

group('how the shop is found, out of Search Console', () => {
  it('asks about 28 days ending three days ago, when the figures have settled', () => {
    expect(searchDays(NOW)).toEqual({ from: '2026-12-16', to: '2027-01-12' });
  });

  it('times shown and clicked, the usual place, and the searches behind them', async () => {
    const calls: Call[] = [];
    const stand = (async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), auth: new Headers(init?.headers).get('authorization'), body: String(init?.body) });
      return new Response(JSON.stringify(searchAnswer(String(init?.body))));
    }) as typeof fetch;
    expect(await search('ya29.token', NOW, stand)).toEqual({
      connected: true,
      from: '2026-12-16',
      to: '2027-01-12',
      clicks: 4,
      shown: 362,
      position: 6.6,
      queries: [
        { query: 'bolder', clicks: 3, shown: 706 },
        { query: 'bolder ring', clicks: 0, shown: 14 },
      ],
    });
    expect(calls.every((c) => c.url === SEARCH && c.auth === 'Bearer ya29.token')).toBe(true);
  });

  it('a shop that never appeared has no place, rather than place zero', async () => {
    expect(await search('t', NOW, google({ [SEARCH]: {} }))).toMatchObject({ clicks: 0, shown: 0, position: null, queries: [] });
  });

  it('a refusal is reported with Google’s reason', async () => {
    const refused = new Response(JSON.stringify({ error: { message: "User does not have sufficient permission for site 'sc-domain:boldermade.ca'." } }), { status: 403 });
    expect(await search('t', NOW, google({ [SEARCH]: refused }))).toMatchObject({
      error: 'Search Console could not be read just now.',
      detail: "403: User does not have sufficient permission for site 'sc-domain:boldermade.ca'.",
    });
  });
});

group('both reports together', () => {
  it('neither is connected without a key', async () => {
    expect(await googleReports(undefined, NOW, google({}))).toEqual({ funnel: { connected: false }, search: { connected: false } });
  });

  it('a key Google will not take fails both, and says so once', async () => {
    const both = await googleReports('{"not":"a key"}', NOW, google({}));
    expect(both.funnel).toEqual({
      connected: true,
      error: 'Google did not accept the site’s key.',
      detail: 'GOOGLE_SERVICE_ACCOUNT is not a service account key file.',
    });
    expect(both.search).toEqual(both.funnel);
  });

  it('one report failing leaves the other standing', async () => {
    const both = await googleReports(
      keyFile,
      NOW,
      google({ [TOKEN]: { access_token: 't' }, [ANALYTICS]: analyticsAnswer, [SEARCH]: new Response('{}', { status: 500 }) })
    );
    expect(both.funnel).toMatchObject({ visitors: 412 });
    expect(both.search).toMatchObject({ error: 'Search Console could not be read just now.' });
  });
});
