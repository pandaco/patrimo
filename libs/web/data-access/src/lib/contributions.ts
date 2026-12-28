import { AccountActivity, AccountContributions, accountContributions } from '@patrimo/contracts';
import { Envelope, Transaction } from './models';

/** Versé, plafond et gain depuis l'ouverture de chaque compte, par identifiant. */
export function contributionsByAccount(
  accounts: readonly Envelope[],
  operations: readonly Transaction[],
): Map<string, AccountContributions> {
  const activities: AccountActivity[] = accounts.map(account => ({
    ...account,
    operations: operations.filter(operation => operation.envelope === account.id),
  }));
  return new Map(activities.map(activity => [activity.id, accountContributions(activity, activities)]));
}
