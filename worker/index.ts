/**
 * The whole server side of the shop.
 *
 * The site itself is static files; Cloudflare serves those directly and this
 * code never runs for them. It runs only for the three things a static file
 * cannot do (see `run_worker_first` in wrangler.toml):
 *
 *   POST /api/checkout   turn a cart into a Stripe Checkout page
 *   POST /api/webhook    Stripe telling us an order was paid
 *   POST /api/contact    the custom-request and message forms
 *   /api/keystatic/*     signing the editor in with GitHub
 *   GET /api/admin/overview   the shop's numbers, for whoever may edit it
 *   GET /api/admin/build      whether a preview shows the latest Save
 *   GET /api/admin/publish    whether the shop shows the latest Save, and if not why
 *   /shop/preview/*      a piece's listing, draft or not, for the editor only
 *   /keystatic/*         the editor's page, whatever address under it is asked for
 *
 * And every ten minutes, on the live shop, it checks the shop is showing the
 * newest save, and emails Fern when it has not for half an hour (watch.ts).
 *
 * Written against the plain Workers API — no framework — so there is nothing
 * to upgrade here but Stripe's SDK.
 */
import { overview } from './admin.ts';
import { checkout } from './checkout.ts';
import { contact } from './contact.ts';
import { editorApi, editorPage } from './editor.ts';
import type { Env } from './env.ts';
import { isCrossSite, json } from './http.ts';
import { buildStatus, previewPage } from './preview.ts';
import { publishRoute } from './publish.ts';
import { watchPublishing } from './watch.ts';
import { webhook } from './webhook.ts';

type Handler = (request: Request, env: Env) => Promise<Response>;

interface Route {
  handler: Handler;
  /** Called by browsers on this site only. The webhook is called by Stripe. */
  sameSiteOnly: boolean;
}

// Not exported: Cloudflare treats every named export of this file as another
// entry point into the Worker.
const ROUTES: Record<string, Route> = {
  '/api/checkout': { handler: checkout, sameSiteOnly: true },
  '/api/contact': { handler: contact, sameSiteOnly: true },
  '/api/webhook': { handler: webhook, sameSiteOnly: false },
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/keystatic/')) return editorApi(request, env);
    if (pathname.startsWith('/keystatic/')) return editorPage(request, env);
    const editorOnly =
      pathname === '/api/admin/overview'
        ? overview
        : pathname === '/api/admin/build'
          ? buildStatus
          : pathname === '/api/admin/publish'
            ? publishRoute
            : pathname.startsWith('/shop/preview/')
              ? previewPage
              : null;
    if (editorOnly) {
      try {
        return await editorOnly(request, env);
      } catch (err) {
        console.error(`${pathname} failed`, err);
        return json({ error: 'Something went wrong. Please try again.' }, 500);
      }
    }

    const route = ROUTES[pathname];

    if (!route) {
      // Not ours. Under /api/ that is a mistake; anything else is a page.
      return pathname.startsWith('/api/') ? json({ error: 'Not found.' }, 404) : env.ASSETS.fetch(request);
    }
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { allow: 'POST' } });
    }
    if (route.sameSiteOnly && isCrossSite(request)) {
      return json({ error: 'Cross-site requests are not accepted.' }, 403);
    }

    try {
      return await route.handler(request, env);
    } catch (err) {
      console.error(`${pathname} failed`, err);
      return json({ error: 'Something went wrong. Please try again.' }, 500);
    }
  },

  /** The cron in wrangler.toml: is the shop showing the newest save? */
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(promise: Promise<unknown>): void }): Promise<void> {
    ctx.waitUntil(
      watchPublishing(env)
        .then((outcome) => console.log(`publish watch: ${outcome}`))
        .catch((err: unknown) => console.error('publish watch failed', err))
    );
  },
};
