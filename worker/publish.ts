/**
 * GET /api/admin/publish?branch=main|staging — "is the shop showing my saves?"
 *
 * Asked by the editor's publish bar (src/components/PublishBar.tsx). Answered
 * from two places:
 *
 *   - this Worker knows which commit it was built from (src/generated/build.json):
 *     that is what customers see;
 *   - GitHub knows the branch's newest commits and, for the newest, how its
 *     publish run went and why: the content check leaves its reasons on the run
 *     (src/lib/annotations.ts).
 *
 * Asked with the signed-in editor's own GitHub token, like every editor-only
 * route: reading the private repository is itself the access check. To give a
 * reason it also reads the run's checks, which needs the editor's GitHub App to
 * have "Checks: Read-only"; without it the bar can only say a save is not live
 * yet. Nothing here can write anything.
 */
import build from '../src/generated/build.json' with { type: 'json' };
import { messagesOf, PROBLEM_TITLE } from '../src/lib/annotations.ts';
import { LIVE_BRANCH, STAGING_BRANCH } from '../src/lib/editor-branch.ts';
import { STUCK_AFTER_MS, type PublishStatus } from '../src/lib/publish-status.ts';
import { REPOSITORY } from '../src/lib/repository.ts';
import { editorToken } from './admin.ts';
import type { Env } from './env.ts';
import { json } from './http.ts';

type Fetch = typeof fetch;

/** What this Worker was built from (scripts/build-catalog.ts). */
export interface Built {
  commit: string | null;
  committedAt: string | null;
  /** Set on a deployed build: the branch it was published from. */
  branch: string | null;
}

/** GitHub's own app for Actions: its checks, and nobody else's, are the publish runs. */
const ACTIONS_APP_ID = 15368;
/** The job in .github/workflows/publish.yml. */
const PUBLISH_JOB = 'publish';
/** A run that passed but whose build is not being served after this long did not deploy ("Deploy skipped"). */
const DEPLOY_LANDS_MS = 10 * 60 * 1000;

interface CheckRun {
  id: number;
  status: string;
  conclusion: string | null;
  completed_at: string | null;
  html_url: string;
  app?: { slug?: string };
  check_suite?: { id?: number };
}

class Refused extends Error {
  constructor(readonly status: 401 | 403 | 502) {
    super(`GitHub: ${status}`);
  }
}

function github(token: string, fetcher: Fetch) {
  return async <T>(path: string): Promise<T> => {
    let res: Response;
    try {
      res = await fetcher(`https://api.github.com/repos/${REPOSITORY}/${path}`, {
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
          'user-agent': 'boldermade-worker',
        },
      });
    } catch {
      throw new Refused(502);
    }
    if (res.status === 401) throw new Refused(401);
    if (res.status === 403 || res.status === 404) throw new Refused(403);
    if (!res.ok) throw new Refused(502);
    return (await res.json()) as T;
  };
}

/**
 * The status of `branch` as the shop serving `live` sees it. Throws Refused
 * when GitHub will not answer the commits question at all.
 */
export async function publishStatus(
  token: string,
  branch: string,
  live: Built,
  fetcher: Fetch = fetch,
  now = Date.now()
): Promise<Omit<PublishStatus, 'alerts'>> {
  const ask = github(token, fetcher);

  const commits = await ask<{ sha: string; commit: { committer: { date: string } } }[]>(
    `commits?sha=${encodeURIComponent(branch)}&per_page=30`
  );
  const saves = commits.map((c) => ({ sha: c.sha, at: c.commit.committer.date }));
  const newest = saves[0];
  if (!newest) throw new Refused(502);

  const base = { liveSince: live.committedAt, problems: [] as string[], technical: [] as string[], run: null as string | null };
  if (newest.sha === live.commit) return { ...base, state: 'live', waitingSince: null, checks: true };

  // The saves since the live one. After a force-push to staging the live
  // commit may not be among the last 30 at all; then all that is known is the
  // newest one's time.
  const liveAt = saves.findIndex((s) => s.sha === live.commit);
  const waitingSince = liveAt > 0 ? saves[liveAt - 1]!.at : null;
  // Timed from the NEWEST save: its run starts when it is saved, however long
  // earlier saves have been waiting (a failed save, then its fix).
  const waited = now - Date.parse(newest.at);
  const unexplained = (checks: boolean) =>
    ({ ...base, waitingSince, checks, state: waited < STUCK_AFTER_MS ? 'publishing' : 'stuck' }) as const;

  // The newest save's publish run. A commit can carry more than one: a pull
  // request's run on the same commit, when a branch is put on staging, is not
  // the branch's own. Each belongs to a check suite, which knows its branch.
  let runs: CheckRun[];
  let branchOfSuite: Map<number, string>;
  try {
    const [found, suites] = await Promise.all([
      ask<{ check_runs: CheckRun[] }>(`commits/${newest.sha}/check-runs?check_name=${PUBLISH_JOB}&filter=latest&per_page=20`),
      ask<{ check_suites: { id: number; head_branch: string | null }[] }>(
        `commits/${newest.sha}/check-suites?app_id=${ACTIONS_APP_ID}&per_page=20`
      ),
    ]);
    runs = found.check_runs;
    branchOfSuite = new Map(suites.check_suites.map((s) => [s.id, s.head_branch ?? '']));
  } catch (err) {
    if (err instanceof Refused && err.status === 401) throw err;
    // 403: the app may not read checks yet. Say what can be said.
    return unexplained(false);
  }

  const run = runs
    .filter((r) => r.app?.slug === 'github-actions' && branchOfSuite.get(r.check_suite?.id ?? -1) === branch)
    .sort((a, b) => b.id - a.id)[0];
  if (!run) return unexplained(true);

  if (run.status !== 'completed') return { ...unexplained(true), run: run.html_url };
  if (run.conclusion === 'success') {
    // Built and deployed; this Worker is about to be replaced by it. Unless
    // that was a while ago: then the deploy did not happen.
    const landed = now - Date.parse(run.completed_at ?? '') < DEPLOY_LANDS_MS;
    return { ...base, waitingSince, checks: true, run: run.html_url, state: landed ? 'publishing' : 'stuck' };
  }

  // Failed, cancelled, timed out, never started: nothing was deployed.
  let notes: { title: string | null; message: string; annotation_level: string }[] = [];
  try {
    notes = await ask(`check-runs/${run.id}/annotations?per_page=50`);
  } catch {
    // The run's link still lets Fern see why.
  }
  const problems = notes.filter((n) => n.title === PROBLEM_TITLE).flatMap((n) => messagesOf(n.message));
  const technical = [
    ...new Set(notes.filter((n) => n.title !== PROBLEM_TITLE && n.annotation_level === 'failure').map((n) => n.message.trim())),
  ];
  return { ...base, state: 'failed', waitingSince, checks: true, run: run.html_url, problems, technical: problems.length ? [] : technical };
}

/** The route. `live` is what this Worker was built from; tests pass their own. */
export async function publishRoute(
  request: Request,
  env: Env,
  fetcher: Fetch = fetch,
  now = Date.now(),
  live: Built = build
): Promise<Response> {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { allow: 'GET' } });
  const token = editorToken(request);
  if (!token) return json({ error: 'Sign in to the editor first.' }, 401);

  const branch = new URL(request.url).searchParams.get('branch') ?? '';
  if (branch !== LIVE_BRANCH && branch !== STAGING_BRANCH) return json({ error: 'Not a branch this site publishes.' }, 400);
  // A deployed site knows which branch it was built from, and answers for that one only.
  if (live.branch && live.branch !== branch) return json({ error: 'This site publishes another branch.' }, 400);

  try {
    const status = await publishStatus(token, branch, live, fetcher, now);
    const alerts = Boolean(env.GITHUB_TOKEN && env.GITHUB_REPO && env.ALERT_EMAIL && env.GITHUB_BRANCH === branch);
    return json({ ...status, alerts } satisfies PublishStatus);
  } catch (err) {
    if (!(err instanceof Refused)) throw err;
    const say = { 401: 'Sign in to the editor again.', 403: 'This GitHub account cannot see the shop.', 502: 'GitHub could not be reached.' };
    return json({ error: say[err.status] }, err.status);
  }
}
