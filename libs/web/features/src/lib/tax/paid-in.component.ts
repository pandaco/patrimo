import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AccountContributions } from '@patrimo/contracts';
import { ExchangeRateService } from '@patrimo/data-access';
import { CeilingBarComponent } from './ceiling-bar.component';

/** « 50 000 € / 150 000 € » et sa barre, pour une case de tableau. */
@Component({
  selector: 'app-paid-in',
  standalone: true,
  imports: [CeilingBarComponent],
  template: `
    @if (amount() !== null) { {{ euro(amount()!) }} } @else { <span aria-label="Inconnu">—</span> }
    @if (limit(); as value) { <small>/ {{ euro(value) }}</small> }
    @if (contributions().ceiling; as ceiling) { <app-ceiling-bar [ceiling]="ceiling" /> }
    @else if (contributions().payments?.withdrawn; as withdrawn) { <small class="withdrawn">{{ euro(withdrawn) }} retirés</small> }
  `,
  styles: `
    :host { display: inline-block; }
    small { font-size: 13px; color: var(--ink-3); }
    .withdrawn { display: block; }
    app-ceiling-bar { --bar-height: 5px; margin-top: 5px; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaidInComponent {
  readonly contributions = input.required<AccountContributions>();

  private readonly exchangeRate = inject(ExchangeRateService);

  protected readonly amount = computed(() => {
    const { payments, ceiling } = this.contributions();
    return ceiling?.basis === 'balance' ? ceiling.used : payments?.paidIn ?? null;
  });
  /** Le plafond commun au PEA et au PEA-PME ne se lit pas face aux versements d'un seul des deux. */
  protected readonly limit = computed(() => {
    const ceiling = this.contributions().ceiling;
    return ceiling && ceiling.used === (this.amount() ?? 0) ? ceiling.limit : null;
  });

  protected readonly euro = (amount: number): string => this.exchangeRate.format(amount, 0);
}
