/**
 * Serialises the catalog and shipping config to src/generated/*.json.
 *
 * Two jobs, both before anything is built:
 *
 * 1. CHECK the content. Runs the rules in src/lib/validate.ts and stops with a
 *    readable list if a price, stock count or shipping zone is wrong.
 *
 * 2. FREEZE the catalogue. The checkout Worker must look prices up on the
 *    server, but a Worker has no filesystem and cannot read content/. So the
 *    catalogue is written to JSON here and the Worker imports that.
 *
 * Runs automatically before `dev`, `build` and after `npm install`.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'src/generated');

const { buildCatalog } = await import('../src/lib/catalog.ts');
const { createReader } = await import('@keystatic/core/reader');
const keystaticConfig = (await import('../keystatic.config.ts')).default;

const { validatePieces, validateShipping } = await import('../src/lib/validate.ts');

/** Stops with a list a non-programmer can act on, not a stack trace. */
function stop(heading: string, problems: string[]): never {
  console.error(`\n✗ ${heading}\n`);
  for (const p of problems) console.error(`  • ${p}`);
  console.error('\nNothing was built or published. Fix the above and try again.\n');
  process.exit(1);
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
const problems = [
  ...validatePieces(pieces.map(({ slug, entry }) => ({ slug, ...entry })), collections),
  ...validateShipping(shipping),
];
if (problems.length) stop(`${problems.length} problem${problems.length === 1 ? '' : 's'} in the content.`, problems);

// 3. Freeze it for the Worker.
const catalog = await buildCatalog();
writeFileSync(join(OUT, 'catalog.json'), JSON.stringify(catalog, null, 2), 'utf8');
const variants = catalog.reduce((n, c) => n + c.variants.length, 0);
console.log(`✓ catalog.json — ${catalog.length} products, ${variants} variants`);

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
