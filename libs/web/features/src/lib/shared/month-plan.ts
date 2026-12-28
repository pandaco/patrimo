import { isLifeInsurance } from '../tax/withdrawal';

export interface PlannedAccount { id: string; glyph: string }

export interface MonthOperation {
  envelope: string;
  type: string;
  /** Jour ISO. */
  date: string;
  amount: number;
  fees: number;
  taxes: number;
}

/**
 * Ce qui a déjà été placé ce mois-ci sur ces comptes. Sur un PEA ou un compte-titres, l'argent versé
 * mais pas encore investi ne compte pas ; en assurance vie, un versement est placé aussitôt.
 */
export function placedThisMonth(accounts: readonly PlannedAccount[], operations: readonly MonthOperation[], now = new Date()): number {
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return accounts.reduce((total, account) => {
    const own = operations.filter(operation => operation.envelope === account.id && operation.date.startsWith(month));
    const sum = (type: string, sign: 1 | -1) => own
      .filter(operation => operation.type === type)
      .reduce((amount, operation) => amount + operation.amount + sign * (operation.fees + operation.taxes), 0);
    const placed = isLifeInsurance(account.glyph) ? sum('DEPOSIT', 1) - sum('WITHDRAWAL', 1) : sum('BUY', 1) - sum('SELL', -1);
    // Vendre un fonds pour en racheter un autre n'est pas de l'argent nouveau.
    return total + Math.max(0, placed);
  }, 0);
}
