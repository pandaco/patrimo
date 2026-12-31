import { describe, expect, it } from 'vitest';
import { planBasis } from './plan-basis';

const pay = (date: string, etf: string, qty: number, amount: number) => [
  { type: 'DEPOSIT', amount, date },
  { type: 'BUY', amount, date, etf, qty },
];

describe('planBasis', () => {
  it('should remove the average price of the units paid out', () => {
    expect(planBasis([
      ...pay('2024-01-01', 'A', 10, 100),
      ...pay('2025-01-01', 'A', 10, 300),
      { type: 'SELL', amount: 500, date: '2026-01-01', etf: 'A', qty: 10 },
      { type: 'WITHDRAWAL', amount: 500, date: '2026-01-01' },
    ])).toBe(200);
  });

  it('should carry the price to the new fund on a switch', () => {
    expect(planBasis([
      ...pay('2024-01-01', 'A', 10, 100),
      { type: 'SELL', amount: 150, date: '2025-01-01', etf: 'A', qty: 10 },
      { type: 'BUY', amount: 150, date: '2025-01-01', etf: 'B', qty: 3 },
    ])).toBe(100);
  });

  it('should start again from the reference and keep following the operations', () => {
    const operations = [...pay('2024-01-01', 'A', 10, 100), ...pay('2026-06-01', 'A', 1, 20)];
    expect(planBasis(operations, { basis: 60, date: '2025-12-31' })).toBe(80);
  });
});
