/**
 * Serialises the catalog and shipping config to src/generated/*.json.
 *
 * Two jobs, both before anything is built:
 *
 * 1. CHECK the content. Runs the rules in src/lib/validate.ts and stops with a
 *    readable list if a price, stock count or shipping zone is wrong.
 *
 *    Something worth fixing that cannot hurt a customer (a piece still listing
 *    a deleted collection) is a NOTE instead: printed, and published anyway.
 *
 * 2. FREEZE the catalogue. The checkout Worker must look prices up on the
 *    server, but a Worker has no filesystem and cannot read content/. So the
 *    catalogue is written to JSON here and the Worker imports that, with the
 *    commit it was made from (build.json), so the Worker knows which saves it
 *    is serving.
 *
 * On GitHub, every problem and note is also printed as an annotation, which
 * GitHub keeps on the run: that is where the editor's publish bar reads why a
 * save is not live (src/lib/annotations.ts).
 *
 * Runs automatically before `dev`, `build` and after `npm install`.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'src/generated');

const { buildCatalog } = await import('../src/lib/catalog.ts');
const { createReader } = await import('@keystatic/core/reader');
const keystaticConfig = (await import('../keystatic.config.ts')).default;

const { notePieces, validatePieces, validateShipping } = await import('../src/lib/validate.ts');
const { annotation, NOTE_TITLE, PROBLEM_TITLE } = await import('../src/lib/annotations.ts');

const ON_GITHUB = process.env.GITHUB_ACTIONS === 'true';

/** Stops with a list a non-programmer can act on, not a stack trace. */
function stop(heading: string, problems: string[]): never {
  console.error(`\n✗ ${heading}\n`);
  for (const p of problems) console.error(`  • ${p}`);
  console.error('\nNothing was built or published. Fix the above and try again.\n');
  if (ON_GITHUB) console.log(annotation('error', PROBLEM_TITLE, problems));
  process.exit(1);
}

/**
 * The commit this content was checked out at and when it was made, and the
 * branch it was published from: set only on a run that deploys (a push to
 * `main` or `staging`, or a manual run on one), never on a pull request or a
 * laptop.
 */
function builtFrom(): { commit: string | null; committedAt: string | null; branch: string | null } {
  const ref = process.env.GITHUB_REF_NAME ?? '';
  const deploying = ['push', 'workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME ?? '');
  const branch = deploying && (ref === 'main' || ref === 'staging') ? ref : null;
  try {
    const [commit = '', date = ''] = execFileSync('git', ['log', '-1', '--format=%H%n%cI'], { cwd: ROOT, encoding: 'utf8' })
      .trim()
      .split('\n');
    const at = Date.parse(date);
    return {
      commit: /^[0-9a-f]{40}$/.test(commit) ? commit : null,
      committedAt: Number.isNaN(at) ? null : new Date(at).toISOString(),
      branch,
    };
  } catch {
    return { commit: null, committedAt: null, branch };
  }
}

mkdirSync(OUT, { recursive: true });
const reader = createReader(ROOT, keystaticConfig);

// 1. Read everything. Keystatic refuses a file that does not fit its fields
//    (a misspelt status, text where a number belongs, broken YAML); report
//    that as what it is.
let pieces, collections, shipping, site;
try {
  [pieces, collections, shipping, site] = await Promise.all([
    reader.collections.products.all(),
    reader.collections.collections.list(),
    reader.singletons.shipping.read(),
    reader.singletons.site.read(),
  ]);
} catch (err) {
  stop('A content file could not be read.', [err instanceof Error ? err.message : String(err)]);
}
if (!shipping) stop('Content is missing.', ['content/settings/shipping.yaml does not exist.']);
if (!site) stop('Content is missing.', ['content/site.yaml does not exist.']);

// 2. Check what the editor cannot: prices that are plausible, stock that means
//    something, zones that do not overlap.
const raw = pieces.map(({ slug, entry }) => ({ slug, ...entry }));
const problems = [...validatePieces(raw), ...validateShipping(shipping)];
if (problems.length) stop(`${problems.length} problem${problems.length === 1 ? '' : 's'} in the content.`, problems);

const notes = notePieces(raw, collections);
if (notes.length) {
  console.warn(`\n⚠ ${notes.length} note${notes.length === 1 ? '' : 's'} — published anyway:\n`);
  for (const n of notes) console.warn(`  • ${n}`);
  console.warn('');
  if (ON_GITHUB) console.log(annotation('warning', NOTE_TITLE, notes));
}

// 3. Freeze it for the Worker.
const catalog = await buildCatalog();
writeFileSync(join(OUT, 'catalog.json'), JSON.stringify(catalog, null, 2), 'utf8');
const variants = catalog.reduce((n, c) => n + c.variants.length, 0);
console.log(`✓ catalog.json — ${catalog.length} products, ${variants} variants`);

const build = builtFrom();
writeFileSync(join(OUT, 'build.json'), JSON.stringify(build, null, 2), 'utf8');
console.log(`✓ build.json — ${build.commit ? `commit ${build.commit.slice(0, 7)} of ${build.committedAt}` : 'not a git checkout'}`);

const config = {
  provisional: shipping.provisional,
  options: shipping.options.map((o) => ({
    label: o.label,
    countries: [...o.countries],
    regions: [...o.regions],
    perOrder: o.perOrder,
    perItem: o.perItem ?? 0,
    pickup: o.pickup,
    note: (o.note ?? '').trim(),
  })),
  byQuote: shipping.byQuote.map((q) => ({ countries: [...q.countries], note: q.note.replace(/\s+/g, ' ').trim() })),
};
writeFileSync(join(OUT, 'shipping.json'), JSON.stringify(config, null, 2), 'utf8');
console.log(
  `✓ shipping.json — ${config.options.length} options, ${config.byQuote.length} by quote` +
    (config.provisional ? '  (NOT FINAL)' : '')
);

// What the Worker needs from the rest of the content: where to send people
// when a form cannot be delivered, and the returns line for the payment page.
const returns = await reader.singletons.returnsPolicy.read();
writeFileSync(
  join(OUT, 'site.json'),
  JSON.stringify(
    { contactEmail: site.contactEmail, checkoutNote: (returns?.checkoutNote ?? '').replace(/\s+/g, ' ').trim() },
    null,
    2
  ),
  'utf8'
);
console.log('✓ site.json');
