import type { GoalDto } from '@patrimo/contracts';
import { describe, expect, it } from 'vitest';
import { goalProgress } from './goal-progress';

const TODAY = new Date('2026-11-01T00:00:00Z');

function goal(overrides: Partial<GoalDto> = {}): GoalDto {
  return { id: 'g', name: 'Apport maison', targetAmount: 20_000, targetDate: null, envelopeIds: [], monthlyContribution: 500, ...overrides };
}

describe('goalProgress', () => {
  it('measures what is already there against the target', () => {
    const progress = goalProgress(goal(), 10_000, TODAY);
    expect(progress.pct).toBe(50);
    expect(progress.remaining).toBe(10_000);
  });

  it('marks a goal reached once the amount is there, and never shows more than 100 %', () => {
    const progress = goalProgress(goal(), 25_000, TODAY);
    expect(progress.status).toBe('reached');
    expect(progress.pct).toBe(100);
    expect(progress.remaining).toBe(0);
    expect(progress.reachMonth).toBeNull();
  });

  it('estimates the month the target is reached at the monthly pace, without any market return', () => {
    // 10 000 € to go at 500 €/month: 20 months from November 2026.
    const progress = goalProgress(goal(), 10_000, TODAY);
    expect(progress.monthsToReach).toBe(20);
    expect(progress.reachMonth).toBe('2028-07');
    expect(progress.status).toBe('estimated');
  });

  it('is on track when the estimate lands before the wanted date, late when after', () => {
    expect(goalProgress(goal({ targetDate: '2029-01-01' }), 10_000, TODAY).status).toBe('on-track');
    expect(goalProgress(goal({ targetDate: '2028-01-01' }), 10_000, TODAY).status).toBe('late');
  });

  it('says what would have to be put aside each month to reach the wanted date', () => {
    // 10 000 € in 12 months.
    const progress = goalProgress(goal({ targetDate: '2027-11-01' }), 10_000, TODAY);
    expect(progress.requiredMonthly).toBeCloseTo(833.33, 2);
  });

  it('asks for the whole remainder at once when the wanted date has passed', () => {
    const progress = goalProgress(goal({ targetDate: '2026-01-01' }), 10_000, TODAY);
    expect(progress.requiredMonthly).toBe(10_000);
  });

  it('has no estimate without a monthly contribution', () => {
    const progress = goalProgress(goal({ monthlyContribution: 0 }), 10_000, TODAY);
    expect(progress.monthsToReach).toBeNull();
    expect(progress.reachMonth).toBeNull();
    expect(progress.status).toBe('no-pace');
  });

  it('has no required monthly amount for an open-ended goal', () => {
    expect(goalProgress(goal(), 10_000, TODAY).requiredMonthly).toBeNull();
  });
});
