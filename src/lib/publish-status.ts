/**
 * "Is the shop showing my saves?" — the answer the editor's publish bar shows
 * (src/components/PublishBar.tsx), as the Worker gives it (worker/publish.ts).
 *
 * Pure: shared by the Worker and the browser.
 */

export type PublishState =
  /** The newest save is what customers see. */
  | 'live'
  /** The newest save is being checked and built: usually about three minutes. */
  | 'publishing'
  /** The newest save's publish run failed. Nothing was deployed; the shop is as it was. */
  | 'failed'
  /** Not live, and taking far longer than a publish takes, for a reason nobody has reported. */
  | 'stuck';

export interface PublishStatus {
  state: PublishState;
  /** When the newest save customers see was made. */
  liveSince: string | null;
  /** When the oldest save that is not live yet was made, when known. */
  waitingSince: string | null;
  /** The content check's reasons, one per problem, in Samantha's words. Empty when it was not the content. */
  problems: string[];
  /** For a failure that is not the content: what GitHub said, for Fern. */
  technical: string[];
  /** The publish run, for Fern. */
  run: string | null;
  /** False when GitHub would not show the publish checks: the editor's GitHub App needs "Checks: Read-only". */
  checks: boolean;
  /** True when Fern is emailed by the shop itself while saves stay unpublished (worker/watch.ts). */
  alerts: boolean;
}

/** How long a publish may take before the bar stops calling it "publishing". */
export const STUCK_AFTER_MS = 20 * 60 * 1000;

/** Where a content file is opened in the editor, from the paths in keystatic.config.ts. */
export function editorAddress(
  file: string,
  branch: string,
  paths: { collections: Record<string, string>; singletons: Record<string, string> }
): string | null {
  const base = `/keystatic/branch/${encodeURIComponent(branch)}`;
  const bare = file.replace(/\.(mdoc|yaml|yml|json|md)$/, '');
  for (const [key, path] of Object.entries(paths.collections)) {
    const folder = path.replace(/\*+$/, '');
    if (folder && bare.startsWith(folder) && !bare.slice(folder.length).includes('/')) {
      return `${base}/collection/${encodeURIComponent(key)}/item/${encodeURIComponent(bare.slice(folder.length))}`;
    }
  }
  for (const [key, path] of Object.entries(paths.singletons)) {
    if (bare === path.replace(/\/$/, '')) return `${base}/singleton/${encodeURIComponent(key)}`;
  }
  return null;
}
