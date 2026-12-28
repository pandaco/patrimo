import { describe, expect, it } from 'vitest';
import { envelopeTax, socialRate, taxReminders } from './envelope-tax';

const envelope = (glyph: string, openedAt: string) => ({ id: glyph, label: glyph.toUpperCase(), broker: 'x', glyph, openedAt });
const NOW = new Date('2026-12-01T00:00:00Z');

describe('envelopeTax', () => {
  it('keeps life insurance at 17.2 % while the PEA and the CTO moved to 18.6 %', () => {
    expect(socialRate('av', 2026)).toBe(17.2);
    expect(socialRate('pea', 2026)).toBe(18.6);
    expect(socialRate('cto', 2025)).toBe(17.2);
  });

  it('dates the PEA at five years and life insurance at eight', () => {
    expect(envelopeTax(envelope('pea', '2025-06-26'), NOW)?.milestone).toMatchObject({ date: '2030-06-26', reached: false });
    expect(envelopeTax(envelope('av', '2018-03-01'), NOW)?.milestone).toMatchObject({ date: '2026-03-01', reached: true, progress: 100 });
  });

  it('gives the CTO no milestone and regulated savings no card', () => {
    expect(envelopeTax(envelope('cto', '2024-09-02'), NOW)?.milestone).toBeNull();
    expect(envelopeTax(envelope('livret', '2024-09-02'), NOW)).toBeNull();
  });
});

describe('taxReminders', () => {
  it('warns about a near milestone and the year-end gestures', () => {
    const ids = taxReminders([envelope('pea', '2022-02-01'), envelope('av', '2010-01-01'), envelope('cto', '2024-01-01')], NOW).map(r => r.id);
    expect(ids).toEqual(['milestone-pea', 'av-allowance', 'cto-losses']);
  });

  it('stays silent out of season', () => {
    expect(taxReminders([envelope('cto', '2024-01-01')], new Date('2026-08-01T00:00:00Z'))).toEqual([]);
  });
});
