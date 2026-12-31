import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { PaymentOrigin, Transaction, TransactionRepository, TransactionSeed, TransactionType } from '@patrimo/api-domain';
import { Repository } from 'typeorm';
import { TransactionOrmEntity } from '../orm-entities/transaction.orm-entity';

// pg returns `date` columns as `YYYY-MM-DD` strings; coerce to Date so the
// domain entity stays honest about its type signature.
function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function toDomain(row: TransactionOrmEntity): Transaction {
  return {
    id: row.id,
    userId: row.userId,
    envelopeId: row.envelopeId,
    etfIsin: row.etfIsin,
    type: row.type as TransactionType,
    date: toDate(row.date),
    quantity: row.quantity,
    price: row.price,
    fees: row.fees,
    taxes: row.taxes,
    amount: row.amount,
    transferId: row.transferId,
    origin: row.origin as PaymentOrigin | null,
    availableOn: row.availableOn ? toDate(row.availableOn) : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class TypeOrmTransactionRepository implements TransactionRepository {
  constructor(
    @InjectRepository(TransactionOrmEntity)
    private readonly repo: Repository<TransactionOrmEntity>,
  ) {}

  async findById(id: string): Promise<Transaction | null> {
    const row = await this.repo.findOne({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async findByUserId(userId: string): Promise<Transaction[]> {
    const rows = await this.repo.find({ where: { userId }, order: { date: 'DESC' } });
    return rows.map(toDomain);
  }

  async create(seed: TransactionSeed): Promise<Transaction> {
    const entity: TransactionOrmEntity = this.repo.create(seed as Partial<TransactionOrmEntity>);
    const saved: TransactionOrmEntity  = await this.repo.save(entity);
    return toDomain(saved);
  }

  async updateForUser(
    id: string,
    userId: string,
    patch: Partial<TransactionSeed>,
  ): Promise<Transaction | null> {
    const existing = await this.repo.findOne({ where: { id, userId } });
    if (!existing) return null;
    Object.assign(existing, patch as Partial<TransactionOrmEntity>);
    const saved: TransactionOrmEntity = await this.repo.save(existing);
    return toDomain(saved);
  }

  async deleteForUser(id: string, userId: string): Promise<boolean> {
    const result = await this.repo.delete({ id, userId });
    return (result.affected ?? 0) > 0;
  }

  async deleteByTransferId(transferId: string, userId: string): Promise<number> {
    const result = await this.repo.delete({ transferId, userId });
    return result.affected ?? 0;
  }

  async createMany(seeds: TransactionSeed[]): Promise<Transaction[]> {
    const saved = await this.repo.manager.transaction(async (em) => {
      const rows = seeds.map(seed => em.create(TransactionOrmEntity, seed as Partial<TransactionOrmEntity>));
      return em.save(rows);
    });
    return saved.map(toDomain);
  }
}
