import { Test } from '@nestjs/testing';
import { PriceCacheService, Quote } from './price-cache.service';
import { PriceService } from './price.service';
import { YahooPriceProvider } from './yahoo-price.provider';
import { JustEtfProvider } from './justetf.provider';
import { OpenFigiProvider } from './openfigi.provider';
import { INSTRUMENT_VALUATION_REPOSITORY } from '@patrimo/infrastructure';

describe('PriceService', () => {
  let service: PriceService;
  let valuations: { findByIsin: jest.Mock; save: jest.Mock };
  let cache: jest.Mocked<PriceCacheService>;
  let provider: jest.Mocked<YahooPriceProvider>;
  let justEtf: jest.Mocked<JustEtfProvider>;

  let openFigi: { findByIsin: jest.Mock };

  beforeEach(async () => {
    openFigi = { findByIsin: jest.fn() };
    cache = { get: jest.fn(), set: jest.fn(), getQuote: jest.fn(), setQuote: jest.fn(), invalidate: jest.fn(), getHistory: jest.fn(), setHistory: jest.fn() } as unknown as jest.Mocked<PriceCacheService>;
    provider = { fetch: jest.fn(), fetchMetadata: jest.fn(), fetchHistorical: jest.fn(), fetchIntraday: jest.fn(), searchSymbols: jest.fn(), fetchSearchDetail: jest.fn() } as unknown as jest.Mocked<YahooPriceProvider>;
    justEtf = { fetchExposure: jest.fn() } as unknown as jest.Mocked<JustEtfProvider>;

    valuations = { findByIsin: jest.fn().mockResolvedValue([]), save: jest.fn() };

    const mod = await Test.createTestingModule({
      providers: [
        PriceService,
        { provide: PriceCacheService,  useValue: cache    },
        { provide: YahooPriceProvider, useValue: provider },
        { provide: JustEtfProvider,    useValue: justEtf  },
        { provide: OpenFigiProvider,   useValue: openFigi },
        { provide: INSTRUMENT_VALUATION_REPOSITORY, useValue: valuations },
      ],
    }).compile();

    service = mod.get(PriceService);
  });

  describe('an ISIN that Yahoo does not know', () => {
    const isin = 'FR0000000001';
    beforeEach(() => provider.searchSymbols.mockResolvedValue([]));

    it('is found through OpenFIGI, keeping the listings Yahoo can price', async () => {
      openFigi.findByIsin.mockResolvedValue({ name: 'FUND', symbols: ['AAA.PA', 'AAA.DE'] });
      provider.fetchSearchDetail.mockImplementation(async symbol => ({ currency: 'EUR', price: symbol === 'AAA.DE' ? 10 : null, ter: null }));

      expect(await service.searchSymbols(isin)).toEqual([
        { symbol: 'AAA.DE', name: 'FUND', exchange: '', type: '', currency: 'EUR', price: 10, ter: null },
      ]);
    });

    it('gives its name, to be valued by hand, when no listing has a price', async () => {
      openFigi.findByIsin.mockResolvedValue({ name: 'FUND', symbols: [] });
      expect(await service.searchSymbols(isin)).toEqual([expect.objectContaining({ symbol: '', name: 'FUND', unquoted: true })]);
    });

    it('stays not found when OpenFIGI does not know it either, and a name is never sent there', async () => {
      openFigi.findByIsin.mockResolvedValue(null);
      expect(await service.searchSymbols(isin)).toEqual([]);
      openFigi.findByIsin.mockClear();
      expect(await service.searchSymbols('some fund')).toEqual([]);
      expect(openFigi.findByIsin).not.toHaveBeenCalled();
    });
  });

  it('prices an unquoted fund from its manual valuations, never from Yahoo', async () => {
    valuations.findByIsin.mockResolvedValue([{ date: '2026-03-31', price: 100 }, { date: '2026-09-30', price: 108 }]);

    expect(await service.getQuote('FR0000000001', 'FCPR')).toEqual({ price: 108, prevClose: 108 });
    expect(await service.getHistorical('FR0000000001', 'FCPR', 30)).toEqual([
      { date: '2026-03-31', close: 100 },
      { date: '2026-09-30', close: 108 },
    ]);
    expect(provider.fetch).not.toHaveBeenCalled();
    expect(provider.fetchHistorical).not.toHaveBeenCalled();
  });

  it('keeps the prices of the day for five minutes, and renews the live price with them', async () => {
    const points = [{ time: '2026-12-24T08:00:00.000Z', close: 35 }];
    provider.fetchIntraday.mockResolvedValue(points);
    provider.fetch.mockResolvedValue({ price: 35.1, prevClose: 34.9 });

    expect(await service.getIntraday('FR0011550185', 'ESE', 7, '5m')).toEqual(points);
    expect(cache.set).toHaveBeenCalledWith('history:ESE.PA:7:5m', points, 300);
    expect(cache.setQuote).toHaveBeenCalledWith('ESE.PA', { price: 35.1, prevClose: 34.9 });

    cache.get.mockResolvedValue(points);
    await service.getIntraday('FR0011550185', 'ESE', 7, '5m');
    expect(provider.fetchIntraday).toHaveBeenCalledTimes(1);
  });

  it('keeps the last live price when the prices of the day are missing', async () => {
    provider.fetchIntraday.mockResolvedValue([]);
    expect(await service.getIntraday('FR0011550185', 'ESE', 7, '5m')).toEqual([]);
    expect(provider.fetch).not.toHaveBeenCalled();
  });

  it('has no price during the day for a fund valued by hand', async () => {
    valuations.findByIsin.mockResolvedValue([{ date: '2026-03-31', price: 100 }]);
    expect(await service.getIntraday('FR0000000001', 'FCPR', 7, '5m')).toEqual([]);
    expect(provider.fetchIntraday).not.toHaveBeenCalled();
  });

  it('reads the gold history from Frankfurt and its live price from Paris', async () => {
    provider.fetch.mockResolvedValue({ price: 134.75, prevClose: 133.16 });
    provider.fetchHistorical.mockResolvedValue([{ date: '2026-12-23', close: 133.14 }]);

    await service.getQuote('FR0013416716', 'GOLD');
    await service.getHistorical('FR0013416716', 'GOLD', 30);

    expect(provider.fetch).toHaveBeenCalledWith('GOLD-EUR.PA');
    expect(provider.fetchHistorical).toHaveBeenCalledWith('GLDA.DE', 30, '1d');
    expect(cache.setHistory).toHaveBeenCalledWith('GLDA.DE', 30, [{ date: '2026-12-23', close: 133.14 }], '1d');
  });

  it('returns the cached quote and does not touch Yahoo on a hit', async () => {
    const cached: Quote = { price: 42, prevClose: 41 };
    cache.getQuote.mockResolvedValue(cached);

    const result = await service.getQuote('ISIN-ESE', 'ESE');

    expect(result).toBe(cached);
    expect(provider.fetch).not.toHaveBeenCalled();
    expect(cache.setQuote).not.toHaveBeenCalled();
  });

  it('fetches from Yahoo and writes through to the cache on a miss', async () => {
    cache.getQuote.mockResolvedValue(null);
    const fresh: Quote = { price: 50, prevClose: 49 };
    provider.fetch.mockResolvedValue(fresh);

    const result = await service.getQuote('ISIN-ESE', 'ESE');

    expect(result).toEqual(fresh);
    expect(provider.fetch).toHaveBeenCalledWith('ESE.PA');
    expect(cache.setQuote).toHaveBeenCalledWith('ESE.PA', fresh);
  });

  it('falls back to the last historical close when the live quote has no price', async () => {
    cache.getQuote.mockResolvedValue(null);
    provider.fetch.mockResolvedValue({ price: null, prevClose: null }); // Yahoo unreachable
    cache.getHistory.mockResolvedValue([
      { date: '2026-06-15', close: 38 },
      { date: '2026-06-16', close: 40 },
    ]);

    const result = await service.getQuote('ISIN-ESE', 'ESE');

    // Uses the latest close as price and the prior close as prevClose, so the
    // position keeps a non-zero value (no fake +0 plus-value latente).
    expect(result).toEqual({ price: 40, prevClose: 38 });
    expect(provider.fetchHistorical).not.toHaveBeenCalled(); // served from history cache
  });

  it('refreshQuote always bypasses the cache and writes the new value through', async () => {
    const fresh: Quote = { price: 100, prevClose: 99 };
    provider.fetch.mockResolvedValue(fresh);

    const result = await service.refreshQuote('ISIN-ESE', 'ESE');

    expect(result).toEqual(fresh);
    expect(cache.getQuote).not.toHaveBeenCalled();
    expect(provider.fetch).toHaveBeenCalledWith('ESE.PA');
    expect(cache.setQuote).toHaveBeenCalledWith('ESE.PA', fresh);
  });
});
