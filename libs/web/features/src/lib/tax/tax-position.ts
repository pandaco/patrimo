import { paymentsOf } from '@patrimo/contracts';
import { INCOME_TAX_RATE, envelopeTax, formatDate, socialRate } from './envelope-tax';
import { planBasis } from './plan-basis';
import { Household, TaxPart, WithdrawalAccount, contributionsLeft, isLifeInsurance, isPea, isPlan, simulateWithdrawal, taxOn } from './withdrawal';

/**
 * Fiscalité appliquée à un compte : ce qui resterait après un retrait total aujourd'hui.
 * Estimation — prélèvement forfaitaire, sans option pour le barème.
 */

export interface TaxAccount {
  id: string;
  label: string;
  broker: string;
  glyph: string;
  openedAt: string;
  value: number;
  cash: number;
  invested: number;
  declaredContributions?: number | null;
  fiscalBasis?: number | null;
  fiscalBasisDate?: string | null;
}

export interface TaxOperation {
  type: string;
  amount: number;
  fees: number;
  taxes: number;
  date?: string;
  etf?: string | null;
  qty?: number;
}

export type ContributionSource = 'declared' | 'deposits' | 'purchases';

export interface TaxPosition {
  contributed: number | null;
  source: ContributionSource | null;
  gain: number | null;
  tax: number | null;
  net: number | null;
  availability: string;
  /** Comment le chiffre a été obtenu, ou ce qu'il faut pour l'obtenir. */
  note: string | null;
  /** Information manquante que l'utilisateur peut saisir. */
  missing: 'value' | 'contributions' | null;
  /** Valeur et versements se contredisent : les chiffres sont à vérifier. */
  inconsistent?: boolean;
}

const referenceOf = ({ fiscalBasis, fiscalBasisDate }: Pick<TaxAccount, 'fiscalBasis' | 'fiscalBasisDate'>) =>
  fiscalBasis != null && fiscalBasisDate ? { basis: fiscalBasis, date: fiscalBasisDate } : null;

/** Versements encore sur le compte. Un retrait de PEA ou d'assurance vie n'en emporte qu'une part. */
export function contributionsOf(
  account: Pick<TaxAccount, 'glyph' | 'value' | 'fiscalBasis' | 'fiscalBasisDate'>,
  operations: readonly TaxOperation[],
): { amount: number; source: 'deposits' | 'purchases' } | null {
  // Un plan d'épargne salariale se calcule au prix d'achat moyen des parts, pas au prorata des versements.
  if (isPlan(account.glyph)) {
    const basis = planBasis(operations, referenceOf(account));
    return basis === null ? null : { amount: basis, source: 'deposits' };
  }
  const payments = paymentsOf(operations);
  if (!payments || payments.source === 'declared') return null;
  const { paidIn, withdrawn, source } = payments;
  const amount = isPea(account.glyph) || isLifeInsurance(account.glyph)
    ? contributionsLeft(paidIn, withdrawn, account.value)
    : paidIn - withdrawn;
  return amount > 0 ? { amount, source } : null;
}

/** Ce qu'il faut savoir d'un PEA ou d'une assurance vie pour y simuler un retrait, `null` si les versements manquent. */
export function withdrawalAccount(
  account: TaxAccount,
  operations: readonly TaxOperation[],
  household: Household,
  now = new Date(),
): WithdrawalAccount | null {
  const declared = account.declaredContributions;
  const contributed = declared ?? contributionsOf(account, operations)?.amount ?? null;
  // Le prix d'achat d'un plan ne vient pas du partage des versements : ce détail-là serait faux.
  const payments = declared == null && !isPlan(account.glyph) ? paymentsOf(operations) : null;
  if (contributed === null || !(account.value > 0)) return null;
  return {
    glyph: account.glyph,
    value: account.value,
    contributed,
    origin: declared != null
      ? { source: 'declared' }
      : payments && payments.source !== 'declared'
        ? { source: payments.source, paidIn: payments.paidIn, withdrawn: payments.withdrawn, value: account.value }
        : undefined,
    matured: envelopeTax(account, now)?.milestone?.reached ?? false,
    year: now.getUTCFullYear(),
    // En fonds euros, les prélèvements sociaux sont retenus chaque année.
    socialDue: !isLifeInsurance(account.glyph) || operations.some(operation => operation.type === 'BUY'),
    household,
  };
}

export interface SecuritiesTax {
  /** Espèces du compte, jamais imposées. */
  cash: number;
  cost: number;
  gain: number;
  parts: TaxPart[];
}

/** Compte-titres : seule la plus-value des titres détenus est encore à imposer. */
export function securitiesTax(account: TaxAccount, contributed: number | null, now = new Date()): SecuritiesTax | null {
  const known = account.invested > 0;
  const cost = known ? account.invested : contributed;
  if (cost === null) return null;
  // Sans le détail des achats, tout le compte se compare au total versé.
  const cash = known ? account.cash : 0;
  const gain = account.value - cash - cost;
  const base = Math.max(0, gain);
  const part = (kind: TaxPart['kind'], rate: number): TaxPart => ({ kind, rate, base, amount: taxOn(base, rate) });
  const parts = [part('income', INCOME_TAX_RATE), part('social', socialRate(account.glyph, now.getUTCFullYear()))];
  return { cash, cost, gain, parts: parts.filter(({ amount }) => amount > 0) };
}

function availabilityOf(account: TaxAccount, now: Date): string {
  const tax = envelopeTax(account, now);
  switch (account.glyph) {
    case 'livret':
    case 'cto':
      return 'À tout moment';
    case 'av':
      return !tax?.milestone || tax.milestone.reached
        ? 'À tout moment'
        : `À tout moment · mieux après le ${formatDate(tax.milestone.date)}`;
    case 'pea':
    case 'peapme':
      return !tax?.milestone || tax.milestone.reached
        ? 'À tout moment, sans fermer le plan'
        : `Après le ${formatDate(tax.milestone.date)} (avant : le plan ferme)`;
    case 'pee':
      return '5 ans après chaque versement';
    case 'per':
      return 'À la retraite';
    default:
      return '—';
  }
}

export function taxPosition(
  account: TaxAccount,
  operations: readonly TaxOperation[],
  household: Household = 'single',
  now = new Date(),
): TaxPosition {
  const { glyph, value } = account;
  const declared = account.declaredContributions;
  const deduced = contributionsOf(account, operations);
  const contributed = declared ?? deduced?.amount ?? null;
  const source: ContributionSource | null = declared != null ? 'declared' : deduced?.source ?? null;
  const base = { contributed, source, availability: availabilityOf(account, now) };
  const unknown = (note: string, missing: TaxPosition['missing'] = null): TaxPosition =>
    ({ ...base, gain: null, tax: null, net: null, note, missing });
  // Une valeur sous la moitié des versements trahit le plus souvent une saisie incomplète.
  const inconsistent = contributed !== null && value < contributed / 2;
  const result = (gain: number | null, tax: number, note: string | null): TaxPosition =>
    ({ ...base, gain, tax, net: value - tax, note, missing: null, inconsistent });

  if (!(value > 0)) return unknown('Valeur actuelle ou opérations à saisir.', 'value');
  if (glyph === 'livret') {
    return result(contributed === null ? null : value - contributed, 0, null);
  }
  if (!['pea', 'peapme', 'cto', 'av', 'pee'].includes(glyph)) return unknown('Impôt non estimé pour ce type de compte.');

  if (glyph === 'cto') {
    const securities = securitiesTax(account, contributed, now);
    return securities
      ? result(securities.gain, securities.parts.reduce((sum, part) => sum + part.amount, 0), 'Seule la plus-value des fonds est imposée.')
      : unknown('Total versé ou opérations à saisir.', 'contributions');
  }
  if (contributed === null) return unknown('Total versé ou opérations à saisir.', 'contributions');
  const gain = value - contributed;

  const basis = withdrawalAccount(account, operations, household, now) as WithdrawalAccount;
  const { tax } = simulateWithdrawal(basis, value);
  if (isPea(glyph)) return result(gain, tax, null);
  if (isPlan(glyph)) {
    const reference = referenceOf(account);
    const origin = reference
      ? `Prix d’achat repris du ${formatDate(reference.date)}, suivi des opérations depuis.`
      : 'Prix d’achat moyen des parts, d’après les opérations.';
    return result(gain, tax, `${origin} Une partie peut être encore bloquée.`);
  }
  const socialNote = basis.socialDue
    ? 'Un peu surestimé : la part en fonds euros a déjà payé ses prélèvements sociaux.'
    : null;
  return result(gain, tax, socialNote);
}
