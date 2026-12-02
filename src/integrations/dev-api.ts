import type { AstroIntegration } from 'astro';
import type { IncomingMessage } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Env, KeyValueStore } from '../../worker/env.ts';

/**
 * Makes everything that is a Worker in production work in `npm run dev`.
 *
 * The dev server is Node, not Cloudflare. Three things are stood in for:
 *
 * 1. /api/checkout, /api/webhook, /api/contact — the very same Worker module
 *    is loaded and its `fetch` called with a stand-in environment: secrets
 *    from `.dev.vars`, and an in-memory store in place of KV.
 *
 * 2. /api/keystatic/* — the editor's server half. In dev the editor works on
 *    the files in this checkout, which needs a filesystem, so Keystatic's own
 *    handler runs here in Node with the real content model.
 *
 * 3. /keystatic/<anything> — the editor's inner addresses, all answered with
 *    the one editor page (the Worker does the same on the deployed site).
 *
 * It is a convenience, not a simulation. Anything about the real runtime —
 * redirects, headers, rate limits, KV persistence, signing in with GitHub — is
 * what `npm run dev:worker`, the browser tests and staging are for.
 */
export function devApi(): AstroIntegration {
  return {
    name: 'bolder:dev-api',
    hooks: {
      'astro:server:setup': ({ server }) => {
        const env = devEnv(process.cwd());

        server.middlewares.use(async (req, res, next) => {
          const pathname = (req.url ?? '').split('?')[0] ?? '';

          if (pathname.startsWith('/keystatic/')) {
            req.url = '/keystatic';
            return next();
          }
          if (!pathname.startsWith('/api/')) return next();

          try {
            const request = await toRequest(req);
            let response: Response;

            if (pathname.startsWith('/api/keystatic/')) {
              const { makeGenericAPIRouteHandler } = (await server.ssrLoadModule(
                '@keystatic/core/api/generic'
              )) as typeof import('@keystatic/core/api/generic');
              const { default: config } = await server.ssrLoadModule('/keystatic.config.ts');
              const result = await makeGenericAPIRouteHandler({ config, localBaseDirectory: process.cwd() })(request);
              const headers = new Headers();
              const pairs = Array.isArray(result.headers) ? result.headers : Object.entries(result.headers ?? {});
              for (const [name, value] of pairs) headers.append(name, value as string);
              response = new Response(result.body as BodyInit | null, { status: result.status ?? 200, headers });
            } else {
              const worker = (await server.ssrLoadModule('/worker/index.ts')).default as {
                fetch(request: Request, env: Env): Promise<Response>;
              };
              response = await worker.fetch(request, env);
            }

            res.statusCode = response.status;
            response.headers.forEach((value, key) => res.setHeader(key, value));
            res.end(Buffer.from(await response.arrayBuffer()));
          } catch (err) {
            next(err);
          }
        });
      },
    },
  };
}

async function toRequest(req: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
  }
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  return new Request(`http://${req.headers.host ?? 'localhost'}${req.url ?? '/'}`, {
    method: req.method,
    headers,
    body: hasBody ? Buffer.concat(chunks) : undefined,
  });
}

/** `.dev.vars` is KEY=value lines, the same file `wrangler dev` reads. */
function readDevVars(root: string): Record<string, string> {
  const file = join(root, '.dev.vars');
  if (!existsSync(file)) return {};
  const vars: Record<string, string> = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) vars[match[1]!] = match[2]!.replace(/^(["'])(.*)\1$/, '$2');
  }
  return vars;
}

function devEnv(root: string): Env {
  const sold = new Map<string, string>();
  const store: KeyValueStore = {
    get: async (key) => sold.get(key) ?? null,
    put: async (key, value) => void sold.set(key, value),
  };
  return {
    MAIL_FROM: 'bolder dev <orders@boldermade.ca>',
    ...readDevVars(root),
    // After the spread, so nothing in .dev.vars can point a dev machine at the
    // real repository: a test purchase here must never commit a stock change.
    GITHUB_REPO: undefined,
    // The editor here works on local files with no sign-in, so there is no
    // one for the overview's numbers to check. Never set on a deployed Worker.
    DEV_NO_SIGN_IN: '1',
    ASSETS: { fetch: async () => new Response('Not found', { status: 404 }) },
    SOLD: store,
    CONTACT_LIMITER: { limit: async () => ({ success: true }) },
  };
}
