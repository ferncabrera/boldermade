import { describe as group, expect, it } from 'vitest';
import { buildSeo, describe, FALLBACK_DESCRIPTION, MIN_DESCRIPTION, pieceDescription } from '../../src/lib/seo.ts';

group('a page’s description', () => {
  it('is the page’s own words when there are enough of them', () => {
    const written = 'Learn about bolder, customization options, and the artist’s design philosophy.';
    expect(describe(written)).toBe(written);
  });

  it('is never empty: a page with none says what the shop is', () => {
    for (const nothing of [undefined, '', '   ', '\n']) expect(describe(nothing)).toBe(FALLBACK_DESCRIPTION);
    expect(buildSeo({ title: 'Shop', description: '', path: '/shop' }).description).toBe(FALLBACK_DESCRIPTION);
  });

  it('keeps a few words, but adds enough to be useful', () => {
    expect(describe('test')).toBe(`test. ${FALLBACK_DESCRIPTION}`);
    expect(describe('Sterling silver.')).toBe(`Sterling silver. ${FALLBACK_DESCRIPTION}`);
  });

  it('a piece with no description of its own is described by its name', () => {
    expect(pieceDescription('', 'opal shark sz 10')).toBe('opal shark sz 10, handmade by bolder in Toronto.');
    expect(pieceDescription('test', 'test')).toBe('test. test, handmade by bolder in Toronto.');
  });

  it('is always long enough for the publish check, whatever the content', () => {
    for (const written of ['', 'x', 'a ring', 'Tiny.']) {
      expect(describe(written).length, written).toBeGreaterThanOrEqual(MIN_DESCRIPTION);
      expect(pieceDescription(written, 'x').length, written).toBeGreaterThanOrEqual(MIN_DESCRIPTION);
    }
  });
});
