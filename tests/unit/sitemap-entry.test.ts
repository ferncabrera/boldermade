import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { lastChanged, photosIn } from '../../src/integrations/sitemap-entry.ts';

describe('the photos a page is about', () => {
  const piece = `
    <header><img src="/_astro/logo.webp" alt=""></header>
    <main id="main">
      <img data-gallery-main src="/_astro/front.webp" srcset="/_astro/front-640.webp 640w" alt="The ring from the front">
      <button data-thumb data-src="/_astro/front.webp" data-srcset="/_astro/front-640.webp 640w"><img src="/_astro/front-200.webp" alt="" width="100"></button>
      <button data-thumb data-src="/_astro/worn.webp"><img src="/_astro/worn-200.webp" alt="" width="100"></button>
      <script type="module" src="/_astro/gallery.js"></script>
      <article class="card is-sold" data-x><a href="/shop/p/other"><img src="/_astro/other.webp" alt="Another ring"></a></article>
    </main>
    <footer><img src="/_astro/footer.webp" alt="Footer"></footer>`;

  it('are its own, once each and full size: no thumbnails, no other pieces', () => {
    expect(photosIn(piece)).toEqual(['/_astro/front.webp', '/_astro/worn.webp']);
  });

  it('include one saved without a description', () => {
    expect(photosIn('<main id="main"><img src="/_astro/hero.webp" alt=""></main>')).toEqual(['/_astro/hero.webp']);
  });

  it('are none on a page of words', () => {
    expect(photosIn('<main id="main"><h1>Shipping</h1></main>')).toEqual([]);
  });
});

describe('when a page last changed', () => {
  const root = mkdtempSync(join(tmpdir(), 'bolder-dates-'));
  const repo = join(root, 'repo');

  const git = (cwd: string, args: string[], date = '2026-01-01T00:00:00Z') =>
    execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], {
      cwd,
      env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
      stdio: 'ignore',
    });
  const save = (file: string, text: string, date: string) => {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), text);
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', file], date);
  };

  beforeAll(() => {
    mkdirSync(repo);
    git(repo, ['init', '-b', 'main']);
    save('about.yaml', 'one', '2026-03-01T12:00:00Z');
    save('photos/0/image.webp', 'one', '2026-03-02T12:00:00Z');
    // Written on the 3rd, merged on the 9th.
    git(repo, ['checkout', '-b', 'work']);
    save('shop.yaml', 'one', '2026-03-03T12:00:00Z');
    git(repo, ['checkout', 'main']);
    save('contact.yaml', 'one', '2026-03-04T12:00:00Z');
    git(repo, ['merge', '--no-ff', '-m', 'merge', 'work'], '2026-03-09T12:00:00Z');
    git(root, ['clone', '--depth', '1', `file://${repo}`, 'shallow']);
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('is the newest change to any of its files, folders included', () => {
    expect(lastChanged(['about.yaml'], repo)).toBe('2026-03-01T12:00:00.000Z');
    expect(lastChanged(['about.yaml', 'photos'], repo)).toBe('2026-03-02T12:00:00.000Z');
  });

  it('is the day work was merged, not the day it was written', () => {
    expect(lastChanged(['shop.yaml'], repo)).toBe('2026-03-09T12:00:00.000Z');
  });

  it('is unknown, rather than wrong, without the history to tell', () => {
    expect(lastChanged(['never-existed.yaml'], repo)).toBeUndefined();
    expect(lastChanged(['about.yaml'], join(root, 'shallow'))).toBeUndefined();
    expect(lastChanged(['about.yaml'], root)).toBeUndefined();
  });
});
