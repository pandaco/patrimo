import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Envelope, EnvelopeRepository, EnvelopeSeed } from '@patrimo/api-domain';
import { Repository } from 'typeorm';
import { EnvelopeOrmEntity } from '../orm-entities/envelope.orm-entity';

// pg returns `date` columns as `YYYY-MM-DD` strings; coerce to Date so the
// domain entity stays honest about its type signature.
function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function toDomain(row: EnvelopeOrmEntity): Envelope {
  return {
    id: row.id,
    userId: row.userId,
    code: row.code,
    glyph: row.glyph,
    label: row.label,
    broker: row.broker,
    value: row.value,
    invested: row.invested,
    cash: row.cash,
    openedAt: toDate(row.openedAt),
    plafond: row.plafond,
    declaredContributions: row.declaredContributions ?? null,
    fiscalBasis: row.fiscalBasis ?? null,
    fiscalBasisDate: row.fiscalBasisDate ? toDate(row.fiscalBasisDate) : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class TypeOrmEnvelopeRepository implements EnvelopeRepository {
  constructor(
    @InjectRepository(EnvelopeOrmEntity)
    private readonly repo: Repository<EnvelopeOrmEntity>,
  ) {}

  async findById(id: string): Promise<Envelope | null> {
    const row = await this.repo.findOne({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async findByUserId(userId: string): Promise<Envelope[]> {
    const rows = await this.repo.find({ where: { userId }, order: { code: 'ASC' } });
    return rows.map(toDomain);
  }

  async create(seed: EnvelopeSeed): Promise<Envelope> {
    const entity: EnvelopeOrmEntity = this.repo.create(seed as Partial<EnvelopeOrmEntity>);
    const saved: EnvelopeOrmEntity  = await this.repo.save(entity);
    return toDomain(saved);
  }

  async updateForUser(
    id: string,
    userId: string,
    patch: Partial<EnvelopeSeed>,
  ): Promise<Envelope | null> {
    const existing = await this.repo.findOne({ where: { id, userId } });
    if (!existing) return null;
    Object.assign(existing, patch as Partial<EnvelopeOrmEntity>);
    const saved: EnvelopeOrmEntity = await this.repo.save(existing);
    return toDomain(saved);
  }

  async deleteForUser(id: string, userId: string): Promise<boolean> {
    const result = await this.repo.delete({ id, userId });
    return (result.affected ?? 0) > 0;
  }
}
