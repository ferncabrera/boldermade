import { escapeHtml } from './html.ts';

/** Plain multi-paragraph text from a CMS textarea -> paragraphs, split on blank lines. */
export function paragraphs(text: string | null | undefined): string[] {
  return (text ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

/**
 * One line of text that may contain links written [like this](https://…) or
 * [like this](/contact) -> safe HTML.
 *
 * Deliberately tiny: links are the only markup. Everything else is escaped, and
 * a link is only made for an address on this site, or one starting https://,
 * http:// or mailto: — so a typo cannot turn into a script.
 */
const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;
const SAFE_ADDRESS = /^(https?:\/\/|mailto:|\/(?!\/))/i;

export function renderInline(text: string | null | undefined): string {
  const source = (text ?? '').replace(/\s+/g, ' ').trim();
  let html = '';
  let last = 0;
  for (const match of source.matchAll(LINK)) {
    const [whole, label, address] = match;
    html += escapeHtml(source.slice(last, match.index));
    if (SAFE_ADDRESS.test(address!)) {
      const external = /^https?:/i.test(address!);
      html += `<a href="${escapeHtml(address)}"${external ? ' rel="noopener"' : ''}>${escapeHtml(label)}</a>`;
    } else {
      html += escapeHtml(whole);
    }
    last = match.index + whole.length;
  }
  return html + escapeHtml(source.slice(last));
}
