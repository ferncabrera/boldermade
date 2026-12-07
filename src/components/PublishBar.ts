/**
 * The publish bar: a small card in the corner of the editor that says whether
 * the shop is showing Samantha's latest save, and if not, why and what to do.
 *
 *   Publishing…            just after a save, for the three minutes it takes
 *   ✓ It's on the shop     once, when that save goes live
 *   Not on the shop        the publish failed: the reasons in her words, each
 *                          piece a link to where it is fixed; or, when it was
 *                          not the content, that it is not her doing
 *
 * When everything is live it shows nothing. It asks /api/admin/publish
 * (worker/publish.ts) every so often while the editor is open and in view,
 * and shows nothing to anyone not signed in, or when it cannot ask.
 *
 * It floats, rather than taking a strip of the page: the editor sizes itself
 * to the whole window (100vh), so a strip would push its bottom out of reach.
 * It is drawn inside the editor's own theme, so it follows light and dark.
 *
 * No JSX, like Overview.ts: plain createElement.
 */
import { createElement as h, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { partsOf } from '../lib/annotations.ts';
import { editorAddress, type PublishStatus } from '../lib/publish-status.ts';

/** The cookie the editor keeps its GitHub sign-in in (worker/admin.ts reads the same). */
const TOKEN_COOKIE = 'keystatic-gh-access-token';
const signedIn = () => document.cookie.split(';').some((c) => c.trim().startsWith(`${TOKEN_COOKIE}=`) && c.trim().length > TOKEN_COOKIE.length + 1);

/** How often to ask: often while a save is on its way, less once it has landed. */
const EVERY_WHILE_PUBLISHING = 20_000;
const EVERY_OTHERWISE = 30_000;
/** How long "it's on the shop" stays up. */
const LANDED_FOR = 20_000;

export interface FilePaths {
  collections: Record<string, string>;
  singletons: Record<string, string>;
}

function usePublishStatus(branch: string): { status: PublishStatus | null; landed: boolean } {
  const [status, setStatus] = useState<PublishStatus | null>(null);
  const [landed, setLanded] = useState(false);
  const last = useRef<PublishStatus['state'] | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let asking = false;
    let stopped = false;

    const later = (ms: number) => {
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(ask, ms);
    };

    async function ask() {
      if (asking || stopped) return;
      if (document.hidden || !signedIn()) return later(EVERY_OTHERWISE);
      asking = true;
      try {
        const res = await fetch(`/api/admin/publish?branch=${encodeURIComponent(branch)}`, { cache: 'no-store' });
        const next = res.ok ? ((await res.json()) as PublishStatus) : null;
        if (next?.state === 'live' && last.current && last.current !== 'live') {
          setLanded(true);
          setTimeout(() => setLanded(false), LANDED_FOR);
        }
        last.current = next?.state ?? null;
        setStatus(next);
      } catch {
        // Offline for a moment: keep what was last known.
      } finally {
        asking = false;
        later(last.current === 'publishing' ? EVERY_WHILE_PUBLISHING : EVERY_OTHERWISE);
      }
    }

    const wake = () => {
      if (!document.hidden) void ask();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    void ask();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
    };
  }, [branch]);

  return { status, landed };
}

/** The editor's themed root, once it exists: drawn inside it, the bar takes its colours. */
function useThemeRoot(): Element | null {
  const [root, setRoot] = useState<Element | null>(null);
  useEffect(() => {
    const find = () => setRoot((now) => (now?.isConnected ? now : document.querySelector('.kui-theme')));
    find();
    const watch = new MutationObserver(find);
    watch.observe(document.body, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, []);
  return root;
}

/** "today at 2:53 p.m.", "on Thursday at 2:53 p.m.", "on December 3 at 2:53 p.m." */
export function when(iso: string | null, now = new Date()): string | null {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.getTime())) return null;
  const time = at.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(at)) / 86_400_000);
  if (days === 0) return `today at ${time}`;
  if (days === 1) return `yesterday at ${time}`;
  if (days > 1 && days < 7) return `on ${at.toLocaleDateString('en-CA', { weekday: 'long' })} at ${time}`;
  return `on ${at.toLocaleDateString('en-CA', { day: 'numeric', month: 'long' })} at ${time}`;
}

const v = (name: string, fallback: string) => `var(--kui-${name}, ${fallback})`;
const tone = {
  neutral: { bg: v('color-background-canvas', '#fff'), border: v('color-border-neutral', '#e1e1e1'), ink: v('color-foreground-neutral', '#4b4b4b') },
  positive: { bg: v('color-background-positive', '#e9f9ee'), border: v('color-border-neutral', '#e1e1e1'), ink: v('color-foreground-positive', '#18794e') },
  caution: { bg: v('color-background-caution', '#fff4d5'), border: v('color-border-caution', '#ffd386'), ink: v('color-foreground-neutral', '#4b4b4b') },
  critical: { bg: v('color-background-critical', '#ffefef'), border: v('color-border-critical', '#f9c6c6'), ink: v('color-foreground-neutral', '#4b4b4b') },
};
type Tone = keyof typeof tone;

const box = (t: Tone, wide: boolean) => ({
  position: 'fixed' as const,
  left: 'max(8px, min(16px, 2vw))',
  bottom: 'max(8px, min(16px, 2vw))',
  zIndex: 5,
  maxWidth: wide ? 'min(400px, calc(100vw - 16px))' : 'calc(100vw - 16px)',
  maxHeight: '55vh',
  overflow: 'auto',
  boxSizing: 'border-box' as const,
  padding: wide ? '14px 16px' : '8px 14px',
  borderRadius: v('size-radius-large', '12px'),
  border: `1px solid ${tone[t].border}`,
  background: tone[t].bg,
  color: tone[t].ink,
  boxShadow: `0 4px 16px ${v('color-shadow-regular', 'rgba(0,0,0,.15)')}`,
  font: `14px/1.45 ${v('typography-font-family-base', 'system-ui, sans-serif')}`,
});
const plain = { all: 'unset' as const, cursor: 'pointer', textDecoration: 'underline' };
const small = { fontSize: 12, color: v('color-foreground-neutral-secondary', '#6e6e6e') };

function Card(props: { tone: Tone; title: string; children?: ReactNode; onHide?: () => void }) {
  return h(
    'section',
    { role: 'status', 'aria-live': 'polite', 'data-publish-bar': props.tone, style: box(props.tone, true) },
    h(
      'div',
      { style: { display: 'flex', gap: 12, alignItems: 'start', justifyContent: 'space-between' } },
      h('strong', { style: { fontSize: 15 } }, props.title),
      props.onHide ? h('button', { type: 'button', onClick: props.onHide, style: { ...plain, ...small }, 'aria-label': 'Make this smaller' }, 'Hide') : null
    ),
    props.children
  );
}

function Pill(props: { tone: Tone; children?: ReactNode; onClick?: () => void }) {
  const style = box(props.tone, false);
  return props.onClick
    ? h('button', { type: 'button', onClick: props.onClick, 'data-publish-bar': props.tone, style: { ...style, cursor: 'pointer', textAlign: 'left' as const } }, props.children)
    : h('div', { role: 'status', 'aria-live': 'polite', 'data-publish-bar': props.tone, style }, props.children);
}

function forFern(status: PublishStatus): ReactNode {
  const lines = [...status.technical];
  if (!status.checks) lines.push('The editor cannot read GitHub’s checks: give its GitHub App “Checks: Read-only” (docs/DEPLOY.md).');
  return h(
    'p',
    { style: { ...small, margin: '10px 0 0' } },
    status.run?.startsWith('https://github.com/')
      ? h('a', { href: status.run, target: '_blank', rel: 'noreferrer', style: { color: 'inherit' } }, 'Details for Fern')
      : 'For Fern',
    lines.length ? h('span', null, ' — ', lines.join(' ')) : null
  );
}

export function PublishBar({ branch, paths }: { branch: string; paths: FilePaths }) {
  const { status, landed } = usePublishStatus(branch);
  const root = useThemeRoot();
  const [folded, setFolded] = useState(false);
  // A new problem opens the card again, even if the last one was hidden.
  const problems = status?.problems.join('\n') ?? '';
  useEffect(() => setFolded(false), [problems, status?.state]);

  const ui = ((): ReactNode => {
    if (!status) return null;
    const since = when(status.liveSince) ?? 'before';
    // "p.m." already ends the sentence.
    const unchanged = `The shop is fine: customers still see it as it was ${since}${since.endsWith('.') ? '' : '.'}`;

    if (status.state === 'live') return landed ? h(Pill, { tone: 'positive' }, '✓ Your latest save is on the shop.') : null;
    if (status.state === 'publishing') {
      return h(Pill, { tone: 'neutral' }, 'Publishing your latest save… It’s usually on the shop in about 3 minutes.');
    }

    const fixes = status.problems.length;
    if (folded) {
      return h(Pill, { tone: fixes ? 'critical' : 'caution', onClick: () => setFolded(false) }, fixes
        ? `⚠ Not on the shop yet — ${fixes} thing${fixes === 1 ? '' : 's'} to fix`
        : '⚠ Not on the shop yet');
    }

    if (status.state === 'failed' && fixes) {
      return h(
        Card,
        { tone: 'critical', title: 'Your latest save isn’t on the shop', onHide: () => setFolded(true) },
        h('p', { style: { margin: '6px 0 10px' } }, unchanged, ' To publish your changes, fix ', fixes === 1 ? 'this' : `these ${fixes}`, ':'),
        h(
          'ul',
          { style: { margin: 0, paddingLeft: 18 } },
          status.problems.map((problem, i) => {
            const { name: quoted, file, text } = partsOf(problem);
            const name = quoted?.replace(/^"(.*)"$/, '$1');
            const href = file ? editorAddress(file, branch, paths) : null;
            return h(
              'li',
              { key: i, style: { margin: '0 0 6px' } },
              name ? (href ? h('a', { href, style: { color: 'inherit', fontWeight: 600 } }, name) : h('strong', null, name)) : null,
              name ? ': ' : null,
              text
            );
          })
        ),
        h('p', { style: { margin: '8px 0 0' } }, 'Then save again: the shop updates about 3 minutes later.'),
        forFern(status)
      );
    }

    const fern = status.alerts
      ? status.state === 'failed'
        ? ' Fern is emailed about it automatically.'
        : ' If it doesn’t sort itself out, Fern is emailed automatically.'
      : ' If it’s still like this in a few minutes, let Fern know.';
    return h(
      Card,
      { tone: 'caution', title: 'Your latest save isn’t on the shop yet', onHide: () => setFolded(true) },
      h(
        'p',
        { style: { margin: '6px 0 0' } },
        status.state === 'failed'
          ? 'Something went wrong while publishing it — not with anything you did. '
          : 'It’s taking longer than usual. ',
        unchanged,
        fern
      ),
      forFern(status)
    );
  })();

  return ui ? createPortal(ui, root ?? document.body) : null;
}
