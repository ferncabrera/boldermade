/**
 * The editor: Keystatic's admin app, built from the content model in
 * keystatic.config.ts. It runs entirely in the browser. In development it
 * reads and writes the files in this checkout; on a deployed site it signs in
 * with GitHub and every Save is a commit to that site's own branch.
 *
 * This is the only React on the site, and it is only on /keystatic.
 */
import { makePage } from '@keystatic/astro/ui';
import config from '../../keystatic.config.ts';
import { keepEditorOnBranch } from '../lib/editor-branch.ts';

/* The page says which branch this site's editor works on, and whether to label
   it (src/pages/keystatic.astro). Both are settled here, when this file loads:
   before the editor starts and reads its address. */
const page = typeof document === 'undefined' ? {} : document.documentElement.dataset;
const branch = page.editorBranch;
const label = page.editorLabel;

if (config.storage.kind === 'github' && branch) keepEditorOnBranch(branch);

/* The name in the editor's corner: "bolder — staging" on staging, so nobody
   has to wonder which of the two editors they are in. */
const labelled = label
  ? { ...config, ui: { ...config.ui, brand: { ...config.ui?.brand, name: `${config.ui?.brand?.name ?? 'bolder'} — ${label}` } } }
  : config;

export const Editor = makePage(labelled);
