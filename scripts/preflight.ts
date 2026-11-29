/**
 * Pre-deploy gate. Fails on anything that must not reach production.
 * Run before `wrangler deploy`.
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const fail: string[] = [];
const warn: string[] = [];

// `--content-only` skips the checks that only matter when something is about
// to be deployed (Cloudflare ids), so a pull request can be checked before the
// Cloudflare side exists.
const contentOnly = process.argv.includes('--content-only');

// 1. Shipping options. "Not final" warns rather than blocks, because what is
//    there is still charged correctly; it is a reminder that something is missing.
const shippingPath = join(ROOT, 'src/generated/shipping.json');
if (existsSync(shippingPath)) {
  const shipping = JSON.parse(readFileSync(shippingPath, 'utf8'));
  if (shipping.provisional) {
    warn.push(
      'Shipping options are marked as not final (provisional: true).\n' +
      '      The note at the top of content/settings/shipping.yaml says what is missing.'
    );
  }
} else {
  fail.push('src/generated/shipping.json missing. Run: npm run build:catalog');
}

// 1b. The frozen catalog must exist, or checkout has no prices to resolve.
if (!existsSync(join(ROOT, 'src/generated/catalog.json'))) {
  fail.push('src/generated/catalog.json missing. Run: npm run build:catalog');
}

// 2. KV namespace must be bound for the sold-out guard.
const wrangler = readFileSync(join(ROOT, 'wrangler.toml'), 'utf8');
if (!contentOnly && wrangler.includes('PLACEHOLDER_CREATE_WITH_WRANGLER')) {
  fail.push('KV namespace id is a placeholder. Run: wrangler kv namespace create SOLD');
}
if (!contentOnly && process.env.NOINDEX === '1' && wrangler.includes('PLACEHOLDER_STAGING_KV_ID')) {
  fail.push(
    'The staging KV namespace has not been created.\n' +
    '    Run: npx wrangler kv namespace create SOLD --env staging\n' +
    '    and paste the id it prints into [env.staging] in wrangler.toml.'
  );
}

// 3. Draft policy pages must be signed off.
const builtPages = join(ROOT, 'dist');
if (existsSync(builtPages)) {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? (e.name.startsWith('_') ? [] : walk(join(dir, e.name))) : e.name.endsWith('.html') ? [join(dir, e.name)] : []
    );
  for (const file of walk(builtPages)) {
    if (readFileSync(file, 'utf8').includes('data-notice="draft"')) {
      warn.push(`${file.slice(builtPages.length).replace(/(\/index)?\.html$/, '') || '/'} still shows a draft banner`);
    }
  }
}

// 4. Photographs. They live in the repository (src/assets) and are resized at
//    build time, so the checks are about files on disk.
//      - a path in content with no file behind it  -> fail (broken page)
//      - a published piece with no photo at all    -> fail
//      - a file nothing points at                  -> warn (dead weight in git)
//      - a very large original                     -> warn (slow clone, slow build)
//      - alt text that only repeats the title      -> warn (SEO + accessibility)
const CONTENT = join(ROOT, 'content');
const ASSETS = join(ROOT, 'src/assets');
const MAX_ORIGINAL_BYTES = 4 * 1024 * 1024;

const filesUnder = (dir: string, keep: (name: string) => boolean): string[] =>
  !existsSync(dir)
    ? []
    : readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? filesUnder(join(dir, e.name), keep) : keep(e.name) ? [join(dir, e.name)] : []
      );

const referenced = new Set<string>();
const missingFiles: string[] = [];
let alts = 0;
let weakAlts = 0;

for (const file of filesUnder(CONTENT, (n) => /\.(mdoc|yaml)$/.test(n))) {
  const text = readFileSync(file, 'utf8');
  const name = file.slice(CONTENT.length + 1);
  const frontmatter = file.endsWith('.mdoc') ? (text.split(/^---\s*$/m)[1] ?? '') : text;
  const title = (/^title:\s*"?(.*?)"?\s*$/m.exec(frontmatter)?.[1] ?? '').toLowerCase();
  const published = /^status:\s*published\s*$/m.test(frontmatter);

  let photos = 0;
  for (const m of frontmatter.matchAll(/^\s*(?:-\s+)?image:\s*"?(\/src\/assets\/[^"\n]+?)"?\s*$/gm)) {
    photos++;
    const path = m[1]!;
    referenced.add(path);
    if (!existsSync(join(ROOT, path))) missingFiles.push(`${name} -> ${path}`);
  }
  if (name.startsWith('products/') && published && photos === 0) {
    fail.push(`${name} is published but has no photo`);
  }
  if (name.startsWith('products/') && published) {
    for (const m of frontmatter.matchAll(/^\s*alt:\s*"?(.*?)"?\s*$/gm)) {
      alts++;
      const alt = (m[1] ?? '').toLowerCase().replace(/, alternate view$/, '').trim();
      if (!alt || alt === title) weakAlts++;
    }
  }
}
if (missingFiles.length) {
  fail.push(`${missingFiles.length} photo(s) are named in content but missing from src/assets, e.g. ${missingFiles[0]}`);
}
if (weakAlts) {
  warn.push(`${weakAlts}/${alts} photo descriptions on published pieces are blank or only repeat the title`);
}

const onDisk = filesUnder(ASSETS, (n) => /\.(jpe?g|png|webp|avif)$/i.test(n));
const orphans = onDisk.filter((f) => !referenced.has(f.slice(ROOT.length)));
if (orphans.length) {
  warn.push(`${orphans.length} photo file(s) in src/assets are not used by any page, e.g. ${orphans[0]!.slice(ROOT.length + 1)}`);
}
const heavy = onDisk.filter((f) => statSync(f).size > MAX_ORIGINAL_BYTES);
if (heavy.length) {
  warn.push(
    `${heavy.length} photo(s) are over 4 MB, e.g. ${heavy[0]!.slice(ROOT.length + 1)}.\n` +
    '      Expected for photos saved in the editor, which stay as uploaded (each build shrinks its own copy).\n' +
    '      A photo added by hand should be shrunk before it is committed: npm run images:shrink -- <its folder>'
  );
}

// 6a. dist/ must match the environment being deployed. Shipping a staging
//     build to production silently de-indexes the whole site; shipping a
//     production build to staging leaks it to Google.
const robotsPath = join(ROOT, 'dist/robots.txt');
if (existsSync(robotsPath)) {
  const builtStaging = /Disallow: \/\s*$/m.test(readFileSync(robotsPath, 'utf8'));
  const wantStaging = process.env.NOINDEX === '1';
  if (builtStaging !== wantStaging) {
    fail.push(
      builtStaging
        ? 'dist/ is a STAGING build (robots.txt disallows everything) but NOINDEX is not set.\n' +
          '    Deploying this to production would de-index the site. Run: npm run build'
        : 'dist/ is a PRODUCTION build but NOINDEX=1 is set.\n' +
          '    Deploying this to staging would expose it to Google. Run: npm run build:staging'
    );
  }
}

// 6b. Nothing private may sit in the folder that is published as-is.
for (const name of ['.dev.vars', '.env', 'wrangler.toml', '_worker.js']) {
  if (existsSync(join(ROOT, 'dist', name))) fail.push(`dist/${name} would be publicly downloadable. Remove it and rebuild.`);
}

// 7. The forms' spam check is optional. Say so when it is off, so that it is a
//    decision rather than an oversight.
const formPage = join(ROOT, 'dist/custom-work/index.html');
if (existsSync(formPage) && !readFileSync(formPage, 'utf8').includes('cf-turnstile')) {
  warn.push(
    'The forms have no Turnstile check (PUBLIC_TURNSTILE_SITE_KEY is not set).\n' +
    '      They still have a per-visitor rate limit, a honeypot and a same-site rule.'
  );
}

// 8. Analytics is optional too, and never on a staging build. On a production
//    build with none, say so: nobody would be counting visits.
const homePage = join(ROOT, 'dist/index.html');
if (process.env.NOINDEX !== '1' && existsSync(homePage)) {
  const home = readFileSync(homePage, 'utf8');
  if (!home.includes('cloudflareinsights.com') && !home.includes('googletagmanager.com')) {
    warn.push(
      'This build counts no visits: neither PUBLIC_CF_ANALYTICS_TOKEN nor PUBLIC_GA_MEASUREMENT_ID is set.\n' +
      '      docs/DEPLOY.md, "Analytics", has the two five-minute setups.'
    );
  }
}

if (warn.length) {
  console.log('\nWarnings:');
  for (const w of warn) console.log(`  ! ${w}`);
}
if (fail.length) {
  console.error('\nPREFLIGHT FAILED:');
  for (const f of fail) console.error(`  ✗ ${f}`);
  console.error('');
  process.exit(1);
}
console.log('\n✓ Preflight passed\n');
