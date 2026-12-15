/**
 * The "just sold" flag a sale leaves in KV, and when checkout may stop minding it.
 *
 * A paid order flags each scarce piece at once (worker/webhook.ts), then lowers
 * its stock in the content file: a commit, which publishes the shop again. Until
 * the shop customers see is built from that commit, the catalogue checkout
 * prices from (frozen at build) still has the old stock, and the flag is all
 * that stops a second sale.
 *
 * The flag used to be dropped a day after the commit, on the assumption that the
 * commit would be live by then. A blocked publish breaks that assumption — bad
 * content, a failing test, GitHub itself (7 December 2026: a billing problem
 * stopped every run) — and the flag would lapse while the shop still showed
 * the piece in stock. Now it holds until the live build is that commit, or newer.
 *
 * Pure: no KV, no clock. The Worker passes in what it read and what it was
 * built from (src/generated/build.json).
 */

export interface SoldFlag {
  /** When the order was paid. */
  soldAt: string;
  /** The commit that lowered the stock, once there is one, and when GitHub made it. */
  commit?: string;
  committedAt?: string;
}

/** What the live shop was built from. */
export interface Build {
  commit: string | null;
  committedAt: string | null;
}

/**
 * How long KV keeps a flag once its commit exists: only so it is forgotten in
 * the end. Checkout stops minding it as soon as that commit is live.
 */
export const FLAG_KEPT_AFTER_COMMIT = 90 * 24 * 60 * 60;

export const soldFlag = (flag: SoldFlag): string => JSON.stringify(flag);

/**
 * Does this flag still stop a sale? Yes — unless the live build is the commit
 * that recorded the sale, or was made after it.
 *
 * Anything missing or unreadable holds: an older flag that is only a time, a
 * sale whose commit failed or has not happened yet, a build that does not know
 * what it was made from. Refusing a sale can be put right; selling a ring twice
 * cannot.
 *
 * Times are compared as instants, never as text: GitHub writes some commit
 * times in UTC and Keystatic's in Toronto time.
 */
export function soldFlagHolds(value: string | null | undefined, live: Build): boolean {
  if (!value) return false;
  let flag: unknown;
  try {
    flag = JSON.parse(value);
  } catch {
    return true;
  }
  if (typeof flag !== 'object' || flag === null) return true;
  const { commit, committedAt } = flag as Partial<SoldFlag>;
  if (typeof commit !== 'string' || !commit || typeof committedAt !== 'string') return true;

  if (live.commit === commit) return false;
  const built = Date.parse(live.committedAt ?? '');
  const recorded = Date.parse(committedAt);
  return !(Number.isFinite(built) && Number.isFinite(recorded) && built > recorded);
}
