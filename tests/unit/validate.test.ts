import { describe, expect, it } from 'vitest';
import { notePieces, validatePieces, validateShipping, type RawPiece, type RawShippingOption } from '../../src/lib/validate.ts';

const piece = (over: Partial<RawPiece> = {}): RawPiece => ({
  slug: 'alien-ring',
  title: 'alien ring',
  status: 'published',
  sizing: 'fixed',
  collections: [],
  images: [{ image: '/src/assets/products/alien-ring/images/0/image.webp', alt: 'A ring' }],
  variants: [{ size: '', price: 28500, stock: '1' }],
  ...over,
});
const check = (over: Partial<RawPiece> = {}) => validatePieces([piece(over)]);
const notes = (over: Partial<RawPiece> = {}) => notePieces([piece(over)], ['sale']);

describe('a correct piece', () => {
  it('passes', () => expect(check()).toEqual([]));
  it('passes when sized, on sale and unlimited', () => {
    expect(
      check({
        sizing: 'variants',
        collections: ['sale'],
        variants: [
          { size: '7', price: 29000, salePrice: 20000, stock: 'unlimited' },
          { size: '8', price: 30000, stock: 'Unlimited' },
        ],
      })
    ).toEqual([]);
  });
});

describe('the mistakes that cost money', () => {
  it('catches a price typed in dollars, and says what was probably meant', () => {
    const [problem] = check({ variants: [{ price: 285, stock: '1' }] });
    expect(problem).toContain('$2.85');
    expect(problem).toContain('28500');
  });

  it('catches a price that is not whole cents, or missing', () => {
    expect(check({ variants: [{ price: 285.5, stock: '1' }] })).toHaveLength(1);
    expect(check({ variants: [{ price: null, stock: '1' }] })).toHaveLength(1);
    expect(check({ variants: [{ price: 0, stock: '1' }] })).toHaveLength(1);
  });

  it('catches the $2.30 sale on a $240 ring', () => {
    expect(check({ variants: [{ price: 24000, salePrice: 230, stock: '1' }] })[0]).toContain('more than 90% off');
  });

  it('catches a sale price that is not a discount', () => {
    expect(check({ variants: [{ price: 24000, salePrice: 24000, stock: '1' }] })[0]).toContain('not below');
    expect(check({ variants: [{ price: 24000, salePrice: 99900, stock: '1' }] })[0]).toContain('not below');
  });

  it('catches stock that would quietly mean "unlimited"', () => {
    for (const stock of ['one', '', '-1', '1.5', null]) {
      expect(check({ variants: [{ price: 28500, stock }] }), String(stock)).toHaveLength(1);
    }
    for (const stock of ['0', '1', '12', 3, 'unlimited']) {
      expect(check({ variants: [{ price: 28500, stock }] }), String(stock)).toEqual([]);
    }
  });
});

describe('the mistakes that break a page', () => {
  it('needs a price row and a photo once published', () => {
    expect(check({ variants: [] })[0]).toContain('no price');
    expect(check({ images: [] })[0]).toContain('no photo');
  });

  it('needs a size on every row of a ring priced per size, each different', () => {
    const rows = (a: string, b: string) => [
      { size: a, price: 29000, stock: 'unlimited' },
      { size: b, price: 30000, stock: 'unlimited' },
    ];
    expect(check({ sizing: 'variants', variants: rows('7', '') })[0]).toContain('every row needs a size');
    expect(check({ sizing: 'variants', variants: rows('7', '7') })[0]).toContain('same size');
  });

  it('allows several price rows only when priced per size', () => {
    const variants = [{ price: 29000, stock: '1' }, { price: 30000, stock: '1' }];
    expect(check({ sizing: 'fixed', variants })[0]).toContain('more than one price row');
  });

  it('needs a range on an adjustable ring', () => {
    expect(check({ sizing: 'adjustable', sizeRange: '' })).toHaveLength(1);
    expect(check({ sizing: 'adjustable', sizeRange: '8-9.5' })).toEqual([]);
  });

  it('refuses a file name that is not an address', () => {
    expect(check({ slug: 'Alien Ring' })[0]).toContain('web address');
  });

  it('names the piece and its file', () => {
    expect(check({ variants: [] })[0]).toMatch(/^"alien ring" \(content\/products\/alien-ring\.mdoc\)/);
  });
});

describe('a collection that no longer exists', () => {
  // Deleting a collection while pieces still list it used to stop every
  // publish (staging, 3 December). It cannot hurt a customer: the piece is
  // simply in no collection. So it is a note, and the shop still publishes.
  it('does not stop the publish', () => {
    expect(check({ collections: ['summer'] })).toEqual([]);
  });

  it('is a note naming the piece, its file and the collection', () => {
    const [note, ...rest] = notes({ collections: ['sale', 'summer'] });
    expect(rest).toEqual([]);
    expect(note).toMatch(/^"alien ring" \(content\/products\/alien-ring\.mdoc\): /);
    expect(note).toContain('"summer", which no longer exists');
  });

  it('is not raised while every collection a piece lists exists', () => {
    expect(notes({ collections: ['sale'] })).toEqual([]);
  });

  it('is raised for drafts too, so the leftover is fixed before it is published', () => {
    expect(notePieces([piece({ status: 'draft', collections: ['gone'] })], [])).toHaveLength(1);
  });
});

describe('drafts', () => {
  it('may be unfinished', () => {
    expect(check({ status: 'draft', variants: [], images: [] })).toEqual([]);
  });
  it('still need a usable file name', () => {
    expect(check({ status: 'draft', slug: 'new ring' })).toHaveLength(1);
  });
});

describe('shipping', () => {
  const opt = (over: Partial<RawShippingOption> = {}): RawShippingOption => ({
    label: 'Canada-wide, tracked', countries: ['CA'], regions: [], perOrder: 2000, perItem: 0, ...over,
  });
  const check = (options: RawShippingOption[], byQuote: { countries?: string[]; note?: string }[] = []) =>
    validateShipping({ options, byQuote });

  it('passes a realistic set of options', () => {
    expect(
      check(
        [
          opt({ label: 'Local pick-up', regions: ['ON'], perOrder: 0 }),
          opt(),
          opt({ label: 'Ontario delivery (tracked)', regions: ['ON'], perOrder: 1000, perItem: 500 }),
          opt({ label: 'Tracked International', countries: ['GB', 'IE'], perOrder: 3500 }),
          opt({ label: 'Tracked International', countries: ['NO'], perOrder: 3500 }), // same name, different place: fine
        ],
        [{ countries: ['US'], note: 'Ask me for a quote.' }]
      )
    ).toEqual([]);
  });

  it('catches the problems that would stop a checkout or charge the wrong amount', () => {
    expect(check([])[0]).toContain('no shipping options');
    expect(check([opt({ perOrder: 20.5 })])[0]).toContain('whole cents');
    expect(check([opt({ perItem: -1 })])[0]).toContain('per-item');
    expect(check([opt({ countries: [] })])[0]).toContain('no countries');
    expect(check([opt({ countries: ['Canada'] })])[0]).toContain('two capital letters');
    expect(check([opt({ label: '' })])[0]).toContain('no name');
  });

  it('only allows provinces on an option for Canada alone, and only real ones', () => {
    expect(check([opt({ countries: ['GB'], regions: ['ON'] })])[0]).toContain('Canada alone');
    expect(check([opt({ countries: ['CA', 'GB'], regions: ['ON'] })])[0]).toContain('Canada alone');
    expect(check([opt({ regions: ['Ontario'] })])[0]).toContain('two-letter code');
  });

  it('refuses two options with one name that a customer could be offered together', () => {
    expect(check([opt(), opt({ perOrder: 2500 })])[0]).toContain('both called');
    expect(check([opt({ regions: ['ON'] }), opt()])[0]).toContain('both called'); // Ontario is inside Canada
    expect(check([opt({ regions: ['ON'] }), opt({ regions: ['BC'] })])).toEqual([]);
  });

  it('keeps "by quote" countries separate, and requires the note', () => {
    expect(check([opt()], [{ countries: ['CA'], note: 'x' }])[0]).toContain('can only be one');
    expect(check([opt()], [{ countries: ['US'], note: '' }])[0]).toContain('no note');
    expect(check([opt()], [{ countries: [], note: 'x' }])[0]).toContain('no countries');
  });
});
