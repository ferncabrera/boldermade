/**
 * Recording a sale in a piece's content file.
 *
 * Pure text in, text out — the webhook fetches the file from GitHub, passes it
 * through here, and commits the result. Editing through a YAML document (rather
 * than a regex) keeps every other line of the file byte-for-byte as Keystatic
 * wrote it, so the commit is a one-line diff Samantha can read.
 */
import { parseDocument } from 'yaml';

export interface SaleEdit {
  text: string;
  before: number;
  after: number;
}

const FRONTMATTER = /^---\n([\s\S]*?)\n---(\n[\s\S]*)?$/;

/**
 * Lowers the stock of one variant by `qty`. Returns null when there is nothing
 * to record: the variant is unlimited, missing, or the file is not what we
 * expect. It never throws — a webhook must not fail because a file changed shape.
 */
export function recordSale(mdoc: string, variantIndex: number, qty: number): SaleEdit | null {
  const match = mdoc.match(FRONTMATTER);
  if (!match) return null;

  const doc = parseDocument(match[1]!);
  if (doc.errors.length) return null;

  const raw = doc.getIn(['variants', variantIndex, 'stock']);
  const before = typeof raw === 'number' ? raw : parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(before)) return null; // "unlimited", or absent

  const after = Math.max(0, before - qty);
  // Stock is a text field in the CMS, so it stays a string in the file.
  doc.setIn(['variants', variantIndex, 'stock'], String(after));

  const front = doc.toString({ lineWidth: 0 }).replace(/\n$/, '');
  return { text: `---\n${front}\n---${match[2] ?? '\n'}`, before, after };
}
