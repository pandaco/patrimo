import { describe, expect, it } from 'vitest';
import type { Calculation } from '../shared/calculation/calculation';
import { accountTaxCalculation, yearlyTaxCalculation } from './tax-calculation';
import type { TaxAccount, TaxOperation } from './tax-position';

const now = new Date('2026-12-28');
const money = { cents: (amount: number) => `${amount.toFixed(2)} €`, euro: (amount: number) => `${amount.toFixed(0)} €` };
const account = (overrides: Partial<TaxAccount>): TaxAccount => ({
  id: 'e', label: 'Compte', broker: 'Courtier', glyph: 'pea', openedAt: '2025-06-26', value: 12_000, cash: 0, invested: 0, ...overrides,
});
const deposit = (amount: number): TaxOperation[] => [{ type: 'DEPOSIT', amount, fees: 0, taxes: 0 }];
const write = (calculation: Calculation | null) => calculation?.blocks[0].steps.map(step => `${step.label} ${step.amount}`) ?? [];
/** Sans la dernière ligne, « Reste après impôt ». */
const read = (calculation: Calculation | null) => write(calculation).slice(0, -1);
const left = (calculation: Calculation | null) => write(calculation).at(-1);

describe('accountTaxCalculation', () => {
  it('goes from the value of a young PEA to its tax, then to what is left', () => {
    const calculation = accountTaxCalculation(account({}), deposit(10_000), 'single', money, now);
    expect(read(calculation)).toEqual([
      'Valeur du compte 12000.00 €', 'Versements − 10000.00 €', 'Plus-value dans le compte 2000.00 €',
      'Impôt sur le revenu 256.00 €', 'Prélèvements sociaux 372.00 €', 'Impôt à déduire 628.00 €',
    ]);
    expect(calculation?.blocks[0].steps[4].detail).toMatch(/18,6\s% × 2000\.00 €/);
    expect(left(calculation)).toBe('Reste après impôt 11372.00 €');
  });

  it('says why the payments shown are less than what was paid in, after a withdrawal', () => {
    const operations = [...deposit(10_000), { type: 'WITHDRAWAL', amount: 3000, fees: 0, taxes: 0 }];
    const detail = accountTaxCalculation(account({}), operations, 'single', money, now)?.blocks[0].steps[1].detail;
    expect(detail).toBe('10000.00 € versés × 12000.00 € ÷ (12000.00 € + 3000.00 € déjà retirés) : chaque retrait passé en a emporté une part');
  });

  it('does not explain the purchase price of an employee savings plan with the payments', () => {
    const operations = [...deposit(10_000), { type: 'BUY', amount: 10_000, fees: 0, taxes: 0, etf: 'A', qty: 100 }];
    const step = accountTaxCalculation(account({ glyph: 'pee' }), operations, 'single', money, now)?.blocks[0].steps[1];
    expect(step?.label).toBe('Prix d’achat des parts');
    expect(step?.detail).toBeUndefined();
  });

  it('leaves the cash of a securities account out of the tax', () => {
    const calculation = accountTaxCalculation(account({ glyph: 'cto', value: 5000, cash: 500, invested: 4000 }), [], 'single', money, now);
    expect(read(calculation)).toEqual([
      'Valeur du compte 5000.00 €', 'Espèces − 500.00 €', 'Prix payé pour les fonds − 4000.00 €', 'Plus-value 500.00 €',
      'Impôt sur le revenu 64.00 €', 'Prélèvements sociaux 93.00 €', 'Impôt à déduire 157.00 €',
    ]);
    expect(left(calculation)).toBe('Reste après impôt 4843.00 €');
  });

  it('takes no tax on a loss', () => {
    const calculation = accountTaxCalculation(account({ glyph: 'cto', value: 3500, invested: 4000 }), [], 'single', money, now);
    expect(read(calculation).slice(-2)).toEqual(['Moins-value − 500.00 €', 'Impôt à déduire 0.00 €']);
    expect(read(accountTaxCalculation(account({ value: 9000 }), deposit(10_000), 'single', money, now)).slice(1)).toEqual([
      'Versements − 10000.00 €', 'Moins-value dans le compte − 1000.00 €', 'Impôt à déduire 0.00 €',
    ]);
  });

  it('shows the allowance of an old life insurance, and the social levies already paid', () => {
    const old = account({ glyph: 'av', openedAt: '2016-01-01', value: 20_000, declaredContributions: 10_000 });
    expect(read(accountTaxCalculation(old, [], 'single', money, now)).slice(3)).toEqual([
      'Abattement de l’année − 4600.00 €', 'Impôt sur le revenu 405.00 €', 'Prélèvements sociaux 0.00 €', 'Impôt à déduire 405.00 €',
    ]);
  });

  it('says that a savings account pays nothing, and stays silent without the figures', () => {
    expect(read(accountTaxCalculation(account({ glyph: 'livret' }), deposit(10_000), 'single', money, now))).toEqual(['Valeur du compte 12000.00 €', 'Impôt à déduire 0.00 €']);
    expect(accountTaxCalculation(account({}), [], 'single', money, now)).toBeNull();
    expect(accountTaxCalculation(account({ glyph: 'per' }), deposit(10_000), 'single', money, now)).toBeNull();
  });
});

describe('yearlyTaxCalculation', () => {
  it('applies both rates of the year to the sales', () => {
    const estimate = { taxableRealizedYtd: 1000, deferredRealizedYtd: 0, incomeTax: 128, socialTax: 186, pfuTotal: 314, peaStatuses: [] };
    expect(write(yearlyTaxCalculation(2026, estimate, money))).toEqual([
      'Plus-value sur les ventes 1000.00 €', 'Impôt sur le revenu 128.00 €', 'Prélèvements sociaux 186.00 €', 'Impôt à prévoir 314.00 €',
    ]);
  });
});
