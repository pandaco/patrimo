import { BadRequestException } from '@nestjs/common';
import { TransactionService } from './transaction.service';

const envelope = { id: 'env-1', code: 'PEA', label: 'PEA Fortuneo' };
const deposit = {
  envelopeId: 'env-1', type: 'DEPOSIT' as const, etfIsin: null,
  date: new Date('2026-01-02'), quantity: 1, amount: 500,
};

function build(existing: unknown[] = []) {
  const transactions = {
    findByUserId: jest.fn().mockResolvedValue(existing),
    create: jest.fn(),
    createMany: jest.fn().mockResolvedValue([]),
    updateForUser: jest.fn(),
  };
  const envelopes = { findByUserId: jest.fn().mockResolvedValue([envelope]) };
  const etfs = { findAll: jest.fn().mockResolvedValue([]) };
  const service = new TransactionService(transactions as never, envelopes as never, etfs as never);
  return { service, transactions };
}

describe('TransactionService', () => {
  const foreign = { envelopeId: 'env-other', type: 'DEPOSIT' as const, date: '2026-01-02', quantity: 1, fees: 0, amount: 1 };

  it('refuses to create or move an operation into an envelope of another user', async () => {
    const { service, transactions } = build();
    await expect(service.create('u1', foreign)).rejects.toThrow(BadRequestException);
    await expect(service.update('t1', 'u1', { envelopeId: 'env-other' })).rejects.toThrow(BadRequestException);
    expect(transactions.create).not.toHaveBeenCalled();
    expect(transactions.updateForUser).not.toHaveBeenCalled();
  });

  it('imports only the rows that are not already stored', async () => {
    const { service, transactions } = build([deposit]);
    const row = '2026-01-02;Versement;PEA Fortuneo;;1;;0;0;500';
    const result = await service.importCsv('u1', `${row}\n${row}`);
    expect(result).toMatchObject({ count: 1, duplicates: 1, skipped: 1, errors: [] });
    expect(transactions.createMany).toHaveBeenCalledWith([expect.objectContaining({ envelopeId: 'env-1', amount: 500 })]);
  });
});
