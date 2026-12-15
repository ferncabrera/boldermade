/**
 * How a publish run's reasons get somewhere a program can read them.
 *
 * `build:catalog` prints each content problem to the run's log, where only a
 * person reading the log sees it. Printed once more as a GitHub "annotation"
 * (a workflow command), the list is also kept on the run's check. The editor's
 * publish bar reads it back from there, to tell Samantha in her own words why a
 * save is not live (worker/publish.ts).
 *
 * All of a kind go in ONE annotation, a line each. GitHub keeps only so many
 * annotations from a step, and the runner adds its own ("Process completed
 * with exit code 1."), so one per problem could silently lose some.
 *
 * Pure: strings in, a line to print out; and back.
 */

export type Level = 'error' | 'warning';

/** Problems stop the publish. The bar looks for exactly this title. */
export const PROBLEM_TITLE = 'Content problem';
/** Notes do not stop it: the shop is published, and the note says what was left out. */
export const NOTE_TITLE = 'Content note';

// The escaping GitHub's own toolkit (@actions/core) applies to workflow commands.
const escapeData = (s: string) => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escapeProperty = (s: string) => escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');

/** One workflow command holding every message, one per line. */
export function annotation(level: Level, title: string, messages: readonly string[]): string {
  const lines = messages.map((m) => m.replace(/\s*[\r\n]+\s*/g, ' ').trim()).filter(Boolean);
  return `::${level} title=${escapeProperty(title)}::${escapeData(lines.join('\n'))}`;
}

/** The messages of an annotation, as GitHub gives it back. */
export const messagesOf = (message: string): string[] =>
  message
    .split('\n')
    .map((m) => m.trim())
    .filter(Boolean);

/**
 * A message split into what it is about and what is wrong:
 * `"alien ring" (content/products/alien-ring.mdoc): it has no price.` →
 * { name: '"alien ring"', file: 'content/products/alien-ring.mdoc', text: 'it has no price.' }
 */
export function partsOf(message: string): { name?: string; file?: string; text: string } {
  const m = /^(.+?) \((content\/[^)\s]+)\): (.+)$/.exec(message);
  return m ? { name: m[1], file: m[2], text: m[3]! } : { text: message };
}
