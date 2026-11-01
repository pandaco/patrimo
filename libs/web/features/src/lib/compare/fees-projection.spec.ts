import { describe, expect, it } from 'vitest';
import { projectFees } from './fees-projection';

describe('projectFees', () => {
  it('costs nothing for a portfolio without management fees', () => {
    const result = projectFees([{ value: 10_000, ter: 0 }], { monthlyContribution: 0, annualReturnPct: 5, years: 10 });
    expect(result.totalFees).toBe(0);
    expect(result.lostGrowth).toBe(0);
    expect(result.finalWithFees).toBeCloseTo(10_000 * Math.pow(1 + 0.05 / 12, 120), 0);
  });

  it('gives the yearly cost of today\'s portfolio', () => {
    const result = projectFees(
      [{ value: 10_000, ter: 0.2 }, { value: 20_000, ter: 0.5 }],
      { monthlyContribution: 0, annualReturnPct: 0, years: 1 },
    );
    // 10 000 × 0,20 % + 20 000 × 0,50 % = 20 + 100.
    expect(result.annualCostToday).toBe(120);
  });

  it('sums the fees taken month after month on the balance', () => {
    const result = projectFees([{ value: 12_000, ter: 1 }], { monthlyContribution: 0, annualReturnPct: 0, years: 1 });
    expect(result.totalFees).toBeCloseTo(12_000 * (1 - Math.pow(1 - 0.01 / 12, 12)), 1);
  });

  it('counts the growth the fees prevented, beyond the fees themselves', () => {
    const result = projectFees([{ value: 50_000, ter: 0.5 }], { monthlyContribution: 300, annualReturnPct: 5, years: 30 });
    expect(result.finalWithoutFees).toBeGreaterThan(result.finalWithFees);
    expect(result.lostGrowth).toBeCloseTo(result.finalWithoutFees - result.finalWithFees, 2);
    // Compounding makes the loss larger than the fees paid.
    expect(result.lostGrowth).toBeGreaterThan(result.totalFees);
  });

  it('adds the monthly contributions to the base the fees are taken on', () => {
    const lump = projectFees([{ value: 10_000, ter: 0.5 }], { monthlyContribution: 0, annualReturnPct: 5, years: 20 });
    const saving = projectFees([{ value: 10_000, ter: 0.5 }], { monthlyContribution: 500, annualReturnPct: 5, years: 20 });
    expect(saving.totalFees).toBeGreaterThan(lump.totalFees);
    expect(saving.finalWithFees).toBeGreaterThan(lump.finalWithFees);
  });

  it('returns zeros for an empty portfolio with nothing put aside', () => {
    expect(projectFees([], { monthlyContribution: 0, annualReturnPct: 5, years: 30 })).toEqual({
      annualCostToday: 0, totalFees: 0, finalWithFees: 0, finalWithoutFees: 0, lostGrowth: 0,
    });
  });

  it('still projects the contributions of a user who holds nothing yet, at no fee', () => {
    const result = projectFees([], { monthlyContribution: 500, annualReturnPct: 0, years: 1 });
    expect(result.finalWithFees).toBe(6_000);
    expect(result.totalFees).toBe(0);
  });
});
