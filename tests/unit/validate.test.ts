import { describe, expect, it } from 'vitest';
import { validatePieces, validateShipping, type RawPiece, type RawZone } from '../../src/lib/validate.ts';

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
const check = (over: Partial<RawPiece> = {}) => validatePieces([piece(over)], ['sale']);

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

  it('refuses a collection that does not exist and a file name that is not an address', () => {
    expect(check({ collections: ['summer'] })[0]).toContain('does not exist');
    expect(check({ slug: 'Alien Ring' })[0]).toContain('web address');
  });

  it('names the piece and its file', () => {
    expect(check({ variants: [] })[0]).toMatch(/^"alien ring" \(content\/products\/alien-ring\.mdoc\)/);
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
  const zone = (over: Partial<RawZone> = {}): RawZone => ({ label: 'Canada', countries: ['CA'], rate: 1500, minDays: 3, maxDays: 8, ...over });

  it('passes a normal set of zones', () => {
    expect(validateShipping([zone(), zone({ label: 'United States', countries: ['US'], rate: 2500 })])).toEqual([]);
    expect(validateShipping([zone({ rate: 0 })])).toEqual([]); // free shipping is allowed
  });

  it('catches the problems that would stop a checkout or charge the wrong rate', () => {
    expect(validateShipping([])[0]).toContain('no zones');
    expect(validateShipping([zone({ rate: 15.5 })])[0]).toContain('whole cents');
    expect(validateShipping([zone({ countries: [] })])[0]).toContain('no countries');
    expect(validateShipping([zone({ countries: ['Canada'] })])[0]).toContain('two capital letters');
    expect(validateShipping([zone({ minDays: 9, maxDays: 3 })])[0]).toContain('delivery estimate');
    expect(validateShipping([zone(), zone({ label: 'North America', countries: ['US', 'CA'] })])[0]).toContain('only have one rate');
  });
});
