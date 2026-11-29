/**
 * The two things the editor at /keystatic needs from a server.
 *
 * 1. Its page. The editor is a single-page app: /keystatic/branch/main/… and
 *    every other address under it are the same static page, routed in the
 *    browser. `editorPage` answers them all with it.
 *
 * 2. Signing in. The editor talks to GitHub directly from the browser, but
 *    exchanging GitHub's sign-in code for a token needs a secret, so that one
 *    exchange (and refreshing the token, and signing out) happens here.
 *    Keystatic ships that handler for exactly this purpose; this file only
 *    adapts it to a Worker.
 *
 * Who can change the shop is decided by GitHub: only an account with write
 * access to the repository can save anything. This code grants nothing itself,
 * and it never reads or writes a file — on the deployed site there is no
 * equivalent of the file API the editor uses in `npm run dev`.
 */
import { makeGenericAPIRouteHandler } from '@keystatic/core/api/generic';
import type { Env } from './env.ts';
import { json } from './http.ts';

type Handler = ReturnType<typeof makeGenericAPIRouteHandler>;
type KeystaticConfig = Parameters<typeof makeGenericAPIRouteHandler>[0]['config'];

/**
 * The handler asks the content model one question: is the content on GitHub?
 * Answering it here keeps the real model — every field of every form, and the
 * editor's interface with it — out of the Worker. Which repository is saved to
 * is the editor's business (keystatic.config.ts), not this code's.
 */
const ON_GITHUB = { storage: { kind: 'github' } } as unknown as KeystaticConfig;

/** The session cookie is encrypted with a key derived from KEYSTATIC_SECRET. */
const MIN_SECRET_LENGTH = 32;

export async function editorPage(request: Request, env: Env): Promise<Response> {
  return env.ASSETS.fetch(new Request(new URL('/keystatic', request.url), { headers: request.headers }));
}

export async function editorApi(request: Request, env: Env): Promise<Response> {
  const { KEYSTATIC_GITHUB_CLIENT_ID: clientId, KEYSTATIC_GITHUB_CLIENT_SECRET: clientSecret, KEYSTATIC_SECRET: secret } = env;
  if (!clientId || !clientSecret || !secret) {
    return json({ error: 'The editor’s sign-in is not set up yet.' }, 503);
  }
  // Keystatic refuses a shorter key, but only after GitHub has sent the visitor
  // back, where it would surface as an unexplained failure. Say it up front.
  if (secret.length < MIN_SECRET_LENGTH) {
    return json({ error: `The editor’s sign-in is set up wrongly: KEYSTATIC_SECRET must be at least ${MIN_SECRET_LENGTH} characters.` }, 503);
  }

  let result: Awaited<ReturnType<Handler>>;
  try {
    result = await makeGenericAPIRouteHandler({ clientId, clientSecret, secret, config: ON_GITHUB })(request);
  } catch (err) {
    // An address that does not decode, or GitHub not answering. Only the kind
    // of error is logged: the request to GitHub has the app's secret in it.
    if (err instanceof URIError) return json({ error: 'Not found.' }, 404);
    console.error(`${new URL(request.url).pathname} failed: ${err instanceof Error ? err.name : 'unknown error'}`);
    return json({ error: 'Signing in did not work. Please try again.' }, 502);
  }

  // Keystatic returns headers as pairs or as a plain object; cookies come as
  // several Set-Cookie pairs, which is why they are appended one by one.
  const headers = new Headers();
  const pairs = Array.isArray(result.headers) ? result.headers : Object.entries(result.headers ?? {});
  for (const [name, value] of pairs) headers.append(name, value as string);
  // Sign-in answers carry tokens in cookies. Nothing between here and the
  // browser should keep a copy.
  headers.set('cache-control', 'no-store');

  return new Response(result.body as BodyInit | null, { status: result.status ?? 200, headers });
}
