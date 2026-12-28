import { describe, expect, it } from 'vitest';
import { totalOrigin } from './total-origin';

const NOW = new Date(2026, 11, 28);
const read = (value: number, contributed: number, gain: number | null, openedOn = '2026-01-01') =>
  totalOrigin({ value, contributed, gain }, openedOn, NOW).map(part => `${part.sign}${part.amount} ${part.text}`);

describe('totalOrigin', () => {
  it('splits the total between the start, what was paid in and the gain', () => {
    expect(read(120_000, 80_000, 2_000)).toEqual(['38000 au 1er janvier', '+80000 versés', '+2000 de plus-value']);
  });

  it('always adds up to the total shown, whatever the rounding', () => {
    // 100,4 + 100,4 + 100,4 = 301,2 : arrondis séparément, ils ne feraient que 300.
    const parts = totalOrigin({ value: 301.2, contributed: 100.4, gain: 100.4 }, '2026-01-01', NOW);
    expect(parts.reduce((sum, part) => sum + part.amount, 0)).toBe(301);
  });

  it('names a withdrawal and a loss', () => {
    expect(read(8_000, -1_500, -500, '2025-12-28')).toEqual(['10000 au 28 décembre 2025', '−1500 retirés', '−500 de moins-value']);
  });

  it('drops what is zero, and says nothing when it would repeat the total', () => {
    expect(read(5_300, 5_000, 300)).toEqual(['5000 versés', '+300 de plus-value']);
    expect(read(5_000, 0, null)).toEqual([]);
    expect(read(5_000, 5_000, 0)).toEqual([]);
  });
});
