import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Etf, EtfRepository, EtfSeed } from '@patrimo/api-domain';
import { Repository } from 'typeorm';
import { EtfOrmEntity } from '../orm-entities/etf.orm-entity';

function toDomain(row: EtfOrmEntity): Etf {
  return {
    isin: row.isin,
    ticker: row.ticker,
    name: row.name,
    issuer: row.issuer,
    // Un ancien ajout automatique écrivait « Unknown » faute d'indice : ce n'est pas un nom à montrer.
    index: row.index === 'Unknown' ? '' : row.index,
    ter: row.ter,
    currency: row.currency,
    repli: row.repli,
    distrib: row.distrib,
    pea: row.pea,
    alloc: row.alloc,
    assetType: row.assetType ?? null,
    exposure: row.exposure,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class TypeOrmEtfRepository implements EtfRepository {
  constructor(
    @InjectRepository(EtfOrmEntity)
    private readonly repo: Repository<EtfOrmEntity>,
  ) {}

  async findAll(): Promise<Etf[]> {
    const rows = await this.repo.find({ order: { ticker: 'ASC' } });
    return rows.map(toDomain);
  }

  async findByIsin(isin: string): Promise<Etf | null> {
    const row = await this.repo.findOne({ where: { isin } });
    return row ? toDomain(row) : null;
  }

  async upsert(seed: EtfSeed): Promise<Etf> {
    await this.repo.upsert(seed, ['isin']);
    const saved = await this.repo.findOneOrFail({ where: { isin: seed.isin } });
    return toDomain(saved);
  }

  async updateExposure(isin: string, exposure: Etf['exposure']): Promise<void> {
    await this.repo.update({ isin }, { exposure: exposure as unknown as EtfOrmEntity['exposure'] });
  }

  async clearAllExposures(): Promise<void> {
    await this.repo.createQueryBuilder()
      .update()
      .set({ exposure: null as unknown as EtfOrmEntity['exposure'] })
      .execute();
  }

  async deleteByIsin(isin: string): Promise<void> {
    await this.repo.delete({ isin });
  }
}
