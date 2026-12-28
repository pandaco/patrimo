import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AlertService, AuthService, EnvelopeService, EtfService, ExchangeRateService, PERIOD_OPTIONS, PeriodService, PerformanceService, PreferencesService, TransactionService, etfCost, etfValue } from '@patrimo/data-access';
import { AlertType, PerformancePeriod, PerformanceSeriesDto, WealthCategory, WealthReturnKey, WealthSeriesDto } from '@patrimo/contracts';
import { SparklineComponent, TermComponent, TipDirective, VariationComponent, formatNumber, formatPercent } from '@patrimo/ui';
import { AccountListComponent } from './account-list.component';
import { PerfChartComponent } from './perf-chart.component';
import { WealthChartComponent } from './wealth-chart.component';
import { computeContributed } from './contributed';
import { dayChangePercent, dayGreeting } from './day-greeting';
import { headlineReturn } from './headline-return';
import { StripMeasure, StripOrder, sortStripPositions } from './performance-strip';

// Financial scope only: current-account cash, immo, crypto and métaux stay off the dashboard.
const WEALTH_CATEGORIES: { id: 'all' | WealthCategory; label: string }[] = [
  { id: 'all',    label: 'Patrimoine financier' },
  { id: 'bourse', label: 'Investissements boursiers' },
  { id: 'livret', label: 'Épargne réglementée' },
];

/** Chart filter: the financial wealth (`all`), one category, or one envelope (`env:<id>`). */
type WealthFilter = 'all' | WealthCategory | `env:${string}`;

// Euronext Paris core session: 09:00 – 17:30 Paris time, Mon–Fri.
// Holidays are ignored — they would require a lookup table and are a
// minor visual nit; "Marchés fermés" on a Bastille Day morning is wrong
// but cheap to live with until we wire a real calendar.
const MARKET_OPEN_MIN  = 9 * 60;
const MARKET_CLOSE_MIN = 17 * 60 + 30;
function isParisMarketOpen(now: Date): boolean {
  const paris = new Date(now.toLocaleString('en-US', { timeZone: 'Europe/Paris' }));
  const day = paris.getDay();
  if (day === 0 || day === 6) return false;
  const minutes = paris.getHours() * 60 + paris.getMinutes();
  return minutes >= MARKET_OPEN_MIN && minutes < MARKET_CLOSE_MIN;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, AccountListComponent, PerfChartComponent, WealthChartComponent, SparklineComponent, TermComponent, TipDirective, VariationComponent],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardComponent {
  private readonly envelopes  = inject(EnvelopeService);
  private readonly etfs       = inject(EtfService);
  private readonly txService  = inject(TransactionService);
  private readonly alerts     = inject(AlertService);
  private readonly performanceService    = inject(PerformanceService);
  private readonly periodService         = inject(PeriodService);
  private readonly auth       = inject(AuthService);
  private readonly preferences      = inject(PreferencesService);
  private readonly router     = inject(Router);
  protected readonly exchangeRateService       = inject(ExchangeRateService);

  protected readonly firstName      = computed(() => this.auth.user()?.firstName ?? '');
  protected readonly fxRate         = this.exchangeRateService.rate;
  protected readonly displayCurrency = this.exchangeRateService.displayCurrency;

  // Ticks every minute so the date and market state refresh without a reload.
  private readonly nowTick = signal(Date.now());

  protected readonly todayLabel = computed(() => {
    return new Date(this.nowTick()).toLocaleDateString('fr-FR', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    });
  });
  protected readonly marketOpen   = computed(() => isParisMarketOpen(new Date(this.nowTick())));
  protected readonly marketLabel  = computed(() => this.marketOpen() ? 'Marchés ouverts' : 'Marchés fermés');

  constructor() {
    const timer = setInterval(() => this.nowTick.set(Date.now()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));

    // First-time users land on the welcome flow instead of an empty
    // dashboard. Only fires once the real preferences are loaded so the
    // pessimistic default (onboardingDone: true) never causes a flash.
    effect(() => {
      if (!this.preferences.loading() && !this.preferences.current().onboardingDone && this.isEmpty()) {
        this.router.navigateByUrl('/welcome');
      }
    });
  }

  protected readonly envAll       = this.envelopes.all;
  protected readonly totalValue   = this.envelopes.total;

  // ─── Patrimoine financier : titres + fonds euros + livrets ────────────────
  // Same server payload as the Patrimoine and Portefeuille tables, so the
  // headline, the chips and the strip never disagree with them. Current-account
  // cash and liabilities are outside the scope.
  private readonly variation = this.performanceService.variationHeld;
  protected readonly variationLoading = this.performanceService.variationLoading;
  protected readonly financialWealth  = computed(() => this.variation().total.value);
  /** Livrets (épargne réglementée) of the financial scope; everything else is invested (PEA, AV…). */
  protected readonly savingsValue     = computed(() => {
    const livretIds = new Set(this.envelopes.all().filter(e => e.glyph === 'livret').map(e => e.id));
    return this.variation().envelopes.filter(row => livretIds.has(row.id)).reduce((sum, row) => sum + row.value, 0);
  });
  protected readonly securitiesValue  = computed(() => this.financialWealth() - this.savingsValue());
  /** Nothing to show yet: first load still in flight. */
  protected readonly financialPending = computed(() =>
    this.variationLoading() && this.variation().envelopes.length === 0
  );

  // True when the user has not yet declared any envelope nor a single
  // transaction. The dashboard then swaps the noisy hero for an onboarding
  // card pointing at the three first steps.
  // The check strictly ensures the data has had a chance to load to avoid
  // flashing the onboarding state before rendering the dashboard graphs.
  protected readonly isEmpty = computed(() =>
    !this.envelopes.loading() &&
    this.auth.loaded() &&
    this.totalValue() <= 0 &&
    this.envelopes.all().length === 0
  );

  // "Configuration X/5" checklist — derived live, disappears at 5/5.
  protected readonly configSteps = computed(() => [
    { label: 'Définir ton profil investisseur', done: this.preferences.current().onboardingDone,           route: '/welcome' },
    { label: 'Créer ta première enveloppe',     done: this.envelopes.all().length > 0,               route: '/wealth' },
    { label: 'Saisir ta première opération',    done: this.txService.all().length > 0,               route: '/transactions' },
    { label: 'Choisir ton allocation cible',    done: this.preferences.current().allocationTargets !== null, route: '/settings/allocation' },
    { label: 'Fixer ton épargne mensuelle',     done: this.preferences.current().monthlyTarget > 0,        route: '/settings/preferences' },
  ]);
  protected readonly configDone = computed(() => this.configSteps().filter((s) => s.done).length);
  protected readonly showChecklist = computed(() =>
    !this.isEmpty() && !this.preferences.loading() && this.configDone() < this.configSteps().length
  );

  protected readonly portfolioValue = computed(() =>
    this.etfs.positions().reduce((a, e) => a + etfValue(e), 0)
  );
  protected readonly portfolioCost = computed(() =>
    this.etfs.positions().reduce((a, e) => a + etfCost(e), 0)
  );
  protected readonly pnlValue = computed(() => this.portfolioValue() - this.portfolioCost());
  protected readonly pnlPct = computed(() => {
    const cost = this.portfolioCost();
    if (cost < 1) return 0;
    const ratio = (this.portfolioValue() / cost - 1) * 100;
    return Number.isFinite(ratio) ? ratio : 0;
  });
  protected readonly dayValue = computed(() =>
    this.etfs.positions().reduce((a, e) => a + (e.price - e.prev) * e.qty, 0)
  );
  protected readonly dayPct = computed(() => {
    const value = this.portfolioValue();
    if (value < 1) return 0;
    const ratio = (this.dayValue() / value) * 100;
    return Number.isFinite(ratio) ? ratio : 0;
  });

  /** Day move rated on the whole financial wealth — see `dayChangePercent`. */
  protected readonly financialDayPct = computed(() => dayChangePercent(this.dayValue(), this.financialWealth()));
  /** The greeting sentence's wording, tone and figures. */
  protected readonly greeting = computed(() => dayGreeting(this.dayValue(), this.financialWealth()));

  /** « Montant versé » — see `computeContributed` for the per-envelope rule. */
  protected readonly totalContributed = computed(() => computeContributed(this.txService.all()));

  protected readonly topAlerts    = computed(() => this.alerts.all().slice(0, 3));

  // --- NOUVEAUTÉ: Projets & Benchmarking Social ---
  protected readonly goalTarget = computed(() => this.preferences.current().goalTarget);
  protected readonly goalName = computed(() => this.preferences.current().goalName);
  
  protected readonly goalProgress = computed(() => {
    const target = this.goalTarget();
    if (!target) return 0;
    const wealth = this.financialWealth();
    if (wealth === 0) return 0;
    return Math.min(100, (wealth / target) * 100);
  });
  
  protected readonly socialBenchmark = computed(() => {
    const wealth = this.financialWealth();
    if (wealth < 5000) return { pct: 80, text: "Tu commences à construire ton patrimoine. Continue !" };
    if (wealth < 20000) return { pct: 70, text: "Tu as plus de patrimoine que 30% des Français." };
    if (wealth < 50000) return { pct: 60, text: "Tu as plus de patrimoine que 40% des Français." };
    if (wealth < 100000) return { pct: 50, text: "Tu as plus de patrimoine que la moitié des Français !" };
    if (wealth < 200000) return { pct: 30, text: "Tu fais partie des 30% des Français les plus aisés." };
    if (wealth < 500000) return { pct: 10, text: "Tu fais partie des 10% des Français les plus aisés." };
    return { pct: 1, text: "Tu fais partie des 1% des Français les plus riches." };
  });

  protected readonly dcaStreak = computed(() => {
    const monthSet = new Set<string>();
    for (const t of this.txService.all()) {
      if (t.type === 'BUY' || t.type === 'DEPOSIT') monthSet.add(t.date.slice(0, 7));
    }
    let streak = 0;
    const cursor = new Date();
    cursor.setDate(1);
    for (let i = 0; i < 240; i++) {
      const ym = cursor.toISOString().slice(0, 7);
      if (!monthSet.has(ym)) break;
      streak++;
      cursor.setMonth(cursor.getMonth() - 1);
    }
    return streak;
  });

  protected readonly crashDrop = computed(() => {
    return this.securitiesValue() * 0.35; // Krach standard de -35% (ex: Covid 2020)
  });
  
  protected readonly crashWealth = computed(() => {
    return this.financialWealth() - this.crashDrop();
  });
  // ------------------------------------------------

  // httpResource resets `value()` to the default while re-fetching, so a bare
  // read would blank the chart on every period switch. These linked signals
  // hold on to the last non-empty payload: the old curve stays rendered
  // (dimmed via `.chart-wrap.refreshing`) until the new one lands.
  private readonly heldWealth = linkedSignal<WealthSeriesDto, WealthSeriesDto>({
    source: this.performanceService.wealth,
    computation: (incoming, previous) =>
      incoming.labels.length > 0 || !previous ? incoming : previous.value,
  });
  private readonly heldPerf = linkedSignal<PerformanceSeriesDto, PerformanceSeriesDto>({
    source: this.performanceService.raw,
    computation: (incoming, previous) =>
      incoming.labels.length > 0 || !previous ? incoming : previous.value,
  });

  protected readonly perfPortfolio  = computed(() => this.heldPerf().portfolio);
  protected readonly perfBenchmark  = computed(() => this.heldPerf().benchmark ?? []);
  protected readonly perfLoading    = this.performanceService.loading;
  protected readonly perfPending    = computed(() => !this.auth.loaded() || this.perfLoading());

  // ─── Evolution chart (single card: € patrimoine ↔ % vs indice) ────────────

  /** The shared period (`PeriodService`) drives every resource — wealth series, perf vs benchmark, variation. */
  protected readonly dashboardPeriods = PERIOD_OPTIONS;
  protected readonly dashboardPeriod  = this.periodService.period;
  /** `wealth` = patrimoine en euros · `perf` = performance vs benchmark en %. */
  protected readonly chartMode        = signal<'wealth' | 'perf'>('wealth');

  protected readonly wealthFilterCategories = WEALTH_CATEGORIES.filter(c => c.id !== 'all');
  /** Envelope entries of the chart filter — the Trade Republic-style per-envelope view. */
  protected readonly wealthFilterEnvelopes = computed(() => {
    const financialIds = new Set(this.variation().envelopes.map(row => row.id));
    return this.envelopes.all()
      .filter(e => financialIds.has(e.id))
      .map(e => ({ id: `env:${e.id}` as const, label: `${e.code} · ${e.label}` }));
  });
  protected readonly wealthFilter       = signal<WealthFilter>('all');
  protected readonly wealthLoading      = this.performanceService.wealthLoading;
  protected readonly wealthPending      = computed(() => !this.auth.loaded() || this.wealthLoading());

  protected readonly wealthChartData = computed(() => {
    const w      = this.heldWealth();
    const filter = this.wealthFilter();
    if (filter === 'all') return w.financial;
    if (filter.startsWith('env:')) return w.byEnvelope[filter.slice(4)] ?? [];
    return w.byCategory[filter as WealthCategory] ?? [];
  });

  protected readonly wealthLabels = computed(() => this.heldWealth().labels);

  /**
   * Period return for the CURRENT selection (period tab + category/envelope
   * filter), computed server-side on a clean invested base — an unfunded buy
   * drives the cash-inclusive chart series negative and would wreck a TWR.
   * `twrPct` is the headline (comparable to an index), `eur` the euro gain.
   * Reads the held payload so a period switch keeps showing the previous
   * figure (dimmed chart) instead of flashing an empty state.
   */
  protected readonly wealthReturn = computed(() => {
    const period = this.dashboardPeriod();
    const filter = this.wealthFilter();

    if (period === '1D' && (filter === 'all' || filter === 'bourse')) {
      return {
        eur: this.dayValue(),
        twrPct: filter === 'all' ? this.financialDayPct() : this.dayPct(),
        investedReturnPct: null,
        annualizedPct: null,
      };
    }

    if (this.wealthChartData().length < 2) return null;
    const w = this.heldWealth();
    if (filter !== 'all' && filter.startsWith('env:')) return w.returnsByEnvelope[filter.slice(4)] ?? null;
    return w.returns?.[filter === 'all' ? 'financial' : filter as WealthReturnKey] ?? null;
  });

  /** Percentage beside the euro gain: gain on money at work, TWR only as a fallback. */
  protected readonly headline = computed(() => headlineReturn(this.wealthReturn()));

  protected readonly wealthPeriodCaption = computed(() => {
    const id = this.dashboardPeriod();
    return PERIOD_OPTIONS.find(p => p.id === id)?.caption ?? id;
  });

  /** Human label of the active filter, `null` for the whole financial wealth. */
  protected readonly wealthFilterCaption = computed(() => {
    const filter = this.wealthFilter();
    if (filter === 'all') return null;
    if (filter.startsWith('env:')) return this.wealthFilterEnvelopes().find(e => e.id === filter)?.label ?? null;
    return WEALTH_CATEGORIES.find(c => c.id === filter)?.label ?? null;
  });

  // ─── Ma performance : meilleures et pires positions sur la période ────────

  protected readonly stripMeasure = signal<StripMeasure>('eur');
  protected readonly stripOrder   = signal<StripOrder>('best');
  private readonly tickerByIsin  = computed(() => new Map(this.etfs.all().map(e => [e.isin, e.ticker])));

  /**
   * Every position still held (a line sold during the window has no card). The
   * mini-curve is the position's own series for the selected period, so it
   * explains the variation printed on the card — not a fixed year of prices.
   */
  protected readonly stripCards = computed(() => {
    const tickers = this.tickerByIsin();
    const held    = this.variation().positions.filter(p => p.value > 0);
    return sortStripPositions(held, this.stripMeasure(), this.stripOrder()).map(position => {
      const ticker = tickers.get(position.id) ?? '';
      return { position, ticker, spark: position.series };
    });
  });

  protected openPosition(isin: string): void {
    this.router.navigate(['/portfolio'], { queryParams: { isin } });
  }

  protected setDashboardPeriod(id: PerformancePeriod): void {
    this.periodService.set(id);
  }

  protected setChartMode(mode: 'wealth' | 'perf'): void {
    this.chartMode.set(mode);
  }

  protected setWealthFilter(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as WealthFilter;
    this.wealthFilter.set(value);
  }

  protected readonly abs       = Math.abs;
  // Exchange-aware: converts EUR-base amounts into the display currency.
  protected readonly formatEuro = (n: number, d = 2): string => this.exchangeRateService.format(n, d);
  protected readonly formatNumber    = formatNumber;
  protected readonly formatPercent    = formatPercent;

  protected severityClass(sev: string): string {
    return sev === 'warn' ? 'warn' : sev === 'gain' ? 'gain' : 'info';
  }

  protected severityIcon(sev: string): string {
    return sev === 'warn' ? '!' : sev === 'gain' ? '✓' : 'i';
  }

  protected async dismissAlert(id: string): Promise<void> {
    await this.alerts.dismiss(id);
  }

  protected alertRoute(type: AlertType): string {
    switch (type) {
      case 'CASH_IDLE':         return '/tools/dca';   // CTA « Lancer le DCA »
      case 'PLAFOND_NEAR':      return '/wealth';
      case 'DIVIDEND_RECENT':   return '/transactions';
      case 'PEA_AGE_NEAR':      return '/wealth';
      case 'USD_CONCENTRATION': return '/allocation';
      case 'DCA_PENDING':       return '/transactions';
      case 'ALLOCATION_DRIFT':  return '/allocation';  // CTA « Voir le plan de rééquilibrage »
      default:                  return '/tools/alerts';
    }
  }
}
