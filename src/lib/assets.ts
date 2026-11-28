/**
 * Repo photos -> optimised, responsive images.
 *
 * Photos are committed under src/assets (that is where Keystatic uploads them)
 * and resized at BUILD time by Astro's image pipeline. Nothing is resized at
 * request time, so there is no image Worker, no storage bucket, and no monthly
 * transformation allowance to run out of.
 *
 * Vite-only (it uses import.meta.glob and astro:assets), so it must not be
 * imported from Node scripts. Content paths come from src/lib/catalog.ts.
 */
import type { ImageMetadata } from 'astro';
import { getImage } from 'astro:assets';

const files = import.meta.glob<ImageMetadata>('/src/assets/**/*.{jpg,jpeg,png,webp,avif}', {
  eager: true,
  import: 'default',
});

export interface ResponsiveImage {
  src: string;
  srcset: string;
  width: number;
  height: number;
}

/** `undefined` when the file is not in the repo — callers render a placeholder. */
export function resolveAsset(path: string | null | undefined): ImageMetadata | undefined {
  if (!path) return undefined;
  return files[path.startsWith('/') ? path : `/${path}`];
}

export const GRID_WIDTHS = [320, 480, 640, 960];
export const GALLERY_WIDTHS = [640, 960, 1280, 1920];

/**
 * One WebP per requested width, never upscaled. WebP alone is deliberate: every
 * current browser supports it, and adding AVIF multiplies build time for a few
 * percent of bytes.
 */
export async function responsive(
  path: string | null | undefined,
  widths: number[],
  options: { quality?: number } = {}
): Promise<ResponsiveImage | undefined> {
  const meta = resolveAsset(path);
  if (!meta) return undefined;

  const usable = [...new Set(widths.map((w) => Math.min(w, meta.width)))].sort((a, b) => a - b);
  const variants = await Promise.all(
    usable.map(async (width) => ({
      width,
      image: await getImage({ src: meta, width, format: 'webp', quality: options.quality ?? 80 }),
    }))
  );
  const largest = variants[variants.length - 1]!;

  return {
    src: largest.image.src,
    srcset: variants.map((v) => `${v.image.src} ${v.width}w`).join(', '),
    width: largest.width,
    height: Math.round((largest.width / meta.width) * meta.height),
  };
}

/** A single fixed-size rendition (thumbnails, the cart drawer). */
export async function thumbnail(path: string | null | undefined, width: number): Promise<string> {
  const meta = resolveAsset(path);
  if (!meta) return '';
  return (await getImage({ src: meta, width: Math.min(width, meta.width), format: 'webp', quality: 78 })).src;
}

/** JPEG, because some link-preview scrapers still will not take WebP. */
export async function socialImage(path: string | null | undefined): Promise<string> {
  const meta = resolveAsset(path);
  if (!meta) return '';
  return (await getImage({ src: meta, width: Math.min(1200, meta.width), format: 'jpg', quality: 82 })).src;
}
