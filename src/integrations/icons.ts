import type { AstroIntegration } from 'astro';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { parse } from 'yaml';

/**
 * Browser-tab and home-screen icons, and the logo Google is given, all cut from
 * the logo in the editor.
 *
 * Runs when Astro starts (dev and build), and writes four files into public/:
 *
 *   favicon.ico            48px — what browsers and crawlers ask for unprompted
 *   favicon.png            96px — Google wants a multiple of 48
 *   apple-touch-icon.png  180px — on the page background; iOS turns transparency black
 *   logo.png             512px — named in the shop's structured data (src/lib/seo.ts);
 *                                no page loads it
 *
 * They are derived files, so they are git-ignored: change the logo in Keystatic
 * and the icons follow on the next build. With no logo, the "b" mark in
 * src/integrations/fallback-icon.svg is used instead.
 */
const PAGE_BACKGROUND = '#fbfaf9';
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

export function iconsIntegration(): AstroIntegration {
  return {
    name: 'bolder:icons',
    hooks: {
      'astro:config:setup': async ({ logger }) => {
        const root = process.cwd();
        const site = parse(readFileSync(join(root, 'content/site.yaml'), 'utf8')) as { logo?: { image?: string } };
        const logo = site.logo?.image ? join(root, site.logo.image) : '';
        const source = logo && existsSync(logo) ? logo : join(root, 'src/integrations/fallback-icon.svg');

        const square = (size: number) =>
          sharp(source, { density: 300 }).resize(size, size, { fit: 'contain', background: CLEAR });

        const out = join(root, 'public');
        mkdirSync(out, { recursive: true }); // nothing else lives there, so git does not keep it
        writeFileSync(join(out, 'favicon.png'), await square(96).png().toBuffer());
        writeFileSync(join(out, 'favicon.ico'), ico(await square(48).png().toBuffer(), 48));
        writeFileSync(join(out, 'logo.png'), await square(512).png().toBuffer());
        // Resize first, then lay the result on the page colour, so the logo's
        // own transparent corners are filled as well as the padding.
        writeFileSync(
          join(out, 'apple-touch-icon.png'),
          await sharp(await square(180).png().toBuffer()).flatten({ background: PAGE_BACKGROUND }).png().toBuffer()
        );
        logger.info(`icons written from ${source.slice(root.length + 1)}`);
      },
    },
  };
}

/** An .ico is a 22-byte directory in front of a PNG. */
function ico(png: Buffer, size: number): Buffer {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2); // type: icon
  head.writeUInt16LE(1, 4); // one image
  head.writeUInt8(size, 6);
  head.writeUInt8(size, 7);
  head.writeUInt16LE(1, 10); // colour planes
  head.writeUInt16LE(32, 12); // bits per pixel
  head.writeUInt32LE(png.length, 14);
  head.writeUInt32LE(22, 18); // offset of the PNG
  return Buffer.concat([head, png]);
}
