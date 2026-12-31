import { formatPercentRaw } from '@patrimo/ui';
import { Calculation, CalculationStep, withSign } from '../shared/calculation/calculation';
import type { MoneyService } from '../shared/money.service';
import { INCOME_TAX_RATE, socialRate } from './envelope-tax';
import type { TaxEstimate } from './tax-estimate';
import { TaxAccount, TaxOperation, securitiesTax, taxPosition, withdrawalAccount } from './tax-position';
import { Household, LIFE_INSURANCE_ALLOWANCE, TaxPart, Withdrawal, WithdrawalAccount, isPea, isPlan, simulateWithdrawal } from './withdrawal';

/** L'impôt posé ligne par ligne : la même présentation dans Retirer, sur un compte et dans Analyse. */

type Money = Pick<MoneyService, 'cents' | 'euro'>;

const share = (part: number): string => formatPercentRaw(part * 100, 2);

function taxStep({ kind, rate, base, amount }: TaxPart, money: Money): CalculationStep {
  return {
    label: kind === 'social' ? 'Prélèvements sociaux' : 'Impôt sur le revenu',
    detail: `${formatPercentRaw(rate, 1)} × ${money.cents(base)}`,
    amount: money.cents(amount),
  };
}

/** Pourquoi le montant des versements n'est pas forcément la somme qui a été versée. */
function contributionsDetail({ origin }: WithdrawalAccount, money: Money): string | undefined {
  if (!origin) return undefined;
  if (origin.source === 'declared') return 'total indiqué à la main';
  const { source, paidIn, withdrawn, value } = origin;
  const known = source === 'purchases' ? 'd’après les achats, faute de versement noté' : 'somme des versements notés';
  if (!(withdrawn > 0)) return known;
  const paid = source === 'purchases' ? `${money.cents(paidIn)} d’achats` : `${money.cents(paidIn)} versés`;
  return `${paid} × ${money.cents(value)} ÷ (${money.cents(value)} + ${money.cents(withdrawn)} déjà retirés) : chaque retrait passé en a emporté une part`;
}

/** Un retrait de PEA ou d'assurance vie, de la valeur du compte à l'impôt. `estimated` : à une date à venir. */
export function withdrawalSteps(account: WithdrawalAccount, withdrawal: Withdrawal, money: Money, estimated = false): CalculationStep[] {
  const { gross, gain, gainShare, allowanceUsed, parts, tax } = withdrawal;
  const lost = account.value < account.contributed;
  const steps: CalculationStep[] = [
    { label: 'Valeur du compte', detail: estimated ? 'estimée, sans nouveau versement' : undefined, amount: money.cents(account.value) },
    { label: isPlan(account.glyph) ? 'Prix d’achat des parts' : 'Versements', detail: contributionsDetail(account, money), amount: withSign(-account.contributed, money.cents) },
    lost
      ? { label: 'Moins-value dans le compte', detail: 'rien à imposer', amount: withSign(account.value - account.contributed, money.cents), kind: 'sum' }
      : { label: 'Plus-value dans le compte', detail: `${share(gainShare)} de sa valeur`, amount: money.cents(account.value * gainShare), kind: 'sum' },
  ];
  if (gross < account.value && !lost) {
    steps.push({ label: 'Plus-value dans le retrait', detail: `${share(gainShare)} × ${money.euro(gross)}`, amount: money.cents(gain), kind: 'sum' });
  }
  if (allowanceUsed > 0) {
    steps.push({
      label: 'Abattement de l’année', detail: `jusqu’à ${money.euro(LIFE_INSURANCE_ALLOWANCE[account.household])}, sur l’impôt sur le revenu`,
      amount: withSign(-allowanceUsed, money.cents),
    });
  }
  if (account.matured && isPea(account.glyph)) steps.push({ label: 'Impôt sur le revenu', detail: 'aucun après 5 ans', amount: money.cents(0) });
  steps.push(...parts.map(part => taxStep(part, money)));
  // Fonds euros : les prélèvements sociaux ont été pris au fil des années.
  if (!account.socialDue && gain > 0) {
    steps.push({ label: 'Prélèvements sociaux', detail: 'déjà retenus chaque année sur le fonds euros', amount: money.cents(0) });
  }
  return [...steps, { label: 'Impôt à déduire', amount: money.cents(tax), kind: 'total' }];
}

/** Ce qui resterait d'un compte vidé aujourd'hui, `null` quand l'impôt n'est pas estimé. */
export function accountTaxCalculation(
  account: TaxAccount, operations: readonly TaxOperation[], household: Household, money: Money, now = new Date(),
): Calculation | null {
  const { tax, net, note, contributed } = taxPosition(account, operations, household, now);
  if (tax === null || net === null) return null;

  const basis = withdrawalAccount(account, operations, household, now);
  const securities = account.glyph === 'cto' ? securitiesTax(account, contributed, now) : null;
  const steps: CalculationStep[] = securities
    ? [
      { label: 'Valeur du compte', amount: money.cents(account.value) },
      ...(securities.cash >= 0.01 ? [{ label: 'Espèces', detail: 'pas imposées', amount: withSign(-securities.cash, money.cents) }] : []),
      { label: 'Prix payé pour les fonds', detail: 'frais compris', amount: withSign(-securities.cost, money.cents) },
      securities.gain < 0
        ? { label: 'Moins-value', detail: 'rien à imposer', amount: withSign(securities.gain, money.cents), kind: 'sum' as const }
        : { label: 'Plus-value', amount: money.cents(securities.gain), kind: 'sum' as const },
      ...securities.parts.map(part => taxStep(part, money)),
      { label: 'Impôt à déduire', amount: money.cents(tax), kind: 'sum' },
    ]
    : basis && account.glyph !== 'livret'
      ? withdrawalSteps(basis, simulateWithdrawal(basis, account.value), money)
      : [
        { label: 'Valeur du compte', amount: money.cents(account.value) },
        { label: 'Impôt à déduire', detail: 'les intérêts de ce livret ne sont pas imposés', amount: money.cents(0), kind: 'sum' },
      ];

  return {
    title: 'En cas de retrait total aujourd’hui', subtitle: account.label,
    blocks: [{ steps: [
      ...steps.map(step => (step.kind === 'total' ? { ...step, kind: 'sum' as const } : step)),
      { label: 'Reste après impôt', detail: `${money.cents(account.value)} − ${money.cents(tax)}`, amount: money.cents(net), kind: 'total' },
    ] }],
    note: [note, 'C’est une estimation.'].filter(Boolean).join(' '),
  };
}

/** L'impôt de l'année sur les ventes du compte-titres. */
export function yearlyTaxCalculation(year: number, estimate: TaxEstimate, money: Money): Calculation {
  const base = estimate.taxableRealizedYtd;
  return {
    title: `Impôt sur ${year}`, subtitle: 'Ventes du compte-titres',
    blocks: [{ steps: [
      { label: 'Plus-value sur les ventes', detail: 'prix de vente moins prix d’achat, frais compris', amount: money.cents(base), kind: 'sum' },
      taxStep({ kind: 'income', rate: INCOME_TAX_RATE, base, amount: estimate.incomeTax }, money),
      taxStep({ kind: 'social', rate: socialRate('cto', year), base, amount: estimate.socialTax }, money),
      { label: 'Impôt à prévoir', amount: money.cents(estimate.pfuTotal), kind: 'total' },
    ] }],
    note: 'Une vente dans un PEA ou une assurance vie n’est pas imposée avant un retrait. Intérêts et dividendes non compris : à vérifier avec le relevé fiscal de la banque.',
  };
}
