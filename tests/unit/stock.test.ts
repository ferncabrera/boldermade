import { describe, expect, it } from 'vitest';
import { recordSale } from '../../src/lib/stock.ts';

const file = (stock: string, extra = '') => `---
title: opal shark sz 10
status: published
images:
  - image: /src/assets/products/opal-shark-sz-10/images/0/image.webp
    alt: A ring, with a comma
variants:
  - size: ""
    price: 23000
    salePrice: 11500
    stock: ${stock}
${extra}legacySlugs:
  - 7tuvix3lwe4hixbfdwbfm4az1s7awq
---

authentic fossilized shark tooth + australian opal doublet.

\\*this statement ring includes a real shark tooth fossil
`;

describe('recordSale', () => {
  it('takes one off the stock and changes nothing else', () => {
    const before = file('"1"');
    const edit = recordSale(before, '', 1)!;
    expect(edit.before).toBe(1);
    expect(edit.after).toBe(0);
    expect(edit.text).toBe(before.replace('stock: "1"', 'stock: "0"'));
  });

  it('keeps stock a string, as the editor writes it', () => {
    expect(recordSale(file('"3"'), '', 2)!.text).toContain('stock: "1"');
    expect(recordSale(file('3'), '', 1)!.text).toContain('stock: "2"');
  });

  it('never goes below zero', () => {
    expect(recordSale(file('"1"'), '', 5)!.after).toBe(0);
  });

  it('leaves unlimited stock alone', () => {
    expect(recordSale(file('unlimited'), '', 1)).toBeNull();
  });

  it('touches only the variant that sold', () => {
    const sized = `---
title: sized
sizing: variants
variants:
  - size: "7"
    price: 29000
    stock: "2"
  - size: "8"
    price: 30000
    stock: "4"
---

body
`;
    const edit = recordSale(sized, '8', 1)!;
    expect(edit.text).toBe(sized.replace('stock: "4"', 'stock: "3"'));
  });

  it('finds the size by name, in the file as it is now', () => {
    // A save not yet live put a size 6 row first. Sold from the last publish's
    // catalogue, where size 8 was the second row; in the file it is the third.
    const reordered = `---
title: sized
sizing: variants
variants:
  - size: '6'
    price: 28000
    stock: '1'
  - size: '7'
    price: 29000
    stock: '2'
  - size: '8'
    price: 30000
    stock: '4'
---
`;
    expect(recordSale(reordered, '8', 1)!.text).toBe(reordered.replace("stock: '4'", 'stock: "3"'));
    expect(recordSale(reordered, ' 7 ', 2)!.after).toBe(0);
  });

  it('lowers the only row of a piece that is not priced per size, whatever size was chosen', () => {
    const any = file('"1"').replace('status: published', 'status: published\nsizing: any');
    expect(recordSale(any, '9.5', 1)!.after).toBe(0);
  });

  it('returns null rather than throwing on anything unexpected', () => {
    expect(recordSale('no frontmatter here', '', 1)).toBeNull();
    expect(recordSale(file('"1"').replace('status: published', 'status: published\nsizing: variants'), '7', 1)).toBeNull();
    expect(recordSale('---\n: : bad yaml: [\n---\n', '', 1)).toBeNull();
  });
});

describe('recordSale leaves the editor’s formatting alone', () => {
  // What Keystatic itself writes: folded text, comments from nobody, odd spacing.
  const keystatic = `---
title: alien ring
seoDescription: >-
  Handmade statement rings, designed and cast by hand in Toronto. One-of-a-kind
  pieces with opals and fossilised shark teeth.
images:
  - image: /src/assets/products/alien-ring/images/0/image.webp
    alt: >-
      A silver ring with two boulder opals, one large and one small, on a pale
      blue background
variants:
  - size: ''
    price: 28500
    stock: '1'
care: |
  Keep away from water.

  Polish with a soft cloth.
---
size 9, made with 2 australian boulder opals.
`;

  it('changes one line of a file with folded and literal text', () => {
    const edit = recordSale(keystatic, '', 1)!;
    expect(edit.text).toBe(keystatic.replace("stock: '1'", 'stock: "0"'));
  });

  it('copes with Windows line endings', () => {
    const crlf = keystatic.replace(/\n/g, '\r\n');
    const edit = recordSale(crlf, '', 1)!;
    expect(edit.after).toBe(0);
    expect(edit.text).toBe(crlf.replace("stock: '1'", 'stock: "0"'));
  });
});
