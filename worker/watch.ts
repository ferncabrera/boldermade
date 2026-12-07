/**
 * Every ten minutes, on the live shop: is it showing the newest save on `main`?
 *
 * Publishing runs on GitHub Actions, and anything can stop it: a content
 * problem, a failing test, Cloudflare refusing the deploy, or GitHub not
 * starting jobs at all (7 December 2026: a billing problem on the account
 * stopped every run). A failed run emails whoever saved, Samantha, in GitHub's
 * words; a run that never starts emails nobody. So this watches the result
 * instead, from Cloudflare, where none of that can stop it: when saves have
 * waited half an hour, Fern is emailed. Once per stoppage, again each day it
 * lasts, and once more when it is over.
 *
 * It reads `main` with the Worker's GITHUB_TOKEN (the one that commits a
 * sale's stock), so it runs only where that exists: the live shop. If GitHub
 * refuses that token, that is worth an email too: a sale would not update the
 * shop either.
 */
import build from '../src/generated/build.json' with { type: 'json' };
import type { Env } from './env.ts';
import type { Built } from './publish.ts';

type Fetch = typeof fetch;

/** How long saves may wait before Fern hears: a publish takes about three minutes, a slow one fifteen. */
export const ALERT_AFTER_MS = 30 * 60 * 1000;
/** While it lasts, a reminder this often. */
const REMIND_EVERY_MS = 24 * 60 * 60 * 1000;
/** Kept in the SOLD namespace, beside the webhook's `~event:` keys. */
export const STATE_KEY = '~publish-alert';
export const TOKEN_STATE_KEY = '~publish-alert-token';

interface Alerted {
  /** The oldest save waiting when Fern was told: a new stoppage is a new email. */
  since: string;
  at: string;
}

const toronto = (iso: string) =>
  new Date(iso).toLocaleString('en-CA', {
    timeZone: 'America/Toronto',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

async function email(env: Env, subject: string, text: string, fetcher: Fetch): Promise<boolean> {
  if (!env.RESEND_API_KEY || !env.ALERT_EMAIL) {
    console.error(`publish watch: ${subject} (no ALERT_EMAIL or RESEND_API_KEY, so nobody was emailed)`);
    return false;
  }
  const res = await fetcher('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM ?? 'bolder <orders@boldermade.ca>', to: [env.ALERT_EMAIL], subject, text }),
  });
  if (!res.ok) console.error('publish watch: email failed', res.status, await res.text());
  return res.ok;
}

const read = async (env: Env, key: string): Promise<Alerted | null> => {
  try {
    return JSON.parse((await env.SOLD?.get(key)) ?? 'null') as Alerted | null;
  } catch {
    return null;
  }
};

export type Outcome = 'not here' | 'live' | 'waiting' | 'told' | 'told: fixed' | 'token refused' | 'GitHub unreachable';

export async function watchPublishing(env: Env, now = Date.now(), fetcher: Fetch = fetch, live: Built = build): Promise<Outcome> {
  const { GITHUB_TOKEN: token, GITHUB_REPO: repo, GITHUB_BRANCH: branch } = env;
  if (!token || !repo || !branch || !env.SOLD) return 'not here';

  let res: Response;
  try {
    res = await fetcher(`https://api.github.com/repos/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=30`, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'boldermade-worker' },
    });
  } catch {
    return 'GitHub unreachable';
  }

  if (res.status === 401 || res.status === 403 || res.status === 404) {
    const told = await read(env, TOKEN_STATE_KEY);
    if (!told || now - Date.parse(told.at) >= REMIND_EVERY_MS) {
      const sent = await email(
        env,
        'The shop’s GitHub token was refused',
        [
          `Checking ${branch} for saves that are not on the shop, GitHub answered ${res.status} to the Worker's GITHUB_TOKEN.`,
          '',
          'The same token commits a sale\'s stock change. Until it is renewed, a sale will not mark the piece sold by',
          'itself: the order email will say "NOT updated", and the piece stays refused at checkout meanwhile.',
          '',
          'Renew it (docs/DEPLOY.md, "Setting it up — once") and set it again with: npx wrangler secret put GITHUB_TOKEN --env=""',
          '',
          'This repeats daily until GitHub accepts it.',
        ].join('\n'),
        fetcher
      );
      if (sent) await env.SOLD.put(TOKEN_STATE_KEY, JSON.stringify({ since: 'token', at: new Date(now).toISOString() } satisfies Alerted));
    }
    return 'token refused';
  }
  if (!res.ok) return 'GitHub unreachable';
  // The token works again. (Read first: deletes are the scarcer KV operation.)
  if (await env.SOLD.get(TOKEN_STATE_KEY)) await env.SOLD.delete?.(TOKEN_STATE_KEY);

  const saves = ((await res.json()) as { sha: string; commit: { message: string; committer: { date: string }; author: { name: string } } }[]).map(
    (c) => ({ sha: c.sha, at: c.commit.committer.date, what: c.commit.message.split('\n')[0]!, who: c.commit.author.name })
  );
  const newest = saves[0];
  if (!newest) return 'GitHub unreachable';
  const told = await read(env, STATE_KEY);

  if (newest.sha === live.commit) {
    if (told) {
      await email(
        env,
        'The shop is publishing again',
        [
          `www.boldermade.ca now shows the newest save on ${branch}:`,
          `  ${newest.sha.slice(0, 7)} ${newest.what} — ${newest.who}, ${toronto(newest.at)}`,
          '',
          `(You were last emailed about it ${toronto(told.at)}.)`,
        ].join('\n'),
        fetcher
      );
      await env.SOLD.delete?.(STATE_KEY);
    }
    return told ? 'told: fixed' : 'live';
  }

  // The saves since the live one; if it is not among the newest 30, all of them.
  const liveAt = saves.findIndex((s) => s.sha === live.commit);
  const waiting = liveAt === -1 ? saves : saves.slice(0, liveAt);
  const oldest = waiting.at(-1)!;
  if (now - Date.parse(oldest.at) < ALERT_AFTER_MS) return 'waiting';
  if (told && told.since === oldest.sha && now - Date.parse(told.at) < REMIND_EVERY_MS) return 'waiting';

  const sent = await email(
    env,
    `The shop has not published since ${toronto(oldest.at)}`,
    [
      `www.boldermade.ca is not showing the newest saves on ${branch}.`,
      '',
      `Waiting: ${waiting.length}${liveAt === -1 ? ' or more' : ''} save${waiting.length === 1 ? '' : 's'}, the oldest from ${toronto(oldest.at)} (Toronto):`,
      ...waiting.slice(0, 8).map((s) => `  ${s.sha.slice(0, 7)} ${s.what} — ${s.who}`),
      ...(waiting.length > 8 ? [`  …and ${waiting.length - 8} more`] : []),
      '',
      `The shop shows: ${live.commit?.slice(0, 7) ?? 'unknown'}${live.committedAt ? `, from ${toronto(live.committedAt)}` : ''}.`,
      '',
      'Why: the publish runs on GitHub, Actions → Publish:',
      `  https://github.com/${repo}/actions/workflows/publish.yml?query=branch%3A${encodeURIComponent(branch)}`,
      'If it is the content, Samantha also sees the reason in the editor.',
      '',
      'Until it is fixed nothing saved reaches the shop, a sale\'s stock change included. A piece sold',
      'meanwhile is still refused at checkout: its sold flag holds until the shop is built with the sale.',
      '',
      'This email comes again each day while it lasts, and once more when it is over.',
    ].join('\n'),
    fetcher
  );
  if (sent) await env.SOLD.put(STATE_KEY, JSON.stringify({ since: oldest.sha, at: new Date(now).toISOString() } satisfies Alerted));
  return sent ? 'told' : 'waiting';
}
