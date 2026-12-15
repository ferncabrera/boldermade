import { describe as group, expect, it } from 'vitest';
import type { Env } from '../../worker/env.ts';
import { publishRoute, type Built } from '../../worker/publish.ts';
import type { PublishStatus } from '../../src/lib/publish-status.ts';

/**
 * "Is the shop showing my saves?" — what the editor's publish bar is told, from
 * the commit this Worker was built from and what GitHub says about the newest.
 */
const LIVE = 'a'.repeat(40);
const SAVE_1 = 'b'.repeat(40);
const SAVE_2 = 'c'.repeat(40);
const NOW = Date.parse('2026-12-07T17:00:00Z');
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

const built: Built = { commit: LIVE, committedAt: ago(60), branch: 'staging' };

interface Fake {
  commits?: { sha: string; at: string }[] | number;
  runs?: object[] | number;
  suites?: { id: number; head_branch: string }[];
  annotations?: object[];
}

/** GitHub, as far as this route asks it. */
function github(fake: Fake) {
  const asked: string[] = [];
  const fetcher = (async (input: string | URL | Request) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    asked.push(url.pathname + url.search);
    const reply = (body: unknown) => (typeof body === 'number' ? new Response('', { status: body }) : Response.json(body));
    if (url.pathname.endsWith('/commits')) {
      return reply(
        typeof fake.commits === 'number' ? fake.commits : (fake.commits ?? []).map((c) => ({ sha: c.sha, commit: { committer: { date: c.at } } }))
      );
    }
    if (url.pathname.endsWith('/check-runs')) return reply(typeof fake.runs === 'number' ? fake.runs : { check_runs: fake.runs ?? [] });
    if (url.pathname.endsWith('/check-suites')) return reply({ check_suites: fake.suites ?? [{ id: 1, head_branch: 'staging' }] });
    if (url.pathname.endsWith('/annotations')) return reply(fake.annotations ?? []);
    return new Response('not faked', { status: 500 });
  }) as typeof fetch;
  return { fetcher, asked };
}

const run = (over: object = {}) => ({
  id: 10,
  status: 'completed',
  conclusion: 'failure',
  completed_at: ago(2),
  html_url: 'https://github.com/ferncabrera/boldermade/actions/runs/1/job/10',
  app: { slug: 'github-actions' },
  check_suite: { id: 1 },
  ...over,
});

const ask = (branch = 'staging', cookie = 'keystatic-gh-access-token=ghu_someone') =>
  new Request(`https://staging.boldermade.ca/api/admin/publish?branch=${branch}`, { headers: cookie ? { cookie } : {} });

async function status(fake: Fake, options: { env?: Partial<Env>; live?: Built; branch?: string } = {}) {
  const { fetcher, asked } = github(fake);
  const res = await publishRoute(ask(options.branch), (options.env ?? {}) as Env, fetcher, NOW, options.live ?? built);
  return { res, body: res.ok ? ((await res.json()) as PublishStatus) : null, asked };
}

const saved = (minutesAgo: number) => [
  { sha: SAVE_1, at: ago(minutesAgo) },
  { sha: LIVE, at: ago(60) },
];

group('who may ask', () => {
  it('nobody who is not signed in to the editor', async () => {
    const res = await publishRoute(ask('staging', ''), {} as Env, github({}).fetcher, NOW, built);
    expect(res.status).toBe(401);
  });

  it('only about a branch this site publishes, and a deployed site only about its own', async () => {
    expect((await status({}, { branch: 'feature' })).res.status).toBe(400);
    expect((await status({ commits: saved(1) }, { branch: 'main' })).res.status).toBe(400);
    expect((await status({ commits: saved(1) }, { branch: 'main', live: { ...built, branch: null } })).res.status).toBe(200);
  });

  it('nobody GitHub does not let see the shop', async () => {
    expect((await status({ commits: 404 })).res.status).toBe(403);
    expect((await status({ commits: 401 })).res.status).toBe(401);
    expect((await status({ commits: 503 })).res.status).toBe(502);
  });
});

group('what the bar is told', () => {
  it('live, when the newest save is what customers see — from one question to GitHub', async () => {
    const { body, asked } = await status({ commits: [{ sha: LIVE, at: ago(60) }] });
    expect(body).toMatchObject({ state: 'live', liveSince: built.committedAt, problems: [], technical: [] });
    expect(asked).toHaveLength(1);
  });

  it('publishing, while the newest save is waiting for its run or in it', async () => {
    expect((await status({ commits: saved(1), runs: [] })).body).toMatchObject({ state: 'publishing', waitingSince: ago(1) });
    const running = await status({ commits: saved(2), runs: [run({ status: 'in_progress', conclusion: null })] });
    expect(running.body).toMatchObject({ state: 'publishing', run: run().html_url });
  });

  it('publishing for a few minutes after the run passed, while the new build takes over', async () => {
    expect((await status({ commits: saved(4), runs: [run({ conclusion: 'success', completed_at: ago(1) })] })).body?.state).toBe('publishing');
  });

  it('stuck, when that takes far longer than a publish does', async () => {
    expect((await status({ commits: saved(30), runs: [] })).body?.state).toBe('stuck');
    expect((await status({ commits: saved(30), runs: [run({ conclusion: 'success', completed_at: ago(25) })] })).body?.state).toBe('stuck');
  });

  it('timed from the newest save, not from the oldest one waiting', async () => {
    const fixing = [{ sha: SAVE_2, at: ago(1) }, { sha: SAVE_1, at: ago(45) }, { sha: LIVE, at: ago(60) }];
    const { body } = await status({ commits: fixing, runs: [] });
    expect(body).toMatchObject({ state: 'publishing', waitingSince: ago(45) });
  });

  it('failed, with the content check’s reasons one by one', async () => {
    const { body } = await status({
      commits: saved(5),
      runs: [run()],
      annotations: [
        { title: 'Content problem', annotation_level: 'failure', message: '"alien ring" (content/products/alien-ring.mdoc): it has no price.\n"opal shark sz 10" (content/products/opal-shark-sz-10.mdoc): it has no photo.' },
        { title: '', annotation_level: 'failure', message: 'Process completed with exit code 1.' },
      ],
    });
    expect(body).toMatchObject({ state: 'failed', run: run().html_url, technical: [] });
    expect(body?.problems).toEqual([
      '"alien ring" (content/products/alien-ring.mdoc): it has no price.',
      '"opal shark sz 10" (content/products/opal-shark-sz-10.mdoc): it has no photo.',
    ]);
  });

  it('failed for a reason that is not the content, with what GitHub said, for Fern', async () => {
    const billing = 'The job was not started because recent account payments have failed or your spending limit needs to be increased.';
    const { body } = await status({
      commits: saved(5),
      runs: [run()],
      annotations: [
        { title: '', annotation_level: 'failure', message: billing },
        { title: '', annotation_level: 'failure', message: billing },
      ],
    });
    expect(body).toMatchObject({ state: 'failed', problems: [], technical: [billing] });
  });

  it('failed when the run was cancelled or timed out too: nothing was deployed', async () => {
    for (const conclusion of ['cancelled', 'timed_out', 'startup_failure']) {
      expect((await status({ commits: saved(5), runs: [run({ conclusion })] })).body?.state, conclusion).toBe('failed');
    }
  });

  it('about this branch’s run, not a pull request’s run on the same commit', async () => {
    const { body } = await status({
      commits: saved(5),
      runs: [run({ id: 11, conclusion: 'success', check_suite: { id: 2 } }), run({ id: 10, conclusion: 'failure', check_suite: { id: 1 } })],
      suites: [{ id: 1, head_branch: 'staging' }, { id: 2, head_branch: 'claude/some-change' }],
    });
    expect(body?.state).toBe('failed');
  });

  it('what it can, when GitHub will not show the checks (the editor’s app lacks "Checks: Read-only")', async () => {
    expect((await status({ commits: saved(3), runs: 403 })).body).toMatchObject({ state: 'publishing', checks: false });
    expect((await status({ commits: saved(40), runs: 403 })).body).toMatchObject({ state: 'stuck', checks: false });
  });

  it('when the live save is not among the newest 30 (after a force-push to staging), it has only the newest save’s time', async () => {
    const { body } = await status({ commits: [{ sha: SAVE_2, at: ago(1) }, { sha: SAVE_1, at: ago(2) }], runs: [] });
    expect(body).toMatchObject({ state: 'publishing', waitingSince: null });
  });

  it('whether Fern is emailed by the shop itself: only where the shop can watch, and has his address', async () => {
    const watching = { GITHUB_TOKEN: 'github_pat_x', GITHUB_REPO: 'ferncabrera/boldermade', GITHUB_BRANCH: 'main', ALERT_EMAIL: 'fern@example.com' };
    const main = { live: { ...built, branch: 'main' }, branch: 'main' };
    expect((await status({ commits: saved(5), runs: [run()] }, { ...main, env: watching })).body?.alerts).toBe(true);
    expect((await status({ commits: saved(5), runs: [run()] }, { ...main, env: { ...watching, ALERT_EMAIL: undefined } })).body?.alerts).toBe(false);
    expect((await status({ commits: saved(5), runs: [run()] }, { env: { ...watching, GITHUB_BRANCH: '' } })).body?.alerts).toBe(false);
  });
});
