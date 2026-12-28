import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  EnvelopeService, ExposureService, PERIOD_OPTIONS, PerformanceService, PreferencesService, TransactionService, WealthOverviewService,
} from '@patrimo/data-access';
import { InfoComponent } from '@patrimo/ui';
import { CalculationService } from '../shared/calculation/calculation-dialog.component';
import { ExplainedComponent } from '../shared/calculation/explained.component';
import { MoneyService } from '../shared/money.service';
import { PeriodPickerComponent } from '../shared/period-picker.component';
import { startOfYearISO } from '../shared/realized-gain';
import { yearlyTaxCalculation } from '../tax/tax-calculation';
import { computeTaxEstimate } from '../tax/tax-estimate';
import { computeMonthlyCashflow } from './cashflow';
import { ComparisonCurveComponent } from './comparison-curve.component';
import { ExposureKind, exposureRows } from './exposure-labels';
import { projectFees } from './fees-projection';
import { QuestionComponent } from './question.component';

/** Baisses passées des actions mondiales, du plus haut au plus bas. */
const CRASHES = [
  { id: '2022', label: '2022', drop: 20, recovery: 'La hausse des taux. Il a fallu environ un an pour remonter.' },
  { id: '2020', label: '2020', drop: 34, recovery: 'Le Covid. Il a fallu environ 5 mois pour remonter.' },
  { id: '2008', label: '2008', drop: 44, recovery: 'La crise financière. Il a fallu plusieurs années pour remonter.' },
  { id: '2000', label: '2000', drop: 49, recovery: 'La bulle internet. Il a fallu environ 7 ans pour remonter.' },
] as const;

const FEE_YEARS = 30;
const FEE_RETURN = 5;

/** Cinq questions, une réponse en une phrase pour chacune. */
@Component({
  selector: 'app-analysis',
  standalone: true,
  imports: [RouterLink, ComparisonCurveComponent, ExplainedComponent, InfoComponent, PeriodPickerComponent, QuestionComponent],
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
  private readonly calculations = inject(CalculationService);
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

  /** Les trois premiers pays, pour répondre en une phrase. */
  protected readonly mainCountries = computed(() => {
    const [first, ...rest] = exposureRows(this.exposure.geography(), 'country', 3).filter(row => row.label !== 'Autres');
    if (!first) return null;
    const others = rest.map(row => `${row.label} ${this.money.share(row.share)}`);
    return { first, others: others.length > 0 ? `, puis ${others.join(' et ')}` : '' };
  });

  // --- Si la bourse chutait
  protected readonly crashes = CRASHES;
  protected readonly crashId = signal<string>('2020');
  protected readonly crash = computed(() => {
    const crash = CRASHES.find(item => item.id === this.crashId()) ?? CRASHES[1];
    const stocks = this.overview.lines().filter(line => line.assetType === 'stocks').reduce((sum, line) => sum + line.value, 0);
    const loss = stocks * crash.drop / 100;
    const total = this.overview.total();
    return { ...crash, stocks, loss, total, left: total - loss };
  });

  // --- Ce que tu mets de côté
  protected readonly months = computed(() => {
    const months = computeMonthlyCashflow(this.transactions.all(), 12);
    const highest = Math.max(1, ...months.map(month => Math.abs(month.net)));
    return months.map(month => ({
      id: month.month,
      label: new Date(`${month.month}-15`).toLocaleDateString('fr-FR', { month: 'short' }).replace('.', ''),
      name: new Date(`${month.month}-15`).toLocaleDateString('fr-FR', { month: 'long' }),
      title: new Date(`${month.month}-15`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }),
      net: month.net,
      height: (Math.abs(month.net) / highest) * 100,
    }));
  });
  protected readonly savedTotal = computed(() => this.months().reduce((sum, month) => sum + month.net, 0));

  /** Un seul gros mois : la moyenne ne dirait rien des autres. */
  protected readonly mainMonth = computed(() => {
    const total = this.savedTotal();
    return this.months().find(({ net }) => net > total / 2 && net <= total) ?? null;
  });
  protected readonly hasWithdrawals = computed(() => this.months().some(month => month.net < 0));

  // --- Les frais et l'impôt
  protected readonly feeYears = FEE_YEARS;
  protected readonly fees = this.performance.fees;
  protected readonly longTermFees = computed(() => projectFees(
    this.fees().byEtf.map(({ value, ter }) => ({ value, ter })),
    { monthlyContribution: this.preferences.current().monthlyTarget, annualReturnPct: FEE_RETURN, years: FEE_YEARS },
  ));
  protected readonly tax = computed(() => computeTaxEstimate(this.transactions.all(), this.envelopes.all(), startOfYearISO()));
  protected readonly income = computed(() => this.transactions.all()
    .filter(({ date, type }) => date >= startOfYearISO() && (type === 'INTEREST' || type === 'DIVIDEND'))
    .reduce((sum, operation) => sum + operation.amount, 0));

  protected explainTax(): void {
    this.calculations.show(yearlyTaxCalculation(this.year, this.tax(), this.money));
  }

  protected explainLongTermFees(): void {
    const { finalWithoutFees, finalWithFees, lostGrowth } = this.longTermFees();
    const { euro } = this.money;
    this.calculations.show({
      title: `Les frais de tes fonds sur ${FEE_YEARS} ans`,
      subtitle: `En versant ${euro(this.preferences.current().monthlyTarget)} par mois, avec ${FEE_RETURN} % de rendement par an`,
      blocks: [{ steps: [
        { label: 'Tes fonds sans frais', amount: euro(finalWithoutFees) },
        { label: 'Tes fonds avec leurs frais d’aujourd’hui', amount: `− ${euro(finalWithFees)}` },
        { label: 'Ce que les frais te coûteraient', amount: euro(lostGrowth), kind: 'total' },
      ] }],
      note: 'C’est une hypothèse. Les frais coûtent plus que leur montant : l’argent prélevé ne rapporte plus rien.',
    });
  }

  /** Un fonds sans frais renseignés fausse la somme : mieux vaut le dire. */
  protected readonly fundsWithoutFees = computed(() => this.fees().byEtf.filter(fund => fund.value > 0 && !(fund.ter > 0)).map(fund => fund.name));
}
