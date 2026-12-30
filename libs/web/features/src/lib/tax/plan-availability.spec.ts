import { describe, expect, it } from 'vitest';
import { planAvailability } from './plan-availability';

const buy = (qty: number, availableOn: string) => ({ type: 'BUY', etf: 'A', qty, amount: qty * 10, availableOn });

describe('planAvailability', () => {
  it('should split the value between what is free and what is still locked', () => {
    const result = planAvailability(
      [
        { type: 'DEPOSIT', etf: null, qty: 0, amount: 100, origin: 'incentive' },
        buy(5, '2026-06-01'),
        buy(5, '2030-06-01'),
        { type: 'SELL', etf: 'A', qty: 2, amount: 20, availableOn: '2026-06-01' },
      ],
      () => 10,
      '2027-01-01',
    );
    expect(result).toEqual({
      available: 30,
      later: [{ date: '2030-06-01', value: 50 }],
      paid: [{ label: 'Intéressement', amount: 100 }],
    });
  });

  it('should say nothing without any availability date', () => {
    expect(planAvailability([{ type: 'BUY', etf: 'A', qty: 1, amount: 10 }], () => 10, '2027-01-01')).toBeNull();
  });
});
