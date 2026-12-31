import { Test } from '@nestjs/testing';
import type { Envelope, Etf, Transaction, TransactionType, UserPreferences } from '@patrimo/api-domain';
import {
  ENVELOPE_REPOSITORY,
  ETF_REPOSITORY,
  TRANSACTION_REPOSITORY,
  USER_PREFERENCES_REPOSITORY,
  WEALTH_SNAPSHOT_REPOSITORY,
} from '@patrimo/infrastructure';
import { PerformanceService } from './performance.service';
import { PriceService } from '../market/price.service';

const BENCHMARK_ISIN = 'FR0010261198';

function etf(overrides: Partial<Etf>): Etf {
  return {
    isin: overrides.isin ?? 'ISIN-ESE',
    ticker: overrides.ticker ?? 'ESE',
    name: overrides.name ?? 'Amundi S&P 500',
    issuer: 'Amundi',
    index: 'S&P 500',
    ter: overrides.ter ?? 0.15,
    currency: overrides.currency ?? 'EUR',
    repli: 'Synthétique',
    distrib: 'Capitalisant',
    pea: true,
    alloc: 'Core',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function env(overrides: Partial<Envelope>): Envelope {
  return {
    id: overrides.id ?? 'env-1',
    userId: 'user-1',
    code: overrides.code ?? 'PEA',
    glyph: overrides.glyph ?? 'pea',
    label: overrides.label ?? 'PEA',
    broker: 'Fortuneo',
    value: 0,
    invested: 0,
    cash: 0,
    openedAt: new Date('2020-01-01'),
    plafond: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function transaction(overrides: Partial<Transaction>): Transaction {
  return {
    id: overrides.id ?? 'transaction-' + Math.random(),
    userId: 'user-1',
    envelopeId: overrides.envelopeId ?? 'env-1',
    etfIsin: overrides.etfIsin ?? 'ISIN-ESE',
    type: overrides.type ?? ('BUY' as TransactionType),
    date: overrides.date ?? new Date('2026-01-01'),
    quantity: overrides.quantity ?? 10,
    price: overrides.price ?? 40,
    fees: overrides.fees ?? 0,
    taxes: overrides.taxes ?? 0,
    transferId: overrides.transferId ?? null,
    amount: overrides.amount ?? 400,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('PerformanceService', () => {
  let service: PerformanceService;
  let transactionRepository: { findByUserId: jest.Mock };
  let etfRepository: { findAll: jest.Mock; findByIsin: jest.Mock };
  let preferencesRepository: { findByUserId: jest.Mock };
  let priceService: { getValuations: jest.Mock; getHistorical: jest.Mock; getIntraday: jest.Mock; getQuote: jest.Mock };
  let envelopeRepository: { findByUserId: jest.Mock };
  let wealthSnapshotRepository: { findByUserId: jest.Mock; findLatestDate: jest.Mock; upsertForDate: jest.Mock };

  beforeEach(async () => {
    transactionRepository = { findByUserId: jest.fn().mockResolvedValue([]) };
    etfRepository = {
      findAll: jest.fn().mockResolvedValue([]),
      findByIsin: jest.fn().mockResolvedValue(null),
    };
    preferencesRepository = { findByUserId: jest.fn().mockResolvedValue(null) };
    priceService = {
      getValuations: jest.fn().mockResolvedValue([]),
      getHistorical: jest.fn().mockResolvedValue([]),
      getIntraday: jest.fn().mockResolvedValue([]),
      getQuote: jest.fn().mockResolvedValue({ price: null }),
    };
    envelopeRepository = { findByUserId: jest.fn().mockResolvedValue([]) };
    wealthSnapshotRepository = {
      findByUserId: jest.fn().mockResolvedValue([]),
      findLatestDate: jest.fn().mockResolvedValue(null),
      upsertForDate: jest.fn().mockResolvedValue(undefined),
    };

    const mod = await Test.createTestingModule({
      providers: [
        PerformanceService,
        { provide: TRANSACTION_REPOSITORY, useValue: transactionRepository },
        { provide: ETF_REPOSITORY, useValue: etfRepository },
        { provide: USER_PREFERENCES_REPOSITORY, useValue: preferencesRepository },
        { provide: ENVELOPE_REPOSITORY, useValue: envelopeRepository },
        { provide: WEALTH_SNAPSHOT_REPOSITORY, useValue: wealthSnapshotRepository },
        { provide: PriceService, useValue: priceService },
      ],
    }).compile();

    service = mod.get(PerformanceService);
  });

  /**
   * The service derives its date axis from `new Date()`, so label strings
   * depend on the day the suite runs. A first call with empty price history
   * returns the exact labels the service will use; tests then key their
   * mocked closes on those labels instead of hardcoding dates.
   */
  async function captureLabels(period: '1M' | '1Y' = '1M'): Promise<string[]> {
    const probe = await service.getSeries('user-1', period);
    priceService.getHistorical.mockClear();
    return probe.labels;
  }

  function mockHistory(byIsin: Record<string, { date: string; close: number }[]>): void {
    priceService.getHistorical.mockImplementation((isin: string) =>
      Promise.resolve(byIsin[isin] ?? []),
    );
  }

  describe('getOverview', () => {
    // Jeudi 24 décembre 2026, tôt le matin à Paris : encore la veille en UTC.
    beforeEach(() => {
      jest.useFakeTimers({ now: new Date(2026, 11, 24, 0, 30), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'setTimeout', 'setInterval'] });
    });
    afterEach(() => jest.useRealTimers());

    const daily = (from: string, closes: number[]) => closes.map((close, i) => {
      const day = new Date(`${from}T00:00:00Z`);
      day.setUTCDate(day.getUTCDate() + i);
      return { date: day.toISOString().slice(0, 10), close };
    });

    it('ends the axis on the local day, whatever the period', async () => {
      for (const period of ['1D', '3D', '1M', '3Y', 'MAX'] as const) {
        expect((await service.getOverview('user-1', period)).labels.at(-1)).toBe('2026-12-24');
      }
      expect((await service.getOverview('user-1', '3D')).labels).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']);
    });

    it('measures one day against the last close, with the live price', async () => {
      envelopeRepository.findByUserId.mockResolvedValue([env({})]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([transaction({ date: new Date('2026-06-01'), quantity: 10, price: 40 })]);
      mockHistory({ 'ISIN-ESE': daily('2026-12-21', [48, 49, 50]) });
      priceService.getQuote.mockResolvedValue({ price: 51, prevClose: 50 });

      const { lines } = await service.getOverview('user-1', '1D');
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ isin: 'ISIN-ESE', assetType: 'stocks', value: 510, gain: 10, capital: [500, 500], unrealisedGain: 110 });
      expect(lines[0].series).toEqual([0, 10]);
    });

    describe('during the day', () => {
      const at = (moment: string, close: number) => ({ time: new Date(`${moment}:00`).toISOString(), close });

      beforeEach(() => {
        jest.setSystemTime(new Date(2026, 11, 24, 18, 0));
        envelopeRepository.findByUserId.mockResolvedValue([env({})]);
        etfRepository.findAll.mockResolvedValue([etf({})]);
        transactionRepository.findByUserId.mockResolvedValue([transaction({ date: new Date('2026-06-01'), quantity: 10, price: 40 })]);
        mockHistory({ 'ISIN-ESE': daily('2026-12-21', [48, 49, 50, 51.5]) });
        priceService.getIntraday.mockResolvedValue([
          at('2026-12-23T16:00', 49.5), at('2026-12-24T09:00', 49), at('2026-12-24T09:05', 52),
        ]);
        priceService.getQuote.mockResolvedValue({ price: 51, prevClose: 50 });
      });

      it('follows the session from the last close to the live price', async () => {
        const { labels, lines } = await service.getOverview('user-1', '1D');
        expect(labels).toEqual(['2026-12-23', '2026-12-24T09:05', '2026-12-24T09:10', '2026-12-24T18:00']);
        expect(lines[0]).toMatchObject({ value: 510, gain: 10, capital: [500, 500, 500, 500], series: [0, -10, 20, 10] });
      });

      it('ends on the same value and gain as with one point per day', async () => {
        const detailed = (await service.getOverview('user-1', '3D')).lines[0];
        priceService.getIntraday.mockResolvedValue([]);
        const { labels, lines: [plain] } = await service.getOverview('user-1', '3D');
        expect(labels.at(-1)).toBe('2026-12-24');
        expect(detailed).toMatchObject({ value: plain.value, gain: plain.gain });
      });

      it('counts what was recorded after the last session', async () => {
        jest.setSystemTime(new Date(2026, 11, 26, 11, 0));
        transactionRepository.findByUserId.mockResolvedValue([
          transaction({ date: new Date('2026-06-01'), quantity: 10, price: 40 }),
          transaction({ type: 'DIVIDEND', amount: 7, date: new Date('2026-12-26') }),
        ]);
        const { labels, lines } = await service.getOverview('user-1', '1D');
        expect(labels.at(-1)).toBe('2026-12-26T11:00');
        expect(lines[0]).toMatchObject({ value: 510, gain: 17 });
      });

      it('compares with the index at the same moments', async () => {
        const dto = await service.getMarketComparison('user-1', '1D');
        expect(dto.labels).toHaveLength(4);
        expect(dto.gain).toEqual([0, -10, 20, 10]);
      });

      it('asks nothing more on longer periods, nor for funds sold long ago', async () => {
        await service.getOverview('user-1', '1M');
        transactionRepository.findByUserId.mockResolvedValue([
          transaction({ date: new Date('2026-06-01'), quantity: 10 }),
          transaction({ type: 'SELL', date: new Date('2026-07-01'), quantity: 10 }),
        ]);
        await service.getOverview('user-1', '1D');
        expect(priceService.getIntraday).not.toHaveBeenCalled();
      });
    });

    it('keeps the uninvested cash on its own line, out of the percentage base', async () => {
      envelopeRepository.findByUserId.mockResolvedValue([env({})]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'DEPOSIT', etfIsin: null, amount: 1000, date: new Date('2026-06-01') }),
        transaction({ date: new Date('2026-06-02'), quantity: 10, price: 40, fees: 2 }),
        transaction({ type: 'INTEREST', etfIsin: null, amount: 5, date: new Date('2026-12-22') }),
      ]);
      mockHistory({ 'ISIN-ESE': daily('2026-12-01', [50]) });

      const { lines } = await service.getOverview('user-1', '1W');
      expect(lines.find(l => l.assetType === 'cash')).toMatchObject({ value: 603, gain: 5, capital: [] });
      expect(lines.reduce((sum, l) => sum + l.value, 0)).toBe(1103);
    });

    describe('with a fund priced by hand', () => {
      const priced = (values: [string, number][]) => {
        priceService.getValuations.mockResolvedValue(values.map(([date, price]) => ({ date, price })));
        mockHistory({ 'ISIN-ESE': values.map(([date, close]) => ({ date, close })) });
        priceService.getQuote.mockResolvedValue({ price: values.at(-1)?.[1] ?? null });
      };
      const held = async () => (await service.getOverview('user-1', 'YTD')).lines[0];

      beforeEach(() => {
        envelopeRepository.findByUserId.mockResolvedValue([env({})]);
        etfRepository.findAll.mockResolvedValue([etf({})]);
        transactionRepository.findByUserId.mockResolvedValue([transaction({ date: new Date('2024-06-01'), quantity: 10, price: 40 })]);
      });

      it('gives the dates of the prices that do not match the bounds of the period', async () => {
        priced([['2025-03-14', 50], ['2026-06-10', 60]]);
        expect(await held()).toMatchObject({ gain: 100, priceDates: { opening: '2025-03-14', closing: '2026-06-10' } });
      });

      it('says when the purchase price stands for a missing opening price', async () => {
        priced([['2026-12-20', 60]]);
        expect((await held()).priceDates).toEqual({ opening: null });
      });

      it('stays silent when both prices are recent enough', async () => {
        priced([['2025-12-30', 50], ['2026-12-18', 60]]);
        expect((await held()).priceDates).toBeUndefined();
      });

      it('gives no closing date for a line sold since', async () => {
        transactionRepository.findByUserId.mockResolvedValue([
          transaction({ date: new Date('2024-06-01'), quantity: 10, price: 40 }),
          transaction({ type: 'SELL', date: new Date('2026-03-01'), quantity: 10, price: 55 }),
        ]);
        priced([['2025-12-31', 50], ['2026-03-01', 55]]);
        expect((await held()).priceDates).toBeUndefined();
      });
    });

    it('dates nothing for a quoted fund', async () => {
      envelopeRepository.findByUserId.mockResolvedValue([env({})]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([transaction({ date: new Date('2024-06-01') })]);
      mockHistory({ 'ISIN-ESE': daily('2025-12-29', [50, 51, 52]) });

      expect((await service.getOverview('user-1', 'YTD')).lines[0].priceDates).toBeUndefined();
    });

    it('measures no gain on a held fund without any price, rather than zero', async () => {
      envelopeRepository.findByUserId.mockResolvedValue([env({})]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([transaction({ date: new Date('2026-06-01'), quantity: 10, price: 40 })]);

      const { lines: [line] } = await service.getOverview('user-1', 'YTD');
      expect(line).toMatchObject({ value: 400, gain: null, unrealisedGain: null, series: [], capital: [] });
    });

    it('gives the opening value, so that what was paid in is what remains', async () => {
      envelopeRepository.findByUserId.mockResolvedValue([env({})]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'DEPOSIT', etfIsin: null, amount: 1000, date: new Date('2026-06-01') }),
        transaction({ date: new Date('2026-06-02'), quantity: 10, price: 40 }),
        // Pendant la semaine : 200 € versés, et toutes les espèces investies.
        transaction({ type: 'DEPOSIT', etfIsin: null, amount: 200, date: new Date('2026-12-21') }),
        transaction({ date: new Date('2026-12-21'), quantity: 16, price: 50 }),
      ]);
      mockHistory({ 'ISIN-ESE': daily('2026-12-01', [...Array(20).fill(50), 50, 50, 50, 52]) });

      const { lines } = await service.getOverview('user-1', '1W');
      const sum = (key: 'value' | 'openingValue' | 'gain') => lines.reduce((total, line) => total + (line[key] ?? 0), 0);
      expect(lines.find(l => l.assetType === 'cash')).toMatchObject({ value: 0, openingValue: 600 });
      expect(sum('openingValue')).toBe(1100);
      expect(sum('value') - sum('openingValue') - sum('gain')).toBe(200);
    });

    it('never counts a purchase or a deposit as a gain, and counts a dividend', async () => {
      envelopeRepository.findByUserId.mockResolvedValue([env({})]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'DEPOSIT', etfIsin: null, amount: 1000, date: new Date('2026-12-20') }),
        transaction({ date: new Date('2026-12-21'), quantity: 10, price: 50 }),
        transaction({ type: 'DIVIDEND', amount: 7, date: new Date('2026-12-23') }),
      ]);
      mockHistory({ 'ISIN-ESE': daily('2026-12-01', [50]) });

      const { lines } = await service.getOverview('user-1', '1W');
      expect(lines.find(l => l.isin === 'ISIN-ESE')).toMatchObject({ value: 500, gain: 7, capital: [0, 0, 0, 0, 500, 500, 500, 500] });
      expect(lines.find(l => l.assetType === 'cash')).toMatchObject({ value: 507, gain: 0 });
    });

    it('keeps the gain of a line sold during the period', async () => {
      envelopeRepository.findByUserId.mockResolvedValue([env({})]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ date: new Date('2026-06-01'), quantity: 10, price: 40 }),
        transaction({ type: 'SELL', date: new Date('2026-12-22'), quantity: 10, price: 55 }),
      ]);
      mockHistory({ 'ISIN-ESE': daily('2026-12-01', [50]) });

      const { lines } = await service.getOverview('user-1', '1W');
      expect(lines.find(l => l.isin === 'ISIN-ESE')).toMatchObject({ value: 0, gain: 50 });
    });

    it('matches the value minus the money paid in, sale fees included', async () => {
      envelopeRepository.findByUserId.mockResolvedValue([env({})]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'DEPOSIT', etfIsin: null, amount: 1000, date: new Date('2026-05-01') }),
        transaction({ date: new Date('2026-06-01'), quantity: 10, price: 40, fees: 2 }),
        transaction({ type: 'SELL', date: new Date('2026-12-22'), quantity: 4, price: 55, fees: 3 }),
      ]);
      mockHistory({ 'ISIN-ESE': daily('2026-06-01', [40]) });
      priceService.getQuote.mockResolvedValue({ price: 60, prevClose: 60 });

      const { lines } = await service.getOverview('user-1', 'MAX');
      const value = lines.reduce((sum, l) => sum + l.value, 0);
      const gain  = lines.reduce((sum, l) => sum + (l.gain ?? 0), 0);
      expect(value).toBe(1175);
      expect(gain).toBe(value - 1000);
    });

    it('covers everything since the first operation with MAX, fees included', async () => {
      envelopeRepository.findByUserId.mockResolvedValue([env({})]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([transaction({ date: new Date('2025-03-03'), quantity: 10, price: 40, fees: 3 })]);
      mockHistory({ 'ISIN-ESE': daily('2025-03-03', [41]) });
      priceService.getQuote.mockResolvedValue({ price: 50, prevClose: 50 });

      const [line] = (await service.getOverview('user-1', 'MAX')).lines;
      expect(line).toMatchObject({ value: 500, gain: 97, unrealisedGain: 97 });
      expect(line.capital.at(-1)).toBe(403);
    });

    it('counts a hand-entered value in the total without inventing a gain', async () => {
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'home', glyph: 'immo', label: 'SCPI', value: 12500 })]);
      const { lines } = await service.getOverview('user-1', 'YTD');
      expect(lines).toEqual([expect.objectContaining({ assetType: 'real-estate', value: 12500, openingValue: 12500, gain: null, capital: [], series: [] })]);
    });

    it('shows the interest entered on a life insurance whose value is typed by hand', async () => {
      envelopeRepository.findByUserId.mockResolvedValue([env({ glyph: 'av', label: 'Linxea', value: 5090 })]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'INTEREST', etfIsin: null, amount: 90, date: new Date('2026-12-20') }),
      ]);
      const { lines } = await service.getOverview('user-1', 'YTD');
      expect(lines).toEqual([expect.objectContaining({ assetType: 'euro-fund', value: 5090, gain: 90 })]);
      expect(lines[0].capital.at(-1)).toBe(5000);
    });

    it('measures no gain when the deposits exceed the typed value', async () => {
      envelopeRepository.findByUserId.mockResolvedValue([env({ glyph: 'av', label: 'Linxea', value: 5000 })]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'DEPOSIT', etfIsin: null, amount: 60000, date: new Date('2026-12-20') }),
      ]);
      const { lines } = await service.getOverview('user-1', 'YTD');
      expect(lines).toEqual([expect.objectContaining({ value: 5000, gain: null, capital: [] })]);
    });

    it('splits a life insurance between its euro fund and its private equity', async () => {
      envelopeRepository.findByUserId.mockResolvedValue([env({ glyph: 'av', label: 'Linxea' })]);
      etfRepository.findAll.mockResolvedValue([etf({ isin: 'ISIN-FCPR', name: 'FCPR Avenir' })]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'DEPOSIT', etfIsin: null, amount: 5000, date: new Date('2026-01-05') }),
        transaction({ etfIsin: 'ISIN-FCPR', date: new Date('2026-02-02'), quantity: 10, price: 100 }),
        transaction({ type: 'INTEREST', etfIsin: null, amount: 90, date: new Date('2026-12-20') }),
      ]);
      mockHistory({ 'ISIN-FCPR': [{ date: '2026-02-02', close: 100 }, { date: '2026-09-30', close: 104 }] });

      const { lines } = await service.getOverview('user-1', 'YTD');
      expect(lines.find(l => l.assetType === 'private-equity')).toMatchObject({ value: 1040, gain: 40 });
      expect(lines.find(l => l.assetType === 'euro-fund')).toMatchObject({ value: 4090, gain: 90, label: 'Fonds euros' });
    });
  });

  describe('getSeries — portfolio replay', () => {
    it('returns an all-zero portfolio and no drawdowns without transactions', async () => {
      const series = await service.getSeries('user-1', '1M');
      expect(series.labels.length).toBeGreaterThan(0);
      expect(series.portfolio.every(v => v === 0)).toBe(true);
      expect(series.drawdowns).toEqual([]);
      expect(series.benchmark).toBeNull();
    });

    it('values the position as qty × close and applies SELLs from their date', async () => {
      const labels = await captureLabels();
      const sellLabel = labels[10];

      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 2, date: new Date(labels[0] + 'T00:00:00Z') }),
        transaction({ type: 'SELL', quantity: 1, date: new Date(sellLabel + 'T00:00:00Z') }),
      ]);
      mockHistory({ 'ISIN-ESE': labels.map(date => ({ date, close: 100 })) });

      const series = await service.getSeries('user-1', '1M');
      expect(series.portfolio[0]).toBe(200);
      expect(series.portfolio[9]).toBe(200);
      expect(series.portfolio[10]).toBe(100);
      expect(series.portfolio[series.portfolio.length - 1]).toBe(100);
    });

    it('carries the last known close forward over gaps in the history', async () => {
      const labels = await captureLabels();

      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 1, date: new Date(labels[0] + 'T00:00:00Z') }),
      ]);
      mockHistory({ 'ISIN-ESE': [{ date: labels[0], close: 42 }] });

      const series = await service.getSeries('user-1', '1M');
      expect(series.portfolio.every(v => v === 42)).toBe(true);
    });

    it('returns null annualized for sub-year periods', async () => {
      const series = await service.getSeries('user-1', '1M');
      expect(series.annualized).toBeNull();
    });
  });

  describe('getPeriodReturns', () => {
    it('returns one row per table period, null without any position', async () => {
      const rows = await service.getPeriodReturns('user-1');
      expect(rows.map(r => r.period)).toEqual(['1W', '1M', '3M', '6M', 'YTD', '1Y', '3Y', '5Y', 'MAX']);
      expect(rows.every(r => r.totalPct === null && r.annualizedPct === null)).toBe(true);
    });

    it('computes the same total return as the chart replay for each window', async () => {
      const labels = await captureLabels();
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 1, price: 100, date: new Date(labels[0] + 'T00:00:00Z') }),
      ]);
      // 100 at the buy, 110 on the last label — carried forward in between.
      mockHistory({ 'ISIN-ESE': [
        { date: labels[0], close: 100 },
        { date: labels[labels.length - 1], close: 110 },
      ] });

      const rows = await service.getPeriodReturns('user-1');
      const oneMonth = rows.find(r => r.period === '1M');
      // Same figure the frontend derives from the 1M series: 100 → 110.
      expect(oneMonth?.totalPct).toBe(10);
      // A 30-day window never gets annualized.
      expect(oneMonth?.annualizedPct).toBeNull();
      // Longer windows include the cold (zero) lead-in and still anchor the
      // return on the first non-zero sample.
      const oneYear = rows.find(r => r.period === '1Y');
      expect(oneYear?.totalPct).toBe(10);
    });
  });

  describe('getSeries — drawdown walker', () => {
    it('detects a closed drawdown and an open one, sorted most negative first', async () => {
      const labels = await captureLabels();

      // Shape: peak 100 → trough 90 (idx 3) → recovery 100 (idx 4),
      // then a shallower dip to 98 from idx 11 that never recovers.
      const closes = labels.map((_, i) => {
        if (i === 2) return 95;
        if (i === 3) return 90;
        if (i >= 11) return 98;
        return 100;
      });

      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 1, date: new Date(labels[0] + 'T00:00:00Z') }),
      ]);
      mockHistory({ 'ISIN-ESE': labels.map((date, i) => ({ date, close: closes[i] })) });

      const series = await service.getSeries('user-1', '1M');
      expect(series.drawdowns).toHaveLength(2);

      const [deepest, open] = series.drawdowns;
      expect(deepest.pct).toBe(-10);
      // The walker keeps bumping the running peak on flat plateaus, so the
      // recorded peak is the *last* sample at the peak value (idx 1), not
      // the first.
      expect(deepest.peakDate).toBe(labels[1]);
      expect(deepest.troughDate).toBe(labels[3]);
      expect(deepest.recoveryDate).toBe(labels[4]);
      expect(deepest.durationDays).toBe(2);
      expect(deepest.recoveryDays).toBe(1);

      expect(open.pct).toBe(-2);
      expect(open.recoveryDate).toBeNull();
      expect(open.recoveryDays).toBeNull();
    });

    it('keeps only the top 3 drawdowns by depth', async () => {
      const labels = await captureLabels();

      // Four V-shaped dips of increasing depth: -5, -10, -15, -20.
      const closes = labels.map(() => 100);
      const dips = [
        { idx: 3, close: 95 },
        { idx: 8, close: 90 },
        { idx: 13, close: 85 },
        { idx: 18, close: 80 },
      ];
      for (const dip of dips) closes[dip.idx] = dip.close;

      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 1, date: new Date(labels[0] + 'T00:00:00Z') }),
      ]);
      mockHistory({ 'ISIN-ESE': labels.map((date, i) => ({ date, close: closes[i] })) });

      const series = await service.getSeries('user-1', '1M');
      expect(series.drawdowns).toHaveLength(3);
      expect(series.drawdowns.map(d => d.pct)).toEqual([-20, -15, -10]);
    });
  });

  describe('getSeries — benchmark', () => {
    it('scales the benchmark to the portfolio value at the anchor point', async () => {
      const labels = await captureLabels();

      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 2, date: new Date(labels[0] + 'T00:00:00Z') }),
      ]);
      mockHistory({
        'ISIN-ESE': labels.map(date => ({ date, close: 100 })),
        [BENCHMARK_ISIN]: labels.map((date, i) => ({ date, close: 50 * (i === 0 ? 1 : 1.1) })),
      });

      const series = await service.getSeries('user-1', '1M');
      expect(series.benchmark).not.toBeNull();
      // Anchor: benchmark equals the portfolio on the first non-zero sample.
      expect(series.benchmark?.[0]).toBe(series.portfolio[0]);
      // Then follows the benchmark's own relative move (+10 %).
      expect(series.benchmark?.[1]).toBeCloseTo(series.portfolio[0] * 1.1, 2);
    });

    it('uses the preferred benchmark ISIN when it exists in the catalog', async () => {
      preferencesRepository.findByUserId.mockResolvedValue({
        benchmarkIsin: 'ISIN-CUSTOM',
      } as Partial<UserPreferences>);
      etfRepository.findByIsin.mockResolvedValue(etf({ isin: 'ISIN-CUSTOM', ticker: 'CUST' }));

      await service.getSeries('user-1', '1M');
      expect(priceService.getHistorical).toHaveBeenCalledWith(
        'ISIN-CUSTOM', 'CUST', expect.any(Number), '1d',
      );
    });

    it('falls back to CW8 when the preferred ISIN left the catalog', async () => {
      preferencesRepository.findByUserId.mockResolvedValue({
        benchmarkIsin: 'ISIN-GONE',
      } as Partial<UserPreferences>);
      etfRepository.findByIsin.mockResolvedValue(null);

      await service.getSeries('user-1', '1M');
      expect(priceService.getHistorical).toHaveBeenCalledWith(
        BENCHMARK_ISIN, 'CW8', expect.any(Number), '1d',
      );
    });
  });

  describe('getFeesYtd', () => {
    it('sums YTD brokerage fees and computes the prorated TER drag per held ETF', async () => {
      const now = new Date();
      const todayThisYear = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const lastYear = new Date(now.getFullYear() - 1, 11, 1);

      // `ter` is in percent points: 0.2 = 0.20 %/yr (canonical convention).
      etfRepository.findAll.mockResolvedValue([etf({ ter: 0.2 })]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 10, fees: 2.5, date: todayThisYear }),
        transaction({ type: 'BUY', quantity: 5, fees: 1.5, date: todayThisYear }),
        transaction({ type: 'BUY', quantity: 1, fees: 99, date: lastYear }), // outside YTD
      ]);
      priceService.getQuote.mockResolvedValue({ price: 100 });

      const fees = await service.getFeesYtd('user-1');
      expect(fees.brokerageYtd).toBe(4);
      expect(fees.byEtf).toHaveLength(1);

      const row = fees.byEtf[0];
      expect(row.ticker).toBe('ESE');
      expect(row.ter).toBeCloseTo(0.2, 5); // passed through unchanged, already in %
      expect(row.value).toBe(16 * 100); // 10 + 5 + 1 shares × 100 €
      // Drag is prorated on the elapsed fraction of the year; recompute with
      // the same formula rather than pinning a date-dependent constant.
      const elapsed = (Date.now() - new Date(now.getFullYear(), 0, 1).getTime()) / (365.25 * 24 * 60 * 60 * 1000);
      expect(row.terDragYtd).toBeCloseTo(Number(((0.2 / 100) * 1600 * elapsed).toFixed(2)), 1);

      expect(fees.totalYtd).toBeCloseTo(fees.brokerageYtd + fees.terDragYtd, 5);
    });

    it('ignores ETFs whose position is fully sold', async () => {
      const now = new Date();
      const todayThisYear = new Date(now.getFullYear(), now.getMonth(), now.getDate());

      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 10, fees: 1, date: todayThisYear }),
        transaction({ type: 'SELL', quantity: 10, fees: 1, date: todayThisYear }),
      ]);

      const fees = await service.getFeesYtd('user-1');
      expect(fees.brokerageYtd).toBe(2);
      expect(fees.byEtf).toEqual([]);
      expect(fees.terDragYtd).toBe(0);
    });
  });

  describe('getPeriodVariation', () => {
    async function captureVariationLabels(period: '1M' = '1M'): Promise<string[]> {
      const probe = await service.getWealthSeries('user-1', period);
      priceService.getHistorical.mockClear();
      return probe.labels;
    }

    it('measures a position bought mid-period from its purchase, never from zero', async () => {
      const labels = await captureVariationLabels();
      const buyLabel = labels[5];
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(buyLabel + 'T00:00:00Z') }),
      ]);
      // 40 € at the purchase, 44 € on the last label: a pure +10 % market move.
      mockHistory({ 'ISIN-ESE': labels.map((date, i) => ({ date, close: i < labels.length - 1 ? 40 : 44 })) });

      const variation = await service.getPeriodVariation('user-1', '1M');

      expect(variation.period).toBe('1M');
      expect(variation.positions).toHaveLength(1);
      const [position] = variation.positions;
      expect(position.id).toBe('ISIN-ESE');
      expect(position.value).toBe(440);
      // The 400 € purchase is a contribution, not a gain: only the market move counts.
      expect(position.variation).toBe(40);
      expect(position.variationPct).toBeCloseTo(10, 1);
    });

    it('reports a livret\'s interest as its variation, a deposit never counting as a gain, and reconciles the total', async () => {
      const labels = await captureVariationLabels();
      envelopeRepository.findByUserId.mockResolvedValue([
        env({ id: 'env-1', glyph: 'pea', label: 'PEA' }),
        env({ id: 'env-2', glyph: 'livret', label: 'Livret A' }),
      ]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
        transaction({ type: 'DEPOSIT', amount: 1000, etfIsin: null, envelopeId: 'env-2', date: new Date(labels[0] + 'T00:00:00Z') }),
        // A second deposit mid-period: a contribution, not a gain.
        transaction({ type: 'DEPOSIT', amount: 500, etfIsin: null, envelopeId: 'env-2', date: new Date(labels[10] + 'T00:00:00Z') }),
        transaction({ type: 'INTEREST', amount: 12, etfIsin: null, envelopeId: 'env-2', date: new Date(labels[15] + 'T00:00:00Z') }),
      ]);
      mockHistory({ 'ISIN-ESE': labels.map((date, i) => ({ date, close: i < labels.length - 1 ? 40 : 44 })) });

      const variation = await service.getPeriodVariation('user-1', '1M');

      const pea    = variation.envelopes.find(e => e.id === 'env-1');
      const livret = variation.envelopes.find(e => e.id === 'env-2');
      expect(pea?.label).toBe('PEA');
      expect(pea?.variation).toBe(40);
      expect(livret?.value).toBe(1512);
      expect(livret?.variation).toBe(12);
      // Total = sum of the envelope rows, on the financial scope.
      expect(variation.total.value).toBe(440 + 1512);
      expect(variation.total.variation).toBe(52);
      // The positions table's own total leaves the livret out.
      expect(variation.positionsTotal.value).toBe(440);
      expect(variation.positionsTotal.variation).toBe(40);
    });

    it('counts the cash of an AV with ETF purchases as its fonds euros, and only its interest as variation', async () => {
      const labels = await captureVariationLabels();
      // 1 000 € deposited, 400 € in ETF, 600 € left as fonds euros; a 20 € interest later.
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'av', label: 'AV', value: 440 + 620 })]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'DEPOSIT', amount: 1000, etfIsin: null, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
        transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
        // A deposit mid-period is a contribution, never a gain.
        transaction({ type: 'DEPOSIT', amount: 200, etfIsin: null, envelopeId: 'env-1', date: new Date(labels[10] + 'T00:00:00Z') }),
        transaction({ type: 'INTEREST', amount: 20, etfIsin: null, envelopeId: 'env-1', date: new Date(labels[15] + 'T00:00:00Z') }),
      ]);
      mockHistory({ 'ISIN-ESE': labels.map((date, i) => ({ date, close: i < labels.length - 1 ? 40 : 44 })) });

      const variation = await service.getPeriodVariation('user-1', '1M');

      const [row] = variation.envelopes;
      // 440 € of ETF + 800 € of fonds euros (600 + 200 deposit) + 20 € interest.
      expect(row.value).toBe(440 + 820);
      // 40 € of market move + 20 € of interest; the deposits add nothing.
      expect(row.variation).toBe(60);
      expect(variation.total.value).toBe(440 + 820);
      expect(variation.total.variation).toBe(60);
      // The positions table lists ETFs only: the fonds euros stay out of it.
      expect(variation.positionsTotal.value).toBe(440);
    });

    it('gives a fonds euros fed only by deposits a zero variation', async () => {
      const labels = await captureVariationLabels();
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'av', value: 400 + 600 })]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'DEPOSIT', amount: 400, etfIsin: null, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
        transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
        transaction({ type: 'DEPOSIT', amount: 600, etfIsin: null, envelopeId: 'env-1', date: new Date(labels[10] + 'T00:00:00Z') }),
      ]);
      mockHistory({ 'ISIN-ESE': labels.map(date => ({ date, close: 40 })) });

      const variation = await service.getPeriodVariation('user-1', '1M');

      expect(variation.envelopes[0].value).toBe(1000);
      expect(variation.envelopes[0].variation).toBe(0);
    });

    it('values an AV holding only a fonds euros from its operations', async () => {
      const labels = await captureVariationLabels();
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'av', value: 0 })]);
      etfRepository.findAll.mockResolvedValue([]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'DEPOSIT', amount: 5000, etfIsin: null, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
        transaction({ type: 'INTEREST', amount: 25, etfIsin: null, envelopeId: 'env-1', date: new Date(labels[15] + 'T00:00:00Z') }),
      ]);

      const variation = await service.getPeriodVariation('user-1', '1M');

      expect(variation.total.value).toBe(5025);
      expect(variation.total.variation).toBe(25);
    });

    it('keeps the idle cash of a PEA outside the financial wealth', async () => {
      const labels = await captureVariationLabels();
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea', value: 440 })]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'DEPOSIT', amount: 1000, etfIsin: null, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
        transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
      ]);
      mockHistory({ 'ISIN-ESE': labels.map(date => ({ date, close: 44 })) });

      const variation = await service.getPeriodVariation('user-1', '1M');

      expect(variation.total.value).toBe(440);
    });

    it('counts an envelope that never bought anything at its declared value, without inventing a variation', async () => {
      const labels = await captureVariationLabels();
      envelopeRepository.findByUserId.mockResolvedValue([
        env({ id: 'env-1', glyph: 'pea', label: 'PEA' }),
        // AV units entered as a declared value: deposits logged, no ETF bought.
        env({ id: 'env-av', glyph: 'av', label: 'Assurance-Vie', value: 8543, invested: 8000 }),
        // Livret A entered with its balance; only the interest is logged.
        env({ id: 'env-la', glyph: 'livret', label: 'Livret A', value: 22950, invested: 21800 }),
      ]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
        transaction({ type: 'DEPOSIT', amount: 1250, etfIsin: null, envelopeId: 'env-av', date: new Date(labels[5] + 'T00:00:00Z') }),
        transaction({ type: 'INTEREST', amount: 100, etfIsin: null, envelopeId: 'env-la', date: new Date(labels[10] + 'T00:00:00Z') }),
      ]);
      mockHistory({ 'ISIN-ESE': labels.map((date, i) => ({ date, close: i < labels.length - 1 ? 40 : 44 })) });

      const variation = await service.getPeriodVariation('user-1', '1M');

      const av = variation.envelopes.find(e => e.id === 'env-av');
      expect(av?.value).toBe(8543);
      expect(av?.pnl).toBe(543);
      expect(av?.variation).toBeNull();    // no history: a dash, never 0 €
      expect(av?.variationPct).toBeNull();

      const livret = variation.envelopes.find(e => e.id === 'env-la');
      expect(livret?.value).toBe(22950);
      expect(livret?.variation).toBe(100); // the logged interest
      expect(livret?.variationPct).toBeCloseTo((100 / 22850) * 100, 2);

      // Declared values count in the wealth, not in the variation.
      expect(variation.total.value).toBe(440 + 8543 + 22950);
      expect(variation.total.variation).toBe(40 + 100);
      expect(variation.total.variationPct).toBeCloseTo((140 / (400 + 22850)) * 100, 2);

      // The dashboard curve ends on the same figure and its return ignores the declared AV.
      const wealth = await service.getWealthSeries('user-1', '1M');
      expect(wealth.financial[wealth.financial.length - 1]).toBe(variation.total.value);
      expect(wealth.financial[0]).toBe(400 + 8543 + 22850);
      expect(wealth.returns.financial?.eur).toBe(variation.total.variation);
      expect(wealth.returns.financial?.investedReturnPct).toBe(variation.total.variationPct);
    });

    it('keeps the gain realised while held when a position is sold mid-period, and never counts a withdrawal as a loss', async () => {
      const labels = await captureVariationLabels();
      envelopeRepository.findByUserId.mockResolvedValue([
        env({ id: 'env-1', glyph: 'pea', label: 'PEA' }),
        env({ id: 'env-2', glyph: 'livret', label: 'Livret A' }),
      ]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY',  quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[0]  + 'T00:00:00Z') }),
        transaction({ type: 'SELL', quantity: 10, price: 44, envelopeId: 'env-1', date: new Date(labels[20] + 'T00:00:00Z') }),
        transaction({ type: 'DEPOSIT',    amount: 1000, etfIsin: null, envelopeId: 'env-2', date: new Date(labels[0]  + 'T00:00:00Z') }),
        transaction({ type: 'WITHDRAWAL', amount: 300,  etfIsin: null, envelopeId: 'env-2', date: new Date(labels[12] + 'T00:00:00Z') }),
      ]);
      mockHistory({ 'ISIN-ESE': labels.map((date, i) => ({ date, close: i < 10 ? 40 : 44 })) });

      const variation = await service.getPeriodVariation('user-1', '1M');

      const [position] = variation.positions;
      expect(position.value).toBe(0);
      expect(position.variation).toBe(40);
      expect(variation.envelopes.find(e => e.id === 'env-2')?.variation).toBe(0);
    });

    it('exposes the capital base of every position so the percentage of any subset is exact', async () => {
      const labels = await captureVariationLabels();
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
      etfRepository.findAll.mockResolvedValue([etf({}), etf({ isin: 'ISIN-CW8', ticker: 'CW8', name: 'CW8' })]);
      transactionRepository.findByUserId.mockResolvedValue([
        // ESE: 400 € held from the first label, +10 % on the last one (+40 €).
        transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
        // CW8: 500 € bought mid-period (a contribution, so the base is 0 opening + 500), −10 % (−50 €).
        transaction({ type: 'BUY', etfIsin: 'ISIN-CW8', quantity: 5, price: 100, amount: 500, envelopeId: 'env-1', date: new Date(labels[5] + 'T00:00:00Z') }),
      ]);
      mockHistory({
        'ISIN-ESE': labels.map((date, i) => ({ date, close: i < labels.length - 1 ? 40 : 44 })),
        'ISIN-CW8': labels.map((date, i) => ({ date, close: i < labels.length - 1 ? 100 : 90 })),
      });

      const { positions, positionsTotal } = await service.getPeriodVariation('user-1', '1M');

      const byId = Object.fromEntries(positions.map(p => [p.id, p]));
      expect(byId['ISIN-ESE'].capitalBase).toBe(400);
      expect(byId['ISIN-CW8'].capitalBase).toBe(500);
      // The two together: (+40 − 50) ÷ (400 + 500) = −1.11 % — worked out by hand.
      expect(positionsTotal.capitalBase).toBe(900);
      expect(positionsTotal.variation).toBe(-10);
      expect(positionsTotal.variationPct).toBeCloseTo(-1.11, 2);
    });

    describe('position curve (series)', () => {
      it('starts a position bought mid-period at its purchase and ends on its current value', async () => {
        const labels = await captureVariationLabels();
        envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
        etfRepository.findAll.mockResolvedValue([etf({})]);
        transactionRepository.findByUserId.mockResolvedValue([
          transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[5] + 'T00:00:00Z') }),
        ]);
        mockHistory({ 'ISIN-ESE': labels.map((date, i) => ({ date, close: i < labels.length - 1 ? 40 : 44 })) });

        const [position] = (await service.getPeriodVariation('user-1', '1M')).positions;

        // One point per day from the purchase day on — nothing before it, never a lead-in of zeros.
        expect(position.series).toHaveLength(labels.length - 5);
        expect(position.series[0]).toBe(400);
        expect(position.series.at(-1)).toBe(position.value);
        expect(position.series.at(-1)).toBe(440);
      });

      it('never lets money added mid-period bend the curve against the variation', async () => {
        const labels = await captureVariationLabels();
        const mid = Math.floor(labels.length / 2);
        envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
        etfRepository.findAll.mockResolvedValue([etf({})]);
        transactionRepository.findByUserId.mockResolvedValue([
          transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
          // 440 € more at the middle, then the price slips to 38: a loss overall.
          transaction({ type: 'BUY', quantity: 10, price: 44, envelopeId: 'env-1', date: new Date(labels[mid] + 'T00:00:00Z') }),
        ]);
        mockHistory({ 'ISIN-ESE': labels.map((date, i) => ({ date, close: i < mid ? 40 : i < labels.length - 1 ? 44 : 38 })) });

        const [position] = (await service.getPeriodVariation('user-1', '1M')).positions;

        expect(position.variation).toBe(-80);
        // The raw value rises 400 → 760 because shares were added; the curve must still fall with the loss.
        expect(position.series.at(-1)).toBe(760);
        expect(position.series[0]).toBeGreaterThan(position.series.at(-1) as number);
        expect(position.series[0] - (position.series.at(-1) as number)).toBeCloseTo(80, 2);
      });

      it('keeps the curve short whatever the length of the period, first and last points included', async () => {
        const bought = new Date();
        bought.setDate(bought.getDate() - 100);
        envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
        etfRepository.findAll.mockResolvedValue([etf({})]);
        transactionRepository.findByUserId.mockResolvedValue([
          transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: bought }),
        ]);
        priceService.getHistorical.mockImplementation((_isin: string, _ticker: string, days: number) =>
          Promise.resolve(Array.from({ length: days + 1 }, (_, i) => {
            const day = new Date();
            day.setDate(day.getDate() - (days - i));
            return { date: day.toISOString().slice(0, 10), close: 40 + i * 0.01 };
          })));

        const { positions } = await service.getPeriodVariation('user-1', '6M');
        const [position] = positions;

        expect(position.series.length).toBeLessThanOrEqual(40);
        expect(position.series.length).toBeGreaterThan(2);
        expect(position.series.at(-1)).toBe(position.value);
      });

      it('draws a flat line at cost, not a crash, when there is no price history', async () => {
        const bought = new Date();
        bought.setDate(bought.getDate() - 20);
        envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
        etfRepository.findAll.mockResolvedValue([etf({})]);
        transactionRepository.findByUserId.mockResolvedValue([
          transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: bought }),
        ]);
        mockHistory({});

        const [position] = (await service.getPeriodVariation('user-1', '3M')).positions;

        expect(position.series.every(point => point === 400)).toBe(true);
      });

      it('gives a position sold during the period a curve that ends at zero and rises by the gain made', async () => {
        const labels = await captureVariationLabels();
        envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
        etfRepository.findAll.mockResolvedValue([etf({})]);
        transactionRepository.findByUserId.mockResolvedValue([
          transaction({ type: 'BUY',  quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[0]  + 'T00:00:00Z') }),
          transaction({ type: 'SELL', quantity: 10, price: 44, envelopeId: 'env-1', date: new Date(labels[20] + 'T00:00:00Z') }),
        ]);
        mockHistory({ 'ISIN-ESE': labels.map((date, i) => ({ date, close: i < 10 ? 40 : 44 })) });

        const [position] = (await service.getPeriodVariation('user-1', '1M')).positions;

        expect(position.value).toBe(0);
        expect(position.series.at(-1)).toBe(0);
        // Proceeds taken out are not value: the curve climbs by the 40 € gained, from below zero.
        expect((position.series.at(-1) as number) - position.series[0]).toBeCloseTo(40, 2);
      });
    });

    it('gives a percentage to a small position instead of hiding it below 100 € of capital', async () => {
      const labels = await captureVariationLabels();
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        // 50 € of capital: +25 € on the last label is a clean +50 %.
        transaction({ type: 'BUY', quantity: 10, price: 5, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
      ]);
      mockHistory({ 'ISIN-ESE': labels.map((date, i) => ({ date, close: i < labels.length - 1 ? 5 : 7.5 })) });

      const [position] = (await service.getPeriodVariation('user-1', '1M')).positions;

      expect(position.variation).toBe(25);
      expect(position.variationPct).toBeCloseTo(50, 1);
      expect(position.pnlPct).toBeCloseTo(50, 1);
    });

    it('still withholds the percentage when the capital is too small to divide by', async () => {
      const labels = await captureVariationLabels();
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 1, price: 0.5, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
      ]);
      mockHistory({ 'ISIN-ESE': labels.map(date => ({ date, close: 0.5 })) });

      const [position] = (await service.getPeriodVariation('user-1', '1M')).positions;

      expect(position.variationPct).toBeNull();
      expect(position.pnlPct).toBeNull();
    });

    it.each(['1D', '1W', '1M', '3M', '6M', 'YTD', '1Y', '3Y', '5Y', 'MAX'] as const)(
      'serves the %s period for a held position with a finite figure, never NaN',
      async period => {
        const bought = new Date();
        bought.setDate(bought.getDate() - 20);
        envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
        etfRepository.findAll.mockResolvedValue([etf({})]);
        transactionRepository.findByUserId.mockResolvedValue([
          transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: bought }),
        ]);
        mockHistory({});

        const variation = await service.getPeriodVariation('user-1', period);

        expect(variation.period).toBe(period);
        // No price history: valued at cost, so no gain and no loss.
        expect(variation.positions[0].variation).toBe(0);
        expect(Number.isFinite(variation.total.value)).toBe(true);
      },
    );

    it('omits a position closed before the window and returns zeros for an empty portfolio', async () => {
      const labels = await captureVariationLabels();
      const empty = await service.getPeriodVariation('user-1', '1M');
      expect(empty).toEqual({
        period: '1M',
        total: { value: 0, pnl: 0, pnlPct: null, variation: 0, variationPct: null, capitalBase: 0 },
        positionsTotal: { value: 0, pnl: 0, pnlPct: null, variation: 0, variationPct: null, capitalBase: 0 },
        positions: [],
        envelopes: [],
      });

      const longAgo = new Date(labels[0] + 'T00:00:00Z');
      longAgo.setDate(longAgo.getDate() - 400);
      const soldBefore = new Date(labels[0] + 'T00:00:00Z');
      soldBefore.setDate(soldBefore.getDate() - 200);
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY',  quantity: 10, price: 40, envelopeId: 'env-1', date: longAgo }),
        transaction({ type: 'SELL', quantity: 10, price: 42, envelopeId: 'env-1', date: soldBefore }),
      ]);
      mockHistory({ 'ISIN-ESE': labels.map(date => ({ date, close: 44 })) });

      expect((await service.getPeriodVariation('user-1', '1M')).positions).toEqual([]);
    });

    it('aggregates a position held in two envelopes on one row and exposes the per-envelope split', async () => {
      const labels = await captureVariationLabels();
      envelopeRepository.findByUserId.mockResolvedValue([
        env({ id: 'env-1', glyph: 'pea', label: 'PEA' }),
        env({ id: 'env-2', glyph: 'cto', label: 'CTO' }),
      ]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
        transaction({ type: 'BUY', quantity: 5,  price: 40, envelopeId: 'env-2', date: new Date(labels[0] + 'T00:00:00Z') }),
      ]);
      mockHistory({ 'ISIN-ESE': labels.map((date, i) => ({ date, close: i < labels.length - 1 ? 40 : 44 })) });

      const { positions } = await service.getPeriodVariation('user-1', '1M');

      expect(positions).toHaveLength(1);
      expect(positions[0].value).toBe(660);
      expect(positions[0].variation).toBe(60);
      expect(positions[0].byEnvelope.map(r => [r.id, r.label, r.variation])).toEqual([
        ['env-1', 'PEA', 40],
        ['env-2', 'CTO', 20],
      ]);
    });
  });

  describe('getMarketComparison — le même argent dans un indice', () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
    /** Le fonds détenu gagne 10 %, l'indice 20 %, à mi-parcours. */
    const prices = (isin: string) => {
      const [before, after] = isin === 'ISIN-ESE' ? [100, 110] : [50, 60];
      return Promise.resolve([
        { date: daysAgo(60), close: before }, { date: daysAgo(15), close: before },
        { date: daysAgo(14), close: after }, { date: daysAgo(0), close: after },
      ]);
    };
    beforeEach(() => {
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1' })]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      priceService.getHistorical.mockImplementation(prices);
    });

    it('weighs money already invested the same on both sides', async () => {
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ date: new Date(daysAgo(50)), quantity: 10, price: 100, amount: 1000 }),
      ]);
      const dto = await service.getMarketComparison('user-1', '1M');
      expect(dto.gain.at(-1)).toBe(100);
      expect(dto.benchmarkGain?.at(-1)).toBe(200);
      expect(dto.benchmarkName).toBe('MSCI World');
    });

    it('does not credit the index for a rise that came before the purchase', async () => {
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ date: new Date(daysAgo(5)), quantity: 10, price: 110, amount: 1100 }),
      ]);
      const dto = await service.getMarketComparison('user-1', '1M');
      expect(dto.gain.at(-1)).toBe(0);
      expect(dto.benchmarkGain?.at(-1)).toBe(0);
    });

    it('matches the gain of the securities shown on the home page', async () => {
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ date: new Date(daysAgo(50)), quantity: 10, price: 100, amount: 1000 }),
        transaction({ date: new Date(daysAgo(20)), quantity: 5, price: 100, amount: 500 }),
      ]);
      const [dto, overview] = [await service.getMarketComparison('user-1', '1M'), await service.getOverview('user-1', '1M')];
      expect(dto.gain.at(-1)).toBe(overview.lines.find(line => line.isin === 'ISIN-ESE')?.gain);
    });

    it('gives no index rather than a partial one when its prices start too late', async () => {
      priceService.getHistorical.mockImplementation((isin: string) =>
        isin === 'ISIN-ESE' ? prices(isin) : Promise.resolve([{ date: daysAgo(3), close: 60 }]));
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ date: new Date(daysAgo(50)), quantity: 10, price: 100, amount: 1000 }),
      ]);
      expect((await service.getMarketComparison('user-1', '1M')).benchmarkGain).toBeNull();
    });
  });

  describe('getWealthSeries — patrimoine total', () => {
    async function captureWealthLabels(period: '1D' | '1M' = '1M'): Promise<string[]> {
      const probe = await service.getWealthSeries('user-1', period);
      priceService.getHistorical.mockClear();
      return probe.labels;
    }

    it('shows the ETF value for a bourse envelope even when a BUY has no matching deposit (cash is floored to 0)', async () => {
      const labels = await captureWealthLabels();
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
      ]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      mockHistory({ 'ISIN-ESE': labels.map(date => ({ date, close: 40 })) });

      const w = await service.getWealthSeries('user-1', '1M');
      // ETF worth 400, cash is floored to 0 → total is 400.
      expect(w.total.every(v => v === 400)).toBe(true);
      // No DEPOSIT recorded → the flow series stays empty (the BUY is internal).
      expect(w.flows.every(v => v === 0)).toBe(true);
    });

    it('surfaces only the market move as performance, never the purchase itself', async () => {
      const labels = await captureWealthLabels();
      const mid = Math.floor(labels.length / 2);
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
      ]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      mockHistory({ 'ISIN-ESE': labels.map((date, i) => ({ date, close: i < mid ? 40 : 44 })) });

      const w = await service.getWealthSeries('user-1', '1M');
      expect(w.total[0]).toBe(400);                        // ETF value is 400, cash is 0
      expect(w.total[labels.length - 1]).toBe(440);        // +10 % on 10 units → 440 €, cash is 0
    });

    it('splits external flows per category so a livret deposit never pollutes the boursier return', async () => {
      const labels = await captureWealthLabels();
      const day5 = labels[5];
      envelopeRepository.findByUserId.mockResolvedValue([
        env({ id: 'env-1', glyph: 'pea' }),
        env({ id: 'env-2', glyph: 'livret' }),
      ]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'DEPOSIT', amount: 1000, etfIsin: null, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
        transaction({ type: 'DEPOSIT', amount: 500,  etfIsin: null, envelopeId: 'env-2', date: new Date(day5 + 'T00:00:00Z') }),
      ]);
      etfRepository.findAll.mockResolvedValue([]);

      const w = await service.getWealthSeries('user-1', '1M');
      expect(w.flowsByCategory.bourse?.[0]).toBe(1000);
      expect(w.flowsByCategory.livret?.[5]).toBe(500);
      // Aggregate flow = sum across categories.
      expect(w.flows[0]).toBe(1000);
      expect(w.flows[5]).toBe(500);
      // The livret deposit must not bleed into the boursier flow bucket.
      expect(w.flowsByCategory.bourse?.[5] ?? 0).toBe(0);
    });

    it('exposes per-envelope series and returns keyed by envelope id', async () => {
      const labels = await captureWealthLabels();
      envelopeRepository.findByUserId.mockResolvedValue([
        env({ id: 'env-1', glyph: 'pea' }),
        env({ id: 'env-2', glyph: 'livret' }),
      ]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'DEPOSIT', amount: 500, etfIsin: null, envelopeId: 'env-2', date: new Date(labels[0] + 'T00:00:00Z') }),
      ]);
      etfRepository.findAll.mockResolvedValue([]);

      const w = await service.getWealthSeries('user-1', '1M');
      expect(w.byEnvelope['env-2'][0]).toBe(500);
      expect(w.byEnvelope['env-1'].every(v => v === 0)).toBe(true);
      expect(w.returnsByEnvelope['env-2']).toBeDefined();
    });

    it('exposes a financial series (securities + livrets) that reconciles with the period variation total', async () => {
      const labels = await captureWealthLabels();
      envelopeRepository.findByUserId.mockResolvedValue([
        env({ id: 'env-1', glyph: 'pea' }),
        env({ id: 'env-2', glyph: 'livret' }),
        env({ id: 'env-3', glyph: 'cash', code: 'CC', label: 'Compte courant' }),
      ]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        // 1 000 € deposited on the PEA, 400 € invested: the 600 € left idle stay out of the financial scope.
        transaction({ type: 'DEPOSIT', amount: 1000, etfIsin: null, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
        transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
        transaction({ type: 'DEPOSIT', amount: 500, etfIsin: null, envelopeId: 'env-2', date: new Date(labels[0] + 'T00:00:00Z') }),
        transaction({ type: 'INTEREST', amount: 5, etfIsin: null, envelopeId: 'env-2', date: new Date(labels[10] + 'T00:00:00Z') }),
        // Current-account cash: never part of the financial wealth.
        transaction({ type: 'DEPOSIT', amount: 3000, etfIsin: null, envelopeId: 'env-3', date: new Date(labels[0] + 'T00:00:00Z') }),
      ]);
      mockHistory({ 'ISIN-ESE': labels.map((date, i) => ({ date, close: i < labels.length - 1 ? 40 : 44 })) });

      const w = await service.getWealthSeries('user-1', '1M');
      const last = labels.length - 1;
      expect(w.financial[0]).toBe(400 + 500);
      expect(w.financial[last]).toBe(440 + 505);
      expect(w.returns.financial?.eur).toBe(45);

      const variation = await service.getPeriodVariation('user-1', '1M');
      expect(w.financial[last]).toBe(variation.total.value);
      expect(w.returns.financial?.eur).toBe(variation.total.variation);
      expect(w.returns.financial?.investedReturnPct).toBe(variation.total.variationPct);
    });

    it('counts the fonds euros of an AV in the financial series, reconciled with the period variation', async () => {
      const labels = await captureWealthLabels();
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'av', value: 440 + 620 })]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'DEPOSIT', amount: 1000, etfIsin: null, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
        transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
        transaction({ type: 'INTEREST', amount: 20, etfIsin: null, envelopeId: 'env-1', date: new Date(labels[10] + 'T00:00:00Z') }),
      ]);
      mockHistory({ 'ISIN-ESE': labels.map((date, i) => ({ date, close: i < labels.length - 1 ? 40 : 44 })) });

      const w = await service.getWealthSeries('user-1', '1M');
      const variation = await service.getPeriodVariation('user-1', '1M');

      expect(w.financial[labels.length - 1]).toBe(variation.total.value);
      expect(w.returns.financial?.eur).toBe(variation.total.variation);
      expect(variation.total.variation).toBe(60);
    });

    it('freezes today\'s valuation as a snapshot, once per user per day (PP8)', async () => {
      const labels = await captureWealthLabels();
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-2', glyph: 'livret' })]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'DEPOSIT', amount: 500, etfIsin: null, envelopeId: 'env-2', date: new Date(labels[0] + 'T00:00:00Z') }),
      ]);
      etfRepository.findAll.mockResolvedValue([]);

      await service.getWealthSeries('user-1', '1M');
      // The snapshot date follows the series label convention (local midnight → ISO).
      expect(wealthSnapshotRepository.upsertForDate).toHaveBeenCalledWith({
        userId: 'user-1',
        date: labels[labels.length - 1],
        total: 500,
        byCategory: { livret: 500 },
      });

      // Same day, second chart load: the in-memory memo skips the write.
      await service.getWealthSeries('user-1', '1M');
      expect(wealthSnapshotRepository.upsertForDate).toHaveBeenCalledTimes(1);
    });

    it('never snapshots an account without envelopes', async () => {
      await service.getWealthSeries('user-1', '1M');
      expect(wealthSnapshotRepository.upsertForDate).not.toHaveBeenCalled();
    });

    it('maps stored snapshots to the DTO shape with a bounded date window', async () => {
      wealthSnapshotRepository.findByUserId.mockResolvedValue([
        { id: 's1', userId: 'user-1', date: '2026-07-01', total: 1500, byCategory: { livret: 500, bourse: 1000 }, createdAt: new Date() },
      ]);

      const snapshots = await service.getWealthSnapshots('user-1', 30);
      expect(snapshots).toEqual([
        { date: '2026-07-01', total: 1500, byCategory: { livret: 500, bourse: 1000 } },
      ]);
      const [userId, fromDate] = wealthSnapshotRepository.findByUserId.mock.calls[0];
      expect(userId).toBe('user-1');
      expect(fromDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('computes a clean, non-inflated return for a buy with no matching deposit', async () => {
      const labels = await captureWealthLabels();
      const mid = Math.floor(labels.length / 2);
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
      ]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      // Flat at 40 then +10 % to 44 — pure market move, no contribution mid-period.
      mockHistory({ 'ISIN-ESE': labels.map((date, i) => ({ date, close: i < mid ? 40 : 44 })) });

      const r = (await service.getWealthSeries('user-1', '1M')).returns.bourse;
      expect(r).toBeDefined();
      // Clean ETF-value base (400 → 440): +10 % market, +40 € on 400 invested.
      // The old cash-inclusive base would have started near zero and exploded.
      expect(r?.twrPct).toBeCloseTo(10, 1);
      expect(r?.investedReturnPct).toBeCloseTo(10, 1);
      expect(r?.eur).toBeCloseTo(40, 1);
    });

    it('values held positions at cost when price history is missing, never as a total loss', async () => {
      const labels = await captureWealthLabels();
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: new Date(labels[0] + 'T00:00:00Z') }),
      ]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      mockHistory({}); // Yahoo returns no closes at all (down / uncached weekly range)

      const w = await service.getWealthSeries('user-1', '1M');
      // Valued at the 40 € buy price, not 0 → P&L is 0, never −400 (the −cost
      // "catastrophic loss" the MAX period showed before this guard).
      expect(w.returns.bourse?.eur).toBeCloseTo(0, 1);
      expect(w.total.every(v => Math.abs(v - 400) < 0.01)).toBe(true); // ETF 400, cash floored to 0
    });

    it('serves the 1D period as a two-sample window (yesterday close → today)', async () => {
      const labels = await captureWealthLabels('1D');
      expect(labels).toHaveLength(2);

      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
      const buyDate = new Date();
      buyDate.setDate(buyDate.getDate() - 30);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: buyDate }),
      ]);
      etfRepository.findAll.mockResolvedValue([etf({})]);
      // Yesterday 40 → today 44: a +10 % pure market day.
      mockHistory({ 'ISIN-ESE': [
        { date: labels[0], close: 40 },
        { date: labels[1], close: 44 },
      ] });

      const w = await service.getWealthSeries('user-1', '1D');
      expect(w.returns.bourse?.twrPct).toBeCloseTo(10, 1);
      expect(w.returns.bourse?.eur).toBeCloseTo(40, 1);
    });

    it('captures market appreciation on MAX even when Yahoo\'s weekly candles never land exactly on the label axis', async () => {
      const buyDate = new Date();
      buyDate.setDate(buyDate.getDate() - 60);
      envelopeRepository.findByUserId.mockResolvedValue([env({ id: 'env-1', glyph: 'pea' })]);
      transactionRepository.findByUserId.mockResolvedValue([
        transaction({ type: 'BUY', quantity: 10, price: 40, envelopeId: 'env-1', date: buyDate }),
      ]);
      etfRepository.findAll.mockResolvedValue([etf({})]);

      const probe  = await service.getWealthSeries('user-1', 'MAX');
      const labels = probe.labels;
      priceService.getHistorical.mockClear();
      expect(labels.length).toBeGreaterThan(2);

      // The MAX label axis is anchored on the purchase date, stepped every 7
      // days — Yahoo's own weekly candles land on their own boundary, so they
      // never coincide with a label. Simulate that by shifting every close 3
      // days earlier than its corresponding label, ramping 40 € → 44 € (a
      // clean +10 % market move).
      const closes = labels.map((label, i) => {
        const d = new Date(label + 'T00:00:00Z');
        d.setDate(d.getDate() - 3);
        const close = 40 + (44 - 40) * (i / (labels.length - 1));
        return { date: d.toISOString().slice(0, 10), close };
      });
      mockHistory({ 'ISIN-ESE': closes });

      const w = await service.getWealthSeries('user-1', 'MAX');
      // Before the fix, an exact-date match never happened on this offset
      // axis, so every point silently fell back to the 40 € cost basis — the
      // 10 % market move never showed up, however far prices actually moved.
      expect(w.returns.bourse?.twrPct).not.toBeNull();
      expect(w.returns.bourse?.twrPct).toBeGreaterThan(5);
      expect(w.returns.bourse?.eur).toBeGreaterThan(20);
      expect(w.total[w.total.length - 1]).toBeGreaterThan(20);
    });
  });
});

