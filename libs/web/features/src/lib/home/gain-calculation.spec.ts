import type { WealthLineDto } from '@patrimo/contracts';
import { describe, expect, it } from 'vitest';
import type { Calculation } from '../shared/calculation/calculation';
import { gainSinceOpening, gainSincePurchase, gainsSincePurchase, periodGain } from './gain-calculation';

const now = new Date('2026-12-28');
const money = {
  cents: (amount: number) => `${amount.toFixed(2)} €`, euro: (amount: number) => `${amount.toFixed(0)} €`,
  percent: (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)} %`,
};
const line = (overrides: Partial<WealthLineDto>): WealthLineDto => ({
  id: 'line', envelopeId: 'pea', isin: 'ESE', label: 'S&P 500', assetType: 'stocks', value: 0,
  openingValue: 0, gain: null, capital: [], unrealisedGain: null, series: [], ...overrides,
});
const cash = (overrides: Partial<WealthLineDto>) => line({ isin: null, assetType: 'cash', label: 'Espèces', ...overrides });
const asked = (lines: WealthLineDto[], wholeAccounts = true) =>
  ({ label: 'PEA', caption: 'depuis le 1er janv.', openedOn: '2026-01-01', lines, wholeAccounts });
const read = (calculation: Calculation | null, block = 0) =>
  calculation?.blocks[block]?.steps.map(step => `${step.label} ${step.amount}`);
/** Refait l'addition écrite à l'écran, comme le ferait la personne qui la lit. */
const added = (steps: string[]) => steps.map(step => Number(step.replace(/^.*?([+−]? ?)(\d+\.\d\d) €$/, (_, sign, digits) => (sign.includes('−') ? '-' : '') + digits)));

describe('periodGain', () => {
  // 500 € achetés avec 300 € d'espèces et 200 € versés, 12 € de dividendes tombés sur les espèces.
  const fund = line({ value: 1600.337, openingValue: 1000, gain: 112.337, capital: [1000, 1500] });
  const pocket = cash({ value: 12, openingValue: 300, gain: 0 });

  it('lays out the value, the start, the payments and the gain of an account', () => {
    expect(read(periodGain(asked([fund, pocket]), money, now))).toEqual([
      'Valeur aujourd’hui 1612.34 €', 'Valeur au 1er janvier − 1300.00 €', 'Tes versements − 200.00 €', 'Ta plus-value + 112.34 €',
    ]);
  });

  it('speaks of purchases and dividends for a fund alone', () => {
    expect(read(periodGain(asked([fund], false), money, now))).toEqual([
      'Valeur aujourd’hui 1600.34 €', 'Valeur au 1er janvier − 1000.00 €', 'Tes achats − 500.00 €', 'Dividendes reçus + 12.00 €', 'Ta plus-value + 112.34 €',
    ]);
  });

  it.each([true, false])('adds up to the cent when redone by hand (whole account: %s)', whole => {
    const steps = added(read(periodGain(asked([fund, pocket], whole), money, now)) ?? []);
    expect(steps.slice(0, -1).reduce((sum, amount) => sum + amount, 0)).toBeCloseTo(steps.at(-1) ?? NaN, 5);
  });

  it('names sales and withdrawals, and a loss', () => {
    const sold = line({ value: 300, openingValue: 1000, gain: -50, capital: [1000, 350] });
    expect(read(periodGain(asked([sold], false), money, now))).toEqual([
      'Valeur aujourd’hui 300.00 €', 'Valeur au 1er janvier − 1000.00 €', 'Tes ventes + 650.00 €', 'Ta moins-value − 50.00 €',
    ]);
    expect(periodGain(asked([sold]), money, now)?.title).toBe('D’où vient ta moins-value ?');
    expect(read(periodGain(asked([sold]), money, now))).toContain('Tes retraits + 650.00 €');
  });

  it('shows what the percentage is measured on', () => {
    expect(read(periodGain(asked([fund, pocket]), money, now), 1)).toEqual([
      'Ta plus-value + 112.34 €', 'Argent placé en moyenne ÷ 1500.00 €', 'Résultat +7.5 %',
    ]);
    expect(periodGain(asked([cash({ value: 100, openingValue: 90, gain: 10 })], false), money, now)?.blocks).toHaveLength(1);
  });

  it('says what is left out for lack of history, and explains nothing without a gain', () => {
    const declared = line({ isin: null, assetType: 'commodities', value: 800, openingValue: 800 });
    expect(periodGain(asked([fund, declared]), money, now)?.note).toContain('800 € saisis à la main');
    expect(periodGain(asked([fund]), money, now)?.note).toBeUndefined();
    expect(periodGain(asked([declared]), money, now)).toBeNull();
  });
});

describe('since the opening and since the purchase', () => {
  it('adds back what was withdrawn', () => {
    expect(read(gainSinceOpening('PEA', 900, { paidIn: 1000, withdrawn: 300, source: 'deposits' }, money))).toEqual([
      'Valeur aujourd’hui 900.00 €', 'Tes retraits + 300.00 €', 'Tes versements − 1000.00 €', 'Ta plus-value + 200.00 €',
    ]);
  });

  it('compares what the shares are worth with what they cost', () => {
    const { blocks: [{ steps }] } = gainSincePurchase({ label: 'S&P 500', value: 1000, gain: 250, quantity: 10 }, String, money);
    expect(steps.map(step => `${step.detail} : ${step.amount}`)).toEqual([
      '10 parts à 100.00 € : 1000.00 €', '10 parts à 75.00 € en moyenne, frais compris : − 750.00 €', '+33.3 % du prix payé : + 250.00 €',
    ]);
  });

  it('adds up the funds, the best first', () => {
    expect(read(gainsSincePurchase('Actions', [{ label: 'Europe', gain: -20 }, { label: 'S&P 500', gain: 250 }], money))).toEqual([
      'S&P 500 + 250.00 €', 'Europe − 20.00 €', 'Ta plus-value + 230.00 €',
    ]);
  });
});
