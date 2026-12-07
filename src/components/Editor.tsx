/**
 * The editor: Keystatic's admin app, built from the content model in
 * keystatic.config.ts. It runs entirely in the browser. In development it
 * reads and writes the files in this checkout; on a deployed site it signs in
 * with GitHub and every Save is a commit to that site's own branch.
 *
 * Beside it, on a deployed site, the publish bar: whether the shop is showing
 * the latest Save, and if not, why (PublishBar.ts).
 *
 * This is the only React on the site, and it is only on /keystatic.
 */
import { makePage } from '@keystatic/astro/ui';
import { createElement as h, Fragment } from 'react';
import config from '../../keystatic.config.ts';
import { keepEditorOnBranch } from '../lib/editor-branch.ts';
import { PublishBar, type FilePaths } from './PublishBar.ts';

/* The page says which branch this site's editor works on, and whether to label
   it (src/pages/keystatic.astro). Both are settled here, when this file loads:
   before the editor starts and reads its address. */
const page = typeof document === 'undefined' ? {} : document.documentElement.dataset;
const branch = page.editorBranch;
const label = page.editorLabel;
const onGitHub = config.storage.kind === 'github' && Boolean(branch);

if (onGitHub && branch) keepEditorOnBranch(branch);

/* The name in the editor's corner: "bolder — staging" on staging, so nobody
   has to wonder which of the two editors they are in. */
const labelled = label
  ? { ...config, ui: { ...config.ui, brand: { ...config.ui?.brand, name: `${config.ui?.brand?.name ?? 'bolder'} — ${label}` } } }
  : config;

const Keystatic = makePage(labelled);

/* Where each content file is opened in the editor, so the bar can link a
   problem to the piece or page it is about. */
const paths: FilePaths = {
  collections: Object.fromEntries(Object.entries(config.collections ?? {}).map(([key, c]) => [key, c.path ?? ''])),
  singletons: Object.fromEntries(Object.entries(config.singletons ?? {}).map(([key, s]) => [key, s.path ?? ''])),
};

export function Editor() {
  return h(Fragment, null, h(Keystatic), onGitHub && branch ? h(PublishBar, { branch, paths }) : null);
}
