import { describe as group, expect, it } from 'vitest';
import { annotation, messagesOf, NOTE_TITLE, partsOf, PROBLEM_TITLE } from '../../src/lib/annotations.ts';

/**
 * The content check's reasons, printed so that GitHub keeps them on the run
 * and the editor's publish bar can read them back.
 */
const problem = (slug: string) => `"${slug}" (content/products/${slug}.mdoc): it has no price. Add a row under "Pricing & stock".`;

group('the annotation build:catalog prints', () => {
  it('is one workflow command holding every problem, a line each', () => {
    expect(annotation('error', PROBLEM_TITLE, [problem('a'), problem('b')])).toBe(
      `::error title=Content problem::${problem('a')}%0A${problem('b')}`
    );
    expect(annotation('warning', NOTE_TITLE, ['one note'])).toBe('::warning title=Content note::one note');
  });

  it('escapes what would end the command early, and keeps each message to one line', () => {
    expect(annotation('error', 'a: title, with commas', ['50% off\nstill the same message\r'])).toBe(
      '::error title=a%3A title%2C with commas::50%25 off still the same message'
    );
  });

  it('comes back from GitHub as the same messages', () => {
    const many = Array.from({ length: 25 }, (_, i) => problem(`piece-${i}`));
    // GitHub hands back the message unescaped.
    const kept = decodeURIComponent(annotation('error', PROBLEM_TITLE, many).split('::')[2]!);
    expect(messagesOf(kept)).toEqual(many);
  });
});

group('a message, taken apart for the bar', () => {
  it('names what it is about and the file to open', () => {
    expect(partsOf(problem('alien-ring'))).toEqual({
      name: '"alien-ring"',
      file: 'content/products/alien-ring.mdoc',
      text: 'it has no price. Add a row under "Pricing & stock".',
    });
    expect(partsOf('Shipping rates (content/settings/shipping.yaml): there are no shipping options.')).toEqual({
      name: 'Shipping rates',
      file: 'content/settings/shipping.yaml',
      text: 'there are no shipping options.',
    });
  });

  it('is left whole when it names no file', () => {
    expect(partsOf('A content file could not be read.')).toEqual({ text: 'A content file could not be read.' });
  });
});
