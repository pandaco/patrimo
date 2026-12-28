import { describe, expect, it } from 'vitest';
import { catchUp, proposeAccounts } from './account-plan';

const pea = { id: 'pea', value: 65_000, target: 70 };
const lifeInsurance = { id: 'av', value: 35_000, target: 30 };

describe('proposeAccounts', () => {
  it('offers to catch up on the total, or to cut this payment', () => {
    const [first, second] = proposeAccounts([pea, lifeInsurance], 750);
    expect(first.approach).toBe('catch-up');
    expect(first.accounts.map(account => account.amount)).toEqual([750, 0]);
    expect(second.approach).toBe('split');
    expect(second.accounts.map(account => account.amount)).toEqual([525, 225]);
  });

  it('says what each account weighs today and after the payment', () => {
    const [{ accounts }] = proposeAccounts([pea, lifeInsurance], 750);
    expect(accounts[0].share).toBeCloseTo(65, 1);
    expect(accounts[0].shareAfter).toBeCloseTo(65.26, 1);
    expect(accounts[0].shareAfter + accounts[1].shareAfter).toBeCloseTo(100);
  });

  it('reaches the split in one go when the amount allows it', () => {
    const [{ accounts }] = proposeAccounts([pea, lifeInsurance], 20_000);
    expect(accounts[0].shareAfter).toBeCloseTo(70);
    expect(accounts.every(account => account.amount > 0)).toBe(true);
  });

  it('keeps a single proposal when both come to the same', () => {
    expect(proposeAccounts([{ ...pea, value: 0 }, { ...lifeInsurance, value: 0 }], 1000)).toHaveLength(1);
    expect(proposeAccounts([{ ...pea, target: 100 }], 750)).toHaveLength(1);
  });

  it('never loses a cent, and proposes nothing without an amount', () => {
    const thirds = ['a', 'b', 'c'].map(id => ({ id, value: 0, target: 33.33 }));
    const [{ accounts }] = proposeAccounts(thirds, 100);
    expect(accounts.reduce((sum, account) => sum + account.amount, 0)).toBeCloseTo(100, 10);
    expect(proposeAccounts([pea], 0)).toEqual([]);
    expect(proposeAccounts([], 750)).toEqual([]);
  });
});

describe('catchUp', () => {
  it('never takes money back from a line above its share', () => {
    expect(catchUp([{ value: 900, target: 50 }, { value: 100, target: 50 }], 200)).toEqual([0, 200]);
  });
});
