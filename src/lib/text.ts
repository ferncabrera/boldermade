/** Plain multi-paragraph text from a CMS textarea -> paragraphs, split on blank lines. */
export function paragraphs(text: string | null | undefined): string[] {
  return (text ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}
