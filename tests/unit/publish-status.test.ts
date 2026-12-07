import { describe as group, expect, it } from 'vitest';
import config from '../../keystatic.config.ts';
import { editorAddress } from '../../src/lib/publish-status.ts';
import { when } from '../../src/components/PublishBar.ts';

/**
 * The publish bar's two small jobs besides asking: linking a problem to where
 * it is fixed in the editor, and saying when the shop last changed.
 */
const paths = {
  collections: Object.fromEntries(Object.entries(config.collections ?? {}).map(([key, c]) => [key, c.path ?? ''])),
  singletons: Object.fromEntries(Object.entries(config.singletons ?? {}).map(([key, s]) => [key, s.path ?? ''])),
};

group('where a problem is fixed', () => {
  it('a piece, on the branch the editor is on', () => {
    expect(editorAddress('content/products/alien-ring.mdoc', 'main', paths)).toBe('/keystatic/branch/main/collection/products/item/alien-ring');
    expect(editorAddress('content/collections/summer.yaml', 'staging', paths)).toBe('/keystatic/branch/staging/collection/collections/item/summer');
  });

  it('a page or setting', () => {
    expect(editorAddress('content/settings/shipping.yaml', 'main', paths)).toBe('/keystatic/branch/main/singleton/shipping');
    expect(editorAddress('content/site.yaml', 'main', paths)).toBe('/keystatic/branch/main/singleton/site');
  });

  it('nowhere, for a file the editor does not have', () => {
    expect(editorAddress('content/products/nested/x.mdoc', 'main', paths)).toBeNull();
    expect(editorAddress('package.json', 'main', paths)).toBeNull();
  });
});

group('when the shop last changed', () => {
  const now = new Date(2026, 11, 7, 17, 0); // Monday 7 December, 5 p.m., in the browser's own time
  const at = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m).toISOString();

  it('today, yesterday, this week, or a date', () => {
    expect(when(at(7, 14, 53), now)).toMatch(/^today at 2:53/);
    expect(when(at(6, 9, 5), now)).toMatch(/^yesterday at 9:05/);
    expect(when(at(3, 19, 53), now)).toMatch(/^on Thursday at 7:53/);
    expect(when(at(1, 8, 0), now)).toMatch(/^on Tuesday at 8:00/);
    expect(when(new Date(2026, 10, 30, 8, 0).toISOString(), now)).toMatch(/^on November 30 at 8:00/);
  });

  it('nothing, when it is not known', () => {
    expect(when(null, now)).toBeNull();
    expect(when('not a date', now)).toBeNull();
  });
});
