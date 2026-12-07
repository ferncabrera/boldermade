import { describe as group, expect, it } from 'vitest';
import { soldFlag, soldFlagHolds, type Build } from '../../src/lib/sold-flag.ts';

/**
 * When checkout stops refusing a piece that has just sold. The flag must hold
 * for as long as the live shop could still show the old stock: until the shop
 * is built from the commit that lowered it, or from something newer.
 */
const STOCK_COMMIT = 'c'.repeat(40);
const sale = soldFlag({ soldAt: '2026-12-07T17:00:00.000Z', commit: STOCK_COMMIT, committedAt: '2026-12-07T17:00:02Z' });
const built = (commit: string | null, committedAt: string | null): Build => ({ commit, committedAt });

group('a flag whose stock commit exists', () => {
  it('holds while the live build is older than the stock commit — however long that is', () => {
    expect(soldFlagHolds(sale, built('a'.repeat(40), '2026-12-07T16:59:00Z'))).toBe(true);
  });

  it('holds for a save made after the sale but before its stock commit', () => {
    // Her save at 17:00:01 was built without the stock change, though newer than the sale.
    expect(soldFlagHolds(sale, built('a'.repeat(40), '2026-12-07T17:00:01Z'))).toBe(true);
  });

  it('lets go once the live build is the stock commit itself', () => {
    expect(soldFlagHolds(sale, built(STOCK_COMMIT, '2026-12-07T17:00:02Z'))).toBe(false);
  });

  it('lets go once the live build was made after it', () => {
    expect(soldFlagHolds(sale, built('b'.repeat(40), '2026-12-07T17:05:00Z'))).toBe(false);
  });

  it('compares instants, not text: Toronto time and UTC', () => {
    // 12:00:03 in Toronto (UTC−5) is 17:00:03 UTC: one second after the stock commit.
    expect(soldFlagHolds(sale, built('b'.repeat(40), '2026-12-07T12:00:03-05:00'))).toBe(false);
    // 12:00:01 in Toronto is a second before it.
    expect(soldFlagHolds(sale, built('b'.repeat(40), '2026-12-07T12:00:01-05:00'))).toBe(true);
  });

  it('holds for another commit made in the same second', () => {
    expect(soldFlagHolds(sale, built('b'.repeat(40), '2026-12-07T17:00:02.000Z'))).toBe(true);
  });

  it('holds when the live build does not know what it was made from', () => {
    expect(soldFlagHolds(sale, built(null, null))).toBe(true);
    expect(soldFlagHolds(sale, built('b'.repeat(40), 'yesterday'))).toBe(true);
  });
});

group('anything else holds', () => {
  const newest = built('b'.repeat(40), '2030-01-01T00:00:00Z');

  it('a flag from before this change, which is only the time of the sale', () => {
    expect(soldFlagHolds('2026-12-06T19:45:10.123Z', newest)).toBe(true);
  });

  it('a sale whose stock commit has not been made, or failed', () => {
    expect(soldFlagHolds(soldFlag({ soldAt: '2026-12-07T17:00:00.000Z' }), newest)).toBe(true);
  });

  it('a flag with half its details, or none that can be read', () => {
    expect(soldFlagHolds(JSON.stringify({ soldAt: 'x', commit: STOCK_COMMIT }), newest)).toBe(true);
    expect(soldFlagHolds(JSON.stringify({ soldAt: 'x', commit: '', committedAt: '2026-12-07T17:00:02Z' }), newest)).toBe(true);
    expect(soldFlagHolds('1', newest)).toBe(true);
    expect(soldFlagHolds('null', newest)).toBe(true);
    expect(soldFlagHolds('{"commit":', newest)).toBe(true);
  });

  it('and no flag at all stops nothing', () => {
    expect(soldFlagHolds(null, newest)).toBe(false);
    expect(soldFlagHolds(undefined, newest)).toBe(false);
    expect(soldFlagHolds('', newest)).toBe(false);
  });
});
