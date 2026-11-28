/** A JSON response that is never cached: every answer here is about one visitor. */
export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

/**
 * True when a browser sent this request from another site.
 *
 * Browsers attach `Origin` to cross-site POSTs. A form on someone else's page
 * could otherwise post to the contact endpoint from every visitor's address,
 * walking straight past the per-visitor rate limit. Requests with no `Origin`
 * at all (curl, Stripe, server-to-server) are not browsers and are let through
 * to be judged on their own terms.
 */
export function isCrossSite(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).host !== new URL(request.url).host;
  } catch {
    return true;
  }
}
