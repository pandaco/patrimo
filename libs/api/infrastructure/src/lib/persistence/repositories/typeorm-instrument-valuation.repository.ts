import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { InstrumentValuation, InstrumentValuationRepository } from '@patrimo/api-domain';
import { Repository } from 'typeorm';
import { InstrumentValuationOrmEntity } from '../orm-entities/instrument-valuation.orm-entity';

@Injectable()
export class TypeOrmInstrumentValuationRepository implements InstrumentValuationRepository {
  constructor(
    @InjectRepository(InstrumentValuationOrmEntity)
    private readonly repo: Repository<InstrumentValuationOrmEntity>,
  ) {}

  async findByIsin(isin: string): Promise<InstrumentValuation[]> {
    const rows = await this.repo.find({ where: { isin }, order: { date: 'ASC' } });
    return rows.map(({ date, price }) => ({ date, price }));
  }

  async save(isin: string, valuation: InstrumentValuation): Promise<void> {
    await this.repo.upsert({ isin, ...valuation }, ['isin', 'date']);
  }
}
