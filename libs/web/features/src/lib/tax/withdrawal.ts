import { INCOME_TAX_RATE, socialRate } from './envelope-tax';

/**
 * Impôt sur un retrait de PEA ou d'assurance vie, au prorata : un retrait contient la même part
 * de gains que le compte entier, et seule cette part est imposée.
 *
 * Gain du retrait = retrait − versements × retrait ÷ valeur du compte.
 * Sources : BOI-RPPM-RCM-40-50-40 (PEA) et BOI-RPPM-RCM-20-10-20-50 § 80 (assurance vie).
 * Estimation : prélèvement forfaitaire, sans option pour le barème.
 */

/** `couple` : abattement d'assurance vie doublé (imposition commune). */
export type Household = 'single' | 'couple';

export const LIFE_INSURANCE_ALLOWANCE: Record<Household, number> = { single: 4600, couple: 9200 };
const REDUCED_RATE = 7.5;
/** Au-delà de ce total versé, la part de gains qui dépasse est imposée à 12,8 %. */
const REDUCED_RATE_PREMIUMS = 150_000;

export interface WithdrawalAccount {
  glyph: string;
  /** Valeur du compte le jour du retrait. */
  value: number;
  /** Versements encore dans le compte. */
  contributed: number;
  /** D'où vient ce montant, pour l'écrire dans le calcul. `value` : celle qui a servi à partager les retraits passés. */
  origin?: { source: 'declared' } | { source: 'deposits' | 'purchases'; paidIn: number; withdrawn: number; value: number };
  /** 5 ans passés pour un PEA, 8 ans pour une assurance vie. */
  matured: boolean;
  /** Année du retrait, pour le taux des prélèvements sociaux. */
  year: number;
  /** Faux quand les prélèvements sociaux ont déjà été retenus chaque année (fonds euros). */
  socialDue: boolean;
  household: Household;
}

export interface TaxPart {
  kind: 'income' | 'social';
  /** Taux en %. */
  rate: number;
  base: number;
  amount: number;
}

export interface Withdrawal {
  /** Ce qui sort du compte : tout, quand le retrait ferme le PEA. */
  gross: number;
  closesPlan: boolean;
  /** Part de gains dans le compte, donc dans le retrait, de 0 à 1. */
  gainShare: number;
  gain: number;
  /** Part du retrait qui est de l'argent versé, jamais imposée. */
  contributions: number;
  allowanceUsed: number;
  parts: TaxPart[];
  tax: number;
  net: number;
}

/** Chaque impôt s'arrondit au centime : la somme écrite à l'écran tombe alors juste. */
export const taxOn = (base: number, rate: number): number => Math.round(base * rate) / 100;

export const isPea = (glyph: string): boolean => glyph === 'pea' || glyph === 'peapme';
/** Plan d'épargne salariale : le gain n'y supporte que les prélèvements sociaux. */
export const isPlan = (glyph: string): boolean => glyph === 'pee';
export const isLifeInsurance = (glyph: string): boolean => glyph === 'av';

/** Abattement annuel dont le compte profite : une assurance vie de plus de 8 ans seulement. */
export function allowanceOf(account: WithdrawalAccount): number {
  return isLifeInsurance(account.glyph) && account.matured ? LIFE_INSURANCE_ALLOWANCE[account.household] : 0;
}

const gainShareOf = ({ value, contributed }: WithdrawalAccount): number =>
  value > 0 ? Math.max(0, value - contributed) / value : 0;

/** Gains soumis à l'impôt sur le revenu, taux par taux, abattement déduit. */
function incomeBases(account: WithdrawalAccount, gain: number): { rate: number; base: number }[] {
  if (isPlan(account.glyph)) return [];
  if (!account.matured) return [{ rate: INCOME_TAX_RATE, base: gain }];
  if (isPea(account.glyph)) return [];
  const reducedShare = Math.min(1, REDUCED_RATE_PREMIUMS / Math.max(1, account.contributed));
  const allowance = allowanceOf(account);
  const reduced = gain * reducedShare;
  // L'abattement efface d'abord les gains à 7,5 %, puis ceux à 12,8 %.
  return [
    { rate: REDUCED_RATE, base: Math.max(0, reduced - allowance) },
    { rate: INCOME_TAX_RATE, base: Math.max(0, gain - reduced - Math.max(0, allowance - reduced)) },
  ];
}

export function simulateWithdrawal(account: WithdrawalAccount, amount: number): Withdrawal {
  const closesPlan = isPea(account.glyph) && !account.matured;
  const gross = closesPlan ? account.value : Math.min(Math.max(0, amount), account.value);
  const gainShare = gainShareOf(account);
  const gain = gross * gainShare;
  const parts: TaxPart[] = [
    ...incomeBases(account, gain).map(part => ({ kind: 'income' as const, ...part })),
    { kind: 'social' as const, rate: socialRate(account.glyph, account.year), base: account.socialDue ? gain : 0 },
  ]
    .filter(part => part.base > 0)
    .map(part => ({ ...part, amount: taxOn(part.base, part.rate) }));
  const tax = parts.reduce((sum, part) => sum + part.amount, 0);
  return {
    gross, closesPlan, gainShare, gain, parts, tax,
    contributions: gross - gain,
    allowanceUsed: Math.min(gain, allowanceOf(account)),
    net: gross - tax,
  };
}

/** Ce qu'on peut retirer dans l'année sans impôt sur le revenu, grâce à l'abattement. */
export function withoutIncomeTax(account: WithdrawalAccount): number {
  const share = gainShareOf(account);
  return share > 0 ? Math.min(account.value, allowanceOf(account) / share) : account.value;
}

export interface SpreadWithdrawal {
  years: number;
  perYear: number;
  tax: number;
  net: number;
}

const MAXIMUM_YEARS = 10;

/**
 * Le même retrait réparti sur plusieurs années : l'abattement sert à nouveau chaque année.
 * Vide quand l'abattement d'une seule année suffit. Les gains à venir ne sont pas comptés.
 */
export function spreadWithdrawal(account: WithdrawalAccount, amount: number): SpreadWithdrawal[] {
  const allowance = allowanceOf(account);
  const once = simulateWithdrawal(account, amount);
  if (allowance === 0 || once.gain <= allowance) return [];
  const last = Math.min(MAXIMUM_YEARS, Math.ceil(once.gain / allowance));
  // Au plus cinq lignes : le début, où l'on gagne le plus, et la fin.
  const choices = last <= 5 ? Array.from({ length: last }, (_, index) => index + 1) : [1, 2, 3, 5, last];
  return choices.map(years => {
    const { tax } = simulateWithdrawal(account, once.gross / years);
    return { years, perYear: once.gross / years, tax: tax * years, net: once.gross - tax * years };
  });
}

/**
 * Versements encore dans le compte après des retraits. Chaque retrait emporte sa part de versements,
 * pas son montant entier. La valeur du jour de ces retraits n'est pas connue ici : la part de gains
 * est supposée la même depuis l'ouverture.
 */
export function contributionsLeft(paidIn: number, withdrawn: number, value: number): number {
  return withdrawn > 0 ? paidIn * value / (value + withdrawn) : paidIn;
}
