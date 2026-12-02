import { describe as group, expect, it } from 'vitest';
import { editorBranch, onBranch } from '../../src/lib/editor-branch.ts';

/**
 * Two sites, two editors, two branches. A Save on staging must never reach
 * the live shop, and a Save on the live shop must never land where it is not
 * published; so each editor is held to its own branch.
 */
group('which branch a site’s editor saves to', () => {
  it('the live shop’s saves to main, staging’s to staging', () => {
    expect(editorBranch('1')).toBe('staging');
    for (const live of ['0', '', undefined]) expect(editorBranch(live)).toBe('main');
  });
});

group('where an editor address belongs', () => {
  it('opening the editor goes straight to its branch', () => {
    expect(onBranch('/keystatic', 'staging')).toBe('/keystatic/branch/staging');
    expect(onBranch('/keystatic/', 'staging')).toBe('/keystatic/branch/staging');
    expect(onBranch('/keystatic', 'main')).toBe('/keystatic/branch/main');
  });

  it('an address on its own branch is left alone', () => {
    for (const path of [
      '/keystatic/branch/staging',
      '/keystatic/branch/staging/',
      '/keystatic/branch/staging/collection/products',
      '/keystatic/branch/staging/collection/products/item/alien-ring',
      '/keystatic/branch/staging/singleton/shipping',
    ]) {
      expect(onBranch(path, 'staging'), path).toBe(path);
    }
  });

  it('an address on any other branch is brought to its own, at the same place', () => {
    expect(onBranch('/keystatic/branch/main', 'staging')).toBe('/keystatic/branch/staging');
    expect(onBranch('/keystatic/branch/main/collection/products/item/alien-ring', 'staging')).toBe(
      '/keystatic/branch/staging/collection/products/item/alien-ring'
    );
    // The live shop's editor, pointed at staging or at a branch the editor made up.
    expect(onBranch('/keystatic/branch/staging/singleton/site', 'main')).toBe('/keystatic/branch/main/singleton/site');
    expect(onBranch('/keystatic/branch/claude%2Fa-branch/collection/products', 'main')).toBe(
      '/keystatic/branch/main/collection/products'
    );
  });

  it('a branch whose name only starts the same is another branch', () => {
    expect(onBranch('/keystatic/branch/staging-2/collection/products', 'staging')).toBe(
      '/keystatic/branch/staging/collection/products'
    );
    expect(onBranch('/keystatic/branch/mainline', 'main')).toBe('/keystatic/branch/main');
  });

  it('pages that are not on a branch are left alone', () => {
    for (const path of ['/keystatic/setup', '/keystatic/repo-not-found', '/keystatic/created-github-app', '/shop', '/']) {
      expect(onBranch(path, 'staging'), path).toBe(path);
    }
  });
});
