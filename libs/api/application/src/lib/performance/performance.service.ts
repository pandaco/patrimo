import { Inject, Injectable } from '@nestjs/common';
import type { Envelope, EnvelopeRepository, Etf, EtfRepository, Transaction, TransactionRepository, UserPreferencesRepository, WealthSnapshotRepository } from '@patrimo/api-domain';
import { AssetTypeDto, DrawdownDto, EtfStatsDto, FeesYtdDto, MarketComparisonDto, PerformanceMetricsDto, PerformancePeriod, PerformanceSeriesDto, PeriodReturnDto, PeriodVariationDto, PositionVariationDto, VariationDto, VariationRowDto, WealthCategory, WealthLineDto, WealthOverviewDto, WealthReturnDto, WealthReturnKey, WealthSeriesDto, WealthSnapshotDto } from '@patrimo/contracts';
import { ENVELOPE_REPOSITORY, ETF_REPOSITORY, TRANSACTION_REPOSITORY, USER_PREFERENCES_REPOSITORY, WEALTH_SNAPSHOT_REPOSITORY } from '@patrimo/infrastructure';
import { assetTypeOf, assetTypeOfEnvelope } from '../etfs/asset-type';
import { PriceService } from '../market/price.service';
import { INTRADAY_GRAINS, closesByMoment, intradayLabels } from './intraday-axis';

const BOURSE_GLYPHS = new Set(['pea', 'peapme', 'cto', 'av', 'per', 'pee']);
const LIVRET_GLYPHS = new Set(['livret']);
const IMMO_GLYPHS   = new Set(['immo']);
const CRYPTO_GLYPHS = new Set(['crypto']);
const METAL_GLYPHS  = new Set(['metal']);

function glyphToCategory(glyph: string): WealthCategory {
  if (BOURSE_GLYPHS.has(glyph)) return 'bourse';
  if (LIVRET_GLYPHS.has(glyph)) return 'livret';
  if (IMMO_GLYPHS.has(glyph))   return 'immo';
  if (CRYPTO_GLYPHS.has(glyph)) return 'crypto';
  if (METAL_GLYPHS.has(glyph))  return 'metal';
  return 'cash';
}

// Daily move beyond this is a data artifact (a position's first valuation
// lands a day after its buy on sparse history), not performance — drop it
// from the TWR chain. Mirrors the guard in `getMetrics`; the tight bound also
// rejects a price-glitch spike AND its mirror-image correction the next day,
// which an asymmetric (looser) bound would leave half-counted.
const MAX_DAILY_MOVE = 0.25;

// Below this capital a percentage is noise for a whole envelope or category.
const MIN_RETURN_CAPITAL = 100;
// A single position can legitimately be small (a first 50 € purchase): its
// percentage is shown down to 1 €, under which the ratio is only rounding noise.
const MIN_POSITION_CAPITAL = 1;

// A card's mini-curve needs a shape, not every daily sample of a 5-year window.
const MAX_SERIES_POINTS = 40;

/**
 * Value curve of one position for a card. Raw value would jump up whenever shares
 * are bought and lie about the direction of the gain, so each point adds the
 * money still to be put in afterwards: the curve then ends on today's value. The
 * small gap left between its first point and `end − variation` (the first day's
 * move, fees) is spread along the curve, so it ends untouched and climbs or falls
 * by exactly the variation shown beside it. Starts at the first day the position
 * is held.
 */
function positionSeries(base: number[], flows: number[], variation: number): number[] {
  const start = base.findIndex(value => value > 0);
  if (start === -1) return [];
  const last = base.length - 1;
  const raw: number[] = new Array<number>(base.length - start).fill(0);
  let laterFlows = 0;
  for (let i = last; i >= start; i--) {
    raw[i - start] = base[i] + laterFlows;
    laterFlows += flows[i] ?? 0;
  }
  const drift  = base[last] - variation - raw[0];
  const length = raw.length;
  const curve  = raw.map((point, i) => Number((point + (length > 1 ? drift * (1 - i / (length - 1)) : 0)).toFixed(2)));
  return downsample(curve, MAX_SERIES_POINTS);
}

/** At most `max` evenly spread points, always keeping the first and the last. */
function downsample(points: number[], max: number): number[] {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]);
}

/**
 * Period return from a *clean invested base* and its external-flow series,
 * both aligned to the same daily/weekly axis. `base[i]` is the value of the
 * invested capital (ETF market value for boursier, balance for the rest) and
 * `flows[i]` the external money moved into/out of it on that bucket. Bucket 0
 * is the opening value, so the loops start at 1.
 *
 * Crucially the base is NEVER the cash-inclusive patrimoine series: an
 * unfunded buy drives that negative and a TWR built on it explodes. On a clean
 * base a contribution is neutralised (`base − flow − prev`) and only genuine
 * market/interest moves remain.
 */
function periodReturn(base: number[], flows: number[], spanDays: number, minCapital = MIN_RETURN_CAPITAL): WealthReturnDto {
  const n = base.length;
  if (n < 2) return { eur: 0, twrPct: null, investedReturnPct: null, annualizedPct: null };

  const first = base[0] ?? 0;
  const last  = base[n - 1] ?? 0;
  let netFlows = 0;
  for (let i = 1; i < n; i++) netFlows += flows[i] ?? 0;
  const eur = Number((last - first - netFlows).toFixed(2));

  // Time-weighted return: product of *pure market* daily returns. Skip days
  // with a contribution (a buy/sell or deposit mixes the move with the cash
  // event and end-of-day prices cannot separate them) and implausible jumps.
  // Same rule as `getMetrics`, so the dashboard and the Performance page agree.
  let growth = 1;
  let steps  = 0;
  for (let i = 1; i < n; i++) {
    if ((flows[i] ?? 0) !== 0) continue;
    const prev = base[i - 1];
    if (prev <= 0 || base[i] <= 0) continue;
    const r = base[i] / prev - 1;
    if (!Number.isFinite(r) || Math.abs(r) > MAX_DAILY_MOVE) continue;
    growth *= 1 + r;
    steps++;
  }
  const twrPct = steps >= 1 ? Number(((growth - 1) * 100).toFixed(2)) : null;

  // Return on invested capital: euro P&L over (opening value + net
  // contributions). Untimed on purpose — a time-weighted denominator shrinks
  // toward zero when money is deployed late in a long window and the ratio
  // blows up (the "294 %" trap). This stays the intuitive gain-over-money-in.
  const investedCapital = first + netFlows;
  const investedReturnPct = investedCapital >= minCapital ? Number(((eur / investedCapital) * 100).toFixed(2)) : null;

  // Annualise only for windows of at least ~1 year (short-period extrapolation is noise).
  const annualizedPct = twrPct !== null && spanDays >= 360 && growth > 0
    ? Number(((Math.pow(growth, 365 / spanDays) - 1) * 100).toFixed(2))
    : null;

  return { eur, twrPct, investedReturnPct, annualizedPct };
}

/**
 * Money at work over a window: the opening value plus the net contributions that
 * followed — exactly the denominator `periodReturn` divides by, exposed so that
 * the percentage of any subset of lines can be rebuilt as Σ gain ÷ Σ base.
 */
function capitalBaseOf(base: number[], flows: number[]): number {
  let capital = base[0] ?? 0;
  for (let i = 1; i < base.length; i++) capital += flows[i] ?? 0;
  return Number(capital.toFixed(2));
}

const PERIOD_DAYS: Record<PerformancePeriod, number> = {
  '1D':  1,
  '3D':  3,
  '1W':  7,
  '1M':  30,
  '3M':  90,
  '6M':  180,
  '1Y':  365,
  'YTD': 365, // capped at days since Jan 1 in `computeStart`
  '3Y':  1095,
  '5Y':  1825,
  'MAX': 0,   // computed dynamically from earliest BUY transaction
};

const LONG_PERIODS: PerformancePeriod[] = ['3Y', '5Y', 'MAX'];

// Default benchmark when the user has no preference yet: Amundi CW8 (MSCI
// World) listed on Euronext Paris. Overridable per user via the
// `benchmarkIsin` preference, resolved against the ETF catalog.
const DEFAULT_BENCHMARK_ISIN   = 'FR0010261198';
const DEFAULT_BENCHMARK_TICKER = 'CW8';
const DEFAULT_BENCHMARK_NAME   = 'MSCI World';

/** Placements dont le cours se compare à un indice : ni fonds euros, ni valeur saisie à la main. */
const MARKET_ASSET_TYPES = new Set<AssetTypeDto>(['stocks', 'bonds', 'commodities', 'real-estate', 'crypto']);

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Jour du calendrier local (YYYY-MM-DD). `isoDate` passe par UTC : à Paris, minuit
 * local y est encore la veille, et tout l'axe s'arrêtait un jour trop tôt.
 */
function localDay(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function computeStart(period: PerformancePeriod, now: Date, earliestTxDate?: Date): Date {
  if (period === 'YTD') return new Date(now.getFullYear(), 0, 1);
  if (period === 'MAX') {
    if (!earliestTxDate) return new Date(now.getFullYear(), 0, 1);
    // La veille du premier mouvement : la fenêtre s'ouvre à zéro, et le gain couvre
    // aussi l'écart du premier jour (frais, prix d'achat contre clôture).
    const eve = new Date(earliestTxDate);
    eve.setDate(eve.getDate() - 1);
    return eve;
  }
  const start = new Date(now);
  start.setDate(start.getDate() - PERIOD_DAYS[period]);
  return start;
}

function enumerateDates(from: Date, to: Date, weekly = false): string[] {
  const out: string[] = [];
  const cursor = new Date(from);
  cursor.setHours(0, 0, 0, 0);
  const end = new Date(to);
  end.setHours(0, 0, 0, 0);
  while (cursor <= end) {
    out.push(localDay(cursor));
    cursor.setDate(cursor.getDate() + (weekly ? 7 : 1));
  }
  // Un axe hebdomadaire tombe rarement sur aujourd'hui : on l'ajoute, sinon la
  // valeur courante dépendrait de la période choisie.
  const last = localDay(end);
  if (out.length > 0 && out[out.length - 1] !== last) out.push(last);
  return out;
}

/**
 * Per-ISIN close lookup that returns, for each `label` called in ascending
 * date order, the latest close at or before that date. Needed because the
 * label axis is computed independently from Yahoo's own candle dates —
 * weekly periods (MAX/3Y/5Y) anchor their labels on the user's first
 * transaction, not on Yahoo's weekly-candle boundary, so an *exact* date
 * match would miss almost every label and silently fall back to cost for
 * the whole series.
 */
function closeWalker(history: Map<string, number>): (label: string) => number | undefined {
  const sorted = Array.from(history.entries()).sort(([a], [b]) => a.localeCompare(b));
  let cursor = 0;
  let last: number | undefined;
  return (label: string) => {
    while (cursor < sorted.length && sorted[cursor][0] <= label) {
      last = sorted[cursor][1];
      cursor++;
    }
    return last;
  };
}

// Periods offered by the multi-period table on the Performance page — every
// selectable tab except 1D (a 2-sample window has no meaningful total return).
const TABLE_PERIODS: PerformancePeriod[] = ['1W', '1M', '3M', '6M', 'YTD', '1Y', '3Y', '5Y', 'MAX'];

/**
 * Total return over the window, same maths as the chart legend on the
 * frontend (first non-zero sample → last). `null` when the portfolio never
 * held a position over the window or when the base is too small to divide.
 */
function totalReturnPct(series: number[]): number | null {
  if (series.length < 2) return null;
  const start = series.find(v => v > 0);
  const end   = series[series.length - 1];
  if (start === undefined || start < 1) return null;
  const ratio = (end / start - 1) * 100;
  return Number.isFinite(ratio) ? Number(ratio.toFixed(2)) : null;
}

function computeAnnualized(series: number[], days: number): number | null {
  if (days < 365) return null;
  const start = series.find(v => v > 0);
  const end   = series[series.length - 1];
  if (!start || start === 0) return null;
  const years = days / 365.25;
  return Number(((Math.pow(end / start, 1 / years) - 1) * 100).toFixed(2));
}

/** Revenus cumulés (dividendes, intérêts) encaissés après l'ouverture de la fenêtre. */
function incomeSeries(labels: string[], transactions: Transaction[]): number[] {
  return labels.map(label => Number(transactions
    .filter(t => isoDate(t.date) > labels[0] && isoDate(t.date) <= label)
    .reduce((sum, t) => sum + t.amount, 0)
    .toFixed(2)));
}

/** Effet d'une opération sur un solde saisi à la main ; les achats et ventes ne le touchent pas. */
function signedBalanceMove(t: Transaction): number {
  if (t.type === 'WITHDRAWAL') return -t.amount;
  return t.type === 'DEPOSIT' || t.type === 'INTEREST' || t.type === 'DIVIDEND' ? t.amount : 0;
}

/** Solde d'espèces : versements et ventes, moins retraits et achats, plus revenus. */
function cashBalanceOf(transactions: Transaction[]): number {
  return transactions.reduce((cash, t) => {
    const costs = (t.fees ?? 0) + (t.taxes ?? 0);
    switch (t.type) {
      case 'BUY':        return cash - t.quantity * (t.price ?? 0) - costs;
      case 'SELL':       return cash + t.quantity * (t.price ?? 0) - costs;
      case 'WITHDRAWAL': return cash - t.amount;
      default:           return cash + t.amount;
    }
  }, 0);
}

/** Ligne mesurée : son gain cumulé, à chaque date, est la valeur moins l'ouverture et les apports. */
function measuredLine(
  envelopeId: string, assetType: AssetTypeDto, label: string,
  base: number[], flows: number[], income: number[] = [],
): WealthLineDto {
  let placed = base[0] ?? 0;
  const capital = base.map((_, i) => {
    if (i > 0) placed += flows[i] ?? 0;
    return Number(placed.toFixed(2));
  });
  const series = base.map((value, i) => Number((value - capital[i] + (income[i] ?? 0)).toFixed(2)));
  return {
    id: `${envelopeId}:${assetType}`, envelopeId, isin: null, label, assetType,
    value: base[base.length - 1] ?? 0,
    openingValue: base[0] ?? 0,
    gain:  series[series.length - 1] ?? 0,
    capital,
    unrealisedGain: null,
    series,
  };
}

/** Un cours saisi plus ancien que cela ne vaut plus pour le jour mesuré : week-end et jours fériés compris. */
const PRICE_FRESHNESS_DAYS = 10;

const isStale = (priceDate: string, day: string): boolean =>
  Date.parse(day.slice(0, 10)) - Date.parse(priceDate) > PRICE_FRESHNESS_DAYS * 86_400_000;

const quantityOf = (trades: Transaction[]): number =>
  trades.reduce((sum, t) => sum + (t.type === 'BUY' ? t.quantity : -t.quantity), 0);

/**
 * Dates des cours réellement utilisés au départ et à l'arrivée, quand ils sont trop anciens
 * pour la période. Une part non détenue à l'une des bornes n'y a pas besoin de cours.
 */
function stalePriceDates(labels: string[], trades: Transaction[], valuationDates: string[]): WealthLineDto['priceDates'] {
  // Un fonds coté a un cours chaque jour de bourse : seuls les prix saisis peuvent dater.
  if (valuationDates.length === 0) return undefined;
  const [first, today] = [labels[0], labels[labels.length - 1]];
  const dates: NonNullable<WealthLineDto['priceDates']> = {};
  if (quantityOf(trades.filter(t => isoDate(t.date) < first.slice(0, 10))) > 1e-6) {
    const opening = valuationDates.filter(date => date <= first.slice(0, 10)).at(-1) ?? null;
    if (opening === null || isStale(opening, first)) dates.opening = opening;
  }
  const closing = valuationDates[valuationDates.length - 1];
  if (quantityOf(trades) > 1e-6 && isStale(closing, today)) dates.closing = closing;
  return Object.keys(dates).length > 0 ? dates : undefined;
}

interface TimeAxis {
  /** Jours, ou jour d'ouverture puis minutes locales quand la courbe entre dans la journée. */
  labels: string[];
  intradayByIsin: Map<string, Map<string, number>>;
}

/** Fonds encore détenus ou échangés récemment : les seuls dont la journée peut changer la courbe. */
function recentlyHeld(transactions: Transaction[], now: Date): Set<string> {
  const quantities = new Map<string, number>();
  const recent = new Set<string>();
  for (const t of transactions) {
    if (!t.etfIsin || (t.type !== 'BUY' && t.type !== 'SELL')) continue;
    quantities.set(t.etfIsin, (quantities.get(t.etfIsin) ?? 0) + (t.type === 'BUY' ? t.quantity : -t.quantity));
    if (now.getTime() - t.date.getTime() < 15 * 86_400_000) recent.add(t.etfIsin);
  }
  for (const [isin, quantity] of quantities) if (quantity > 1e-6) recent.add(isin);
  return recent;
}

@Injectable()
export class PerformanceService {
  constructor(
    @Inject(TRANSACTION_REPOSITORY)      private readonly transactionRepository:   TransactionRepository,
    @Inject(ETF_REPOSITORY)              private readonly etfRepository:  EtfRepository,
    @Inject(USER_PREFERENCES_REPOSITORY) private readonly preferencesRepository: UserPreferencesRepository,
    @Inject(ENVELOPE_REPOSITORY)         private readonly envelopeRepository: EnvelopeRepository,
    @Inject(WEALTH_SNAPSHOT_REPOSITORY)  private readonly wealthSnapshotRepository: WealthSnapshotRepository,
    private readonly priceService: PriceService,
  ) {}

  /**
   * Clôtures quotidiennes de chaque support, complétées par le cours du moment à la
   * date du jour : la dernière valeur est la même sur toutes les périodes. La marge
   * de dix jours garantit une clôture avant l'ouverture de la fenêtre, même si elle
   * tombe un week-end ou un jour férié.
   */
  private async loadCloses(
    isins: Iterable<string>,
    etfByIsin: Map<string, Etf>,
    days: number,
    axis?: TimeAxis,
  ): Promise<Map<string, Map<string, number>>> {
    const closesByIsin = new Map<string, Map<string, number>>();
    await Promise.all(
      Array.from(isins).map(async isin => {
        const etf = etfByIsin.get(isin);
        if (etf) closesByIsin.set(isin, await this.closesOf(etf, days, axis));
      }),
    );
    return closesByIsin;
  }

  private async closesOf(
    { isin, ticker }: { isin: string; ticker: string }, days: number, axis?: TimeAxis,
  ): Promise<Map<string, number>> {
    const [history, quote] = await Promise.all([
      this.priceService.getHistorical(isin, ticker, days + 10),
      this.priceService.getQuote(isin, ticker).catch(() => null),
    ]);
    const moments = axis?.intradayByIsin.get(isin);
    const closes  = new Map(history
      // Une clôture n'est connue qu'en fin de journée : après l'ouverture, les cours du jour la remplacent.
      .filter(point => !axis || !moments?.size || point.date <= axis.labels[0])
      .map(point => [point.date, point.close]));
    for (const [moment, close] of moments ?? []) closes.set(moment, close);
    if (quote?.price != null) closes.set(axis?.labels.at(-1) ?? localDay(new Date()), quote.price);
    return closes;
  }

  /** Dates de la courbe : dans la journée sur les périodes courtes, sinon une par jour ou par semaine. */
  private async timeAxis(
    period: PerformancePeriod, start: Date, now: Date, instruments: { isin: string; ticker: string }[],
  ): Promise<TimeAxis> {
    const labels = enumerateDates(start, now, LONG_PERIODS.includes(period));
    const intradayByIsin = await this.intradayCloses(period, now, instruments);
    const moments = intradayLabels(period, labels[0], intradayByIsin.values(), now);
    return moments ? { labels: moments, intradayByIsin } : { labels, intradayByIsin: new Map() };
  }

  private async intradayCloses(
    period: PerformancePeriod, now: Date, instruments: { isin: string; ticker: string }[],
  ): Promise<Map<string, Map<string, number>>> {
    const grain = INTRADAY_GRAINS[period];
    if (!grain) return new Map();
    return new Map(await Promise.all(instruments.map(async ({ isin, ticker }) => {
      const points = await this.priceService.getIntraday(isin, ticker, grain.days, grain.interval);
      return [isin, closesByMoment(points, grain.minutes, now)] as const;
    })));
  }

  /** Last date a snapshot was persisted per user — avoids one upsert per chart load. */
  private readonly snapshotCapturedOn = new Map<string, string>();

  /**
   * Resolve the user's benchmark preference against the ETF catalog. Falls
   * back to CW8 (MSCI World) when the preference is unset or points to an
   * ISIN that left the catalog.
   */
  private async resolveBenchmark(userId: string): Promise<{ isin: string; ticker: string }> {
    const userPreferences = await this.preferencesRepository.findByUserId(userId);
    const isin  = userPreferences?.benchmarkIsin ?? DEFAULT_BENCHMARK_ISIN;
    if (isin !== DEFAULT_BENCHMARK_ISIN) {
      const etf = await this.etfRepository.findByIsin(isin);
      if (etf) return { isin: etf.isin, ticker: etf.ticker };
    }
    return { isin: DEFAULT_BENCHMARK_ISIN, ticker: DEFAULT_BENCHMARK_TICKER };
  }

  async getSeries(userId: string, period: PerformancePeriod): Promise<PerformanceSeriesDto> {
    const { labels, portfolio, invested, days, isLong } = await this.buildValuation(userId, period);

    const bench = await this.resolveBenchmark(userId);
    const benchmarkHistory = await this.priceService.getHistorical(
      bench.isin, bench.ticker, days, isLong ? '1wk' : '1d',
    );

    const benchmark  = this.buildBenchmark(labels, portfolio, benchmarkHistory);
    const drawdowns  = this.buildDrawdowns(labels, portfolio);
    const annualized = computeAnnualized(portfolio, days);

    return {
      period,
      count: labels.length,
      labels,
      portfolio,
      benchmark,
      invested,
      drawdowns,
      annualized,
    };
  }

  /**
   * One return figure per selectable period, all computed with the same
   * valuation replay as `getSeries` — the multi-period table therefore always
   * agrees with the chart for the active tab. Price histories are shared via
   * the Redis historical cache, so the parallel walks stay cheap.
   */
  async getPeriodReturns(userId: string): Promise<PeriodReturnDto[]> {
    return Promise.all(
      TABLE_PERIODS.map(async period => {
        const { portfolio, days } = await this.buildValuation(userId, period);
        return {
          period,
          totalPct: totalReturnPct(portfolio),
          annualizedPct: computeAnnualized(portfolio, days),
        };
      }),
    );
  }

  /**
   * Daily valuation replay shared by the series and metrics endpoints. Walks
   * BUY/SELL transactions onto the date axis and, per label, computes:
   *  - `portfolio`: market value (qty × close)
   *  - `invested`:  cost basis of the current holdings (qty × PRU), so
   *    value − invested reads directly as latent P&L
   *  - `flows`:     net external capital deployed that day (BUY cost − SELL
   *    proceeds), used to make the TWR / volatility figures flow-neutral
   */
  private async buildValuation(userId: string, period: PerformancePeriod): Promise<{
    labels: string[]; portfolio: number[]; invested: number[]; flows: number[]; days: number; isLong: boolean;
  }> {
    const now    = new Date();
    const isLong = LONG_PERIODS.includes(period);

    const [transactions, etfs] = await Promise.all([
      this.transactionRepository.findByUserId(userId),
      this.etfRepository.findAll(),
    ]);

    const buyTxs = transactions.filter(t => t.type === 'BUY' && t.etfIsin);
    const earliestTxDate = buyTxs.length > 0
      ? new Date(Math.min(...buyTxs.map(t => t.date.getTime())))
      : undefined;

    const start  = computeStart(period, now, earliestTxDate);
    const labels = enumerateDates(start, now, isLong);
    const days   = period === 'MAX'
      ? Math.ceil((now.getTime() - (earliestTxDate?.getTime() ?? now.getTime())) / 86400000) + 1
      : Math.max(30, PERIOD_DAYS[period]);

    const sortedTxs = transactions
      .filter((t): t is Transaction & { etfIsin: string } => t.etfIsin !== null)
      .filter(t => t.type === 'BUY' || t.type === 'SELL')
      .sort((a, b) => a.date.getTime() - b.date.getTime());

    const heldIsins = new Set(sortedTxs.map(t => t.etfIsin));
    const etfByIsin = new Map(etfs.map(e => [e.isin, e]));

    const closesByIsin = await this.loadCloses(heldIsins, etfByIsin, days);

    const qtyByIsin     = new Map<string, number>();
    const buyQtyByIsin  = new Map<string, number>();
    const buyCostByIsin = new Map<string, number>();
    const closeAt = new Map<string, (label: string) => number | undefined>();
    for (const [isin, history] of closesByIsin) closeAt.set(isin, closeWalker(history));
    const portfolio: number[] = [];
    const invested:  number[] = [];
    const flows:     number[] = [];
    let txCursor = 0;

    for (const label of labels) {
      let dayFlow = 0;
      while (txCursor < sortedTxs.length && isoDate(sortedTxs[txCursor].date) <= label) {
        const transaction    = sortedTxs[txCursor];
        const sign  = transaction.type === 'BUY' ? 1 : -1;
        const price = transaction.price ?? 0;
        const costs = (transaction.fees ?? 0) + (transaction.taxes ?? 0);
        // BUY raises cost by fees/taxes; SELL lowers proceeds by them.
        const gross = transaction.quantity * price + (transaction.type === 'BUY' ? costs : -costs);
        qtyByIsin.set(transaction.etfIsin, (qtyByIsin.get(transaction.etfIsin) ?? 0) + sign * transaction.quantity);
        if (sign > 0) {
          buyQtyByIsin.set(transaction.etfIsin, (buyQtyByIsin.get(transaction.etfIsin) ?? 0) + transaction.quantity);
          buyCostByIsin.set(transaction.etfIsin, (buyCostByIsin.get(transaction.etfIsin) ?? 0) + gross);
        }
        dayFlow += sign * gross; // BUY deploys capital, SELL returns it
        txCursor++;
      }

      let value = 0;
      let cost  = 0;
      for (const [isin, qty] of qtyByIsin) {
        if (qty <= 0) continue;
        const close = closeAt.get(isin)?.(label);
        const buyQty  = buyQtyByIsin.get(isin) ?? 0;
        const buyCost = buyCostByIsin.get(isin) ?? 0;
        const unitCost = buyQty > 0 ? buyCost / buyQty : undefined;
        // Sans cours (support non coté, Yahoo muet), la position vaut son prix de revient.
        const price = close ?? unitCost;
        if (price !== undefined) value += qty * price;
        if (unitCost !== undefined) cost += qty * unitCost;
      }
      portfolio.push(Number(value.toFixed(2)));
      invested.push(Number(cost.toFixed(2)));
      flows.push(Number(dayFlow.toFixed(2)));
    }

    return { labels, portfolio, invested, flows, days, isLong };
  }

  /**
   * Risk + flow-neutral return metrics over the window. TWR chains *pure
   * market* daily returns (`V_t / V_{t-1} − 1`) and deliberately drops:
   *  - contribution days (`flows[i] !== 0`): a buy/sell mixes cash movement
   *    with market move and the two cannot be cleanly separated when prices
   *    are end-of-day and forward-filled.
   *  - implausible single-day jumps (> 25 %): on sparse / non-trading-day
   *    data a new position's first valuation lands a day after its buy,
   *    producing a catch-up spike that is a data artifact, not performance.
   * What remains is genuine market movement. Volatility / Sharpe / Sortino
   * annualize those returns (252 trading days, or 52 weeks for long periods).
   * Risk-free = 0.
   */
  async getMetrics(userId: string, period: PerformancePeriod): Promise<PerformanceMetricsDto> {
    const { labels, portfolio, flows, isLong } = await this.buildValuation(userId, period);

    const MAX_DAILY_MOVE = 0.25;
    const returns: number[] = [];
    for (let i = 1; i < portfolio.length; i++) {
      if (flows[i] !== 0) continue;                       // contribution day — skip
      const prev = portfolio[i - 1];
      if (prev <= 0 || portfolio[i] <= 0) continue;       // cold / fully-exited day
      const r = portfolio[i] / prev - 1;
      if (Number.isFinite(r) && Math.abs(r) <= MAX_DAILY_MOVE) returns.push(r);
    }

    if (returns.length < 5) {
      return { period, twr: null, volatility: null, sharpe: null, sortino: null, maxDrawdownPct: null };
    }

    const ppy  = isLong ? 52 : 252;
    const n    = returns.length;
    const mean = returns.reduce((a, b) => a + b, 0) / n;
    const variance = returns.reduce((a, r) => a + (r - mean) ** 2, 0) / (n - 1);
    const std  = Math.sqrt(variance);
    const downsideDev = Math.sqrt(returns.reduce((a, r) => a + (r < 0 ? r * r : 0), 0) / n);

    const twr = (returns.reduce((a, r) => a * (1 + r), 1) - 1) * 100;
    const annualizedReturn = mean * ppy;
    const annualizedVol    = std * Math.sqrt(ppy);
    const annualizedDownside = downsideDev * Math.sqrt(ppy);

    const drawdowns = this.buildDrawdowns(labels, portfolio);
    const round = (x: number) => Number(x.toFixed(2));

    return {
      period,
      twr: round(twr),
      volatility: round(annualizedVol * 100),
      sharpe:  annualizedVol > 0      ? round(annualizedReturn / annualizedVol)      : null,
      sortino: annualizedDownside > 0 ? round(annualizedReturn / annualizedDownside) : null,
      maxDrawdownPct: drawdowns.length > 0 ? drawdowns[0].pct : 0,
    };
  }

  /**
   * Walk the portfolio series, identify every peak-to-trough drawdown, and
   * return the top 3 by absolute depth.
   *
   * A drawdown is opened when the curve dips below the running max, the
   * trough is the lowest point reached while still below that max, and it
   * closes either when a new value matches/exceeds the previous max
   * (recovery) or when the window ends (open drawdown — `recoveryDate` /
   * `recoveryDays` stay `null`).
   *
   * Plateaus inside a drawdown (e.g. weekend carry-forward) do not split
   * the drawdown — the walker only triggers a close on the *recovery* edge.
   */
  private buildDrawdowns(labels: string[], series: number[]): DrawdownDto[] {
    if (series.length < 2) return [];

    // Skip leading zeros (cold portfolio before the first BUY).
    let firstIdx = 0;
    while (firstIdx < series.length && series[firstIdx] === 0) firstIdx++;
    if (firstIdx >= series.length - 1) return [];

    const drawdowns: DrawdownDto[] = [];
    let peakIdx   = firstIdx;
    let peakValue = series[firstIdx];
    let troughIdx = -1;
    let troughValue = peakValue;
    let inDrawdown = false;

    const dayDiff = (aIdx: number, bIdx: number) => bIdx - aIdx;

    for (let i = firstIdx + 1; i < series.length; i++) {
      const v = series[i];
      if (v >= peakValue) {
        // Recovery (or higher high). If we were under water, close the
        // drawdown; otherwise just bump the running peak.
        if (inDrawdown) {
          drawdowns.push({
            peakDate:     labels[peakIdx],
            troughDate:   labels[troughIdx],
            recoveryDate: labels[i],
            pct:          ((troughValue - peakValue) / peakValue) * 100,
            durationDays: dayDiff(peakIdx, troughIdx),
            recoveryDays: dayDiff(troughIdx, i),
          });
          inDrawdown = false;
        }
        peakIdx     = i;
        peakValue   = v;
        troughIdx   = -1;
        troughValue = v;
        continue;
      }

      // Below the running peak.
      if (!inDrawdown) {
        inDrawdown  = true;
        troughIdx   = i;
        troughValue = v;
      } else if (v < troughValue) {
        troughIdx   = i;
        troughValue = v;
      }
    }

    // Flush an open drawdown at the end of the window.
    if (inDrawdown && troughIdx !== -1) {
      drawdowns.push({
        peakDate:     labels[peakIdx],
        troughDate:   labels[troughIdx],
        recoveryDate: null,
        pct:          ((troughValue - peakValue) / peakValue) * 100,
        durationDays: dayDiff(peakIdx, troughIdx),
        recoveryDays: null,
      });
    }

    return drawdowns
      .sort((a, b) => a.pct - b.pct) // most negative first
      .slice(0, 3)
      .map(d => ({ ...d, pct: Number(d.pct.toFixed(2)) }));
  }

  /**
   * Project the MSCI World benchmark on the same `labels` axis and scale it so
   * the curve starts at the same euro value as the portfolio on the first
   * non-zero sample. Returns `null` when Yahoo did not return any close (the
   * controller still serves a valid response — only the benchmark line is
   * dropped on the chart).
   */
  async getEtfStats(userId: string): Promise<EtfStatsDto[]> {
    const bench = await this.resolveBenchmark(userId);
    const [transactions, etfs, benchHistory] = await Promise.all([
      this.transactionRepository.findByUserId(userId),
      this.etfRepository.findAll(),
      this.priceService.getHistorical(bench.isin, bench.ticker, 365),
    ]);

    const heldIsins = new Set(
      transactions.filter(t => t.etfIsin && (t.type === 'BUY' || t.type === 'SELL'))
         .map(t => t.etfIsin as string),
    );
    const etfByIsin = new Map(etfs.map(e => [e.isin, e]));

    const benchReturnMap = new Map(
      benchHistory.slice(1).map((p, i) => [p.date, Math.log(p.close / benchHistory[i].close)]),
    );

    const results: EtfStatsDto[] = [];
    await Promise.allSettled(
      Array.from(heldIsins).map(async isin => {
        const etf = etfByIsin.get(isin);
        if (!etf) return;
        const history = await this.priceService.getHistorical(isin, etf.ticker, 365);
        if (history.length < 10) {
          results.push({ ticker: etf.ticker, name: etf.name, td: null, te: null, return1y: null });
          return;
        }
        const etfReturns = history.slice(1).map((p, i) => Math.log(p.close / history[i].close));
        const return1y = history.length >= 2
          ? (history[history.length - 1].close / history[0].close - 1) * 100
          : null;
        const benchReturn1y = benchHistory.length >= 2
          ? (benchHistory[benchHistory.length - 1].close / benchHistory[0].close - 1) * 100
          : null;
        const td = (return1y !== null && benchReturn1y !== null) ? return1y - benchReturn1y : null;

        const diffs: number[] = [];
        for (const p of history.slice(1)) {
          const er = benchReturnMap.get(p.date);
          const fr = etfReturns[history.slice(1).findIndex(h => h.date === p.date)];
          if (er !== undefined && fr !== undefined) diffs.push(fr - er);
        }
        let te: number | null = null;
        if (diffs.length > 5) {
          const mean  = diffs.reduce((a, b) => a + b, 0) / diffs.length;
          const variance = diffs.reduce((a, d) => a + (d - mean) ** 2, 0) / (diffs.length - 1);
          te = Math.sqrt(variance * 252) * 100;
        }
        results.push({ ticker: etf.ticker, name: etf.name, td, te, return1y });
      }),
    );
    return results.sort((a, b) => a.ticker.localeCompare(b.ticker));
  }

  /**
   * Tout ce qui est détenu, une ligne par support et par compte, avec son gain sur la
   * période. Les regroupements (par type, par compte, total) sont la somme des lignes :
   * aucun écran ne peut donc afficher un total différent d'un autre.
   */
  async getOverview(userId: string, period: PerformancePeriod): Promise<WealthOverviewDto> {
    const now = new Date();
    const [envelopes, transactions, etfs] = await Promise.all([
      this.envelopeRepository.findByUserId(userId),
      this.transactionRepository.findByUserId(userId),
      this.etfRepository.findAll(),
    ]);

    const allDates     = transactions.map(t => t.date.getTime());
    const earliestDate = allDates.length > 0 ? new Date(Math.min(...allDates)) : undefined;
    const start        = computeStart(period, now, earliestDate);
    const days         = Math.max(30, Math.ceil((now.getTime() - start.getTime()) / 86_400_000));

    const etfByIsin = new Map(etfs.map(e => [e.isin, e]));
    const held = new Set(transactions.flatMap(t => (t.etfIsin && (t.type === 'BUY' || t.type === 'SELL') ? [t.etfIsin] : [])));
    const recent = recentlyHeld(transactions, now);
    const axis   = await this.timeAxis(period, start, now, etfs.filter(etf => recent.has(etf.isin)));
    const { labels } = axis;
    const closesByIsin = await this.loadCloses(held, etfByIsin, days, axis);

    const valuationDates = new Map(await Promise.all(Array.from(held, async isin =>
      [isin, (await this.priceService.getValuations(isin)).map(valuation => valuation.date)] as const)));

    const lines = envelopes.flatMap(envelope => this.overviewLinesOf(
      envelope, transactions.filter(t => t.envelopeId === envelope.id), labels, etfByIsin, closesByIsin, valuationDates));
    return { period, labels, lines };
  }

  /**
   * Le gain des titres face au même argent placé, aux mêmes dates, dans l'indice choisi.
   * Chaque achat achète des parts d'indice, chaque vente en rend : un gros versement tardif
   * pèse autant des deux côtés, ce qu'un pourcentage comparé à l'indice ne permet pas.
   */
  async getMarketComparison(userId: string, period: PerformancePeriod): Promise<MarketComparisonDto> {
    const { labels, lines } = await this.getOverview(userId, period);
    const securities = lines.filter(line => line.isin !== null && MARKET_ASSET_TYPES.has(line.assetType));
    const gain = labels.map((_, i) =>
      Number(securities.reduce((sum, line) => sum + (line.series[i] ?? 0), 0).toFixed(2)));

    const placed = labels.map((_, i) => securities.reduce((sum, line) => sum + (line.capital[i] ?? 0), 0));

    const { name, benchmarkGain } = await this.benchmarkGainOf(userId, period, labels, placed);
    return { period, labels, gain, benchmarkGain, benchmarkName: name };
  }

  /** L'indice préféré, ou le MSCI World quand il est trop récent pour couvrir la période. */
  private async benchmarkGainOf(
    userId: string, period: PerformancePeriod, labels: string[], placed: number[],
  ): Promise<{ name: string; benchmarkGain: number[] | null }> {
    const preferences = await this.preferencesRepository.findByUserId(userId);
    const preferred   = preferences?.benchmarkIsin ? await this.etfRepository.findByIsin(preferences.benchmarkIsin) : null;
    const candidates  = [
      ...(preferred ? [{ isin: preferred.isin, ticker: preferred.ticker, name: preferred.index || preferred.name }] : []),
      { isin: DEFAULT_BENCHMARK_ISIN, ticker: DEFAULT_BENCHMARK_TICKER, name: DEFAULT_BENCHMARK_NAME },
    ];
    const now  = new Date();
    const days = Math.max(30, Math.ceil((now.getTime() - new Date(labels[0]).getTime()) / 86_400_000));

    for (const { isin, ticker, name } of candidates) {
      const intradayByIsin = await this.intradayCloses(period, now, [{ isin, ticker }]);
      const closes  = await this.closesOf({ isin, ticker }, days, { labels, intradayByIsin });
      const closeAt = closeWalker(closes);

      let units = 0;
      let contributed = 0;
      let covered = true;
      const benchmarkGain = labels.map((label, i) => {
        const close = closeAt(label);
        const money = placed[i] - (placed[i - 1] ?? 0);
        if (!close) {
          // Sans cours d'indice, l'argent placé ce jour-là n'a pas d'équivalent.
          if (Math.abs(money) >= 0.01) covered = false;
          return 0;
        }
        units += money / close;
        contributed += money;
        return Number((units * close - contributed).toFixed(2));
      });
      if (covered && closes.size > 0) return { name, benchmarkGain };
    }
    return { name: candidates[0].name, benchmarkGain: null };
  }

  private overviewLinesOf(
    envelope: Envelope,
    transactions: Transaction[],
    labels: string[],
    etfByIsin: Map<string, Etf>,
    closesByIsin: Map<string, Map<string, number>>,
    valuationDates: Map<string, string[]>,
  ): WealthLineDto[] {
    const hasBuy = transactions.some(t => t.type === 'BUY' && t.etfIsin);
    const isLifeInsurance = envelope.glyph === 'av';

    if (!hasBuy) {
      const operated = isLifeInsurance || envelope.glyph === 'livret';
      if (operated && transactions.length > 0 && !(envelope.value > 0)) {
        const { base, flows } = isLifeInsurance
          ? this.buildFondsEurosLine(labels, transactions)
          : { base: this.buildEnvelopeFlowSeries(labels, transactions), flows: this.buildEnvelopeFlowDeltas(labels, transactions) };
        return [measuredLine(envelope.id, assetTypeOfEnvelope(envelope.glyph), envelope.label, base, flows)];
      }
      // Remonter les opérations depuis la valeur saisie doit retomber sur un solde possible :
      // sinon l'une des deux est incomplète, et l'écart n'est pas une perte.
      const opening = envelope.value - transactions
        .filter(t => isoDate(t.date) > labels[0])
        .reduce((sum, t) => sum + signedBalanceMove(t), 0);
      const measurable = envelope.glyph === 'livret' || (isLifeInsurance && transactions.length > 0);
      if (measurable && opening >= 0) {
        const base  = this.buildDeclaredBalanceSeries(labels, envelope.value, transactions);
        const flows = this.buildEnvelopeFlowDeltas(labels, transactions);
        return [measuredLine(envelope.id, assetTypeOfEnvelope(envelope.glyph), envelope.label, base, flows)];
      }
      // Valeur saisie à la main : elle compte dans le total, sans gain inventé.
      return [{
        id: `${envelope.id}:declared`, envelopeId: envelope.id, isin: null, label: envelope.label,
        assetType: assetTypeOfEnvelope(envelope.glyph), value: envelope.value,
        openingValue: opening >= 0 ? opening : envelope.value, gain: null, capital: [], unrealisedGain: null, series: [],
      }];
    }

    const lines: WealthLineDto[] = [];
    const isins = new Set(transactions.flatMap(t => (t.etfIsin && (t.type === 'BUY' || t.type === 'SELL') ? [t.etfIsin] : [])));
    for (const isin of isins) {
      const trades = transactions.filter(t => t.etfIsin === isin && (t.type === 'BUY' || t.type === 'SELL'));
      const base   = this.buildEnvelopeEtfValueSeries(labels, trades, closesByIsin);
      // Jamais détenu pendant la période : rien à montrer.
      if (!base.some(v => v > 0)) continue;
      const etf    = etfByIsin.get(isin);
      const income = incomeSeries(labels, transactions.filter(t => t.type === 'DIVIDEND' && t.etfIsin === isin));
      const line   = measuredLine(envelope.id, etf ? assetTypeOf(etf) : 'stocks', etf?.name ?? isin, base, this.buildEnvelopeInvestFlowDeltas(labels, trades), income);
      const identity = { id: `${envelope.id}:${isin}`, isin };
      // Sans aucun cours, la part vaut son prix d'achat : ce n'est pas une plus-value nulle, c'est une inconnue.
      if (!closesByIsin.get(isin)?.size && quantityOf(trades) > 1e-6) {
        lines.push({ ...line, ...identity, gain: null, capital: [], series: [], unrealisedGain: null });
        continue;
      }
      const priceDates = stalePriceDates(labels, trades, valuationDates.get(isin) ?? []);
      lines.push({
        ...line, ...identity, unrealisedGain: Number((line.value - this.costBasisOf(trades)).toFixed(2)),
        ...(priceDates && { priceDates }),
      });
    }

    // Une assurance vie n'a pas de poche d'espèces : le reste est son fonds euros (ADR 006).
    if (isLifeInsurance) {
      const { base, flows } = this.buildFondsEurosLine(labels, transactions);
      if (base.some(v => v > 0)) lines.push(measuredLine(envelope.id, 'euro-fund', 'Fonds euros', base, flows));
      return lines;
    }

    const cash = Math.max(0, cashBalanceOf(transactions));
    const interest = incomeSeries(labels, transactions.filter(t => t.type === 'INTEREST' || (t.type === 'DIVIDEND' && !t.etfIsin)));
    const earned = interest[interest.length - 1] ?? 0;
    const openingCash = Math.max(0, cashBalanceOf(transactions.filter(t => isoDate(t.date) <= labels[0])));
    // Des espèces dépensées depuis l'ouverture restent une ligne : sinon le total de départ serait trop bas.
    if (cash >= 0.01 || openingCash >= 0.01 || earned > 0) {
      lines.push({
        id: `${envelope.id}:cash`, envelopeId: envelope.id, isin: null, label: 'Espèces', assetType: 'cash',
        value: Number(cash.toFixed(2)), openingValue: Number(openingCash.toFixed(2)), gain: earned, capital: [], unrealisedGain: null, series: interest,
      });
    }
    return lines;
  }

  /**
   * Market variation over `period` for every held position (aggregated across
   * envelopes) on the financial scope. A purchase is a contribution, not a
   * gain: positions are valued qty × close on a clean base and run through the
   * same flow-neutral `periodReturn` as the wealth series, so the figures
   * reconcile with `getWealthSeries`.
   */
  async getPeriodVariation(userId: string, period: PerformancePeriod): Promise<PeriodVariationDto> {
    const now    = new Date();
    const isLong = LONG_PERIODS.includes(period);

    const [envelopes, transactions, etfs] = await Promise.all([
      this.envelopeRepository.findByUserId(userId),
      this.transactionRepository.findByUserId(userId),
      this.etfRepository.findAll(),
    ]);

    const allDates     = transactions.map(t => t.date.getTime());
    const earliestDate = allDates.length > 0 ? new Date(Math.min(...allDates)) : undefined;
    const labels       = enumerateDates(computeStart(period, now, earliestDate), now, isLong);
    const days         = period === 'MAX'
      ? Math.ceil((now.getTime() - (earliestDate?.getTime() ?? now.getTime())) / 86400000) + 1
      : Math.max(30, PERIOD_DAYS[period]);
    const spanDays     = labels.length >= 2
      ? (new Date(labels[labels.length - 1]).getTime() - new Date(labels[0]).getTime()) / 86_400_000
      : 0;

    const etfByIsin = new Map(etfs.map(e => [e.isin, e]));
    const bourseEnvelopeIds = new Set(
      envelopes.filter(e => glyphToCategory(e.glyph) === 'bourse').map(e => e.id),
    );
    const tradesByIsin = new Map<string, Transaction[]>();
    for (const transaction of transactions) {
      if (!transaction.etfIsin || !bourseEnvelopeIds.has(transaction.envelopeId)) continue;
      if (transaction.type !== 'BUY' && transaction.type !== 'SELL') continue;
      const list = tradesByIsin.get(transaction.etfIsin) ?? [];
      list.push(transaction);
      tradesByIsin.set(transaction.etfIsin, list);
    }

    const closesByIsin = await this.loadCloses(tradesByIsin.keys(), etfByIsin, days);

    const positions: PositionVariationDto[] = [];
    const positionsBase  = new Array<number>(labels.length).fill(0);
    const positionsFlows = new Array<number>(labels.length).fill(0);
    let positionsCost = 0;
    for (const [isin, trades] of tradesByIsin) {
      const base  = this.buildEnvelopeEtfValueSeries(labels, trades, closesByIsin);
      // Never held inside the window (e.g. sold long before it): nothing to show.
      if (!base.some(v => v > 0)) continue;
      const flows = this.buildEnvelopeInvestFlowDeltas(labels, trades);
      const label = etfByIsin.get(isin)?.name ?? isin;

      // Same figures per envelope holding it, in the user's envelope order.
      const byEnvelope: VariationRowDto[] = [];
      for (const envelope of envelopes) {
        const held = trades.filter(t => t.envelopeId === envelope.id);
        if (held.length === 0) continue;
        const envelopeBase = this.buildEnvelopeEtfValueSeries(labels, held, closesByIsin);
        if (!envelopeBase.some(v => v > 0)) continue;
        byEnvelope.push({
          id: envelope.id,
          label: envelope.label,
          ...this.variationOf(envelopeBase, this.buildEnvelopeInvestFlowDeltas(labels, held), this.costBasisOf(held), spanDays),
        });
      }

      const cost = this.costBasisOf(trades);
      const figures = this.variationOf(base, flows, cost, spanDays);
      positions.push({ id: isin, label, ...figures, byEnvelope, series: positionSeries(base, flows, figures.variation ?? 0) });
      positionsCost += cost;
      for (let i = 0; i < labels.length; i++) {
        positionsBase[i]  = Number((positionsBase[i]  + base[i]).toFixed(2));
        positionsFlows[i] = Number((positionsFlows[i] + flows[i]).toFixed(2));
      }
    }

    // Envelope rows + total. Boursier envelopes use the clean ETF-value base,
    // livrets their balance (deposits/withdrawals are the contributions, so
    // what remains is the interest). Totals are summed series, so rows and total
    // always reconcile.
    const rows: VariationRowDto[] = [];
    const totalBase  = new Array<number>(labels.length).fill(0);
    const totalFlows = new Array<number>(labels.length).fill(0);
    let totalCost = 0;
    let declaredValue = 0;
    let declaredCost  = 0;
    for (const envelope of envelopes) {
      const envTransactions = transactions.filter(t => t.envelopeId === envelope.id);
      const line = this.financialLineOf(envelope, envTransactions, labels, closesByIsin);
      if (!line) continue;
      if (!line.computable) {
        rows.push({ id: envelope.id, label: envelope.label, ...this.declaredVariationOf(envelope.value, line.cost) });
        declaredValue += envelope.value;
        declaredCost  += line.cost;
        continue;
      }
      rows.push({ id: envelope.id, label: envelope.label, ...this.variationOf(line.base, line.flows, line.cost, spanDays) });
      totalCost += line.cost;
      for (let i = 0; i < labels.length; i++) {
        totalBase[i]  = Number((totalBase[i]  + line.base[i]).toFixed(2));
        totalFlows[i] = Number((totalFlows[i] + line.flows[i]).toFixed(2));
      }
    }

    // Declared values join the wealth and its PV latente, never the variation.
    const market = this.variationOf(totalBase, totalFlows, totalCost, spanDays);
    const totalValue = Number((market.value + declaredValue).toFixed(2));
    const totalPnl   = Number((totalValue - totalCost - declaredCost).toFixed(2));
    const totalBasis = totalCost + declaredCost;

    return {
      period,
      total: {
        ...market,
        value:  totalValue,
        pnl:    totalPnl,
        pnlPct: totalBasis >= 100 ? Number(((totalPnl / totalBasis) * 100).toFixed(2)) : null,
      },
      positionsTotal: this.variationOf(positionsBase, positionsFlows, positionsCost, spanDays),
      positions,
      envelopes: rows,
    };
  }

  /** Cost basis of the shares still held: average buy cost (fees included) × remaining quantity. */
  private costBasisOf(transactions: Transaction[]): number {
    const qty      = new Map<string, number>();
    const buyQty   = new Map<string, number>();
    const buyCost  = new Map<string, number>();
    for (const t of transactions) {
      if (!t.etfIsin) continue;
      if (t.type === 'BUY') {
        qty.set(t.etfIsin,     (qty.get(t.etfIsin) ?? 0) + t.quantity);
        buyQty.set(t.etfIsin,  (buyQty.get(t.etfIsin) ?? 0) + t.quantity);
        buyCost.set(t.etfIsin, (buyCost.get(t.etfIsin) ?? 0) + t.quantity * (t.price ?? 0) + (t.fees ?? 0) + (t.taxes ?? 0));
      } else if (t.type === 'SELL') {
        qty.set(t.etfIsin, (qty.get(t.etfIsin) ?? 0) - t.quantity);
      }
    }
    let cost = 0;
    for (const [isin, held] of qty) {
      const bought = buyQty.get(isin) ?? 0;
      if (held > 1e-6 && bought > 0) cost += held * ((buyCost.get(isin) ?? 0) / bought);
    }
    return cost;
  }

  /**
   * One envelope on the financial scope (securities + livrets), or `null` when
   * it is outside it. Mirrors `EnvelopeService`: an envelope that never bought
   * an ETF is valued at the figure the user declared (AV units, PEE, a livret
   * entered with its balance). A livret's declared balance anchors its history
   * — earlier points subtract the operations logged since — so its interest is
   * still the variation. Any other declared envelope has no history at all: it
   * counts at its value but is `computable: false`, kept out of every return.
   */
  private financialLineOf(
    envelope: { glyph: string; value: number; invested: number },
    transactions: Transaction[],
    labels: string[],
    closesByIsin: Map<string, Map<string, number>>,
  ): { base: number[]; flows: number[]; cost: number; computable: boolean } | null {
    const category = glyphToCategory(envelope.glyph);
    if (category !== 'bourse' && category !== 'livret') return null;
    const hasBuy = transactions.some(t => t.type === 'BUY');

    // AV en fonds euros seul : sans achat ni valeur déclarée, ses mouvements sont
    // la seule source de sa valeur (ADR 006).
    const cashFunded = envelope.glyph === 'av' && !hasBuy && !(envelope.value > 0) && transactions.length > 0;

    if (category === 'bourse') {
      if (hasBuy || cashFunded) {
        const etfBase  = this.buildEnvelopeEtfValueSeries(labels, transactions, closesByIsin);
        const etfFlows = this.buildEnvelopeInvestFlowDeltas(labels, transactions);
        const etfCost  = this.costBasisOf(transactions);
        // An AV has no cash pocket: what is not in ETFs sits in the fonds euros (ADR 006).
        if (envelope.glyph !== 'av') return { base: etfBase, flows: etfFlows, cost: etfCost, computable: true };
        const fondsEuros = this.buildFondsEurosLine(labels, transactions);
        return {
          base:  etfBase.map((value, i) => Number((value + fondsEuros.base[i]).toFixed(2))),
          flows: etfFlows.map((flow, i) => Number((flow + fondsEuros.flows[i]).toFixed(2))),
          cost:  etfCost + fondsEuros.cost,
          computable: true,
        };
      }
      return { base: new Array<number>(labels.length).fill(envelope.value), flows: new Array<number>(labels.length).fill(0), cost: envelope.invested, computable: false };
    }

    const declared = !hasBuy && envelope.value > 0;
    return {
      base:  declared ? this.buildDeclaredBalanceSeries(labels, envelope.value, transactions) : this.buildEnvelopeFlowSeries(labels, transactions),
      flows: this.buildEnvelopeFlowDeltas(labels, transactions),
      cost:  declared
        ? envelope.invested
        : transactions.reduce((sum, t) => sum + (t.type === 'DEPOSIT' ? t.amount : t.type === 'WITHDRAWAL' ? -t.amount : 0), 0),
      computable: true,
    };
  }

  /**
   * Cash of an AV with ETF purchases, read as its fonds euros: deposits − buys −
   * withdrawals + sells + interest, floored at 0. Its contributions are the
   * cash movements that are not income, so what remains over a period is the
   * interest (and dividends) credited — a deposit or a buy never moves it.
   */
  private buildFondsEurosLine(labels: string[], transactions: Transaction[]): { base: number[]; flows: number[]; cost: number } {
    const sorted = transactions.slice().sort((a, b) => a.date.getTime() - b.date.getTime());
    const base: number[]   = [];
    const income: number[] = [];
    let cash = 0;
    let cursor = 0;
    let incomeTotal = 0;
    for (const label of labels) {
      let bucketIncome = 0;
      while (cursor < sorted.length && isoDate(sorted[cursor].date) <= label) {
        const t     = sorted[cursor];
        const costs = (t.fees ?? 0) + (t.taxes ?? 0);
        switch (t.type) {
          case 'DEPOSIT':    cash += t.amount; break;
          case 'WITHDRAWAL': cash -= t.amount; break;
          case 'BUY':        if (t.etfIsin) cash -= t.quantity * (t.price ?? 0) + costs; break;
          case 'SELL':       if (t.etfIsin) cash += t.quantity * (t.price ?? 0) - costs; break;
          case 'INTEREST':
          case 'DIVIDEND':   cash += t.amount; bucketIncome += t.amount; incomeTotal += t.amount; break;
        }
        cursor++;
      }
      base.push(Number(Math.max(0, cash).toFixed(2)));
      income.push(bucketIncome);
    }
    // Contribution of a bucket = change of the balance that is not income.
    const flows = base.map((value, i) => (i === 0 ? 0 : Number((value - base[i - 1] - income[i]).toFixed(2))));
    const last = base[base.length - 1] ?? 0;
    return { base, flows, cost: Math.max(0, Number((last - incomeTotal).toFixed(2))) };
  }

  /** A declared value has no history: its PV latente is known, its period variation is not. */
  private declaredVariationOf(value: number, cost: number): VariationDto {
    const pnl = Number((value - cost).toFixed(2));
    return { value, pnl, pnlPct: cost >= MIN_POSITION_CAPITAL ? Number(((pnl / cost) * 100).toFixed(2)) : null, variation: null, variationPct: null, capitalBase: null };
  }

  /** One variation line from a clean value series, its contribution series and its cost basis. */
  private variationOf(base: number[], flows: number[], cost: number, spanDays: number): VariationDto {
    const value = base[base.length - 1] ?? 0;
    const pnl   = Number((value - cost).toFixed(2));
    const { eur, investedReturnPct } = periodReturn(base, flows, spanDays, MIN_POSITION_CAPITAL);
    return {
      value,
      pnl,
      pnlPct: cost >= MIN_POSITION_CAPITAL ? Number(((pnl / cost) * 100).toFixed(2)) : null,
      variation: eur,
      variationPct: investedReturnPct,
      capitalBase: capitalBaseOf(base, flows),
    };
  }

  async getWealthSeries(userId: string, period: PerformancePeriod): Promise<WealthSeriesDto> {
    const now    = new Date();
    const isLong = LONG_PERIODS.includes(period);

    const [envelopes, transactions, etfs] = await Promise.all([
      this.envelopeRepository.findByUserId(userId),
      this.transactionRepository.findByUserId(userId),
      this.etfRepository.findAll(),
    ]);

    const allDates      = transactions.map(t => t.date.getTime());
    const earliestDate  = allDates.length > 0 ? new Date(Math.min(...allDates)) : undefined;
    const start         = computeStart(period, now, earliestDate);
    const labels        = enumerateDates(start, now, isLong);
    const days          = period === 'MAX'
      ? Math.ceil((now.getTime() - (earliestDate?.getTime() ?? now.getTime())) / 86400000) + 1
      : Math.max(30, PERIOD_DAYS[period]);

    // Fetch price history once for all held ISINs (shared across bourse envelopes).
    const heldIsins = new Set(
      transactions.filter((t): t is Transaction & { etfIsin: string } => t.etfIsin !== null && (t.type === 'BUY' || t.type === 'SELL'))
         .map(t => t.etfIsin),
    );
    const etfByIsin = new Map(etfs.map(e => [e.isin, e]));
    const closesByIsin = await this.loadCloses(heldIsins, etfByIsin, days);

    const txsByEnvelope = new Map<string, Transaction[]>();
    for (const transaction of transactions) {
      const list = txsByEnvelope.get(transaction.envelopeId) ?? [];
      list.push(transaction);
      txsByEnvelope.set(transaction.envelopeId, list);
    }

    const byCategoryArrays      = new Map<WealthCategory, number[]>();
    const flowsByCategoryArrays = new Map<WealthCategory, number[]>();
    const byEnvelope: Record<string, number[]> = {};
    const returnInputsByEnvelope = new Map<string, { base: number[]; flow: number[] }>();
    const total = new Array<number>(labels.length).fill(0);
    const flows = new Array<number>(labels.length).fill(0);

    // Parallel "clean" series, used only to compute returns. The base is the
    // value of invested capital — ETF market value for boursier (never the
    // cash-inclusive chart series, which goes negative on unfunded buys), the
    // balance for everything else. Its flows are the money put into that
    // capital: buys/sells for boursier, deposits/withdrawals elsewhere.
    const returnBaseByCat = new Map<WealthCategory, number[]>();
    const returnFlowByCat = new Map<WealthCategory, number[]>();
    const returnBaseAll = new Array<number>(labels.length).fill(0);
    const returnFlowAll = new Array<number>(labels.length).fill(0);
    // Financial scope (securities + livrets), built by `financialLineOf` exactly
    // like the period variation, so the headline matches its total.
    const financialBase = new Array<number>(labels.length).fill(0);
    const financialFlow = new Array<number>(labels.length).fill(0);
    // Declared values without history: shown on the curve, kept out of the return.
    const financialDeclared = new Array<number>(labels.length).fill(0);

    const addInto = (map: Map<WealthCategory, number[]>, cat: WealthCategory, src: number[]) => {
      const acc = map.get(cat) ?? new Array<number>(labels.length).fill(0);
      for (let i = 0; i < labels.length; i++) acc[i] = Number((acc[i] + src[i]).toFixed(2));
      map.set(cat, acc);
    };

    for (const envelope of envelopes) {
      const category = glyphToCategory(envelope.glyph);
      const envTxs   = (txsByEnvelope.get(envelope.id) ?? [])
        .slice()
        .sort((a, b) => a.date.getTime() - b.date.getTime());
      const isBourse = category === 'bourse';

      // Chart series: cash-inclusive value (boursier) / running balance (rest).
      const chartValue = isBourse
        ? this.buildEnvelopeBoursSeries(labels, envTxs, closesByIsin)
        : this.buildEnvelopeFlowSeries(labels, envTxs);
      // Chart flows: external patrimoine movements (DEPOSIT − WITHDRAWAL).
      const chartFlow = this.buildEnvelopeFlowDeltas(labels, envTxs);

      // Return base/flows: boursier uses ETF market value + buy/sell capital;
      // every other category reuses its balance series and deposit flows.
      const returnBase = isBourse ? this.buildEnvelopeEtfValueSeries(labels, envTxs, closesByIsin) : chartValue;
      const returnFlow = isBourse ? this.buildEnvelopeInvestFlowDeltas(labels, envTxs)             : chartFlow;

      byEnvelope[envelope.id] = chartValue;
      returnInputsByEnvelope.set(envelope.id, { base: returnBase, flow: returnFlow });

      addInto(byCategoryArrays, category, chartValue);
      addInto(flowsByCategoryArrays, category, chartFlow);
      addInto(returnBaseByCat, category, returnBase);
      addInto(returnFlowByCat, category, returnFlow);
      const financialLine = this.financialLineOf(envelope, envTxs, labels, closesByIsin);
      for (let i = 0; i < labels.length; i++) {
        if (financialLine?.computable) {
          financialBase[i] = Number((financialBase[i] + financialLine.base[i]).toFixed(2));
          financialFlow[i] = Number((financialFlow[i] + financialLine.flows[i]).toFixed(2));
        } else if (financialLine) {
          financialDeclared[i] = Number((financialDeclared[i] + financialLine.base[i]).toFixed(2));
        }
        total[i]         = Number((total[i]         + chartValue[i]).toFixed(2));
        flows[i]         = Number((flows[i]         + chartFlow[i]).toFixed(2));
        returnBaseAll[i] = Number((returnBaseAll[i] + returnBase[i]).toFixed(2));
        returnFlowAll[i] = Number((returnFlowAll[i] + returnFlow[i]).toFixed(2));
      }
    }

    const byCategory:      Partial<Record<WealthCategory, number[]>> = {};
    const flowsByCategory: Partial<Record<WealthCategory, number[]>> = {};
    for (const [cat, series] of byCategoryArrays)      byCategory[cat]      = series;
    for (const [cat, series] of flowsByCategoryArrays) flowsByCategory[cat] = series;

    const spanDays = labels.length >= 2
      ? (new Date(labels[labels.length - 1]).getTime() - new Date(labels[0]).getTime()) / 86_400_000
      : 0;
    const returns: Partial<Record<WealthReturnKey, WealthReturnDto>> = {
      all:       periodReturn(returnBaseAll, returnFlowAll, spanDays),
      financial: periodReturn(financialBase, financialFlow, spanDays),
    };
    for (const [cat, base] of returnBaseByCat) {
      returns[cat] = periodReturn(base, returnFlowByCat.get(cat) ?? [], spanDays);
    }
    const returnsByEnvelope: Record<string, WealthReturnDto> = {};
    for (const [envelopeId, { base, flow }] of returnInputsByEnvelope) {
      returnsByEnvelope[envelopeId] = periodReturn(base, flow, spanDays);
    }

    if (envelopes.length > 0) {
      await this.captureSnapshot(userId, labels, total, byCategory);
    }

    const financial = financialBase.map((v, i) => Number((v + financialDeclared[i]).toFixed(2)));
    return { period, labels, total, financial, flows, byCategory, flowsByCategory, byEnvelope, returns, returnsByEnvelope };
  }

  /**
   * Freeze today's valuation as an immutable snapshot (PP8). The chart series
   * recomputes history from transactions + whatever prices Yahoo still serves;
   * the snapshot records what the patrimoine was actually worth today, so
   * long-range charts keep an exact trace even after edits or price-source
   * gaps. Piggybacked on the series computation: no extra fetch, idempotent
   * per day, and never allowed to break the chart response.
   */
  private async captureSnapshot(
    userId: string,
    labels: string[],
    total: number[],
    byCategory: Partial<Record<WealthCategory, number[]>>,
  ): Promise<void> {
    // Same convention as enumerateDates: the local calendar day.
    const today = localDay(new Date());
    if (labels.length === 0 || labels[labels.length - 1] !== today) return;
    if (this.snapshotCapturedOn.get(userId) === today) return;
    try {
      const last = labels.length - 1;
      const byCategoryToday: Record<string, number> = {};
      for (const [category, series] of Object.entries(byCategory)) {
        byCategoryToday[category] = series[last];
      }
      await this.wealthSnapshotRepository.upsertForDate({
        userId,
        date: today,
        total: total[last],
        byCategory: byCategoryToday,
      });
      this.snapshotCapturedOn.set(userId, today);
    } catch {
      // Snapshot persistence is best-effort; the chart response must not fail on it.
    }
  }

  /** Stored daily snapshots from `days` ago until today, oldest first. */
  async getWealthSnapshots(userId: string, days: number): Promise<WealthSnapshotDto[]> {
    const from = new Date();
    from.setDate(from.getDate() - days);
    const snapshots = await this.wealthSnapshotRepository.findByUserId(userId, isoDate(from));
    return snapshots.map(s => ({ date: s.date, total: s.total, byCategory: s.byCategory }));
  }

  private buildEnvelopeBoursSeries(
    labels: string[],
    transactions: Transaction[],
    closesByIsin: Map<string, Map<string, number>>,
  ): number[] {
    // Process ALL transaction types so the cash balance is tracked alongside
    // ETF positions. Without this, a BUY with no prior DEPOSIT inflates the
    // series (ETF value rises but the cash outflow is invisible), creating
    // phantom "performance". Including cash means BUY is neutral: ETF +X,
    // cash −X, net 0. Only market price movements and income (DIVIDEND/INTEREST)
    // create real gains.
    const sortedTxs = transactions.slice().sort((a, b) => a.date.getTime() - b.date.getTime());
    const qtyByIsin   = new Map<string, number>();
    const avgBuyPrice = new Map<string, number>(); // valuation fallback when no close exists
    const buyQty      = new Map<string, number>();
    const buyCost     = new Map<string, number>();
    const closeAt = new Map<string, (label: string) => number | undefined>();
    for (const [isin, history] of closesByIsin) closeAt.set(isin, closeWalker(history));
    let cash   = 0;
    let cursor = 0;
    const series: number[] = [];

    for (const label of labels) {
      while (cursor < sortedTxs.length && isoDate(sortedTxs[cursor].date) <= label) {
        const transaction = sortedTxs[cursor];
        const price = transaction.price ?? 0;
        const costs = (transaction.fees ?? 0) + (transaction.taxes ?? 0);
        switch (transaction.type) {
          case 'BUY':
            if (transaction.etfIsin) {
              qtyByIsin.set(transaction.etfIsin, (qtyByIsin.get(transaction.etfIsin) ?? 0) + transaction.quantity);
              cash -= transaction.quantity * price + costs;
              buyQty.set(transaction.etfIsin, (buyQty.get(transaction.etfIsin) ?? 0) + transaction.quantity);
              buyCost.set(transaction.etfIsin, (buyCost.get(transaction.etfIsin) ?? 0) + transaction.quantity * price);
              const bq = buyQty.get(transaction.etfIsin) ?? 0;
              if (bq > 0) avgBuyPrice.set(transaction.etfIsin, (buyCost.get(transaction.etfIsin) ?? 0) / bq);
            }
            break;
          case 'SELL':
            if (transaction.etfIsin) {
              qtyByIsin.set(transaction.etfIsin, (qtyByIsin.get(transaction.etfIsin) ?? 0) - transaction.quantity);
              cash += transaction.quantity * price - costs;
            }
            break;
          case 'DEPOSIT':    cash += transaction.amount; break;
          case 'WITHDRAWAL': cash -= transaction.amount; break;
          case 'DIVIDEND':
          case 'INTEREST':   cash += transaction.amount; break;
        }
        cursor++;
      }

      let etfValue = 0;
      for (const [isin, qty] of qtyByIsin) {
        if (qty <= 0) continue;
        // Latest close at or before this label → average buy price, so a
        // missing price history values the position at cost rather than zero.
        const close = closeAt.get(isin)?.(label) ?? avgBuyPrice.get(isin);
        if (close !== undefined) etfValue += qty * close;
      }
      // Total = market value of ETF positions + cash balance.
      // Cash can be negative (unfunded BUY) but we floor it at 0 so the chart matches the net worth.
      series.push(Number((etfValue + Math.max(0, cash)).toFixed(2)));
    }
    return series;
  }

  private buildEnvelopeFlowSeries(labels: string[], transactions: Transaction[]): number[] {
    const flowTxs = transactions.filter(
      t => t.type === 'DEPOSIT' || t.type === 'WITHDRAWAL' || t.type === 'INTEREST' || t.type === 'DIVIDEND',
    );
    let value  = 0;
    let cursor = 0;
    const series: number[] = [];

    for (const label of labels) {
      while (cursor < flowTxs.length && isoDate(flowTxs[cursor].date) <= label) {
        const transaction = flowTxs[cursor];
        value += transaction.type === 'WITHDRAWAL' ? -transaction.amount : transaction.amount;
        cursor++;
      }
      series.push(Number(Math.max(0, value).toFixed(2)));
    }
    return series;
  }

  /**
   * Balance per label for a livret whose current balance was declared: the
   * declared figure minus every operation logged after that label, so the
   * series ends exactly on the declared value.
   */
  private buildDeclaredBalanceSeries(labels: string[], declared: number, transactions: Transaction[]): number[] {
    return labels.map(label => {
      const after = transactions.reduce((sum, t) => sum + (isoDate(t.date) > label ? signedBalanceMove(t) : 0), 0);
      return Number(Math.max(0, declared - after).toFixed(2));
    });
  }

  /**
   * Per-bucket net external flow (DEPOSIT − WITHDRAWAL) for one envelope,
   * aligned to `labels`. Each flow lands in the first label on/after its date
   * (same cursor logic as the value series, so daily and weekly axes agree).
   * Transactions before the first label fall into bucket 0 (opening capital).
   * Used to neutralise contributions when measuring a period's return.
   */
  private buildEnvelopeFlowDeltas(labels: string[], transactions: Transaction[]): number[] {
    const flowTxs = transactions
      .filter(t => t.type === 'DEPOSIT' || t.type === 'WITHDRAWAL')
      .sort((a, b) => a.date.getTime() - b.date.getTime());
    const deltas = new Array<number>(labels.length).fill(0);
    let cursor = 0;

    for (let i = 0; i < labels.length; i++) {
      let bucket = 0;
      while (cursor < flowTxs.length && isoDate(flowTxs[cursor].date) <= labels[i]) {
        const transaction = flowTxs[cursor];
        bucket += transaction.type === 'WITHDRAWAL' ? -transaction.amount : transaction.amount;
        cursor++;
      }
      deltas[i] = Number(bucket.toFixed(2));
    }
    return deltas;
  }

  /**
   * Market value of a boursier envelope's ETF positions per label (qty × close,
   * last close carried over gaps). Unlike `buildEnvelopeBoursSeries` this holds
   * NO cash, so the series never goes negative on an unfunded buy — the clean
   * base a TWR needs. Buys/sells enter the return as flows, not value jumps.
   */
  private buildEnvelopeEtfValueSeries(
    labels: string[],
    transactions: Transaction[],
    closesByIsin: Map<string, Map<string, number>>,
  ): number[] {
    const sortedTxs = transactions
      .filter((t): t is Transaction & { etfIsin: string } => t.etfIsin !== null && (t.type === 'BUY' || t.type === 'SELL'))
      .sort((a, b) => a.date.getTime() - b.date.getTime());
    const qtyByIsin   = new Map<string, number>();
    const avgBuyPrice = new Map<string, number>(); // valuation fallback when no close exists
    const buyQty      = new Map<string, number>();
    const buyCost     = new Map<string, number>();
    const closeAt = new Map<string, (label: string) => number | undefined>();
    for (const [isin, history] of closesByIsin) closeAt.set(isin, closeWalker(history));
    let cursor = 0;
    const series: number[] = [];

    for (const label of labels) {
      while (cursor < sortedTxs.length && isoDate(sortedTxs[cursor].date) <= label) {
        const transaction   = sortedTxs[cursor];
        const sign = transaction.type === 'BUY' ? 1 : -1;
        qtyByIsin.set(transaction.etfIsin, (qtyByIsin.get(transaction.etfIsin) ?? 0) + sign * transaction.quantity);
        if (transaction.type === 'BUY') {
          buyQty.set(transaction.etfIsin, (buyQty.get(transaction.etfIsin) ?? 0) + transaction.quantity);
          buyCost.set(transaction.etfIsin, (buyCost.get(transaction.etfIsin) ?? 0) + transaction.quantity * (transaction.price ?? 0));
          const bq = buyQty.get(transaction.etfIsin) ?? 0;
          if (bq > 0) avgBuyPrice.set(transaction.etfIsin, (buyCost.get(transaction.etfIsin) ?? 0) / bq);
        }
        cursor++;
      }
      let value = 0;
      for (const [isin, qty] of qtyByIsin) {
        if (qty <= 0) continue;
        // Latest close at or before this label → average buy price. The
        // second fallback is critical: when price history is unavailable
        // (Yahoo down, a weekly range that never cached), valuing at cost
        // yields 0 P&L instead of a catastrophic −100 % (position priced at 0).
        const close = closeAt.get(isin)?.(label) ?? avgBuyPrice.get(isin);
        if (close !== undefined) value += qty * close;
      }
      series.push(Number(value.toFixed(2)));
    }
    return series;
  }

  /**
   * Capital deployed into positions per bucket: BUY adds (cost incl. fees),
   * SELL returns (proceeds net of fees). This is the flow that neutralises a
   * purchase against the ETF-value base, leaving only the market move.
   */
  private buildEnvelopeInvestFlowDeltas(labels: string[], transactions: Transaction[]): number[] {
    const tradeTxs = transactions
      .filter(t => t.etfIsin !== null && (t.type === 'BUY' || t.type === 'SELL'))
      .sort((a, b) => a.date.getTime() - b.date.getTime());
    const deltas = new Array<number>(labels.length).fill(0);
    let cursor = 0;

    for (let i = 0; i < labels.length; i++) {
      let bucket = 0;
      while (cursor < tradeTxs.length && isoDate(tradeTxs[cursor].date) <= labels[i]) {
        const transaction    = tradeTxs[cursor];
        const sign  = transaction.type === 'BUY' ? 1 : -1;
        const price = transaction.price ?? 0;
        const costs = (transaction.fees ?? 0) + (transaction.taxes ?? 0);
        // Les frais alourdissent un achat et réduisent ce qu'une vente rapporte.
        bucket += sign * (transaction.quantity * price) + costs;
        cursor++;
      }
      deltas[i] = Number(bucket.toFixed(2));
    }
    return deltas;
  }

  async getFeesYtd(userId: string): Promise<FeesYtdDto> {
    const now     = new Date();
    const jan1    = new Date(now.getFullYear(), 0, 1);
    const elapsed = (now.getTime() - jan1.getTime()) / (365.25 * 24 * 60 * 60 * 1000);

    const [transactions, etfs] = await Promise.all([
      this.transactionRepository.findByUserId(userId),
      this.etfRepository.findAll(),
    ]);

    const brokerageYtd = transactions
      .filter(t => t.date >= jan1 && (t.type === 'BUY' || t.type === 'SELL'))
      .reduce((a, t) => a + (t.fees ?? 0), 0);

    const etfByIsin = new Map(etfs.map(e => [e.isin, e]));
    const qtyMap    = new Map<string, number>();
    for (const t of transactions) {
      if (!t.etfIsin || (t.type !== 'BUY' && t.type !== 'SELL')) continue;
      qtyMap.set(t.etfIsin, (qtyMap.get(t.etfIsin) ?? 0) + (t.type === 'BUY' ? t.quantity : -t.quantity));
    }

    const byEtf: FeesYtdDto['byEtf'] = [];
    await Promise.allSettled(
      Array.from(qtyMap.entries())
        .filter(([, qty]) => qty > 1e-6)
        .map(async ([isin, qty]) => {
          const etf  = etfByIsin.get(isin);
          if (!etf) return;
          const quote = await this.priceService.getQuote(isin, etf.ticker);
          const price = quote.price ?? 0;
          const value = qty * price;
          // `etf.ter` is expressed in percent points (0.15 = 0.15 %/yr).
          const ter   = etf.ter ?? 0;
          byEtf.push({
            ticker:    etf.ticker,
            name:      etf.name,
            ter,
            value,
            terDragYtd: Number(((ter / 100) * value * elapsed).toFixed(2)),
          });
        }),
    );

    byEtf.sort((a, b) => b.terDragYtd - a.terDragYtd);
    const terDragYtd = byEtf.reduce((a, r) => a + r.terDragYtd, 0);
    return { brokerageYtd, terDragYtd, totalYtd: brokerageYtd + terDragYtd, byEtf };
  }

  private buildBenchmark(
    labels: string[],
    portfolio: number[],
    history: { date: string; close: number }[],
  ): number[] | null {
    if (history.length === 0) return null;

    // Find the first label that has both a non-zero portfolio value AND a
    // benchmark close — that becomes the anchor point.
    const benchMap = new Map(history.map(p => [p.date, p.close]));
    let lastClose: number | undefined;
    const closeByLabel: (number | undefined)[] = labels.map(l => {
      const c = benchMap.get(l) ?? lastClose;
      if (c !== undefined) lastClose = c;
      return c;
    });

    let anchorIndex = -1;
    for (let i = 0; i < labels.length; i++) {
      if (portfolio[i] > 0 && closeByLabel[i] !== undefined) { anchorIndex = i; break; }
    }
    if (anchorIndex === -1) return null;

    const anchorClose     = closeByLabel[anchorIndex] as number;
    const anchorPortfolio = portfolio[anchorIndex];

    return labels.map((_, i) => {
      const close = closeByLabel[i];
      if (close === undefined) return 0;
      return Number(((close / anchorClose) * anchorPortfolio).toFixed(2));
    });
  }
}
