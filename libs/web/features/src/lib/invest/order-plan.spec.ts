import { describe, expect, it } from 'vitest';
import { TargetFund, planOrders } from './order-plan';

const fund = (overrides: Partial<TargetFund>): TargetFund => ({
  isin: 'A', ticker: 'A', name: 'Fonds A', price: 10, value: 0, target: 100, allowed: true, ...overrides,
});

describe('planOrders', () => {
  it('follows the target when nothing is held yet', () => {
    const plan = planOrders([fund({ target: 70 }), fund({ isin: 'B', target: 30 })], 1000, true);
    expect(plan.orders.map(order => order.quantity)).toEqual([70, 30]);
    expect(plan.left).toBe(0);
  });

  it('gives everything to the fund that lags, and never sells the other', () => {
    const plan = planOrders([fund({ value: 900, target: 50 }), fund({ isin: 'B', value: 100, target: 50 })], 200, true);
    expect(plan.orders.map(order => order.quantity)).toEqual([0, 20]);
    expect(plan.orders[1].share).toBe(10);
    expect(plan.orders[1].shareAfter).toBeCloseTo(25);
  });

  it('buys whole shares only and never spends more than the amount', () => {
    const plan = planOrders([
      fund({ price: 33, target: 65 }), fund({ isin: 'B', price: 47, target: 20 }), fund({ isin: 'C', price: 29, target: 15 }),
    ], 750, true);
    expect(plan.orders.every(order => Number.isInteger(order.quantity))).toBe(true);
    expect(plan.spent).toBeLessThanOrEqual(750);
    expect(plan.left).toBeLessThan(47);
    expect(plan.spent + plan.left).toBeCloseTo(750);
  });

  it('spends the whole amount where fractions of a share are allowed', () => {
    const plan = planOrders([fund({ price: 560, target: 100 })], 100, false);
    expect(plan.orders[0].quantity).toBeCloseTo(0.1785);
    expect(plan.left).toBeLessThan(0.1);
  });

  it('leaves out a fund the account cannot hold, and one without a price', () => {
    const plan = planOrders([
      fund({ target: 50 }), fund({ isin: 'B', target: 25, allowed: false }), fund({ isin: 'C', target: 25, price: 0 }),
    ], 100, true);
    expect(plan.orders.map(order => order.quantity)).toEqual([10, 0, 0]);
  });

  it('plans nothing for an amount of zero', () => {
    const plan = planOrders([fund({ value: 500 })], 0, true);
    expect(plan.orders[0].quantity).toBe(0);
    expect(plan.spent).toBe(0);
  });
});
