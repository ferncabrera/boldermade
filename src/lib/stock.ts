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
import { isScalar, parseDocument } from 'yaml';

export interface SaleEdit {
  text: string;
  before: number;
  after: number;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

/**
 * Lowers the stock of one variant by `qty`. Returns null when there is nothing
 * to record: the variant is unlimited, missing, or the file is not what we
 * expect. It never throws — a webhook must not fail because a file changed shape.
 */
export function recordSale(mdoc: string, variantIndex: number, qty: number): SaleEdit | null {
  const match = FRONTMATTER.exec(mdoc);
  if (!match) return null;
  const front = match[1]!;
  const offset = match[0].indexOf(front);

  const doc = parseDocument(front);
  if (doc.errors.length) return null;

  const node = doc.getIn(['variants', variantIndex, 'stock'], true);
  if (!isScalar(node) || !node.range) return null;

  const before = typeof node.value === 'number' ? node.value : parseInt(String(node.value ?? ''), 10);
  if (!Number.isFinite(before)) return null; // "unlimited", or absent

  const after = Math.max(0, before - qty);
  const [start, end] = node.range;
  // Stock is a text field in the CMS, so it stays a quoted string in the file.
  const text = mdoc.slice(0, offset + start) + `"${after}"` + mdoc.slice(offset + end);
  return { text, before, after };
}
