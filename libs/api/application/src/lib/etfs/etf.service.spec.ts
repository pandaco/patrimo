import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Etf } from '@patrimo/api-domain';
import { CreateEtfDto } from '@patrimo/contracts';
import { ETF_REPOSITORY, TRANSACTION_REPOSITORY } from '@patrimo/infrastructure';
import { EtfService } from './etf.service';
import { PriceService } from '../market/price.service';
import { InstrumentLookupService } from './instrument-lookup.service';

function etf(overrides: Partial<Etf>): Etf {
  return {
    isin: 'IE00B4L5Y983',
    ticker: 'IWDA',
    name: 'iShares Core MSCI World',
    issuer: 'iShares',
    index: 'MSCI World',
    ter: 0.2,
    currency: 'USD',
    repli: 'Physique',
    distrib: 'Capitalisant',
    pea: false,
    alloc: 'Core',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

const VALID_INPUT: CreateEtfDto = {
  isin: 'IE00B5BMR087',
  ticker: 'SXR8',
  name: 'iShares Core S&P 500',
  ter: 0.07,
  currency: 'USD',
  distrib: 'Capitalisant',
  pea: false,
  alloc: 'Core',
};

describe('EtfService', () => {
  let service: EtfService;
  let etfRepository: {
    findAll: jest.Mock;
    findByIsin: jest.Mock;
    upsert: jest.Mock;
    deleteByIsin: jest.Mock;
  };
  let transactionRepository: { findByUserId: jest.Mock };
  let priceService: { getQuote: jest.Mock; getHistorical: jest.Mock; getValuations: jest.Mock; saveValuation: jest.Mock };

  let instruments: { lookup: jest.Mock };

  beforeEach(async () => {
    instruments = { lookup: jest.fn().mockResolvedValue([]) };
    etfRepository = {
      findAll: jest.fn().mockResolvedValue([]),
      findByIsin: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockImplementation(seed => Promise.resolve(etf(seed))),
      deleteByIsin: jest.fn().mockResolvedValue(undefined),
    };
    transactionRepository = { findByUserId: jest.fn().mockResolvedValue([]) };
    priceService = {
      getQuote: jest.fn().mockResolvedValue({ price: 540.2 }),
      getHistorical: jest.fn().mockResolvedValue([]),
      getValuations: jest.fn().mockResolvedValue([]),
      saveValuation: jest.fn(),
    };

    const mod = await Test.createTestingModule({
      providers: [
        EtfService,
        { provide: ETF_REPOSITORY, useValue: etfRepository },
        { provide: TRANSACTION_REPOSITORY, useValue: transactionRepository },
        { provide: PriceService, useValue: priceService },
        { provide: InstrumentLookupService, useValue: instruments },
      ],
    }).compile();

    service = mod.get(EtfService);
  });

  describe('create', () => {
    it('validates the symbol against Yahoo then persists the catalog entry', async () => {
      const created = await service.create(VALID_INPUT);

      expect(priceService.getQuote).toHaveBeenCalledWith('IE00B5BMR087', 'SXR8');
      expect(etfRepository.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ isin: 'IE00B5BMR087', ticker: 'SXR8' }),
      );
      expect(created.ticker).toBe('SXR8');
    });

    it('rejects a duplicate ISIN with 409 before calling Yahoo', async () => {
      etfRepository.findByIsin.mockResolvedValue(etf({ isin: 'IE00B5BMR087' }));

      await expect(service.create(VALID_INPUT)).rejects.toBeInstanceOf(ConflictException);
      expect(priceService.getQuote).not.toHaveBeenCalled();
      expect(etfRepository.upsert).not.toHaveBeenCalled();
    });

    it('rejects with 400 when Yahoo has no price for the symbol', async () => {
      priceService.getQuote.mockResolvedValue({ price: null });

      await expect(service.create(VALID_INPUT)).rejects.toBeInstanceOf(BadRequestException);
      expect(etfRepository.upsert).not.toHaveBeenCalled();
    });

    it('accepts an unquoted fund with its own value, without asking Yahoo', async () => {
      await service.create({ ...VALID_INPUT, manualPrice: 100, manualPriceDate: '2026-09-30' });

      expect(priceService.getQuote).not.toHaveBeenCalled();
      expect(priceService.saveValuation).toHaveBeenCalledWith('IE00B5BMR087', '2026-09-30', 100);
    });

    it('defaults the optional metadata fields to empty strings', async () => {
      await service.create(VALID_INPUT);
      expect(etfRepository.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ issuer: '', index: '', repli: '' }),
      );
    });
  });

  describe('lookup', () => {
    it('rejects queries shorter than 2 characters', async () => {
      await expect(service.lookup(' a ')).rejects.toBeInstanceOf(BadRequestException);
      expect(instruments.lookup).not.toHaveBeenCalled();
    });

    it('delegates the trimmed query to the instrument lookup', async () => {
      const results = [{ symbol: 'SXR8.DE', name: 'iShares Core S&P 500', exchange: 'XETRA', type: 'ETF', currency: 'EUR', price: 540 }];
      instruments.lookup.mockResolvedValue(results);

      await expect(service.lookup('  SXR8 ')).resolves.toEqual(results);
      expect(instruments.lookup).toHaveBeenCalledWith('SXR8');
    });
  });

  describe('delete', () => {
    it('removes an unreferenced catalog entry', async () => {
      etfRepository.findByIsin.mockResolvedValue(etf({}));

      await service.delete('user-1', 'IE00B4L5Y983');
      expect(etfRepository.deleteByIsin).toHaveBeenCalledWith('IE00B4L5Y983');
    });

    it('404s on an unknown ISIN', async () => {
      await expect(service.delete('user-1', 'XX0000000000')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses with 409 while transactions reference the ETF', async () => {
      etfRepository.findByIsin.mockResolvedValue(etf({}));
      transactionRepository.findByUserId.mockResolvedValue([
        { etfIsin: 'IE00B4L5Y983' },
      ]);

      await expect(service.delete('user-1', 'IE00B4L5Y983')).rejects.toBeInstanceOf(ConflictException);
      expect(etfRepository.deleteByIsin).not.toHaveBeenCalled();
    });
  });

  describe('priceOn', () => {
    const now = new Date('2026-12-28T10:00:00Z');
    const history = [{ date: '2026-11-30', close: 33 }, { date: '2026-12-04', close: 34 }, { date: '2026-12-07', close: 35 }];

    beforeEach(() => etfRepository.findByIsin.mockResolvedValue(etf({})));

    it('gives the close of the day, or of the last trading day before it', async () => {
      priceService.getHistorical.mockResolvedValue(history);
      await expect(service.priceOn('IE00B4L5Y983', '2026-12-07', now)).resolves.toEqual({ date: '2026-12-07', price: 35 });
      await expect(service.priceOn('IE00B4L5Y983', '2026-12-06', now)).resolves.toEqual({ date: '2026-12-04', price: 34 });
      expect(priceService.getHistorical).toHaveBeenCalledWith('IE00B4L5Y983', 'IWDA', 30);
    });

    it('looks further back for an older day, with few different depths', async () => {
      await service.priceOn('IE00B4L5Y983', '2026-06-15', now);
      expect(priceService.getHistorical).toHaveBeenLastCalledWith('IE00B4L5Y983', 'IWDA', 365);
      await service.priceOn('IE00B4L5Y983', '2001-06-15', now);
      expect(priceService.getHistorical).toHaveBeenLastCalledWith('IE00B4L5Y983', 'IWDA', 3650);
    });

    it('gives nothing rather than a price that is too old', async () => {
      priceService.getHistorical.mockResolvedValue(history.slice(0, 1));
      await expect(service.priceOn('IE00B4L5Y983', '2026-12-20', now)).resolves.toEqual({ date: null, price: null });
    });

    it('keeps a value typed by hand until the next one', async () => {
      priceService.getHistorical.mockResolvedValue([{ date: '2026-03-31', close: 104 }]);
      priceService.getValuations.mockResolvedValue([{ date: '2026-03-31', price: 104 }]);
      await expect(service.priceOn('IE00B4L5Y983', '2026-12-20', now)).resolves.toEqual({ date: '2026-03-31', price: 104 });
    });

    it('uses the live price today, and refuses an unknown fund', async () => {
      await expect(service.priceOn('IE00B4L5Y983', '2026-12-28', now)).resolves.toEqual({ date: '2026-12-28', price: 540.2 });
      etfRepository.findByIsin.mockResolvedValue(null);
      await expect(service.priceOn('IE00B4L5Y983', '2026-12-28', now)).rejects.toThrow(NotFoundException);
    });
  });
});
