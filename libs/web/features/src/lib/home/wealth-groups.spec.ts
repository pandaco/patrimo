import type { WealthLineDto } from '@patrimo/contracts';
import { describe, expect, it } from 'vitest';
import { groupByAccount, groupByType, summarise } from './wealth-groups';

const line = (overrides: Partial<WealthLineDto>): WealthLineDto => ({
  id: 'line', envelopeId: 'pea', isin: null, label: '', assetType: 'stocks', value: 0,
  gain: null, capitalBase: null, unrealisedGain: null, series: [], ...overrides,
});

const lines = [
  line({ id: 'a', value: 600, gain: 100, capitalBase: 500, series: [0, 100] }),
  line({ id: 'b', envelopeId: 'cto', value: 300, gain: -50, capitalBase: 350, series: [0, -50] }),
  line({ id: 'c', envelopeId: 'cto', assetType: 'cash', value: 100, gain: 0, capitalBase: 0, series: [0, 0] }),
  line({ id: 'd', envelopeId: 'or', assetType: 'commodities', value: 1000 }),
];

describe('wealth groups', () => {
  it('adds up gains and rates them on the money that worked', () => {
    const total = summarise(lines);
    expect(total).toMatchObject({ value: 2000, gain: 50, unmeasured: 1000, series: [0, 50] });
    expect(total.percent).toBeCloseTo((50 / 850) * 100);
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
    const sold = line({ assetType: 'bonds', value: 0, gain: 12, capitalBase: 400 });
    expect(groupByType([sold]).map(group => group.id)).toEqual(['bonds']);
  });

  it('keeps an empty account, so it can be completed', () => {
    const [, empty] = groupByAccount(lines.slice(0, 1), [{ id: 'pea', label: 'PEA' }, { id: 'av', label: 'Linxea' }]);
    expect(empty).toMatchObject({ id: 'av', value: 0, gain: null, share: 0 });
  });
});
