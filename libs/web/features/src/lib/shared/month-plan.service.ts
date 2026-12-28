import { Injectable, computed, inject } from '@angular/core';
import { EnvelopeService, PreferencesService, TransactionService } from '@patrimo/data-access';
import { RegularOperationsService } from '../regular/regular-operations.service';
import { isLifeInsurance } from '../tax/withdrawal';
import { placedThisMonth } from './month-plan';

/** Comptes où l'on investit, par opposition à un livret ou à une valeur saisie. */
export const INVESTING_ACCOUNTS = ['pea', 'peapme', 'cto', 'av', 'per'];

/** Le montant du mois : ce qui est prévu, ce qui est déjà placé, ce qu'il reste. */
@Injectable({ providedIn: 'root' })
export class MonthPlanService {
  private readonly envelopes = inject(EnvelopeService);
  private readonly preferences = inject(PreferencesService);
  private readonly transactions = inject(TransactionService);
  private readonly regular = inject(RegularOperationsService);

  readonly target = computed(() => this.preferences.current().monthlyTarget);

  /** Les comptes de la répartition. Sans répartition, tous ceux où l'on investit. */
  private readonly accounts = computed(() => {
    const chosen = this.preferences.current().allocationTargets?.accounts?.filter(account => account.share > 0).map(account => account.accountId);
    return this.envelopes.all().filter(account => (chosen ? chosen.includes(account.id) : INVESTING_ACCOUNTS.includes(account.glyph)));
  });

  readonly placed = computed(() => placedThisMonth(this.accounts(), this.transactions.all()));
  /** Opérations régulières acceptées, pas encore notées ce mois-ci : cet argent a déjà une destination. */
  readonly upcoming = computed(() => {
    const accounts = new Map(this.accounts().map(account => [account.id, account.glyph]));
    return this.regular.upcoming()
      .filter(series => accounts.has(series.accountId) && series.type === (isLifeInsurance(accounts.get(series.accountId) ?? '') ? 'DEPOSIT' : 'BUY'))
      .reduce((sum, series) => sum + series.amount + series.fees, 0);
  });
  readonly left = computed(() => Math.max(0, this.target() - this.placed() - this.upcoming()));
}
