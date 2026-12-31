import { WealthLineDto } from '@patrimo/contracts';
import { Envelope, Etf, Transaction } from '@patrimo/data-access';

/** Barème de courtage Fortuneo : 0,99 € jusqu'à 500 €, 0,35 % au-delà. */
export function brokerageFee(amount: number): number {
  if (amount <= 0) return 0;
  return amount <= 500 ? 0.99 : Math.round(amount * 0.35) / 100;
}

const CENT = 0.01;
const cents = (amount: number) => Math.round(amount * 100) / 100;

/** L'opération la plus récente qui convient ; à date égale, la première de la liste. */
export function latest(operations: readonly Transaction[], accepts: (operation: Transaction) => boolean): Transaction | null {
  return operations.filter(accepts).reduce<Transaction | null>(
    (found, operation) => (!found || operation.date > found.date ? operation : found), null);
}

const isTrade = (operation: Transaction) => operation.type === 'BUY' || operation.type === 'SELL';

/** Frais proposés : le barème quand il est connu, sinon ceux du dernier ordre passé sur ce compte. */
export function suggestedFees(account: Pick<Envelope, 'id' | 'broker'>, operations: readonly Transaction[], amount: number): number {
  if (amount <= 0) return 0;
  if (/fortuneo/i.test(account.broker)) return brokerageFee(amount);
  return latest(operations, operation => isTrade(operation) && operation.envelope === account.id)?.fees ?? 0;
}

export function heldQuantity(operations: readonly Transaction[], accountId: string, isin: string): number {
  const quantity = operations
    .filter(operation => operation.envelope === accountId && operation.etf === isin && isTrade(operation))
    .reduce((sum, operation) => sum + (operation.type === 'BUY' ? operation.qty : -operation.qty), 0);
  return Math.max(0, Number(quantity.toFixed(8)));
}

/** Ce dont la valeur se saisit à la main : aucun cours ne la donne. */
export interface ValueTarget {
  id: string;
  label: string;
  accountId: string;
  current: number;
  /** `unit` : part non cotée · `interest` : la hausse est un intérêt · `declared` : valeur simplement reportée. */
  kind: 'unit' | 'interest' | 'declared';
  isin: string | null;
  quantity: number;
  declaredValue: number | null;
}

export function valueTargets(
  lines: readonly WealthLineDto[],
  accounts: readonly Envelope[],
  etfs: readonly Etf[],
  operations: readonly Transaction[],
): ValueTarget[] {
  return lines.flatMap((line): ValueTarget[] => {
    const account = accounts.find(item => item.id === line.envelopeId);
    if (!account || line.assetType === 'cash') return [];
    // Dès le premier achat, la valeur saisie du compte est ignorée : seul le calcul compte.
    const hasBuy = operations.some(operation => operation.envelope === account.id && operation.type === 'BUY');
    const declaredValue = hasBuy ? null : account.declaredValue ?? null;
    const base = { id: line.id, accountId: account.id, current: line.value, declaredValue };
    if (line.isin) {
      const quantity = heldQuantity(operations, account.id, line.isin);
      const unquoted = etfs.some(etf => etf.isin === line.isin && etf.valuation);
      return unquoted && quantity > 0
        ? [{ ...base, label: `${line.label} (${account.label})`, kind: 'unit', isin: line.isin, quantity }]
        : [];
    }
    const earnsInterest = line.assetType === 'euro-fund' || line.assetType === 'savings';
    const label = line.label === account.label ? account.label : `${line.label} (${account.label})`;
    return [{ ...base, label, kind: earnsInterest ? 'interest' : 'declared', isin: null, quantity: 0 }];
  });
}

/** Écritures à faire pour qu'une cible prenne sa nouvelle valeur. */
export interface ValuePlan {
  unitPrice: number | null;
  /** Intérêts à inscrire : la hausse depuis la dernière valeur. */
  interest: number;
  declaredValue: number | null;
}

export function planValue(target: ValueTarget, value: number): ValuePlan | null {
  if (!(value >= 0)) return null;
  if (target.kind === 'unit') {
    return value > 0 ? { unitPrice: Number((value / target.quantity).toFixed(6)), interest: 0, declaredValue: null } : null;
  }
  if (target.kind === 'declared') return { unitPrice: null, interest: 0, declaredValue: value };

  // Un solde calculé par les opérations ne peut baisser que par un retrait.
  const calculated = target.current > 0 && target.declaredValue === null;
  const difference = cents(value - target.current);
  if (calculated && difference < 0) return null;
  return {
    unitPrice: null,
    interest: target.current > 0 && difference >= CENT ? difference : 0,
    declaredValue: calculated ? null : value,
  };
}

/**
 * Un versement ou un retrait déplace aussi les montants saisis à la main. Une opération
 * antérieure à la dernière saisie y est déjà comptée : elle ne les change pas.
 */
export function shiftedBalances(
  account: Pick<Envelope, 'id' | 'declaredValue' | 'declaredContributions' | 'updatedOn'>,
  operations: readonly Transaction[],
  change: number,
  date: string,
  /** Des intérêts augmentent la valeur, pas ce qui a été versé. */
  kind: 'payment' | 'income' = 'payment',
): { declaredValue?: number; declaredContributions?: number } {
  if (account.updatedOn && date < account.updatedOn) return {};
  // Dès le premier achat, la valeur vient des cours et la valeur saisie est ignorée.
  const valued = !operations.some(operation => operation.envelope === account.id && operation.type === 'BUY');
  return {
    ...(account.declaredValue != null && valued ? { declaredValue: Math.max(0, cents(account.declaredValue + change)) } : {}),
    ...(account.declaredContributions != null && kind === 'payment'
      ? { declaredContributions: Math.max(0, cents(account.declaredContributions + change)) } : {}),
  };
}

/** Comptes où l'argent versé attend d'abord en espèces. */
const CASH_ACCOUNTS = ['pea', 'peapme', 'cto'];

/** Espèces d'un compte d'après ses opérations. Négatif : des versements n'ont pas été saisis. */
export function cashBalance(operations: readonly Transaction[], accountId: string): number {
  return cents(operations.filter(operation => operation.envelope === accountId).reduce((cash, { type, amount, fees, taxes }) => {
    switch (type) {
      case 'BUY':        return cash - amount - fees - taxes;
      case 'SELL':       return cash + amount - fees - taxes;
      case 'WITHDRAWAL': return cash - amount;
      default:           return cash + amount;
    }
  }, 0));
}

export interface MissingCash {
  amount: number;
  /** Faux quand les achats passés dépassent déjà les versements : cette personne ne les note pas tous. */
  tracked: boolean;
}

/** Ce qu'un achat, ou un versement pas encore noté, ajoute au calcul des espèces. */
export interface DatedAmount {
  date: string;
  amount: number;
}

/**
 * Ce qu'il faut verser pour payer des achats à leur date ; `null` quand les espèces suffisent.
 * Les espèces d'un jour passé sont le plus bas solde atteint depuis ce jour : un versement
 * plus récent ne paie pas un achat plus ancien, et l'argent déjà dépensé depuis ne sert pas deux fois.
 */
export function missingCash(
  account: Pick<Envelope, 'id' | 'glyph'>,
  operations: readonly Transaction[],
  purchases: readonly DatedAmount[],
  /** Versements et revenus notés en même temps que les achats. */
  incoming: readonly DatedAmount[] = [],
): MissingCash | null {
  if (!CASH_ACCOUNTS.includes(account.glyph) || purchases.length === 0) return null;
  const own = operations.filter(operation => operation.envelope === account.id);
  const balanceOn = (day: string) => cashBalance(own.filter(operation => operation.date <= day), account.id);
  const total = (amounts: readonly DatedAmount[], day: string) =>
    amounts.reduce((sum, item) => (item.date <= day ? sum + item.amount : sum), 0);

  const first = purchases.map(purchase => purchase.date).sort()[0];
  const later = [...own, ...purchases].map(item => item.date).filter(date => date > first);
  const days = [...new Set([first, ...later])].sort();
  let lowest = Infinity;
  let amount = 0;
  // Du plus récent au plus ancien, pour connaître le plus bas solde à partir de chaque jour.
  for (const day of days.reverse()) {
    lowest = Math.min(lowest, balanceOn(day));
    const short = total(purchases, day) - Math.max(0, lowest) - total(incoming, day);
    amount = Math.max(amount, cents(short));
  }
  return amount >= CENT ? { amount, tracked: cashBalance(own, account.id) > -CENT } : null;
}
