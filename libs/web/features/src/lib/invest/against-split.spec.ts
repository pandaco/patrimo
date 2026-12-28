import { describe, expect, it } from 'vitest';
import { purchasesAgainstSplit } from './against-split';

const purchase = { key: 'pea|BUY|ESE', accountId: 'pea', isin: 'ESE' };
const targets = [{ accountId: 'pea', share: 100, funds: { ESE: 65, EUROPE: 25, ASIA: 10 } }];
const holding = (ESE: number, EUROPE: number, ASIA: number) => [{ id: 'pea', holdings: { ESE, EUROPE, ASIA } }];

describe('purchasesAgainstSplit', () => {
  it('reports the purchase of a fund that is already above its share, and the one furthest behind', () => {
    expect(purchasesAgainstSplit([purchase], holding(78, 14, 8), targets)).toEqual([{
      key: purchase.key, accountId: 'pea', isin: 'ESE', share: 78, target: 65, late: { isin: 'EUROPE', share: expect.closeTo(14), target: 25 },
    }]);
  });

  it('says nothing when the fund is at its share, or behind it', () => {
    expect(purchasesAgainstSplit([purchase], holding(66, 24, 10), targets)).toEqual([]);
    expect(purchasesAgainstSplit([{ ...purchase, isin: 'EUROPE' }], holding(78, 14, 8), targets)).toEqual([]);
  });

  it('reports a fund that is not part of the split at all', () => {
    expect(purchasesAgainstSplit([{ ...purchase, isin: 'OTHER' }], [{ id: 'pea', holdings: { ESE: 60, OTHER: 40 } }], targets)[0])
      .toMatchObject({ isin: 'OTHER', target: 0, share: 40 });
  });

  it('ignores an account that has no split, or nothing in it', () => {
    expect(purchasesAgainstSplit([{ ...purchase, accountId: 'cto' }], holding(78, 14, 8), targets)).toEqual([]);
    expect(purchasesAgainstSplit([purchase], holding(0, 0, 0), targets)).toEqual([]);
  });
});
