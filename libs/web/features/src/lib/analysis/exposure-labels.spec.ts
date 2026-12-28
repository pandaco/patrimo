import { describe, expect, it } from 'vitest';
import { exposureRows } from './exposure-labels';

describe('exposureRows', () => {
  it('merges the spellings of one sector under its French name', () => {
    const rows = exposureRows([
      { key: 'technology', pct: 30 }, { key: 'Technology', pct: 2 }, { key: 'financial_services', pct: 68 },
    ], 'sector');
    expect(rows).toEqual([{ label: 'Finance', share: 68 }, { label: 'Technologie', share: 32 }]);
  });

  it('completes the total to 100 with one remainder, whatever the source calls it', () => {
    const rows = exposureRows([
      { key: 'United States', pct: 70 }, { key: 'China', pct: 5 }, { key: 'Japan', pct: 3 }, { key: 'Others', pct: 9 },
    ], 'country', 2);
    expect(rows).toEqual([
      { label: 'États-Unis', share: 70 }, { label: 'Chine', share: 5 }, { label: 'Autres', share: 25 },
    ]);
  });

  it('keeps an unknown country as it is written, and stays empty without data', () => {
    expect(exposureRows([{ key: 'Peru', pct: 100 }], 'country')).toEqual([{ label: 'Peru', share: 100 }]);
    expect(exposureRows([], 'country')).toEqual([]);
  });
});
