import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  EnvelopeService, ExposureService, PERIOD_OPTIONS, PerformanceService, PreferencesService, TransactionService, WealthOverviewService,
} from '@patrimo/data-access';
import { InfoComponent, ProgressLineComponent } from '@patrimo/ui';
import { MoneyService } from '../shared/money.service';
import { PeriodPickerComponent } from '../shared/period-picker.component';
import { startOfYearISO } from '../shared/realized-gain';
import { computeTaxEstimate } from '../tax/tax-estimate';
import { computeMonthlyCashflow } from './cashflow';
import { ComparisonCurveComponent } from './comparison-curve.component';
import { ExposureKind, exposureRows } from './exposure-labels';
import { projectFees } from './fees-projection';

/** Baisses passées des actions mondiales, du plus haut au plus bas. */
const CRASHES = [
  { id: '2022', label: '2022', drop: 20, recovery: 'La hausse des taux. Il a fallu environ un an pour remonter.' },
  { id: '2020', label: '2020', drop: 34, recovery: 'Le Covid. Il a fallu environ 5 mois pour remonter.' },
  { id: '2008', label: '2008', drop: 44, recovery: 'La crise financière. Il a fallu plusieurs années pour remonter.' },
  { id: '2000', label: '2000', drop: 49, recovery: 'La bulle internet. Il a fallu environ 7 ans pour remonter.' },
] as const;

const FEE_YEARS = 30;
const FEE_RETURN = 5;

/** Une question par bloc, une réponse par question. */
@Component({
  selector: 'app-analysis',
  standalone: true,
  imports: [RouterLink, ComparisonCurveComponent, InfoComponent, PeriodPickerComponent, ProgressLineComponent],
  templateUrl: './analysis.component.html',
  styleUrl: './analysis.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnalysisComponent {
  private readonly performance = inject(PerformanceService);
  private readonly overview = inject(WealthOverviewService);
  private readonly exposure = inject(ExposureService);
  private readonly envelopes = inject(EnvelopeService);
  private readonly transactions = inject(TransactionService);
  private readonly preferences = inject(PreferencesService);
  protected readonly money = inject(MoneyService);

  protected readonly year = new Date().getFullYear();

  // --- Face au marché
  protected readonly comparison = this.performance.comparison;
  protected readonly loading = this.performance.comparisonLoading;
  protected readonly failed = computed(() => this.comparison() === null && this.performance.comparisonError() !== undefined);
  protected readonly caption = computed(() =>
    PERIOD_OPTIONS.find(option => option.id === this.comparison()?.period)?.caption ?? '');
  protected readonly verdict = computed(() => {
    const comparison = this.comparison();
    if (!comparison) return null;
    const mine = comparison.gain.at(-1) ?? 0;
    const benchmark = comparison.benchmarkGain?.at(-1) ?? null;
    return { mine, benchmark, gap: benchmark === null ? null : mine - benchmark };
  });
  protected readonly invested = computed(() => this.overview.lines().some(line => line.isin !== null));

  // --- Où est ton argent
  protected readonly kind = signal<ExposureKind>('country');
  protected readonly exposureRows = computed(() =>
    exposureRows(this.kind() === 'country' ? this.exposure.geography() : this.exposure.sector(), this.kind()));

  // --- Si la bourse chutait
  protected readonly crashes = CRASHES;
  protected readonly crashId = signal<string>('2020');
  protected readonly crash = computed(() => {
    const crash = CRASHES.find(item => item.id === this.crashId()) ?? CRASHES[1];
    const stocks = this.overview.lines().filter(line => line.assetType === 'stocks').reduce((sum, line) => sum + line.value, 0);
    const loss = stocks * crash.drop / 100;
    return { ...crash, loss, left: this.overview.total() - loss };
  });

  // --- Ce que tu mets de côté
  protected readonly months = computed(() => {
    const months = computeMonthlyCashflow(this.transactions.all(), 12);
    const highest = Math.max(1, ...months.map(month => Math.abs(month.net)));
    return months.map(month => ({
      id: month.month,
      label: new Date(`${month.month}-15`).toLocaleDateString('fr-FR', { month: 'short' }).replace('.', ''),
      title: new Date(`${month.month}-15`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }),
      net: month.net,
      height: (Math.abs(month.net) / highest) * 100,
    }));
  });
  protected readonly savedTotal = computed(() => this.months().reduce((sum, month) => sum + month.net, 0));

  protected readonly hasWithdrawals = computed(() => this.months().some(month => month.net < 0));

  // --- Cette année
  protected readonly yearly = computed(() => {
    const operations = this.transactions.all().filter(operation => operation.date >= startOfYearISO());
    const income = operations
      .filter(operation => operation.type === 'INTEREST' || operation.type === 'DIVIDEND')
      .reduce((sum, operation) => sum + operation.amount, 0);
    const tax = computeTaxEstimate(this.transactions.all(), this.envelopes.all(), startOfYearISO());
    return { income, sales: tax.taxableRealizedYtd + tax.deferredRealizedYtd, tax: tax.pfuTotal };
  });
  protected readonly fees = this.performance.fees;
  protected readonly longTermFees = computed(() => projectFees(
    this.fees().byEtf.map(({ value, ter }) => ({ value, ter })),
    { monthlyContribution: this.preferences.current().monthlyTarget, annualReturnPct: FEE_RETURN, years: FEE_YEARS },
  ).lostGrowth);
  protected readonly longTermFeesHelp = computed(() =>
    `Ce que les frais des fonds te coûteraient en ${FEE_YEARS} ans, si tu versais ${this.money.euro(this.preferences.current().monthlyTarget)} par mois avec un rendement de ${FEE_RETURN} % par an. C’est une hypothèse.`);
  /** Un fonds sans frais renseignés fausse la somme : mieux vaut le dire. */
  protected readonly fundsWithoutFees = computed(() => this.fees().byEtf.filter(fund => fund.value > 0 && !(fund.ter > 0)).map(fund => fund.name));
}
