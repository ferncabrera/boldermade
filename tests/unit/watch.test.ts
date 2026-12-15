import { describe as group, expect, it } from 'vitest';
import type { Env } from '../../worker/env.ts';
import type { Built } from '../../worker/publish.ts';
import { ALERT_AFTER_MS, STATE_KEY, watchPublishing } from '../../worker/watch.ts';

/**
 * The live shop's own check, every ten minutes, that it shows the newest save
 * on `main` — and the emails to Fern when it has not for half an hour.
 * GitHub, Resend and KV are fakes.
 */
const LIVE = 'a'.repeat(40);
const NOW = Date.parse('2026-12-07T17:00:00Z');
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const live: Built = { commit: LIVE, committedAt: ago(24 * 60), branch: 'main' };

const commit = (sha: string, minutesAgo: number, what = 'Update content/products/alien-ring') => ({
  sha,
  commit: { message: `${what}\n\nmore`, committer: { date: ago(minutesAgo) }, author: { name: 'Samantha' } },
});

function world(commits: object[] | number, store = new Map<string, string>()) {
  const emails: { to: string[]; subject: string; text: string }[] = [];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith('https://api.resend.com/')) {
      emails.push(JSON.parse(String(init?.body)));
      return Response.json({ id: 'sent' });
    }
    if (url.startsWith('https://api.github.com/repos/ferncabrera/boldermade/commits?sha=main')) {
      return typeof commits === 'number' ? new Response('', { status: commits }) : Response.json(commits);
    }
    return new Response('not faked', { status: 500 });
  }) as typeof fetch;
  const SOLD = {
    get: async (k: string) => store.get(k) ?? null,
    put: async (k: string, v: string) => void store.set(k, v),
    delete: async (k: string) => void store.delete(k),
  };
  const env = {
    SOLD,
    GITHUB_TOKEN: 'github_pat_fake',
    GITHUB_REPO: 'ferncabrera/boldermade',
    GITHUB_BRANCH: 'main',
    RESEND_API_KEY: 're_fake',
    ALERT_EMAIL: 'fern@example.com',
  } as unknown as Env;
  return { env, emails, store, fetcher };
}

const behind = (minutes: number) => [commit('c'.repeat(40), 2, 'Sold: opal shark sz 10 (stock 1 → 0)'), commit('b'.repeat(40), minutes), commit(LIVE, 24 * 60)];

group('where it runs', () => {
  it('only on the live shop: staging has no token and nothing to watch', async () => {
    const { env, emails, fetcher } = world(behind(60));
    expect(await watchPublishing({ ...env, GITHUB_TOKEN: undefined } as Env, NOW, fetcher, live)).toBe('not here');
    expect(await watchPublishing({ ...env, GITHUB_REPO: '' } as Env, NOW, fetcher, live)).toBe('not here');
    expect(emails).toEqual([]);
  });
});

group('what Fern hears', () => {
  it('nothing while the shop shows the newest save', async () => {
    const { env, emails, fetcher } = world([commit(LIVE, 60)]);
    expect(await watchPublishing(env, NOW, fetcher, live)).toBe('live');
    expect(emails).toEqual([]);
  });

  it('nothing while saves have waited less than half an hour: a publish is on its way', async () => {
    const { env, emails, fetcher } = world(behind(ALERT_AFTER_MS / 60_000 - 1));
    expect(await watchPublishing(env, NOW, fetcher, live)).toBe('waiting');
    expect(emails).toEqual([]);
  });

  it('one email once they have waited half an hour, saying what is waiting and where to look', async () => {
    const { env, emails, fetcher, store } = world(behind(31));
    expect(await watchPublishing(env, NOW, fetcher, live)).toBe('told');
    expect(emails).toHaveLength(1);
    const [mail] = emails;
    expect(mail!.to).toEqual(['fern@example.com']);
    expect(mail!.subject).toMatch(/^The shop has not published since /);
    expect(mail!.text).toContain('Waiting: 2 saves');
    expect(mail!.text).toContain('Sold: opal shark sz 10 (stock 1 → 0) — Samantha');
    expect(mail!.text).toContain('https://github.com/ferncabrera/boldermade/actions/workflows/publish.yml?query=branch%3Amain');
    expect(mail!.text).toContain(`The shop shows: ${LIVE.slice(0, 7)}`);
    expect(JSON.parse(store.get(STATE_KEY)!).since).toBe('b'.repeat(40));
  });

  it('not again for the same stoppage until a day has passed, then a reminder', async () => {
    const w = world(behind(31));
    await watchPublishing(w.env, NOW, w.fetcher, live);
    expect(await watchPublishing(w.env, NOW + 10 * 60_000, w.fetcher, live)).toBe('waiting');
    expect(w.emails).toHaveLength(1);
    expect(await watchPublishing(w.env, NOW + 25 * 60 * 60_000, w.fetcher, live)).toBe('told');
    expect(w.emails).toHaveLength(2);
  });

  it('one more when it is over, and a later stoppage is a new one', async () => {
    const store = new Map<string, string>();
    const before = world(behind(31), store);
    await watchPublishing(before.env, NOW, before.fetcher, live);

    const after = world([commit('c'.repeat(40), 2)], store);
    expect(await watchPublishing(after.env, NOW, after.fetcher, { ...live, commit: 'c'.repeat(40) })).toBe('told: fixed');
    expect(after.emails[0]!.subject).toBe('The shop is publishing again');
    expect(store.has(STATE_KEY)).toBe(false);
  });

  it('"or more" when the live save is not even among the newest 30', async () => {
    const thirty = Array.from({ length: 30 }, (_, i) => commit(i.toString(16).padStart(40, '0'), 31 + i));
    const { env, emails, fetcher } = world(thirty);
    await watchPublishing(env, NOW, fetcher, live);
    expect(emails[0]!.text).toContain('Waiting: 30 or more saves');
  });

  it('that GitHub refused the shop’s token — once a day — since a sale could not update the stock either', async () => {
    const w = world(401);
    expect(await watchPublishing(w.env, NOW, w.fetcher, live)).toBe('token refused');
    expect(await watchPublishing(w.env, NOW + 10 * 60_000, w.fetcher, live)).toBe('token refused');
    expect(w.emails.map((e) => e.subject)).toEqual(['The shop’s GitHub token was refused']);
    expect(w.emails[0]!.text).toContain('npx wrangler secret put GITHUB_TOKEN --env=""');
  });

  it('nothing when GitHub cannot be reached: that is not the shop’s problem to report', async () => {
    const { env, emails, fetcher } = world(503);
    expect(await watchPublishing(env, NOW, fetcher, live)).toBe('GitHub unreachable');
    expect(emails).toEqual([]);
  });

  it('and with no address to write to, nothing is remembered, so the email goes once there is one', async () => {
    const w = world(behind(31));
    expect(await watchPublishing({ ...w.env, ALERT_EMAIL: undefined } as Env, NOW, w.fetcher, live)).toBe('waiting');
    expect(w.store.has(STATE_KEY)).toBe(false);
    expect(await watchPublishing(w.env, NOW, w.fetcher, live)).toBe('told');
  });
});
