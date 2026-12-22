import { describe as group, expect, it } from 'vitest';
import {
  buildSeo, canonical, describe, FALLBACK_DESCRIPTION, MIN_DESCRIPTION, organizationLd, pieceDescription, websiteLd,
} from '../../src/lib/seo.ts';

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

group('the home page’s title', () => {
  const home = (title: string) => buildSeo({ title, description: '', path: '/' }).title;

  it('is the Search title written in the editor', () => {
    expect(home('bolder: silver rings made in Toronto')).toBe('bolder: silver rings made in Toronto');
  });

  it('is the shop’s usual line while that box is empty', () => {
    for (const empty of ['', '  ']) expect(home(empty)).toBe('bolder — handmade statement rings');
  });

  it('always has the shop’s name in it', () => {
    expect(home('Silver rings made in Toronto')).toBe('Silver rings made in Toronto — bolder');
    expect(home('Boldermade rings')).toBe('Boldermade rings');
  });
});

group('what Google is told about the shop', () => {
  const instagram = 'https://www.instagram.com/boldermade';

  it('includes its logo and its own pages elsewhere', () => {
    expect(organizationLd([instagram, ''])).toMatchObject({
      name: 'bolder',
      logo: 'https://www.boldermade.ca/logo.png',
      sameAs: [instagram],
    });
  });

  it('leaves out pages elsewhere when none are set', () => {
    expect(organizationLd(['', ''])).not.toHaveProperty('sameAs');
  });

  it('gives the names only this shop has, and the home page’s exact address', () => {
    expect(organizationLd([]).alternateName).toBe('boldermade');
    expect(websiteLd()).toMatchObject({ name: 'bolder', alternateName: ['boldermade', 'boldermade.ca'], url: canonical('/') });
  });
});
