/**
 * Escaping helpers for the two places content crosses into markup by hand.
 * Astro escapes template expressions itself; these cover what it cannot see.
 */

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** For text or attribute values assembled into an HTML string (e.g. innerHTML). */
export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch] ?? ch);
}

/**
 * JSON that is safe inside a <script> element.
 *
 * JSON.stringify alone is not: a product title or alt text containing
 * `</script>` would close the element early. Escaping `<`, `>` and `&` as
 * unicode sequences keeps the payload valid JSON and inert as markup.
 */
const LINE_SEPARATORS = new RegExp(`[${String.fromCharCode(0x2028, 0x2029)}]`, 'g');

export function safeJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    // U+2028 / U+2029 are legal in JSON but end a line in older JS parsers.
    .replace(LINE_SEPARATORS, (ch) => (ch.charCodeAt(0) === 0x2028 ? '\\u2028' : '\\u2029'));
}
