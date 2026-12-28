import { Injectable, inject } from '@angular/core';
import type { Payments, WealthLineDto } from '@patrimo/contracts';
import { Envelope, PERIOD_OPTIONS, TransactionService, WealthOverviewService } from '@patrimo/data-access';
import { formatQuantity, heldQuantity } from '@patrimo/ui';
import { CalculationService } from '../shared/calculation/calculation-dialog.component';
import { MoneyService } from '../shared/money.service';
import { HouseholdService } from '../tax/household.service';
import { accountTaxCalculation } from '../tax/tax-calculation';
import { gainSinceOpening, gainSincePurchase, gainsSincePurchase, periodGain } from './gain-calculation';

/** Ouvre le calcul d'un chiffre de l'accueil, avec les montants à l'écran. */
@Injectable({ providedIn: 'root' })
export class ExplanationService {
  private readonly overview = inject(WealthOverviewService);
  private readonly transactions = inject(TransactionService);
  private readonly household = inject(HouseholdService).household;
  private readonly money = inject(MoneyService);
  private readonly calculations = inject(CalculationService);

  /** `wholeAccounts` : un compte ou tout le patrimoine, plutôt qu'un type d'actif ou un fonds. */
  period(label: string, lines: readonly WealthLineDto[], wholeAccounts: boolean): void {
    const shown = this.overview.overview();
    if (!shown?.labels.length) return;
    const caption = PERIOD_OPTIONS.find(option => option.id === shown.period)?.caption ?? '';
    this.calculations.show(periodGain({ label, caption, openedOn: shown.labels[0], lines, wholeAccounts }, this.money));
  }

  sinceOpening({ label, value }: Pick<Envelope, 'label' | 'value'>, payments: Payments): void {
    this.calculations.show(gainSinceOpening(label, value, payments, this.money));
  }

  /** `accountLabels` : pour distinguer un même fonds détenu dans deux comptes. */
  sincePurchase(label: string, lines: readonly WealthLineDto[], accountLabels?: ReadonlyMap<string, string>): void {
    const funds = lines.map(line => ({
      label: line.label, detail: accountLabels?.get(line.envelopeId), value: line.value, gain: line.unrealisedGain ?? 0,
      quantity: line.isin ? heldQuantity(this.transactions.all(), line.envelopeId, line.isin) : 0,
    }));
    const [only] = funds;
    this.calculations.show(funds.length === 1 && only.quantity > 0
      ? gainSincePurchase(only, formatQuantity, this.money)
      : gainsSincePurchase(label, funds, this.money));
  }

  tax(account: Envelope): void {
    const operations = this.transactions.all().filter(operation => operation.envelope === account.id);
    this.calculations.show(accountTaxCalculation(account, operations, this.household(), this.money));
  }
}
