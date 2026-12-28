import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { EnvelopeService, PERIOD_OPTIONS, PerformanceService, PeriodService, ExchangeRateService, TransactionService, contributionsByAccount } from '@patrimo/data-access';
import type { PerformancePeriod } from '@patrimo/contracts';
import { EnvGlyphComponent, VariationComponent, formatNumber } from '@patrimo/ui';
import { envelopeDetail } from './envelope-detail';
import { ContributionsComponent } from '../tax/contributions.component';
import { formatDate } from '../tax/envelope-tax';
import { TaxCalendarComponent } from '../tax/tax-calendar.component';

const TYPE_LABELS: Record<string, string> = {
  BUY: 'Achat', SELL: 'Vente', DEPOSIT: 'Dépôt', WITHDRAWAL: 'Retrait', DIVIDEND: 'Dividende', INTEREST: 'Intérêts',
};

/** One envelope at a glance: where it stands, what it holds, what moved in and out. */
@Component({
  selector: 'app-envelope-detail',
  standalone: true,
  imports: [RouterLink, ContributionsComponent, EnvGlyphComponent, VariationComponent, TaxCalendarComponent],
  templateUrl: './envelope-detail.component.html',
  styleUrl: './envelope-detail.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnvelopeDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly envelopeService = inject(EnvelopeService);
  private readonly transactionService = inject(TransactionService);
  private readonly performanceService = inject(PerformanceService);
  private readonly periodService = inject(PeriodService);
  private readonly exchangeRateService = inject(ExchangeRateService);

  private readonly envelopeId = toSignal(this.route.paramMap.pipe(map(params => params.get('id') ?? '')), { initialValue: '' });

  protected readonly envelope = computed(() => this.envelopeService.all().find(e => e.id === this.envelopeId()));
  protected readonly loading = this.envelopeService.loading;
  protected readonly variationLoading = this.performanceService.variationLoading;

  /** The envelope's own row of the period variation (value, PV latente, variation). */
  protected readonly row = computed(() => this.performanceService.variationHeld().envelopes.find(r => r.id === this.envelopeId()));
  protected readonly detail = computed(() =>
    envelopeDetail(this.envelopeId(), this.performanceService.variationHeld(), this.transactionService.all()),
  );

  protected readonly contributions = computed(() => {
    const value = this.row()?.value;
    const accounts = this.envelopeService.all().map(account =>
      (account.id === this.envelopeId() && value !== undefined ? { ...account, value } : account));
    return contributionsByAccount(accounts, this.transactionService.all()).get(this.envelopeId()) ?? null;
  });

  protected readonly gainSinceOpening = computed(() => this.contributions()?.gain ?? null);

  protected readonly periodOptions = PERIOD_OPTIONS;
  protected readonly period = this.periodService.period;
  protected setPeriod(id: PerformancePeriod): void { this.periodService.set(id); }

  protected readonly formatEuro = (n: number, d = 2): string => this.exchangeRateService.format(n, d);
  protected readonly formatNumber = formatNumber;
  protected readonly formatDate = formatDate;
  protected typeLabel(type: string): string { return TYPE_LABELS[type] ?? type; }
}
