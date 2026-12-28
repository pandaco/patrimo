import { describe, expect, it } from 'vitest';
import { WithdrawalAccount, contributionsLeft, simulateWithdrawal, spreadWithdrawal, withoutIncomeTax } from './withdrawal';

const account = (overrides: Partial<WithdrawalAccount>): WithdrawalAccount => ({
  glyph: 'pea', value: 10_000, contributed: 9300, matured: true, year: 2026, socialDue: true, household: 'single', ...overrides,
});

describe('retrait au prorata', () => {
  it('retrouve l’exemple de l’administration pour un PEA', () => {
    // BOI-RPPM-RCM-40-50-40 : 6 000 € retirés, plan de 10 000 €, 9 300 € versés → 420 € de gain.
    const result = simulateWithdrawal(account({}), 6000);
    expect(result.gain).toBeCloseTo(420);
    expect(result.contributions).toBeCloseTo(5580);
    expect(result.tax).toBeCloseTo(420 * 0.186);
    expect(result.net).toBeCloseTo(6000 - 78.12);
  });

  it('retrouve l’exemple de l’administration pour une assurance vie', () => {
    // BOI-RPPM-RCM-20-10-20-50 § 110 : 6 098 € retirés, contrat de 18 294 €, 15 245 € versés.
    const result = simulateWithdrawal(account({ glyph: 'av', value: 18_294, contributed: 15_245 }), 6098);
    expect(result.contributions).toBeCloseTo(5081.67, 1);
  });

  it('sort tout l’argent d’un PEA de moins de 5 ans, même pour un petit retrait', () => {
    const result = simulateWithdrawal(account({ matured: false }), 2000);
    expect(result).toMatchObject({ gross: 10_000, closesPlan: true });
    expect(result.tax).toBeCloseTo(700 * 0.314);
  });

  it('n’impose rien sur un compte en perte', () => {
    expect(simulateWithdrawal(account({ value: 8000 }), 2000)).toMatchObject({ gain: 0, tax: 0, net: 2000, parts: [] });
  });

  it('ne retire pas plus que le compte ne contient', () => {
    expect(simulateWithdrawal(account({}), 50_000).gross).toBe(10_000);
    expect(simulateWithdrawal(account({}), -5).gross).toBe(0);
  });
});

describe('abattement annuel de l’assurance vie', () => {
  const old = account({ glyph: 'av', value: 40_000, contributed: 30_000 });

  it('efface l’impôt sur le revenu, pas les prélèvements sociaux', () => {
    const result = simulateWithdrawal(old, 10_000);
    expect(result.allowanceUsed).toBeCloseTo(2500);
    expect(result.parts).toEqual([{ kind: 'social', rate: 17.2, base: 2500, amount: 430 }]);
  });

  it('taxe à 7,5 % ce qui le dépasse, et double pour un couple', () => {
    const income = (household: 'single' | 'couple') =>
      simulateWithdrawal({ ...old, household, socialDue: false }, 40_000).tax;
    expect(income('single')).toBeCloseTo((10_000 - 4600) * 0.075);
    expect(income('couple')).toBeCloseTo((10_000 - 9200) * 0.075);
  });

  it('n’existe pas avant 8 ans', () => {
    expect(simulateWithdrawal({ ...old, matured: false, socialDue: false }, 40_000).tax).toBeCloseTo(1280);
  });

  it('impose à 12,8 % la part de gains au-delà de 150 000 € versés', () => {
    const large = account({ glyph: 'av', value: 400_000, contributed: 300_000, socialDue: false });
    expect(simulateWithdrawal(large, 400_000).tax).toBeCloseTo((50_000 - 4600) * 0.075 + 50_000 * 0.128);
  });

  it('dit combien retirer dans l’année sans impôt sur le revenu', () => {
    expect(withoutIncomeTax(old)).toBeCloseTo(18_400);
    expect(simulateWithdrawal({ ...old, socialDue: false }, 18_400).tax).toBeCloseTo(0);
  });

  it('sert à nouveau chaque année quand le retrait est réparti', () => {
    const rows = spreadWithdrawal({ ...old, socialDue: false }, 40_000);
    expect(rows.map(row => row.years)).toEqual([1, 2, 3]);
    expect(rows.map(row => Math.round(row.tax))).toEqual([405, 60, 0]);
    expect(spreadWithdrawal(old, 10_000)).toEqual([]);
  });
});

describe('versements encore dans le compte', () => {
  it('ne retranche d’un retrait que sa part de versements', () => {
    // 10 000 € versés, 12 000 € de valeur, 6 000 € retirés : il reste 5 000 € versés, pas 4 000 €.
    expect(contributionsLeft(10_000, 6000, 6000)).toBeCloseTo(5000);
    expect(contributionsLeft(10_000, 0, 12_000)).toBe(10_000);
  });
});
