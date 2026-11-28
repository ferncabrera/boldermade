/**
 * The editor: Keystatic's admin app, built from the content model in
 * keystatic.config.ts. It runs entirely in the browser. In development it
 * reads and writes the files in this checkout; on the deployed site it signs
 * in with GitHub and every Save is a commit.
 *
 * This is the only React on the site, and it is only on /keystatic.
 */
import { makePage } from '@keystatic/astro/ui';
import config from '../../keystatic.config.ts';

export const Editor = makePage(config);
