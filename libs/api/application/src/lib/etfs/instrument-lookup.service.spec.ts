import { InstrumentLookupService } from './instrument-lookup.service';

describe('InstrumentLookupService', () => {
  const isin = 'FR0000000001';
  const quotes = { search: jest.fn(), detail: jest.fn(), symbolOf: jest.fn() };
  const directory = { findByIsin: jest.fn() };
  const service = new InstrumentLookupService(quotes, directory);
  const listings = [{ ticker: 'AAA', market: 'paris' }, { ticker: 'AAA', market: 'xetra' }];

  beforeEach(() => {
    jest.resetAllMocks();
    quotes.search.mockResolvedValue([]);
    quotes.symbolOf.mockImplementation(({ ticker, market }) => `${ticker}.${market}`);
    quotes.detail.mockImplementation(async symbol => ({ currency: 'EUR', price: symbol === 'AAA.xetra' ? 10 : null, ter: null }));
  });

  it('does not ask the directory when the quote provider knows the code', async () => {
    quotes.search.mockResolvedValue([{ symbol: 'B.DE', name: 'B', exchange: '', type: 'EQUITY' }, { symbol: 'A.PA', name: 'A', exchange: '', type: 'ETF' }]);
    expect((await service.lookup(isin)).map(result => result.symbol)).toEqual(['A.PA', 'B.DE']);
    expect(directory.findByIsin).not.toHaveBeenCalled();
  });

  it('falls back on the directory, keeping the listings that have a price', async () => {
    directory.findByIsin.mockResolvedValue({ name: 'FUND', listings });
    expect(await service.lookup(isin)).toEqual([{ symbol: 'AAA.xetra', name: 'FUND', exchange: '', type: '', currency: 'EUR', price: 10, ter: null }]);
  });

  it('gives the name, to be valued by hand, when no listing has a price', async () => {
    directory.findByIsin.mockResolvedValue({ name: 'FUND', listings: [] });
    expect(await service.lookup(isin)).toEqual([expect.objectContaining({ symbol: '', name: 'FUND', unquoted: true })]);
  });

  it('stays not found when the directory does not know it either, and never sends it a name', async () => {
    directory.findByIsin.mockResolvedValue(null);
    expect(await service.lookup(isin)).toEqual([]);
    directory.findByIsin.mockClear();
    expect(await service.lookup('some fund')).toEqual([]);
    expect(directory.findByIsin).not.toHaveBeenCalled();
  });
});
