import { describe, expect, it } from 'vitest';
import { MonthOperation, placedThisMonth } from './month-plan';

const NOW = new Date(2026, 11, 28);
const accounts = [{ id: 'pea', glyph: 'pea' }, { id: 'av', glyph: 'av' }];
const operation = (envelope: string, type: string, amount: number, date = '2026-12-10', fees = 0): MonthOperation =>
  ({ envelope, type, amount, date, fees, taxes: 0 });
const placed = (...operations: MonthOperation[]) => placedThisMonth(accounts, operations, NOW);

describe('placedThisMonth', () => {
  it('counts a payment and the purchase it paid for only once', () => {
    expect(placed(operation('pea', 'DEPOSIT', 480), operation('pea', 'BUY', 478, '2026-12-10', 2), operation('av', 'DEPOSIT', 100))).toBe(580);
  });

  it('leaves out money that is still waiting on the account', () => {
    expect(placed(operation('pea', 'DEPOSIT', 480))).toBe(0);
  });

  it('leaves out other months and accounts outside the split', () => {
    expect(placed(operation('pea', 'BUY', 480, '2026-11-30'), operation('cto', 'BUY', 100))).toBe(0);
  });

  it('does not take a switch between two funds for new money', () => {
    expect(placed(operation('pea', 'SELL', 1000, '2026-12-03', 3), operation('pea', 'BUY', 1000))).toBe(3);
    expect(placed(operation('pea', 'SELL', 1000), operation('av', 'DEPOSIT', 100))).toBe(100);
  });
});
