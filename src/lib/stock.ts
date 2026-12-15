/**
 * Recording a sale in a piece's content file.
 *
 * Pure text in, text out — the webhook fetches the file from GitHub, passes it
 * through here, and commits the result.
 *
 * The file is parsed as YAML only to FIND the stock value. The edit itself is a
 * splice of the original text at that position, so every other byte stays as
 * the editor wrote it and the commit is a one-line diff Samantha can read.
 * Re-serialising the document instead would re-wrap her long descriptions.
 */
import { isMap, isScalar, isSeq, parseDocument } from 'yaml';

export interface SaleEdit {
  text: string;
  before: number;
  after: number;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

/**
 * Lowers the stock of the size that sold by `qty`. Returns null when there is
 * nothing to record: the size is unlimited, gone, or the file is not what we
 * expect. It never throws — a webhook must not fail because a file changed shape.
 *
 * The row is found in the file as it is NOW, by its size. The sale was priced
 * from the catalogue of the last publish, and rows can have been added or
 * reordered since by a save that is not live yet; counting rows by position
 * would then lower the wrong size. A piece with one row (any sizing but "Price
 * varies per size") has only that row to lower, whatever size was chosen.
 */
export function recordSale(mdoc: string, size: string, qty: number): SaleEdit | null {
  const match = FRONTMATTER.exec(mdoc);
  if (!match) return null;
  const front = match[1]!;
  const offset = match[0].indexOf(front);

  const doc = parseDocument(front);
  if (doc.errors.length) return null;

  const rows = doc.get('variants');
  if (!isSeq(rows)) return null;
  const index =
    doc.get('sizing') === 'variants'
      ? rows.items.findIndex((row) => isMap(row) && String(row.get('size') ?? '').trim() === size.trim())
      : 0;
  if (index < 0) return null;

  const node = doc.getIn(['variants', index, 'stock'], true);
  if (!isScalar(node) || !node.range) return null;

  const before = typeof node.value === 'number' ? node.value : parseInt(String(node.value ?? ''), 10);
  if (!Number.isFinite(before)) return null; // "unlimited", or absent

  const after = Math.max(0, before - qty);
  const [start, end] = node.range;
  // Stock is a text field in the CMS, so it stays a quoted string in the file.
  const text = mdoc.slice(0, offset + start) + `"${after}"` + mdoc.slice(offset + end);
  return { text, before, after };
}
