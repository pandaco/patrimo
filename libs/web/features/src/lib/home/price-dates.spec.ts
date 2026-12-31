import type { WealthLineDto } from '@patrimo/contracts';
import { describe, expect, it } from 'vitest';
import { lastPriceDay, priceDateNotices } from './price-dates';

const line = (label: string, priceDates?: WealthLineDto['priceDates']) => ({ label, priceDates }) as WealthLineDto;
const now = new Date(2026, 11, 30);
const notices = (...lines: WealthLineDto[]) => priceDateNotices(lines, '2026-01-01', now);

describe('priceDateNotices', () => {
  it('says nothing when every price is current', () => {
    expect(notices(line('Fonds'))).toEqual([]);
    expect(lastPriceDay([line('Fonds')], now)).toBeNull();
  });

  it('gives both dates when neither matches the period', () => {
    const lines = [line('Fonds', { opening: '2025-03-14', closing: '2026-06-10' })];
    expect(priceDateNotices(lines, '2026-01-01', now)).toEqual(['Fonds : calcul fait du prix du 14 mars 2025 à celui du 10 juin.']);
    expect(lastPriceDay(lines, now)).toBe('au prix du 10 juin');
  });

  it('says when the purchase price stands for a missing one', () => {
    expect(notices(line('Fonds', { opening: null })))
      .toEqual(['Fonds : prix d’achat retenu au départ, faute de prix au 1er janvier.']);
  });

  it('says a fund held in two accounts only once', () => {
    const fund = line('Fonds', { closing: '2026-06-10' });
    expect(notices(fund, fund)).toEqual(['Fonds : dernier prix connu du 10 juin.']);
  });
});
