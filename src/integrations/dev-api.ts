import type { AstroIntegration } from 'astro';
import type { IncomingMessage } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Env, KeyValueStore } from '../../worker/env.ts';

/**
 * Makes /api/checkout, /api/webhook and /api/contact work in `npm run dev`.
 *
 * In production those are a Cloudflare Worker (worker/index.ts). The dev server
 * is Node, so this loads the very same Worker module and calls its `fetch` with
 * a stand-in environment: secrets from `.dev.vars`, and an in-memory store in
 * place of KV. One implementation, two hosts.
 *
 * It is a convenience, not a simulation. Anything about the real runtime —
 * redirects, headers, rate limits, KV persistence — is what `npm run dev:worker`
 * and the browser tests are for.
 */
export function devApi(): AstroIntegration {
  return {
    name: 'bolder:dev-api',
    hooks: {
      'astro:server:setup': ({ server }) => {
        const env = devEnv(process.cwd());

        server.middlewares.use(async (req, res, next) => {
          const pathname = (req.url ?? '').split('?')[0] ?? '';
          // /api/keystatic belongs to the editor.
          if (!pathname.startsWith('/api/') || pathname.startsWith('/api/keystatic')) return next();

          try {
            const worker = (await server.ssrLoadModule('/worker/index.ts')).default as {
              fetch(request: Request, env: Env): Promise<Response>;
            };
            const response = await worker.fetch(await toRequest(req), env);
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
    ASSETS: { fetch: async () => new Response('Not found', { status: 404 }) },
    SOLD: store,
    CONTACT_LIMITER: { limit: async () => ({ success: true }) },
  };
}
