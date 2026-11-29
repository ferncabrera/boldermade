/**
 * Brings oversized photographs in src/assets down to a sensible size, in place.
 *
 *   npm run images:shrink                                  everything too large
 *   npm run images:shrink -- src/assets/products/<slug>    only that folder (or file)
 *   npm run images:shrink -- --check                       report only; exit 1 if anything is too large
 *
 * Why: a phone photo is 4–12 MB and 4000+ pixels wide. The site never shows a
 * photo wider than 1920px, so the rest is weight in the repository — slower
 * clones, slower builds. It also carries the phone's metadata, which can
 * include where the picture was taken. Re-encoding drops that.
 *
 * The publish workflow runs this on its own copy before every build and commits
 * nothing, so photos uploaded in the editor stay in the repository as uploaded
 * (a commit rewriting them would change a piece under Samantha's open editor).
 * When adding photos by hand or with Claude, run it on the new photos' folder
 * before committing, so their originals never enter the history.
 *
 * A photo is rewritten at most once: afterwards it is inside the limits and is
 * never touched again.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = join(ROOT, 'src/assets');

/** Longest edge kept. Pages never request more than 1920px; 2500 matches what the Squarespace sync downloads. */
const MAX_EDGE = 2500;

const check = process.argv.includes('--check');

/** Folders or files to look at, relative to the repository; all of src/assets if none. */
const targets = process.argv.slice(2).filter((a) => !a.startsWith('--')).map((a) => join(ROOT, a));
for (const t of targets) {
  if (!t.startsWith(ASSETS)) {
    console.error(`${relative(ROOT, t)} is not under src/assets.`);
    process.exit(2);
  }
}

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : /\.(jpe?g|png|webp)$/i.test(e.name) ? [join(dir, e.name)] : []
  );

const mb = (bytes: number) => `${(bytes / 1_048_576).toFixed(1)} MB`;

/**
 * True when the photo's EXIF block points at a GPS section (tag 0x8825 in the
 * first directory). Most exported images carry a harmless EXIF stub, so "has
 * EXIF" alone is not a reason to rewrite a file.
 */
function hasGps(exif: Buffer | undefined): boolean {
  if (!exif) return false;
  const tiff = exif.subarray(0, 6).toString('latin1') === 'Exif\0\0' ? exif.subarray(6) : exif;
  if (tiff.length < 14) return false;
  const little = tiff.toString('latin1', 0, 2) === 'II';
  const u16 = (o: number) => (little ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o: number) => (little ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  try {
    const dir = u32(4);
    const entries = u16(dir);
    for (let i = 0; i < entries; i++) if (u16(dir + 2 + i * 12) === 0x8825) return true;
  } catch {
    /* a truncated block: nothing readable, so nothing to leak */
  }
  return false;
}

let changed = 0;
let saved = 0;

const files = (targets.length ? targets : [ASSETS]).flatMap((t) => (statSync(t).isDirectory() ? walk(t) : [t]));

for (const file of files) {
  const before = statSync(file).size;
  const input = readFileSync(file);
  const meta = await sharp(input).metadata();
  const edge = Math.max(meta.width ?? 0, meta.height ?? 0);
  const hasLocation = hasGps(meta.exif);

  // Only these two things trigger a rewrite, and a rewritten file has neither,
  // so a photo is re-encoded at most once. (Re-compressing on file size alone
  // would chew the same photo again on every run.)
  if (edge <= MAX_EDGE && !hasLocation) continue;

  const name = relative(ROOT, file);
  if (check) {
    console.log(`  ${name}  ${meta.width}×${meta.height}, ${mb(before)}${hasLocation ? ', records where it was taken' : ''}`);
    changed++;
    continue;
  }

  // .rotate() with no argument bakes in the camera's orientation before the
  // metadata that recorded it is dropped; otherwise portraits turn sideways.
  const pipeline = sharp(input).rotate().resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true });
  const output =
    meta.format === 'png' ? await pipeline.png({ compressionLevel: 9 }).toBuffer()
    : meta.format === 'webp' ? await pipeline.webp({ quality: 88 }).toBuffer()
    : await pipeline.jpeg({ quality: 88, mozjpeg: true }).toBuffer();

  writeFileSync(file, output);
  changed++;
  saved += before - output.length;
  console.log(`  ${name}  ${mb(before)} -> ${mb(output.length)}`);
}

if (check) {
  console.log(changed ? `\n${changed} photo(s) should be shrunk. Run: npm run images:shrink\n` : 'All photos are within limits.');
  process.exit(changed ? 1 : 0);
}
console.log(changed ? `\nShrunk ${changed} photo(s), saving ${mb(saved)}.` : 'Nothing to shrink.');
