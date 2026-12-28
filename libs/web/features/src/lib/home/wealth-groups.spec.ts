import type { WealthLineDto } from '@patrimo/contracts';
import { describe, expect, it } from 'vitest';
import { averageCapital, groupByAccount, groupByType, summarise } from './wealth-groups';

const line = (overrides: Partial<WealthLineDto>): WealthLineDto => ({
  id: 'line', envelopeId: 'pea', isin: null, label: '', assetType: 'stocks', value: 0,
  openingValue: 0, gain: null, capital: [], unrealisedGain: null, series: [], ...overrides,
});

const lines = [
  line({ id: 'a', value: 600, gain: 100, capital: [500, 500], series: [0, 100] }),
  line({ id: 'b', envelopeId: 'cto', value: 300, gain: -50, capital: [350, 350], series: [0, -50] }),
  line({ id: 'c', envelopeId: 'cto', assetType: 'cash', value: 100, gain: 0, series: [0, 0] }),
  line({ id: 'd', envelopeId: 'or', assetType: 'commodities', value: 1000 }),
];

describe('wealth groups', () => {
  it('adds up gains and rates them on the money that worked', () => {
    const total = summarise(lines);
    expect(total).toMatchObject({ value: 2000, gain: 50, unmeasured: 1000, series: [0, 50] });
    expect(total.percent).toBeCloseTo((50 / 850) * 100);
  });

  it('finds what was paid in, so that start, payments and gain add up to the value', () => {
    const bought = line({ value: 600, openingValue: 100, gain: 100, capital: [100, 500] });
    // 400 € d'espèces investis, 100 € versés pendant la période.
    const spent = line({ assetType: 'cash', value: 0, openingValue: 300, gain: 0 });
    const declared = line({ assetType: 'commodities', value: 1000, openingValue: 1000 });
    expect(summarise([bought, spent, declared])).toMatchObject({ value: 1600, opening: 1400, contributed: 100, gain: 100 });
  });

  it('says « unknown » rather than zero when nothing has a history', () => {
    expect(summarise([lines[3]])).toMatchObject({ value: 1000, gain: null, percent: null, series: [] });
  });

  it('gives the same total by type and by account', () => {
    const accounts = [{ id: 'pea', label: 'PEA' }, { id: 'cto', label: 'CTO' }, { id: 'or', label: 'Or' }];
    const sum = (groups: { value: number }[]) => groups.reduce((total, group) => total + group.value, 0);
    expect(sum(groupByType(lines))).toBe(2000);
    expect(sum(groupByAccount(lines, accounts))).toBe(2000);
  });

  it('sorts by value and hides the types that are not held', () => {
    expect(groupByType(lines).map(group => [group.id, group.share])).toEqual([
      ['commodities', 50], ['stocks', 45], ['cash', 5],
    ]);
  });

  it('keeps a type sold during the period when it earned something', () => {
    const sold = line({ assetType: 'bonds', value: 0, gain: 12, capital: [400, 400] });
    expect(groupByType([sold]).map(group => group.id)).toEqual(['bonds']);
  });

  it('keeps an empty account, so it can be completed', () => {
    const [, empty] = groupByAccount(lines.slice(0, 1), [{ id: 'pea', label: 'PEA' }, { id: 'av', label: 'Linxea' }]);
    expect(empty).toMatchObject({ id: 'av', value: 0, gain: null, share: 0 });
  });
});

describe('averageCapital', () => {
  const placed = (...capital: number[]) => line({ gain: 0, capital });

  it('counts a payment for the days it worked', () => {
    // 1 000 € toute la période, 3 000 € de plus sur la dernière moitié.
    expect(averageCapital([placed(1000, 1000, 1000, 4000, 4000)])).toBe(2500);
  });

  it('starts on the first day held, so a recent purchase is not inflated', () => {
    expect(averageCapital([placed(0, 0, 0, 0, 500)])).toBe(500);
  });

  it('stops counting once everything is sold, whatever the profit taken out', () => {
    expect(averageCapital([placed(400, 400, 400, -50, -50)])).toBe(400);
    expect(averageCapital([placed(500, -50)])).toBe(500);
  });

  it('follows the money from one line to another without counting it twice', () => {
    expect(averageCapital([placed(500, 500, -100), placed(0, 0, 600)])).toBe(500);
  });

  it('gives up when nearly all the money arrived at the end', () => {
    const arriving = (quietDays: number) => line({ gain: 100, capital: [100, ...Array(quietDays).fill(100), 10_100] });
    expect(averageCapital([arriving(9)])).toBe(1100);
    expect(summarise([arriving(300)])).toMatchObject({ gain: 100, percent: null });
  });

  it('has nothing to rate without money placed', () => {
    expect(averageCapital([])).toBeNull();
    expect(averageCapital([placed(0, 0)])).toBeNull();
  });
});
