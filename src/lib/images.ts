/**
 * Image URLs. Originals live in R2; /img/* resizes on demand.
 *
 * Width is the ONLY knob. Quality and fit are fixed in the route, because every
 * distinct parameter combination is a separately counted transformation and the
 * free allowance is finite — a free-form `q` would let anyone mint thousands.
 */
export const IMAGE_WIDTHS = [160, 200, 320, 480, 640, 960, 1200, 1280, 1920] as const;
export type ImageWidth = (typeof IMAGE_WIDTHS)[number];

export function imgUrl(key: string, width: ImageWidth): string {
  return `/img/${key}?w=${width}`;
}

/** Shop grid and product gallery, covering 1x/2x on common viewports. */
export const GRID_WIDTHS = [320, 480, 640, 960] as const satisfies readonly ImageWidth[];
export const HERO_WIDTHS = [640, 960, 1280, 1920] as const satisfies readonly ImageWidth[];

export function srcSet(key: string, widths: readonly ImageWidth[]): string {
  return widths.map((w) => `${imgUrl(key, w)} ${w}w`).join(', ');
}
