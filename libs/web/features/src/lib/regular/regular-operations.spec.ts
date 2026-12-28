import { describe, expect, it } from 'vitest';
import { dueOccurrences, pendingThisMonth, regularSeries } from './regular-operations';

const operation = (date: string, amount: number, overrides: object = {}) => ({
  date, amount, type: 'BUY' as const, envelope: 'cto', etf: 'ACWI', qty: amount / 250, fees: 0, transferId: null, ...overrides,
});
const DECEMBER = new Date('2026-12-28T10:00:00');
const JANUARY = new Date('2027-01-05T10:00:00');

describe('regularSeries', () => {
  it('needs three months in a row', () => {
    const two = [operation('2026-12-02', 80), operation('2026-11-02', 80)];
    expect(regularSeries(two, DECEMBER)).toEqual([]);
    expect(regularSeries([...two, operation('2026-09-02', 80)], DECEMBER)).toEqual([]);
    expect(regularSeries([...two, operation('2026-10-02', 80)], DECEMBER)).toEqual([expect.objectContaining({
      key: 'cto|BUY|ACWI', accountId: 'cto', type: 'BUY', isin: 'ACWI', day: 2, amount: 80, wholeShares: null,
    })]);
  });

  it('follows whole shares whose price moves, and ignores a large purchase of the same fund', () => {
    const pea = { envelope: 'pea', etf: 'ESE' };
    const [series, ...others] = regularSeries([
      operation('2026-12-11', 8040, { ...pea, qty: 320, fees: 20 }), operation('2026-12-07', 500.4, { ...pea, qty: 20 }),
      operation('2026-11-09', 7410, { ...pea, qty: 300 }), operation('2026-11-09', 494.2, { ...pea, qty: 20 }),
      operation('2026-10-30', 507.6, { ...pea, qty: 20 }),
    ], DECEMBER);
    expect(series).toMatchObject({ amount: 500.4, wholeShares: 20, fees: 0, day: 9 });
    expect(others).toEqual([]);
  });

  it('keeps following a monthly payment whose amount was raised, not a one-off', () => {
    const av = { envelope: 'av', etf: null, type: 'DEPOSIT' as const, qty: 1 };
    const months = ['2026-09-15', '2026-10-14', '2026-11-13'].map(date => operation(date, 100, av));
    const [series] = regularSeries([...months, operation('2026-12-15', 20000, av), operation('2026-12-15', 200, av)], DECEMBER);
    expect(series).toMatchObject({ amount: 200, day: 14, wholeShares: null });
    expect(pendingThisMonth(series, DECEMBER)).toBeNull();
  });

  it('accepts any amount for interest, but not payments of very different sizes', () => {
    const interest = [3.1, 2.4, 8.6].map((amount, i) => operation(`2026-1${i}-01`, amount, { etf: null, type: 'INTEREST' as const }));
    expect(regularSeries(interest, DECEMBER)).toHaveLength(1);
    const payments = [300, 48, 400].map((amount, i) => operation(`2026-1${i}-12`, amount, { etf: null, type: 'DEPOSIT' as const }));
    expect(regularSeries(payments, DECEMBER)).toEqual([]);
  });

  it('ignores transfers between two accounts, sales, and a habit that has stopped', () => {
    const months = ['2026-10-02', '2026-11-02', '2026-12-02'];
    expect(regularSeries(months.map(date => operation(date, 80, { type: 'DEPOSIT', etf: null, transferId: 'x' })), DECEMBER)).toEqual([]);
    expect(regularSeries(months.map(date => operation(date, 80, { type: 'SELL' })), DECEMBER)).toEqual([]);
    const old = ['2026-06-02', '2026-07-02', '2026-08-03'].map(date => operation(date, 80));
    expect(regularSeries(old, new Date('2026-11-20T10:00:00'))).toHaveLength(1);
    expect(regularSeries(old, DECEMBER)).toEqual([]);
  });
});

describe('dueOccurrences', () => {
  const series = regularSeries(['2026-10-02', '2026-11-02', '2026-12-02'].map(date => operation(date, 80)), DECEMBER)[0];

  it('waits for the usual day, moved to the next trading day', () => {
    expect(dueOccurrences(series, DECEMBER)).toEqual([]);
    // Le 2 janvier 2027 est un samedi.
    expect(dueOccurrences(series, new Date('2027-01-03T10:00:00'))).toEqual([]);
    expect(dueOccurrences(series, JANUARY)).toEqual([{ id: 'regular|cto|BUY|ACWI|2027-01', series, date: '2027-01-04' }]);
    expect(pendingThisMonth(series, new Date('2027-01-01T10:00:00'))).toBe('regular|cto|BUY|ACWI|2027-01');
  });

  it('proposes every month missed since the last one', () => {
    expect(dueOccurrences(series, new Date('2027-02-10T10:00:00')).map(item => item.date)).toEqual(['2027-01-04', '2027-02-02']);
  });

  it('stays inside a short month', () => {
    const late = regularSeries(['2026-10-31', '2026-11-30', '2026-12-31'].map(date =>
      operation(date, 5, { type: 'INTEREST', etf: null })), new Date('2026-12-31T10:00:00'))[0];
    expect(late.day).toBe(31);
    expect(dueOccurrences(late, new Date('2027-02-28T10:00:00')).map(item => item.date)).toEqual(['2027-01-31', '2027-02-28']);
  });
});
