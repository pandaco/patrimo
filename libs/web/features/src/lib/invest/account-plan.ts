/**
 * Partage d'un montant entre plusieurs lignes, comptes ou fonds, sans jamais rien vendre :
 * la plus en retard sur la part visée reçoit le plus.
 */
export function catchUp(lines: readonly { value: number; target: number }[], amount: number): number[] {
  const held = lines.reduce((sum, line) => sum + line.value, 0);
  const wanted = lines.reduce((sum, line) => sum + line.target, 0);
  if (wanted <= 0 || amount <= 0) return lines.map(() => 0);
  const gaps = lines.map(line => Math.max(0, (line.target / wanted) * (held + amount) - line.value));
  const total = gaps.reduce((sum, gap) => sum + gap, 0);
  return gaps.map(gap => (total > 0 ? (gap / total) * amount : 0));
}

/** `catch-up` : rejoindre la répartition voulue sur le total · `split` : couper ce versement selon elle. */
export type Approach = 'catch-up' | 'split';

export interface PlannedAccount {
  id: string;
  /** Valeur actuelle. */
  value: number;
  /** Part visée, en %. */
  target: number;
}

export interface ProposedAccount extends PlannedAccount {
  amount: number;
  /** Part actuelle parmi les comptes de la répartition, en %. */
  share: number;
  /** Part après le versement, en %. */
  shareAfter: number;
}

export interface Proposal {
  approach: Approach;
  accounts: ProposedAccount[];
}

/** Au centime, en gardant le total : la plus grosse part absorbe l'arrondi. */
function toCents(amounts: readonly number[], total: number): number[] {
  const rounded = amounts.map(amount => Math.round(amount * 100) / 100);
  const rest = total - rounded.reduce((sum, amount) => sum + amount, 0);
  const largest = rounded.indexOf(Math.max(...rounded));
  return rounded.map((amount, i) => (i === largest ? Math.round((amount + rest) * 100) / 100 : amount));
}

/** Une ou deux façons de verser ce montant. Une seule quand elles reviennent au même, à un euro près. */
export function proposeAccounts(accounts: readonly PlannedAccount[], amount: number): Proposal[] {
  const budget = Math.max(0, amount);
  if (accounts.length === 0 || budget === 0) return [];
  const held = accounts.reduce((sum, account) => sum + account.value, 0);
  const wanted = accounts.reduce((sum, account) => sum + account.target, 0);
  const proposal = (approach: Approach, amounts: readonly number[]): Proposal => {
    const cents = toCents(amounts, budget);
    return {
      approach,
      accounts: accounts.map((account, i) => ({
        ...account,
        amount: cents[i],
        share: held > 0 ? (account.value / held) * 100 : 0,
        shareAfter: ((account.value + cents[i]) / (held + budget)) * 100,
      })),
    };
  };
  const first = proposal('catch-up', catchUp(accounts, budget));
  const second = proposal('split', accounts.map(account => (wanted > 0 ? (account.target / wanted) * budget : 0)));
  const same = first.accounts.every((account, i) => Math.abs(account.amount - second.accounts[i].amount) < 1);
  return same ? [first] : [first, second];
}
