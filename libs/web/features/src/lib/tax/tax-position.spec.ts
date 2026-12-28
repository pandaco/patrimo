import { describe, it, expect } from 'vitest';
import { TaxAccount, TaxOperation, contributionsOf, taxPosition } from './tax-position';

const now = new Date('2026-12-24');
const account = (overrides: Partial<TaxAccount>): TaxAccount => ({
  id: 'e', label: 'Compte', broker: 'Courtier', glyph: 'pea', openedAt: '2025-06-26',
  value: 12_000, cash: 0, invested: 0, ...overrides,
});
const operation = (type: string, amount: number): TaxOperation => ({ type, amount, fees: 0, taxes: 0 });

describe('fiscalité appliquée à un compte', () => {
  it('déduit le total versé des achats quand les versements manquent', () => {
    expect(contributionsOf(account({}), [operation('BUY', 900)])).toEqual({ amount: 900, source: 'purchases' });
    expect(contributionsOf(account({}), [operation('DEPOSIT', 1000), operation('BUY', 900)]))
      .toEqual({ amount: 1000, source: 'deposits' });
    expect(contributionsOf(account({}), [])).toBeNull();
  });

  it('ne retranche d’un ancien retrait que sa part de versements', () => {
    const operations = [operation('DEPOSIT', 10_000), operation('WITHDRAWAL', 6000)];
    expect(contributionsOf(account({ value: 6000 }), operations)?.amount).toBeCloseTo(5000);
    expect(contributionsOf(account({ glyph: 'livret', value: 6000 }), operations)?.amount).toBe(4000);
  });

  it('taxe un PEA de moins de 5 ans à 31,4 % des gains', () => {
    const position = taxPosition(account({}), [operation('DEPOSIT', 10_000)], 'single', now);
    expect(position.gain).toBe(2000);
    expect(position.tax).toBeCloseTo(628);
    expect(position.net).toBeCloseTo(11_372);
  });

  it('préfère le total saisi à la main', () => {
    const position = taxPosition(account({ declaredContributions: 11_000 }), [operation('DEPOSIT', 10_000)], 'single', now);
    expect(position.source).toBe('declared');
    expect(position.gain).toBe(1000);
  });

  it('taxe un compte-titres sur la plus-value des titres détenus', () => {
    const position = taxPosition(account({ glyph: 'cto', value: 5000, cash: 500, invested: 4000 }), [], 'single', now);
    expect(position.tax).toBeCloseTo(157);
  });

  it('applique l’abattement d’une assurance vie de plus de 8 ans', () => {
    const old = account({ glyph: 'av', openedAt: '2016-01-01', value: 20_000, declaredContributions: 10_000 });
    expect(taxPosition(old, [], 'single', now).tax).toBeCloseTo((10_000 - 4600) * 0.075);
    expect(taxPosition(old, [], 'couple', now).tax).toBeCloseTo((10_000 - 9200) * 0.075);
  });

  it('signale une valeur incompatible avec les versements', () => {
    expect(taxPosition(account({ value: 1000 }), [operation('DEPOSIT', 10_000)], 'single', now).inconsistent).toBe(true);
  });

  it('dit ce qui manque plutôt que de supposer un gain', () => {
    expect(taxPosition(account({}), [], 'single', now).missing).toBe('contributions');
    expect(taxPosition(account({ value: 0 }), [], 'single', now).missing).toBe('value');
  });
});
