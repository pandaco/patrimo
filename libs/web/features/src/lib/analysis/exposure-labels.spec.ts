import { describe, expect, it } from 'vitest';
import { ExposureRow, exposureRows } from './exposure-labels';

const rounded = (rows: ExposureRow[]) => rows.map(row => ({ ...row, share: Math.round(row.share * 1e6) / 1e6 }));

describe('exposureRows', () => {
  it('merges the spellings of one sector under its French name', () => {
    const rows = exposureRows([
      { key: 'technology', pct: 0.3 }, { key: 'Technology', pct: 0.02 }, { key: 'financial_services', pct: 0.68 },
    ], 'sector');
    expect(rounded(rows)).toEqual([{ label: 'Finance', share: 68 }, { label: 'Technologie', share: 32 }]);
  });

  it('completes the total to 100 with one remainder, whatever the source calls it', () => {
    const rows = exposureRows([
      { key: 'United States', pct: 0.7 }, { key: 'China', pct: 0.05 }, { key: 'Japan', pct: 0.03 }, { key: 'Others', pct: 0.09 },
    ], 'country', 2);
    expect(rounded(rows)).toEqual([
      { label: 'États-Unis', share: 70 }, { label: 'Chine', share: 5 }, { label: 'Autres', share: 25 },
    ]);
  });

  it('keeps an unknown country as it is written, and stays empty without data', () => {
    expect(exposureRows([{ key: 'Peru', pct: 1 }], 'country')).toEqual([{ label: 'Peru', share: 100 }]);
    expect(exposureRows([], 'country')).toEqual([]);
  });
});
