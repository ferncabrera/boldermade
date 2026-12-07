/**
 * What Cloudflare hands this Worker: bindings from wrangler.toml and secrets
 * set with `wrangler secret put`.
 *
 * The three binding shapes are written out by hand. They are tiny, and a types
 * package for them would redefine `Request` and `Response` for the whole
 * project, which also has browser code.
 *
 * Every secret is optional on purpose: each feature answers "not configured"
 * when its key is missing, so the site runs — and can be tested — without any.
 */
export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete?(key: string): Promise<void>;
}

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  /** The built site. Only used for requests the Worker does not handle itself. */
  ASSETS: { fetch(request: Request): Promise<Response> };
  /**
   * Pieces sold since the site was last built, keyed "<slug>:<size>"; and,
   * under keys starting "~", what the Worker must remember between requests:
   * Stripe events already handled, and whether Fern has been told that
   * publishing has stopped (worker/watch.ts).
   */
  SOLD?: KeyValueStore;
  CONTACT_LIMITER?: RateLimiter;

  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  RESEND_API_KEY?: string;
  ORDER_NOTIFY_EMAIL?: string;
  MAIL_FROM?: string;
  /** Who is emailed when saves stay unpublished (worker/watch.ts): Fern. The live shop only. */
  ALERT_EMAIL?: string;
  TURNSTILE_SECRET_KEY?: string;
  /** A Cloudflare API token that can only read the account's analytics, and the account it reads. For the editor's numbers. */
  CLOUDFLARE_ANALYTICS_TOKEN?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  /** A Google service account's key file, as JSON: view-only access to Analytics and Search Console, for the editor's numbers. */
  GOOGLE_SERVICE_ACCOUNT?: string;
  /** The editor's sign-in: a GitHub App, and a key for its session cookie. */
  KEYSTATIC_GITHUB_CLIENT_ID?: string;
  KEYSTATIC_GITHUB_CLIENT_SECRET?: string;
  KEYSTATIC_SECRET?: string;
  /** Both are needed before a sale is committed to the repository. Staging has neither. */
  GITHUB_TOKEN?: string;
  GITHUB_REPO?: string;
  GITHUB_BRANCH?: string;
  /** Set only by `npm run dev`, where the editor has no sign-in to check (src/integrations/dev-api.ts). */
  DEV_NO_SIGN_IN?: string;
}
