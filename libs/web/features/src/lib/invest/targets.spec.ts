import { describe, expect, it } from 'vitest';
import { toAllocationTargets } from './targets';

const funds = [
  { ticker: 'ESE', alloc: 'Core' as const }, { ticker: 'PCEU', alloc: 'Satellite' as const }, { ticker: 'OBL', alloc: 'Obligations' as const },
];

describe('toAllocationTargets', () => {
  it('derives the broader levels from the share of each fund', () => {
    expect(toAllocationTargets({ ESE: 60, PCEU: 30, OBL: 10 }, funds, null)).toEqual({
      strategic: { stocks: 90, bonds: 10 },
      tactic: { core: 60, satellite: 30, bonds: 10 },
      etf: { ESE: 60, PCEU: 30, OBL: 10 },
    });
  });

  it('drops a fund at zero and keeps the account targets already saved', () => {
    const previous = { strategic: { stocks: 90, bonds: 10 }, tactic: { core: 0, satellite: 0, bonds: 0 }, etf: {}, envelope: { pea: 100 } };
    const targets = toAllocationTargets({ ESE: 100, PCEU: 0 }, funds, previous);
    expect(targets.etf).toEqual({ ESE: 100 });
    expect(targets.envelope).toEqual({ pea: 100 });
  });
});
