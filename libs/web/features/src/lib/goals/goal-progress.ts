import type { GoalDto } from '@patrimo/contracts';

export type GoalStatus = 'reached' | 'on-track' | 'late' | 'estimated' | 'no-pace';

export interface GoalProgress {
  /** Share of the target already there, 0–100. */
  pct: number;
  remaining: number;
  /** Months of saving at the monthly pace; null without a pace, 0 once reached. */
  monthsToReach: number | null;
  /** Month the target is reached at that pace (`YYYY-MM`), no market return assumed. */
  reachMonth: string | null;
  /** What would have to be put aside each month to reach the wanted date; null for an open-ended goal. */
  requiredMonthly: number | null;
  status: GoalStatus;
}

function monthsBetween(from: Date, to: Date): number {
  return (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + (to.getUTCMonth() - from.getUTCMonth());
}

function addMonths(from: Date, months: number): string {
  const total = from.getUTCFullYear() * 12 + from.getUTCMonth() + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return `${year}-${String(month).padStart(2, '0')}`;
}

/**
 * Where a goal stands and when it lands. The estimate is deliberately plain:
 * the remaining amount divided by the monthly contribution, with no market
 * return, so it never promises more than the user puts aside.
 */
export function goalProgress(goal: GoalDto, current: number, today: Date): GoalProgress {
  const remaining = Math.max(0, goal.targetAmount - current);
  const pct = Number(Math.min(100, (current / goal.targetAmount) * 100).toFixed(1));
  const targetDate = goal.targetDate ? new Date(goal.targetDate) : null;

  if (remaining === 0) {
    return { pct: 100, remaining: 0, monthsToReach: 0, reachMonth: null, requiredMonthly: null, status: 'reached' };
  }

  const monthsToReach = goal.monthlyContribution > 0 ? Math.ceil(remaining / goal.monthlyContribution) : null;
  const reachMonth = monthsToReach === null ? null : addMonths(today, monthsToReach);
  const monthsUntilTarget = targetDate ? Math.max(1, monthsBetween(today, targetDate)) : null;
  const requiredMonthly = monthsUntilTarget === null ? null : remaining / monthsUntilTarget;

  let status: GoalStatus;
  if (reachMonth === null) status = 'no-pace';
  else if (!targetDate) status = 'estimated';
  else status = reachMonth <= targetDate.toISOString().slice(0, 7) ? 'on-track' : 'late';

  return { pct, remaining, monthsToReach, reachMonth, requiredMonthly, status };
}
