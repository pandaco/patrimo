import { INCOME_TAX_RATE, envelopeTax, formatDate, socialRate } from './envelope-tax';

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
}

export interface TaxOperation {
  type: string;
  amount: number;
  fees: number;
  taxes: number;
}

/** `couple` : abattement d'assurance vie doublé (imposition commune). */
export type Household = 'single' | 'couple';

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

const AV_ALLOWANCE: Record<Household, number> = { single: 4600, couple: 9200 };
const AV_REDUCED_RATE = 7.5;
const AV_PREMIUM_THRESHOLD = 150_000;

export function contributionsOf(
  operations: readonly TaxOperation[],
): { amount: number; source: 'deposits' | 'purchases' } | null {
  let deposits = 0;
  let purchases = 0;
  for (const operation of operations) {
    if (operation.type === 'DEPOSIT') deposits += operation.amount;
    if (operation.type === 'WITHDRAWAL') deposits -= operation.amount;
    if (operation.type === 'BUY') purchases += operation.amount + operation.fees + operation.taxes;
    if (operation.type === 'SELL') purchases -= operation.amount - operation.fees - operation.taxes;
  }
  if (deposits <= 0 && purchases <= 0) return null;
  // Le plus grand des deux : un versement saisi finance déjà les achats.
  return deposits >= purchases
    ? { amount: deposits, source: 'deposits' }
    : { amount: purchases, source: 'purchases' };
}

function availabilityOf(account: TaxAccount, now: Date): string {
  const tax = envelopeTax(account, now);
  switch (account.glyph) {
    case 'livret':
    case 'cto':
      return 'Quand tu veux';
    case 'av':
      return !tax?.milestone || tax.milestone.reached
        ? 'Quand tu veux'
        : `Quand tu veux · mieux après le ${formatDate(tax.milestone.date)}`;
    case 'pea':
    case 'peapme':
      return !tax?.milestone || tax.milestone.reached
        ? 'Quand tu veux, sans fermer le plan'
        : `Après le ${formatDate(tax.milestone.date)} (avant : le plan ferme)`;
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
  const deduced = contributionsOf(operations);
  const contributed = declared ?? deduced?.amount ?? null;
  const source: ContributionSource | null = declared != null ? 'declared' : deduced?.source ?? null;
  const base = { contributed, source, availability: availabilityOf(account, now) };
  const unknown = (note: string, missing: TaxPosition['missing'] = null): TaxPosition =>
    ({ ...base, gain: null, tax: null, net: null, note, missing });
  // Une valeur sous la moitié des versements trahit le plus souvent une saisie incomplète.
  const inconsistent = contributed !== null && value < contributed / 2;
  const result = (gain: number | null, tax: number, note: string | null): TaxPosition =>
    ({ ...base, gain, tax, net: value - tax, note, missing: null, inconsistent });

  if (!(value > 0)) return unknown('Saisis la valeur actuelle ou tes opérations.', 'value');
  if (glyph === 'livret') {
    return result(contributed === null ? null : value - contributed, 0, 'Intérêts exonérés.');
  }
  if (!['pea', 'peapme', 'cto', 'av'].includes(glyph)) return unknown('Impôt non estimé pour ce type de compte.');

  // Compte-titres : seule la plus-value des titres détenus est encore à imposer.
  const securitiesCost = glyph === 'cto' && account.invested > 0 ? account.invested : null;
  if (securitiesCost === null && contributed === null) {
    return unknown('Saisis le total versé ou tes opérations.', 'contributions');
  }
  const gain = securitiesCost !== null ? value - account.cash - securitiesCost : value - (contributed as number);
  const taxable = Math.max(0, gain);
  const social = socialRate(glyph, now.getUTCFullYear());
  const reached = envelopeTax(account, now)?.milestone?.reached ?? false;

  if (glyph === 'cto') return result(gain, taxable * (INCOME_TAX_RATE + social) / 100, 'Sur la plus-value des titres détenus.');
  if (glyph === 'pea' || glyph === 'peapme') {
    const rate = reached ? social : INCOME_TAX_RATE + social;
    return result(gain, taxable * rate / 100, null);
  }

  // Assurance vie. En fonds euros, les prélèvements sociaux sont retenus chaque année.
  const hasUnits = operations.some(operation => operation.type === 'BUY');
  const socialDue = hasUnits ? taxable * social / 100 : 0;
  const socialNote = hasUnits
    ? 'Majorant : la part en fonds euros a déjà payé ses prélèvements sociaux.'
    : 'Fonds euros : prélèvements sociaux déjà retenus chaque année.';
  if (!reached) return result(gain, taxable * INCOME_TAX_RATE / 100 + socialDue, socialNote);

  const afterAllowance = Math.max(0, taxable - AV_ALLOWANCE[household]);
  const premiums = contributed ?? 0;
  const reducedShare = premiums > AV_PREMIUM_THRESHOLD ? AV_PREMIUM_THRESHOLD / premiums : 1;
  const incomeRate = AV_REDUCED_RATE * reducedShare + INCOME_TAX_RATE * (1 - reducedShare);
  return result(gain, afterAllowance * incomeRate / 100 + socialDue, `Après abattement. ${socialNote}`);
}
