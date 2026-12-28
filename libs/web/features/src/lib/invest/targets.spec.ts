import { describe, expect, it } from 'vitest';
import { AccountTargetDto, AllocationTargetsDto, EURO_FUND } from '@patrimo/contracts';
import { isComplete, roundShares, savedAccountTargets, toAllocationTargets, withShare } from './targets';

const funds = [
  { isin: 'FR1', ticker: 'ESE', alloc: 'Core' as const },
  { isin: 'FR2', ticker: 'PCEU', alloc: 'Satellite' as const },
  { isin: 'FR3', ticker: 'OBL', alloc: 'Obligations' as const },
];
const former: AllocationTargetsDto = {
  strategic: { stocks: 100, bonds: 0 }, tactic: { core: 65, satellite: 35, bonds: 0 }, etf: { ESE: 65, PCEU: 35 },
};

describe('parts en %', () => {
  it('rounds what is held to whole shares that add up to 100', () => {
    expect(roundShares({ pea: 65_000, av: 35_000, cto: 20_000 })).toEqual({ pea: 54, av: 29, cto: 17 });
    expect(roundShares({ a: 1, b: 1, c: 1 })).toEqual({ a: 34, b: 33, c: 33 });
    expect(roundShares({ a: 0 })).toEqual({});
  });

  it('completes the other line when there are only two', () => {
    expect(withShare({ pea: 65, av: 35 }, 'av', 30)).toEqual({ pea: 70, av: 30 });
    expect(withShare({ a: 40, b: 40, c: 20 }, 'a', 30)).toEqual({ a: 30, b: 40, c: 20 });
    expect(withShare({ pea: 65, av: 35 }, 'av', 130)).toEqual({ pea: 0, av: 100 });
    expect(isComplete({ a: 30, b: 40, c: 20 })).toBe(false);
  });
});

describe('toAllocationTargets', () => {
  it('derives the share of each fund over every account, the fonds euros left out', () => {
    const accounts: AccountTargetDto[] = [
      { accountId: 'pea', share: 70, funds: { FR1: 60, FR2: 40 } },
      { accountId: 'av', share: 30, funds: { [EURO_FUND]: 50, FR3: 50, FR2: 0 } },
    ];
    const targets = toAllocationTargets(accounts, funds);
    // 42 + 28 + 15 = 85 % en fonds, ramenés à 100.
    expect(targets.etf).toEqual({ ESE: 49.41, PCEU: 32.94, OBL: 17.65 });
    expect(targets.strategic.bonds).toBeCloseTo(17.65);
    expect(targets.accounts?.[1].funds).toEqual({ [EURO_FUND]: 50, FR3: 50 });
  });

  it('accepts a split made of fonds euros only', () => {
    expect(toAllocationTargets([{ accountId: 'av', share: 100, funds: { [EURO_FUND]: 100 } }], funds).etf).toEqual({});
  });
});

describe('savedAccountTargets', () => {
  it('gives a former split, made of funds only, to the account where they are bought', () => {
    expect(savedAccountTargets(former, ['pea', 'av'], funds, 'pea')).toEqual([{ accountId: 'pea', share: 100, funds: { FR1: 65, FR2: 35 } }]);
    expect(savedAccountTargets(null, ['pea'], funds, 'pea')).toEqual([]);
  });

  it('forgets an account deleted since', () => {
    const accounts: AccountTargetDto[] = [{ accountId: 'pea', share: 70, funds: { FR1: 100 } }, { accountId: 'gone', share: 30, funds: {} }];
    expect(savedAccountTargets({ ...former, accounts }, ['pea'], funds, null).map(account => account.accountId)).toEqual(['pea']);
  });
});
