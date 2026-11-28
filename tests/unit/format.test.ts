import { describe, expect, it } from 'vitest';
import { formatPrice, formatPriceShort } from '../../src/lib/money.ts';
import { escapeHtml, safeJson } from '../../src/lib/html.ts';
import { isStandardSize } from '../../src/lib/sizes.ts';
import { paragraphs, renderInline } from '../../src/lib/text.ts';

describe('money', () => {
  it('formats integer cents as CAD', () => {
    expect(formatPrice(29000)).toBe('$290.00');
    expect(formatPrice(11550)).toBe('$115.50');
    expect(formatPrice(123456)).toBe('$1,234.56');
  });

  it('drops the cents only when there are none', () => {
    expect(formatPriceShort(29000)).toBe('$290');
    expect(formatPriceShort(11550)).toBe('$115.50');
  });
});

describe('html safety', () => {
  it('escapes text that is going into an email or a page', () => {
    expect(escapeHtml(`<img src=x onerror="alert('x')">&`)).not.toMatch(/[<>"']/);
  });

  it('cannot break out of a script tag', () => {
    const out = safeJson({ note: '</script><script>alert(1)</script>' });
    expect(out).not.toContain('</script>');
    expect(JSON.parse(out).note).toBe('</script><script>alert(1)</script>');
  });
});

describe('ring sizes', () => {
  it('accepts whole and half sizes from 4 to 13', () => {
    for (const s of ['4', '6.5', '10', '13']) expect(isStandardSize(s), s).toBe(true);
  });
  it('refuses anything else', () => {
    for (const s of ['', '0', '3.5', '13.5', '7.25', 'large', '7 ']) expect(isStandardSize(s), s).toBe(false);
  });
});

describe('paragraphs', () => {
  it('splits a textarea on blank lines', () => {
    expect(paragraphs('one\n\ntwo\n \nthree')).toEqual(['one', 'two', 'three']);
    expect(paragraphs('')).toEqual([]);
    expect(paragraphs(null)).toEqual([]);
  });
});

describe('notices and one-line notes', () => {
  it('turns [label](address) into a link and leaves the rest as text', () => {
    expect(renderInline('Paused. [Ask me](/contact?quote=US) for a quote.')).toBe(
      'Paused. <a href="/contact?quote=US">Ask me</a> for a quote.'
    );
    expect(renderInline('See [why](https://www.canada.ca/x).')).toBe(
      'See <a href="https://www.canada.ca/x" rel="noopener">why</a>.'
    );
  });

  it('escapes everything that is not a link', () => {
    expect(renderInline('<b>50% off</b> & more')).toBe('&lt;b&gt;50% off&lt;/b&gt; &amp; more');
  });

  it('will not make a link out of anything but a web or site address', () => {
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', '//evil.example/x']) {
      expect(renderInline(`[click](${bad})`)).not.toContain('<a');
    }
    expect(renderInline('[x](https://a.example/"onmouseover="y)')).not.toContain('"onmouseover');
  });

  it('copes with nothing', () => {
    expect(renderInline('')).toBe('');
    expect(renderInline(null)).toBe('');
  });
});
