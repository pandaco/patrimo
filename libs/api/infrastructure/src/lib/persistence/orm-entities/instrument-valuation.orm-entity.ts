import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { decimalTransformer } from '../decimal.transformer';
import { EtfOrmEntity } from './etf.orm-entity';

@Entity({ name: 'instrument_valuations' })
export class InstrumentValuationOrmEntity {
  @PrimaryColumn({ type: 'varchar', length: 12 })
  isin!: string;

  @PrimaryColumn({ type: 'date' })
  date!: string;

  @ManyToOne(() => EtfOrmEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'isin' })
  etf?: EtfOrmEntity;

  @Column({ type: 'numeric', precision: 18, scale: 6, transformer: decimalTransformer })
  price!: number;
}
