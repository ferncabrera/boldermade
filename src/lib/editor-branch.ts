/**
 * Which branch each site's editor works on, and keeping it there.
 *
 * There are two sites, each built from its own branch, and each with its own
 * editor at /keystatic:
 *
 *   the live shop   www.boldermade.ca       built from `main`
 *   staging         staging.boldermade.ca   built from `staging`
 *
 * A Save in an editor is a commit to a branch, and the editor will work on any
 * branch of the repository: it keeps the branch in its address
 * (/keystatic/branch/<branch>/…), opens the repository's default branch when
 * given none, and has a menu for switching. Left alone, staging's editor would
 * open `main` and its saves would go live; and the live shop's editor could be
 * switched to `staging`, where a save never reaches the shop.
 *
 * So each build's editor is held to its own branch. This is what keeps a test
 * piece made on staging out of the real shop.
 */
export const LIVE_BRANCH = 'main';
export const STAGING_BRANCH = 'staging';

/** The branch a build's editor saves to. `noindex` is the build's NOINDEX setting: "1" marks a staging build. */
export function editorBranch(noindex: string | undefined): string {
  return noindex === '1' ? STAGING_BRANCH : LIVE_BRANCH;
}

/**
 * Where an editor address belongs, for an editor that works on `branch` only.
 * The same address back if it is already there, or is not on a branch at all
 * (the editor's set-up pages).
 */
export function onBranch(pathname: string, branch: string): string {
  const home = `/keystatic/branch/${encodeURIComponent(branch)}`;
  if (/^\/keystatic\/?$/.test(pathname)) return home;
  const elsewhere = /^\/keystatic\/branch\/[^/]+(\/.*)?$/.exec(pathname);
  if (!elsewhere) return pathname;
  if (pathname === home || pathname.startsWith(`${home}/`)) return pathname;
  return home + (elsewhere[1] ?? '');
}

/**
 * Hold this page's editor to `branch`. Browser only; call it once, before the
 * editor starts.
 *
 * Before the editor has read its address, a wrong one is simply corrected.
 * After that, any move to another branch (the editor's branch menu, a link, the
 * back button) reloads the page on the right one, so the editor starts again
 * from an address it can trust rather than being steered while it runs.
 */
export function keepEditorOnBranch(branch: string): void {
  const moves = { pushState: history.pushState, replaceState: history.replaceState };
  const wanted = () => {
    const path = onBranch(location.pathname, branch);
    return path === location.pathname ? null : path + location.search + location.hash;
  };

  const first = wanted();
  if (first) moves.replaceState.call(history, null, '', first);

  const comeBack = () => {
    const url = wanted();
    if (url) location.replace(url);
  };
  for (const move of ['pushState', 'replaceState'] as const) {
    history[move] = function (this: History, ...args: Parameters<History['pushState']>) {
      moves[move].apply(this, args);
      comeBack();
    };
  }
  addEventListener('popstate', comeBack);
}
