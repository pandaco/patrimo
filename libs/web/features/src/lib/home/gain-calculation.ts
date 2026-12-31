import type { Payments, WealthLineDto } from '@patrimo/contracts';
import { Calculation, CalculationBlock, CalculationStep, withSign } from '../shared/calculation/calculation';
import type { MoneyService } from '../shared/money.service';
import { priceDateNotices } from './price-dates';
import { dayInYear } from './total-origin';
import { averageCapital, summarise } from './wealth-groups';

/**
 * D'où vient une plus-value, avec les montants affichés à l'écran. Rien n'est recalculé :
 * les mêmes lignes que l'accueil, posées en addition.
 */

type Money = Pick<MoneyService, 'cents' | 'euro' | 'percent'>;

const CENT = 0.01;
const cents = (amount: number) => Math.round(amount * 100) / 100;
const nameOf = (gain: number) => (gain < 0 ? 'moins-value' : 'plus-value');
const labelOf = (gain: number) => (gain < 0 ? 'Moins-value' : 'Plus-value');

export interface PeriodGain {
  /** « Tout le patrimoine », le compte, le type d'actif ou le fonds. */
  label: string;
  /** « depuis le 1er janv. » */
  caption: string;
  openedOn: string;
  lines: readonly WealthLineDto[];
  /** Un compte entier reçoit des versements ; un type d'actif ou un fonds, des achats. */
  wholeAccounts: boolean;
}

/** Ce qui est entré ou sorti, avec le mot qui convient à ce qu'on regarde. */
function movement(amount: number, { lines, wholeAccounts }: PeriodGain, money: Money): CalculationStep {
  const [entered, left] = !wholeAccounts && lines.every(line => line.assetType === 'cash')
    ? [['Entrées', 'sorties déduites'], ['Sorties', 'entrées déduites']]
    : wholeAccounts || lines.every(line => line.isin === null)
      ? [['Versements', 'retraits déduits'], ['Retraits', 'versements déduits']]
      : [['Achats', 'ventes déduites'], ['Ventes', 'achats déduits']];
  const [label, detail] = amount < 0 ? left : entered;
  return { label, detail, amount: withSign(-amount, money.cents) };
}

/** Dividendes d'un fonds : comptés dans sa plus-value, mais versés à côté, sur les espèces du compte. */
function dividendsOf(lines: readonly WealthLineDto[]): number {
  return lines.reduce((sum, line) => {
    const placed = line.isin !== null ? line.capital.at(-1) : undefined;
    return placed === undefined ? sum : sum + (line.gain ?? 0) - (line.value - placed);
  }, 0);
}

export function periodGain(asked: PeriodGain, money: Money, now = new Date()): Calculation | null {
  const { lines, label, caption, openedOn, wholeAccounts } = asked;
  const total = summarise(lines);
  if (total.gain === null) return null;

  // Arrondis d'abord : l'addition refaite à la main tombe juste, au centime.
  const [value, opening, gain] = [total.value, total.opening, total.gain].map(cents);
  const dividends = wholeAccounts ? 0 : cents(dividendsOf(lines));
  const moved = cents(value - opening - gain + dividends);
  const steps: CalculationStep[] = [{ label: 'Valeur aujourd’hui', amount: money.cents(value) }];
  if (opening >= CENT) steps.push({ label: `Valeur au ${dayInYear(openedOn, now)}`, amount: withSign(-opening, money.cents) });
  if (Math.abs(moved) >= CENT) steps.push(movement(moved, asked, money));
  if (dividends >= CENT) steps.push({ label: 'Dividendes reçus', amount: withSign(dividends, money.cents) });
  steps.push({ label: labelOf(gain), amount: withSign(gain, money.cents), kind: 'total' });

  const blocks: CalculationBlock[] = [{ steps }];
  const average = averageCapital(lines.filter(line => line.gain !== null));
  if (average !== null && total.percent !== null) {
    blocks.push({ title: 'En pourcentage', steps: [
      { label: labelOf(gain), amount: withSign(gain, money.cents) },
      { label: 'Argent placé en moyenne', detail: 'sans les espèces ; l’argent arrivé hier compte très peu', amount: `÷ ${money.cents(average)}` },
      { label: 'Résultat', amount: money.percent(total.percent), kind: 'total' },
    ] });
  }
  return {
    title: `D’où vient la ${nameOf(gain)} ?`, subtitle: `${label}, ${caption}`, blocks,
    note: [
      ...(total.unmeasured >= 1 ? [`${money.euro(total.unmeasured)} sans historique : leur évolution n’est pas comptée.`] : []),
      ...priceDateNotices(lines, openedOn, now),
    ].join(' ') || undefined,
  };
}

/** Tout ce que le compte a rapporté : sa valeur, plus ce qui en est sorti, moins ce qui y est entré. */
export function gainSinceOpening(label: string, accountValue: number, payments: Payments, money: Money): Calculation {
  const [value, paidIn, withdrawn] = [accountValue, payments.paidIn, payments.withdrawn].map(cents);
  const gain = cents(value + withdrawn - paidIn);
  return {
    title: `D’où vient la ${nameOf(gain)} ?`, subtitle: `${label}, depuis l’ouverture`,
    blocks: [{ steps: [
      { label: 'Valeur aujourd’hui', amount: money.cents(value) },
      ...(withdrawn >= CENT ? [{ label: 'Retraits', amount: withSign(withdrawn, money.cents) }] : []),
      { label: 'Versements', detail: payments.source === 'declared' ? 'total indiqué à la main' : undefined, amount: withSign(-paidIn, money.cents) },
      { label: labelOf(gain), amount: withSign(gain, money.cents), kind: 'total' },
    ] }],
  };
}

export interface HeldFund { label: string; value: number; gain: number; quantity: number }

/** Plus-value d'un fonds encore détenu : ce qu'il vaut, moins ce qu'il a coûté. */
export function gainSincePurchase(fund: HeldFund, writeQuantity: (quantity: number) => string, money: Money): Calculation {
  const [value, gain] = [fund.value, fund.gain].map(cents);
  const cost = cents(value - gain);
  const parts = `${writeQuantity(fund.quantity)} part${fund.quantity >= 2 ? 's' : ''}`;
  return {
    title: `D’où vient la ${nameOf(gain)} ?`, subtitle: `${fund.label}, depuis l’achat`,
    blocks: [{ steps: [
      { label: 'Valeur aujourd’hui', detail: `${parts} à ${money.cents(value / fund.quantity)}`, amount: money.cents(value) },
      { label: 'Prix payé', detail: `${parts} à ${money.cents(cost / fund.quantity)} en moyenne, frais compris`, amount: withSign(-cost, money.cents) },
      { label: labelOf(gain), detail: cost > 0 ? `${money.percent((gain / cost) * 100)} du prix payé` : undefined, amount: withSign(gain, money.cents), kind: 'total' },
    ] }],
  };
}

/** Plusieurs fonds : la plus-value de chacun, puis leur somme. */
export function gainsSincePurchase(label: string, funds: readonly { label: string; detail?: string; gain: number }[], money: Money): Calculation {
  const gains = funds.map(fund => ({ ...fund, gain: cents(fund.gain) })).sort((a, b) => b.gain - a.gain);
  const total = cents(gains.reduce((sum, fund) => sum + fund.gain, 0));
  return {
    title: `D’où vient la ${nameOf(total)} ?`, subtitle: `${label}, depuis l’achat`,
    blocks: [{ steps: [
      ...gains.map(fund => ({ label: fund.label, detail: fund.detail, amount: withSign(fund.gain, money.cents) })),
      { label: labelOf(total), amount: withSign(total, money.cents), kind: 'total' as const },
    ] }],
  };
}
