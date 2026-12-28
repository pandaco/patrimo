import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { EnvelopeService, ExchangeRateService, PerformanceService, TransactionService, type Envelope } from '@patrimo/data-access';
import { EnvGlyphComponent, EnvelopeDialogComponent } from '@patrimo/ui';
import { taxReminders } from '../tax/envelope-tax';
import { ContributionSource, Household, taxPosition } from '../tax/tax-position';

const HOUSEHOLD_KEY = 'patrimo.taxHousehold';
const SOURCE_LABELS: Record<ContributionSource, string> = {
  declared: 'saisi',
  deposits: 'versements',
  purchases: 'déduit des achats',
};

/** Tous les comptes d'un coup d'œil, fiscalité appliquée aux montants de l'utilisateur. */
@Component({
  selector: 'app-account-list',
  standalone: true,
  imports: [RouterLink, EnvGlyphComponent],
  templateUrl: './account-list.component.html',
  styleUrl: './account-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountListComponent {
  private readonly envelopes = inject(EnvelopeService);
  private readonly transactions = inject(TransactionService);
  private readonly performance = inject(PerformanceService);
  private readonly exchangeRate = inject(ExchangeRateService);
  private readonly dialog = inject(MatDialog);

  protected readonly household = signal<Household>(
    localStorage.getItem(HOUSEHOLD_KEY) === 'couple' ? 'couple' : 'single',
  );
  protected readonly sourceLabels = SOURCE_LABELS;

  protected readonly accounts = computed(() => {
    const rows = new Map(this.performance.variationHeld().envelopes.map(row => [row.id, row]));
    const operations = this.transactions.all();
    return this.envelopes
      .all()
      .map(envelope => {
        // Même valeur que le tableau du Patrimoine quand l'enveloppe est financière.
        const value = rows.get(envelope.id)?.value ?? envelope.value;
        const position = taxPosition(
          { ...envelope, value },
          operations.filter(operation => operation.envelope === envelope.id),
          this.household(),
        );
        return { envelope, value, position };
      })
      .sort((a, b) => b.value - a.value);
  });

  protected readonly totals = computed(() => {
    const accounts = this.accounts();
    const estimated = accounts.filter(account => account.position.tax !== null);
    return {
      value: accounts.reduce((sum, account) => sum + account.value, 0),
      tax: estimated.reduce((sum, account) => sum + (account.position.tax ?? 0), 0),
      /** Comptes dont l'impôt n'a pas pu être estimé : le total est alors partiel. */
      unestimated: accounts.length - estimated.length,
    };
  });

  protected readonly hasLifeInsurance = computed(() => this.envelopes.all().some(e => e.glyph === 'av'));
  protected readonly reminders = computed(() => taxReminders(this.envelopes.all()));
  protected readonly formatEuro = (n: number): string => this.exchangeRate.format(n, 0);

  protected setHousehold(household: Household): void {
    this.household.set(household);
    localStorage.setItem(HOUSEHOLD_KEY, household);
  }

  protected edit(envelope: Envelope): void {
    this.dialog.open(EnvelopeDialogComponent, {
      panelClass: 'transaction-dialog-panel',
      maxWidth: 'min(580px, calc(100vw - 24px))',
      width: '100%',
      data: { envelope },
    });
  }
}
